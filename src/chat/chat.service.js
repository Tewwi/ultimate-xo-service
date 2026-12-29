import { randomUUID } from 'node:crypto'
import { fail } from '../rooms/room.protocol.js'

export function chatMessage(actor, input) {
  const text = typeof input.text === 'string' ? input.text.trim() : ''
  const gif = input.gifUrl ?? null
  if (gif !== null) {
    if (text || typeof gif !== 'string' || gif.length > 1500 || !URL.canParse(gif) || new URL(gif).protocol !== 'https:') {
      fail(400, 'Liên kết GIF không hợp lệ.')
    }
  } else if (!text || text.length > 500) fail(400, 'Tin nhắn cần có từ 1 đến 500 ký tự.')
  return { id: randomUUID(), participantId: actor.id, participantName: actor.name, text, gif, sentAt: Date.now() }
}
