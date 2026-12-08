export type Closers = {
  closeServer(): Promise<void>
  stopBoss(): Promise<void>
  endPool(): Promise<void>
}

/** Tạo hàm tắt tuần tự: server, boss, pool. Trả về exit code; chống gọi lặp. */
export function createShutdown(closers: Closers) {
  let running: Promise<number> | undefined
  return function shutdown(): Promise<number> {
    running ??= (async () => {
      try {
        await closers.closeServer()
        await closers.stopBoss()
        await closers.endPool()
        return 0
      } catch (err) {
        console.error('[shutdown]', err)
        return 1
      }
    })()
    return running
  }
}
