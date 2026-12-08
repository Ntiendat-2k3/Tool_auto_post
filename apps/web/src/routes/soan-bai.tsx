import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Alert, message } from 'antd'
import { PALETTE } from '../app/theme'
import { useThemeMode } from '../app/theme-mode'
import {
  createPost,
  previewPost,
  uploadMedia,
} from '../features/composer/composer.api'
import { ComposerForm } from '../features/composer/ui/ComposerForm'
import { usePages } from '../features/pages/use-pages'

export const Route = createFileRoute('/soan-bai')({
  component: ComposePage,
})

function ComposePage() {
  const { mode } = useThemeMode()
  const p = PALETTE[mode]
  const pages = usePages()
  const navigate = useNavigate()

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <h1
        style={{
          margin: 0,
          fontSize: 48,
          lineHeight: 1,
          letterSpacing: '-0.04em',
          fontWeight: 800,
        }}
      >
        Soạn bài<span style={{ color: p.accentText }}>.</span>
      </h1>
      {pages.isError && (
        <Alert type="error" showIcon message="Không tải được danh sách trang" />
      )}
      <ComposerForm
        pages={pages.data ?? []}
        onUpload={uploadMedia}
        onPreview={previewPost}
        onConfirm={async (body) => {
          await createPost(body)
          message.success('Đã tạo bài đăng')
          // Task 15 sẽ chuyển sang /hang-doi khi route đó tồn tại.
          await navigate({ to: '/' })
        }}
      />
    </div>
  )
}
