import {
  commentTextFromFilename,
  extractSeqFromFilename,
  imageLabelFromFilename,
  type LinkFormatRule,
  type PoolDto,
  type PoolKind,
  renderSpintax,
} from '@tap/shared'
import type { EffectiveCommentConfig, PoolItemRow } from './pools.repository'
import {
  hasUnescapedLinkPlaceholder,
  type PickedPoolItem,
} from './pools.service'

export type CommentResolverPools = {
  getEffectiveCommentConfig(pageId: string): Promise<EffectiveCommentConfig>
  getEffectivePool(pageId: string, kind: PoolKind): Promise<PoolDto | null>
  getItemBySeq(poolId: string, seq: number): Promise<PoolItemRow | null>
  pickSequentialItem?(
    poolId: string,
    seq: number,
  ): Promise<PickedPoolItem | null>
  pickManyFromPool(
    poolId: string,
    count: number | null,
    opts?: { raw?: boolean },
  ): Promise<PickedPoolItem[]>
  peekManyFromPool(
    poolId: string,
    count: number | null,
    rngOrOpts?: (() => number) | { raw?: boolean },
    maybeOpts?: { raw?: boolean },
  ): Promise<PickedPoolItem[]>
  pickFromPool?(poolId: string): Promise<string | null>
  pick?(
    pageId: string,
    kind: PoolKind,
    opts?: { raw?: boolean },
  ): Promise<string | null>
  consume?(itemIds: string[]): Promise<void>
}

export type CommentResolverDeps = {
  pools: CommentResolverPools
}

export type ResolveCommentContext = {
  baseCaption: string
  sourceFilename?: string | null
  linkUrl?: string | null
  linkRules?: LinkFormatRule[]
  now?: Date
  consume: boolean
  rng?: () => number
}

export type ResolvedCommentItem = {
  text: string
  mediaId: string | null
  mediaUrl: string | null
}

export type ResolveCommentResult = {
  comments: ResolvedCommentItem[]
  poolItemIds: string[]
  warnings: string[]
  skippedReason?: 'missing_seq' | 'missing_comment_seq'
}

export function isCommentResolverPools(
  pools: unknown,
): pools is CommentResolverPools {
  const p = pools as Partial<CommentResolverPools> | null | undefined
  return (
    typeof p?.getEffectiveCommentConfig === 'function' &&
    typeof p?.getEffectivePool === 'function' &&
    typeof p?.getItemBySeq === 'function' &&
    typeof p?.pickManyFromPool === 'function' &&
    typeof p?.peekManyFromPool === 'function'
  )
}

export function toMediaUrl(mediaId: string | null | undefined): string | null {
  return mediaId ? `/api/media/${mediaId}/file` : null
}

async function resolveSeqItem(
  pools: CommentResolverPools,
  poolId: string,
  seq: number,
  consume: boolean,
): Promise<{ id: string; text: string; mediaId: string | null } | null> {
  if (consume) {
    if (pools.pickSequentialItem) {
      const picked = await pools.pickSequentialItem(poolId, seq)
      return picked
        ? { id: picked.id, text: picked.text, mediaId: picked.mediaId }
        : null
    }
    const row = await pools.getItemBySeq(poolId, seq)
    if (!row) return null
    await pools.consume?.([row.id])
    return { id: row.id, text: row.text, mediaId: row.mediaId ?? null }
  }
  const row = await pools.getItemBySeq(poolId, seq)
  return row
    ? { id: row.id, text: row.text, mediaId: row.mediaId ?? null }
    : null
}

