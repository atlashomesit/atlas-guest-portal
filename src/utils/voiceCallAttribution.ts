// TVOI-114: remember which website voice call sent the guest here, so a paid booking can be counted under "Bookings from calls".
// The voice agent's links carry `?voiceCallId=...`. It is kept for this browser tab only and sent once, at checkout.
const STORAGE_KEY = 'atlas_voice_call_id'
const MAX_LEN = 80

export function captureVoiceCallId(search: string): void {
  try {
    const raw = new URLSearchParams(search || '').get('voiceCallId')?.trim()
    if (!raw || raw.length > MAX_LEN) return
    window.sessionStorage.setItem(STORAGE_KEY, raw)
  } catch {
    // storage blocked: attribution is optional, never break the page
  }
}

export function readVoiceCallId(): string | null {
  try {
    const v = window.sessionStorage.getItem(STORAGE_KEY)
    return v && v.length <= MAX_LEN ? v : null
  } catch {
    return null
  }
}
