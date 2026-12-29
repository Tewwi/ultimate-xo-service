import http from 'node:http'
import { createRoomService, fail } from './rooms.js'

const service = createRoomService()
setInterval(service.sweep, 60_000).unref()

async function body(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    chunks.push(chunk)
    if (size > 8192) fail(413, 'Dữ liệu quá lớn.')
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch { /* Invalid request below. */ }
  fail(400, 'Dữ liệu không hợp lệ.')
}

http.createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  try {
    const data = req.method === 'POST' ? await body(req) : {}
    res.end(JSON.stringify(service.dispatch(req.method, req.url.split('?')[0], req.headers.authorization, data)))
  }
  catch (err) {
    res.statusCode = err.status || 500
    res.end(JSON.stringify({ error: err.status ? err.message : 'Lỗi máy chủ.' }))
  }
}).listen(Number(process.env.PORT || 3006))
