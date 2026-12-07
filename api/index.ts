import '../src/polyfill.js'
import { createServer } from '../src/server.js'
import { SessionManager } from '../src/sessionManager.js'
import { BroadcastEngine } from '../src/broadcast.js'
import { WhatsAppWarmer } from '../src/warmer.js'
import { LicenseController } from '../src/license.js'

const sessionManager = new SessionManager()
const broadcastEngine = new BroadcastEngine()
const warmer = new WhatsAppWarmer()
const licenseController = new LicenseController()

const app = createServer(sessionManager, broadcastEngine, warmer, licenseController)

export default app
