#!/usr/bin/env node

import './polyfill.js'
import { SessionManager } from './sessionManager.js'
import { BroadcastEngine } from './broadcast.js'
import { sendTextMessage } from './messaging.js'
import { listAllGroups, extractGroupParticipants, exportParticipantsToFile } from './groups.js'
import { LicenseController } from './license.js'
import { readFileSync, existsSync } from 'node:fs'

const sessionManager = new SessionManager()
const broadcastEngine = new BroadcastEngine()
const licenseController = new LicenseController()

async function main() {
  const args = process.argv.slice(2)
  const command = args[0]?.toLowerCase()

  if (!command || command === 'help' || command === '--help') {
    console.log(`
⚡ ZAPO CLI - WhatsApp Automation Toolkit
=========================================
Usage:
  npx tsx src/cli.ts connect [sessionId]
  npx tsx src/cli.ts send <phone> "<message>" [sessionId]
  npx tsx src/cli.ts groups [sessionId]
  npx tsx src/cli.ts extract <groupJid> [sessionId]
  npx tsx src/cli.ts broadcast <csvFilePath> "<messageText>" [sessionId]
  npx tsx src/cli.ts license
  npx tsx src/cli.ts machine-id

Examples:
  npx tsx src/cli.ts connect default
  npx tsx src/cli.ts send +14155552671 "Hello from zapo!"
  npx tsx src/cli.ts groups
  npx tsx src/cli.ts broadcast contacts.csv "Hi {{name}}!"
    `)
    process.exit(0)
  }

  const sessionId = args[args.length - 1]?.startsWith('session_') || args[args.length - 1] === 'default' 
    ? args[args.length - 1] 
    : 'default'

  switch (command) {
    case 'machine-id': {
      console.log(`Machine Hardware ID: ${licenseController.getMachineId()}`)
      process.exit(0)
    }

    case 'license': {
      const res = await licenseController.validateLicense()
      console.log(`Status: ${res.valid ? 'VALID' : 'INVALID'}`)
      console.log(`Customer: ${res.customerName || 'N/A'}`)
      console.log(`Expires: ${res.expiresAt || 'N/A'}`)
      console.log(`Message: ${res.message}`)
      console.log(`Hardware ID: ${res.machineId}`)
      process.exit(0)
    }

    case 'connect': {
      console.log(`Connecting session "${sessionId}"...`)
      await sessionManager.connectSession(sessionId)
      console.log(`Session connected or waiting for QR scan. Press Ctrl+C to stop.`)
      break
    }

    case 'send': {
      const phone = args[1]
      const text = args[2]
      if (!phone || !text) {
        console.error('Usage: npx tsx src/cli.ts send <phone> "<message>"')
        process.exit(1)
      }
      console.log(`Connecting session "${sessionId}"...`)
      await sessionManager.connectSession(sessionId)
      const client = sessionManager.getClient(sessionId)
      console.log(`Sending message to ${phone}...`)
      await sendTextMessage(client, phone, text)
      console.log(`✓ Message sent successfully to ${phone}`)
      await sessionManager.disconnectSession(sessionId)
      process.exit(0)
    }

    case 'groups': {
      console.log(`Connecting session "${sessionId}"...`)
      await sessionManager.connectSession(sessionId)
      const client = sessionManager.getClient(sessionId)
      console.log(`Fetching groups...`)
      const groups = await listAllGroups(client)
      console.log(`\nFound ${groups.length} groups:`)
      groups.forEach((g, idx) => {
        console.log(`${idx + 1}. ${g.subject} (${g.participantCount} members) [JID: ${g.id}]`)
      })
      await sessionManager.disconnectSession(sessionId)
      process.exit(0)
    }

    case 'extract': {
      const groupJid = args[1]
      if (!groupJid) {
        console.error('Usage: npx tsx src/cli.ts extract <groupJid>')
        process.exit(1)
      }
      console.log(`Connecting session "${sessionId}"...`)
      await sessionManager.connectSession(sessionId)
      const client = sessionManager.getClient(sessionId)
      console.log(`Extracting participants from group ${groupJid}...`)
      const participants = await extractGroupParticipants(client, groupJid)
      const result = exportParticipantsToFile(participants, 'group_export')
      console.log(`✓ Successfully extracted ${participants.length} members!`)
      console.log(`📁 CSV Export saved to: ${result.filePath}`)
      await sessionManager.disconnectSession(sessionId)
      process.exit(0)
    }

    case 'broadcast': {
      const csvPath = args[1]
      const messageText = args[2]
      if (!csvPath || !messageText) {
        console.error('Usage: npx tsx src/cli.ts broadcast <csvFilePath> "<messageText>"')
        process.exit(1)
      }
      if (!existsSync(csvPath)) {
        console.error(`CSV file not found at: ${csvPath}`)
        process.exit(1)
      }

      const content = readFileSync(csvPath, 'utf8')
      const lines = content.split('\n')
      const recipients = []
      for (const line of lines) {
        const parts = line.split(',')
        const phone = parts[0]?.trim()
        const name = parts[1]?.trim() || ''
        if (phone && !phone.toLowerCase().includes('phone')) {
          recipients.push({ phone, name })
        }
      }

      console.log(`Loaded ${recipients.length} recipients. Connecting session "${sessionId}"...`)
      await sessionManager.connectSession(sessionId)
      const client = sessionManager.getClient(sessionId)

      broadcastEngine.on('log', (log) => {
        console.log(`[${log.status.toUpperCase()}] ${log.phone} ${log.error ? '(' + log.error + ')' : ''}`)
      })

      console.log(`Starting broadcast...`)
      await broadcastEngine.startBroadcast(client, {
        recipients,
        messageText,
        minDelayMs: 3000,
        maxDelayMs: 6000,
        simulateTyping: true
      })

      broadcastEngine.on('done', async (prog) => {
        console.log(`\n✓ Broadcast complete! Sent: ${prog.sent}, Failed: ${prog.failed}, Total: ${prog.total}`)
        await sessionManager.disconnectSession(sessionId)
        process.exit(0)
      })
      break
    }

    default:
      console.error(`Unknown command: ${command}. Run "npx tsx src/cli.ts help" for available commands.`)
      process.exit(1)
  }
}

main().catch((err) => {
  console.error('CLI Error:', err.message)
  process.exit(1)
})
