// Zapo Pro Suite - Frontend Application Logic

let currentSessionId = 'default'
let currentGroups = []
let currentParticipants = []

// DOM Elements
const sessionSelect = document.getElementById('sessionSelect')
const addSessionBtn = document.getElementById('addSessionBtn')
const connectionBadge = document.getElementById('connectionBadge')
const connectionStatusText = document.getElementById('connectionStatusText')
const licenseBadge = document.getElementById('licenseBadge')
const licenseStatusText = document.getElementById('licenseStatusText')

// Tab Navigation
const tabButtons = document.querySelectorAll('.tab-btn')
const tabContents = document.querySelectorAll('.tab-content')

tabButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.tab
    tabButtons.forEach((b) => b.classList.remove('active'))
    tabContents.forEach((c) => c.classList.remove('active'))
    btn.classList.add('active')
    document.getElementById(target)?.classList.add('active')
  })
})

// Insert Variable tag helper into message textarea
window.insertVariable = function (tag) {
  const textarea = document.getElementById('broadcastMessageText')
  if (!textarea) return
  const start = textarea.selectionStart
  const end = textarea.selectionEnd
  const text = textarea.value
  textarea.value = text.substring(0, start) + tag + text.substring(end)
  textarea.focus()
  textarea.selectionStart = textarea.selectionEnd = start + tag.length
}

// ==========================================
// SSE Realtime Stream Connection
// ==========================================
function setupSSE() {
  const eventSource = new EventSource('/api/events')

  eventSource.addEventListener('session_update', (e) => {
    try {
      const info = JSON.parse(e.data)
      if (info && (!info.id || info.id === currentSessionId)) {
        updateSessionUI(info)
      }
    } catch (err) {
      console.error('SSE session_update error:', err)
    }
  })

  eventSource.addEventListener('broadcast_progress', (e) => {
    try {
      const prog = JSON.parse(e.data)
      if (prog) updateBroadcastProgressUI(prog)
    } catch (err) {
      console.error('SSE broadcast_progress error:', err)
    }
  })

  eventSource.addEventListener('broadcast_log', (e) => {
    try {
      const log = JSON.parse(e.data)
      if (log) appendBroadcastLog(log)
    } catch (err) {
      console.error('SSE broadcast_log error:', err)
    }
  })

  eventSource.addEventListener('broadcast_done', (e) => {
    try {
      const prog = JSON.parse(e.data)
      if (prog) {
        updateBroadcastProgressUI(prog)
        setBroadcastButtonsState('idle')
      }
    } catch (err) {
      console.error('SSE broadcast_done error:', err)
    }
  })

  eventSource.addEventListener('broadcast_status', (e) => {
    try {
      const prog = JSON.parse(e.data)
      if (prog) {
        updateBroadcastProgressUI(prog)
        setBroadcastButtonsState(prog.status)
      }
    } catch (err) {
      console.error('SSE broadcast_status error:', err)
    }
  })

  eventSource.addEventListener('warmer_progress', (e) => {
    try {
      const stat = JSON.parse(e.data)
      if (stat) updateWarmerUI(stat)
    } catch (err) {
      console.error('SSE warmer_progress error:', err)
    }
  })

  eventSource.addEventListener('warmer_log', (e) => {
    try {
      const log = JSON.parse(e.data)
      if (log) appendWarmerLog(log)
    } catch (err) {
      console.error('SSE warmer_log error:', err)
    }
  })

  eventSource.addEventListener('warmer_status', (e) => {
    try {
      const stat = JSON.parse(e.data)
      if (stat) updateWarmerUI(stat)
    } catch (err) {
      console.error('SSE warmer_status error:', err)
    }
  })

  eventSource.onerror = () => {
    // SSE auto-reconnects
  }
}

