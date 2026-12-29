import { All, Controller, Inject, Req, Res } from '@nestjs/common'
import type { Request, Response } from 'express'
import { handleRoomRequest } from './room-http.js'
import { RoomsService } from './rooms.service.js'

@Controller()
export class RoomsController {
  constructor(@Inject(RoomsService) private readonly rooms: RoomsService) {}

  @All('{*path}')
  async dispatch(@Req() request: Request, @Res() response: Response) {
    const result = await handleRoomRequest({
      method: request.method,
      path: request.path,
      authorization: request.headers.authorization ?? null,
      body: request.method === 'POST' ? request.iterator({ destroyOnReturn: false }) : null,
    }, this.rooms, this.rooms.config.secret)
    const body = await result.text()
    result.headers.forEach((value, name) => response.setHeader(name, value))
    response.status(result.status).send(body)
    request.resume()
  }
}
