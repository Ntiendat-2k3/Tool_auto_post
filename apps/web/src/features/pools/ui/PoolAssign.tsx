import {
  ASSIGNABLE_POOL_KINDS,
  type ContentMode,
  type GroupDto,
  type PageDto,
  type PoolAssignmentDto,
  type PoolDto,
  type PoolKind,
} from '@tap/shared'
import { Alert, Checkbox, Select } from 'antd'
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

export type AssignmentDraft = {
  captionMode: CaptionUiMode
  poolId: string | null
  linkPoolId: string | null
  inlineLink: boolean
}

const NONE = '__none__'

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
  if (kind !== 'caption') {
    return {
      captionMode: 'inherit',
      poolId: assignment?.poolId ?? null,
      linkPoolId: null,
      inlineLink: false,
    }
  }
  if (!assignment) {
    return {
      captionMode: 'inherit',
      poolId: null,
      linkPoolId: null,
      inlineLink: false,
    }
  }
  const mode = assignment.mode ?? null
  if (mode === 'filename') {
    return {
      captionMode: 'filename',
      poolId: null,
      linkPoolId: null,
      inlineLink: false,
    }
  }
  if (mode === 'filename_link' || mode === 'filename_link_inline') {
    return {
      captionMode: 'filename_link',
      poolId: null,
      linkPoolId: assignment.linkPoolId ?? null,
      inlineLink: mode === 'filename_link_inline',
    }
  }
  if (mode === 'sequential' || mode === 'random') {
    return {
      captionMode: mode,
      poolId: assignment.poolId,
      linkPoolId: null,
      inlineLink: false,
    }
  }
  // Dòng v1 cũ (chỉ có poolId, chưa có mode): suy ra theo chiến lược kho.
  const pool = assignment.poolId
    ? allPools.find((x) => x.id === assignment.poolId)
    : undefined
  const inferred: CaptionUiMode =
    pool?.strategy === 'sequential' ? 'sequential' : 'random'
  return {
    captionMode: inferred,
    poolId: assignment.poolId,
    linkPoolId: null,
    inlineLink: false,
  }
}

export function toAssignmentPayload(
  kind: PoolKind,
  draft: AssignmentDraft,
  allPools: PoolDto[],
): {
  poolId: string | null
  mode?: ContentMode | null
  linkPoolId?: string | null
} | null {
  if (kind !== 'caption') {
    return { poolId: draft.poolId }
  }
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
  const matchingPools = targetStrategy
    ? allPools.filter(
        (x) =>
          x.kind === 'caption' && (x.strategy ?? 'random') === targetStrategy,
      )
    : []
  const selectedCaptionPool =
    targetStrategy && draft.poolId
      ? (allPools.find((x) => x.id === draft.poolId) ?? null)
      : null
  const strategyMismatch = Boolean(
    targetStrategy &&
      selectedCaptionPool &&
      (selectedCaptionPool.strategy ?? 'random') !== targetStrategy,
  )
  const linkedPool =
    selectedCaptionPool?.linkedLinkPoolId != null
      ? (allPools.find((x) => x.id === selectedCaptionPool.linkedLinkPoolId) ??
        null)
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
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ ...fieldLabelStyle(p), marginBottom: 0 }}>
            Kho caption ({POOL_STRATEGY_LABEL[targetStrategy].toLowerCase()})
          </span>
          <Select
            aria-label="Chọn kho"
            size="large"
            placeholder={
              matchingPools.length === 0
                ? `Chưa có kho ${POOL_STRATEGY_LABEL[targetStrategy].toLowerCase()}`
                : 'Chọn kho caption'
            }
            value={strategyMismatch ? undefined : (draft.poolId ?? undefined)}
            onChange={(v: string) => onChange({ ...draft, poolId: v })}
            options={matchingPools.map((x) => ({
              value: x.id,
              label: `${x.name} · ${x.itemCount} mục`,
            }))}
            notFoundContent={`Chưa có kho ${POOL_STRATEGY_LABEL[targetStrategy].toLowerCase()}`}
          />
          {strategyMismatch && selectedCaptionPool && (
            <Alert
              type="warning"
              showIcon
              title={`Kho "${selectedCaptionPool.name}" đang ở chiến lược ${POOL_STRATEGY_LABEL[selectedCaptionPool.strategy ?? 'random']}, lệch với chế độ ${POOL_STRATEGY_LABEL[targetStrategy]}. Hãy chọn kho phù hợp.`}
            />
          )}
          {!strategyMismatch &&
            selectedCaptionPool &&
            selectedCaptionPool.itemCount === 0 && (
              <Alert
                type="warning"
                showIcon
                title={`Kho "${selectedCaptionPool.name}" đang trống (0 mục).`}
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
    return k === 'caption' ? 'Chưa cấu hình' : 'Chưa có kho'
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