// ==========================================
// Session & QR Code UI
// ==========================================
function updateSessionUI(info) {
  const qrLoading = document.getElementById('qrLoading')
  const qrImageWrap = document.getElementById('qrImageWrap')
  const qrImage = document.getElementById('qrImage')
  const qrNotice = document.getElementById('qrNotice')
  const accountInfoCard = document.getElementById('accountInfoCard')
  const pairCodeDisplay = document.getElementById('pairCodeDisplay')
  const pairingCodeVal = document.getElementById('pairingCodeVal')

  // Reset classes
  connectionBadge.className = 'badge'

  switch (info.status) {
    case 'connected':
      connectionBadge.classList.add('badge-connected')
      connectionStatusText.textContent = 'Connected'
      if (qrLoading) qrLoading.style.display = 'none'
      if (qrImageWrap) qrImageWrap.style.display = 'none'
      if (qrNotice) qrNotice.textContent = 'Account linked and active!'
      if (accountInfoCard) {
        accountInfoCard.style.display = 'block'
        document.getElementById('accountPhone').textContent = info.phone || 'Connected'
        document.getElementById('accountJid').textContent = info.meJid || 'N/A'
        document.getElementById('accountConnectedAt').textContent = info.connectedAt ? new Date(info.connectedAt).toLocaleTimeString() : 'Just now'
      }
      if (pairCodeDisplay) pairCodeDisplay.style.display = 'none'
      break

    case 'qr_ready':
      connectionBadge.classList.add('badge-qr')
      connectionStatusText.textContent = 'Ready to Scan'
      if (qrLoading) qrLoading.style.display = 'none'
      if (qrImageWrap) {
        qrImageWrap.style.display = 'block'
        qrImage.src = info.qrCode || ''
      }
      if (qrNotice) qrNotice.textContent = 'Point your camera at this QR code in WhatsApp.'
      if (accountInfoCard) accountInfoCard.style.display = 'none'
      break

    case 'pairing_code_ready':
      connectionBadge.classList.add('badge-qr')
      connectionStatusText.textContent = 'Pairing Code'
      if (pairCodeDisplay) {
        pairCodeDisplay.style.display = 'block'
        pairingCodeVal.textContent = info.pairingCode || '---- ----'
      }
      break

    case 'connecting':
      connectionBadge.classList.add('badge-connecting')
      connectionStatusText.textContent = 'Connecting...'
      if (qrLoading) {
        qrLoading.style.display = 'flex'
        qrLoading.querySelector('span').textContent = 'Connecting to WhatsApp network...'
      }
      if (qrImageWrap) qrImageWrap.style.display = 'none'
      if (qrNotice) qrNotice.textContent = ''
      if (accountInfoCard) accountInfoCard.style.display = 'none'
      break

    default:
      connectionBadge.classList.add('badge-disconnected')
      connectionStatusText.textContent = 'Disconnected'
      if (qrLoading) {
        qrLoading.style.display = 'flex'
        qrLoading.querySelector('span').textContent = 'Click "Connect Session" below to initialize'
      }
      if (qrImageWrap) qrImageWrap.style.display = 'none'
      if (qrNotice) qrNotice.textContent = info.lastError ? `Disconnected: ${info.lastError}` : ''
      if (accountInfoCard) accountInfoCard.style.display = 'none'
      if (pairCodeDisplay) pairCodeDisplay.style.display = 'none'
      break
  }
}

// Session API Actions
document.getElementById('connectBtn')?.addEventListener('click', async () => {
  try {
    updateSessionUI({ id: currentSessionId, status: 'connecting' })
    const res = await fetch('/api/session/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: currentSessionId })
    })
    const data = await res.json()
    if (!data.success) {
      alert(`Connect failed: ${data.error}`)
    }
  } catch (err) {
    alert(`Connection error: ${err.message}`)
  }
})

document.getElementById('directQrBtn')?.addEventListener('click', () => {
  document.getElementById('connectBtn')?.click()
})

document.getElementById('disconnectBtn')?.addEventListener('click', async () => {
  try {
    await fetch('/api/session/disconnect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: currentSessionId })
    })
  } catch (err) {
    console.error(err)
  }
})

document.getElementById('logoutBtn')?.addEventListener('click', async () => {
  if (!confirm('Are you sure you want to log out and unlink this WhatsApp session?')) return
  try {
    await fetch('/api/session/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: currentSessionId })
    })
    alert('Session logged out.')
  } catch (err) {
    console.error(err)
  }
})

document.getElementById('requestPairCodeBtn')?.addEventListener('click', async () => {
  const phone = document.getElementById('pairingPhone').value.trim()
  if (!phone) {
    alert('Please enter your phone number with country code.')
    return
  }

  try {
    const btn = document.getElementById('requestPairCodeBtn')
    btn.disabled = true
    btn.textContent = 'Requesting code...'

    const res = await fetch('/api/session/pair-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: currentSessionId, phone })
    })
    const data = await res.json()

    btn.disabled = false
    btn.innerHTML = '<span>📲</span> Get Pairing Code'

    if (data.success && data.code) {
      document.getElementById('pairCodeDisplay').style.display = 'block'
      document.getElementById('pairingCodeVal').textContent = data.code
    } else {
      alert(`Error requesting pairing code: ${data.error || 'Failed'}`)
    }
  } catch (err) {
    alert(`Network error: ${err.message}`)
  }
})

// Add new session
addSessionBtn?.addEventListener('click', () => {
  const newName = prompt('Enter a name for the new session (e.g. "sales", "support"):')
  if (!newName) return
  const safeName = newName.trim().replace(/[^a-zA-Z0-9_-]/g, '_')
  if (!safeName) return

  const option = document.createElement('option')
  option.value = safeName
  option.textContent = safeName
  sessionSelect.appendChild(option)
  sessionSelect.value = safeName
  currentSessionId = safeName
  loadSessionStatus()
})

sessionSelect?.addEventListener('change', () => {
  currentSessionId = sessionSelect.value
  loadSessionStatus()
})

async function loadSessionStatus() {
  try {
    const res = await fetch(`/api/session/status?sessionId=${currentSessionId}`)
    const data = await res.json()
    if (data.success && data.info) {
      updateSessionUI(data.info)
      // Automatically request connection if currently disconnected to generate QR code immediately
      if (data.info.status === 'disconnected') {
        fetch('/api/session/connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: currentSessionId })
        }).catch((e) => console.log('Auto-connect:', e))
      }
    }
  } catch (err) {
    console.error(err)
  }
}

// ==========================================
// Broadcast Engine UI & Logic
// ==========================================
const recipientsTextarea = document.getElementById('recipientsTextarea')
const recipientCountBadge = document.getElementById('recipientCountBadge')
const recipientsCsvInput = document.getElementById('recipientsCsvInput')
const clearRecipientsBtn = document.getElementById('clearRecipientsBtn')

