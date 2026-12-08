import { createFileRoute } from '@tanstack/react-router'
import { POOL_KINDS, type PoolKind } from '@tap/shared'
import { Alert, Button } from 'antd'
import { useState } from 'react'
import { useGroups } from '../features/pages/groups.api'
import { usePages } from '../features/pages/use-pages'
import {
  POOL_KIND_LABEL,
  usePoolAssignments,
  usePoolItems,
  usePoolMutations,
  usePools,
} from '../features/pools/pools.api'
import { PoolAssign } from '../features/pools/ui/PoolAssign'
import { PoolItemsEditor } from '../features/pools/ui/PoolItemsEditor'
import { PoolList } from '../features/pools/ui/PoolList'
import {
  Accent,
  PageHeader,
  panelStyle,
  SectionTitle,
  Segmented,
  usePalette,
} from '../shared/ui/atoms/design'

export const Route = createFileRoute('/kho-noi-dung')({
  component: PoolsPage,
})

const KIND_HINT: Record<PoolKind, string> = {
  caption:
    'Bài để trống nội dung sẽ bốc caption từ kho, xoay vòng không lặp đến khi hết lượt.',
  comment: 'Bài để trống comment đầu bài sẽ bốc từ kho này.',
  link: 'Bài link để trống đường dẫn sẽ bốc link từ kho này.',
}

function PoolsPage() {
  const p = usePalette()
  const pools = usePools()
  const pages = usePages()
  const groups = useGroups()
  const m = usePoolMutations()
  const assignments = usePoolAssignments()
  const [kind, setKind] = useState<PoolKind>('caption')
  const [picked, setPicked] = useState<Partial<Record<PoolKind, string>>>({})

  const all = pools.data ?? []
  const ofKind = all.filter((x) => x.kind === kind)
  const selected = ofKind.find((x) => x.id === picked[kind]) ?? ofKind[0]
  const items = usePoolItems(selected?.id ?? null)
  const select = (id: string) => setPicked((cur) => ({ ...cur, [kind]: id }))

  // Chỉ báo lỗi của thao tác gần nhất: bắt đầu thao tác mới thì xoá trạng thái
  // của các thao tác khác đã xong (không đụng thao tác đang chạy).
  const mutations = [
    m.create,
    m.rename,
    m.remove,
    m.addItems,
    m.removeItem,
    m.assign,
  ]
  const fresh = () => {
    for (const x of mutations) if (!x.isPending) x.reset()
  }
  const actionError = mutations.find((x) => x.error)?.error ?? null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <PageHeader
        eyebrow={pools.data ? `05 · ${all.length} kho` : '05'}
        title={
          <>
            Kho nội dung<Accent>.</Accent>
          </>
        }
      />
      <Segmented
        label="Loại kho"
        value={kind}
        onChange={setKind}
        options={POOL_KINDS.map((k) => ({
          value: k,
          label: `${POOL_KIND_LABEL[k]} · ${all.filter((x) => x.kind === k).length}`,
        }))}
      />
      <p style={{ margin: '-12px 0 0', fontSize: 14, color: p.muted }}>
        {KIND_HINT[kind]} Trang có kho riêng thì dùng kho của trang, không thì
        dùng kho của nhóm.
      </p>
      {actionError && (
        <Alert type="error" showIcon message={actionError.message} />
      )}
      {pools.isError && (
        <Alert
          type="error"
          showIcon
          message={`Không tải được danh sách kho: ${pools.error.message}`}
          action={
            <Button
              size="small"
              shape="round"
              onClick={() => void pools.refetch()}
            >
              Thử lại
            </Button>
          }
        />
      )}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 20,
          alignItems: 'flex-start',
        }}
      >
        <section
          aria-label="Danh sách kho"
          style={{ ...panelStyle(p, 24), flex: '1 1 280px', minWidth: 0 }}
        >
          <SectionTitle>Kho {POOL_KIND_LABEL[kind].toLowerCase()}</SectionTitle>
          <PoolList
            pools={ofKind}
            kindLabel={POOL_KIND_LABEL[kind]}
            selectedId={selected?.id ?? null}
            onSelect={select}
            busy={m.create.isPending || m.rename.isPending}
            deletingId={m.remove.isPending ? m.remove.variables : null}
            onCreate={async (name) => {
              fresh()
              const pool = await m.create.mutateAsync({ kind, name })
              select(pool.id)
            }}
            onRename={(id, name) => {
              fresh()
              return m.rename.mutateAsync({ id, name })
            }}
            onDelete={(id) => {
              fresh()
              m.remove.mutate(id)
            }}
          />
        </section>

        <section
          aria-label="Các mục trong kho"
          style={{ ...panelStyle(p), flex: '3 1 460px', minWidth: 0 }}
        >
          {selected ? (
            <>
              <SectionTitle>{selected.name}</SectionTitle>
              {items.isError ? (
                <Alert
                  type="error"
                  showIcon
                  message={`Không tải được các mục: ${items.error.message}`}
                />
              ) : items.data ? (
                <PoolItemsEditor
                  key={selected.id}
                  items={items.data}
                  adding={m.addItems.isPending}
                  removingId={
                    m.removeItem.isPending
                      ? m.removeItem.variables.itemId
                      : null
                  }
                  onAdd={(texts) => {
                    fresh()
                    return m.addItems.mutateAsync({ id: selected.id, texts })
                  }}
                  onRemove={(itemId) => {
                    fresh()
                    m.removeItem.mutate({ id: selected.id, itemId })
                  }}
                />
              ) : (
                <div style={{ color: p.muted }}>Đang tải...</div>
              )}
            </>
          ) : (
            <div style={{ color: p.muted }}>
              {pools.data
                ? 'Tạo một kho ở cột bên trái để bắt đầu thêm mục.'
                : 'Đang tải...'}
            </div>
          )}
        </section>

        <aside
          aria-label="Gán kho"
          style={{ ...panelStyle(p, 24), flex: '1 1 300px', minWidth: 0 }}
        >
          <SectionTitle>Gán kho</SectionTitle>
          {(pages.isError || groups.isError) && (
            <Alert
              style={{ marginBottom: 12 }}
              type="error"
              showIcon
              message="Không tải được danh sách trang hoặc nhóm"
            />
          )}
          <PoolAssign
            key={kind}
            kind={kind}
            allPools={all}
            assignments={assignments.data ?? null}
            assignmentsError={
              assignments.isError
                ? `Không tải được kho đang gán: ${assignments.error.message}`
                : null
            }
            pages={pages.data ?? []}
            groups={groups.data ?? []}
            saving={m.assign.isPending}
            onAssign={(input) => {
              fresh()
              return m.assign.mutateAsync(input)
            }}
          />
        </aside>
      </div>
    </div>
  )
}
