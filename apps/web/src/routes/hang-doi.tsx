import { createFileRoute } from '@tanstack/react-router'
import { Modal, message } from 'antd'
import { useState } from 'react'
import { usePages } from '../features/pages/use-pages'
import {
  downloadTargetsCsv,
  type TargetFilter,
} from '../features/queue/queue.api'
import { QueueTable } from '../features/queue/ui/QueueTable'
import { useTargetMutations } from '../features/queue/use-queue'
import {
  Accent,
  PageHeader,
  PillLink,
  pillStyle,
  usePalette,
} from '../shared/ui/atoms/design'

export const Route = createFileRoute('/hang-doi')({
  component: QueuePage,
})

function formatMb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function QueuePage() {
  const p = usePalette()
  const pages = usePages()
  const [filter, setFilter] = useState<TargetFilter>({})
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [backfillOpen, setBackfillOpen] = useState(false)
  const { cleanup } = useTargetMutations()
  const n = pages.data?.length
  const outline = { ...pillStyle(p, 'outline'), fontFamily: 'inherit' }

  const handleFilterChange = (next: TargetFilter) => {
    if (next.pageId !== filter.pageId || next.groupId !== filter.groupId) {
      setSelectedIds([])
    }
    setFilter(next)
  }

  const confirmCleanup = () =>
    Modal.confirm({
      title: 'Dọn file của các bài đã đăng?',
      content:
        'Xoá ngay file ảnh/video của bài đã đăng (chỉ khi mọi trang dùng chung file đó đều đã đăng hoặc đã huỷ). Không hoàn tác được.',
      okText: 'Dọn file',
      cancelText: 'Đóng',
      okButtonProps: { shape: 'round', danger: true },
      cancelButtonProps: { shape: 'round' },
      onOk: async () => {
        try {
          const r = await cleanup.mutateAsync()
          message.success(
            r.deleted > 0
              ? `Đã xoá ${r.deleted} file, giải phóng ${formatMb(r.freedBytes)}`
              : 'Không có file nào cần dọn',
          )
        } catch (e) {
          message.error(e instanceof Error ? e.message : 'Có lỗi xảy ra')
        }
      },
    })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <PageHeader
        eyebrow={n === undefined ? 'Mọi bài đăng' : `Mọi bài đăng · ${n} trang`}
        title={
          <>
            Hàng đợi<Accent>.</Accent>
          </>
        }
        actions={
          <>
            <span
              id="csv-hint"
              style={{
                alignSelf: 'center',
                maxWidth: 200,
                fontSize: 12,
                lineHeight: 1.4,
                color: p.dim,
              }}
            >
              CSV theo bộ lọc trạng thái, trang, nhóm; không theo ô tìm kiếm.
            </span>
            <button
              type="button"
              aria-describedby="csv-hint"
              onClick={() => downloadTargetsCsv(filter)}
              style={outline}
            >
              Xuất CSV
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={() => setBackfillOpen(true)}
              style={{
                ...outline,
                opacity: selectedIds.length === 0 ? 0.5 : 1,
                cursor: selectedIds.length === 0 ? 'not-allowed' : 'pointer',
              }}
            >
              {selectedIds.length > 0
                ? `Rải bù comment (${selectedIds.length})`
                : 'Rải bù comment'}
            </button>
            <button
              type="button"
              disabled={cleanup.isPending}
              onClick={confirmCleanup}
              style={outline}
            >
              Dọn file đã đăng
            </button>
            <PillLink to="/soan-bai">+ Soạn bài</PillLink>
          </>
        }
      />
      <QueueTable
        filter={filter}
        onFilterChange={handleFilterChange}
        selectedIds={selectedIds}
        onSelectedIdsChange={setSelectedIds}
        backfillOpen={backfillOpen}
        onBackfillOpenChange={setBackfillOpen}
        showBackfillAction={false}
      />
    </div>
  )
}
