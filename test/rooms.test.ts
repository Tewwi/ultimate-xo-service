import test from 'node:test'
import assert from 'node:assert/strict'
import { jwtVerify } from 'jose'
import { deriveChatSecret, gameKey } from '../src/chat/chat-access.js'
import { reserveRevocations, sendRevocation, settleRevocation } from '../src/chat/chat-revocations.js'
import { command, createRoom, expireRoom, getMemberName, roomLifetime, type JoinedRoom, type RoomAction, type RoomSlot } from '../src/rooms/room.js'
import { handleRoomRequest, type Rooms } from '../src/rooms/room-http.js'
import type { Input } from '../src/rooms/room.protocol.js'

const secret = 'ultimate-xo-test-secret-at-least-32-characters'
const code = 'AABBCC'
const memberAuth = (who: { token: string }) => 'Bearer ' + who.token

function fixture() {
  const slot: RoomSlot = { jobs: [] }
  const now = Date.now()
  const host = createRoom(slot, code, { name: 'An' }, now)!
  const call = (who: { token: string } | null, action: RoomAction, data: Input = {}) =>
    command(slot, action, who ? memberAuth(who) : null, { round: 1, ...data }, now)
  const snapshot = (who: { token: string } | null, action: RoomAction, input?: Input) => {
    const result = call(who, action, input)
    assert.equal(result.kind, 'snapshot')
    return result.value
  }
  const guest = snapshot(null, 'join', { name: 'Bình' }) as JoinedRoom
  const viewer = snapshot(null, 'join', { name: 'Chi', role: 'spectator' }) as JoinedRoom
  return { host, guest, viewer, call, snapshot, slot, now }
}

test('lobby preserves seats and spectators, authenticates reads and excludes chat data', () => {
  const { host, viewer, slot, now, snapshot } = fixture()
  assert.equal(snapshot(viewer, 'read').members.length, 3)
  assert.equal(createRoom(slot, code, {}, now), null)
  assert.throws(() => snapshot(host, 'join'), { status: 409 })
  assert.throws(() => snapshot(viewer, 'ready'), { status: 403 })
  assert.throws(() => snapshot(host, 'move', { board: 0, cell: 0, ply: 0 }), { status: 409 })
  assert.throws(() => snapshot({ token: 'unknown' }, 'read'), { status: 403 })
  assert.ok(!JSON.stringify(snapshot(viewer, 'read')).includes(host.token))
  assert.ok(!('messages' in snapshot(viewer, 'read')))
})

test('finishes a legal match and rematches without changing chat identity', () => {
  const { host, guest, viewer, call, snapshot } = fixture()
  assert.equal(snapshot(host, 'ready').phase, 'lobby')
  const ticket = call(viewer, 'chat-ticket')
  let state = snapshot(guest, 'ready')
  assert.equal(state.phase, 'playing')
  while (!state.game.winner) {
    const game = state.game
    const board = game.target ?? game.results.indexOf(null)
    state = snapshot(game.turn === 'X' ? host : guest, 'move', { board, cell: game.boards[board].indexOf(null), ply: game.ply })
  }
  assert.equal(state.phase, 'finished')
  snapshot(host, 'rematch')
  assert.equal(snapshot(host, 'rematch').votes.length, 1)
  assert.throws(() => snapshot(viewer, 'rematch'), { status: 403 })
  state = snapshot(guest, 'rematch')
  assert.equal(state.round, 2)
  assert.equal(state.game.ply, 0)
  assert.throws(() => snapshot(host, 'move', { board: 0, cell: 0, ply: 0 }), { status: 409 })
  assert.deepEqual(call(viewer, 'chat-ticket'), ticket)
})

