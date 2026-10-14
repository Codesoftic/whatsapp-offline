import { resolve } from 'node:path'
import { config as dotenvConfig } from 'dotenv'

dotenvConfig()

export const APP_CONFIG = {
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '0.0.0.0',
  dataDir: process.env.DATA_DIR || (process.env.VERCEL ? resolve('/tmp', '.auth') : resolve(process.cwd(), '.auth')),
  exportDir: process.env.EXPORT_DIR || (process.env.VERCEL ? resolve('/tmp', 'exports') : resolve(process.cwd(), 'exports')),
  defaultSessionId: process.env.SESSION_ID || 'default',
  defaultMinDelayMs: Number(process.env.DEFAULT_MIN_DELAY_MS || 3000),
  defaultMaxDelayMs: Number(process.env.DEFAULT_MAX_DELAY_MS || 6000),
  defaultSimulateTyping: process.env.SIMULATE_TYPING !== 'false',
  
  // Licensing (Firebase or Local)
  firebaseDbUrl: process.env.FIREBASE_DB_URL || '',
  firebaseApiKey: process.env.FIREBASE_API_KEY || '',
  licenseKey: process.env.LICENSE_KEY || '',
  masterLicenseKey: process.env.MASTER_LICENSE_KEY || 'ZAPO-MASTER-DEV-2026',
  requireLicense: process.env.REQUIRE_LICENSE === 'true'
}
