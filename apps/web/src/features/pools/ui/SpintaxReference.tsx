import { EMOJI_SETS, type EmojiSetKey, renderSpintax } from '@tap/shared'
import { Input } from 'antd'
import { useState } from 'react'
import {
  fieldLabelStyle,
  panelStyle,
  pillStyle,
  SectionTitle,
  usePalette,
} from '../../../shared/ui/atoms/design'

const EMOJI_SET_LABELS: Record<EmojiSetKey, string> = {
  r0: 'Lấp lánh & lễ hội',
  r1: 'Cảm xúc vui vẻ',
  r2: 'Trái tim',
  r3: 'Cử chỉ tay',
  r4: 'Hoa lá & thiên nhiên',
  r5: 'Đồ ăn & thức uống',
  r6: 'Thời tiết',
  r7: 'Thú cưng & động vật',
  r8: 'Thông báo & nổi bật',
}

const REFERENCE_ROWS: { token: string; desc: string; example: string }[] = [
  {
    token: '{a|b|c}',
    desc: 'Chọn ngẫu nhiên 1 nhánh (hỗ trợ lồng nhau)',
    example: '{Chào {bạn|anh|chị}|Hi} cả nhà',
  },
  {
    token: '{caption}',
    desc: 'Chèn phần chữ caption gốc (đã cắt #hashtag), dùng cho comment',
    example: 'Xem thêm {caption} nhé!',
  },
  {
    token: '{link}',
    desc: 'Bốc 1 link từ Link Pool đi kèm (chỉ tiêu thụ lượt khi có {link})',
    example: 'Link chi tiết: {link}',
  },
  {
    token: '[r]',
    desc: 'Chọn ngẫu nhiên 1 emoji từ toàn bộ 9 bộ',
    example: '[r] Tin mới hôm nay',
  },
  {
    token: '[n]',
    desc: 'Chữ số ngẫu nhiên từ 0 đến 9',
    example: 'Mã #[n][n][n]',
  },
  {
    token: '[w]',
    desc: 'Chữ cái thường ngẫu nhiên từ a đến z',
    example: 'Loại [w]',
  },
  {
    token: '[d]',
    desc: 'Ngày hiện tại DD/MM/YYYY (múi giờ Asia/Ho_Chi_Minh)',
    example: 'Cập nhật ngày [d]',
  },
  {
    token: '[t]',
    desc: 'Giờ hiện tại HH:mm:ss (múi giờ Asia/Ho_Chi_Minh)',
    example: 'Lúc [t]',
  },
  {
    token: '\\[r]',
    desc: 'Escape để giữ nguyên ký tự đặc biệt [, {, }, |',
    example: '\\[r] hoặc \\{giữ nguyên\\}',
  },
]

