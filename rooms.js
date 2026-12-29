import { randomBytes, randomUUID } from 'node:crypto'
import { newGame, play } from './game.js'

export function fail(status, message) {
  throw Object.assign(new Error(message), { status })
}

function member(input, mark) {
  const name = input.name === undefined ? (mark ? 'Người chơi ' + mark : 'Khán giả') : input.name
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 40) fail(400, 'Tên cần có từ 1 đến 40 ký tự.')
  return { id: randomUUID(), token: randomUUID(), name: name.trim(), mark, ready: false, lastSeen: Date.now() }
}

function snapshot(room, viewer) {
  return {
    code: room.code, viewerId: viewer.id, mark: viewer.mark, ready: room.phase === 'playing',
    phase: room.phase, revision: room.revision, round: room.round, game: room.game,
    messages: room.messages, votes: room.votes,
    members: room.members.map(({ id, name, mark, ready, lastSeen }) =>
      ({ id, name, mark, ready, online: Date.now() - lastSeen < 20_000 })),
  }
}

function chatMessage(actor, input) {
  const text = typeof input.text === 'string' ? input.text.trim() : ''
  const gif = input.gifUrl ?? null
  if (gif !== null) {
    if (text || typeof gif !== 'string' || gif.length > 1500 || !URL.canParse(gif) || new URL(gif).protocol !== 'https:') {
      fail(400, 'Liên kết GIF không hợp lệ.')
    }
  } else if (!text || text.length > 500) fail(400, 'Tin nhắn cần có từ 1 đến 500 ký tự.')
  return { id: randomUUID(), participantId: actor.id, participantName: actor.name, text, gif, sentAt: Date.now() }
}

export function createRoomService() {
  const rooms = new Map()
  function sweep() {
    for (const room of rooms.values()) {
      if (Date.now() - room.active > 12 * 60 * 60 * 1000) rooms.delete(room.code)
    }
  }
  function dispatch(method, path, auth, data = {}) {
    const post = method === 'POST'
    if (post && path === '/rooms') {
      const host = member(data, 'X')
      let code
      do { code = randomBytes(3).toString('hex').toUpperCase() } while (rooms.has(code))
      const room = { code, members: [host], phase: 'lobby', revision: 1, round: 1,
        game: newGame(), messages: [], votes: [], active: Date.now() }
      rooms.set(code, room)
      return { ...snapshot(room, host), token: host.token }
    }
    const route = path.match(/^\/rooms\/([0-9A-F]{6})(?:\/(join|move|ready|chat|rematch|leave))?$/)
    const room = route && rooms.get(route[1])
    if (!room) fail(404, 'Phòng đã đóng hoặc mã phòng không đúng.')
    const action = route[2]
    if (post && action === 'join') {
      const spectating = data.role === 'spectator'
      if (!spectating && room.members.some(m => m.mark === 'O')) fail(409, 'Đã đủ hai người chơi. Bạn có thể vào xem.')
      if (room.members.length >= 32) fail(409, 'Phòng đã đầy.')
      const entrant = member(data, spectating ? null : 'O')
      room.members.push(entrant)
      room.revision++
      room.active = Date.now()
      return { ...snapshot(room, entrant), token: entrant.token }
    }
    const actor = room.members.find(m => auth === 'Bearer ' + m.token)
    if (!actor) fail(403, 'Phiên tham gia phòng đã kết thúc.')
    room.active = actor.lastSeen = Date.now()
    if (method === 'GET' && !action) return snapshot(room, actor)
    if (!post || !action) fail(404, 'Yêu cầu không hợp lệ.')
    if (action === 'leave') {
      if (actor.mark === 'X') rooms.delete(room.code)
      else {
        room.members = room.members.filter(m => m !== actor)
        if (actor.mark) {
          room.phase = 'lobby'
          room.game = newGame()
          room.round++
          room.votes = []
          room.members.forEach(m => { m.ready = false })
        }
        room.revision++
      }
      return { left: true }
    }
    let message
    if (action === 'chat') {
      message = chatMessage(actor, data)
      room.messages.push(message)
      if (room.messages.length > 100) room.messages.shift()
    } else {
      if (!actor.mark) fail(403, 'Khán giả chỉ có thể xem và trò chuyện.')
      if (data.round !== room.round) fail(409, 'Ván chơi đã thay đổi.')
      if (action === 'ready') {
        if (room.phase !== 'lobby') fail(409, 'Ván đấu đã bắt đầu.')
        actor.ready = true
        if (room.members.filter(m => m.mark && m.ready).length === 2) room.phase = 'playing'
      } else if (action === 'move') {
        if (room.phase !== 'playing') fail(409, 'Ván đấu chưa bắt đầu hoặc đã kết thúc.')
        try { play(room.game, actor.mark, data.board, data.cell, data.ply) }
        catch (err) { fail(409, err.message) }
        if (room.game.winner) room.phase = 'finished'
      } else if (action === 'rematch') {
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
    room.revision++
    return { ...snapshot(room, actor), ...(message && { message }) }
  }
  return { dispatch, sweep }
}
