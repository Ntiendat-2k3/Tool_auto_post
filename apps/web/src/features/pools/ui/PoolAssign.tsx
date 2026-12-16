import {
  ASSIGNABLE_POOL_KINDS,
  type AssignmentMode,
  type CommentImageMode,
  type GroupDto,
  type PageDto,
  type PoolAssignmentDto,
  type PoolDto,
  type PoolKind,
} from '@tap/shared'
import { Alert, Checkbox, InputNumber, Select } from 'antd'
import { useState } from 'react'
import {
  Choice,
  ChoiceGroup,
  fieldLabelStyle,
  pillStyle,
  Segmented,
  usePalette,
} from '../../../shared/ui/atoms/design'
import {
  POOL_KIND_LABEL,
  POOL_STRATEGY_LABEL,
  type PoolAssignment,
} from '../pools.api'

export type OwnerType = 'page' | 'group'

export type CaptionUiMode =
  | 'inherit'
  | 'filename'
  | 'random'
  | 'sequential'
  | 'filename_link'

export type CommentUiMode =
  | 'inherit'
  | 'none'
  | 'filename'
  | 'random'
  | 'sequential'

export type AssignmentDraft = {
  captionMode: CaptionUiMode
  commentMode: CommentUiMode
  poolId: string | null
  linkPoolId: string | null
  inlineLink: boolean
  commentCount: number | null
  imageMode: CommentImageMode | null
  imagePoolId: string | null
  imageCount: number
}

export const EMPTY_ASSIGNMENT_DRAFT: AssignmentDraft = {
  captionMode: 'inherit',
  commentMode: 'inherit',
  poolId: null,
  linkPoolId: null,
  inlineLink: false,
  commentCount: 1,
  imageMode: null,
  imagePoolId: null,
  imageCount: 1,
}

const NONE = '__none__'

function clampCount(val: number | null | undefined, fallback = 1): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback
  return Math.min(20, Math.max(1, Math.trunc(val)))
}

export function findAssignment(
  assignments: PoolAssignmentDto[],
  ownerType: OwnerType,
  ownerId: string,
  kind: PoolKind,
): PoolAssignmentDto | undefined {
  return assignments.find(
    (a) =>
      a.ownerType === ownerType && a.ownerId === ownerId && a.kind === kind,
  )
}

export function draftFromAssignment(
  assignment: PoolAssignmentDto | undefined,
  allPools: PoolDto[],
  kind: PoolKind,
): AssignmentDraft {
  if (kind === 'link' || kind === 'comment_image') {
    return {
      ...EMPTY_ASSIGNMENT_DRAFT,
      poolId: assignment?.poolId ?? null,
    }
  }
  if (!assignment) {
    return { ...EMPTY_ASSIGNMENT_DRAFT }
  }

  if (kind === 'comment') {
    const imageMode = assignment.imageMode ?? null
    if (imageMode === 'folder_named' || imageMode === 'folder_silent') {
      return {
        ...EMPTY_ASSIGNMENT_DRAFT,
        imageMode,
        imagePoolId: assignment.imagePoolId ?? null,
        imageCount: clampCount(assignment.imageCount, 1),
      }
    }
    if (imageMode === 'stt') {
      return {
        ...EMPTY_ASSIGNMENT_DRAFT,
        commentMode: 'sequential',
        poolId: assignment.poolId ?? null,
        commentCount: null,
        imageMode: 'stt',
        imagePoolId: assignment.imagePoolId ?? null,
      }
    }

    const mode = assignment.mode ?? null
    if (mode === 'none' || mode === 'filename') {
      return { ...EMPTY_ASSIGNMENT_DRAFT, commentMode: mode }
    }
    if (mode === 'sequential') {
      return {
        ...EMPTY_ASSIGNMENT_DRAFT,
        commentMode: 'sequential',
        poolId: assignment.poolId ?? null,
        commentCount: null,
      }
    }
    if (mode === 'random') {
      return {
        ...EMPTY_ASSIGNMENT_DRAFT,
        commentMode: 'random',
        poolId: assignment.poolId ?? null,
        commentCount:
          assignment.commentCount === null
            ? null
            : clampCount(assignment.commentCount, 1),
      }
    }
    if (!assignment.poolId) {
      return { ...EMPTY_ASSIGNMENT_DRAFT }
    }
    const pool = allPools.find((x) => x.id === assignment.poolId)
    const inferred: CommentUiMode =
      pool?.strategy === 'sequential' ? 'sequential' : 'random'
    return {
      ...EMPTY_ASSIGNMENT_DRAFT,
      commentMode: inferred,
      poolId: assignment.poolId,
      commentCount:
        inferred === 'sequential'
          ? null
          : assignment.commentCount === null
            ? null
            : clampCount(assignment.commentCount, 1),
    }
  }

  // kind === 'caption'
  const mode = assignment.mode ?? null
  if (mode === 'filename') {
    return { ...EMPTY_ASSIGNMENT_DRAFT, captionMode: 'filename' }
  }
  if (mode === 'filename_link' || mode === 'filename_link_inline') {
    return {
      ...EMPTY_ASSIGNMENT_DRAFT,
      captionMode: 'filename_link',
      linkPoolId: assignment.linkPoolId ?? null,
      inlineLink: mode === 'filename_link_inline',
    }
  }
  if (mode === 'sequential' || mode === 'random') {
    return {
      ...EMPTY_ASSIGNMENT_DRAFT,
      captionMode: mode,
      poolId: assignment.poolId,
    }
  }
  // Dòng v1 cũ (chỉ có poolId, chưa có mode): suy ra theo chiến lược kho.
  const pool = assignment.poolId
    ? allPools.find((x) => x.id === assignment.poolId)
    : undefined
  const inferred: CaptionUiMode =
    pool?.strategy === 'sequential' ? 'sequential' : 'random'
  return {
    ...EMPTY_ASSIGNMENT_DRAFT,
    captionMode: inferred,
    poolId: assignment.poolId,
  }
}

