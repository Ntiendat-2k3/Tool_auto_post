import { type LinkFormatRule, suggestLinkRuleFromUrl } from '@tap/shared'
import { Alert, Input, Switch } from 'antd'
import { useEffect, useState } from 'react'
import {
  fieldLabelStyle,
  panelStyle,
  pillStyle,
  SectionTitle,
  usePalette,
} from '../../../shared/ui/atoms/design'
import type { LinkFormatTestResult } from '../pools.api'

function cleanRules(rules: LinkFormatRule[]): LinkFormatRule[] {
  return rules
    .map((r) => ({
      domain: r.domain.trim(),
      prefix: r.prefix.trim(),
      includeSubdomains: Boolean(r.includeSubdomains),
    }))
    .filter((r) => r.domain !== '')
}

export function LinkFormatPanel({
  rules,
  loading = false,
  saving = false,
  testing = false,
  onSave,
  onTest,
}: {
  rules: LinkFormatRule[]
  loading?: boolean
  saving?: boolean
  testing?: boolean
  onSave: (rules: LinkFormatRule[]) => Promise<unknown>
  onTest: (
    text: string,
    rules?: LinkFormatRule[],
  ) => Promise<LinkFormatTestResult>
}) {
  const p = usePalette()
  const [draftRules, setDraftRules] = useState<LinkFormatRule[]>(rules)
  const [sampleUrl, setSampleUrl] = useState('')
  const [sampleError, setSampleError] = useState<string | null>(null)
  const [saveDone, setSaveDone] = useState<string | null>(null)
  const [testInput, setTestInput] = useState('')
  const [testResult, setTestResult] = useState<LinkFormatTestResult | null>(
    null,
  )

  useEffect(() => {
    setDraftRules(rules)
  }, [rules])

  const addFromSample = () => {
    setSampleError(null)
    setSaveDone(null)
    const suggested = suggestLinkRuleFromUrl(sampleUrl)
    if (!suggested) {
      setSampleError(
        'URL mẫu chưa hợp lệ. Hãy nhập đầy đủ dạng https://domain.com/duong-dan',
      )
      return
    }
    setDraftRules((prev) => [...prev, suggested])
    setSampleUrl('')
  }

  const addEmptyRow = () => {
    setSaveDone(null)
    setDraftRules((prev) => [
      ...prev,
      { domain: '', prefix: '', includeSubdomains: true },
    ])
  }

  const updateRow = (idx: number, patch: Partial<LinkFormatRule>) => {
    setSaveDone(null)
    setDraftRules((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)),
    )
  }

  const removeRow = (idx: number) => {
    setSaveDone(null)
    setDraftRules((prev) => prev.filter((_, i) => i !== idx))
  }

  const save = async () => {
    setSaveDone(null)
    const clean = cleanRules(draftRules)
    try {
      await onSave(clean)
      setSaveDone(`Đã lưu ${clean.length} quy tắc định dạng link.`)
    } catch {
      // Lỗi do nơi gọi hiển thị.
    }
  }

  const runTest = async () => {
    if (!testInput.trim()) return
    try {
      const res = await onTest(testInput, cleanRules(draftRules))
      setTestResult(res)
    } catch {
      // Lỗi do nơi gọi hiển thị.
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <section style={panelStyle(p)}>
        <SectionTitle>Định dạng link theo domain</SectionTitle>
        <p style={{ margin: '0 0 18px', fontSize: 14, color: p.muted }}>
          Khi nhập file từ thư mục, tên tệp bị Windows lược bỏ <code>:</code>,{' '}
          <code>/</code>, <code>?</code>. Khai báo domain và đoạn cố định để hệ
          thống tự dựng lại link chuẩn.
        </p>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            marginBottom: 18,
          }}
        >
          <label htmlFor="link-format-sample" style={fieldLabelStyle(p)}>
            Tách nhanh từ link mẫu
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Input
              id="link-format-sample"
              aria-label="Link mẫu"
              size="large"
              style={{ flex: '1 1 280px' }}
              value={sampleUrl}
              placeholder="https://phim.sbs/article/co-gai-nam-ay"
              onChange={(e) => {
                setSampleUrl(e.target.value)
                setSampleError(null)
              }}
              onPressEnter={addFromSample}
            />
            <button
              type="button"
              onClick={addFromSample}
              disabled={!sampleUrl.trim()}
              style={{
                ...pillStyle(p, 'primary', 40),
                fontFamily: 'inherit',
                opacity: !sampleUrl.trim() ? 0.5 : 1,
                cursor: !sampleUrl.trim() ? 'not-allowed' : 'pointer',
              }}
            >
              Thêm
            </button>
            <button
              type="button"
              onClick={addEmptyRow}
              style={{
                ...pillStyle(p, 'outline', 40),
                fontFamily: 'inherit',
              }}
            >
              + Thêm dòng trống
            </button>
          </div>
          {sampleError && <Alert type="warning" showIcon title={sampleError} />}
        </div>

        {loading ? (
          <div style={{ color: p.muted, fontSize: 14 }}>Đang tải...</div>
        ) : draftRules.length === 0 ? (
          <div
            style={{
              padding: 16,
              borderRadius: 8,
              background: p.card2,
              color: p.muted,
              fontSize: 14,
            }}
          >
            Chưa có quy tắc nào. Dán một link mẫu ở trên rồi bấm Thêm.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: 14,
              }}
            >
              <thead>
                <tr style={{ borderBottom: `1px solid ${p.rowLine}` }}>
                  <th
                    style={{
                      textAlign: 'left',
                      padding: '8px 8px 10px 0',
                      color: p.dim,
                      fontSize: 12,
                      textTransform: 'uppercase',
                    }}
                  >
                    Domain
                  </th>
                  <th
                    style={{
                      textAlign: 'left',
                      padding: '8px 8px 10px',
                      color: p.dim,
                      fontSize: 12,
                      textTransform: 'uppercase',
                    }}
                  >
                    Đoạn cố định
                  </th>
                  <th
                    style={{
                      textAlign: 'left',
                      padding: '8px 8px 10px',
                      color: p.dim,
                      fontSize: 12,
                      textTransform: 'uppercase',
                    }}
                  >
                    Cả subdomain
                  </th>
                  <th style={{ padding: '8px 0 10px 8px', width: 70 }} />
                </tr>
              </thead>
              <tbody>
                {draftRules.map((rule, idx) => (
                  <tr
                    // biome-ignore lint/suspicious/noArrayIndexKey: danh sách chỉnh sửa tại chỗ theo vị trí dòng
                    key={idx}
                    style={{ borderBottom: `1px solid ${p.rowLine}` }}
                  >
                    <td style={{ padding: '10px 8px 10px 0' }}>
                      <Input
                        aria-label={`Domain dòng ${idx + 1}`}
                        value={rule.domain}
                        placeholder="phim.sbs"
                        onChange={(e) =>
                          updateRow(idx, { domain: e.target.value })
                        }
                      />
                    </td>
                    <td style={{ padding: '10px 8px' }}>
                      <Input
                        aria-label={`Đoạn cố định dòng ${idx + 1}`}
                        value={rule.prefix}
                        placeholder="article hoặc watch?v="
                        onChange={(e) =>
                          updateRow(idx, { prefix: e.target.value })
                        }
                      />
                    </td>
                    <td style={{ padding: '10px 8px' }}>
                      <Switch
                        aria-label={`Cả subdomain dòng ${idx + 1}`}
                        checked={rule.includeSubdomains}
                        onChange={(checked) =>
                          updateRow(idx, { includeSubdomains: checked })
                        }
                      />
                    </td>
                    <td
                      style={{ padding: '10px 0 10px 8px', textAlign: 'right' }}
                    >
                      <button
                        type="button"
                        onClick={() => removeRow(idx)}
                        style={{
                          padding: 0,
                          border: 0,
                          background: 'transparent',
                          color: p.rose,
                          fontFamily: 'inherit',
                          fontSize: 13,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Xoá
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginTop: 18,
          }}
        >
          <span style={{ fontSize: 13, color: p.muted }}>
            Hiện có {cleanRules(draftRules).length} quy tắc hợp lệ.
          </span>
          <button
            type="button"
            disabled={saving}
            onClick={save}
            style={{
              ...pillStyle(p, 'primary', 42),
              fontFamily: 'inherit',
              opacity: saving ? 0.6 : 1,
            }}
          >
            {saving ? 'Đang lưu...' : 'Lưu quy tắc'}
          </button>
        </div>

        {saveDone && (
          <Alert
            style={{ marginTop: 12 }}
            type="success"
            showIcon
            title={saveDone}
          />
        )}
      </section>

      <section style={panelStyle(p)}>
        <SectionTitle>Thử ngay trên tên tệp mẫu</SectionTitle>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Input
            aria-label="Tên tệp thử"
            size="large"
            style={{ flex: '1 1 280px' }}
            value={testInput}
            placeholder="httpsphim.sbsarticleco-gai-nam-ay.mp4"
            onChange={(e) => setTestInput(e.target.value)}
            onPressEnter={runTest}
          />
          <button
            type="button"
            disabled={testing || !testInput.trim()}
            onClick={runTest}
            style={{
              ...pillStyle(p, 'outline', 40),
              fontFamily: 'inherit',
              opacity: testing || !testInput.trim() ? 0.5 : 1,
            }}
          >
            {testing ? 'Đang thử...' : 'Thử ngay'}
          </button>
        </div>

        {testResult && (
          <div
            style={{
              marginTop: 14,
              padding: 14,
              borderRadius: 8,
              background: p.card2,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ fontSize: 12, color: p.dim, fontWeight: 700 }}>
              Kết quả khôi phục
            </div>
            <div
              style={{
                fontSize: 15,
                fontWeight: 600,
                color: p.mint,
                wordBreak: 'break-all',
              }}
            >
              {testResult.restored}
            </div>
            {testResult.suggested && (
              <div style={{ fontSize: 12, color: p.muted }}>
                Gợi ý tách từ URL mẫu: domain{' '}
                <code>{testResult.suggested.domain}</code>, prefix{' '}
                <code>{testResult.suggested.prefix || '(trống)'}</code>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
