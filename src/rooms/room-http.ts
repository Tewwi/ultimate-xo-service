import {
  authorizeMembership, issueChatTicket, membershipInput, membershipPath, validSharedSecret,
} from '../chat/chat-access.js'
import { randomRoomCode, type JoinedRoom, type RoomAction, type RoomOutcome } from './room.js'
import {
  fail, invalidRequest, readInput, respond, roomNotFound, roomRoute, type Input,
} from './room.protocol.js'

type Awaitable<T> = T | Promise<T>
export interface Rooms {
  create(code: string, input: Input): Awaitable<JoinedRoom | null>
  run(code: string, action: RoomAction, authorization: string | null, input: Input): Awaitable<RoomOutcome>
  memberName(code: string, chatRoomId: string, participantId: string): Awaitable<string | null>
}

export interface RoomRequest {
  method: string
  path: string
  authorization: string | null
  body: AsyncIterable<Uint8Array> | null
}

export function handleRoomRequest(request: RoomRequest, rooms: Rooms, secret?: string, chatConfigured = true) {
  return respond(async () => {
    const { method, path, authorization, body } = request
    if (method === 'GET' && path === '/health/ready') {
      if (!validSharedSecret(secret) || !chatConfigured) fail(503, 'CHAT_UNAVAILABLE')
      return { ready: true }
    }
    if (method === 'POST' && path === membershipPath) {
      authorizeMembership(secret, authorization)
      const { code, chatRoomId, participantId } = membershipInput(await readInput(body))
      const name = await rooms.memberName(code, chatRoomId, participantId)
      return name === null ? { isMember: false } : { isMember: true, participantName: name }
    }
    const input = method === 'POST' ? await readInput(body) : {}
    if (method === 'POST' && path === '/rooms') {
      for (let attempt = 0; attempt < 8; attempt++) {
        const result = await rooms.create(randomRoomCode(), input)
        if (result) return result
      }
      fail(503, 'Không thể cấp mã phòng. Hãy thử lại.')
    }

    const route = roomRoute.exec(path)
    if (!route) fail(404, roomNotFound)
    const [, code, suffix] = route
    const action = suffix as Exclude<RoomAction, 'read'> | undefined
    if ((!action && method !== 'GET') || (action && method !== 'POST')) fail(404, invalidRequest)
    const result = await rooms.run(code, action ?? 'read', authorization, input)
    if (result.kind === 'left') return { left: true }
    if (result.kind === 'ticket') {
      if (!chatConfigured) fail(503, 'CHAT_UNAVAILABLE')
      return issueChatTicket(secret, result.chatRoomId, result.participantId)
    }
    return result.value
  })
}
