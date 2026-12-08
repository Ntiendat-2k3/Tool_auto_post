import { GraphError } from '../modules/facebook/graph-error'
import { PublishError } from '../modules/facebook/publishers/publish-error'

/** Mô tả lỗi an toàn để log: chỉ kind/code/message (đã được che token), không dump cả object. */
export function describeError(err: unknown): string {
  const g =
    err instanceof PublishError
      ? err.cause
      : err instanceof GraphError
        ? err
        : undefined
  if (g) return `kind=${g.kind} code=${g.code ?? '-'} message=${g.message}`
  return err instanceof Error ? err.message : 'lỗi không rõ'
}
