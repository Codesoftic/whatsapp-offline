import express from 'express'
import cors from 'cors'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { APP_CONFIG } from './config.js'
import { SessionManager } from './sessionManager.js'
import { BroadcastEngine } from './broadcast.js'
import { WhatsAppWarmer } from './warmer.js'
import { LicenseController } from './license.js'
import { sendTextMessage, sendMediaMessage, sendPollMessage } from './messaging.js'
import {
  listAllGroups,
  extractGroupParticipants,
  exportParticipantsToFile
} from './groups.js'

export function createServer(
  sessionManager: SessionManager,
  broadcastEngine: BroadcastEngine,
  warmer: WhatsAppWarmer,
  licenseController: LicenseController
) {
  const app = express()

  app.use(cors())
  app.use(express.json({ limit: '50mb' }))
  app.use(express.urlencoded({ extended: true, limit: '50mb' }))

  // Serve static files for the dashboard
  const publicDir = existsSync(join(process.cwd(), 'public'))
    ? join(process.cwd(), 'public')
    : fileURLToPath(new URL('../public', import.meta.url))
  app.use(express.static(publicDir))

  // Server-Sent Events (SSE) subscribers
  const sseClients: Set<express.Response> = new Set()

  function broadcastEvent(type: string, data: any) {
    const payload = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`
    for (const client of sseClients) {
      try {
        client.write(payload)
      } catch {
        sseClients.delete(client)
      }
    }
  }

  // Subscribe to internal engine events and push to SSE
  sessionManager.on('session_update', (info) => broadcastEvent('session_update', info))
  sessionManager.on('message', (msg) => broadcastEvent('incoming_message', msg))
  broadcastEngine.on('progress', (prog) => broadcastEvent('broadcast_progress', prog))
  broadcastEngine.on('log', (log) => broadcastEvent('broadcast_log', log))
  broadcastEngine.on('done', (prog) => broadcastEvent('broadcast_done', prog))
  broadcastEngine.on('status_change', (prog) => broadcastEvent('broadcast_status', prog))
  warmer.on('progress', (stat) => broadcastEvent('warmer_progress', stat))
  warmer.on('interaction', (log) => broadcastEvent('warmer_log', log))
  warmer.on('status_change', (stat) => broadcastEvent('warmer_status', stat))

  // SSE Endpoint
  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream')
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('Connection', 'keep-alive')
    res.flushHeaders?.()

    sseClients.add(res)

    // Send initial state dump
    const defaultSession = sessionManager.getSessionInfo(APP_CONFIG.defaultSessionId)
    res.write(`event: session_update\ndata: ${JSON.stringify(defaultSession)}\n\n`)
    res.write(`event: broadcast_status\ndata: ${JSON.stringify(broadcastEngine.getProgress())}\n\n`)
    res.write(`event: warmer_status\ndata: ${JSON.stringify(warmer.getStatus())}\n\n`)

    req.on('close', () => {
      sseClients.delete(res)
    })
  })

  // Health check endpoint
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      service: 'WhatsApp Automation Toolkit',
      timestamp: new Date().toISOString()
    })
  })

  // ==========================================
  // Session Endpoints
  // ==========================================
  app.get('/api/session/status', (req, res) => {
    const sessionId = (req.query.sessionId as string) || APP_CONFIG.defaultSessionId
    const info = sessionManager.getSessionInfo(sessionId)
    res.json({ success: true, info })
  })

  app.get('/api/session/list', (req, res) => {
    const sessions = sessionManager.listSessions()
    res.json({ success: true, sessions })
  })

  app.post('/api/session/connect', async (req, res) => {
    try {
      const sessionId = req.body.sessionId || APP_CONFIG.defaultSessionId
      const info = await sessionManager.connectSession(sessionId)
      res.json({ success: true, info })
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message })
    }
  })

  app.post('/api/session/pair-code', async (req, res) => {
    try {
      const sessionId = req.body.sessionId || APP_CONFIG.defaultSessionId
      const phone = req.body.phone
      if (!phone) {
        return res.status(400).json({ success: false, error: 'Phone number is required.' })
      }
      const code = await sessionManager.requestPairingCode(sessionId, phone)
      res.json({ success: true, code })
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message })
    }
  })

  app.post('/api/session/disconnect', async (req, res) => {
    try {
      const sessionId = req.body.sessionId || APP_CONFIG.defaultSessionId
      await sessionManager.disconnectSession(sessionId)
      res.json({ success: true, message: 'Session disconnected.' })
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message })
    }
  })

  app.post('/api/session/logout', async (req, res) => {
    try {
      const sessionId = req.body.sessionId || APP_CONFIG.defaultSessionId
      await sessionManager.logoutSession(sessionId)
      res.json({ success: true, message: 'Session logged out and cleared.' })
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message })
    }
  })

  // ==========================================
  // Single Message Sending
  // ==========================================
  app.post('/api/message/send', async (req, res) => {
    try {
      const sessionId = req.body.sessionId || APP_CONFIG.defaultSessionId
      const client = sessionManager.getClient(sessionId)
      const { to, text, media, poll } = req.body

      if (!to) {
        return res.status(400).json({ success: false, error: 'Recipient "to" is required.' })
      }

      let result
      if (poll) {
        result = await sendPollMessage(client, to, poll)
      } else if (media) {
        result = await sendMediaMessage(client, to, {
          ...media,
          caption: text || media.caption
        })
      } else if (text) {
        result = await sendTextMessage(client, to, text)
      } else {
        return res.status(400).json({ success: false, error: 'Text, media, or poll content is required.' })
      }

      res.json({ success: true, result })
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message })
    }
  })

  // ==========================================
  // Groups & Contacts Extractor
  // ==========================================
  app.get('/api/communities/:jid/subgroups', async (req, res) => {
    try {
      const sessionId = (req.query.sessionId as string) || APP_CONFIG.defaultSessionId
      const client = sessionManager.getClient(sessionId)
      let communityJid = req.params.jid.trim()
      if (!communityJid.includes('@')) communityJid = `${communityJid}@g.us`
      const subGroups = await client.group.fetchSubGroups(communityJid).catch(e => ({ error: e.message }))
      const linkedParticipants = await client.group.queryLinkedGroupsParticipants(communityJid).catch(e => ({ error: e.message }))
      res.json({ success: true, subGroups, linkedParticipants })
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message })
    }
  })

  app.get('/api/groups/:jid/metadata', async (req, res) => {
    try {
      const sessionId = (req.query.sessionId as string) || APP_CONFIG.defaultSessionId
      const client = sessionManager.getClient(sessionId)
      let groupJid = req.params.jid.trim()
      if (!groupJid.includes('@')) groupJid = `${groupJid}@g.us`
      const metadata = await client.group.queryGroupMetadata(groupJid)
      res.json({ success: true, metadata })
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message })
    }
  })

  app.get('/api/groups', async (req, res) => {
    try {
      const sessionId = (req.query.sessionId as string) || APP_CONFIG.defaultSessionId
      const includeCommunities = req.query.includeCommunities !== 'false'
      const client = sessionManager.getClient(sessionId)
      const groups = await listAllGroups(client, includeCommunities)
      res.json({ success: true, groups })
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message })
    }
  })

  app.get('/api/groups/:jid/participants', async (req, res) => {
    try {
      const sessionId = (req.query.sessionId as string) || APP_CONFIG.defaultSessionId
      const client = sessionManager.getClient(sessionId)
      let groupJid = req.params.jid.trim()
      if (!groupJid.includes('@')) {
        groupJid = `${groupJid}@g.us`
      }
      const participants = await extractGroupParticipants(client, groupJid)
      res.json({ success: true, count: participants.length, participants })
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message })
    }
  })

  app.get('/api/groups/:jid/export/csv', async (req, res) => {
    try {
      const sessionId = (req.query.sessionId as string) || APP_CONFIG.defaultSessionId
      const client = sessionManager.getClient(sessionId)
      let groupJid = req.params.jid.trim()
      if (!groupJid.includes('@')) {
        groupJid = `${groupJid}@g.us`
      }
      const groupName = (req.query.name as string) || 'group'

      const participants = await extractGroupParticipants(client, groupJid)
      const { fileName, csvContent } = exportParticipantsToFile(participants, groupName)

      res.setHeader('Content-Type', 'text/csv; charset=utf-8')
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
      res.send(csvContent)
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message })
    }
  })

  // ==========================================
  // Broadcast Engine
  // ==========================================
  app.post('/api/broadcast/start', async (req, res) => {
    try {
      // Check license if required
      const licenseResult = await licenseController.validateLicense()
      if (!licenseResult.valid) {
        return res.status(403).json({ success: false, error: `License invalid: ${licenseResult.message}` })
      }

      const sessionId = req.body.sessionId || APP_CONFIG.defaultSessionId
      const client = sessionManager.getClient(sessionId)

      const { recipients, messageText, media, minDelayMs, maxDelayMs, simulateTyping } = req.body

      if (!Array.isArray(recipients) || recipients.length === 0) {
        return res.status(400).json({ success: false, error: 'Recipients array is required.' })
      }
      if (!messageText && !media) {
        return res.status(400).json({ success: false, error: 'Message text or media is required.' })
      }

      const formattedRecipients = recipients.map((r: any) => {
        if (typeof r === 'string') {
          return { phone: r }
        }
        return r
      })

      const job = await broadcastEngine.startBroadcast(client, {
        recipients: formattedRecipients,
        messageText: messageText || '',
        media,
        minDelayMs: Number(minDelayMs) || APP_CONFIG.defaultMinDelayMs,
        maxDelayMs: Number(maxDelayMs) || APP_CONFIG.defaultMaxDelayMs,
        simulateTyping: simulateTyping ?? APP_CONFIG.defaultSimulateTyping
      })

      res.json({ success: true, job })
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message })
    }
  })

  app.post('/api/broadcast/pause', (req, res) => {
    const success = broadcastEngine.pause()
    res.json({ success, status: broadcastEngine.getProgress()?.status })
  })

  app.post('/api/broadcast/resume', (req, res) => {
    const success = broadcastEngine.resume()
    res.json({ success, status: broadcastEngine.getProgress()?.status })
  })

  app.post('/api/broadcast/stop', (req, res) => {
    const success = broadcastEngine.stop()
    res.json({ success, status: broadcastEngine.getProgress()?.status })
  })

  app.get('/api/broadcast/status', (req, res) => {
    res.json({ success: true, progress: broadcastEngine.getProgress() })
  })

  // ==========================================
  // Warmer Endpoints
  // ==========================================
  app.post('/api/warmer/start', (req, res) => {
    try {
      const sessionId = req.body.sessionId || APP_CONFIG.defaultSessionId
      const client = sessionManager.getClient(sessionId)
      const { targetNumbers, messageTemplates, intervalSecMin, intervalSecMax, simulateTyping } = req.body

      warmer.start(client, {
        targetNumbers,
        messageTemplates,
        intervalSecMin: Number(intervalSecMin) || 15,
        intervalSecMax: Number(intervalSecMax) || 45,
        simulateTyping: simulateTyping !== false
      })

      res.json({ success: true, status: warmer.getStatus() })
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message })
    }
  })

  app.post('/api/warmer/stop', (req, res) => {
    warmer.stop()
    res.json({ success: true, status: warmer.getStatus() })
  })

  app.get('/api/warmer/status', (req, res) => {
    res.json({ success: true, status: warmer.getStatus() })
  })

  // ==========================================
  // License Endpoints
  // ==========================================
  app.get('/api/license/status', async (req, res) => {
    const result = await licenseController.validateLicense()
    res.json({ success: true, license: result })
  })

  app.post('/api/license/verify', async (req, res) => {
    try {
      const { licenseKey, firebaseDbUrl } = req.body
      if (firebaseDbUrl) {
        licenseController.updateConfig({ firebaseDatabaseUrl: firebaseDbUrl })
      }
      const result = await licenseController.validateLicense(licenseKey)
      res.json({ success: true, license: result })
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message })
    }
  })

  app.get('/api/license/machine-id', (req, res) => {
    res.json({ success: true, machineId: licenseController.getMachineId() })
  })

  return app
}

// Default export for serverless / Vercel Express runtime
let serverlessAppInstance: express.Express | null = null

export function getServerlessApp(): express.Express {
  if (!serverlessAppInstance) {
    const sessionManager = new SessionManager()
    const broadcastEngine = new BroadcastEngine()
    const warmer = new WhatsAppWarmer()
    const licenseController = new LicenseController()
    serverlessAppInstance = createServer(sessionManager, broadcastEngine, warmer, licenseController)
  }
  return serverlessAppInstance
}

const serverlessApp = getServerlessApp()
export default serverlessApp

