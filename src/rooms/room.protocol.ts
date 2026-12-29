export class RoomError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

export function fail(status: number, message: string): never {
  throw new RoomError(status, message)
}

export type Input = Record<string, unknown>
export const roomRoute = /^\/rooms\/([0-9A-F]{6})(?:\/(join|move|ready|rematch|leave|chat-ticket))?$/
export const roomNotFound = 'Phòng đã đóng hoặc mã phòng không đúng.'
export const invalidRequest = 'Yêu cầu không hợp lệ.'
const invalidInput = 'Dữ liệu không hợp lệ.'

export function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } })
}

export async function respond(operation: () => Promise<unknown>) {
  try {
    return json(await operation())
  } catch (error) {
    if (error instanceof RoomError) return json({ error: error.message }, error.status)
    console.error('Ultimate XO request failed', error)
    return json({ error: 'Lỗi máy chủ.' }, 500)
  }
}

export async function* streamChunks(body: ReadableStream<Uint8Array> | null) {
  if (!body) return
  const reader = body.getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      yield value
    }
  } finally {
    reader.releaseLock()
  }
}

export async function readInput(body: AsyncIterable<Uint8Array> | null): Promise<Input> {
  if (!body) return {}
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  for await (const chunk of body) {
    size += chunk.byteLength
    if (size > 8192) fail(413, 'Dữ liệu quá lớn.')
    text += decoder.decode(chunk, { stream: true })
  }
  text += decoder.decode()

  try {
    const value: unknown = JSON.parse(text || '{}')
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Input
  } catch { /* Return the same error for malformed JSON and invalid body shape. */ }
  fail(400, invalidInput)
}
