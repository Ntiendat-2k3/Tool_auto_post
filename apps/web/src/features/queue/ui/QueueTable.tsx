import { ExclamationCircleOutlined, MoreOutlined } from '@ant-design/icons'
import { TARGET_STATUSES, type TargetDto, type TargetStatus } from '@tap/shared'
import {
  Alert,
  Button,
  Checkbox,
  Dropdown,
  Input,
  Modal,
  message,
  Select,
  Tooltip,
} from 'antd'
import dayjs from 'dayjs'
import type { CSSProperties } from 'react'
import { useEffect, useState } from 'react'
import { fbErrorReason, translateFbError } from '../../../shared/lib/fb-errors'
import { KIND_LABEL } from '../../../shared/lib/labels'
import { formatVn, TZ } from '../../../shared/lib/time'
import { panelStyle, Tag, usePalette } from '../../../shared/ui/atoms/design'
import { RecipientPage } from '../../../shared/ui/atoms/RecipientPage'
import { TargetStatusBadge } from '../../../shared/ui/molecules/TargetStatusBadge'
import { useGroups } from '../../pages/groups.api'
import { usePages } from '../../pages/use-pages'
import type { TargetFilter } from '../queue.api'
import {
  allowedActions,
  FB_UNSUPPORTED_NOTE,
  STATUS_LABEL,
  type TargetAction,
} from '../target-actions'
import { useTargetMutations, useTargets } from '../use-queue'
import {
  BackfillCommentModal,
  isEligibleForBackfill,
} from './BackfillCommentModal'
import { EditTargetModal } from './EditTargetModal'
import { RescheduleModal } from './RescheduleModal'
import './queue-table.css'

// Trạng thái luôn có nút lọc; các trạng thái còn lại chỉ hiện khi có bài.
const MAIN_FILTERS: TargetStatus[] = [
  'draft',
  'queued',
  'scheduled_on_fb',
  'published',
  'failed',
  'missed',
]

function dayLabel(iso: string): string {
  const d = dayjs(iso).tz(TZ).startOf('day')
  const diff = d.diff(dayjs().tz(TZ).startOf('day'), 'day')
  if (diff === 0) return 'Hôm nay'
  if (diff === -1) return 'Hôm qua'
  if (diff === 1) return 'Ngày mai'
  return d.format('DD/MM/YYYY')
}

const ACTION_LABEL: Record<TargetAction, string> = {
  edit: 'Sửa',
  reschedule: 'Đổi giờ',
  cancel: 'Hủy',
  retry: 'Thử lại',
  open: 'Mở bài',
}

const UNKNOWN_OUTCOME_CODE = 'unknown_outcome'

type Dialog =
  | { kind: 'edit'; target: TargetDto }
  | { kind: 'reschedule'; target: TargetDto }
  | { kind: 'retryAt'; target: TargetDto }

