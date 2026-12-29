import http from 'node:http'
import { randomBytes, randomUUID } from 'node:crypto'
import { newGame, play } from './game.js'

const rooms = new Map()
const idleLimit = 12 * 60 * 60 * 1000
setInterval(() => {
  for (const [code, room] of rooms) {
    if (Date.now() - room.active > idleLimit) rooms.delete(code)
  }
}, 60_000).unref()

function fail(status, message) {
  throw Object.assign(new Error(message), { status })
}

async function body(req) {
  let data = ''
  for await (const chunk of req) {
    data += chunk
    if (data.length > 2048) fail(413, 'Dữ liệu quá lớn.')
  }
  try {
    const value = JSON.parse(data || '{}')
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch { /* Invalid request below. */ }
  fail(400, 'Dữ liệu không hợp lệ.')
}

function snapshot(room, mark) {
  return { code: room.code, ready: Boolean(room.O), mark, game: room.game }
}

async function handle(req) {
  const post = req.method === 'POST'
  const path = req.url.split('?')[0]
  if (post && path === '/rooms') {
    let code
    do { code = randomBytes(3).toString('hex').toUpperCase() } while (rooms.has(code))
    const room = { code, X: randomUUID(), O: null, game: newGame(), active: Date.now() }
    rooms.set(code, room)
    return { ...snapshot(room, 'X'), token: room.X }
  }
  const route = path.match(/^\/rooms\/([0-9A-F]{6})(?:\/(join|move))?$/)
  const room = route && rooms.get(route[1])
  if (!room) fail(404, 'Không tìm thấy phòng hoặc phòng đã hết hạn.')
  const action = route[2]
  if (post && action === 'join') {
    if (room.O) fail(409, 'Phòng đã đủ hai người.')
    room.O = randomUUID()
    room.active = Date.now()
    return { ...snapshot(room, 'O'), token: room.O }
  }
  const auth = req.headers.authorization
  const mark = ['X', 'O'].find(key => room[key] && auth === 'Bearer ' + room[key])
  if (!mark) fail(403, 'Bạn cần tham gia phòng.')
  if (post && action === 'move') {
    const { board, cell, ply } = await body(req)
    if (!room.O) fail(409, 'Đang chờ đối thủ.')
    try { play(room.game, mark, board, cell, ply) }
    catch (err) { fail(409, err.message) }
  } else if (req.method !== 'GET' || action) fail(404, 'Yêu cầu không hợp lệ.')
  room.active = Date.now()
  return snapshot(room, mark)
}

http.createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  try { res.end(JSON.stringify(await handle(req))) }
  catch (err) {
    res.statusCode = err.status || 500
    res.end(JSON.stringify({ error: err.status ? err.message : 'Lỗi máy chủ.' }))
  }
}).listen(Number(process.env.PORT || 3006))
