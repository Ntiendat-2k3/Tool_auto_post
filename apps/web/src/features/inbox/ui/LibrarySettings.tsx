import { POOL_KINDS, type PoolKind } from '@tap/shared'
import { Alert, Button, Collapse, Drawer } from 'antd'
import { useState } from 'react'
import {
  panelStyle,
  SectionTitle,
  Segmented,
  usePalette,
} from '../../../shared/ui/atoms/design'
import { useGroups } from '../../pages/groups.api'
import { usePages } from '../../pages/use-pages'
import {
  POOL_KIND_LABEL,
  useLinkFormat,
  usePoolAssignments,
  usePoolItems,
  usePoolMutations,
  usePools,
} from '../../pools/pools.api'
import { BulkContentConfigModal } from '../../pools/ui/BulkContentConfigModal'
import { LinkFormatPanel } from '../../pools/ui/LinkFormatPanel'
import { PoolAssign } from '../../pools/ui/PoolAssign'
import { PoolItemsEditor } from '../../pools/ui/PoolItemsEditor'
import { PoolList } from '../../pools/ui/PoolList'
import { SpintaxReference } from '../../pools/ui/SpintaxReference'
import { InboxPanel } from './InboxPanel'

const KIND_HINT: Record<PoolKind, string> = {
  caption:
    'Bài để trống nội dung sẽ bốc caption từ kho, xoay vòng không lặp đến khi hết lượt (hoặc khớp theo STT file).',
  comment: 'Bài để trống comment đầu bài sẽ bốc từ kho này.',
  link: 'Kho link dùng cho bài link, gắn kèm kho caption/comment hoặc chế độ Tên tệp + Link.',
  bio: 'Quản lý tiểu sử cho Fanpage.',
  comment_image:
    'Kho ảnh dùng đính kèm cho bình luận (khớp STT, lấy tên tệp ảnh làm chữ, hoặc chỉ gửi ảnh).',
}

export function LibrarySettings({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  return (
    <Drawer
      title="Thiết lập kho"
      size="min(1240px, 100vw)"
      open={open}
      onClose={onClose}
      closable={{ 'aria-label': 'Đóng thiết lập kho' }}
      styles={{ body: { padding: 'clamp(10px, 2vw, 24px)' } }}
    >
      <SettingsTools />
    </Drawer>
  )
}

function SettingsTools() {
  const p = usePalette()
  const pools = usePools()
  const pages = usePages()
  const groups = useGroups()
  const linkFormat = useLinkFormat()
  const m = usePoolMutations()
  const assignments = usePoolAssignments()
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
      {actionError && (
        <Alert type="error" showIcon title={actionError.message} />
      )}
      <Collapse
        accordion
        defaultActiveKey="folders"
        items={[
          {
            key: 'folders',
            label: 'Thư mục & nhật ký nhập',
            children: <InboxPanel />,
          },
          {
            key: 'pools',
            label: 'Nội dung dùng chung',
            children: (
              <div
                style={{ display: 'flex', flexDirection: 'column', gap: 24 }}
              >
                <Segmented
                  label="Loại kho"
                  value={kind}
                  onChange={setKind}
                  options={POOL_KINDS.map((k) => ({
                    value: k,
                    label: `${POOL_KIND_LABEL[k]} · ${all.filter((x) => x.kind === k).length}`,
                  }))}
                />

                <p
                  style={{ margin: '-12px 0 0', fontSize: 14, color: p.muted }}
                >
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
                    style={{
                      ...panelStyle(p, 24),
                      flex: '1 1 300px',
                      minWidth: 0,
                    }}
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
                        m.create.isPending ||
                        m.rename.isPending ||
                        m.update.isPending
                      }
                      deletingId={
                        m.remove.isPending ? m.remove.variables : null
                      }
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
                    style={{
                      ...panelStyle(p, 24),
                      flex: '1 1 300px',
                      minWidth: 0,
                    }}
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
                        description='Hãy chọn mục "Comment", chọn Trang hoặc Nhóm và chọn kho ảnh trong mục "Ảnh kèm comment" (Khớp STT, Comment = tên file ảnh, hoặc Chỉ comment ảnh).'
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
              </div>
            ),
          },
          {
            key: 'rules',
            label: 'Quy tắc nội dung',
            children: (
              <div style={{ display: 'grid', gap: 20, minWidth: 0 }}>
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

                <SpintaxReference
                  previewing={m.previewSpintax.isPending}
                  onPreview={(input) => {
                    fresh()
                    return m.previewSpintax.mutateAsync(input)
                  }}
                />
              </div>
            ),
          },
        ]}
      />
    </div>
  )
}
