import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module.js'
import { RoomsService } from './rooms/rooms.service.js'

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bodyParser: false })
  app.enableShutdownHooks()
  await app.listen(app.get(RoomsService).config.port)
}

void bootstrap()
