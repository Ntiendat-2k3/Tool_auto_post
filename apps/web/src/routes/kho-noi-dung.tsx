import { createFileRoute } from '@tanstack/react-router'
import { POOL_KINDS, type PoolKind } from '@tap/shared'
import { Alert, Button } from 'antd'
import { useState } from 'react'
import { useGroups } from '../features/pages/groups.api'
import { usePages } from '../features/pages/use-pages'
import {
  POOL_KIND_LABEL,
  useLinkFormat,
  usePoolAssignments,
  usePoolItems,
  usePoolMutations,
  usePools,
} from '../features/pools/pools.api'
import { BulkContentConfigModal } from '../features/pools/ui/BulkContentConfigModal'
import { LinkFormatPanel } from '../features/pools/ui/LinkFormatPanel'
import { PoolAssign } from '../features/pools/ui/PoolAssign'
import { PoolItemsEditor } from '../features/pools/ui/PoolItemsEditor'
import { PoolList } from '../features/pools/ui/PoolList'
import { SpintaxReference } from '../features/pools/ui/SpintaxReference'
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

type PoolsTab = 'pools' | 'link-format' | 'spintax'

const KIND_HINT: Record<PoolKind, string> = {
  caption:
    'Bài để trống nội dung sẽ bốc caption từ kho, xoay vòng không lặp đến khi hết lượt (hoặc khớp theo STT file).',
  comment: 'Bài để trống comment đầu bài sẽ bốc từ kho này.',
  link: 'Kho link dùng cho bài link, gắn kèm kho caption/comment hoặc chế độ Tên tệp + Link.',
  bio: 'Quản lý tiểu sử cho Fanpage.',
  comment_image:
    'Kho ảnh dùng đính kèm cho bình luận (khớp STT, lấy tên tệp ảnh làm chữ, hoặc chỉ gửi ảnh).',
}

