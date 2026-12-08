import type { PublishRepository } from '../modules/posts/publish.repository'

export const UNKNOWN_OUTCOME_MESSAGE =
  'Không rõ đã đăng hay chưa, hãy kiểm tra trên trang'
const STUCK_MS = 15 * 60_000

/** Target publishing quá 15 phút ⇒ failed (không tự đăng lại để khỏi đăng đôi). */
export function recoverStuckTargets(deps: {
  targets: Pick<PublishRepository, 'failStuck'>
  now: () => Date
  /** Target đang được handler trong tiến trình này xử lý: không được coi là kẹt. */
  inFlight?: () => readonly string[]
}): Promise<{ id: string; pageId: string }[]> {
  const before = new Date(deps.now().getTime() - STUCK_MS)
  return deps.targets.failStuck(
    before,
    UNKNOWN_OUTCOME_MESSAGE,
    deps.inFlight?.(),
  )
}
