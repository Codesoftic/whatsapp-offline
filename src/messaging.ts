import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import type { WaClient } from 'zapo-js'
import type {
  SendMediaMessageOptions,
  SendPollOptions,
  SendTextMessageOptions
} from './types.js'
import { APP_CONFIG } from './config.js'

/**
 * Normalizes any phone number or JID to standard WhatsApp JID format:
 * e.g. "1234567890" -> "1234567890@s.whatsapp.net"
 * "123456-7890@g.us" -> remains as is
 */
export function formatJid(input: string): string {
  const trimmed = input.trim()
  if (trimmed.includes('@s.whatsapp.net') || trimmed.includes('@g.us') || trimmed.includes('@newsletter')) {
    return trimmed
  }
  const digits = trimmed.replace(/\D/g, '')
  if (!digits) {
    throw new Error(`Invalid phone number or JID: "${input}"`)
  }
  return `${digits}@s.whatsapp.net`
}

/**
 * Helper to resolve media input (Buffer, Data URI, URL, or File path) to a usable file or buffer.
 */
async function resolveMediaInput(media: string | Buffer): Promise<{ mediaPathOrBuffer: string | Buffer; mimetype?: string }> {
  if (Buffer.isBuffer(media)) {
    return { mediaPathOrBuffer: media }
  }

  if (typeof media === 'string') {
    // 1. If it's a local file that exists, pass path directly (streaming mode)
    if (existsSync(media)) {
      return { mediaPathOrBuffer: media }
    }

    // 2. Base64 data URL
    if (media.startsWith('data:')) {
      const match = media.match(/^data:([^;]+);base64,(.+)$/)
      if (match && match[1] && match[2]) {
        const mimetype = match[1]
        const buffer = Buffer.from(match[2], 'base64')
        const tempDir = join(APP_CONFIG.dataDir, 'temp')
        mkdirSync(tempDir, { recursive: true })
        const tempFilePath = join(tempDir, `temp_${Date.now()}_${randomBytes(4).toString('hex')}`)
        writeFileSync(tempFilePath, buffer)
        return { mediaPathOrBuffer: tempFilePath, mimetype }
      }
    }

    // 3. HTTP / HTTPS URL
    if (media.startsWith('http://') || media.startsWith('https://')) {
      const response = await fetch(media)
      if (!response.ok) {
        throw new Error(`Failed to fetch media from URL (${response.status}): ${media}`)
      }
      const arrayBuffer = await response.arrayBuffer()
      const buffer = Buffer.from(arrayBuffer)
      const mimetype = response.headers.get('content-type') || undefined
      const tempDir = join(APP_CONFIG.dataDir, 'temp')
      mkdirSync(tempDir, { recursive: true })
      const tempFilePath = join(tempDir, `temp_${Date.now()}_${randomBytes(4).toString('hex')}`)
      writeFileSync(tempFilePath, buffer)
      return { mediaPathOrBuffer: tempFilePath, mimetype }
    }
  }

  return { mediaPathOrBuffer: media }
}

/**
 * Send a plain text message to a user or group.
 */
export async function sendTextMessage(
  client: WaClient,
  to: string,
  text: string,
  options?: any
) {
  const jid = formatJid(to)
  return await client.message.send(jid, text, options)
}

/**
 * Send an image, video, audio voice note, document or sticker.
 */
export async function sendMediaMessage(
  client: WaClient,
  to: string,
  options: SendMediaMessageOptions
) {
  const jid = formatJid(to)
  const resolved = await resolveMediaInput(options.media)
  const mimetype = options.mimetype || resolved.mimetype

  const payload: any = {
    type: options.type,
    media: resolved.mediaPathOrBuffer
  }

  if (mimetype) payload.mimetype = mimetype
  if (options.caption) payload.caption = options.caption
  if (options.fileName) payload.fileName = options.fileName
  if (options.ptt) payload.ptt = true

  return await client.message.send(jid, payload)
}

/**
 * Send an interactive poll message.
 */
export async function sendPollMessage(
  client: WaClient,
  to: string,
  options: SendPollOptions
) {
  const jid = formatJid(to)
  return await client.message.send(jid, {
    type: 'poll',
    name: options.name,
    options: options.options,
    selectableCount: options.selectableCount ?? 1
  })
}

/**
 * Send an emoji reaction to a message.
 */
export async function sendReaction(
  client: WaClient,
  to: string,
  messageKey: { remoteJid: string; id: string; fromMe?: boolean; participant?: string },
  emoji: string
) {
  const jid = formatJid(to)
  return await client.message.send(jid, {
    type: 'reaction',
    emoji,
    target: {
      remoteJid: messageKey.remoteJid,
      id: messageKey.id,
      fromMe: messageKey.fromMe ?? false,
      participant: messageKey.participant
    }
  })
}

/**
 * Simulate typing indicator in a chat.
 */
export async function simulateTyping(client: WaClient, to: string, durationMs: number = 1500) {
  const jid = formatJid(to)
  try {
    await client.presence.sendChatstate(jid, { state: 'composing' })
    await new Promise((r) => setTimeout(r, durationMs))
  } finally {
    await client.presence.sendChatstate(jid, { state: 'paused' }).catch(() => {})
  }
}
