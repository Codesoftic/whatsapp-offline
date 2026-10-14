import './polyfill.js'
import { EventEmitter } from 'node:events'
import QRCode from 'qrcode'
import qrcodeTerminal from 'qrcode-terminal'
import { ConsoleLogger, WaClient } from 'zapo-js'
import { getSessionStore } from './store.js'
import type { SessionInfo, SessionStatus } from './types.js'

export interface SessionInstance {
  id: string
  client: WaClient
  status: SessionStatus
  info: SessionInfo
  qrCode?: string
  qrCodeRaw?: string
  pairingCode?: string
  recentMessages: Array<{
    id: string
    from: string
    text?: string
    timestamp: number
  }>
  reconnectAttempts: number
}

export class SessionManager extends EventEmitter {
  private sessions: Map<string, SessionInstance> = new Map()

  public getSession(sessionId: string): SessionInstance | undefined {
    return this.sessions.get(sessionId)
  }

  public getClient(sessionId: string): WaClient {
    const session = this.sessions.get(sessionId)
    if (!session || !session.client) {
      throw new Error(`Session "${sessionId}" is not initialized or connected.`)
    }
    return session.client
  }

  public listSessions(): SessionInfo[] {
    return Array.from(this.sessions.values()).map((s) => s.info)
  }

  public getSessionInfo(sessionId: string): SessionInfo {
    const session = this.sessions.get(sessionId)
    if (!session) {
      return {
        id: sessionId,
        status: 'disconnected'
      }
    }
    return session.info
  }

