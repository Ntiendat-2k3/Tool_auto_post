import type { GroupDto, PageDto, PoolDto, PoolKind } from '@tap/shared'
import { Alert, Button, Checkbox, Input, Modal } from 'antd'
import { useState } from 'react'
import {
  fieldLabelStyle,
  Segmented,
  usePalette,
} from '../../../shared/ui/atoms/design'
import { type BulkPoolAssignment, POOL_KIND_LABEL } from '../pools.api'
import {
  type AssignmentDraft,
  ContentConfigFields,
  type OwnerType,
  toAssignmentPayload,
} from './PoolAssign'

const EMPTY_DRAFT: AssignmentDraft = {
  captionMode: 'inherit',
  poolId: null,
  linkPoolId: null,
  inlineLink: false,
}

function parseIdList(
  raw: string,
  validIds: Set<string>,
): { matched: string[]; unmatched: string[]; totalTokens: number } {
  const tokens = raw
    .split(/[\s,;]+/)
    .map((x) => x.trim())
    .filter((x) => x !== '')
  const unique = [...new Set(tokens)]
  const matched: string[] = []
  const unmatched: string[] = []
  for (const token of unique) {
    if (validIds.has(token)) matched.push(token)
    else unmatched.push(token)
  }
  return { matched, unmatched, totalTokens: unique.length }
}

