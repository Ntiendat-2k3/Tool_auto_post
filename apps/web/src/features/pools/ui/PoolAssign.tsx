import type { GroupDto, PageDto, PoolDto, PoolKind } from '@tap/shared'
import { Alert, Select } from 'antd'
import { useState } from 'react'
import {
  fieldLabelStyle,
  pillStyle,
  Segmented,
  usePalette,
} from '../../../shared/ui/atoms/design'
import { type PoolAssignment, usePoolSummary } from '../pools.api'

type OwnerType = 'page' | 'group'

const NONE = '__none__'

/** Gán kho (một loại) cho trang hoặc nhóm. Trang có kho riêng thì bỏ qua kho của nhóm. */
export function PoolAssign({
  kind,
  kindLabel,
  pools,
  pages,
  groups,
  defaultPoolId,
  saving,
  onAssign,
}: {
  kind: PoolKind
  kindLabel: string
  pools: PoolDto[]
  pages: PageDto[]
  groups: GroupDto[]
  defaultPoolId: string | null
  saving: boolean
  onAssign: (input: PoolAssignment) => Promise<unknown>
}) {
  const p = usePalette()
  const [ownerType, setOwnerType] = useState<OwnerType>('page')
  const [ownerId, setOwnerId] = useState<string | null>(null)
  const [poolId, setPoolId] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const owners = ownerType === 'page' ? pages : groups
  const owner = owners.find((o) => o.id === ownerId) ?? null
  // Chưa chọn kho thì lấy kho đang mở bên trái.
  const chosenPool = poolId ?? defaultPoolId ?? NONE
  const summary = usePoolSummary(ownerType === 'page' ? ownerId : null)
  const current = summary.data?.[kind]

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
      const poolName = pools.find((x) => x.id === chosenPool)?.name
      setDone(
        poolName
          ? `Đã gán kho "${poolName}" cho ${owner.name}`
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
            setDone(null)
          }}
          options={owners.map((o) => ({ value: o.id, label: o.name }))}
          notFoundContent={
            ownerType === 'page' ? 'Chưa có trang' : 'Chưa có nhóm'
          }
        />
        {ownerType === 'page' && ownerId && (
          <div style={{ marginTop: 8, fontSize: 13, color: p.muted }}>
            {summary.isError
              ? 'Không tải được kho đang dùng'
              : !summary.data
                ? 'Đang tải...'
                : current
                  ? `Đang bốc từ kho "${current.poolName}" (${current.itemCount} mục, có thể từ nhóm)`
                  : `Chưa có kho ${kindLabel.toLowerCase()} nào áp cho trang này`}
          </div>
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