async function resolveLinksForItems(
  pools: CommentResolverPools,
  pageId: string,
  cfg: EffectiveCommentConfig,
  neededCount: number,
  context: { linkUrl?: string | null; consume: boolean; rng: () => number },
  warnings: string[],
  poolItemIds: string[],
): Promise<Array<string | undefined>> {
  if (neededCount <= 0) return []
  const preset = context.linkUrl?.trim()
  if (preset) {
    return Array.from({ length: neededCount }, () => preset)
  }

  const targetLinkPool =
    cfg.linkedLinkPool ?? (await pools.getEffectivePool(pageId, 'link'))

  if (!targetLinkPool) {
    if (context.consume && pools.pick) {
      const results: Array<string | undefined> = []
      let warned = false
      for (let i = 0; i < neededCount; i++) {
        const picked = await pools.pick(pageId, 'link')
        if (picked === null && !warned) {
          warnings.push('Kho link comment rỗng')
          warned = true
        }
        results.push(picked ?? undefined)
      }
      return results
    }
    warnings.push('Kho link comment rỗng')
    return Array.from({ length: neededCount }, () => undefined)
  }

  if (context.consume) {
    const results: Array<string | undefined> = []
    let warned = false
    for (let i = 0; i < neededCount; i++) {
      let picked: string | null = null
      if (pools.pickFromPool) {
        picked = await pools.pickFromPool(targetLinkPool.id)
      } else {
        picked =
          (await pools.pickManyFromPool(targetLinkPool.id, 1))[0]?.text ?? null
      }
      if (picked === null && !warned) {
        warnings.push('Kho link comment rỗng')
        warned = true
      }
      results.push(picked ?? undefined)
    }
    return results
  }

  const peeked = await pools.peekManyFromPool(
    targetLinkPool.id,
    neededCount,
    context.rng,
  )
  if (peeked.length < neededCount) {
    warnings.push('Kho link comment rỗng')
  }
  for (const item of peeked) {
    poolItemIds.push(item.id)
  }
  return Array.from(
    { length: neededCount },
    (_, idx) => peeked[idx]?.text ?? undefined,
  )
}

/**
 * Phân giải danh sách bình luận (nhiều tầng + ảnh đính kèm) cho một trang theo 7 nhánh cấu hình:
 * `folder_silent`, `folder_named`, `stt`, `filename`, `sequential`, `random`, `none`.
 */
