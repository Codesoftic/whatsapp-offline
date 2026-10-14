import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createStore } from 'zapo-js'
import { createSqliteStore } from '@zapo-js/store-sqlite'
import { APP_CONFIG } from './config.js'

export function getSessionStore(sessionId: string = 'default') {
  const dbPath = resolve(APP_CONFIG.dataDir, `session_${sessionId}.sqlite`)
  mkdirSync(dirname(dbPath), { recursive: true })

  return createStore({
    backends: {
      sqlite: createSqliteStore({
        path: dbPath,
        driver: 'auto'
      })
    },
    providers: {
      auth: 'sqlite',
      signal: 'sqlite',
      preKey: 'sqlite',
      session: 'sqlite',
      identity: 'sqlite',
      senderKey: 'sqlite',
      appState: 'sqlite',
      privacyToken: 'sqlite',
      messages: 'sqlite',
      threads: 'sqlite',
      contacts: 'sqlite'
    }
  })
}
