import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_SKILL_CHARS, readPageSkill } from './page-skill'
import { videoCaptioner } from './video-library'

let tmp: string
beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'skill-'))
})
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true })
})

describe('readPageSkill', () => {
  it('đọc skill.md trong thư mục của đúng trang, cắt khi quá dài', async () => {
    await mkdir(join(tmp, 'Trang A_123'))
    await mkdir(join(tmp, 'Trang B_456'))
    await writeFile(join(tmp, 'Trang A_123', 'skill.md'), '  Giọng hài hước  ')
    await writeFile(
      join(tmp, 'Trang B_456', 'skill.md'),
      'x'.repeat(MAX_SKILL_CHARS + 50),
    )
    expect(await readPageSkill(tmp, '123')).toBe('Giọng hài hước')
    expect((await readPageSkill(tmp, '456'))?.length).toBe(MAX_SKILL_CHARS)
  })

  it('không có file, file trống hoặc không có thư mục thì null', async () => {
    await mkdir(join(tmp, 'Trang A_123'))
    await mkdir(join(tmp, 'Trang C_789'))
    await writeFile(join(tmp, 'Trang C_789', 'skill.md'), '   ')
    expect(await readPageSkill(tmp, '123')).toBeNull()
    expect(await readPageSkill(tmp, '789')).toBeNull()
    expect(await readPageSkill(tmp, '999')).toBeNull()
    expect(await readPageSkill(join(tmp, 'khong-co'), '123')).toBeNull()
  })
})

describe('videoCaptioner', () => {
  it('gửi skill của trang cho Gemini cùng video', async () => {
    const generateVideo = vi.fn(async () => ({ mediaId: 'm1', text: 'Cap' }))
    const caption = videoCaptioner(
      { generateVideo },
      { openFile: vi.fn() } as never,
      async (pageId) => (pageId === '123' ? 'Giọng hài hước' : null),
    )
    expect(await caption('m1', [], '123')).toBe('Cap')
    expect(generateVideo).toHaveBeenCalledWith(
      expect.objectContaining({ mediaId: 'm1', pageGuide: 'Giọng hài hước' }),
      expect.anything(),
    )
  })
})