export function toAssignmentPayload(
  kind: PoolKind,
  draft: AssignmentDraft,
  allPools: PoolDto[],
): {
  poolId: string | null
  mode?: AssignmentMode | null
  linkPoolId?: string | null
  commentCount?: number | null
  imageMode?: CommentImageMode | null
  imagePoolId?: string | null
  imageCount?: number | null
} | null {
  if (kind === 'comment_image' || kind === 'bio') return null
  if (kind === 'link') {
    return { poolId: draft.poolId }
  }

  if (kind === 'comment') {
    if (
      draft.imageMode === 'folder_named' ||
      draft.imageMode === 'folder_silent'
    ) {
      if (!draft.imagePoolId) return null
      const chosenImage = allPools.find((x) => x.id === draft.imagePoolId)
      if (chosenImage?.kind !== 'comment_image') return null
      return {
        poolId: null,
        mode: null,
        commentCount: null,
        imageMode: draft.imageMode,
        imagePoolId: draft.imagePoolId,
        imageCount: clampCount(draft.imageCount, 1),
      }
    }

    if (draft.imageMode === 'stt') {
      if (!draft.imagePoolId || !draft.poolId) return null
      const chosenImage = allPools.find((x) => x.id === draft.imagePoolId)
      const chosenComment = allPools.find((x) => x.id === draft.poolId)
      if (chosenImage?.kind !== 'comment_image') return null
      if (
        chosenComment?.kind !== 'comment' ||
        (chosenComment.strategy ?? 'random') !== 'sequential'
      ) {
        return null
      }
      return {
        poolId: draft.poolId,
        mode: 'sequential',
        commentCount: null,
        imageMode: 'stt',
        imagePoolId: draft.imagePoolId,
        imageCount: null,
      }
    }

    // imageMode === null
    if (draft.commentMode === 'inherit') {
      return {
        poolId: null,
        mode: null,
        commentCount: null,
        imageMode: null,
        imagePoolId: null,
        imageCount: null,
      }
    }
    if (draft.commentMode === 'none' || draft.commentMode === 'filename') {
      return {
        poolId: null,
        mode: draft.commentMode,
        commentCount: null,
        imageMode: null,
        imagePoolId: null,
        imageCount: null,
      }
    }
    if (!draft.poolId) return null
    const chosen = allPools.find((x) => x.id === draft.poolId)
    if (
      chosen?.kind !== 'comment' ||
      (chosen.strategy ?? 'random') !== draft.commentMode
    ) {
      return null
    }
    return {
      poolId: draft.poolId,
      mode: draft.commentMode,
      commentCount:
        draft.commentMode === 'random'
          ? draft.commentCount === null
            ? null
            : clampCount(draft.commentCount, 1)
          : null,
      imageMode: null,
      imagePoolId: null,
      imageCount: null,
    }
  }

  // kind === 'caption'
  if (draft.captionMode === 'inherit') {
    return { poolId: null, mode: null, linkPoolId: null }
  }
  if (draft.captionMode === 'filename') {
    return { poolId: null, mode: 'filename', linkPoolId: null }
  }
  if (draft.captionMode === 'filename_link') {
    if (!draft.linkPoolId) return null
    return {
      poolId: null,
      mode: draft.inlineLink ? 'filename_link_inline' : 'filename_link',
      linkPoolId: draft.linkPoolId,
    }
  }
  if (!draft.poolId) return null
  const chosen = allPools.find((x) => x.id === draft.poolId)
  if (
    chosen?.kind !== 'caption' ||
    (chosen.strategy ?? 'random') !== draft.captionMode
  ) {
    return null
  }
  return { poolId: draft.poolId, mode: draft.captionMode, linkPoolId: null }
}

