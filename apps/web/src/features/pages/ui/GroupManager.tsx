import { MoreOutlined } from '@ant-design/icons'
import type { GroupDto, PageDto } from '@tap/shared'
import { Alert, Button, Dropdown, Input, Modal } from 'antd'
import { type DragEvent, type ReactNode, useState } from 'react'
import type { Palette } from '../../../app/theme'
import {
  Choice,
  ChoiceGroup,
  usePalette,
} from '../../../shared/ui/atoms/design'
import { useGroupMutations } from '../groups.api'

/** Bộ lọc danh sách trang: tất cả, chưa thuộc nhóm, hoặc id nhóm. */
export type GroupFilter = 'all' | 'none' | (string & {})

/** Kiểu dữ liệu kéo-thả: danh sách id trang dạng JSON. */
export const PAGE_DRAG_TYPE = 'application/x-tap-pages'

type Dialog =
  | { kind: 'create' }
  | { kind: 'rename'; group: GroupDto }
  | { kind: 'delete'; group: GroupDto }
  | null

function readDraggedPages(e: DragEvent): string[] {
  try {
    const ids: unknown = JSON.parse(e.dataTransfer.getData(PAGE_DRAG_TYPE))
    return Array.isArray(ids) ? ids.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}

function chipStyle(p: Palette, on: boolean, over: boolean) {
  return {
    minHeight: 40,
    padding: '0 14px',
    gap: 8,
    borderRadius: 999,
    fontSize: 13,
    fontWeight: 600,
    border: `1.5px ${over ? 'dashed' : 'solid'} ${over || on ? p.accent : p.lineStrong}`,
    background: on ? p.chip : 'transparent',
    color: on ? p.text : p.muted,
  }
}

/** Ô nhận thả trang: thả vào ⇒ onDropPages. */
function DropZone({
  onDropPages,
  disabled,
  children,
  render,
}: {
  onDropPages: (ids: string[]) => void
  /** Đang chuyển nhóm: không nhận thả để tránh dùng danh sách thành viên cũ. */
  disabled: boolean
  children?: ReactNode
  render: (over: boolean) => ReactNode
}) {
  const [over, setOver] = useState(false)
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: ô thả chỉ dành cho chuột; bàn phím dùng menu "Đưa trang đang chọn vào nhóm".
    <div
      onDragOver={(e) => {
        if (disabled || !e.dataTransfer.types.includes(PAGE_DRAG_TYPE)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        if (disabled) return
        const ids = readDraggedPages(e)
        if (ids.length > 0) onDropPages(ids)
      }}
      style={{ display: 'inline-flex', alignItems: 'center' }}
    >
      {render(over)}
      {children}
    </div>
  )
}

export function GroupManager({
  groups,
  pages,
  filter,
  onFilterChange,
  selectedIds,
  onGroupBio,
  onEditGroupRule,
  creating,
  onCreatingChange,
}: {
  groups: GroupDto[]
  pages: PageDto[]
  filter: GroupFilter
  onFilterChange: (f: GroupFilter) => void
  /** Các trang đang chọn: dùng cho lệnh "Đưa vào nhóm" không cần kéo. */
  selectedIds: string[]
  onGroupBio?: (group: GroupDto) => void
  onEditGroupRule: (groupId: string) => void
  /** Hộp thoại tạo nhóm (nút "Tạo nhóm" nằm ở đầu trang). */
  creating: boolean
  onCreatingChange: (open: boolean) => void
}) {
  const p = usePalette()
  const m = useGroupMutations()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [name, setName] = useState('')
  const open: Dialog = creating ? { kind: 'create' } : dialog

  const moving = m.move.isPending
  const move = (pageIds: string[], to: string | null) => {
    if (!moving) m.move.mutate({ groups, pageIds, to })
  }

  const close = () => {
    setDialog(null)
    setName('')
    onCreatingChange(false)
    m.create.reset()
    m.rename.reset()
    m.remove.reset()
  }

  const submit = () => {
    if (!open) return
    if (open.kind === 'create') m.create.mutate(name, { onSuccess: close })
    if (open.kind === 'rename')
      m.rename.mutate({ id: open.group.id, name }, { onSuccess: close })
    if (open.kind === 'delete')
      m.remove.mutate(open.group.id, {
        onSuccess: () => {
          if (filter === open.group.id) onFilterChange('all')
          close()
        },
      })
  }

  const dialogError = m.create.error ?? m.rename.error ?? m.remove.error
  const ungrouped = pages.filter((x) => !x.groupId).length

  const chip = (value: GroupFilter, label: string, over: boolean) => (
    <Choice
      type="radio"
      name="group-filter"
      checked={filter === value}
      onChange={() => onFilterChange(value)}
      style={chipStyle(p, filter === value, over)}
    >
      {label}
    </Choice>
  )

  return (
    <section
      aria-label="Nhóm trang"
      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      <ChoiceGroup label="Lọc theo nhóm" style={{ alignItems: 'center' }}>
        {chip('all', `Tất cả nhóm · ${pages.length}`, false)}
        <DropZone
          onDropPages={(ids) => move(ids, null)}
          disabled={moving}
          render={(over) =>
            chip('none', `Chưa thuộc nhóm · ${ungrouped}`, over)
          }
        />
        {groups.map((g) => (
          <DropZone
            key={g.id}
            onDropPages={(ids) => move(ids, g.id)}
            disabled={moving}
            render={(over) =>
              chip(g.id, `${g.name} · ${g.pageIds.length}`, over)
            }
          >
            <Dropdown
              trigger={['click']}
              menu={{
                items: [
                  {
                    key: 'add',
                    label:
                      selectedIds.length > 0
                        ? `Đưa ${selectedIds.length} trang đang chọn vào nhóm`
                        : 'Chọn trang rồi kéo vào nhóm',
                    disabled: selectedIds.length === 0 || moving,
                  },
                  ...(onGroupBio
                    ? [{ key: 'bio', label: 'Đổi tiểu sử nhóm' }]
                    : []),
                  { key: 'rule', label: 'Quy tắc hẹn lịch của nhóm' },
                  { key: 'rename', label: 'Đổi tên' },
                  { type: 'divider' },
                  { key: 'delete', label: 'Xoá nhóm', danger: true },
                ],
                onClick: ({ key }) => {
                  if (key === 'add') move(selectedIds, g.id)
                  if (key === 'bio') onGroupBio?.(g)
                  if (key === 'rule') onEditGroupRule(g.id)
                  if (key === 'rename') {
                    setName(g.name)
                    setDialog({ kind: 'rename', group: g })
                  }
                  if (key === 'delete') setDialog({ kind: 'delete', group: g })
                },
              }}
            >
              <Button
                type="text"
                shape="circle"
                size="small"
                aria-label={`Thao tác nhóm ${g.name}`}
                icon={<MoreOutlined />}
              />
            </Dropdown>
          </DropZone>
        ))}
      </ChoiceGroup>
      <span style={{ fontSize: 12, color: p.dim }}>
        Kéo tay nắm ⠿ trên thẻ trang thả vào một nhóm để chuyển nhóm, thả vào
        "Chưa thuộc nhóm" để bỏ khỏi nhóm.
      </span>
      {m.move.error && (
        <Alert type="error" showIcon message={m.move.error.message} />
      )}
      <Modal
        open={open !== null}
        title={
          open?.kind === 'create'
            ? 'Tạo nhóm'
            : open?.kind === 'rename'
              ? 'Đổi tên nhóm'
              : 'Xoá nhóm'
        }
        onCancel={close}
        onOk={submit}
        okText={open?.kind === 'delete' ? 'Xoá' : 'Lưu'}
        okButtonProps={{
          danger: open?.kind === 'delete',
          disabled: open?.kind !== 'delete' && !name.trim(),
          loading:
            m.create.isPending || m.rename.isPending || m.remove.isPending,
        }}
        cancelText="Huỷ"
        destroyOnHidden
      >
        {open?.kind === 'delete' ? (
          <p>
            Xoá nhóm "{open.group.name}"? Các trang trong nhóm vẫn giữ nguyên,
            chỉ không còn thuộc nhóm và quy tắc của nhóm.
          </p>
        ) : (
          <Input
            aria-label="Tên nhóm"
            placeholder="Tên nhóm"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onPressEnter={submit}
          />
        )}
        {dialogError && (
          <Alert
            style={{ marginTop: 12 }}
            type="error"
            showIcon
            message={dialogError.message}
          />
        )}
      </Modal>
    </section>
  )
}
