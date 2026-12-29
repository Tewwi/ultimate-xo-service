import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { SignJWT } from 'jose'
import { fail } from '../rooms/room.protocol.js'

export const gameKey = 'uwu-ultimate-xo'
export const membershipPath = '/internal/chat/membership'
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function createChatRoomId(code: string): string {
  return code.toLowerCase() + crypto.randomUUID().slice(6)
}

export function validSharedSecret(value?: string): value is string {
  return typeof value === 'string' && /^[!-~]{32,}$/.test(value)
}

export function deriveChatSecret(root: string, purpose: 'ticket' | 'membership' | 'callback') {
  return createHmac('sha256', root).update(JSON.stringify(['uwu-chat:v1', gameKey, purpose])).digest('hex')
}

function requireSecret(root?: string): string {
  if (!validSharedSecret(root)) fail(503, 'CHAT_UNAVAILABLE')
  return root
}

export async function issueChatTicket(root: string | undefined, chatRoomId: string, participantId: string) {
  const key = new TextEncoder().encode(deriveChatSecret(requireSecret(root), 'ticket'))
  const now = Math.floor(Date.now() / 1000)
  const expires = now + 300
  const ticket = await new SignJWT({ gameKey, chatRoomId, participantId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(gameKey)
    .setAudience('uwu-chat')
    .setIssuedAt(now)
    .setExpirationTime(expires)
    .sign(key)
  return { ticket, chatRoomId, expiresAt: new Date(expires * 1000).toISOString() }
}

export function authorizeMembership(root: string | undefined, authorization: string | null) {
  const expected = 'Bearer ' + deriveChatSecret(requireSecret(root), 'membership')
  const digest = (value: string) => createHash('sha256').update(value).digest()
  if (!timingSafeEqual(digest(authorization ?? ''), digest(expected))) fail(401, 'UNAUTHORIZED')
}

export function membershipInput(input: Record<string, unknown>) {
  const { chatRoomId, participantId } = input
  if (Object.keys(input).length !== 2 || typeof chatRoomId !== 'string' || !uuidV4.test(chatRoomId) ||
      typeof participantId !== 'string' || !uuidV4.test(participantId)) fail(400, 'INVALID_PAYLOAD')
  return { code: chatRoomId.slice(0, 6).toUpperCase(), chatRoomId: chatRoomId.toLowerCase(), participantId }
}