export function formatCaptionAssignment(
  a: PoolAssignmentDto,
  poolName: (id: string | null | undefined) => string | null,
): string {
  if (a.mode === 'filename') return 'Tên tệp'
  if (a.mode === 'filename_link') {
    return `Tên tệp + Link (${poolName(a.linkPoolId) ?? '?'})`
  }
  if (a.mode === 'filename_link_inline') {
    return `Tên tệp + Link chung 1 dòng (${poolName(a.linkPoolId) ?? '?'})`
  }
  if (a.mode === 'sequential') {
    return `Khớp STT: ${poolName(a.poolId) ?? '?'}`
  }
  return `Ngẫu nhiên: ${poolName(a.poolId) ?? '?'}`
}

export function formatCommentAssignment(
  a: PoolAssignmentDto,
  poolName: (id: string | null | undefined) => string | null,
): string {
  if (a.imageMode === 'folder_silent') {
    return `Chỉ comment ảnh (${poolName(a.imagePoolId) ?? '?'}, ${a.imageCount ?? 1} ảnh)`
  }
  if (a.imageMode === 'folder_named') {
    return `Comment = tên file ảnh (${poolName(a.imagePoolId) ?? '?'}, ${a.imageCount ?? 1} ảnh)`
  }
  if (a.imageMode === 'stt') {
    return `Khớp STT: ${poolName(a.poolId) ?? '?'} + ảnh ${poolName(a.imagePoolId) ?? '?'}`
  }
  if (a.mode === 'none') return 'Không bình luận'
  if (a.mode === 'filename') return 'Từ tên tệp (bỏ #hashtag)'
  if (a.mode === 'sequential') {
    return `Khớp STT: ${poolName(a.poolId) ?? '?'}`
  }
  const countLabel =
    a.commentCount == null ? 'rải hết kho' : `${a.commentCount} comment/bài`
  return `Ngẫu nhiên: ${poolName(a.poolId) ?? '?'} (${countLabel})`
}

function RadioPill({
  name,
  checked,
  disabled = false,
  onChange,
  label,
}: {
  name: string
  checked: boolean
  disabled?: boolean
  onChange: () => void
  label: string
}) {
  const p = usePalette()
  return (
    <label
      className="choice"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxSizing: 'border-box',
        userSelect: 'none',
        minHeight: 38,
        padding: '0 14px',
        borderRadius: 999,
        fontSize: 13,
        fontWeight: 600,
        border: `1px solid ${checked ? p.accent : p.lineStrong}`,
        background: checked ? p.accent : 'transparent',
        color: checked ? p.onAccent : p.text,
        opacity: disabled ? 0.5 : 1,
        cursor: disabled ? 'not-allowed' : 'pointer',
      }}
    >
      <input
        type="radio"
        name={name}
        className="sr-only"
        checked={checked}
        disabled={disabled}
        onChange={onChange}
      />
      {label}
    </label>
  )
}