/** Modal gán cấu hình Content Mode / Kho hàng loạt cho nhiều Trang hoặc nhiều Nhóm. */
export function BulkContentConfigModal({
  open,
  onClose,
  kind,
  allPools,
  pages,
  groups,
  saving,
  onAssignBulk,
}: {
  open: boolean
  onClose: () => void
  kind: PoolKind
  allPools: PoolDto[]
  pages: PageDto[]
  groups: GroupDto[]
  saving: boolean
  onAssignBulk: (input: BulkPoolAssignment) => Promise<unknown>
}) {
  const p = usePalette()
  const [ownerType, setOwnerType] = useState<OwnerType>('page')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const [pasteIds, setPasteIds] = useState('')
  const [lastPasteMatched, setLastPasteMatched] = useState<string[]>([])
  const [draft, setDraft] = useState<AssignmentDraft>(EMPTY_DRAFT)
  const [error, setError] = useState<string | null>(null)

  const owners = ownerType === 'page' ? pages : groups
  const validIdSet = new Set(owners.map((o) => o.id))
  const parsedPaste = parseIdList(pasteIds, validIdSet)

  const query = search.trim().toLowerCase()
  const filteredOwners = query
    ? owners.filter(
        (o) =>
          o.name.toLowerCase().includes(query) ||
          o.id.toLowerCase().includes(query),
      )
    : owners

  const payload = toAssignmentPayload(kind, draft, allPools)
  const targetLabel = ownerType === 'page' ? 'trang' : 'nhóm'

  const resetAll = (nextOwnerType: OwnerType = 'page') => {
    setOwnerType(nextOwnerType)
    setSelectedIds([])
    setSearch('')
    setPasteIds('')
    setLastPasteMatched([])
    setDraft(EMPTY_DRAFT)
    setError(null)
  }

  const handlePasteChange = (nextText: string) => {
    setPasteIds(nextText)
    setError(null)
    const { matched } = parseIdList(nextText, validIdSet)
    const prevSet = new Set(lastPasteMatched)
    setSelectedIds((cur) => [
      ...new Set([...cur.filter((id) => !prevSet.has(id)), ...matched]),
    ])
    setLastPasteMatched(matched)
  }

  const selectAllFiltered = () => {
    const filteredIds = filteredOwners.map((o) => o.id)
    setSelectedIds((cur) => [...new Set([...cur, ...filteredIds])])
  }

  const clearSelection = () => {
    setSelectedIds([])
    setLastPasteMatched([])
  }

  const submit = async () => {
    if (selectedIds.length === 0 || !payload) return
    setError(null)
    try {
      await onAssignBulk({
        ownerType,
        ownerIds: selectedIds,
        kind,
        ...payload,
      })
      resetAll('page')
      onClose()
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Không lưu được cấu hình hàng loạt',
      )
    }
  }

  return (
    <Modal
      open={open}
      onCancel={() => {
        resetAll('page')
        onClose()
      }}
      title={`Cấu hình hàng loạt (${POOL_KIND_LABEL[kind]})`}
      width={680}
      destroyOnHidden
      footer={
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button
            shape="round"
            onClick={() => {
              resetAll('page')
              onClose()
            }}
          >
            Huỷ
          </Button>
          <Button
            type="primary"
            shape="round"
            loading={saving}
            disabled={selectedIds.length === 0 || !payload || saving}
            onClick={submit}
          >
            Áp dụng cho {selectedIds.length} {targetLabel}
          </Button>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <Segmented
          label="Đối tượng áp dụng"
          value={ownerType}
          onChange={(v) => resetAll(v)}
          options={[
            { value: 'page', label: `Trang (${pages.length})` },
            { value: 'group', label: `Nhóm (${groups.length})` },
          ]}
        />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ ...fieldLabelStyle(p), marginBottom: 0 }}>
            Dán danh sách ID (tùy chọn)
          </span>
          <Input.TextArea
            aria-label="Dán danh sách ID"
            rows={2}
            value={pasteIds}
            placeholder="Dán danh sách ID, phân tách bằng dấu phẩy, xuống dòng hoặc khoảng trắng"
            onChange={(e) => handlePasteChange(e.target.value)}
          />
          {parsedPaste.totalTokens > 0 && (
            <div style={{ fontSize: 13, color: p.muted }}>
              <span style={{ color: p.mint, fontWeight: 600 }}>
                Khớp {parsedPaste.matched.length} ID
              </span>
              {parsedPaste.unmatched.length > 0 && (
                <span style={{ color: p.amber, marginLeft: 10 }}>
                  · Không tìm thấy {parsedPaste.unmatched.length} ID (
                  {parsedPaste.unmatched.slice(0, 5).join(', ')}
                  {parsedPaste.unmatched.length > 5 ? '...' : ''})
                </span>
              )}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <span style={{ ...fieldLabelStyle(p), marginBottom: 0 }}>
              Chọn {targetLabel} ({selectedIds.length}/{owners.length})
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <Button size="small" onClick={selectAllFiltered}>
                Chọn tất cả
              </Button>
              <Button size="small" onClick={clearSelection}>
                Bỏ chọn
              </Button>
            </div>
          </div>

          <Input
            aria-label="Tìm theo tên hoặc ID"
            placeholder={`Tìm ${targetLabel} theo tên hoặc ID...`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <div
            style={{
              maxHeight: 200,
              overflowY: 'auto',
              border: `1px solid ${p.rowLine}`,
              borderRadius: 8,
              padding: 10,
            }}
          >
            {filteredOwners.length === 0 ? (
              <div style={{ color: p.muted, fontSize: 13 }}>
                Không có {targetLabel} nào khớp.
              </div>
            ) : (
              <Checkbox.Group
                value={selectedIds}
                onChange={(vals) => setSelectedIds(vals as string[])}
                style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
              >
                {filteredOwners.map((o) => (
                  <Checkbox key={o.id} value={o.id}>
                    <span>{o.name}</span>{' '}
                    <code style={{ fontSize: 11, color: p.dim }}>{o.id}</code>
                  </Checkbox>
                ))}
              </Checkbox.Group>
            )}
          </div>
        </div>

        <ContentConfigFields
          kind={kind}
          ownerType={ownerType}
          allPools={allPools}
          draft={draft}
          radioName="bulk-assign-mode"
          onChange={(next) => {
            setDraft(next)
            setError(null)
          }}
        />

        {error && <Alert type="error" showIcon title={error} />}
      </div>
    </Modal>
  )
}