export function SpintaxReference({
  onPreview,
  previewing = false,
}: {
  onPreview?: (input: {
    text: string
    count?: number
    caption?: string
    link?: string
  }) => Promise<string[]>
  previewing?: boolean
}) {
  const p = usePalette()
  const [text, setText] = useState('{Chào|Xin chào} cả nhà [r0] — ngày [d]')
  const [caption, setCaption] = useState('')
  const [link, setLink] = useState('')
  const [variants, setVariants] = useState<string[]>([])

  const runPreview = async () => {
    if (!text.trim()) return
    const cap = caption.trim() ? caption : undefined
    const lnk = link.trim() ? link : undefined
    if (onPreview) {
      try {
        const res = await onPreview({
          text,
          count: 5,
          caption: cap,
          link: lnk,
        })
        setVariants(res)
      } catch {
        // Lỗi do nơi gọi hiển thị.
      }
      return
    }
    const now = new Date()
    setVariants(
      Array.from({ length: 5 }, () =>
        renderSpintax(text, Math.random, { now, caption: cap, link: lnk }),
      ),
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <section style={panelStyle(p)}>
        <SectionTitle>Thử nhanh 5 biến thể Spintax</SectionTitle>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label htmlFor="spintax-test-input" style={fieldLabelStyle(p)}>
              Mẫu thử Spintax
            </label>
            <Input.TextArea
              id="spintax-test-input"
              aria-label="Mẫu thử Spintax"
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ flex: '1 1 240px' }}>
              <label
                htmlFor="spintax-sample-caption"
                style={fieldLabelStyle(p)}
              >
                Caption mẫu (tuỳ chọn)
              </label>
              <Input
                id="spintax-sample-caption"
                aria-label="Caption mẫu (tuỳ chọn)"
                value={caption}
                placeholder="Dùng để thử placeholder {caption}"
                onChange={(e) => setCaption(e.target.value)}
              />
            </div>
            <div style={{ flex: '1 1 240px' }}>
              <label htmlFor="spintax-sample-link" style={fieldLabelStyle(p)}>
                Link mẫu (tuỳ chọn)
              </label>
              <Input
                id="spintax-sample-link"
                aria-label="Link mẫu (tuỳ chọn)"
                value={link}
                placeholder="Dùng để thử placeholder {link}"
                onChange={(e) => setLink(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              disabled={previewing || !text.trim()}
              onClick={runPreview}
              style={{
                ...pillStyle(p, 'primary', 40),
                fontFamily: 'inherit',
                opacity: previewing || !text.trim() ? 0.5 : 1,
              }}
            >
              {previewing ? 'Đang tạo...' : 'Thử 5 biến thể'}
            </button>
          </div>

          {variants.length > 0 && (
            <ol
              aria-label="5 kết quả ngẫu nhiên"
              style={{
                margin: 0,
                padding: '14px 18px 14px 36px',
                borderRadius: 8,
                background: p.card2,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                fontSize: 14,
              }}
            >
              {variants.map((v, i) => (
                <li
                  // biome-ignore lint/suspicious/noArrayIndexKey: kết quả ngẫu nhiên có thể trùng nhau
                  key={i}
                  style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
                >
                  {v}
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>

      <section style={panelStyle(p)}>
        <SectionTitle>Bảng tra cứu Spintax & Token</SectionTitle>
        <div style={{ overflowX: 'auto' }}>
          <table
            style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}
          >
            <thead>
              <tr style={{ borderBottom: `1px solid ${p.rowLine}` }}>
                <th
                  style={{
                    textAlign: 'left',
                    padding: '8px 12px 10px 0',
                    color: p.dim,
                    fontSize: 12,
                    textTransform: 'uppercase',
                  }}
                >
                  Cú pháp
                </th>
                <th
                  style={{
                    textAlign: 'left',
                    padding: '8px 12px 10px',
                    color: p.dim,
                    fontSize: 12,
                    textTransform: 'uppercase',
                  }}
                >
                  Ý nghĩa
                </th>
                <th
                  style={{
                    textAlign: 'left',
                    padding: '8px 0 10px 12px',
                    color: p.dim,
                    fontSize: 12,
                    textTransform: 'uppercase',
                  }}
                >
                  Ví dụ
                </th>
              </tr>
            </thead>
            <tbody>
              {REFERENCE_ROWS.map((row) => (
                <tr
                  key={row.token}
                  style={{ borderBottom: `1px solid ${p.rowLine}` }}
                >
                  <td style={{ padding: '10px 12px 10px 0' }}>
                    <code style={{ color: p.amber, fontWeight: 700 }}>
                      {row.token}
                    </code>
                  </td>
                  <td style={{ padding: '10px 12px', color: p.text2 }}>
                    {row.desc}
                  </td>
                  <td style={{ padding: '10px 0 10px 12px', color: p.muted }}>
                    <code>{row.example}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div style={{ marginTop: 20 }}>
          <div style={fieldLabelStyle(p)}>9 bộ Emoji [r0] .. [r8]</div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
              gap: 10,
            }}
          >
            {(Object.keys(EMOJI_SETS) as EmojiSetKey[]).map((key) => (
              <div
                key={key}
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: p.card2,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <code style={{ color: p.amber, fontWeight: 700 }}>
                    {`[${key}]`}
                  </code>
                  <span style={{ fontSize: 12, color: p.muted }}>
                    {EMOJI_SET_LABELS[key]}
                  </span>
                </div>
                <div style={{ fontSize: 16, letterSpacing: 2 }}>
                  {EMOJI_SETS[key].join(' ')}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}
