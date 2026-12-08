import { GraphError } from '../graph-error'

export type PublishPhase = 'prepare' | 'final'

/** Lỗi khi đăng: `prepare` = chưa có gì lên trang, `final` = lời gọi tạo bài. */
export class PublishError extends Error {
  phase: PublishPhase
  declare cause: GraphError

  constructor(phase: PublishPhase, cause: GraphError) {
    super(cause.message, { cause })
    this.name = 'PublishError'
    this.phase = phase
    this.cause = cause
  }
}

/** Chạy fn; mọi lỗi (GraphError hoặc lỗi khác) được gói thành PublishError. */
export async function inPhase<T>(
  phase: PublishPhase,
  fn: () => Promise<T>,
): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof PublishError) throw e
    if (e instanceof GraphError) throw new PublishError(phase, e)
    throw new PublishError(
      phase,
      new GraphError('other', e instanceof Error ? e.message : String(e)),
    )
  }
}