function parseRecipients() {
  const text = recipientsTextarea.value.trim()
  if (!text) return []

  const lines = text.split('\n')
  const recipients = []

  for (const line of lines) {
    const cleanLine = line.trim()
    if (!cleanLine) continue

    const parts = cleanLine.split(',')
    const phone = parts[0]?.trim()
    const name = parts[1]?.trim() || ''

    if (phone) {
      recipients.push({ phone, name })
    }
  }
  return recipients
}

function updateRecipientCount() {
  const list = parseRecipients()
  recipientCountBadge.textContent = `${list.length} Contacts`
}

recipientsTextarea?.addEventListener('input', updateRecipientCount)

clearRecipientsBtn?.addEventListener('click', () => {
  recipientsTextarea.value = ''
  updateRecipientCount()
})

recipientsCsvInput?.addEventListener('change', (e) => {
  const file = e.target.files?.[0]
  if (!file) return

  const reader = new FileReader()
  reader.onload = (event) => {
    const content = event.target?.result
    if (typeof content !== 'string') return

    const lines = content.split('\n')
    const extracted = []

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim()
      if (!line) continue

      // Skip header row if present
      if (i === 0 && (line.toLowerCase().includes('phone') || line.toLowerCase().includes('number'))) {
        continue
      }

      const parts = line.split(',')
      const phone = parts[0]?.replace(/["'\r]/g, '').trim()
      const name = parts[1]?.replace(/["'\r]/g, '').trim() || ''
      if (phone) {
        extracted.push(name ? `${phone}, ${name}` : phone)
      }
    }

    if (extracted.length > 0) {
      recipientsTextarea.value = extracted.join('\n')
      updateRecipientCount()
      alert(`Loaded ${extracted.length} contacts from CSV!`)
    }
  }
  reader.readAsText(file)
})

function setBroadcastButtonsState(status) {
  const startBtn = document.getElementById('startBroadcastBtn')
  const pauseBtn = document.getElementById('pauseBroadcastBtn')
  const resumeBtn = document.getElementById('resumeBroadcastBtn')
  const stopBtn = document.getElementById('stopBroadcastBtn')

  if (status === 'running') {
    startBtn.disabled = true
    pauseBtn.disabled = false
    pauseBtn.style.display = 'inline-flex'
    resumeBtn.style.display = 'none'
    stopBtn.disabled = false
  } else if (status === 'paused') {
    startBtn.disabled = true
    pauseBtn.style.display = 'none'
    resumeBtn.style.display = 'inline-flex'
    stopBtn.disabled = false
  } else {
    // idle, completed, or cancelled
    startBtn.disabled = false
    pauseBtn.disabled = true
    pauseBtn.style.display = 'inline-flex'
    resumeBtn.style.display = 'none'
    stopBtn.disabled = true
  }
}

function updateBroadcastProgressUI(prog) {
  if (!prog) return
  document.getElementById('statTotal').textContent = prog.total || 0
  document.getElementById('statSent').textContent = prog.sent || 0
  document.getElementById('statFailed').textContent = prog.failed || 0

  const percent = prog.total > 0 ? Math.round(((prog.sent + prog.failed) / prog.total) * 100) : 0
  document.getElementById('broadcastPercent').textContent = `${percent}%`
  document.getElementById('broadcastProgressBar').style.width = `${percent}%`

  if (prog.currentRecipient && prog.status === 'running') {
    document.getElementById('broadcastCurrentPhone').textContent = `Sending to: ${prog.currentRecipient}...`
  } else if (prog.status === 'completed') {
    document.getElementById('broadcastCurrentPhone').textContent = '✓ Broadcast completed!'
  } else if (prog.status === 'cancelled') {
    document.getElementById('broadcastCurrentPhone').textContent = 'Stopped.'
  } else if (prog.status === 'paused') {
    document.getElementById('broadcastCurrentPhone').textContent = 'Paused.'
  }
}

function appendBroadcastLog(log) {
  const logsConsole = document.getElementById('broadcastLogs')
  if (!logsConsole) return

  const row = document.createElement('div')
  row.className = 'log-row'

  const timeStr = new Date(log.timestamp).toLocaleTimeString()
  const statusSpan = log.status === 'sent'
    ? `<span class="log-sent">✓ Sent</span>`
    : `<span class="log-failed">✗ Failed: ${log.error || 'Error'}</span>`

  row.innerHTML = `<span class="log-time">[${timeStr}]</span> <strong>${log.phone}</strong> - ${statusSpan}`
  logsConsole.appendChild(row)
  logsConsole.scrollTop = logsConsole.scrollHeight
}

// Broadcast Buttons
document.getElementById('startBroadcastBtn')?.addEventListener('click', async () => {
  const recipients = parseRecipients()
  const messageText = document.getElementById('broadcastMessageText').value.trim()
  const mediaUrl = document.getElementById('mediaUrlInput').value.trim()
  const minDelayMs = Number(document.getElementById('minDelayInput').value) || 3000
  const maxDelayMs = Number(document.getElementById('maxDelayInput').value) || 6000
  const simulateTyping = document.getElementById('simulateTypingCheck').checked

  if (recipients.length === 0) {
    alert('Please enter at least one recipient phone number.')
    return
  }

  if (!messageText && !mediaUrl) {
    alert('Please provide message text or media URL.')
    return
  }

  // Handle media file upload if chosen
  const mediaFileInput = document.getElementById('mediaFileInput')
  let mediaPayload = null

  if (mediaFileInput?.files?.[0]) {
    const file = mediaFileInput.files[0]
    const reader = new FileReader()
    reader.onload = async (e) => {
      const base64 = e.target?.result
      let mediaType = 'document'
      if (file.type.startsWith('image/')) mediaType = 'image'
      else if (file.type.startsWith('video/')) mediaType = 'video'
      else if (file.type.startsWith('audio/')) mediaType = 'audio'

      mediaPayload = {
        type: mediaType,
        media: base64,
        fileName: file.name,
        mimetype: file.type
      }
      sendBroadcastJob(recipients, messageText, mediaPayload, minDelayMs, maxDelayMs, simulateTyping)
    }
    reader.readAsDataURL(file)
    return
  } else if (mediaUrl) {
    let mediaType = 'image'
    if (mediaUrl.endsWith('.pdf') || mediaUrl.endsWith('.doc') || mediaUrl.endsWith('.csv')) mediaType = 'document'
    else if (mediaUrl.endsWith('.mp4')) mediaType = 'video'
    else if (mediaUrl.endsWith('.mp3')) mediaType = 'audio'

    mediaPayload = {
      type: mediaType,
      media: mediaUrl
    }
  }

  sendBroadcastJob(recipients, messageText, mediaPayload, minDelayMs, maxDelayMs, simulateTyping)
})

async function sendBroadcastJob(recipients, messageText, media, minDelayMs, maxDelayMs, simulateTyping) {
  try {
    setBroadcastButtonsState('running')
    document.getElementById('broadcastLogs').innerHTML = '<div class="log-row"><span class="log-time">[System]</span><span>Starting broadcast execution...</span></div>'

    const res = await fetch('/api/broadcast/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: currentSessionId,
        recipients,
        messageText,
        media,
        minDelayMs,
        maxDelayMs,
        simulateTyping
      })
    })

    const data = await res.json()
    if (!data.success) {
      alert(`Broadcast failed to start: ${data.error}`)
      setBroadcastButtonsState('idle')
    }
  } catch (err) {
    alert(`Error: ${err.message}`)
    setBroadcastButtonsState('idle')
  }
}

