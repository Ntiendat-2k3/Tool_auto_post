import type { GroupDto, PageDto, PoolAssignmentDto, PoolDto } from '@tap/shared'
import { Alert, Button, Select, Table } from 'antd'
import { useState } from 'react'
import {
  fieldLabelStyle,
  Segmented,
  usePalette,
} from '../../../shared/ui/atoms/design'
import { useGroups } from '../../pages/groups.api'
import { usePages } from '../../pages/use-pages'
import {
  type PoolAssignment,
  usePoolAssignments,
  usePoolMutations,
  usePools,
} from '../pools.api'
import {
  type AssignmentDraft,
  CommentConfigFields,
  draftFromAssignment,
  findAssignment,
  formatCommentAssignment,
  type OwnerType,
  toAssignmentPayload,
} from './PoolAssign'

type Owner = {
  key: string
  type: OwnerType
  id: string
  name: string
  group: GroupDto | null
}
/** 'inherit' = theo nhóm, 'none' = không chèn link, còn lại là id kho link. */
type LinkChoice = string

const INHERIT = 'inherit'
const NONE = 'none'

function linkChoiceOf(row: PoolAssignmentDto | undefined): LinkChoice {
  if (!row) return INHERIT
  if (row.mode === 'filename_link' || row.mode === 'filename_link_inline')
    return row.linkPoolId ?? NONE
  return NONE
}

/** Caption của video do Gemini viết; dòng gán "caption" chỉ còn quyết định link. */
function linkPayload(
  choice: LinkChoice,
  inline: boolean,
): Omit<PoolAssignment, 'ownerType' | 'ownerId' | 'kind'> {
  if (choice === INHERIT) return { poolId: null, mode: null, linkPoolId: null }
  if (choice === NONE)
    return { poolId: null, mode: 'filename', linkPoolId: null }
  return {
    poolId: null,
    mode: inline ? 'filename_link_inline' : 'filename_link',
    linkPoolId: choice,
  }
}

