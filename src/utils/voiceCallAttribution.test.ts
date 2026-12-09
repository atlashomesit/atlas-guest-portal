import { beforeEach, describe, expect, it } from 'vitest'
import { captureVoiceCallId, readVoiceCallId } from './voiceCallAttribution'

describe('voiceCallAttribution (TVOI-114)', () => {
  beforeEach(() => window.sessionStorage.clear())

  it('saves the id from the link and reads it back', () => {
    captureVoiceCallId('?tenant=x&utm_source=guest_voice&voiceCallId=abc-123')
    expect(readVoiceCallId()).toBe('abc-123')
  })

  it('keeps the saved id when a later page has none', () => {
    captureVoiceCallId('?voiceCallId=abc-123')
    captureVoiceCallId('?checkIn=2026-12-20')
    expect(readVoiceCallId()).toBe('abc-123')
  })

  it('ignores an id over 80 characters', () => {
    captureVoiceCallId(`?voiceCallId=${'a'.repeat(81)}`)
    expect(readVoiceCallId()).toBeNull()
  })

  it('returns null when nothing was captured', () => {
    expect(readVoiceCallId()).toBeNull()
  })
})