document.getElementById('pauseBroadcastBtn')?.addEventListener('click', async () => {
  await fetch('/api/broadcast/pause', { method: 'POST' })
})
document.getElementById('resumeBroadcastBtn')?.addEventListener('click', async () => {
  await fetch('/api/broadcast/resume', { method: 'POST' })
})
document.getElementById('stopBroadcastBtn')?.addEventListener('click', async () => {
  if (confirm('Stop the running broadcast?')) {
    await fetch('/api/broadcast/stop', { method: 'POST' })
  }
})

// ==========================================
// Group & Contact Extractor UI & Logic
// ==========================================
const fetchGroupsBtn = document.getElementById("fetchGroupsBtn")
const includeCommunitiesCheckbox = document.getElementById("includeCommunitiesCheckbox")
const groupSearchInput = document.getElementById("groupSearchInput")
const clearGroupSearchBtn = document.getElementById("clearGroupSearchBtn")
const groupFilterCount = document.getElementById("groupFilterCount")
const groupsDropdown = document.getElementById("groupsDropdown")
const selectedGroupMeta = document.getElementById("selectedGroupMeta")
const extractContactsBtn = document.getElementById("extractContactsBtn")
const exportCsvBtn = document.getElementById("exportCsvBtn")
const transferToBroadcastBtn = document.getElementById("transferToBroadcastBtn")
const memberFilterInput = document.getElementById("memberFilterInput")
const groupSummaryTitle = document.getElementById("groupSummaryTitle")

let activeFilteredParticipants = []
let activeSelectedGroupSubject = ""
let activeGroupTypeFilter = "all"

// Category filter buttons
const groupFilterButtons = document.querySelectorAll(".group-filter-btn")
groupFilterButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    groupFilterButtons.forEach((b) => {
      b.classList.remove("btn-primary")
      b.classList.remove("active")
      b.classList.add("btn-secondary")
    })
    btn.classList.remove("btn-secondary")
    btn.classList.add("btn-primary")
    btn.classList.add("active")
    activeGroupTypeFilter = btn.dataset.type || "all"
    renderGroupsDropdown(groupSearchInput?.value || "")
  })
})

function updateCategoryCounts() {
  const countAll = document.getElementById("countAll")
  const countSubgroups = document.getElementById("countSubgroups")
  const countAnnouncements = document.getElementById("countAnnouncements")
  const countStandard = document.getElementById("countStandard")
  const countCommunities = document.getElementById("countCommunities")

  if (countAll) countAll.textContent = currentGroups.length
  if (countSubgroups) countSubgroups.textContent = currentGroups.filter((g) => g.groupType === "community_subgroup").length
  if (countAnnouncements) countAnnouncements.textContent = currentGroups.filter((g) => g.groupType === "announcement").length
  if (countStandard) countStandard.textContent = currentGroups.filter((g) => g.groupType === "group" || !g.groupType).length
  if (countCommunities) countCommunities.textContent = currentGroups.filter((g) => g.groupType === "community" || g.isParentGroup).length
}