function StrategyPoolPicker({
  kind,
  targetStrategy,
  allPools,
  poolId,
  onSelectPool,
}: {
  kind: 'caption' | 'comment'
  targetStrategy: 'random' | 'sequential'
  allPools: PoolDto[]
  poolId: string | null
  onSelectPool: (id: string) => void
}) {
  const p = usePalette()
  const kindWord = kind === 'caption' ? 'caption' : 'comment'
  const matchingPools = allPools.filter(
    (x) => x.kind === kind && (x.strategy ?? 'random') === targetStrategy,
  )
  const selectedPool = poolId
    ? (allPools.find((x) => x.id === poolId) ?? null)
    : null
  const strategyMismatch = Boolean(
    selectedPool && (selectedPool.strategy ?? 'random') !== targetStrategy,
  )
  const linkedPool =
    selectedPool?.linkedLinkPoolId != null
      ? (allPools.find((x) => x.id === selectedPool.linkedLinkPoolId) ?? null)
      : null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <span style={{ ...fieldLabelStyle(p), marginBottom: 0 }}>
        Kho {kindWord} ({POOL_STRATEGY_LABEL[targetStrategy].toLowerCase()})
      </span>
      <Select
        aria-label="Chọn kho"
        size="large"
        placeholder={
          matchingPools.length === 0
            ? `Chưa có kho ${POOL_STRATEGY_LABEL[targetStrategy].toLowerCase()}`
            : `Chọn kho ${kindWord}`
        }
        value={strategyMismatch ? undefined : (poolId ?? undefined)}
        onChange={onSelectPool}
        options={matchingPools.map((x) => ({
          value: x.id,
          label: `${x.name} · ${x.itemCount} mục`,
        }))}
        notFoundContent={`Chưa có kho ${POOL_STRATEGY_LABEL[targetStrategy].toLowerCase()}`}
      />
      {strategyMismatch && selectedPool && (
        <Alert
          type="warning"
          showIcon
          title={`Kho "${selectedPool.name}" đang ở chiến lược ${POOL_STRATEGY_LABEL[selectedPool.strategy ?? 'random']}, lệch với chế độ ${POOL_STRATEGY_LABEL[targetStrategy]}. Hãy chọn kho phù hợp.`}
        />
      )}
      {!strategyMismatch && selectedPool && selectedPool.itemCount === 0 && (
        <Alert
          type="warning"
          showIcon
          title={`Kho "${selectedPool.name}" đang trống (0 mục).`}
        />
      )}
      {!strategyMismatch && linkedPool && (
        <div style={{ fontSize: 13, color: p.muted }}>
          Link Pool đi kèm:{' '}
          <strong style={{ color: p.text }}>{linkedPool.name}</strong> (
          {linkedPool.itemCount} mục)
          {linkedPool.itemCount === 0 ? ' — kho link đang trống' : ''}
        </div>
      )}
    </div>
  )
}

