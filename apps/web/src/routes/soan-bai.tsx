import { useQueries } from '@tanstack/react-query'
import {
  createFileRoute,
  useBlocker,
  useNavigate,
} from '@tanstack/react-router'
import { Alert, Button, message } from 'antd'
import { useState } from 'react'
import {
  createPost,
  previewPost,
  uploadMedia,
} from '../features/composer/composer.api'
import { ComposerForm } from '../features/composer/ui/ComposerForm'
import { VideoAiBatch } from '../features/composer/ui/VideoAiBatch'
import { usePages } from '../features/pages/use-pages'
import { fetchPoolSummary, poolSummaryKey } from '../features/pools/pools.api'
import { PoolDrawer } from '../features/pools/ui/PoolDrawer'
import { SpacingInline } from '../features/settings/ui/InlineSettings'
import { Accent, PageHeader } from '../shared/ui/atoms/design'

export const Route = createFileRoute('/soan-bai')({
  component: ComposePage,
})

function ComposePage() {
  const [videoMode, setVideoMode] = useState(false)
  const [hasPending, setHasPending] = useState(false)
  const [captionPools, setCaptionPools] = useState(false)
  useBlocker({
    disabled: !hasPending,
    enableBeforeUnload: hasPending,
    shouldBlockFn: () =>
      !window.confirm(
        'Rời trang sẽ dừng xử lý sau bước hiện tại và mất bản nháp Video AI. Bài đã lên lịch vẫn được giữ. Tiếp tục?',
      ),
  })
  const pages = usePages()
  const navigate = useNavigate()
  // Kho hiệu lực của từng trang đang hoạt động, cho ghi chú "Để trống sẽ bốc từ kho".
  const active = (pages.data ?? []).filter((x) => x.status === 'active')
  const summaries = useQueries({
    queries: active.map((x) => ({
      queryKey: poolSummaryKey(x.id),
      queryFn: () => fetchPoolSummary(x.id),
    })),
  })
  const poolSummaries = Object.fromEntries(
    active.map((x, i) => [x.id, summaries[i]?.data]),
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
      <PoolDrawer
        title="Kho caption"
        kinds={['caption']}
        showAssign
        open={captionPools}
        onClose={() => setCaptionPools(false)}
      />
      <PageHeader
        size={52}
        actions={
          <Button shape="round" onClick={() => setCaptionPools(true)}>
            Kho caption
          </Button>
        }
        eyebrow="Soạn bài mới"
        title={
          videoMode ? (
            <>
              Mỗi video, <Accent>một caption.</Accent>
            </>
          ) : (
            <>
              Một bài, <Accent>nhiều trang</Accent>, mỗi trang một giọng.
            </>
          )
        }
      />
      {pages.isError && (
        <Alert type="error" showIcon message="Không tải được danh sách trang" />
      )}
      <div style={{ display: 'flex', gap: 10 }}>
        <Button
          type={videoMode ? 'default' : 'primary'}
          aria-pressed={!videoMode}
          onClick={() => setVideoMode(false)}
        >
          Soạn một bài
        </Button>
        <Button
          type={videoMode ? 'primary' : 'default'}
          aria-pressed={videoMode}
          onClick={() => setVideoMode(true)}
        >
          Video AI
        </Button>
      </div>
      <div hidden={!videoMode}>
        <VideoAiBatch
          pages={pages.data ?? []}
          onPendingChange={setHasPending}
        />
      </div>
      <div hidden={videoMode}>
        <ComposerForm
          pages={pages.data ?? []}
          poolSummaries={poolSummaries}
          spacingControl={(onChanged) => (
            <SpacingInline onChanged={onChanged} />
          )}
          onUpload={uploadMedia}
          onPreview={previewPost}
          onConfirm={async (body) => {
            await createPost(body)
            message.success('Đã tạo bài đăng')
            await navigate({ to: '/hang-doi' })
          }}
        />
      </div>
    </div>
  )
}