/**
 * Filter and populate groups dropdown based on search query or manual typing.
 */
function renderGroupsDropdown(query = "") {
  const q = (query || "").trim()
  const qLower = q.toLowerCase()

  if (clearGroupSearchBtn) {
    clearGroupSearchBtn.style.display = q.length > 0 ? "block" : "none"
  }

  // 1. Filter by category
  let list = currentGroups
  if (activeGroupTypeFilter !== "all") {
    if (activeGroupTypeFilter === "community") {
      list = list.filter((g) => g.groupType === "community" || g.isParentGroup)
    } else if (activeGroupTypeFilter === "group") {
      list = list.filter((g) => g.groupType === "group" || (!g.groupType && !g.isParentGroup))
    } else {
      list = list.filter((g) => g.groupType === activeGroupTypeFilter)
    }
  }

  // 2. Filter by search query (matching subject, parent community name, or JID)
  const matched = list.filter((g) => {
    const subject = (g.subject || "").toLowerCase()
    const parentName = (g.parentCommunityName || "").toLowerCase()
    const id = (g.id || "").toLowerCase()
    return subject.includes(qLower) || parentName.includes(qLower) || id.includes(qLower)
  })

  groupsDropdown.innerHTML = ""

  if (matched.length > 0) {
    const defaultOpt = document.createElement("option")
    defaultOpt.value = ""
    defaultOpt.textContent = q 
      ? `-- Matching groups (${matched.length} found) --` 
      : `-- Select a Group (${matched.length} available) --`
    groupsDropdown.appendChild(defaultOpt)

    matched.forEach((g) => {
      const opt = document.createElement("option")
      opt.value = g.id
      opt.dataset.subject = g.subject
      opt.dataset.groupType = g.groupType || "group"
      opt.dataset.parentName = g.parentCommunityName || ""

      let icon = "👥 "
      let label = g.subject
      if (g.groupType === "community_subgroup") {
        icon = "🏢 "
        label = `[${g.parentCommunityName || "Community"}] ${g.subject}`
      } else if (g.groupType === "announcement") {
        icon = "📢 "
        label = `[${g.parentCommunityName || "Announcements"}] ${g.subject}`
      } else if (g.groupType === "community" || g.isParentGroup) {
        icon = "👑 "
        label = `[Community] ${g.subject}`
      }

      opt.textContent = `${icon}${label} (${g.participantCount || 0} members)`
      groupsDropdown.appendChild(opt)
    })

    // If searching, auto-select first match
    if (q) {
      groupsDropdown.selectedIndex = 1
      activeSelectedGroupSubject = matched[0]?.subject || ""
      updateSelectedMeta(matched[0])
    } else {
      updateSelectedMeta(null)
    }

    if (groupFilterCount) {
      groupFilterCount.textContent = `${matched.length} of ${currentGroups.length} total`
    }
  } else if (q.length > 0) {
    // Manual Group JID / Name entry mode
    const normalizedJid = q.includes("@") ? q : `${q}@g.us`
    const opt = document.createElement("option")
    opt.value = normalizedJid
    opt.dataset.subject = q
    opt.textContent = `⚡ Custom/Manual JID: ${normalizedJid}`
    opt.selected = true
    groupsDropdown.appendChild(opt)

    activeSelectedGroupSubject = q
    updateSelectedMeta({ id: normalizedJid, subject: q, groupType: "manual" })

    if (groupFilterCount) {
      groupFilterCount.textContent = "Manual JID Mode"
    }
  } else {
    // Empty query & no groups
    const opt = document.createElement("option")
    opt.value = ""
    opt.textContent = currentGroups.length === 0 
      ? "-- Click Refresh Groups or Type JID --" 
      : "-- Select a Group --"
    groupsDropdown.appendChild(opt)

    updateSelectedMeta(null)

    if (currentGroups.length > 0) {
      currentGroups.forEach((g) => {
        const o = document.createElement("option")
        o.value = g.id
        o.dataset.subject = g.subject
        o.textContent = `${g.subject} (${g.participantCount} members)`
        groupsDropdown.appendChild(o)
      })
      if (groupFilterCount) {
        groupFilterCount.textContent = `${currentGroups.length} groups`
      }
    } else if (groupFilterCount) {
      groupFilterCount.textContent = ""
    }
  }

  updateGroupActionButtons()
}

function updateSelectedMeta(groupObj) {
  if (!selectedGroupMeta) return
  if (!groupObj) {
    selectedGroupMeta.style.display = "none"
    selectedGroupMeta.innerHTML = ""
    return
  }

  selectedGroupMeta.style.display = "block"
  if (groupObj.groupType === "community_subgroup") {
    selectedGroupMeta.innerHTML = `🏢 <span style="color:var(--primary); font-weight:600;">Community Sub-group</span> of <strong>${groupObj.parentCommunityName || "Parent Community"}</strong> • JID: <code style="color:var(--text-muted); font-size:0.75rem;">${groupObj.id}</code>`
  } else if (groupObj.groupType === "announcement") {
    selectedGroupMeta.innerHTML = `📢 <span style="color:var(--accent); font-weight:600;">Announcement Group</span> of <strong>${groupObj.parentCommunityName || "Parent Community"}</strong> • JID: <code style="color:var(--text-muted); font-size:0.75rem;">${groupObj.id}</code>`
  } else if (groupObj.groupType === "community" || groupObj.isParentGroup) {
    selectedGroupMeta.innerHTML = `👑 <span style="color:#f59e0b; font-weight:600;">Community Parent</span> • Extracting will recursively collect contacts across all member sub-groups!`
  } else if (groupObj.groupType === "manual") {
    selectedGroupMeta.innerHTML = `⚡ <span style="color:var(--primary);">Direct JID Mode:</span> <code style="color:var(--text-main); font-size:0.8rem;">${groupObj.id}</code>`
  } else {
    selectedGroupMeta.innerHTML = `👥 Standard WhatsApp Group • JID: <code style="color:var(--text-muted); font-size:0.75rem;">${groupObj.id}</code>`
  }
}

