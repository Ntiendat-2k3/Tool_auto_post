import { renderSpintax } from '@tap/shared'
import { useMemo } from 'react'
import { panelStyle, usePalette } from '../../../shared/ui/atoms/design'

export function SpintaxPreview({
  content,
  seed,
  pageName,
}: {
  content: string
  seed: number
  pageName?: string
}) {
  const p = usePalette()
  // seed chỉ để buộc render lại một biến thể ngẫu nhiên mới.
  // biome-ignore lint/correctness/useExhaustiveDependencies: seed là trigger chủ đích
  const sample = useMemo(() => renderSpintax(content), [content, seed])
  const text = sample || 'Nội dung sẽ hiện ở đây'
  return (
    <section
      aria-label="Biến thể mẫu"
      style={{
        ...panelStyle(p, 24),
        display: 'flex',
        gap: 18,
        flexWrap: 'wrap',
      }}
    >
      <div
        aria-hidden="true"
        style={{
          width: 150,
          height: 266,
          flex: 'none',
          borderRadius: 8,
          background: p.chip,
          boxSizing: 'border-box',
          padding: 14,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-end',
          gap: 6,
          overflow: 'hidden',
        }}
      >
        <div style={{ fontSize: 11, fontWeight: 700 }}>
          {pageName ?? 'Tên trang'}
        </div>
        <div
          style={{
            fontSize: 11,
            lineHeight: 1.45,
            color: p.text2,
            display: '-webkit-box',
            WebkitLineClamp: 6,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {text}
        </div>
      </div>
      <div
        style={{
          flex: '1 1 140px',
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <div
          style={{
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: '.12em',
            textTransform: 'uppercase',
            color: p.dim,
          }}
        >
          Xem trước
        </div>
        <div
          style={{
            fontSize: 18,
            fontWeight: 700,
            lineHeight: 1.35,
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            color: sample ? p.text : p.dim,
          }}
        >
          {text}
        </div>
        <div style={{ fontSize: 13, color: p.muted }}>
          Một biến thể ngẫu nhiên · mỗi trang được bốc một biến thể khác nhau.
        </div>
      </div>
    </section>
  )
}
