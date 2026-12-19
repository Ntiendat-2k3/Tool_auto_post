import { describe, expect, it } from 'vitest'
import { captionPrompt } from './video-library'

describe('captionPrompt', () => {
  it('gửi kèm caption cũ để Gemini viết khác', () => {
    const prompt = captionPrompt(['Mùa hè rực rỡ', 'Biển xanh'])
    expect(prompt).toContain('(1) Mùa hè rực rỡ')
    expect(prompt).toContain('(2) Biển xanh')
    expect(prompt).toContain('khác hẳn')
    expect(prompt.length).toBeLessThanOrEqual(1000)
  })
})
