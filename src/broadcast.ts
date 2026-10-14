import { EventEmitter } from 'node:events'
import type { WaClient } from 'zapo-js'
import type {
  BroadcastJobConfig,
  BroadcastProgress,
  BroadcastRecipient
} from './types.js'
import { sendMediaMessage, sendTextMessage, simulateTyping } from './messaging.js'

function interpolateTemplate(template: string, recipient: BroadcastRecipient): string {
  let result = template
  result = result.replace(/\{\{\s*name\s*\}\}/gi, recipient.name || 'Valued Contact')
  result = result.replace(/\{\{\s*phone\s*\}\}/gi, recipient.phone || '')

  if (recipient.customVars) {
    for (const [key, value] of Object.entries(recipient.customVars)) {
      const regex = new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`, 'gi')
      result = result.replace(regex, value)
    }
  }

  return result
}

function getRandomDelay(minMs: number, maxMs: number): number {
  if (minMs >= maxMs) return minMs
  return Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs
}

export class BroadcastEngine extends EventEmitter {
  private currentJob: BroadcastProgress | null = null
  private isPaused: boolean = false
  private isCancelled: boolean = false

  public getProgress(): BroadcastProgress | null {
    return this.currentJob
  }

  public isRunning(): boolean {
    return this.currentJob?.status === 'running'
  }

  public pause(): boolean {
    if (this.currentJob && this.currentJob.status === 'running') {
      this.isPaused = true
      this.currentJob.status = 'paused'
      this.emit('status_change', this.currentJob)
      return true
    }
    return false
  }

  public resume(): boolean {
    if (this.currentJob && this.currentJob.status === 'paused') {
      this.isPaused = false
      this.currentJob.status = 'running'
      this.emit('status_change', this.currentJob)
      return true
    }
    return false
  }

  public stop(): boolean {
    if (this.currentJob && (this.currentJob.status === 'running' || this.currentJob.status === 'paused')) {
      this.isCancelled = true
      this.currentJob.status = 'cancelled'
      this.currentJob.finishedAt = Date.now()
      this.emit('status_change', this.currentJob)
      return true
    }
    return false
  }

  /**
   * Run a broadcast job sequentially with humanized delays.
   */
  public async startBroadcast(client: WaClient, config: BroadcastJobConfig): Promise<BroadcastProgress> {
    if (this.isRunning()) {
      throw new Error('A broadcast task is already running. Please pause or wait for it to complete.')
    }

    const jobId = `job_${Date.now()}`
    this.isPaused = false
    this.isCancelled = false

    this.currentJob = {
      jobId,
      status: 'running',
      total: config.recipients.length,
      sent: 0,
      failed: 0,
      startedAt: Date.now(),
      logs: []
    }

    this.emit('start', this.currentJob)

    const runLoop = async () => {
      for (let i = 0; i < config.recipients.length; i++) {
        if (this.isCancelled) {
          break
        }

        // Wait while paused
        while (this.isPaused && !this.isCancelled) {
          await new Promise((resolve) => setTimeout(resolve, 500))
        }

        if (this.isCancelled) {
          break
        }

        const recipient = config.recipients[i]
        if (!recipient || !recipient.phone) continue

        this.currentJob!.currentRecipient = recipient.phone
        this.emit('progress', this.currentJob)

        const personalizedText = interpolateTemplate(config.messageText, recipient)

        try {
          // 1. Simulate typing indicator if enabled
          if (config.simulateTyping) {
            await simulateTyping(client, recipient.phone, 1200)
          }

          // 2. Send media or text message
          if (config.media) {
            await sendMediaMessage(client, recipient.phone, {
              ...config.media,
              caption: personalizedText || config.media.caption
            })
          } else {
            await sendTextMessage(client, recipient.phone, personalizedText)
          }

          this.currentJob!.sent++
          const logEntry = {
            timestamp: Date.now(),
            phone: recipient.phone,
            status: 'sent' as const
          }
          this.currentJob!.logs.push(logEntry)
          this.emit('log', logEntry)
        } catch (error: any) {
          this.currentJob!.failed++
          const logEntry = {
            timestamp: Date.now(),
            phone: recipient.phone,
            status: 'failed' as const,
            error: error?.message || 'Unknown send failure'
          }
          this.currentJob!.logs.push(logEntry)
          this.emit('log', logEntry)
        }

        this.emit('progress', this.currentJob)

        // 3. Staggered delay before next message to respect rate limits
        if (i < config.recipients.length - 1 && !this.isCancelled) {
          const delayTime = getRandomDelay(config.minDelayMs, config.maxDelayMs)
          await new Promise((resolve) => setTimeout(resolve, delayTime))
        }
      }

      if (!this.isCancelled) {
        this.currentJob!.status = 'completed'
      }
      this.currentJob!.finishedAt = Date.now()
      this.emit('done', this.currentJob)
    }

    // Launch execution asynchronously
    void runLoop()

    return this.currentJob
  }
}
