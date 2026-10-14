export type SessionStatus =
  | 'disconnected'
  | 'connecting'
  | 'qr_ready'
  | 'pairing_code_ready'
  | 'connected'
  | 'error'

export interface SessionInfo {
  id: string
  status: SessionStatus
  phone?: string
  meJid?: string
  qrCode?: string // Base64 data URL
  qrCodeRaw?: string // Raw string for terminal
  pairingCode?: string
  lastError?: string
  connectedAt?: string
}

export interface SendTextMessageOptions {
  quoted?: any
  linkPreview?: boolean
}

export interface SendMediaMessageOptions {
  type: 'image' | 'video' | 'audio' | 'document' | 'sticker'
  media: string | Buffer // URL, base64 data URI, or Buffer
  caption?: string
  fileName?: string
  mimetype?: string
  ptt?: boolean // Push-to-talk voice note for audio
}

export interface SendPollOptions {
  name: string
  options: string[]
  selectableCount?: number
}

export interface GroupSummary {
  id: string
  subject: string
  owner?: string
  creation?: number
  participantCount: number
  desc?: string
  restrict?: boolean
  announce?: boolean
  isParentGroup?: boolean
  linkedParentJid?: string
  defaultSubgroup?: boolean
  generalSubgroup?: boolean
  parentCommunityId?: string
  parentCommunityName?: string
  groupType?: "group" | "community" | "announcement" | "community_subgroup"
}

export interface GroupParticipantRecord {
  jid: string
  phone: string
  role: 'admin' | 'superadmin' | 'member'
  isMe: boolean
}

export interface BroadcastRecipient {
  phone: string
  name?: string
  customVars?: Record<string, string>
}

export interface BroadcastJobConfig {
  recipients: BroadcastRecipient[]
  messageText: string
  media?: SendMediaMessageOptions
  minDelayMs: number
  maxDelayMs: number
  simulateTyping: boolean
}

export interface BroadcastProgress {
  jobId: string
  status: 'idle' | 'running' | 'paused' | 'completed' | 'cancelled'
  total: number
  sent: number
  failed: number
  currentRecipient?: string
  startedAt?: number
  finishedAt?: number
  logs: Array<{
    timestamp: number
    phone: string
    status: 'sent' | 'failed'
    error?: string
  }>
}

export interface LicenseConfig {
  firebaseDatabaseUrl?: string
  firebaseApiKey?: string
  licenseKey?: string
  offlineMasterKey?: string
}

export interface LicenseValidationResult {
  valid: boolean
  licenseKey?: string
  customerName?: string
  expiresAt?: string
  status: 'active' | 'expired' | 'invalid' | 'device_mismatch'
  machineId: string
  message: string
  features: {
    broadcasting: boolean
    groupExtraction: boolean
    multiSession: boolean
    warmer: boolean
  }
}

export interface WarmerConfig {
  targetNumbers: string[]
  messageTemplates: string[]
  intervalSecMin: number
  intervalSecMax: number
  simulateTyping: boolean
}

export interface WarmerStatus {
  active: boolean
  sentCount: number
  startedAt?: number
  lastSentAt?: number
  targetCount: number
  logs: Array<{
    timestamp: number
    phone: string
    text: string
  }>
}