test('leave and close revoke membership, and a reused room code gets a fresh identity', () => {
  const { host, guest, viewer, call, snapshot, slot, now } = fixture()
  const chatRoomId = slot.room!.chatRoomId
  call(host, 'ready')
  call(guest, 'ready')
  call(guest, 'leave')
  assert.throws(() => call(guest, 'read'), { status: 403 })
  assert.equal(getMemberName(slot.room, chatRoomId, guest.viewerId), null)
  assert.equal(slot.jobs[0].event.participantId, guest.viewerId)
  assert.equal(snapshot(host, 'read').phase, 'lobby')
  assert.equal(snapshot(host, 'read').members[0].ready, false)
  assert.equal(snapshot(null, 'join', { name: 'Duy' }).mark, 'O')
  call(host, 'leave')
  assert.throws(() => call(viewer, 'read'), { status: 404 })
  assert.equal(slot.jobs[1].event.chatRoomId, chatRoomId)
  assert.ok(createRoom(slot, code, {}, now))
  assert.notEqual(slot.room!.chatRoomId, chatRoomId)
  assert.equal(getMemberName(slot.room, chatRoomId, viewer.viewerId), null)
  expireRoom(slot, now + roomLifetime)
  assert.equal(slot.room, undefined)
  assert.equal(slot.jobs.length, 3)
})

test('shared HTTP adapter verifies the chat contract and rejects legacy chat and oversized input', async () => {
  const { viewer, slot, now } = fixture()
  const rooms: Rooms = {
    create: (code, input) => createRoom(slot, code, input, now),
    run: (_code, action, authorization, input) => command(slot, action, authorization, input, now),
    memberName: (_code, chatRoomId, participantId) => getMemberName(slot.room, chatRoomId, participantId),
  }
  const post = (path: string, authorization: string | null, body = '{}') => handleRoomRequest({
    method: 'POST', path, authorization,
    body: (async function* () { yield new TextEncoder().encode(body) })(),
  }, rooms, secret)
  const roomPath = '/rooms/' + code
  assert.equal((await post(roomPath + '/chat-ticket', null)).status, 403)
  assert.equal((await post(roomPath + '/chat', memberAuth(viewer))).status, 404)
  assert.equal((await post('/rooms', null, ' '.repeat(8193))).status, 413)
  assert.equal((await post('/rooms', null, '[]')).status, 400)
  const ticketResponse = await post(roomPath + '/chat-ticket', memberAuth(viewer))
  assert.equal(ticketResponse.status, 200)
  const ticket = await ticketResponse.json() as { ticket: string; chatRoomId: string }
  const { payload } = await jwtVerify(ticket.ticket, new TextEncoder().encode(deriveChatSecret(secret, 'ticket')), {
    issuer: gameKey, audience: 'uwu-chat', algorithms: ['HS256'],
  })
  assert.equal(payload.gameKey, gameKey)
  assert.equal(payload.participantId, viewer.viewerId)
  assert.equal(payload.chatRoomId, ticket.chatRoomId)
  assert.equal(payload.exp! - payload.iat!, 300)
  const membership = JSON.stringify({ chatRoomId: ticket.chatRoomId, participantId: viewer.viewerId })
  const authorization = 'Bearer ' + deriveChatSecret(secret, 'membership')
  assert.equal((await post('/internal/chat/membership', memberAuth(viewer), membership)).status, 401)
  const accepted = await post('/internal/chat/membership', authorization, membership)
  assert.deepEqual(await accepted.json(), { isMember: true, participantName: 'Chi' })
  assert.equal((await post(roomPath + '/leave', memberAuth(viewer))).status, 200)
  const removed = await post('/internal/chat/membership', authorization, membership)
  assert.deepEqual(await removed.json(), { isMember: false })
})

test('revocation retries use the original event after a temporary chat failure', async () => {
  const { slot, now, guest, call } = fixture()
  call(guest, 'leave')
  const [first] = reserveRevocations(slot.jobs, now)
  const failed = await sendRevocation(first, secret, 'https://chat.internal', async () => new Response(null, { status: 503 }))
  settleRevocation(slot.jobs, first, failed)
  assert.equal(slot.jobs.length, 1)
  assert.deepEqual(reserveRevocations(slot.jobs, now + 1000), [])
  const [retry] = reserveRevocations(slot.jobs, now + 5000)
  assert.deepEqual(retry.event, first.event)
  const accepted = await sendRevocation(retry, secret, 'https://chat.internal', async request => {
    assert.equal(new URL(request.url).pathname, '/internal/chat/members/remove')
    assert.equal(request.headers.get('Authorization'), 'Bearer ' + deriveChatSecret(secret, 'callback'))
    assert.deepEqual(await request.json(), first.event)
    return new Response(null, { status: 202 })
  })
  settleRevocation(slot.jobs, retry, accepted)
  assert.equal(slot.jobs.length, 0)
})
