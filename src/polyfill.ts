import WebSocket from 'ws'

// Node 22+ (and particularly Node 26) introduced an experimental globalThis.WebSocket
// that implements WebSocket-over-HTTP2 which fails to negotiate with WhatsApp's servers.
// Overriding globalThis.WebSocket with the robust and proven 'ws' library ensures
// rock-solid connectivity and instant QR code generation.
;(globalThis as any).WebSocket = WebSocket
