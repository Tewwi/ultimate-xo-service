import { body } from './room.protocol.js'

export function createRoomsHandler(service) {
  return async (req, res) => {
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
  }
}