function updateGroupActionButtons() {
  const selectedJid = getEffectiveGroupJid()
  const hasJid = Boolean(selectedJid)

  if (extractContactsBtn) extractContactsBtn.disabled = !hasJid
  if (exportCsvBtn) exportCsvBtn.disabled = !hasJid || currentParticipants.length === 0
  if (transferToBroadcastBtn) transferToBroadcastBtn.disabled = currentParticipants.length === 0
}

function getEffectiveGroupJid() {
  const dropdownVal = groupsDropdown ? groupsDropdown.value.trim() : ""
  if (dropdownVal) return dropdownVal

  const searchVal = groupSearchInput ? groupSearchInput.value.trim() : ""
  if (searchVal) {
    return searchVal.includes("@") ? searchVal : `${searchVal}@g.us`
  }
  return ""
}

// Search input live typing listener
groupSearchInput?.addEventListener("input", () => {
  renderGroupsDropdown(groupSearchInput.value)
})

// Clear search button listener
clearGroupSearchBtn?.addEventListener("click", () => {
  if (groupSearchInput) {
    groupSearchInput.value = ""
    groupSearchInput.focus()
  }
  renderGroupsDropdown("")
})

// Groups dropdown change listener
groupsDropdown?.addEventListener("change", () => {
  const selectedOpt = groupsDropdown.selectedOptions[0]
  if (selectedOpt && selectedOpt.value) {
    activeSelectedGroupSubject = selectedOpt.dataset.subject || selectedOpt.textContent || ""
    if (groupSearchInput && selectedOpt.dataset.subject) {
      groupSearchInput.value = selectedOpt.dataset.subject
      if (clearGroupSearchBtn) clearGroupSearchBtn.style.display = "block"
    }
    const found = currentGroups.find((g) => g.id === selectedOpt.value)
    updateSelectedMeta(found || { id: selectedOpt.value, subject: selectedOpt.dataset.subject, groupType: selectedOpt.dataset.groupType, parentCommunityName: selectedOpt.dataset.parentName })
  } else {
    updateSelectedMeta(null)
  }
  updateGroupActionButtons()
})

fetchGroupsBtn?.addEventListener("click", async () => {
  try {
    fetchGroupsBtn.disabled = true
    const deepScan = includeCommunitiesCheckbox ? includeCommunitiesCheckbox.checked : true
    fetchGroupsBtn.textContent = deepScan ? "Scanning communities & groups..." : "Loading groups..."

    const res = await fetch(`/api/groups?sessionId=${currentSessionId}&includeCommunities=${deepScan ? "true" : "false"}`)
    const data = await res.json()

    fetchGroupsBtn.disabled = false
    fetchGroupsBtn.innerHTML = "<span>🔄</span> Refresh Groups"

    if (data.success && Array.isArray(data.groups)) {
      currentGroups = data.groups
      updateCategoryCounts()
      renderGroupsDropdown(groupSearchInput?.value || "")

      if (data.groups.length === 0) {
        alert("No groups found for this account. You can still manually type a Group JID above.")
      }
    } else {
      alert(`Could not fetch groups: ${data.error || "Unknown error"}`)
    }
  } catch (err) {
    fetchGroupsBtn.disabled = false
    fetchGroupsBtn.innerHTML = "<span>🔄</span> Refresh Groups"
    alert(`Error fetching groups: ${err.message}`)
  }
})

extractContactsBtn?.addEventListener("click", async () => {
  const groupJid = getEffectiveGroupJid()
  if (!groupJid) {
    alert("Please select a group or type a Group JID first.")
    return
  }

  try {
    extractContactsBtn.disabled = true
    extractContactsBtn.textContent = "Extracting..."

    const res = await fetch(`/api/groups/${encodeURIComponent(groupJid)}/participants?sessionId=${currentSessionId}`)
    const data = await res.json()

    extractContactsBtn.disabled = false
    extractContactsBtn.innerHTML = "<span>🔍</span> Extract Members"

    if (data.success && Array.isArray(data.participants)) {
      currentParticipants = data.participants
      activeFilteredParticipants = currentParticipants
      if (memberFilterInput) memberFilterInput.value = ""

      const foundGroup = currentGroups.find((g) => g.id === groupJid)
      let groupName = foundGroup ? foundGroup.subject : activeSelectedGroupSubject || groupJid
      if (foundGroup?.parentCommunityName) {
        groupName = `[${foundGroup.parentCommunityName}] ${foundGroup.subject}`
      }

      if (groupSummaryTitle) {
        groupSummaryTitle.textContent = `Members of "${groupName}"`
      }

      renderParticipantsTable(data.participants)
      updateGroupActionButtons()
    } else {
      alert(`Failed to extract participants: ${data.error}`)
    }
  } catch (err) {
    extractContactsBtn.disabled = false
    extractContactsBtn.innerHTML = "<span>🔍</span> Extract Members"
    alert(`Error: ${err.message}`)
  }
})

