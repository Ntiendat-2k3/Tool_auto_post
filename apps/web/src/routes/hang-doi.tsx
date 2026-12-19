import { DownOutlined } from '@ant-design/icons'
import { createFileRoute } from '@tanstack/react-router'
import { Dropdown, Modal, message } from 'antd'
import { useState } from 'react'
import { z } from 'zod'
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
  validateSearch: z.object({ targetId: z.uuid().optional().catch(undefined) }),
  component: QueuePage,
})

function formatMb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function QueuePage() {
  const { targetId } = Route.useSearch()
  return <QueueView key={targetId} targetId={targetId} />
}

function QueueView({ targetId }: { targetId?: string }) {
  const p = usePalette()
  const pages = usePages()
  const [filter, setFilter] = useState<TargetFilter>({ targetId })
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
        eyebrow={
          targetId
            ? 'Chi tiết bài đăng · Kho nội dung'
            : n === undefined
              ? 'Mọi bài đăng'
              : `Mọi bài đăng · ${n} trang`
        }
        title={
          <>
            Hàng đợi<Accent>.</Accent>
          </>
        }
        actions={
          targetId ? (
            <PillLink to="/hang-doi">Xem tất cả bài</PillLink>
          ) : (
            <>
              <Dropdown
                trigger={['click']}
                menu={{
                  items: [
                    {
                      key: 'csv',
                      label: 'Xuất CSV',
                      extra: 'theo bộ lọc trạng thái, trang, nhóm',
                    },
                    {
                      key: 'backfill',
                      disabled: selectedIds.length === 0,
                      label:
                        selectedIds.length > 0
                          ? `Rải bù comment (${selectedIds.length} bài)`
                          : 'Rải bù comment',
                      extra:
                        selectedIds.length === 0
                          ? 'tích chọn bài trước'
                          : undefined,
                    },
                    {
                      key: 'cleanup',
                      label: 'Dọn file đã đăng',
                      disabled: cleanup.isPending,
                    },
                  ],
                  onClick: ({ key }) => {
                    if (key === 'csv') downloadTargetsCsv(filter)
                    else if (key === 'backfill') setBackfillOpen(true)
                    else if (key === 'cleanup') confirmCleanup()
                  },
                }}
              >
                <button type="button" style={outline}>
                  Công cụ{' '}
                  <DownOutlined style={{ fontSize: 12, marginLeft: 6 }} />
                </button>
              </Dropdown>
              <PillLink to="/soan-bai">+ Soạn bài</PillLink>
            </>
          )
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