function CommentConfigFields({
  ownerType,
  allPools,
  draft,
  onChange,
  radioName,
}: {
  ownerType: OwnerType
  allPools: PoolDto[]
  draft: AssignmentDraft
  onChange: (next: AssignmentDraft) => void
  radioName: string
}) {
  const p = usePalette()
  const textModeOptions: { value: CommentUiMode; label: string }[] = [
    {
      value: 'inherit',
      label:
        ownerType === 'page' ? 'Dùng chung với nhóm trang' : 'Không cấu hình',
    },
    { value: 'none', label: 'Không bình luận' },
    { value: 'filename', label: 'Từ tên tệp (bỏ #hashtag)' },
    { value: 'random', label: 'Kho Ngẫu nhiên' },
    { value: 'sequential', label: 'Kho Khớp STT' },
  ]

  const imageModeOptions: {
    value: CommentImageMode | null
    label: string
  }[] = [
    { value: null, label: 'Không kèm ảnh' },
    { value: 'stt', label: 'Khớp STT' },
    { value: 'folder_named', label: 'Comment = tên file ảnh' },
    { value: 'folder_silent', label: 'Chỉ comment ảnh' },
  ]

  const isFolderImageMode =
    draft.imageMode === 'folder_named' || draft.imageMode === 'folder_silent'
  const textLocked = draft.imageMode !== null
  const effectiveTextMode: CommentUiMode | null =
    draft.imageMode === 'stt'
      ? 'sequential'
      : isFolderImageMode
        ? null
        : draft.commentMode

  const commentStrategy =
    effectiveTextMode === 'random' || effectiveTextMode === 'sequential'
      ? effectiveTextMode
      : null

  const imagePools = allPools.filter((x) => x.kind === 'comment_image')
  const selectedImagePool = draft.imagePoolId
    ? (imagePools.find((x) => x.id === draft.imagePoolId) ?? null)
    : null
  const imageStrategyMismatch = Boolean(
    draft.imageMode === 'stt' &&
      selectedImagePool &&
      (selectedImagePool.strategy ?? 'random') !== 'sequential',
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={{ ...fieldLabelStyle(p), marginBottom: 0 }}>
          Chế độ bình luận chữ
        </span>
        <ChoiceGroup label="Chế độ bình luận chữ">
          {textModeOptions.map((opt) => (
            <RadioPill
              key={opt.value}
              name={`${radioName}-comment-text`}
              label={opt.label}
              checked={effectiveTextMode === opt.value}
              disabled={textLocked}
              onChange={() => {
                if (textLocked) return
                const keepPool =
                  opt.value === 'random' || opt.value === 'sequential'
                    ? draft.poolId
                    : null
                onChange({
                  ...draft,
                  commentMode: opt.value,
                  poolId: keepPool,
                  commentCount:
                    opt.value === 'random' ? (draft.commentCount ?? 1) : null,
                })
              }}
            />
          ))}
        </ChoiceGroup>
        {draft.imageMode === 'stt' && (
          <span style={{ fontSize: 12, color: p.sky }}>
            Chế độ ảnh Khớp STT tự động khóa phần chữ sang Kho Khớp STT.
          </span>
        )}
        {isFolderImageMode && (
          <span style={{ fontSize: 12, color: p.sky }}>
            Chế độ ảnh thư mục tự quản lý nội dung bình luận nên phần kho chữ
            được khóa.
          </span>
        )}
      </div>

      {commentStrategy && (
        <StrategyPoolPicker
          kind="comment"
          targetStrategy={commentStrategy}
          allPools={allPools}
          poolId={draft.poolId}
          onSelectPool={(v) => onChange({ ...draft, poolId: v })}
        />
      )}

      {effectiveTextMode === 'random' && draft.imageMode === null && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: p.text }}>
              Số comment mỗi bài
            </span>
            <InputNumber
              aria-label="Số comment mỗi bài"
              min={1}
              max={20}
              precision={0}
              disabled={draft.commentCount === null}
              value={draft.commentCount ?? 1}
              onChange={(val) =>
                onChange({
                  ...draft,
                  commentCount: clampCount(val, 1),
                })
              }
              style={{ width: 92 }}
            />
          </div>
          <Checkbox
            checked={draft.commentCount === null}
            onChange={(e) =>
              onChange({
                ...draft,
                commentCount: e.target.checked ? null : 1,
              })
            }
          >
            Rải hết toàn bộ kho
          </Checkbox>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          paddingTop: 12,
          borderTop: `1px solid ${p.rowLine}`,
        }}
      >
        <span style={{ ...fieldLabelStyle(p), marginBottom: 0 }}>
          Ảnh kèm comment
        </span>
        <ChoiceGroup label="Ảnh kèm comment">
          {imageModeOptions.map((opt) => (
            <RadioPill
              key={opt.value ?? 'none'}
              name={`${radioName}-comment-image`}
              label={opt.label}
              checked={draft.imageMode === opt.value}
              onChange={() => {
                if (opt.value === null) {
                  onChange({
                    ...draft,
                    imageMode: null,
                    imagePoolId: null,
                    imageCount: 1,
                    commentCount:
                      draft.commentMode === 'random'
                        ? (draft.commentCount ?? 1)
                        : null,
                  })
                  return
                }
                if (opt.value === 'stt') {
                  const curPool = draft.poolId
                    ? allPools.find((x) => x.id === draft.poolId)
                    : null
                  const keepSeqPool =
                    curPool?.kind === 'comment' &&
                    curPool.strategy === 'sequential'
                      ? curPool.id
                      : null
                  onChange({
                    ...draft,
                    imageMode: 'stt',
                    commentMode: 'sequential',
                    poolId: keepSeqPool,
                    commentCount: null,
                  })
                  return
                }
                onChange({
                  ...draft,
                  imageMode: opt.value,
                  poolId: null,
                  commentCount: null,
                  imageCount: clampCount(draft.imageCount, 1),
                })
              }}
            />
          ))}
        </ChoiceGroup>

        {draft.imageMode !== null && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ ...fieldLabelStyle(p), marginBottom: 0 }}>
              Kho ảnh comment
            </span>
            <Select
              aria-label="Chọn kho ảnh comment"
              size="large"
              placeholder={
                imagePools.length === 0
                  ? 'Chưa có kho ảnh comment'
                  : 'Chọn kho ảnh comment'
              }
              value={draft.imagePoolId ?? undefined}
              onChange={(v: string) => onChange({ ...draft, imagePoolId: v })}
              options={imagePools.map((x) => ({
                value: x.id,
                label: `${x.name} · ${POOL_STRATEGY_LABEL[x.strategy ?? 'random']} · ${x.itemCount} ảnh`,
              }))}
              notFoundContent="Chưa có kho ảnh comment"
            />
            {imageStrategyMismatch && selectedImagePool && (
              <Alert
                type="warning"
                showIcon
                title={`Kho ảnh "${selectedImagePool.name}" đang ở chiến lược ${POOL_STRATEGY_LABEL[selectedImagePool.strategy ?? 'random']}, không phải Khớp STT.`}
              />
            )}
            {selectedImagePool && selectedImagePool.itemCount === 0 && (
              <Alert
                type="warning"
                showIcon
                title={`Kho ảnh "${selectedImagePool.name}" đang trống (0 ảnh).`}
              />
            )}
            {isFolderImageMode && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: p.text }}>
                  Số ảnh mỗi bài
                </span>
                <InputNumber
                  aria-label="Số ảnh mỗi bài"
                  min={1}
                  max={20}
                  precision={0}
                  value={draft.imageCount}
                  onChange={(val) =>
                    onChange({
                      ...draft,
                      imageCount: clampCount(val, 1),
                    })
                  }
                  style={{ width: 92 }}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

