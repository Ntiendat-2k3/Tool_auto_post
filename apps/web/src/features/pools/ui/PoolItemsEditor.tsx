import { type PoolItemDto, renderSpintax } from '@tap/shared'
import { Input } from 'antd'
import { useMemo, useState } from 'react'
import {
  fieldLabelStyle,
  pillStyle,
  usePalette,
} from '../../../shared/ui/atoms/design'

const VARIANT_COUNT = 3

/** Mỗi dòng một mục: cắt khoảng trắng hai đầu, bỏ dòng trống. */
export function splitLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '')
}

function Variants({ text, seed }: { text: string; seed: number }) {
  const p = usePalette()
  // seed chỉ để buộc bốc lại các biến thể mới.
  // biome-ignore lint/correctness/useExhaustiveDependencies: seed là trigger chủ đích
  const samples = useMemo(
    () => Array.from({ length: VARIANT_COUNT }, () => renderSpintax(text)),
    [text, seed],
  )
  return (
    <ol
      aria-label="Biến thể"
      style={{
        margin: '10px 0 0',
        padding: '12px 16px 12px 34px',
        borderRadius: 8,
        background: p.card2,
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        fontSize: 14,
        lineHeight: 1.5,
        color: p.text2,
      }}
    >
      {samples.map((s, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: các biến thể có thể trùng nhau
        <li key={i} style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
          {s}
        </li>
      ))}
    </ol>
  )
}

export function PoolItemsEditor({
  items,
  onAdd,
  onRemove,
  adding = false,
  removingId = null,
}: {
  items: PoolItemDto[]
  /** Nhận các dòng đã làm sạch; xong (không lỗi) thì ô dán được xoá trắng. */
  onAdd: (texts: string[]) => unknown
  onRemove: (itemId: string) => void
  adding?: boolean
  removingId?: string | null
}) {
  const p = usePalette()
  const [draft, setDraft] = useState('')
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [seed, setSeed] = useState(0)
  const lines = splitLines(draft)

  const add = async () => {
    if (lines.length === 0) return
    try {
      await onAdd(lines)
      setDraft('')
    } catch {
      // Lỗi do nơi gọi hiển thị; giữ nguyên nội dung đã dán để thử lại.
    }
  }

  const smallBtn = {
    ...pillStyle(p, 'outline', 34),
    padding: '0 14px',
    fontSize: 13,
    fontFamily: 'inherit',
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <label htmlFor="pool-items-paste" style={fieldLabelStyle(p)}>
          Thêm mục
        </label>
        <Input.TextArea
          id="pool-items-paste"
          rows={5}
          value={draft}
          placeholder={
            'Dán nhiều dòng, mỗi dòng một mục\n{Chào|Xin chào} cả nhà'
          }
          onChange={(e) => setDraft(e.target.value)}
          style={{ padding: '12px 16px', fontSize: 15, lineHeight: 1.6 }}
        />
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            marginTop: 10,
            fontSize: 13,
            color: p.muted,
          }}
        >
          <span>
            Mỗi dòng một mục · dòng trống bị bỏ · hỗ trợ spintax{' '}
            <code style={{ color: p.amber }}>{'{a|b}'}</code>
          </span>
          <button
            type="button"
            disabled={lines.length === 0 || adding}
            onClick={add}
            style={{
              ...pillStyle(p, 'primary', 40),
              fontFamily: 'inherit',
              opacity: lines.length === 0 || adding ? 0.5 : 1,
              cursor: lines.length === 0 || adding ? 'not-allowed' : 'pointer',
            }}
          >
            {adding ? 'Đang thêm...' : `Thêm ${lines.length} mục`}
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div style={{ color: p.muted, fontSize: 14 }}>
          Kho chưa có mục nào. Khi kho trống, bài để trống ô này sẽ không bốc
          được nội dung.
        </div>
      ) : (
        <ul
          aria-label="Các mục trong kho"
          style={{ listStyle: 'none', margin: 0, padding: 0 }}
        >
          {items.map((it, i) => {
            const open = previewId === it.id
            return (
              <li
                key={it.id}
                style={{
                  padding: '14px 0',
                  borderTop: i === 0 ? 0 : `1px solid ${p.rowLine}`,
                }}
              >
                <div
                  style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}
                >
                  <span
                    style={{
                      flex: 'none',
                      minWidth: 24,
                      fontSize: 12,
                      fontWeight: 700,
                      color: p.dim,
                      paddingTop: 2,
                    }}
                  >
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: 15,
                      lineHeight: 1.5,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    }}
                  >
                    {it.text}
                  </span>
                  <div style={{ display: 'flex', gap: 6, flex: 'none' }}>
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => {
                        setSeed((n) => n + 1)
                        setPreviewId(open ? null : it.id)
                      }}
                      style={smallBtn}
                    >
                      {open ? 'Ẩn biến thể' : 'Xem biến thể'}
                    </button>
                    {open && (
                      <button
                        type="button"
                        onClick={() => setSeed((n) => n + 1)}
                        style={smallBtn}
                      >
                        Bốc lại
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={removingId === it.id}
                      onClick={() => onRemove(it.id)}
                      style={{ ...smallBtn, color: p.rose }}
                    >
                      {removingId === it.id ? 'Đang xoá...' : 'Xoá'}
                    </button>
                  </div>
                </div>
                {open && <Variants text={it.text} seed={seed} />}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
