export function fail(status, message) {
  throw Object.assign(new Error(message), { status })
}

export async function body(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    chunks.push(chunk)
    if (size > 8192) fail(413, 'Dữ liệu quá lớn.')
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch { /* Invalid request below. */ }
  fail(400, 'Dữ liệu không hợp lệ.')
}
