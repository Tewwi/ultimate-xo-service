import http from 'node:http'
import { port } from './config/environment.js'
import { createRoomsHandler } from './rooms/rooms.controller.js'
import { createRoomService } from './rooms/rooms.service.js'

const service = createRoomService()
setInterval(service.sweep, 60_000).unref()
http.createServer(createRoomsHandler(service)).listen(port)
