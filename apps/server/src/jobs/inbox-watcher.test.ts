import { EventEmitter } from 'node:events'
import { mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { watch } from 'chokidar'
import { expect, it, vi } from 'vitest'
import type { InboxService } from '../modules/inbox/inbox.service'
import { startInboxWatcher } from './inbox-watcher'

vi.mock('chokidar', () => ({ watch: vi.fn() }))

it('thả lại cùng tên khi AI đang chạy vẫn được nhập, bỏ qua ảnh và sự kiện lặp', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'watch-inbox-'))
  const emitter = Object.assign(new EventEmitter(), { close: async () => {} })
  vi.mocked(watch).mockReturnValue(
    emitter as unknown as ReturnType<typeof watch>,
  )
  const video = join(dir, 'clip.MP4')
  const photo = join(dir, 'ảnh.jpg')
  let release!: () => void
  const waiting = new Promise<void>((resolve) => {
    release = resolve
  })
  const received: string[] = []
  const ingest = vi.fn(async (path: string) => {
    await rename(path, join(dir, String(received.length)))
    received.push(path)
    await waiting
    return 'đã nhập'
  })
  const service = {
    inboxRoot: async () => dir,
    syncFolders: async () => {},
    resume: async () => {},
    pendingFiles: async () => [],
    ingest,
  } as unknown as InboxService
  const watcher = startInboxWatcher({ service, log: vi.fn() })
  try {
    await vi.waitFor(() => expect(emitter.listenerCount('add')).toBe(1))
    await writeFile(photo, 'ảnh')
    emitter.emit('add', photo)
    await writeFile(video, 'giống nhau')
    emitter.emit('add', video)
    await vi.waitFor(() => expect(received).toEqual([video]))
    await writeFile(video, 'giống nhau')
    emitter.emit('add', video)
    emitter.emit('change', video)
    release()
    await vi.waitFor(() => expect(received).toEqual([video, video]))
    expect(await readFile(photo, 'utf8')).toBe('ảnh')
    expect(ingest).toHaveBeenCalledTimes(2)
  } finally {
    release()
    await watcher.stop()
    await rm(dir, { recursive: true, force: true })
  }
})
