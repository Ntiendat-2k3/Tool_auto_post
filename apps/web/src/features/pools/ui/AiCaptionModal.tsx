import {
  BIO_MAX_LENGTH,
  CAPTION_TEXT_CASES,
  type CaptionTextCase,
  type GeneratedCaptionCandidate,
  hasSpintaxSyntax,
  type PoolStrategy,
} from '@tap/shared'
import {
  Alert,
  Button,
  Checkbox,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Tag,
} from 'antd'
import { useState } from 'react'
import { useCaptionAiStatus } from '../../settings/settings.api'
import { generateCaptions, type ImportPoolItemsInput } from '../pools.api'

type Row = GeneratedCaptionCandidate & { id: number; selected: boolean }
export function AiCaptionModal({
  poolId,
  kind,
  strategy,
  onAdd,
  onImport,
  onClose,
}: {
  poolId: string
  kind: 'caption' | 'comment' | 'bio'
  strategy: PoolStrategy
  onAdd: (texts: string[]) => unknown
  onImport?: (input: ImportPoolItemsInput) => unknown
  onClose: () => void
}) {
  const status = useCaptionAiStatus()
  const [prompt, setPrompt] = useState('')
  const [sample, setSample] = useState('')
  const [textCase, setTextCase] = useState<CaptionTextCase>('preserve')
  const [count, setCount] = useState<number | null>(20)
  const [generateHashtags, setHashtags] = useState(false)
  const [allowSpintax, setSpintax] = useState(false)
  const [rows, setRows] = useState<Row[]>([])
  const [nextSeq, setNextSeq] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const bio = kind === 'bio'
  const sequential = !bio && strategy === 'sequential'
  const tooLong = (text: string) => bio && text.length > BIO_MAX_LENGTH
  const invalid = (row: Row) =>
    !row.text.trim() || tooLong(row.text) || (bio && row.overLimit)
  const texts = rows
    .filter((row) => row.selected && !invalid(row))
    .map((row) => row.text.trim())
  async function generate() {
    if (!count) return
    setBusy(true)
    setError('')
    try {
      const result = await generateCaptions({
        poolId,
        prompt,
        sample,
        textCase,
        count,
        generateHashtags,
        allowSpintax,
      })
      setNextSeq(result.nextSeq)
      setRows(
        result.candidates.map((c, id) => ({
          ...c,
          id,
          selected:
            !c.duplicateRisk &&
            !c.overLimit &&
            !tooLong(c.text) &&
            !!c.text.trim(),
        })),
      )
      if (!result.candidates.length) setError('Gemini không trả về nội dung.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không tạo được nội dung.')
    } finally {
      setBusy(false)
    }
  }
  async function save() {
    if (!texts.length || busy) return
    setBusy(true)
    setError('')
    try {
      if (sequential) {
        if (!onImport || nextSeq === null)
          throw new Error('Không xác định được STT tiếp theo.')
        await onImport({
          mode: 'append',
          items: texts.map((text, i) => ({ seq: nextSeq + i, text })),
        })
      } else await onAdd(texts)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không lưu được nội dung.')
    } finally {
      setBusy(false)
    }
  }
  function update(id: number, patch: Partial<Row>) {
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    )
  }
  return (
    <Modal
      open
      title="AI viết nội dung"
      onCancel={() => {
        if (!busy) onClose()
      }}
      footer={null}
    >
      {status.isError ? (
        <Alert type="error" title="Không kiểm tra được Gemini" />
      ) : !status.data ? (
        'Đang kiểm tra Gemini…'
      ) : !status.data.ready ? (
        <Alert
          type="warning"
          title={
            <>
              Nhập khóa Gemini trong <a href="/cai-dat">Cài đặt</a>.
            </>
          }
        />
      ) : (
        <Space orientation="vertical" style={{ width: '100%' }}>
          <Input.TextArea
            aria-label="Yêu cầu"
            placeholder="Mô tả nội dung cần viết"
            maxLength={1000}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
          <Input.TextArea
            aria-label="Mẫu"
            placeholder="Nội dung mẫu (tùy chọn)"
            maxLength={600}
            value={sample}
            onChange={(e) => setSample(e.target.value)}
          />
          <Space wrap>
            Kiểu chữ
            <Select
              aria-label="Kiểu chữ"
              style={{ width: 120 }}
              options={CAPTION_TEXT_CASES.map((value) => ({
                value,
                label: value === 'preserve' ? 'Giữ nguyên' : value,
              }))}
              value={textCase}
              onChange={setTextCase}
            />
            Số lượng
            <InputNumber
              aria-label="Số lượng"
              min={1}
              max={100}
              precision={0}
              value={count}
              onChange={setCount}
            />
          </Space>
          <Space>
            <Checkbox
              checked={generateHashtags}
              onChange={(e) => setHashtags(e.target.checked)}
            >
              Hashtag
            </Checkbox>
            <Checkbox
              checked={allowSpintax}
              onChange={(e) => setSpintax(e.target.checked)}
            >
              Spintax
            </Checkbox>
          </Space>
          <Button
            onClick={generate}
            disabled={
              busy || !prompt.trim() || !count || count < 1 || count > 100
            }
          >
            Tạo nội dung
          </Button>
          {rows.map((row) => (
            <div key={row.id}>
              <Checkbox
                aria-label={`Chọn mục ${row.id + 1}`}
                disabled={busy || invalid(row)}
                checked={row.selected && !invalid(row)}
                onChange={(e) => update(row.id, { selected: e.target.checked })}
              >
                Mục {row.id + 1}
              </Checkbox>
              {row.duplicateRisk && <Tag color="orange">Trùng lặp</Tag>}
              {row.hasSpintax && <Tag>Có Spintax</Tag>}
              {bio && (
                <>
                  {row.text.length}/{BIO_MAX_LENGTH}{' '}
                  {(row.overLimit || tooLong(row.text)) && (
                    <Tag color="red">Quá 255 ký tự</Tag>
                  )}
                </>
              )}
              <Input.TextArea
                disabled={busy}
                aria-label={`Nội dung ${row.id + 1}`}
                value={row.text}
                onChange={(e) => {
                  const text = e.target.value
                  update(row.id, {
                    text,
                    overLimit: tooLong(text),
                    hasSpintax: hasSpintaxSyntax(text),
                    selected: row.selected && !!text.trim() && !tooLong(text),
                  })
                }}
              />
            </div>
          ))}
          {error && <Alert type="error" title={error} />}
          <Button
            type="primary"
            disabled={busy || !texts.length}
            onClick={save}
          >
            Lưu vào kho
          </Button>{' '}
          Đã chọn {texts.length}
        </Space>
      )}
    </Modal>
  )
}