export function ContentByPage() {
  const p = usePalette()
  const pools = usePools()
  const pages = usePages()
  const groups = useGroups()
  const assignments = usePoolAssignments()
  const m = usePoolMutations()
  const [checked, setChecked] = useState<string[]>([])
  const [editing, setEditing] = useState<string[] | null>(null)

  const all = pools.data ?? []
  const rows = assignments.data ?? []
  const groupList = groups.data ?? []
  const owners: Owner[] = [
    ...groupList.map((g) => ({
      key: `group:${g.id}`,
      type: 'group' as const,
      id: g.id,
      name: g.name,
      group: null,
    })),
    ...(pages.data ?? []).map((pg: PageDto) => ({
      key: `page:${pg.id}`,
      type: 'page' as const,
      id: pg.id,
      name: pg.name,
      group: groupList.find((g) => g.id === pg.groupId) ?? null,
    })),
  ]
  const poolName = (id: string | null | undefined) =>
    id ? (all.find((x) => x.id === id)?.name ?? '?') : null

  const describe = (o: Owner, kind: 'comment' | 'caption') => {
    const own = findAssignment(rows, o.type, o.id, kind)
    const text = (row: PoolAssignmentDto | undefined) => {
      if (!row) return null
      if (kind === 'comment') return formatCommentAssignment(row, poolName)
      const choice = linkChoiceOf(row)
      if (choice === NONE || choice === INHERIT) return 'Không'
      return `${poolName(choice)}${row.mode === 'filename_link_inline' ? ' · nối cuối câu' : ''}`
    }
    const mine = text(own)
    if (mine) return { text: mine, muted: mine === 'Không' }
    if (o.group) {
      const fromGroup = text(findAssignment(rows, 'group', o.group.id, kind))
      return {
        text: `Theo nhóm${fromGroup ? `: ${fromGroup}` : ''}`,
        muted: true,
      }
    }
    return { text: 'Không', muted: true }
  }

  const loadError = pools.isError || pages.isError || groups.isError
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20 }}>
      <div
        style={{
          flex: '999 1 520px',
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <p style={{ margin: 0, fontSize: 14, color: p.muted, lineHeight: 1.5 }}>
          Caption do Gemini viết. Ở đây chọn bài của mỗi trang có thêm comment
          đầu bài và link hay không. Trang để "Theo nhóm" dùng cấu hình của
          nhóm.
        </p>
        {loadError && (
          <Alert
            type="error"
            showIcon
            title="Không tải được trang, nhóm hoặc kho."
          />
        )}
        {checked.length > 0 && (
          <div
            role="toolbar"
            aria-label="Thao tác với trang đã chọn"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 10,
              padding: '8px 12px',
              borderRadius: 10,
              background: p.text,
              color: p.bg,
            }}
          >
            <strong style={{ marginRight: 'auto', fontSize: 13 }}>
              Đã chọn {checked.length}
            </strong>
            <Button type="primary" onClick={() => setEditing(checked)}>
              Áp dụng cấu hình…
            </Button>
            <Button
              type="text"
              style={{ color: p.bg }}
              onClick={() => setChecked([])}
            >
              Bỏ chọn
            </Button>
          </div>
        )}
        <Table<Owner>
          size="middle"
          rowKey="key"
          pagination={false}
          loading={assignments.isLoading || pages.isLoading}
          dataSource={owners}
          locale={{ emptyText: 'Chưa có trang hoặc nhóm.' }}
          scroll={{ x: 560 }}
          rowSelection={{
            selectedRowKeys: checked,
            onChange: (keys) => setChecked(keys.map(String)),
          }}
          onRow={(o) => ({
            onClick: (e) => {
              if (!(e.target as Element).closest('.ant-table-selection-column'))
                setEditing([o.key])
            },
            style: { cursor: 'pointer' },
          })}
          rowClassName={(o) =>
            editing?.length === 1 && editing[0] === o.key
              ? 'ant-table-row-selected'
              : ''
          }
          columns={[
            {
              title: 'Trang / nhóm',
              key: 'name',
              render: (_, o) => (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontWeight: 600 }}>
                    {o.type === 'group' ? `Nhóm ${o.name}` : o.name}
                  </span>
                  {o.group && (
                    <small style={{ color: p.muted }}>
                      Nhóm {o.group.name}
                    </small>
                  )}
                </div>
              ),
            },
            {
              title: 'Comment đầu bài',
              key: 'comment',
              render: (_, o) => {
                const d = describe(o, 'comment')
                return (
                  <span style={{ color: d.muted ? p.muted : p.text }}>
                    {d.text}
                  </span>
                )
              },
            },
            {
              title: 'Link trong bài',
              key: 'link',
              render: (_, o) => {
                const d = describe(o, 'caption')
                return (
                  <span style={{ color: d.muted ? p.muted : p.text }}>
                    {d.text}
                  </span>
                )
              },
            },
          ]}
        />
      </div>
      {editing && editing.length > 0 && (
        <ConfigEditor
          key={editing.join(',')}
          owners={owners.filter((o) => editing.includes(o.key))}
          allPools={all}
          rows={rows}
          saving={m.assign.isPending || m.assignBulk.isPending}
          onClose={() => setEditing(null)}
          onSave={async (comment, link) => {
            const targets = owners.filter((o) => editing.includes(o.key))
            for (const type of ['group', 'page'] as const) {
              const ids = targets
                .filter((o) => o.type === type)
                .map((o) => o.id)
              if (!ids.length) continue
              for (const [kind, payload] of [
                ['comment', comment],
                ['caption', link],
              ] as const) {
                if (!payload) continue
                if (ids.length === 1)
                  await m.assign.mutateAsync({
                    ownerType: type,
                    ownerId: ids[0] as string,
                    kind,
                    ...payload,
                  })
                else
                  await m.assignBulk.mutateAsync({
                    ownerType: type,
                    ownerIds: ids,
                    kind,
                    ...payload,
                  })
              }
            }
            setEditing(null)
            setChecked([])
          }}
        />
      )}
    </div>
  )
}

