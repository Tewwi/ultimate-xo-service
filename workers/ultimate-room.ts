import { DurableObject } from 'cloudflare:workers'
import { reserveRevocations, sendRevocation, settleRevocation } from '../src/chat/chat-revocations.js'
import {
  command, createRoom, expireRoom, getMemberName, roomLifetime, type RoomAction, type RoomSlot,
} from '../src/rooms/room.js'
import { RoomError, type Input } from '../src/rooms/room.protocol.js'
import type { RoomReply, WorkerEnv } from './index.js'

const stateKey = 'room-slot'

export class UltimateRoom extends DurableObject<WorkerEnv> {
  create(code: string, input: Input) {
    return this.execute((slot, now) => createRoom(slot, code, input, now))
  }

  run(action: RoomAction, authorization: string | null, input: Input) {
    return this.execute((slot, now) => command(slot, action, authorization, input, now))
  }

  async memberName(chatRoomId: string, participantId: string) {
    const slot = this.ctx.storage.kv.get<RoomSlot>(stateKey)
    const room = slot?.room
    if (!room || room.active + roomLifetime <= Date.now()) return null
    return getMemberName(room, chatRoomId, participantId)
  }

  async alarm() {
    const now = Date.now()
    const { result: jobs, deadline } = this.update(slot => {
      expireRoom(slot, now)
      return reserveRevocations(slot.jobs, now)
    })
    // Record the next attempt before contacting Chat, so an interrupted delivery still retries.
    await this.schedule(deadline)
    const outcomes = await Promise.all(jobs.map(async job => ({
      job,
      outcome: await sendRevocation(job, this.env.CHAT_SHARED_SECRET, 'https://chat.internal',
        request => this.env.CHAT.fetch(request)),
    })))
    if (!outcomes.length) return
    const next = this.update(slot => {
      for (const { job, outcome } of outcomes) settleRevocation(slot.jobs, job, outcome)
    })
    await this.schedule(next.deadline)
  }

  private async execute<T>(operation: (slot: RoomSlot, now: number) => T): Promise<RoomReply<T>> {
    const now = Date.now()
    const { result, deadline } = this.update<RoomReply<T>>(slot => {
      expireRoom(slot, now)
      try {
        return { ok: true, value: operation(slot, now) }
      } catch (error) {
        if (!(error instanceof RoomError)) throw error
        return { ok: false, status: error.status, message: error.message }
      }
    })
    await this.schedule(deadline)
    return result
  }

  private update<T>(operation: (slot: RoomSlot) => T) {
    const storage = this.ctx.storage
    return storage.transactionSync(() => {
      const previous = storage.kv.get<RoomSlot>(stateKey)
      const slot: RoomSlot = previous ?? { jobs: [] }
      const result = operation(slot)
      if (slot.room || slot.jobs.length) storage.kv.put(stateKey, slot)
      else if (previous) storage.kv.delete(stateKey)
      let deadline = slot.room ? slot.room.active + roomLifetime : Infinity
      for (const job of slot.jobs) {
        if (job.nextAt !== null) deadline = Math.min(deadline, job.nextAt)
      }
      return { result, deadline }
    })
  }

  private schedule(deadline: number) {
    return Number.isFinite(deadline) ? this.ctx.storage.setAlarm(deadline) : this.ctx.storage.deleteAlarm()
  }
}
