import { validSharedSecret } from '../chat/chat-access.js'

export function environment() {
  const port = Number(process.env.PORT || 3006)
  const secret = process.env.CHAT_SHARED_SECRET
  const chatOrigin = process.env.CHAT_INTERNAL_ORIGIN || 'http://127.0.0.1:3002'
  if (!Number.isInteger(port) || port < 0 || port > 65_535) throw new Error('Invalid PORT')
  if (secret !== undefined && !validSharedSecret(secret)) throw new Error('Invalid CHAT_SHARED_SECRET')
  if (!['http:', 'https:'].includes(new URL(chatOrigin).protocol)) throw new Error('Invalid CHAT_INTERNAL_ORIGIN')
  return { port, secret, chatOrigin }
}
