import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { expect, it } from 'vitest'
import { deriveChatSecret } from '../src/chat/chat-access.js'
import { roomLifetime, type JoinedRoom, type RoomSlot } from '../src/rooms/room.js'
import worker from './index.js'

const secret = 'ultimate-xo-test-secret-at-least-32-characters'
const bindings = { ...env, CHAT_SHARED_SECRET: secret }

function send(path: string, method = 'GET', token?: string, data?: object) {
  return worker.fetch(new Request('https://ultimate.test' + path, {
    method,
    headers: token ? { Authorization: 'Bearer ' + token } : {},
    body: data ? JSON.stringify(data) : undefined,
  }), bindings)
}

async function hostRoom() {
  const response = await send('/rooms', 'POST', undefined, { name: 'Host' })
  expect(response.status).toBe(200)
  const host = await response.json<JoinedRoom>()
  return { host, path: '/rooms/' + host.code, room: env.ROOMS.getByName(host.code) }
}

it('serializes concurrent guest joins and moves and stores the committed room state', async () => {
  const { path, host, room } = await hostRoom()
  const joins = await Promise.all([send(path + '/join', 'POST'), send(path + '/join', 'POST')])
  expect(joins.map(response => response.status).sort()).toEqual([200, 409])
  const guest = await joins.find(response => response.ok)!.json<JoinedRoom>()
  await send(path + '/ready', 'POST', host.token, { round: 1 })
  await send(path + '/ready', 'POST', guest.token, { round: 1 })
  const moves = await Promise.all([
    send(path + '/move', 'POST', host.token, { round: 1, board: 0, cell: 0, ply: 0 }),
    send(path + '/move', 'POST', host.token, { round: 1, board: 0, cell: 1, ply: 0 }),
  ])
  expect(moves.map(response => response.status).sort()).toEqual([200, 409])
  await runInDurableObject(room, (_instance, state) => {
    const stored = state.storage.kv.get<RoomSlot>('room-slot')
    expect(stored?.room?.game.ply).toBe(1)
    expect(stored?.room?.members).toHaveLength(2)
    expect(stored?.room).not.toHaveProperty('messages')
  })
  expect((await send(path, 'GET', host.token)).status).toBe(200)
})

it('rejects membership for expired rooms and delivers a close event from the alarm', async () => {
  const { path, host, room } = await hostRoom()
  const response = await send(path + '/chat-ticket', 'POST', host.token)
  const { chatRoomId } = await response.json<{ chatRoomId: string }>()
  const membership = () => send('/internal/chat/membership', 'POST', deriveChatSecret(secret, 'membership'), {
    chatRoomId, participantId: host.viewerId,
  })
  expect(await (await membership()).json()).toEqual({ isMember: true, participantName: 'Host' })
  await runInDurableObject(room, (_instance, state) => {
    const stored = state.storage.kv.get<RoomSlot>('room-slot')!
    stored.room!.active = Date.now() - roomLifetime - 1
    state.storage.kv.put('room-slot', stored)
  })
  expect(await (await membership()).json()).toEqual({ isMember: false })
  expect(await runDurableObjectAlarm(room)).toBe(true)
  expect((await send(path, 'GET', host.token)).status).toBe(404)
  await runInDurableObject(room, (_instance, state) => {
    expect(state.storage.kv.get<RoomSlot>('room-slot')).toBeUndefined()
  })
})
