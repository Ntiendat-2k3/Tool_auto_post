import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { cleanupMedia, createMediaCleanup, findCleanable } from './cleanup'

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

  it('bỏ qua đường dẫn vượt ra ngoài mediaDir', async () => {
    const base = await mkdtemp(join(tmpdir(), 'cleanup-guard-'))
    const mediaDir = join(base, 'media')
    try {
      const { mkdir } = await import('node:fs/promises')
      await mkdir(mediaDir, { recursive: true })
      await writeFile(join(base, 'outside.jpg'), Buffer.alloc(10))
      const marked: string[] = []
      const logs: string[] = []
      const r = await cleanupMedia(
        {
          repo: { markDeleted: async (id: string) => void marked.push(id) },
          mediaDir,
          now: NOW,
          log: (m) => void logs.push(m),
        },
        [{ mediaId: 'm-escape', path: '../outside.jpg' }],
      )
      expect(r).toEqual({ deleted: 0, freedBytes: 0 })
      expect(marked).toEqual([])
      expect(logs.length).toBeGreaterThan(0)
      await expect(stat(join(base, 'outside.jpg'))).resolves.toBeDefined()
    } finally {
      await rm(base, { recursive: true, force: true })
    }
  })
})

describe('createMediaCleanup (orphan 24h floor)', () => {
  it('runNow() không bao giờ xoá ảnh mồ côi dưới 24h; ảnh mồ côi >= 24h mới bị xoá qua purgeMediaRecord', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cleanup-orphan-'))
    try {
      await writeFile(join(dir, 'fresh.jpg'), Buffer.alloc(12))
      await writeFile(join(dir, 'old.jpg'), Buffer.alloc(20))

      const records = [
        {
          mediaId: 'orphan-fresh',
          path: 'fresh.jpg',
          createdAt: new Date(NOW.getTime() - 23 * 3600_000),
        },
        {
          mediaId: 'orphan-old',
          path: 'old.jpg',
          createdAt: new Date(NOW.getTime() - 25 * 3600_000),
        },
      ]
      const purged: string[] = []
      const orphanCandidates = vi.fn(async (before: Date) =>
        records
          .filter((r) => r.createdAt < before)
          .map(({ mediaId, path }) => ({ mediaId, path })),
      )
      const purgeMediaRecord = vi.fn(async (id: string) => {
        purged.push(id)
      })
      const markDeleted = vi.fn(async () => {})

      const svc = createMediaCleanup({
        repo: {
          candidates: async () => [],
          markDeleted,
          orphanCandidates,
          purgeMediaRecord,
        },
        mediaDir: dir,
        settings: {
          get: async () => ({ autoCleanup: false, cleanupAfterDays: 7 }),
        },
        now: () => NOW,
      })

      const res = await svc.runNow()
      expect(res).toEqual({ deleted: 1, freedBytes: 20 })
      expect(orphanCandidates).toHaveBeenCalledWith(
        new Date(NOW.getTime() - 24 * 60 * 60_000),
      )
      expect(purged).toEqual(['orphan-old'])
      expect(markDeleted).not.toHaveBeenCalled()
      await expect(stat(join(dir, 'fresh.jpg'))).resolves.toBeDefined()
      await expect(stat(join(dir, 'old.jpg'))).rejects.toThrow()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('runScheduled() dùng max(cleanupAfterDays, 24h) cho orphanCandidates và fallback markDeleted khi thiếu purgeMediaRecord', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cleanup-sched-'))
    try {
      await writeFile(join(dir, 'very-old.jpg'), Buffer.alloc(15))
      const orphanCandidates = vi.fn(async () => [
        { mediaId: 'orphan-1', path: 'very-old.jpg' },
      ])
      const markDeleted = vi.fn(async () => {})

      const svc = createMediaCleanup({
        repo: {
          candidates: async () => [],
          markDeleted,
          orphanCandidates,
        },
        mediaDir: dir,
        settings: {
          get: async () => ({ autoCleanup: true, cleanupAfterDays: 7 }),
        },
        now: () => NOW,
      })

      const res = await svc.runScheduled()
      expect(res).toEqual({ deleted: 1, freedBytes: 15 })
      expect(orphanCandidates).toHaveBeenCalledWith(daysAgo(7))
      expect(markDeleted).toHaveBeenCalledWith('orphan-1', NOW)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
