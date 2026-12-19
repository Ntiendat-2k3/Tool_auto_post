import type { PoolKind } from '@tap/shared'
import { Alert, Button } from 'antd'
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
  usePoolAssignments,
  usePoolItems,
  usePoolMutations,
  usePools,
} from '../pools.api'
import { PoolAssign } from './PoolAssign'
import { PoolItemsEditor } from './PoolItemsEditor'
import { PoolList } from './PoolList'

const KIND_HINT: Record<PoolKind, string> = {
  caption:
    'Bài soạn tay để trống nội dung sẽ bốc caption từ kho, xoay vòng không lặp đến khi hết lượt (hoặc khớp theo STT file). Video trong Kho nội dung dùng caption do Gemini viết.',
  comment: 'Comment đầu bài, bốc theo cấu hình của từng trang.',
  link: 'Link chèn vào bài hoặc vào comment có {link}.',
  bio: 'Tiểu sử áp dụng cho Fanpage.',
  comment_image:
    'Ảnh đính kèm trong comment (khớp STT, lấy tên tệp ảnh làm chữ, hoặc chỉ gửi ảnh).',
}

/**
 * Danh sách kho của một hoặc vài loại, sửa nội dung kho và (tuỳ chọn) gán kho
 * cho trang/nhóm. Dùng ở Kho nội dung, Soạn bài và Fanpage.
 */
export function PoolManager({
  kinds,
  showAssign = false,
}: {
  kinds: readonly PoolKind[]
  showAssign?: boolean
}) {
  const p = usePalette()
  const pools = usePools()
  const pages = usePages()
  const groups = useGroups()
  const m = usePoolMutations()
  const assignments = usePoolAssignments()
  const [kind, setKind] = useState<PoolKind>(kinds[0] ?? 'comment')
  const [picked, setPicked] = useState<Partial<Record<PoolKind, string>>>({})

  const all = pools.data ?? []
  const ofKind = all.filter((x) => x.kind === kind)
  const linkPools = all.filter((x) => x.kind === 'link')
  const linkablePools = all.filter(
    (x) => x.kind === 'caption' || x.kind === 'comment',
  )
  const selected = ofKind.find((x) => x.id === picked[kind]) ?? ofKind[0]
  const items = usePoolItems(selected?.id ?? null)
  const select = (id: string) => setPicked((cur) => ({ ...cur, [kind]: id }))

  // Chỉ báo lỗi của thao tác gần nhất.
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
  ]
  const fresh = () => {
    for (const x of mutations) if (!x.isPending) x.reset()
  }
  const actionError = mutations.find((x) => x.error)?.error ?? null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {actionError && (
        <Alert type="error" showIcon title={actionError.message} />
      )}
      {kinds.length > 1 && (
        <Segmented
          label="Loại kho"
          value={kind}
          onChange={setKind}
          options={kinds.map((k) => ({
            value: k,
            label: `${POOL_KIND_LABEL[k]} · ${all.filter((x) => x.kind === k).length}`,
          }))}
        />
      )}
      <p style={{ margin: 0, fontSize: 14, color: p.muted }}>
        {KIND_HINT[kind]}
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
          style={{ ...panelStyle(p, 24), flex: '1 1 280px', minWidth: 0 }}
        >
          <SectionTitle>Kho {POOL_KIND_LABEL[kind].toLowerCase()}</SectionTitle>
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
              const pool = await m.create.mutateAsync({ kind, name, strategy })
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
          style={{ ...panelStyle(p), flex: '3 1 440px', minWidth: 0 }}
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
                    return m.addItems.mutateAsync({ id: selected.id, texts })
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

        {showAssign && (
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
          </aside>
        )}
      </div>
    </div>
  )
}