/** Khối chọn chế độ lấy nội dung và kho tương ứng, dùng chung cho PoolAssign và BulkContentConfigModal. */
export function ContentConfigFields({
  kind,
  ownerType,
  allPools,
  draft,
  onChange,
  radioName = 'caption-mode',
}: {
  kind: PoolKind
  ownerType: OwnerType
  allPools: PoolDto[]
  draft: AssignmentDraft
  onChange: (next: AssignmentDraft) => void
  radioName?: string
}) {
  const p = usePalette()
  const kindLabel = POOL_KIND_LABEL[kind]

  if (kind === 'comment') {
    return (
      <CommentConfigFields
        ownerType={ownerType}
        allPools={allPools}
        draft={draft}
        onChange={onChange}
        radioName={radioName}
      />
    )
  }

  if (kind !== 'caption') {
    const pools = allPools.filter((x) => x.kind === kind)
    const selectedPool = draft.poolId
      ? (pools.find((x) => x.id === draft.poolId) ?? null)
      : null
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <span style={fieldLabelStyle(p)}>Kho {kindLabel.toLowerCase()}</span>
          <Select
            aria-label="Chọn kho"
            size="large"
            value={draft.poolId ?? NONE}
            onChange={(v: string) =>
              onChange({
                ...draft,
                poolId: v === NONE ? null : v,
              })
            }
            options={[
              ...pools.map((x) => ({
                value: x.id,
                label: `${x.name} · ${x.itemCount} mục`,
              })),
              {
                value: NONE,
                label:
                  ownerType === 'page'
                    ? 'Không gán riêng (dùng kho của nhóm)'
                    : 'Không gán kho',
              },
            ]}
          />
        </div>
        {selectedPool && selectedPool.itemCount === 0 && (
          <Alert
            type="warning"
            showIcon
            title={`Kho "${selectedPool.name}" đang trống (0 mục).`}
          />
        )}
      </div>
    )
  }

  const modeOptions: { value: CaptionUiMode; label: string }[] = [
    {
      value: 'inherit',
      label:
        ownerType === 'page' ? 'Dùng chung với nhóm trang' : 'Không cấu hình',
    },
    { value: 'filename', label: 'Tên tệp' },
    { value: 'random', label: 'Kho Ngẫu nhiên' },
    { value: 'sequential', label: 'Kho Khớp STT' },
    { value: 'filename_link', label: 'Tên tệp + Link' },
  ]

  const targetStrategy =
    draft.captionMode === 'random' || draft.captionMode === 'sequential'
      ? draft.captionMode
      : null

  const linkPools = allPools.filter((x) => x.kind === 'link')
  const selectedLinkPool =
    draft.captionMode === 'filename_link' && draft.linkPoolId
      ? (linkPools.find((x) => x.id === draft.linkPoolId) ?? null)
      : null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <span style={fieldLabelStyle(p)}>Chế độ lấy caption</span>
        <ChoiceGroup label="Chế độ lấy caption">
          {modeOptions.map((opt) => {
            const on = draft.captionMode === opt.value
            return (
              <Choice
                key={opt.value}
                type="radio"
                name={radioName}
                checked={on}
                onChange={() => {
                  const nextPoolId =
                    opt.value === 'random' || opt.value === 'sequential'
                      ? draft.poolId
                      : null
                  const nextLinkPoolId =
                    opt.value === 'filename_link' ? draft.linkPoolId : null
                  onChange({
                    ...draft,
                    captionMode: opt.value,
                    poolId: nextPoolId,
                    linkPoolId: nextLinkPoolId,
                    inlineLink:
                      opt.value === 'filename_link' ? draft.inlineLink : false,
                  })
                }}
                style={{
                  minHeight: 38,
                  padding: '0 14px',
                  borderRadius: 999,
                  fontSize: 13,
                  fontWeight: 600,
                  border: `1px solid ${on ? p.accent : p.lineStrong}`,
                  background: on ? p.accent : 'transparent',
                  color: on ? p.onAccent : p.text,
                }}
              >
                {opt.label}
              </Choice>
            )
          })}
        </ChoiceGroup>
      </div>

      {targetStrategy && (
        <StrategyPoolPicker
          kind="caption"
          targetStrategy={targetStrategy}
          allPools={allPools}
          poolId={draft.poolId}
          onSelectPool={(v) => onChange({ ...draft, poolId: v })}
        />
      )}

      {draft.captionMode === 'filename_link' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={fieldLabelStyle(p)}>Kho link đính kèm</span>
            <Select
              aria-label="Chọn kho link"
              size="large"
              placeholder={
                linkPools.length === 0 ? 'Chưa có kho link' : 'Chọn kho link'
              }
              value={draft.linkPoolId ?? undefined}
              onChange={(v: string) => onChange({ ...draft, linkPoolId: v })}
              options={linkPools.map((x) => ({
                value: x.id,
                label: `${x.name} · ${x.itemCount} mục`,
              }))}
              notFoundContent="Chưa có kho link"
            />
          </div>
          <Checkbox
            checked={draft.inlineLink}
            onChange={(e) =>
              onChange({ ...draft, inlineLink: e.target.checked })
            }
          >
            Link chung 1 dòng
          </Checkbox>
          <span style={{ fontSize: 12, color: p.muted }}>
            Mặc định chèn link xuống dòng riêng trước #hashtag; tích chọn để
            ghép cùng dòng với tên tệp.
          </span>
          {selectedLinkPool && selectedLinkPool.itemCount === 0 && (
            <Alert
              type="warning"
              showIcon
              title={`Kho link "${selectedLinkPool.name}" đang trống (0 mục).`}
            />
          )}
        </div>
      )}
    </div>
  )
}