// Live search / filter within extracted group participants
memberFilterInput?.addEventListener("input", () => {
  const mq = (memberFilterInput.value || "").trim().toLowerCase()
  if (!mq) {
    activeFilteredParticipants = currentParticipants
  } else {
    activeFilteredParticipants = currentParticipants.filter((p) => {
      const phone = (p.phone || "").toLowerCase()
      const jid = (p.jid || "").toLowerCase()
      const role = (p.role || "").toLowerCase()
      return phone.includes(mq) || jid.includes(mq) || role.includes(mq)
    })
  }
  renderParticipantsTable(activeFilteredParticipants, currentParticipants.length)
})

function renderParticipantsTable(participants, totalCount = null) {
  const section = document.getElementById("participantsSection")
  const tbody = document.getElementById("participantsTableBody")
  const countBadge = document.getElementById("groupMemberCountBadge")

  section.style.display = "block"
  const total = totalCount !== null ? totalCount : currentParticipants.length
  
  if (participants.length === total) {
    countBadge.textContent = `${total} Members`
  } else {
    countBadge.textContent = `Showing ${participants.length} of ${total}`
  }

  tbody.innerHTML = ""

  if (participants.length === 0) {
    const tr = document.createElement("tr")
    tr.innerHTML = `<td colspan="5" style="text-align:center; color:var(--text-muted); padding: 1.5rem;">No members match the search filter.</td>`
    tbody.appendChild(tr)
    return
  }

  participants.forEach((p, idx) => {
    const tr = document.createElement("tr")
    const rolePill = `<span class="role-pill role-${p.role}">${p.role}</span>`
    const selfIndicator = p.isMe ? '<strong style="color:#10b981;">(You)</strong>' : "-"

    tr.innerHTML = `
      <td>${idx + 1}</td>
      <td><strong>${p.phone || "N/A"}</strong></td>
      <td style="font-family:monospace; font-size:0.75rem; color:var(--text-dim);">${p.jid}</td>
      <td>${rolePill}</td>
      <td>${selfIndicator}</td>
    `
    tbody.appendChild(tr)
  })
}

exportCsvBtn?.addEventListener("click", () => {
  const groupJid = getEffectiveGroupJid()
  if (!groupJid) return
  const groupObj = currentGroups.find((g) => g.id === groupJid)
  let groupName = groupObj ? groupObj.subject : activeSelectedGroupSubject || "group"
  if (groupObj?.parentCommunityName) {
    groupName = `${groupObj.parentCommunityName}_${groupName}`
  }

  // If user has filtered members, allow downloading the filtered list directly
  if (memberFilterInput && memberFilterInput.value.trim() && activeFilteredParticipants.length > 0) {
    const headers = ["Phone Number", "Full JID", "Role", "Is Self", "Group Name"]
    const rows = activeFilteredParticipants.map((p) => [
      `"${p.phone}"`,
      `"${p.jid}"`,
      `"${p.role}"`,
      `"${p.isMe ? "Yes" : "No"}"`,
      `"${groupName.replace(/"/g, '""')}"`
    ])
    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n")
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${groupName.replace(/[^a-zA-Z0-9_-]/g, "_")}_filtered_${Date.now()}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    return
  }

  window.open(`/api/groups/${encodeURIComponent(groupJid)}/export/csv?sessionId=${currentSessionId}&name=${encodeURIComponent(groupName)}`, "_blank")
})

transferToBroadcastBtn?.addEventListener("click", () => {
  const listToTransfer = activeFilteredParticipants.length > 0 ? activeFilteredParticipants : currentParticipants
  if (listToTransfer.length === 0) {
    alert("Please extract group contacts first.")
    return
  }

  const phoneLines = listToTransfer.map((p) => p.phone).filter(Boolean)
  recipientsTextarea.value = phoneLines.join("\n")
  updateRecipientCount()

  // Switch to Broadcast tab
  document.getElementById("tabBtnBroadcast")?.click()
  alert(`Transferred ${phoneLines.length} numbers to Broadcast Engine!`)
})


// ==========================================
// WhatsApp Warmer UI & Logic
// ==========================================
const startWarmerBtn = document.getElementById('startWarmerBtn')
const stopWarmerBtn = document.getElementById('stopWarmerBtn')

