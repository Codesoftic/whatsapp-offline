import { EventEmitter } from 'node:events'
import type { WaClient } from 'zapo-js'
import type { WarmerConfig, WarmerStatus } from './types.js'
import { sendTextMessage, simulateTyping } from './messaging.js'

const DEFAULT_TEMPLATES = [
  'Hi there! Hope you are having a productive day.',
  'Checking in on the project updates.',
  'Thanks for following up, will get back shortly.',
  'Hello! How is everything going?',
  'Quick note to confirm our schedule for today.',
  'Appreciate the quick response earlier!',
  'Let me know when you have 5 minutes to chat.'
]

export class WhatsAppWarmer extends EventEmitter {
  private status: WarmerStatus = {
    active: false,
    sentCount: 0,
    targetCount: 0,
    logs: []
  }
  private timer: NodeJS.Timeout | null = null

  public getStatus(): WarmerStatus {
    return this.status
  }

  public isActive(): boolean {
    return this.status.active
  }

  public stop() {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.status.active = false
    this.emit('status_change', this.status)
  }

  /**
   * Starts warm-up interaction loop across designated numbers.
   */
  public start(client: WaClient, config: WarmerConfig) {
    if (this.status.active) {
      throw new Error('Warmer is already active.')
    }

    if (!config.targetNumbers || config.targetNumbers.length === 0) {
      throw new Error('At least one target test phone number is required for warming.')
    }

    const templates =
      config.messageTemplates && config.messageTemplates.length > 0
        ? config.messageTemplates
        : DEFAULT_TEMPLATES

    this.status = {
      active: true,
      sentCount: 0,
      targetCount: config.targetNumbers.length,
      startedAt: Date.now(),
      logs: []
    }

    this.emit('start', this.status)

    let currentIndex = 0

    const scheduleNext = () => {
      if (!this.status.active) return

      const minMs = Math.max(10000, (config.intervalSecMin || 15) * 1000)
      const maxMs = Math.max(minMs, (config.intervalSecMax || 45) * 1000)
      const delay = Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs

      this.timer = setTimeout(async () => {
        if (!this.status.active) return

        const targetPhone = config.targetNumbers[currentIndex % config.targetNumbers.length]
        currentIndex++

        const randomTemplate = templates[Math.floor(Math.random() * templates.length)]

        try {
          // 1. Send presence available
          await client.presence.send('available').catch(() => {})

          // 2. Typing indicator
          if (config.simulateTyping) {
            await simulateTyping(client, targetPhone, 2000)
          }

          // 3. Send text message
          await sendTextMessage(client, targetPhone, randomTemplate)

          this.status.sentCount++
          this.status.lastSentAt = Date.now()

          const logEntry = {
            timestamp: Date.now(),
            phone: targetPhone,
            text: randomTemplate
          }
          this.status.logs.push(logEntry)
          this.emit('interaction', logEntry)
          this.emit('progress', this.status)
        } catch (err: any) {
          console.warn(`[Warmer] Failed to send to ${targetPhone}:`, err.message)
        }

        // Schedule next step
        scheduleNext()
      }, delay)
    }

    scheduleNext()
  }
}
