import { handleRoomRequest } from '../src/rooms/room-http.js'
import { RoomError, streamChunks } from '../src/rooms/room.protocol.js'
import type { UltimateRoom } from './ultimate-room.js'

export { UltimateRoom } from './ultimate-room.js'

export interface WorkerEnv {
  ROOMS: DurableObjectNamespace<UltimateRoom>
  CHAT: Fetcher
  CHAT_SHARED_SECRET?: string
}

export type RoomReply<T> = { ok: true; value: T } | { ok: false; status: number; message: string }

function unwrap<T>(result: RoomReply<T>): T {
  if (!result.ok) throw new RoomError(result.status, result.message)
  return result.value
}

export default {
  fetch(request: Request, env: WorkerEnv) {
    const room = (code: string) => env.ROOMS.getByName(code)
    return handleRoomRequest({
      method: request.method,
      path: new URL(request.url).pathname,
      authorization: request.headers.get('Authorization'),
      body: streamChunks(request.body),
    }, {
      async create(code, input) { return unwrap(await room(code).create(code, input)) },
      async run(code, action, authorization, input) {
        return unwrap(await room(code).run(action, authorization, input))
      },
      memberName(code, chatRoomId, participantId) {
        return room(code).memberName(chatRoomId, participantId)
      },
    }, env.CHAT_SHARED_SECRET, Boolean(env.CHAT))
  },
} satisfies ExportedHandler<WorkerEnv>
