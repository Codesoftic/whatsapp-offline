import './polyfill.js'
import { createServer } from './server.js'
import { SessionManager } from './sessionManager.js'
import { BroadcastEngine } from './broadcast.js'
import { WhatsAppWarmer } from './warmer.js'
import { LicenseController } from './license.js'
import { APP_CONFIG } from './config.js'

// Re-export all core functional modules for external library consumption
export * from './types.js'
export * from './config.js'
export * from './store.js'
export * from './messaging.js'
export * from './groups.js'
export * from './broadcast.js'
export * from './warmer.js'
export * from './license.js'
export * from './sessionManager.js'

async function bootstrap() {
  const sessionManager = new SessionManager()
  const broadcastEngine = new BroadcastEngine()
  const warmer = new WhatsAppWarmer()
  const licenseController = new LicenseController()

  const app = createServer(sessionManager, broadcastEngine, warmer, licenseController)

  app.listen(APP_CONFIG.port, APP_CONFIG.host, () => {
    console.log(`\n======================================================`)
    console.log(`🚀 WhatsApp Web Automation Toolkit (Powered by zapo-js)`)
    console.log(`======================================================`)
    console.log(`📡 Web Dashboard: http://localhost:${APP_CONFIG.port}`)
    console.log(`📁 Auth Directory: ${APP_CONFIG.dataDir}`)
    console.log(`📁 Exports Directory: ${APP_CONFIG.exportDir}`)
    console.log(`🔑 Machine Hardware ID: ${licenseController.getMachineId()}`)
    console.log(`------------------------------------------------------`)
    console.log(`Ready for pairing & automation tasks!`)
    console.log(`Open http://localhost:${APP_CONFIG.port} in your browser.`)
    console.log(`======================================================\n`)
  })
}

// If executed directly, run bootstrap
if (process.argv[1]?.endsWith('src/index.ts') || process.argv[1]?.endsWith('src/index.js')) {
  bootstrap().catch((err) => {
    console.error('Fatal initialization error:', err)
    process.exit(1)
  })
}
