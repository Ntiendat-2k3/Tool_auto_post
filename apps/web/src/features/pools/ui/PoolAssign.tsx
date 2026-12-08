import {
  type GroupDto,
  type PageDto,
  POOL_KINDS,
  type PoolAssignmentDto,
  type PoolDto,
  type PoolKind,
} from '@tap/shared'
import { Alert, Select } from 'antd'
import { useState } from 'react'
import {
  fieldLabelStyle,
  pillStyle,
  Segmented,
  usePalette,
} from '../../../shared/ui/atoms/design'
import { POOL_KIND_LABEL, type PoolAssignment } from '../pools.api'

type OwnerType = 'page' | 'group'

const NONE = '__none__'

/** Kho đang gán cho một chủ sở hữu theo loại; null nếu chưa gán. */
function assignedPool(
  assignments: PoolAssignmentDto[],
  ownerType: OwnerType,
  ownerId: string,
  kind: PoolKind,
): string | null {
  return (
    assignments.find(
      (a) =>
        a.ownerType === ownerType && a.ownerId === ownerId && a.kind === kind,
    )?.poolId ?? null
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
  const [poolId, setPoolId] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const owners = ownerType === 'page' ? pages : groups
  const owner = owners.find((o) => o.id === ownerId) ?? null
  const pools = allPools.filter((x) => x.kind === kind)
  const poolName = (id: string | null) =>
    id ? (allPools.find((x) => x.id === id)?.name ?? '?') : null
  const groupOf = (pageId: string) => {
    const gid = pages.find((x) => x.id === pageId)?.groupId
    return gid ? (groups.find((g) => g.id === gid) ?? null) : null
  }

  // Mặc định ô chọn kho là kho đang gán riêng cho chủ sở hữu này.
  const current =
    owner && assignments
      ? assignedPool(assignments, ownerType, owner.id, kind)
      : null
  const chosenPool = poolId ?? current ?? NONE

  /** Dòng mô tả kho đang dùng cho một loại của chủ sở hữu đang chọn. */
  const describe = (k: PoolKind): string => {
    if (!owner || !assignments) return ''
    const own = poolName(assignedPool(assignments, ownerType, owner.id, k))
    if (ownerType === 'group') return own ? `Đang gán: ${own}` : 'Chưa gán kho'
    const g = groupOf(owner.id)
    const fromGroup = g
      ? poolName(assignedPool(assignments, 'group', g.id, k))
      : null
    if (own)
      return fromGroup && g
        ? `Đang gán riêng: ${own} (thay kho nhóm ${g.name}: ${fromGroup})`
        : `Đang gán riêng: ${own}`
    if (fromGroup && g) return `Theo nhóm ${g.name}: ${fromGroup}`
    return 'Chưa có kho'
  }

  const submit = async () => {
    if (!owner) return
    setDone(null)
    try {
      await onAssign({
        ownerType,
        ownerId: owner.id,
        kind,
        poolId: chosenPool === NONE ? null : chosenPool,
      })
      const name = poolName(chosenPool === NONE ? null : chosenPool)
      setPoolId(null)
      setDone(
        name
          ? `Đã gán kho "${name}" cho ${owner.name}`
          : `Đã bỏ kho ${kindLabel.toLowerCase()} riêng của ${owner.name}`,
      )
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
          setPoolId(null)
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
            setPoolId(null)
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
              POOL_KINDS.map((k) => (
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
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <span style={fieldLabelStyle(p)}>Kho {kindLabel.toLowerCase()}</span>
        <Select
          aria-label="Chọn kho"
          size="large"
          value={chosenPool}
          onChange={(v: string) => {
            setPoolId(v)
            setDone(null)
          }}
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
      <button
        type="button"
        disabled={!owner || saving}
        onClick={submit}
        style={{
          ...pillStyle(p, 'primary'),
          fontFamily: 'inherit',
          opacity: !owner || saving ? 0.5 : 1,
          cursor: !owner || saving ? 'not-allowed' : 'pointer',
        }}
      >
        {saving ? 'Đang lưu...' : 'Lưu gán kho'}
      </button>
      {done && <Alert type="success" showIcon message={done} />}
    </div>
  )
}