function ConfigEditor({
  owners,
  allPools,
  rows,
  saving,
  onClose,
  onSave,
}: {
  owners: Owner[]
  allPools: PoolDto[]
  rows: PoolAssignmentDto[]
  saving: boolean
  onClose: () => void
  onSave: (
    comment: Omit<PoolAssignment, 'ownerType' | 'ownerId' | 'kind'> | null,
    link: Omit<PoolAssignment, 'ownerType' | 'ownerId' | 'kind'> | null,
  ) => Promise<void>
}) {
  const p = usePalette()
  const first = owners[0]
  const single = owners.length === 1 ? first : undefined
  const ownerType: OwnerType = owners.every((o) => o.type === 'group')
    ? 'group'
    : 'page'
  const commentRow = single
    ? findAssignment(rows, single.type, single.id, 'comment')
    : undefined
  const captionRow = single
    ? findAssignment(rows, single.type, single.id, 'caption')
    : undefined
  const [draft, setDraft] = useState<AssignmentDraft>(() =>
    draftFromAssignment(commentRow, allPools, 'comment'),
  )
  const [commentDirty, setCommentDirty] = useState(false)
  const initialLink = single
    ? single.type === 'group' && !captionRow
      ? NONE
      : linkChoiceOf(captionRow)
    : INHERIT
  const [link, setLink] = useState<LinkChoice>(initialLink)
  const [inline, setInline] = useState(
    captionRow?.mode === 'filename_link_inline',
  )
  const [linkDirty, setLinkDirty] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const commentPayload = toAssignmentPayload('comment', draft, allPools)
  const linkPools = allPools.filter((x) => x.kind === 'link')
  const canInherit = owners.some((o) => o.type === 'page')

  const save = async () => {
    setError(null)
    if (commentDirty && !commentPayload) {
      setError('Cấu hình comment chưa đủ: hãy chọn kho phù hợp.')
      return
    }
    try {
      await onSave(
        commentDirty ? commentPayload : null,
        linkDirty ? linkPayload(link, inline) : null,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không lưu được cấu hình')
    }
  }

  return (
    <aside
      aria-label="Sửa cấu hình comment và link"
      style={{
        flex: '1 1 320px',
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: 20,
        padding: 20,
        borderRadius: 14,
        border: `1px solid ${p.rowLine}`,
        background: p.panel,
        alignSelf: 'flex-start',
      }}
    >
      <div>
        <span style={{ ...fieldLabelStyle(p), marginBottom: 2 }}>Đang sửa</span>
        <h3 style={{ margin: 0, fontSize: 18 }}>
          {single
            ? single.type === 'group'
              ? `Nhóm ${single.name}`
              : single.name
            : `${owners.length} trang / nhóm`}
        </h3>
        {!single && (
          <small style={{ color: p.muted }}>
            Chỉ mục bạn thay đổi mới được áp dụng.
          </small>
        )}
      </div>
      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <strong style={{ fontSize: 14 }}>Comment đầu bài</strong>
        <CommentConfigFields
          ownerType={ownerType}
          allPools={allPools}
          draft={draft}
          radioName="content-by-page-comment"
          onChange={(next) => {
            setDraft(next)
            setCommentDirty(true)
          }}
        />
      </section>
      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <strong style={{ fontSize: 14 }}>Link trong bài</strong>
        <Select
          aria-label="Lấy link từ"
          value={link}
          onChange={(v) => {
            setLink(v)
            setLinkDirty(true)
          }}
          options={[
            ...(canInherit ? [{ value: INHERIT, label: 'Theo nhóm' }] : []),
            { value: NONE, label: 'Không chèn link' },
            ...linkPools.map((x) => ({
              value: x.id,
              label: `Kho: ${x.name} (${x.itemCount})`,
            })),
          ]}
        />
        {link !== INHERIT && link !== NONE && (
          <Segmented<'line' | 'inline'>
            label="Vị trí link (luôn trước #hashtag)"
            value={inline ? 'inline' : 'line'}
            onChange={(v) => {
              setInline(v === 'inline')
              setLinkDirty(true)
            }}
            options={[
              { value: 'line', label: 'Dòng riêng' },
              { value: 'inline', label: 'Nối cuối câu' },
            ]}
          />
        )}
      </section>
      {error && <Alert type="error" showIcon title={error} />}
      <div style={{ display: 'flex', gap: 8 }}>
        <Button
          type="primary"
          loading={saving}
          disabled={!commentDirty && !linkDirty}
          onClick={() => void save()}
        >
          Lưu
        </Button>
        <Button onClick={onClose}>Đóng</Button>
      </div>
    </aside>
  )
}
