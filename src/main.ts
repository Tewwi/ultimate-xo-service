import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import type { CorsOptionsDelegate } from '@nestjs/common/interfaces/external/cors-options.interface.js'
import { AppModule } from './app.module.js'
import { roomRoute } from './rooms/room.protocol.js'
import { RoomsService } from './rooms/rooms.service.js'

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bodyParser: false })
  const { port, corsOrigins } = app.get(RoomsService).config
  const roomCors: CorsOptionsDelegate<{ path: string }> = (request, callback) => {
    callback(null, {
      origin: request.path === '/rooms' || roomRoute.test(request.path) ? corsOrigins : false,
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Authorization', 'Content-Type'],
    })
  }
  app.enableCors(roomCors)
  app.enableShutdownHooks()
  await app.listen(port)
}

void bootstrap()
