import { deriveChatSecret, validSharedSecret } from './chat-access.js'

export type Revocation = { eventId: string; chatRoomId: string } &
  ({ participantId: string; reason: 'left' } | { participantId?: never })

export interface ChatJob {
  event: Revocation
  createdAt: number
  nextAt: number | null
  attempts: number
}
type DeliveryOutcome = 'accepted' | 'blocked' | 'retry'

export function queueRevocation(jobs: ChatJob[], now: number, chatRoomId: string, participantId?: string) {
  const identity = { eventId: crypto.randomUUID(), chatRoomId }
  const event: Revocation = participantId ? { ...identity, participantId, reason: 'left' } : identity
  jobs.push({ event, createdAt: now, nextAt: now, attempts: 0 })
}

export function reserveRevocations(jobs: ChatJob[], now: number) {
  const due: ChatJob[] = []
  for (const job of jobs) {
    if (job.nextAt === null || job.nextAt > now) continue
    if (now - job.createdAt >= 24 * 60 * 60 * 1000) {
      job.nextAt = null
      console.error('Chat revocation exceeded retry window', job.event.eventId)
      continue
    }
    job.attempts++
    const delay = Math.min(5000 * 2 ** (job.attempts - 1), 300_000)
    job.nextAt = now + delay
    due.push({ ...job })
    if (due.length === 10) break
  }
  return due
}

export function settleRevocation(jobs: ChatJob[], sent: ChatJob, outcome: DeliveryOutcome) {
  const index = jobs.findIndex(job => job.event.eventId === sent.event.eventId && job.attempts === sent.attempts)
  if (index === -1) return
  if (outcome === 'accepted') jobs.splice(index, 1)
  if (outcome === 'blocked') jobs[index].nextAt = null
}

export async function sendRevocation(
  job: ChatJob,
  root: string | undefined,
  origin: string,
  fetchChat: (request: Request) => Promise<Response>,
): Promise<DeliveryOutcome> {
  if (!validSharedSecret(root)) return 'retry'
  const path = job.event.participantId ? '/internal/chat/members/remove' : '/internal/chat/rooms/close'
  try {
    const response = await fetchChat(new Request(new URL(path, origin), {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(2000),
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + deriveChatSecret(root, 'callback'),
      },
      body: JSON.stringify(job.event),
    }))
    await response.body?.cancel()
    if (response.status === 202) return 'accepted'
    if (response.status < 500 && response.status !== 429) {
      console.error('Chat revocation rejected', job.event.eventId, response.status)
      return 'blocked'
    }
  } catch { /* The next delivery attempt uses the same event ID and payload. */ }
  return 'retry'
}
