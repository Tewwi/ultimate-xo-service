import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common'
import { reserveRevocations, sendRevocation, settleRevocation } from '../chat/chat-revocations.js'
import { environment } from '../config/environment.js'
import { command, createRoom, expireRoom, getMemberName, type RoomAction, type RoomSlot } from './room.js'
import type { Rooms } from './room-http.js'
import type { Input } from './room.protocol.js'

@Injectable()
export class RoomsService implements Rooms, OnModuleInit, OnModuleDestroy {
  readonly config = environment()
  private readonly slots = new Map<string, RoomSlot>()
  private maintenance?: ReturnType<typeof setInterval>
  private maintaining = false

  onModuleInit() {
    this.maintenance = setInterval(() => {
      void this.maintain().catch(error => console.error('Ultimate XO room cleanup failed', error))
    }, 1000).unref()
  }

  onModuleDestroy() {
    clearInterval(this.maintenance)
  }

  create(code: string, input: Input) {
    const now = Date.now()
    const slot = this.slots.get(code) ?? { jobs: [] }
    expireRoom(slot, now)
    const result = createRoom(slot, code, input, now)
    this.slots.set(code, slot)
    return result
  }

  run(code: string, action: RoomAction, authorization: string | null, input: Input) {
    const now = Date.now()
    const slot = this.slots.get(code) ?? { jobs: [] }
    expireRoom(slot, now)
    return command(slot, action, authorization, input, now)
  }

  memberName(code: string, chatRoomId: string, participantId: string) {
    const slot = this.slots.get(code)
    if (slot) expireRoom(slot, Date.now())
    return getMemberName(slot?.room, chatRoomId, participantId)
  }

  private async maintain() {
    if (this.maintaining) return
    this.maintaining = true
    try {
      const now = Date.now()
      for (const [code, slot] of this.slots) {
        expireRoom(slot, now)
        if (this.config.secret) {
          const jobs = reserveRevocations(slot.jobs, now)
          await Promise.all(jobs.map(async job => {
            const outcome = await sendRevocation(job, this.config.secret, this.config.chatOrigin, fetch)
            settleRevocation(slot.jobs, job, outcome)
          }))
        }
        if (!slot.room && (!this.config.secret || slot.jobs.length === 0)) this.slots.delete(code)
      }
    } finally {
      this.maintaining = false
    }
  }
}