startWarmerBtn?.addEventListener('click', async () => {
  const targetsRaw = document.getElementById('warmerTargetsInput').value.trim()
  if (!targetsRaw) {
    alert('Please enter at least one target test phone number.')
    return
  }

  const targetNumbers = targetsRaw.split('\n').map((n) => n.trim()).filter(Boolean)
  const templatesRaw = document.getElementById('warmerTemplatesInput').value.trim()
  const messageTemplates = templatesRaw ? templatesRaw.split('\n').map((t) => t.trim()).filter(Boolean) : []
  const intervalSecMin = Number(document.getElementById('warmerMinSec').value) || 15
  const intervalSecMax = Number(document.getElementById('warmerMaxSec').value) || 45

  try {
    startWarmerBtn.disabled = true
    const res = await fetch('/api/warmer/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: currentSessionId,
        targetNumbers,
        messageTemplates,
        intervalSecMin,
        intervalSecMax
      })
    })

    const data = await res.json()
    if (data.success) {
      stopWarmerBtn.disabled = false
      alert('Warmer started! Activity will appear in the feed.')
    } else {
      startWarmerBtn.disabled = false
      alert(`Error starting warmer: ${data.error}`)
    }
  } catch (err) {
    startWarmerBtn.disabled = false
    alert(`Error: ${err.message}`)
  }
})

stopWarmerBtn?.addEventListener('click', async () => {
  try {
    await fetch('/api/warmer/stop', { method: 'POST' })
    startWarmerBtn.disabled = false
    stopWarmerBtn.disabled = true
  } catch (err) {
    console.error(err)
  }
})

function updateWarmerUI(stat) {
  if (!stat) return
  document.getElementById('warmerSentCount').textContent = stat.sentCount || 0
  startWarmerBtn.disabled = stat.active
  stopWarmerBtn.disabled = !stat.active
}

function appendWarmerLog(log) {
  const consoleEl = document.getElementById('warmerLogs')
  if (!consoleEl) return

  const row = document.createElement('div')
  row.className = 'log-row'
  const timeStr = new Date(log.timestamp).toLocaleTimeString()

  row.innerHTML = `<span class="log-time">[${timeStr}]</span> Sent test message to <strong>${log.phone}</strong>: <em>"${log.text}"</em>`
  consoleEl.appendChild(row)
  consoleEl.scrollTop = consoleEl.scrollHeight
}

// ==========================================
// License Controller UI & Logic
// ==========================================
const verifyLicenseBtn = document.getElementById('verifyLicenseBtn')
const copyMachineIdBtn = document.getElementById('copyMachineIdBtn')
const machineIdDisplay = document.getElementById('machineIdDisplay')

async function loadLicenseStatus() {
  try {
    const res = await fetch('/api/license/status')
    const data = await res.json()
    if (data.success && data.license) {
      renderLicenseDetails(data.license)
    }

    const mRes = await fetch('/api/license/machine-id')
    const mData = await mRes.json()
    if (mData.machineId) {
      machineIdDisplay.value = mData.machineId
    }
  } catch (err) {
    console.error(err)
  }
}

function renderLicenseDetails(lic) {
  const licStatusVal = document.getElementById('licStatusVal')
  const licCustomerVal = document.getElementById('licCustomerVal')
  const licExpiresVal = document.getElementById('licExpiresVal')
  const licMessageVal = document.getElementById('licMessageVal')

  licStatusVal.textContent = lic.valid ? `ACTIVE (${lic.status.toUpperCase()})` : `INVALID (${lic.status.toUpperCase()})`
  licStatusVal.style.color = lic.valid ? '#34d399' : '#f87171'

  licCustomerVal.textContent = lic.customerName || 'N/A'
  licExpiresVal.textContent = lic.expiresAt || 'Lifetime'
  licMessageVal.textContent = lic.message || ''

  licenseStatusText.textContent = lic.valid ? (lic.customerName || 'ACTIVE') : 'INVALID'
  licenseBadge.className = lic.valid ? 'badge badge-connected' : 'badge badge-disconnected'
}

verifyLicenseBtn?.addEventListener('click', async () => {
  const licenseKey = document.getElementById('licenseKeyInput').value.trim()
  const firebaseDbUrl = document.getElementById('firebaseDbUrlInput').value.trim()

  try {
    verifyLicenseBtn.disabled = true
    verifyLicenseBtn.textContent = 'Verifying...'

    const res = await fetch('/api/license/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ licenseKey, firebaseDbUrl })
    })

    const data = await res.json()
    verifyLicenseBtn.disabled = false
    verifyLicenseBtn.innerHTML = '<span>🔑</span> Verify License'

    if (data.success && data.license) {
      renderLicenseDetails(data.license)
      if (data.license.valid) {
        alert('✓ License successfully verified and activated!')
      } else {
        alert(`License validation failed: ${data.license.message}`)
      }
    }
  } catch (err) {
    verifyLicenseBtn.disabled = false
    verifyLicenseBtn.innerHTML = '<span>🔑</span> Verify License'
    alert(`Error verifying license: ${err.message}`)
  }
})

copyMachineIdBtn?.addEventListener('click', () => {
  navigator.clipboard.writeText(machineIdDisplay.value)
  copyMachineIdBtn.textContent = 'Copied!'
  setTimeout(() => {
    copyMachineIdBtn.textContent = 'Copy'
  }, 2000)
})

// Firebase Guide Modal Toggle
const firebaseModal = document.getElementById('firebaseHelpModal')
document.getElementById('openFirebaseHelpBtn')?.addEventListener('click', () => {
  firebaseModal.classList.add('open')
})
document.getElementById('closeFirebaseHelpBtn')?.addEventListener('click', () => {
  firebaseModal.classList.remove('open')
})

// Initialize on page load
window.addEventListener('DOMContentLoaded', () => {
  setupSSE()
  loadSessionStatus()
  loadLicenseStatus()
  updateRecipientCount()
})