/** Bộ lọc do trang Hàng đợi giữ (để Xuất CSV dùng cùng bộ lọc). */
export function QueueTable({
  filter,
  onFilterChange,
  selectedIds: controlledSelectedIds,
  onSelectedIdsChange,
  backfillOpen: controlledBackfillOpen,
  onBackfillOpenChange,
  showBackfillAction = true,
}: {
  filter: TargetFilter
  onFilterChange: (f: TargetFilter) => void
  selectedIds?: string[]
  onSelectedIdsChange?: (ids: string[]) => void
  backfillOpen?: boolean
  onBackfillOpenChange?: (open: boolean) => void
  showBackfillAction?: boolean
}) {
  const p = usePalette()
  const [search, setSearch] = useState('')
  const { targetId, pageId, groupId, status } = filter
  const setStatus = (s: TargetStatus | undefined) =>
    onFilterChange({ ...filter, status: s })
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [removal, setRemoval] = useState<{
    ids: string[]
    skipped: number
    hidden: number
  } | null>(null)
  const [bannerHidden, setBannerHidden] = useState(false)
  const [internalSelectedIds, setInternalSelectedIds] = useState<string[]>([])
  const [internalBackfillOpen, setInternalBackfillOpen] = useState(false)
  const selectedIds = controlledSelectedIds ?? internalSelectedIds
  const setSelectedIds = onSelectedIdsChange ?? setInternalSelectedIds
  const backfillOpen = controlledBackfillOpen ?? internalBackfillOpen
  const setBackfillOpen = onBackfillOpenChange ?? setInternalBackfillOpen
  const pages = usePages()
  const groups = useGroups()
  // Đếm theo danh sách đã tải (lọc trang/nhóm), lọc trạng thái ở client.
  const query = useTargets({ targetId, pageId, groupId })
  const { cancel, retry, update, schedule, backfill, remove } =
    useTargetMutations()

  const all = query.data ?? []
  useEffect(() => {
    if (!query.data || selectedIds.length === 0) return
    const validIds = new Set(query.data.map((t) => t.id))
    const next = selectedIds.filter((id) => validIds.has(id))
    if (next.length !== selectedIds.length) {
      setSelectedIds(next)
    }
  }, [query.data, selectedIds, setSelectedIds])

  const counts = new Map<TargetStatus, number>()
  for (const t of all) counts.set(t.status, (counts.get(t.status) ?? 0) + 1)
  const q = search.trim().toLowerCase()
  const rows = all.filter(
    (t) =>
      (!status || t.status === status) &&
      (!q ||
        t.renderedContent.toLowerCase().includes(q) ||
        t.pageName.toLowerCase().includes(q)),
  )

  // Lỗi comment thường giống nhau ở nhiều bài (cùng token thiếu quyền): gom lên một banner.
  const commentIssue = (t: TargetDto): string | null => {
    const failed = (t.comments ?? []).find(
      (c) => c.status === 'failed' && c.errorMessage,
    )
    const raw = failed?.errorMessage ?? t.commentWarning
    return raw ? fbErrorReason(raw) : null
  }
  const commentProblems = all.filter((t) => commentIssue(t) !== null)
  const reasonCount = new Map<string, number>()
  for (const t of commentProblems) {
    const r = commentIssue(t) as string
    reasonCount.set(r, (reasonCount.get(r) ?? 0) + 1)
  }
  const topReason = [...reasonCount.entries()].sort((a, b) => b[1] - a[1])[0]

  const selectedSet = new Set(selectedIds)
  const selectedTargets = all.filter((t) => selectedSet.has(t.id))
  const eligibleCount = selectedTargets.filter(isEligibleForBackfill).length
  const visibleIds = rows.map((r) => r.id)
  const removableIds = selectedTargets
    .filter((t) => t.status !== 'publishing' && t.status !== 'scheduled_on_fb')
    .map((t) => t.id)
  const skippedCount = selectedTargets.length - removableIds.length

  const confirmRemoval = async () => {
    if (!removal || remove.isPending) return
    try {
      const result = await remove.mutateAsync(removal.ids)
      const skipped = removal.skipped + result.skipped
      if (skipped) {
        message.warning(
          `Đã xóa ${result.removed} bài khỏi hàng đợi. Bỏ qua ${skipped} bài.`,
        )
      } else {
        message.success(`Đã xóa ${result.removed} bài khỏi hàng đợi.`)
      }
      setSelectedIds([])
      setRemoval(null)
    } catch (error) {
      message.error(
        error instanceof Error
          ? error.message
          : 'Không thể xóa bài khỏi hàng đợi.',
      )
    }
  }
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedSet.has(id))
  const someVisibleSelected = visibleIds.some((id) => selectedSet.has(id))

  const toggleAllVisible = (checked: boolean) => {
    if (checked) {
      const merged = new Set([...selectedIds, ...visibleIds])
      setSelectedIds([...merged])
    } else {
      const visible = new Set(visibleIds)
      setSelectedIds(selectedIds.filter((id) => !visible.has(id)))
    }
  }

  const toggleOne = (id: string, checked: boolean) => {
    if (checked) {
      if (!selectedSet.has(id)) setSelectedIds([...selectedIds, id])
    } else {
      setSelectedIds(selectedIds.filter((x) => x !== id))
    }
  }

  const run = async (job: Promise<unknown>, ok: string) => {
    try {
      await job
      message.success(ok)
      setDialog(null)
    } catch (e) {
      message.error(e instanceof Error ? e.message : 'Có lỗi xảy ra')
    }
  }

  // Target có thể đã lên trang: hỏi xác nhận trước khi cho đăng lại.
  const confirmUnknown = (t: TargetDto, go: () => void) => {
    if (t.errorCode !== UNKNOWN_OUTCOME_CODE) return go()
    Modal.confirm({
      title:
        'Bài này có thể đã lên trang. Hãy kiểm tra trên trang trước khi thử lại. Vẫn thử lại?',
      okText: 'Vẫn thử lại',
      cancelText: 'Đóng',
      okButtonProps: { shape: 'round' },
      cancelButtonProps: { shape: 'round' },
      onOk: go,
    })
  }

  const scheduleDraft = async (t: TargetDto) => {
    try {
      const out = await schedule.mutateAsync(t.id)
      message.success(
        `Đã xếp lịch lúc ${formatVn(out.scheduledAt, 'HH:mm DD/MM')}`,
      )
    } catch (e) {
      message.error(e instanceof Error ? e.message : 'Có lỗi xảy ra')
    }
  }

  const act = (t: TargetDto, a: TargetAction) => {
    if (a === 'edit') setDialog({ kind: 'edit', target: t })
    else if (a === 'reschedule') setDialog({ kind: 'reschedule', target: t })
    else if (a === 'retry')
      confirmUnknown(
        t,
        () => void run(retry.mutateAsync({ id: t.id }), 'Đã đưa vào hàng đợi'),
      )
    else if (a === 'cancel')
      Modal.confirm({
        title: 'Hủy bài này?',
        okText: 'Hủy bài',
        cancelText: 'Đóng',
        okButtonProps: { shape: 'round', danger: true },
        cancelButtonProps: { shape: 'round' },
        onOk: () => run(cancel.mutateAsync(t.id), 'Đã hủy bài'),
      })
  }

  const filterChip = (
    key: TargetStatus | undefined,
    label: string,
    n: number,
  ) => {
    const on = status === key
    return (
      <button
        key={key ?? 'all'}
        type="button"
        aria-pressed={on}
        onClick={() => setStatus(key)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          minHeight: 44,
          padding: '0 16px',
          borderRadius: 999,
          fontFamily: 'inherit',
          fontSize: 14,
          fontWeight: 600,
          cursor: 'pointer',
          border: `1px solid ${on ? p.text : p.lineStrong}`,
          background: on ? p.text : 'transparent',
          color: on ? p.bg : p.text,
        }}
      >
        {label}
        <span style={{ fontSize: 12, fontWeight: 700, opacity: 0.8 }}>{n}</span>
      </button>
    )
  }
  const filters = TARGET_STATUSES.filter(
    (s) => MAIN_FILTERS.includes(s) || (counts.get(s) ?? 0) > 0,
  )

  const actionBtn = (color: string): CSSProperties => ({
    display: 'inline-flex',
    alignItems: 'center',
    minHeight: 36,
    padding: '0 12px',
    borderRadius: 10,
    border: `1px solid ${p.inputBorder}`,
    background: 'transparent',
    color,
    fontFamily: 'inherit',
    fontSize: 13,
    fontWeight: 600,
    textDecoration: 'none',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  })

  type RowAct = {
    key: string
    label: string
    run: () => void
    danger?: boolean
    href?: string
  }
  // Một nút chính theo trạng thái, phần còn lại vào menu "⋯".
  const rowActions = (t: TargetDto, actions: TargetAction[]) => {
    const list: RowAct[] = []
    if (t.status === 'failed' || t.status === 'missed')
      list.push({ key: 'retry', label: 'Thử lại', run: () => act(t, 'retry') })
    if (t.status === 'draft')
      list.push({
        key: 'schedule',
        label: 'Xếp lịch',
        run: () => void scheduleDraft(t),
      })
    if (actions.includes('open') && t.permalink)
      list.push({
        key: 'open',
        label: ACTION_LABEL.open,
        run: () => window.open(t.permalink ?? '', '_blank', 'noopener'),
        href: t.permalink,
      })
    for (const a of actions) {
      if (a === 'open' || a === 'retry' || a === 'cancel') continue
      list.push({ key: a, label: ACTION_LABEL[a], run: () => act(t, a) })
    }
    if (actions.includes('retry'))
      list.push({
        key: 'retryAt',
        label: 'Thử lại lúc…',
        run: () =>
          confirmUnknown(t, () => setDialog({ kind: 'retryAt', target: t })),
      })
    if (actions.includes('cancel'))
      list.push({
        key: 'cancel',
        label: ACTION_LABEL.cancel,
        run: () => act(t, 'cancel'),
        danger: true,
      })
    const [main, ...rest] = list
    if (!main) return null
    const primary = main.key === 'retry' || main.key === 'schedule'
    const mainStyle = {
      ...actionBtn(primary ? p.accentText : p.text),
      ...(primary ? { borderColor: p.accent } : {}),
    }
    return (
      <>
        {main.href ? (
          <a
            href={main.href}
            target="_blank"
            rel="noopener noreferrer"
            style={mainStyle}
          >
            {main.label}
          </a>
        ) : (
          <button
            type="button"
            disabled={main.key === 'schedule' && schedule.isPending}
            onClick={main.run}
            style={mainStyle}
          >
            {main.label}
          </button>
        )}
        {rest.length > 0 && (
          <Dropdown
            trigger={['click']}
            menu={{
              items: rest.map((x) => ({
                key: x.key,
                label: x.label,
                danger: x.danger,
              })),
              onClick: ({ key }) => rest.find((x) => x.key === key)?.run(),
            }}
          >
            <button
              type="button"
              aria-label={`Thêm thao tác: ${rest.map((x) => x.label).join(', ')}`}
              style={{ ...actionBtn(p.text), padding: '0 10px' }}
            >
              <MoreOutlined />
            </button>
          </Dropdown>
        )}
      </>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {!targetId && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <fieldset
            aria-label="Lọc theo trạng thái"
            className="q-filters"
            style={{ margin: 0, padding: 0, border: 0, minWidth: 0 }}
          >
            {filterChip(undefined, 'Tất cả', all.length)}
            {filters.map((s) =>
              filterChip(s, STATUS_LABEL[s], counts.get(s) ?? 0),
            )}
          </fieldset>
          <div
            className="q-toolbar"
            style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}
          >
            <Input
              allowClear
              aria-label="Tìm bài"
              placeholder="Tìm nội dung, tên trang…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              size="large"
              style={{ flex: '1 1 260px', width: 'auto' }}
            />
            <Select
              allowClear
              placeholder="Mọi trang"
              aria-label="Lọc theo trang"
              size="large"
              style={{ width: 200 }}
              value={pageId}
              onChange={(v) => {
                onFilterChange({ ...filter, pageId: v })
                setSelectedIds([])
              }}
              options={(pages.data ?? []).map((x) => ({
                value: x.id,
                label: x.name,
              }))}
            />
            <Select
              allowClear
              placeholder="Mọi nhóm"
              aria-label="Lọc theo nhóm"
              size="large"
              style={{ width: 180 }}
              value={groupId}
              onChange={(v) => {
                onFilterChange({ ...filter, groupId: v })
                setSelectedIds([])
              }}
              options={(groups.data ?? []).map((g) => ({
                value: g.id,
                label: g.name,
              }))}
            />
            {showBackfillAction && (
              <Button
                size="large"
                shape="round"
                type="primary"
                disabled={selectedTargets.length === 0}
                onClick={() => setBackfillOpen(true)}
              >
                {selectedTargets.length > 0
                  ? `Rải bù comment (${selectedTargets.length})`
                  : 'Rải bù comment'}
              </Button>
            )}
          </div>
        </div>
      )}
      {!targetId && !bannerHidden && commentProblems.length > 0 && (
        <Alert
          type="warning"
          showIcon
          title={`${commentProblems.length} bài đã đăng nhưng chưa đăng được comment`}
          description={
            <>
              {topReason?.[0]}
              <div
                style={{
                  display: 'flex',
                  gap: 8,
                  flexWrap: 'wrap',
                  marginTop: 10,
                }}
              >
                <Button
                  shape="round"
                  onClick={() => {
                    setSelectedIds(commentProblems.map((t) => t.id))
                    setBackfillOpen(true)
                  }}
                >
                  Rải bù cho {commentProblems.length} bài
                </Button>
                <Button
                  type="text"
                  shape="round"
                  onClick={() => setBannerHidden(true)}
                >
                  Ẩn
                </Button>
              </div>
            </>
          }
        />
      )}
      {selectedTargets.length > 0 && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 12,
            padding: '10px 16px',
            borderRadius: 10,
            background: p.panel,
            fontSize: 13,
            color: p.text2,
          }}
        >
          <span>
            Đã chọn <strong>{selectedTargets.length}</strong> bài (
            <strong>{eligibleCount}</strong> bài đủ điều kiện rải bù)
          </span>
          <Button size="small" shape="round" onClick={() => setSelectedIds([])}>
            Bỏ chọn
          </Button>
          <Button
            danger
            shape="round"
            size="small"
            disabled={!removableIds.length}
            onClick={() => {
              const visible = new Set(visibleIds)
              setRemoval({
                ids: removableIds,
                skipped: skippedCount,
                hidden: removableIds.filter((id) => !visible.has(id)).length,
              })
            }}
          >
            Xóa khỏi hàng đợi ({removableIds.length})
          </Button>
          {!removableIds.length && (
            <span>
              Hãy chờ bài đăng xong hoặc hủy lịch trên Facebook trước.
            </span>
          )}
        </div>
      )}
      {removal && (
        <Modal
          open
          title="Xóa khỏi hàng đợi?"
          okText={`Xóa ${removal.ids.length} bài`}
          okButtonProps={{ danger: true }}
          confirmLoading={remove.isPending}
          cancelText="Quay lại"
          cancelButtonProps={{ disabled: remove.isPending }}
          onOk={confirmRemoval}
          onCancel={() => {
            if (!remove.isPending) setRemoval(null)
          }}
        >
          <p>
            Hệ thống sẽ hủy lịch các bài đang chờ và xóa {removal.ids.length}{' '}
            bài khỏi hàng đợi. File trong kho và bài đã đăng trên Facebook vẫn
            được giữ.
          </p>
          {removal.hidden > 0 && (
            <p>
              <strong>
                Trong đó có {removal.hidden} bài đang bị ẩn bởi bộ lọc.
              </strong>
            </p>
          )}
          {removal.skipped > 0 && (
            <p>
              Bỏ qua {removal.skipped} bài đang đăng hoặc đã hẹn trên Facebook.
            </p>
          )}
        </Modal>
      )}
      {query.isError && (
        <Alert type="error" showIcon title={query.error.message} />
      )}
      <section aria-label="Danh sách bài" style={panelStyle(p, 0)}>
        <div className="q-list" style={{ boxSizing: 'border-box' }}>
          <div
            className="q-row q-head"
            style={{
              padding: '16px 0',
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '.1em',
              textTransform: 'uppercase',
              color: p.dim,
            }}
          >
            <Checkbox
              className="q-chk"
              aria-label="Chọn tất cả"
              checked={allVisibleSelected}
              indeterminate={someVisibleSelected && !allVisibleSelected}
              onChange={(e) => toggleAllVisible(e.target.checked)}
            />
            <span className="q-time">Lịch</span>
            <span className="q-body">Bài · trang</span>
            <span className="q-kind">Loại</span>
            <span className="q-status">Trạng thái</span>
            <span className="q-acts" style={{ textAlign: 'right' }}>
              Thao tác
            </span>
          </div>
          {query.data && rows.length === 0 && (
            <p
              style={{
                margin: 0,
                padding: '32px 0',
                textAlign: 'center',
                color: p.muted,
                fontSize: 15,
                borderTop: `1px solid ${p.rowLine}`,
              }}
            >
              {targetId
                ? 'Không tìm thấy bài đăng đã liên kết.'
                : 'Không có bài nào ở trạng thái này.'}
            </p>
          )}
          {rows.map((t) => {
            const actions = allowedActions(t.status)
            const activeComments = (t.comments ?? []).filter(
              (c) => c.status !== 'cancelled',
            )
            const totalComments =
              activeComments.length > 0
                ? activeComments.length
                : t.renderedComment?.trim()
                  ? 1
                  : 0
            const postedComments =
              activeComments.length > 0
                ? activeComments.filter((c) => c.status === 'posted').length
                : t.renderedComment?.trim() &&
                    t.status === 'published' &&
                    !t.commentWarning
                  ? 1
                  : 0
            const failedComments = activeComments.filter(
              (c) => c.status === 'failed',
            )
            const commentImages = activeComments.filter((c) =>
              Boolean(c.mediaId || c.mediaUrl),
            ).length
            const failedDetails = failedComments
              .map((c) => c.errorMessage)
              .filter((m): m is string => Boolean(m))
              .join('; ')
            return (
              <div
                key={t.id}
                className="q-row"
                style={{
                  padding: '14px 0',
                  borderTop: `1px solid ${p.rowLine}`,
                }}
              >
                <Checkbox
                  className="q-chk"
                  aria-label={`Chọn ${t.pageName} - ${t.id}`}
                  checked={selectedSet.has(t.id)}
                  onChange={(e) => toggleOne(t.id, e.target.checked)}
                />
                <div className="q-time">
                  <div
                    className="q-time-big"
                    style={{
                      fontWeight: 700,
                      letterSpacing: '-0.02em',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {formatVn(t.scheduledAt, 'HH:mm')}
                  </div>
                  <span
                    className="q-day-inline"
                    style={{ fontSize: 12, color: p.muted }}
                  >
                    {' '}
                    · {dayLabel(t.scheduledAt)} · {KIND_LABEL[t.kind]}
                  </span>
                  <div
                    className="q-day-block"
                    style={{ fontSize: 12, color: p.muted, marginTop: 2 }}
                  >
                    {dayLabel(t.scheduledAt)}
                  </div>
                </div>
                <div className="q-body">
                  <div
                    title={t.renderedContent}
                    style={{
                      fontSize: 15,
                      fontWeight: 600,
                      whiteSpace: targetId ? 'pre-wrap' : 'nowrap',
                      overflowWrap: 'anywhere',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {(targetId
                      ? t.renderedContent
                      : t.renderedContent.split('\n').find((l) => l.trim())) ||
                      '(không có nội dung)'}
                  </div>
                  <div style={{ fontSize: 13, color: p.muted, marginTop: 3 }}>
                    {targetId ? (
                      <RecipientPage name={t.pageName} />
                    ) : (
                      t.pageName
                    )}
                  </div>
                  {totalComments > 0 && (
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 6,
                        alignItems: 'center',
                        marginTop: 6,
                      }}
                    >
                      <Tag
                        color={
                          postedComments === totalComments
                            ? p.mint
                            : failedComments.length > 0
                              ? p.amber
                              : p.sky
                        }
                        bg={p.badgeBg}
                      >
                        {postedComments}/{totalComments} đã comment
                      </Tag>
                      {commentImages > 0 && (
                        <Tag color={p.lilac} bg="rgba(180,163,242,.16)">
                          {commentImages} ảnh
                        </Tag>
                      )}
                      {failedComments.length === 0 && t.commentWarning && (
                        <Tooltip title={translateFbError(t.commentWarning)}>
                          <span>
                            <Tag color={p.amber} bg={p.badgeBg}>
                              Comment lỗi
                            </Tag>
                          </span>
                        </Tooltip>
                      )}
                      {failedComments.length > 0 && (
                        <Tooltip
                          title={
                            (failedDetails &&
                              translateFbError(failedDetails)) ||
                            `${failedComments.length} comment gửi lỗi`
                          }
                        >
                          <span>
                            <Tag color={p.rose} bg={p.badgeBg}>
                              <ExclamationCircleOutlined
                                style={{ marginRight: 4 }}
                              />
                              {failedComments.length} lỗi
                            </Tag>
                          </span>
                        </Tooltip>
                      )}
                    </div>
                  )}
                  {(t.errorMessage || (targetId && t.errorCode)) && (
                    <div
                      style={{
                        fontSize: 13,
                        color: p.rose,
                        marginTop: 6,
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {targetId && t.errorCode && (
                        <strong>Mã lỗi {t.errorCode} </strong>
                      )}
                      <span title={t.errorMessage ?? undefined}>
                        {t.errorMessage && translateFbError(t.errorMessage)}
                      </span>
                    </div>
                  )}
                  {t.note?.includes(FB_UNSUPPORTED_NOTE) && (
                    <div style={{ fontSize: 13, color: p.lilac, marginTop: 6 }}>
                      Loại bài này Facebook không cho hẹn, tool sẽ tự đăng
                    </div>
                  )}
                  {targetId && t.commentWarning && (
                    <div style={{ fontSize: 13, color: p.amber, marginTop: 6 }}>
                      {translateFbError(t.commentWarning)}
                    </div>
                  )}
                </div>
                <span
                  className="q-kind"
                  style={{ fontSize: 14, color: p.text2 }}
                >
                  {KIND_LABEL[t.kind]}
                </span>
                <span className="q-status">
                  <TargetStatusBadge
                    status={t.status}
                    label={STATUS_LABEL[t.status]}
                  />
                </span>
                <div className="q-acts" style={{ display: 'flex', gap: 6 }}>
                  {rowActions(t, actions)}
                </div>
              </div>
            )
          })}
        </div>
      </section>
      {dialog?.kind === 'edit' && (
        <EditTargetModal
          key={dialog.target.id}
          target={dialog.target}
          busy={update.isPending}
          onClose={() => setDialog(null)}
          onSave={(body) =>
            void run(
              update.mutateAsync({ id: dialog.target.id, body }),
              'Đã lưu bài',
            )
          }
        />
      )}
      {dialog && dialog.kind !== 'edit' && (
        <RescheduleModal
          key={`${dialog.kind}-${dialog.target.id}`}
          open
          title={dialog.kind === 'retryAt' ? 'Thử lại lúc' : 'Đổi giờ đăng'}
          initialIso={dialog.target.scheduledAt}
          busy={update.isPending || retry.isPending}
          onClose={() => setDialog(null)}
          onSubmit={(iso) =>
            void (dialog.kind === 'retryAt'
              ? run(
                  retry.mutateAsync({ id: dialog.target.id, at: iso }),
                  'Đã hẹn thử lại',
                )
              : run(
                  update.mutateAsync({
                    id: dialog.target.id,
                    body: { scheduledAt: iso },
                  }),
                  'Đã đổi giờ đăng',
                ))
          }
        />
      )}
      {backfillOpen && (
        <BackfillCommentModal
          open
          targets={selectedTargets}
          busy={backfill.isPending}
          onClose={() => setBackfillOpen(false)}
          onSubmit={(body) => backfill.mutateAsync(body)}
        />
      )}
    </div>
  )
}
