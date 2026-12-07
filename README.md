r# ⚡ ZAPO WhatsApp Automation & Marketing Suite

A high-performance WhatsApp Web automation and marketing toolkit built on top of [**`zapo-js`**](https://github.com/vinikjkkj/zapo) (TypeScript implementation of the WhatsApp multi-device protocol).

Built for multi-session scaling, low memory footprint, zero-copy hot paths, and full user configurability.

---

## 🌟 Features

- **📱 Multi-Session Engine**: Manage multiple WhatsApp accounts simultaneously with persistent SQLite storage (`@zapo-js/store-sqlite`).
- **📷 Dual Pairing Options**:
  - Live **QR Code** scanner (visual web UI + terminal ASCII).
  - **8-digit Pairing Code** linking by phone number (no camera required).
- **📢 Throttled Broadcast Engine**:
  - Send personalized broadcast messages with variable tags: `{{name}}`, `{{phone}}`, `{{custom}}`.
  - Attach images, videos, audio voice notes, and documents.
  - Safe, humanized interval controls (e.g. 3s–6s random delay) + typing indicator simulation (`client.presence.sendChatstate`) to safeguard accounts.
  - Real-time progress bar with Pause, Resume, and Stop controls.
- **👥 Group Contacts Extractor & Exporter**:
  - Fetch all joined WhatsApp groups and view member counts.
  - Extract phone numbers, JIDs, and admin roles.
  - 1-click **Export to CSV** or directly transfer numbers into the Broadcast Engine.
- **🔥 Safe WhatsApp Warmer**:
  - Conversational activity simulator between test numbers.
  - Randomized interaction intervals (15s–45s) and presence updates (`available`, `composing`).
- **🛡️ License Controller (Firebase & Local)**:
  - Remote license control via **Firebase Realtime Database** or Firestore REST API.
  - Hardware/machine locking via device fingerprinting.
  - Built-in Master Offline key for local development.
- **💻 Modern Web Dashboard & REST/SSE API**:
  - Glassmorphic dark UI served on `http://localhost:3000`.
  - Real-time live status push via Server-Sent Events (SSE).
  - CLI runner for headless terminal usage (`src/cli.ts`).

---

## 🚀 Quick Setup & Installation

### Requirements
- **Node.js**: `v20.9.0` or higher (verified working on Node v26)
- **npm**: `v10+`

### 1. Install Dependencies
```bash
npm install
```

### 2. Build the Project
```bash
npm run build
```

### 3. Start the Web Dashboard
```bash
npm start
```
Open **[http://localhost:3000](http://localhost:3000)** in your browser!

---

## 📖 Module & Function Reference

The library exports all functional coordinators so you can either use the Web UI or import them directly into your own TypeScript/JavaScript code:

```ts
import {
  SessionManager,
  BroadcastEngine,
  WhatsAppWarmer,
  LicenseController,
  sendTextMessage,
  sendMediaMessage,
  listAllGroups,
  extractGroupParticipants,
  exportParticipantsToFile
} from './src/index.js'
```

### 1. Client & Session Management (`src/sessionManager.ts`)
```ts
const sessionManager = new SessionManager()

// Connect a session (emits QR or auto-reconnects)
const sessionInfo = await sessionManager.connectSession('default')

// Or request an 8-character pairing code by phone number
const code = await sessionManager.requestPairingCode('default', '+14155552671')

// Get client instance
const client = sessionManager.getClient('default')
```

### 2. Messaging Functions (`src/messaging.ts`)
```ts
// Plain text
await sendTextMessage(client, '+14155552671', 'Hello from zapo!')

// Image or Document
await sendMediaMessage(client, '+14155552671', {
  type: 'image',
  media: './flyer.png', // or HTTP URL / Base64 data URL
  caption: 'Check out our seasonal catalog!'
})

// Interactive Poll
await sendPollMessage(client, '+14155552671', {
  name: 'Which service are you interested in?',
  options: ['Web Development', 'Marketing', 'Consulting']
})
```

### 3. Group Contacts Extractor (`src/groups.ts`)
```ts
// 1. List all groups
const groups = await listAllGroups(client)

// 2. Extract member details
const participants = await extractGroupParticipants(client, '120363024567890@g.us')

// 3. Export to CSV file
const { filePath, fileName } = exportParticipantsToFile(participants, 'VIP_Group')
console.log(`Saved to ${filePath}`)
```

### 4. Broadcast Engine (`src/broadcast.ts`)
```ts
const engine = new BroadcastEngine()

await engine.startBroadcast(client, {
  recipients: [
    { phone: '+14155552671', name: 'Alex' },
    { phone: '+919876543210', name: 'Priya' }
  ],
  messageText: 'Hi {{name}}, your requested report is ready!',
  minDelayMs: 3000,
  maxDelayMs: 6000,
  simulateTyping: true
})

engine.on('progress', (p) => console.log(`Progress: ${p.sent}/${p.total}`))
```

### 5. License Controller & Firebase (`src/license.ts`)
```ts
const license = new LicenseController({
  firebaseDatabaseUrl: 'https://your-project-default-rtdb.firebaseio.com',
  licenseKey: 'CLIENT-PRO-2026'
})

const result = await license.validateLicense()
console.log(result.valid, result.customerName)
```

#### Firebase Realtime Database Structure
To manage licenses remotely via Firebase without setting up any backend server, add records under the `/licenses` path in Firebase Realtime Database:
```json
{
  "licenses": {
    "CLIENT-PRO-2026": {
      "customerName": "Acme Marketing Agency",
      "status": "active",
      "expiresAt": "2027-12-31",
      "machineId": "B9C5131A1AE8388E",
      "features": {
        "broadcasting": true,
        "groupExtraction": true,
        "multiSession": true,
        "warmer": true
      }
    }
  }
}
```

---

## 💻 CLI Terminal Commands (`src/cli.ts`)

For headless automation or scripting from command line:

```bash
# Check machine hardware ID
npx tsx src/cli.ts machine-id

# Connect & print terminal QR code
npx tsx src/cli.ts connect

# Send direct text message
npx tsx src/cli.ts send +14155552671 "Hello from terminal!"

# List all joined groups
npx tsx src/cli.ts groups

# Extract group members to CSV
npx tsx src/cli.ts extract 120363024567890@g.us

# Run CLI Broadcast from CSV
npx tsx src/cli.ts broadcast contacts.csv "Hello {{name}}!"
```

---

## 📁 Project Architecture

```
waapp/
├── public/                 # Glassmorphic Web Dashboard
│   ├── index.html          # Responsive Single-Page Application
│   ├── style.css           # Modern theme styling & animations
│   └── app.js              # Real-time SSE client & UI handlers
├── src/                    # TypeScript Core Modules
│   ├── index.ts            # Entrypoint & library export
│   ├── types.ts            # Data contracts & interfaces
│   ├── config.ts           # Environmental configuration
│   ├── store.ts            # SQLite persistent session storage
│   ├── sessionManager.ts   # Multi-session orchestrator & QR generator
│   ├── messaging.ts        # Text, media, poll, & presence functions
│   ├── groups.ts           # Group extractor & CSV export
│   ├── broadcast.ts        # Throttled broadcast queue engine
│   ├── warmer.ts           # Account trust & activity simulator
│   ├── license.ts          # Firebase & local license validator
│   ├── server.ts           # Express REST API & SSE event stream
│   └── cli.ts              # Command-line interface
├── dist/                   # Compiled JavaScript distribution
├── .auth/                  # SQLite session databases & temp media
├── exports/                # Exported CSV contact files
└── package.json
```

---

## 🛡️ License & Platform Guidelines

- Core library powered by [`zapo-js`](https://github.com/vinikjkkj/zapo) (MIT License).
- Designed for legitimate business communications, customer relationship management, and address book backup.
