import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cleanupMedia, findCleanable } from './cleanup'

const NOW = new Date('2026-12-08T00:00:00Z')
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000)

describe('findCleanable', () => {
  it('bài còn target queued thì không dọn', async () => {
    const repo = {
      candidates: async () => [
        {
          mediaId: 'm1',
          path: 'a.jpg',
          statuses: ['published', 'queued'],
          lastPublishedAt: daysAgo(10),
        },
      ],
    }
    expect(await findCleanable(repo, NOW, 3)).toEqual([])
  })

  it('mọi target đã published, cũ 4 ngày, days=3 thì dọn', async () => {
    const repo = {
      candidates: async () => [
        {
          mediaId: 'm1',
          path: 'a.jpg',
          statuses: ['published', 'published'],
          lastPublishedAt: daysAgo(4),
        },
      ],
    }
    expect(await findCleanable(repo, NOW, 3)).toEqual([
      { mediaId: 'm1', path: 'a.jpg' },
    ])
  })
})

describe('findCleanable (huỷ hết)', () => {
  it('bài chỉ có target đã huỷ thì tính tuổi theo updated_at', async () => {
    const repo = {
      candidates: async () => [
        {
          mediaId: 'm1',
          path: 'a.jpg',
          statuses: ['cancelled'],
          lastPublishedAt: null,
          lastUpdatedAt: daysAgo(5),
        },
      ],
    }
    expect(await findCleanable(repo, NOW, 3)).toHaveLength(1)
  })
})

describe('cleanupMedia', () => {
  it('xoá file, đánh dấu DB, file đã mất vẫn cập nhật DB', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cleanup-'))
    try {
      await writeFile(join(dir, 'a.jpg'), Buffer.alloc(10))
      const marked: string[] = []
      const repo = { markDeleted: async (id: string) => void marked.push(id) }
      const r = await cleanupMedia({ repo, mediaDir: dir, now: NOW }, [
        { mediaId: 'm1', path: 'a.jpg' },
        { mediaId: 'm2', path: 'mat.jpg' },
      ])
      expect(r).toEqual({ deleted: 2, freedBytes: 10 })
      expect(marked).toEqual(['m1', 'm2'])
      await expect(stat(join(dir, 'a.jpg'))).rejects.toThrow()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