function PoolsPage() {
  const p = usePalette()
  const pools = usePools()
  const pages = usePages()
  const groups = useGroups()
  const linkFormat = useLinkFormat()
  const m = usePoolMutations()
  const assignments = usePoolAssignments()
  const [tab, setTab] = useState<PoolsTab>('pools')
  const [kind, setKind] = useState<PoolKind>('caption')
  const [picked, setPicked] = useState<Partial<Record<PoolKind, string>>>({})
  const [bulkOpen, setBulkOpen] = useState(false)

  const all = pools.data ?? []
  const ofKind = all.filter((x) => x.kind === kind)
  const linkPools = all.filter((x) => x.kind === 'link')
  const linkablePools = all.filter(
    (x) => x.kind === 'caption' || x.kind === 'comment',
  )
  const selected = ofKind.find((x) => x.id === picked[kind]) ?? ofKind[0]
  const items = usePoolItems(selected?.id ?? null)
  const select = (id: string) => setPicked((cur) => ({ ...cur, [kind]: id }))

  // Chỉ báo lỗi của thao tác gần nhất: bắt đầu thao tác mới thì xoá trạng thái
  // của các thao tác khác đã xong (không đụng thao tác đang chạy).
  const mutations = [
    m.create,
    m.rename,
    m.update,
    m.remove,
    m.addItems,
    m.addImageItems,
    m.replaceItems,
    m.importItems,
    m.clearItems,
    m.removeItem,
    m.assign,
    m.assignBulk,
    m.saveLinkFormat,
    m.testLinkFormat,
    m.previewSpintax,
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

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <Segmented
          label="Mục quản lý"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'pools', label: 'Quản lý kho' },
            { value: 'link-format', label: 'Định dạng link' },
            { value: 'spintax', label: 'Spintax & Token' },
          ]}
        />
        {tab === 'pools' && (
          <Segmented
            label="Loại kho"
            value={kind}
            onChange={setKind}
            options={POOL_KINDS.map((k) => ({
              value: k,
              label: `${POOL_KIND_LABEL[k]} · ${all.filter((x) => x.kind === k).length}`,
            }))}
          />
        )}
      </div>

      {actionError && (
        <Alert type="error" showIcon title={actionError.message} />
      )}

      {tab === 'link-format' && (
        <LinkFormatPanel
          rules={linkFormat.data ?? []}
          loading={linkFormat.isLoading}
          saving={m.saveLinkFormat.isPending}
          testing={m.testLinkFormat.isPending}
          onSave={(rules) => {
            fresh()
            return m.saveLinkFormat.mutateAsync(rules)
          }}
          onTest={(text, rules) => {
            fresh()
            return m.testLinkFormat.mutateAsync({ text, rules })
          }}
        />
      )}

      {tab === 'spintax' && (
        <SpintaxReference
          previewing={m.previewSpintax.isPending}
          onPreview={(input) => {
            fresh()
            return m.previewSpintax.mutateAsync(input)
          }}
        />
      )}

      {tab === 'pools' && (
        <>
          <p style={{ margin: '-12px 0 0', fontSize: 14, color: p.muted }}>
            {KIND_HINT[kind]}
            {kind !== 'bio' &&
              ' Trang có kho riêng thì dùng kho của trang, không thì dùng kho của nhóm.'}
          </p>
          {pools.isError && (
            <Alert
              type="error"
              showIcon
              title={`Không tải được danh sách kho: ${pools.error.message}`}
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
              style={{ ...panelStyle(p, 24), flex: '1 1 300px', minWidth: 0 }}
            >
              <SectionTitle>
                Kho {POOL_KIND_LABEL[kind].toLowerCase()}
              </SectionTitle>
              <PoolList
                key={kind}
                pools={ofKind}
                allPools={all}
                kind={kind}
                kindLabel={POOL_KIND_LABEL[kind]}
                selectedId={selected?.id ?? null}
                onSelect={select}
                busy={
                  m.create.isPending || m.rename.isPending || m.update.isPending
                }
                deletingId={m.remove.isPending ? m.remove.variables : null}
                onCreate={async (name, strategy) => {
                  fresh()
                  const pool = await m.create.mutateAsync({
                    kind,
                    name,
                    strategy,
                  })
                  select(pool.id)
                }}
                onRename={(id, name) => {
                  fresh()
                  return m.rename.mutateAsync({ id, name })
                }}
                onChangeStrategy={(id, strategy) => {
                  fresh()
                  return m.update.mutateAsync({ id, patch: { strategy } })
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
                      title={`Không tải được các mục: ${items.error.message}`}
                    />
                  ) : items.data ? (
                    <PoolItemsEditor
                      key={selected.id}
                      items={items.data}
                      kind={selected.kind}
                      strategy={selected.strategy ?? 'random'}
                      poolId={selected.id}
                      linkedLinkPoolId={selected.linkedLinkPoolId ?? null}
                      linkPools={linkPools}
                      linkablePools={linkablePools}
                      linking={m.update.isPending}
                      onLinkPoolChange={(targetId, linkPoolId) => {
                        fresh()
                        return m.update.mutateAsync({
                          id: targetId,
                          patch: { linkedLinkPoolId: linkPoolId },
                        })
                      }}
                      adding={m.addItems.isPending}
                      addingImages={m.addImageItems.isPending}
                      replacing={m.replaceItems.isPending}
                      importing={m.importItems.isPending}
                      clearing={m.clearItems.isPending}
                      removingId={
                        m.removeItem.isPending
                          ? m.removeItem.variables.itemId
                          : null
                      }
                      onAdd={(texts) => {
                        fresh()
                        return m.addItems.mutateAsync({
                          id: selected.id,
                          texts,
                        })
                      }}
                      onAddImageItems={(imageItems) => {
                        fresh()
                        return m.addImageItems.mutateAsync({
                          id: selected.id,
                          items: imageItems,
                        })
                      }}
                      onReplace={(texts) => {
                        fresh()
                        return m.replaceItems.mutateAsync({
                          id: selected.id,
                          texts,
                        })
                      }}
                      onImport={(input) => {
                        fresh()
                        return m.importItems.mutateAsync({
                          id: selected.id,
                          ...input,
                        })
                      }}
                      onClear={() => {
                        fresh()
                        return m.clearItems.mutateAsync(selected.id)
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
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  marginBottom: 14,
                }}
              >
                <h2
                  style={{
                    margin: 0,
                    fontSize: 22,
                    fontWeight: 700,
                    letterSpacing: '-0.02em',
                  }}
                >
                  {kind === 'bio' || kind === 'comment_image'
                    ? 'Cách sử dụng'
                    : 'Gán kho'}
                </h2>
                {kind !== 'bio' && kind !== 'comment_image' && (
                  <Button
                    size="small"
                    shape="round"
                    onClick={() => setBulkOpen(true)}
                  >
                    Cấu hình hàng loạt
                  </Button>
                )}
              </div>
              {kind === 'bio' ? (
                <Alert
                  type="info"
                  title={
                    <>
                      Áp dụng tiểu sử cho trang hoặc nhóm tại{' '}
                      <a href="/fanpage">Fanpage & Nhóm</a>.
                    </>
                  }
                />
              ) : kind === 'comment_image' ? (
                <Alert
                  type="info"
                  showIcon
                  title="Kho Ảnh Comment không gán trực tiếp"
                  description='Hãy chuyển sang tab "Comment", chọn Trang hoặc Nhóm và chọn kho ảnh trong mục "Ảnh kèm comment" (Khớp STT, Comment = tên file ảnh, hoặc Chỉ comment ảnh).'
                />
              ) : (
                <>
                  {(pages.isError || groups.isError) && (
                    <Alert
                      style={{ marginBottom: 12 }}
                      type="error"
                      showIcon
                      title="Không tải được danh sách trang hoặc nhóm"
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
                </>
              )}
            </aside>
          </div>
          {kind !== 'bio' && kind !== 'comment_image' && (
            <BulkContentConfigModal
              open={bulkOpen}
              onClose={() => setBulkOpen(false)}
              kind={kind}
              allPools={all}
              pages={pages.data ?? []}
              groups={groups.data ?? []}
              saving={m.assignBulk.isPending}
              onAssignBulk={(input) => {
                fresh()
                return m.assignBulk.mutateAsync(input)
              }}
            />
          )}
        </>
      )}
    </div>
  )
}