/** Gán kho (một loại) cho trang hoặc nhóm. Trang có kho riêng thì bỏ qua kho của nhóm. */
export function PoolAssign({
  kind,
  allPools,
  assignments,
  assignmentsError,
  pages,
  groups,
  saving,
  onAssign,
}: {
  kind: PoolKind
  /** Mọi kho (mọi loại), để hiện tên kho đang gán cho từng loại. */
  allPools: PoolDto[]
  /** null = đang tải. */
  assignments: PoolAssignmentDto[] | null
  assignmentsError?: string | null
  pages: PageDto[]
  groups: GroupDto[]
  saving: boolean
  onAssign: (input: PoolAssignment) => Promise<unknown>
}) {
  const p = usePalette()
  const kindLabel = POOL_KIND_LABEL[kind]
  const [ownerType, setOwnerType] = useState<OwnerType>('page')
  const [ownerId, setOwnerId] = useState<string | null>(null)
  const [draftOverride, setDraftOverride] = useState<AssignmentDraft | null>(
    null,
  )
  const [done, setDone] = useState<string | null>(null)

  const owners = ownerType === 'page' ? pages : groups
  const owner = owners.find((o) => o.id === ownerId) ?? null
  const poolName = (id: string | null | undefined) =>
    id ? (allPools.find((x) => x.id === id)?.name ?? '?') : null
  const groupOf = (pageId: string) => {
    const gid = pages.find((x) => x.id === pageId)?.groupId
    return gid ? (groups.find((g) => g.id === gid) ?? null) : null
  }

  const currentAssignment =
    owner && assignments
      ? findAssignment(assignments, ownerType, owner.id, kind)
      : undefined
  const draft =
    draftOverride ?? draftFromAssignment(currentAssignment, allPools, kind)
  const payload = toAssignmentPayload(kind, draft, allPools)

  /** Dòng mô tả kho đang dùng cho một loại của chủ sở hữu đang chọn. */
  const describe = (k: PoolKind): string => {
    if (!owner || !assignments) return ''
    const ownRow = findAssignment(assignments, ownerType, owner.id, k)
    const fmt = (row: PoolAssignmentDto | undefined) => {
      if (!row) return null
      if (k === 'caption') return formatCaptionAssignment(row, poolName)
      if (k === 'comment') return formatCommentAssignment(row, poolName)
      return poolName(row.poolId)
    }
    const own = fmt(ownRow)
    if (ownerType === 'group') {
      return own ? `Đang gán: ${own}` : 'Chưa gán kho'
    }
    const g = groupOf(owner.id)
    const groupRow = g
      ? findAssignment(assignments, 'group', g.id, k)
      : undefined
    const fromGroup = fmt(groupRow)
    if (own) {
      return fromGroup && g
        ? `Đang gán riêng: ${own} (thay nhóm ${g.name}: ${fromGroup})`
        : `Đang gán riêng: ${own}`
    }
    if (fromGroup && g) return `Theo nhóm ${g.name}: ${fromGroup}`
    return k === 'caption' || k === 'comment' ? 'Chưa cấu hình' : 'Chưa có kho'
  }

  const submit = async () => {
    if (!owner || !payload) return
    setDone(null)
    try {
      await onAssign({
        ownerType,
        ownerId: owner.id,
        kind,
        ...payload,
      })
      setDraftOverride(null)
      if (kind === 'caption') {
        if (payload.mode === null) {
          setDone(
            ownerType === 'page'
              ? `Đã chuyển ${owner.name} sang dùng chung cấu hình với nhóm`
              : `Đã xoá cấu hình caption của nhóm ${owner.name}`,
          )
        } else if (payload.mode === 'filename') {
          setDone(`Đã đặt chế độ Tên tệp cho ${owner.name}`)
        } else if (
          payload.mode === 'filename_link' ||
          payload.mode === 'filename_link_inline'
        ) {
          const ln = poolName(payload.linkPoolId)
          setDone(
            `Đã đặt chế độ Tên tệp + Link (${ln ?? '?'}) cho ${owner.name}`,
          )
        } else {
          const pn = poolName(payload.poolId)
          setDone(`Đã gán kho "${pn ?? '?'}" cho ${owner.name}`)
        }
      } else if (kind === 'comment') {
        if (
          payload.imageMode === 'folder_named' ||
          payload.imageMode === 'folder_silent'
        ) {
          const imgName = poolName(payload.imagePoolId)
          setDone(
            `Đã đặt chế độ ảnh comment "${imgName ?? '?'}" cho ${owner.name}`,
          )
        } else if (payload.imageMode === 'stt') {
          setDone(`Đã đặt chế độ comment + ảnh Khớp STT cho ${owner.name}`)
        } else if (payload.mode === null) {
          setDone(
            ownerType === 'page'
              ? `Đã chuyển ${owner.name} sang dùng chung cấu hình comment với nhóm`
              : `Đã xoá cấu hình comment của nhóm ${owner.name}`,
          )
        } else if (payload.mode === 'none') {
          setDone(`Đã tắt tự động bình luận cho ${owner.name}`)
        } else if (payload.mode === 'filename') {
          setDone(`Đã đặt chế độ bình luận Từ tên tệp cho ${owner.name}`)
        } else {
          const pn = poolName(payload.poolId)
          setDone(`Đã gán kho comment "${pn ?? '?'}" cho ${owner.name}`)
        }
      } else {
        const name = poolName(payload.poolId)
        setDone(
          name
            ? `Đã gán kho "${name}" cho ${owner.name}`
            : `Đã bỏ kho ${kindLabel.toLowerCase()} riêng của ${owner.name}`,
        )
      }
    } catch {
      // Lỗi do nơi gọi hiển thị.
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <Segmented
        label="Gán cho"
        value={ownerType}
        onChange={(v) => {
          setOwnerType(v)
          setOwnerId(null)
          setDraftOverride(null)
          setDone(null)
        }}
        options={[
          { value: 'page', label: 'Trang' },
          { value: 'group', label: 'Nhóm' },
        ]}
      />
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <span style={fieldLabelStyle(p)}>
          {ownerType === 'page' ? 'Trang' : 'Nhóm'}
        </span>
        <Select
          aria-label={ownerType === 'page' ? 'Chọn trang' : 'Chọn nhóm'}
          size="large"
          showSearch={{ optionFilterProp: 'label' }}
          placeholder={ownerType === 'page' ? 'Chọn trang' : 'Chọn nhóm'}
          value={ownerId ?? undefined}
          onChange={(v: string) => {
            setOwnerId(v)
            setDraftOverride(null)
            setDone(null)
          }}
          options={owners.map((o) => ({ value: o.id, label: o.name }))}
          notFoundContent={
            ownerType === 'page' ? 'Chưa có trang' : 'Chưa có nhóm'
          }
        />
        {owner && (
          <ul
            aria-label="Kho đang gán"
            style={{
              listStyle: 'none',
              margin: '10px 0 0',
              padding: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              fontSize: 13,
              lineHeight: 1.5,
            }}
          >
            {assignmentsError ? (
              <li style={{ color: p.rose }}>{assignmentsError}</li>
            ) : !assignments ? (
              <li style={{ color: p.muted }}>Đang tải...</li>
            ) : (
              ASSIGNABLE_POOL_KINDS.map((k) => (
                <li
                  key={k}
                  style={{
                    color: k === kind ? p.text : p.muted,
                    fontWeight: k === kind ? 600 : 400,
                  }}
                >
                  {POOL_KIND_LABEL[k]} · {describe(k)}
                </li>
              ))
            )}
          </ul>
        )}
      </div>

      <ContentConfigFields
        kind={kind}
        ownerType={ownerType}
        allPools={allPools}
        draft={draft}
        radioName="pool-assign-mode"
        onChange={(next) => {
          setDraftOverride(next)
          setDone(null)
        }}
      />

      <button
        type="button"
        disabled={!owner || !payload || saving}
        onClick={submit}
        style={{
          ...pillStyle(p, 'primary'),
          fontFamily: 'inherit',
          opacity: !owner || !payload || saving ? 0.5 : 1,
          cursor: !owner || !payload || saving ? 'not-allowed' : 'pointer',
        }}
      >
        {saving ? 'Đang lưu...' : 'Lưu gán kho'}
      </button>
      {done && <Alert type="success" showIcon title={done} />}
    </div>
  )
}