export async function resolvePageComments(
  deps: CommentResolverDeps,
  pageId: string,
  context: ResolveCommentContext,
): Promise<ResolveCommentResult> {
  const cfg = await deps.pools.getEffectiveCommentConfig(pageId)
  const rng = context.rng ?? Math.random
  const now = context.now ?? new Date()
  const warnings: string[] = []
  const poolItemIds: string[] = []

  // Nhánh 1 & 2: folder_silent / folder_named
  if (cfg.imageMode === 'folder_silent' || cfg.imageMode === 'folder_named') {
    if (!cfg.imagePool) {
      warnings.push('Chưa chọn kho ảnh comment')
      return { comments: [], poolItemIds, warnings }
    }
    const count = cfg.imageCount ?? 1
    const picked = context.consume
      ? await deps.pools.pickManyFromPool(cfg.imagePool.id, count, {
          raw: true,
        })
      : await deps.pools.peekManyFromPool(cfg.imagePool.id, count, rng, {
          raw: true,
        })
    if (picked.length === 0) {
      warnings.push(`Kho ảnh comment "${cfg.imagePool.name}" đang rỗng`)
      return { comments: [], poolItemIds, warnings }
    }
    const comments: ResolvedCommentItem[] = []
    let missingMediaWarned = false
    for (const img of picked) {
      if (!context.consume) poolItemIds.push(img.id)
      if (!img.mediaId) {
        if (!missingMediaWarned) {
          warnings.push('Ảnh trong kho đã bị xóa')
          missingMediaWarned = true
        }
        if (cfg.imageMode === 'folder_silent') continue
      }
      const text =
        cfg.imageMode === 'folder_silent'
          ? ''
          : imageLabelFromFilename(img.text)
      comments.push({
        text,
        mediaId: img.mediaId,
        mediaUrl: toMediaUrl(img.mediaId),
      })
    }
    return { comments, poolItemIds, warnings }
  }

  // Nhánh 3: imageMode === 'stt'
  if (cfg.imageMode === 'stt') {
    const seq = context.sourceFilename
      ? extractSeqFromFilename(context.sourceFilename)
      : null
    if (seq === null) {
      return {
        comments: [],
        poolItemIds,
        warnings,
        skippedReason: 'missing_seq',
      }
    }
    if (!cfg.pool) {
      return {
        comments: [],
        poolItemIds,
        warnings,
        skippedReason: 'missing_comment_seq',
      }
    }
    const commentItem = await resolveSeqItem(
      deps.pools,
      cfg.pool.id,
      seq,
      context.consume,
    )
    if (!commentItem) {
      return {
        comments: [],
        poolItemIds,
        warnings,
        skippedReason: 'missing_comment_seq',
      }
    }
    if (!context.consume) poolItemIds.push(commentItem.id)

    let mediaId: string | null = null
    if (cfg.imagePool) {
      const imgItem = await resolveSeqItem(
        deps.pools,
        cfg.imagePool.id,
        seq,
        context.consume,
      )
      if (imgItem?.mediaId) {
        mediaId = imgItem.mediaId
        if (!context.consume) poolItemIds.push(imgItem.id)
      } else {
        warnings.push(`Thiếu ảnh comment STT ${seq}`)
      }
    } else {
      warnings.push(`Thiếu ảnh comment STT ${seq}`)
    }

    const needsLink = hasUnescapedLinkPlaceholder(commentItem.text)
    const [link] = needsLink
      ? await resolveLinksForItems(
          deps.pools,
          pageId,
          cfg,
          1,
          { linkUrl: context.linkUrl, consume: context.consume, rng },
          warnings,
          poolItemIds,
        )
      : [undefined]

    const text = renderSpintax(commentItem.text, rng, {
      now,
      caption: context.baseCaption,
      link,
    })
    return {
      comments: [{ text, mediaId, mediaUrl: toMediaUrl(mediaId) }],
      poolItemIds,
      warnings,
    }
  }

  // Nhánh 4: mode === 'filename'
  if (cfg.mode === 'filename') {
    if (!context.sourceFilename) {
      return { comments: [], poolItemIds, warnings }
    }
    const text = commentTextFromFilename(
      context.sourceFilename,
      context.linkRules ?? [],
    )
    if (!text.trim()) {
      return { comments: [], poolItemIds, warnings }
    }
    return {
      comments: [{ text, mediaId: null, mediaUrl: null }],
      poolItemIds,
      warnings,
    }
  }

  // Nhánh 5: mode === 'sequential' (imageMode === null)
  if (cfg.mode === 'sequential') {
    const seq = context.sourceFilename
      ? extractSeqFromFilename(context.sourceFilename)
      : null
    if (seq === null) {
      return {
        comments: [],
        poolItemIds,
        warnings,
        skippedReason: 'missing_seq',
      }
    }
    if (!cfg.pool) {
      return {
        comments: [],
        poolItemIds,
        warnings,
        skippedReason: 'missing_comment_seq',
      }
    }
    const commentItem = await resolveSeqItem(
      deps.pools,
      cfg.pool.id,
      seq,
      context.consume,
    )
    if (!commentItem) {
      return {
        comments: [],
        poolItemIds,
        warnings,
        skippedReason: 'missing_comment_seq',
      }
    }
    if (!context.consume) poolItemIds.push(commentItem.id)

    const needsLink = hasUnescapedLinkPlaceholder(commentItem.text)
    const [link] = needsLink
      ? await resolveLinksForItems(
          deps.pools,
          pageId,
          cfg,
          1,
          { linkUrl: context.linkUrl, consume: context.consume, rng },
          warnings,
          poolItemIds,
        )
      : [undefined]

    const text = renderSpintax(commentItem.text, rng, {
      now,
      caption: context.baseCaption,
      link,
    })
    return {
      comments: [{ text, mediaId: null, mediaUrl: null }],
      poolItemIds,
      warnings,
    }
  }

  // Nhánh 6: mode === 'random' (imageMode === null)
  if (cfg.mode === 'random') {
    if (!cfg.pool) {
      return { comments: [], poolItemIds, warnings }
    }
    const picked = context.consume
      ? await deps.pools.pickManyFromPool(cfg.pool.id, cfg.commentCount, {
          raw: true,
        })
      : await deps.pools.peekManyFromPool(cfg.pool.id, cfg.commentCount, rng, {
          raw: true,
        })
    if (picked.length === 0) {
      return { comments: [], poolItemIds, warnings }
    }
    if (!context.consume) {
      for (const item of picked) poolItemIds.push(item.id)
    }

    const needLinkIndices = picked
      .map((item, idx) => (hasUnescapedLinkPlaceholder(item.text) ? idx : -1))
      .filter((idx) => idx !== -1)

    const resolvedLinks = await resolveLinksForItems(
      deps.pools,
      pageId,
      cfg,
      needLinkIndices.length,
      { linkUrl: context.linkUrl, consume: context.consume, rng },
      warnings,
      poolItemIds,
    )
    const linkByIndex = new Map<number, string | undefined>()
    needLinkIndices.forEach((commentIdx, linkIdx) => {
      linkByIndex.set(commentIdx, resolvedLinks[linkIdx])
    })

    const comments: ResolvedCommentItem[] = picked.map((item, idx) => ({
      text: renderSpintax(item.text, rng, {
        now,
        caption: context.baseCaption,
        link: linkByIndex.get(idx),
      }),
      mediaId: null,
      mediaUrl: null,
    }))
    return { comments, poolItemIds, warnings }
  }

  // Nhánh 7: mode === 'none' hoặc chưa cấu hình
  return { comments: [], poolItemIds, warnings }
}
