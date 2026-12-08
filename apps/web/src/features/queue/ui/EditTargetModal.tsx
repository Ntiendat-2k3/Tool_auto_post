import type { TargetDto } from '@tap/shared'
import { Alert, Button, Input, Modal } from 'antd'
import { useState } from 'react'
import { fetchVariant } from '../queue.api'

export function EditTargetModal({
  target,
  busy,
  onClose,
  onSave,
}: {
  target: TargetDto
  busy?: boolean
  onClose: () => void
  onSave: (v: {
    renderedContent: string
    renderedComment: string | null
  }) => void
}) {
  const [content, setContent] = useState(target.renderedContent)
  const [comment, setComment] = useState(target.renderedComment ?? '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function reroll() {
    setLoading(true)
    setError(null)
    try {
      const v = await fetchVariant(target.id)
      setContent(v.renderedContent)
      setComment(v.renderedComment ?? '')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không lấy được biến thể')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal
      open
      title={`Sửa bài - ${target.pageName}`}
      okText="Lưu"
      cancelText="Đóng"
      okButtonProps={{ shape: 'round', loading: busy }}
      cancelButtonProps={{ shape: 'round' }}
      onCancel={onClose}
      onOk={() =>
        onSave({
          renderedContent: content,
          renderedComment: comment.trim() === '' ? null : comment,
        })
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {error && <Alert type="error" showIcon message={error} />}
        <Input.TextArea
          aria-label="Nội dung"
          rows={6}
          value={content}
          onChange={(e) => setContent(e.target.value)}
        />
        <Input.TextArea
          aria-label="Bình luận đầu tiên"
          rows={3}
          placeholder="Bình luận đầu tiên (không bắt buộc)"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
        <div>
          <Button shape="round" loading={loading} onClick={() => void reroll()}>
            Chọn lại biến thể
          </Button>
        </div>
      </div>
    </Modal>
  )
}
