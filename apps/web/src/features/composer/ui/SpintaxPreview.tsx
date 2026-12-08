import { ReloadOutlined } from '@ant-design/icons'
import { renderSpintax } from '@tap/shared'
import { Button } from 'antd'
import { useMemo, useState } from 'react'
import { PALETTE } from '../../../app/theme'
import { useThemeMode } from '../../../app/theme-mode'

export function SpintaxPreview({ content }: { content: string }) {
  const { mode } = useThemeMode()
  const p = PALETTE[mode]
  const [seed, setSeed] = useState(0)
  // seed chỉ để buộc render lại một biến thể ngẫu nhiên mới.
  // biome-ignore lint/correctness/useExhaustiveDependencies: seed là trigger chủ đích
  const sample = useMemo(() => renderSpintax(content), [content, seed])
  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 12,
        }}
      >
        <span
          style={{
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: '.12em',
            textTransform: 'uppercase',
            color: p.dim,
          }}
        >
          Biến thể mẫu
        </span>
        <Button
          shape="round"
          size="small"
          icon={<ReloadOutlined />}
          onClick={() => setSeed((s) => s + 1)}
        >
          Xem biến thể
        </Button>
      </div>
      <div
        style={{
          whiteSpace: 'pre-wrap',
          padding: 16,
          borderRadius: 8,
          background: p.chip,
          minHeight: 56,
          color: sample ? p.text : p.dim,
        }}
      >
        {sample || 'Nội dung sẽ hiện ở đây'}
      </div>
    </div>
  )
}