  /**
   * Initializes and connects a WhatsApp session.
   */
  public async connectSession(sessionId: string = 'default'): Promise<SessionInfo> {
    let instance = this.sessions.get(sessionId)

    if (instance && (instance.status === 'connected' || instance.status === 'connecting')) {
      return instance.info
    }

    const store = getSessionStore(sessionId)
    const logger = new ConsoleLogger('warn')

    const client = new WaClient(
      {
        store,
        sessionId,
        connectTimeoutMs: 20_000,
        deviceBrowser: 'Chrome',
        deviceOsDisplayName: 'Antigravity Zap',
        history: {
          enabled: true,
          requireFullSync: false
        }
      },
      logger
    )

    const info: SessionInfo = {
      id: sessionId,
      status: 'connecting'
    }

    instance = {
      id: sessionId,
      client,
      status: 'connecting',
      info,
      recentMessages: [],
      reconnectAttempts: 0
    }

    this.sessions.set(sessionId, instance)
    this.emit('session_update', info)

    // Setup event listeners on the WaClient
    client.on('auth_qr', async ({ qr, ttlMs }) => {
      if (!instance) return
      instance.status = 'qr_ready'
      instance.qrCodeRaw = qr

      try {
        instance.qrCode = await QRCode.toDataURL(qr, {
          margin: 2,
          scale: 6,
          color: {
            dark: '#111827',
            light: '#FFFFFF'
          }
        })
      } catch (err) {
        console.error('[Session] Error generating QR image data URL:', err)
      }

      instance.info.status = 'qr_ready'
      instance.info.qrCode = instance.qrCode
      instance.info.qrCodeRaw = qr

      // Print in terminal for direct scanning
      console.log(`\n======================================================`)
      console.log(`  [WhatsApp QR Code - Session: ${sessionId}] (TTL: ${Math.round(ttlMs / 1000)}s)`)
      console.log(`======================================================`)
      qrcodeTerminal.generate(qr, { small: true }, (ascii: string) => {
        console.log(ascii)
      })
      console.log(`Open WhatsApp on your phone -> Linked Devices -> Link a Device\n`)

      this.emit('session_update', instance.info)
    })

    client.on('auth_pairing_code', ({ code }) => {
      if (!instance) return
      instance.status = 'pairing_code_ready'
      instance.pairingCode = code
      instance.info.status = 'pairing_code_ready'
      instance.info.pairingCode = code

      console.log(`\n[Session: ${sessionId}] Pairing Code: ${code}\n`)
      this.emit('session_update', instance.info)
    })

    client.on('auth_paired', ({ credentials }) => {
      if (!instance) return
      const meJid = credentials?.meJid || ''
      const phone = meJid.split('@')[0]?.split(':')[0] || ''

      instance.info.meJid = meJid
      instance.info.phone = phone
      console.log(`[Session: ${sessionId}] Paired with WhatsApp account: ${phone || meJid}`)
      this.emit('session_update', instance.info)
    })

    client.on('connection', (event: any) => {
      if (!instance) return

      if (event.status === 'open') {
        const credentials = client.getCredentials()
        const meJid = credentials?.meJid || instance.info.meJid || ''
        const phone = meJid.split('@')[0]?.split(':')[0] || instance.info.phone || ''

        instance.status = 'connected'
        instance.reconnectAttempts = 0
        instance.info.status = 'connected'
        instance.info.meJid = meJid
        instance.info.phone = phone
        instance.info.connectedAt = new Date().toISOString()
        instance.info.qrCode = undefined
        instance.info.pairingCode = undefined

        console.log(`✅ [Session: ${sessionId}] Connected successfully! Account: ${phone}`)
        this.emit('session_update', instance.info)
      } else if (event.status === 'closed') {
        instance.status = 'disconnected'
        instance.info.status = 'disconnected'
        instance.info.lastError = event.reason ? String(event.reason) : undefined

        console.log(`⚠️ [Session: ${sessionId}] Connection closed:`, event.reason)
        this.emit('session_update', instance.info)
      }
    })

    client.on('message', (event) => {
      if (!instance) return
      let text = event.message?.conversation || event.message?.extendedTextMessage?.text || ''
      const from = event.key?.remoteJid || 'unknown'

      instance.recentMessages.unshift({
        id: event.key?.id || String(Date.now()),
        from,
        text,
        timestamp: Date.now()
      })

      if (instance.recentMessages.length > 50) {
        instance.recentMessages.pop()
      }

      this.emit('message', {
        sessionId,
        from,
        text,
        key: event.key
      })
    })

    try {
      await client.connect()
    } catch (err: any) {
      instance.status = 'error'
      instance.info.status = 'error'
      instance.info.lastError = err.message
      this.emit('session_update', instance.info)
      console.error(`[Session: ${sessionId}] Connect error:`, err.message)
    }

    return instance.info
  }

  /**
   * Request an 8-character pairing code using a phone number.
   */
  public async requestPairingCode(sessionId: string, phoneNumber: string): Promise<string> {
    const session = this.sessions.get(sessionId)
    if (!session || !session.client) {
      throw new Error(`Session "${sessionId}" is not connected. Please connect session first.`)
    }

    const digits = phoneNumber.replace(/\D/g, '')
    if (!digits || digits.length < 7) {
      throw new Error('Please provide a valid international phone number with country code.')
    }

    const code = await session.client.auth.requestPairingCode(digits)
    session.pairingCode = code
    session.info.status = 'pairing_code_ready'
    session.info.pairingCode = code
    this.emit('session_update', session.info)
    return code
  }

  /**
   * Disconnect an active session gracefully.
   */
  public async disconnectSession(sessionId: string) {
    const session = this.sessions.get(sessionId)
    if (session) {
      await session.client.disconnect().catch(() => {})
      session.status = 'disconnected'
      session.info.status = 'disconnected'
      this.emit('session_update', session.info)
    }
  }

  /**
   * Unlink/log out companion session completely.
   */
  public async logoutSession(sessionId: string) {
    const session = this.sessions.get(sessionId)
    if (session) {
      await session.client.logout().catch(() => {})
      this.sessions.delete(sessionId)
      this.emit('session_removed', sessionId)
    }
  }
}
