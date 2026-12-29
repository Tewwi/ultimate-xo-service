import { createChatRoomId } from '../chat/chat-access.js'
import { queueRevocation, type ChatJob } from '../chat/chat-revocations.js'
import { newGame, play, type Mark } from '../game/game.engine.js'
import { fail, invalidRequest, roomNotFound, type Input } from './room.protocol.js'

export const roomLifetime = 12 * 60 * 60 * 1000
export type RoomAction = 'read' | 'join' | 'move' | 'ready' | 'rematch' | 'leave' | 'chat-ticket'

function member(input: Input, mark: Mark | null, now: number) {
  const name = input.name === undefined ? (mark ? 'Người chơi ' + mark : 'Khán giả') : input.name
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 40) fail(400, 'Tên cần có từ 1 đến 40 ký tự.')
  return { id: crypto.randomUUID(), token: crypto.randomUUID(), name: name.trim(), mark, ready: false, lastSeen: now }
}

type Member = ReturnType<typeof member>
export interface Room {
  code: string
  chatRoomId: string
  members: Member[]
  phase: 'lobby' | 'playing' | 'finished'
  revision: number
  round: number
  game: ReturnType<typeof newGame>
  votes: string[]
  active: number
}

export interface RoomSlot {
  room?: Room
  jobs: ChatJob[]
}

function snapshot(room: Room, viewer: Member, now: number) {
  return {
    code: room.code, viewerId: viewer.id, mark: viewer.mark, ready: room.phase === 'playing',
    phase: room.phase, revision: room.revision, round: room.round, game: structuredClone(room.game),
    votes: [...room.votes],
    members: room.members.map(({ id, name, mark, ready, lastSeen }) =>
      ({ id, name, mark, ready, online: now - lastSeen < 20_000 })),
  }
}

export type Snapshot = ReturnType<typeof snapshot>
export type JoinedRoom = Snapshot & { token: string }
export type RoomOutcome = { kind: 'snapshot'; value: Snapshot | JoinedRoom } | { kind: 'left' } |
  { kind: 'ticket'; chatRoomId: string; participantId: string }

export function randomRoomCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(3)), byte =>
    byte.toString(16).padStart(2, '0')).join('').toUpperCase()
}

export function closeRoom(slot: RoomSlot, room: Room, now: number) {
  slot.room = undefined
  queueRevocation(slot.jobs, now, room.chatRoomId)
}

export function expireRoom(slot: RoomSlot, now: number) {
  if (slot.room && slot.room.active + roomLifetime <= now) closeRoom(slot, slot.room, now)
}

export function createRoom(slot: RoomSlot, code: string, input: Input, now: number): JoinedRoom | null {
  if (!/^[0-9A-F]{6}$/.test(code)) fail(400, invalidRequest)
  if (slot.room) return null
  const host = member(input, 'X', now)
  const room: Room = {
    code, chatRoomId: createChatRoomId(code), members: [host], phase: 'lobby', revision: 1,
    round: 1, game: newGame(), votes: [], active: now,
  }
  slot.room = room
  return { ...snapshot(room, host, now), token: host.token }
}

export function getMemberName(room: Room | undefined, chatRoomId: string, participantId: string) {
  if (room?.chatRoomId !== chatRoomId) return null
  return room.members.find(member => member.id === participantId)?.name ?? null
}

export function command(
  slot: RoomSlot, action: RoomAction, authorization: string | null, data: Input, now: number,
): RoomOutcome {
  const room = slot.room
  if (!room) fail(404, roomNotFound)
  if (action === 'join') {
    const spectating = data.role === 'spectator'
    if (!spectating && room.members.some(member => member.mark === 'O')) fail(409, 'Đã đủ hai người chơi. Bạn có thể vào xem.')
    if (room.members.length >= 32) fail(409, 'Phòng đã đầy.')
    const entrant = member(data, spectating ? null : 'O', now)
    room.members.push(entrant)
    room.revision++
    room.active = now
    return { kind: 'snapshot', value: { ...snapshot(room, entrant, now), token: entrant.token } }
  }

  const actor = room.members.find(member => authorization === 'Bearer ' + member.token)
  if (!actor) fail(403, 'Phiên tham gia phòng đã kết thúc.')
  if (action === 'chat-ticket') return { kind: 'ticket', chatRoomId: room.chatRoomId, participantId: actor.id }

  if (action === 'leave') {
    if (actor.mark === 'X') closeRoom(slot, room, now)
    else {
      room.members = room.members.filter(member => member !== actor)
      queueRevocation(slot.jobs, now, room.chatRoomId, actor.id)
      if (actor.mark) {
        room.phase = 'lobby'
        room.game = newGame()
        room.round++
        room.votes = []
        room.members.forEach(member => { member.ready = false })
      }
      room.active = now
      room.revision++
    }
    return { kind: 'left' }
  }

  if (action !== 'read') {
    applyPlayAction(room, actor, action, data)
    room.revision++
  }
  room.active = actor.lastSeen = now
  return { kind: 'snapshot', value: snapshot(room, actor, now) }
}

function applyPlayAction(room: Room, actor: Member, action: 'ready' | 'move' | 'rematch', data: Input) {
  if (!actor.mark) fail(403, 'Khán giả chỉ có thể xem và trò chuyện.')
  if (data.round !== room.round) fail(409, 'Ván chơi đã thay đổi.')
  if (action === 'ready') {
    if (room.phase !== 'lobby') fail(409, 'Ván đấu đã bắt đầu.')
    actor.ready = true
    if (room.members.filter(member => member.mark && member.ready).length === 2) room.phase = 'playing'
  } else if (action === 'move') {
    if (room.phase !== 'playing') fail(409, 'Ván đấu chưa bắt đầu hoặc đã kết thúc.')
    try { play(room.game, actor.mark, data.board, data.cell, data.ply) }
    catch (error) { fail(409, (error as Error).message) }
    if (room.game.winner) room.phase = 'finished'
  } else {
    if (room.phase !== 'finished') fail(409, 'Ván đấu chưa kết thúc.')
    if (!room.votes.includes(actor.id)) room.votes.push(actor.id)
    if (room.votes.length === 2) {
      room.phase = 'playing'
      room.game = newGame()
      room.round++
      room.votes = []
    }
  }
}
