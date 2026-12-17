import {
  type AddImagePoolItemsBody,
  BIO_MAX_LENGTH,
  isValidHttpUrl,
  type PoolDto,
  type PoolItemDto,
  type PoolKind,
  type PoolStrategy,
  parsePoolBlocks,
  parseSequentialImport,
  renderSpintax,
} from '@tap/shared'
import { Alert, Input, Popconfirm, Select } from 'antd'
import { type ChangeEvent, useMemo, useState } from 'react'
import {
  fieldLabelStyle,
  pillStyle,
  Segmented,
  Tag,
  usePalette,
} from '../../../shared/ui/atoms/design'
import type { ImportPoolItemsInput } from '../pools.api'
import { AiCaptionModal } from './AiCaptionModal'
import { CommentImageItemsEditor } from './CommentImageItemsEditor'

const VARIANT_COUNT = 3
const NONE = '__none__'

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

async function readTextFile(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text()
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(file)
  })
}

export function PoolItemsEditor({
  items,
  kind = 'caption',
  strategy = 'random',
  poolId,
  linkedLinkPoolId = null,
  linkPools = [],
  linkablePools = [],
  onLinkPoolChange,
  onAdd,
  onReplace,
  onImport,
  uploadImage,
  onAddImageItems,
  onClear,
  onRemove,
  adding = false,
  addingImages = false,
  replacing = false,
  importing = false,
  clearing = false,
  linking = false,
  removingId = null,
}: {
  items: PoolItemDto[]
  kind?: PoolKind
  strategy?: PoolStrategy
  poolId?: string
  linkedLinkPoolId?: string | null
  /** Danh sách kho link để gắn vào kho caption / comment đang xem. */
  linkPools?: PoolDto[]
  /** Danh sách kho caption / comment để gắn vào kho link đang xem. */
  linkablePools?: PoolDto[]
  onLinkPoolChange?: (
    targetPoolId: string,
    linkPoolId: string | null,
  ) => unknown
  /** Nhận các block đã làm sạch; xong (không lỗi) thì ô dán được xoá trắng. */
  onAdd: (texts: string[]) => unknown
  onReplace?: (texts: string[]) => unknown
  onImport?: (input: ImportPoolItemsInput) => unknown
  uploadImage?: (file: File) => Promise<{ id: string }>
  onAddImageItems?: (items: AddImagePoolItemsBody['items']) => Promise<unknown>
  onClear?: () => unknown
  onRemove: (itemId: string) => unknown
  adding?: boolean
  addingImages?: boolean
  replacing?: boolean
  importing?: boolean
  clearing?: boolean
  linking?: boolean
  removingId?: string | null
}) {
  const p = usePalette()
  const [draft, setDraft] = useState('')
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [seed, setSeed] = useState(0)

  const [importRaw, setImportRaw] = useState('')
  const [importFormat, setImportFormat] = useState<'txt' | 'csv'>('txt')
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append')
  const [importFileName, setImportFileName] = useState<string | null>(null)
  const [importSummary, setImportSummary] = useState<string | null>(null)
  const [importReadError, setImportReadError] = useState<string | null>(null)

  const blocks = useMemo(() => parsePoolBlocks(draft), [draft])
  const invalidDraftUrls = useMemo(
    () => (kind === 'link' ? blocks.filter((b) => !isValidHttpUrl(b)) : []),
    [kind, blocks],
  )
  const parsedImport = useMemo(() => {
    if (!importRaw.trim()) return null
    return parseSequentialImport(importRaw, importFormat)
  }, [importRaw, importFormat])
  const canImport = Boolean(parsedImport?.ok && parsedImport.items.length > 0)

  const [ai, setAi] = useState(false)
  const over = kind === 'bio' && blocks.some((b) => b.length > BIO_MAX_LENGTH)
  const busy = adding || replacing || importing || clearing

  const add = async () => {
    if (over || blocks.length === 0) return
    try {
      await onAdd(blocks)
      setDraft('')
    } catch {
      // Lỗi do nơi gọi hiển thị; giữ nguyên nội dung đã dán để thử lại.
    }
  }

  const replace = async () => {
    if (!onReplace || over || blocks.length === 0) return
    try {
      await onReplace(blocks)
      setDraft('')
    } catch {
      // Lỗi do nơi gọi hiển thị.
    }
  }

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget
    const file = input.files?.[0]
    if (!file) return
    setImportReadError(null)
    try {
      const text = await readTextFile(file)
      setImportFileName(file.name)
      setImportFormat(file.name.toLowerCase().endsWith('.csv') ? 'csv' : 'txt')
      setImportRaw(text)
      setImportSummary(null)
    } catch (err) {
      setImportReadError(
        err instanceof Error && err.message
          ? `Không đọc được tệp: ${err.message}`
          : 'Không đọc được tệp đã chọn.',
      )
    } finally {
      input.value = ''
    }
  }

  const updateLinkPool = async (
    targetPoolId: string,
    nextLinkPoolId: string | null,
  ) => {
    if (!onLinkPoolChange) return
    try {
      await onLinkPoolChange(targetPoolId, nextLinkPoolId)
    } catch {
      // React Query mutation error state already handled by page Alert.
    }
  }

  const submitImport = async () => {
    if (!onImport || !canImport) return
    setImportReadError(null)
    try {
      const res = await onImport({
        rawText: importRaw,
        format: importFormat,
        mode: importMode,
      })
      if (
        res &&
        typeof res === 'object' &&
        'added' in res &&
        'updated' in res &&
        'total' in res
      ) {
        const r = res as { added: number; updated: number; total: number }
        setImportSummary(
          `Đã import: thêm ${r.added}, cập nhật ${r.updated}, tổng ${r.total} mục.`,
        )
      }
      setImportRaw('')
      setImportFileName(null)
    } catch {
      // Lỗi do nơi gọi hiển thị.
    }
  }

  const smallBtn = {
    ...pillStyle(p, 'outline', 34),
    padding: '0 14px',
    fontSize: 13,
    fontFamily: 'inherit',
  }

  const linkedTargetIds = useMemo(
    () =>
      poolId
        ? linkablePools
            .filter((x) => x.linkedLinkPoolId === poolId)
            .map((x) => x.id)
        : [],
    [linkablePools, poolId],
  )

  if (kind === 'comment_image') {
    return (
      <CommentImageItemsEditor
        items={items}
        strategy={strategy}
        uploadImage={uploadImage}
        onAddImageItems={onAddImageItems}
        onClear={onClear}
        onRemove={onRemove}
        addingImages={addingImages}
        clearing={clearing}
        removingId={removingId}
      />
    )
  }

  const isTextPool = kind === 'caption' || kind === 'comment'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {kind !== 'link' && poolId && (
        <>
          <button
            type="button"
            style={pillStyle(p, 'outline', 40)}
            disabled={busy}
            onClick={() => setAi(true)}
          >
            AI viết nội dung
          </button>
          {ai && (
            <AiCaptionModal
              poolId={poolId}
              existingItems={items}
              kind={kind}
              strategy={strategy}
              onAdd={onAdd}
              onImport={onImport}
              onClose={() => setAi(false)}
            />
          )}
        </>
      )}
      {isTextPool && onLinkPoolChange && poolId !== undefined && (
        <div
          style={{
            padding: '12px 14px',
            borderRadius: 8,
            background: p.card2,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: p.text }}>
              Link Pool đi kèm
            </span>
            <span style={{ fontSize: 12, color: p.muted }}>
              {kind === 'caption'
                ? 'Tự chèn 1 link vào {link} hoặc cuối caption trước #hashtag.'
                : 'Dùng khi comment có placeholder {link}.'}
            </span>
          </div>
          <Select
            aria-label="Link Pool đi kèm"
            disabled={linking}
            value={linkedLinkPoolId ?? NONE}
            style={{ minWidth: 220 }}
            onChange={(val: string) =>
              void updateLinkPool(poolId, val === NONE ? null : val)
            }
            options={[
              { value: NONE, label: 'Không gắn Link Pool' },
              ...linkPools.map((lp) => ({
                value: lp.id,
                label: `${lp.name} (${lp.itemCount} mục)`,
              })),
            ]}
          />
        </div>
      )}

      {kind === 'link' && onLinkPoolChange && poolId && (
        <div
          style={{
            padding: '12px 14px',
            borderRadius: 8,
            background: p.card2,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <span style={{ fontSize: 13, fontWeight: 700, color: p.text }}>
            Gắn cho các kho Caption / Comment
          </span>
          <Select
            aria-label="Gắn cho các kho Caption / Comment"
            mode="multiple"
            disabled={linking}
            placeholder="Chọn kho caption hoặc comment để gắn với Link Pool này"
            value={linkedTargetIds}
            onChange={(nextIds: string[]) => {
              const prevSet = new Set(linkedTargetIds)
              const nextSet = new Set(nextIds)
              for (const id of nextIds) {
                if (!prevSet.has(id)) void updateLinkPool(id, poolId)
              }
              for (const id of linkedTargetIds) {
                if (!nextSet.has(id)) void updateLinkPool(id, null)
              }
            }}
            options={linkablePools.map((tp) => ({
              value: tp.id,
              label: `${tp.kind === 'caption' ? 'Caption' : 'Comment'} · ${tp.name}`,
            }))}
          />
        </div>
      )}

      {/* Trường hợp test không truyền poolId nhưng vẫn truyền linkPools + linkedLinkPoolId */}
      {isTextPool &&
        onLinkPoolChange &&
        poolId === undefined &&
        linkPools.length > 0 && (
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 8,
              background: p.card2,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <span style={{ fontSize: 13, fontWeight: 700 }}>
              Link Pool đi kèm
            </span>
            <span style={{ fontSize: 13, color: p.sky }}>
              {linkPools.find((x) => x.id === linkedLinkPoolId)?.name ??
                'Không gắn Link Pool'}
            </span>
          </div>
        )}

      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <label htmlFor="pool-items-paste" style={fieldLabelStyle(p)}>
          Thêm mục
        </label>
        <Input.TextArea
          id="pool-items-paste"
          rows={5}
          value={draft}
          placeholder={
            kind === 'link'
              ? 'Mỗi link cách nhau 1 dòng trắng (hoặc mỗi dòng 1 link nếu muốn tách riêng)...'
              : 'Dán nhiều mục, mỗi mục cách nhau 1 dòng trắng (xuống dòng đơn giữ trong cùng 1 mục)\n\n{Chào|Xin chào} cả nhà'
          }
          onChange={(e) => setDraft(e.target.value)}
          style={{ padding: '12px 16px', fontSize: 15, lineHeight: 1.6 }}
        />
        {invalidDraftUrls.length > 0 && (
          <Alert
            style={{ marginTop: 10 }}
            type="warning"
            showIcon
            title={`Phát hiện ${invalidDraftUrls.length} URL không hợp lệ (nên bắt đầu bằng http:// hoặc https://).`}
          />
        )}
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
            Cách nhau <strong>1 dòng trắng</strong> · phát hiện{' '}
            {kind === 'bio' && (
              <>
                {blocks.map((b, i) => (
                  <div key={String(i + 1)}>
                    Mục {i + 1} ·{' '}
                    <span>
                      {b.length}/{BIO_MAX_LENGTH}
                    </span>
                  </div>
                ))}
                {over && (
                  <Alert
                    type="warning"
                    title="Tiểu sử không được quá 255 ký tự"
                  />
                )}
              </>
            )}
            <strong>{blocks.length} mục</strong> · hỗ trợ spintax{' '}
            <code style={{ color: p.amber }}>{'{a|b}'}</code>
          </span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              disabled={over || blocks.length === 0 || busy}
              onClick={add}
              style={{
                ...pillStyle(p, 'primary', 40),
                fontFamily: 'inherit',
                opacity: over || blocks.length === 0 || busy ? 0.5 : 1,
                cursor:
                  over || blocks.length === 0 || busy
                    ? 'not-allowed'
                    : 'pointer',
              }}
            >
              {adding ? 'Đang thêm...' : `Thêm ${blocks.length} mục`}
            </button>
            {onReplace && (
              <button
                type="button"
                disabled={over || blocks.length === 0 || busy}
                onClick={replace}
                style={{
                  ...pillStyle(p, 'outline', 40),
                  fontFamily: 'inherit',
                  opacity: over || blocks.length === 0 || busy ? 0.5 : 1,
                  cursor:
                    over || blocks.length === 0 || busy
                      ? 'not-allowed'
                      : 'pointer',
                }}
              >
                {replacing ? 'Đang thay thế...' : 'Thay thế tất cả'}
              </button>
            )}
            {onClear && (
              <Popconfirm
                title="Xoá sạch toàn bộ mục trong kho?"
                description="Thao tác này sẽ xoá hết các mục hiện tại."
                okText="Xoá sạch"
                cancelText="Huỷ"
                okButtonProps={{ danger: true }}
                onConfirm={async () => {
                  try {
                    await onClear()
                  } catch {
                    // React Query mutation error state already handled by page Alert.
                  }
                }}
              >
                <button
                  type="button"
                  disabled={items.length === 0 || busy}
                  style={{
                    ...pillStyle(p, 'outline', 40),
                    fontFamily: 'inherit',
                    color: p.rose,
                    opacity: items.length === 0 || busy ? 0.5 : 1,
                    cursor:
                      items.length === 0 || busy ? 'not-allowed' : 'pointer',
                  }}
                >
                  {clearing ? 'Đang xoá...' : 'Xoá sạch'}
                </button>
              </Popconfirm>
            )}
          </div>
        </div>
      </div>

      {isTextPool && strategy === 'sequential' && onImport && (
        <div
          style={{
            padding: 16,
            borderRadius: 8,
            background: p.card2,
            border: `1px solid ${p.rowLine}`,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <div>
              <div style={{ fontSize: 14, fontWeight: 700 }}>
                Import theo STT (.txt / .csv)
              </div>
              <div style={{ fontSize: 12, color: p.muted }}>
                .txt: mỗi block bắt đầu bằng <code>1. Nội dung</code> · .csv:
                cột <code>STT,NoiDung</code>
              </div>
            </div>
            <label
              style={{
                ...pillStyle(p, 'outline', 34),
                fontSize: 13,
                padding: '0 14px',
              }}
            >
              <span>Chọn tệp .txt / .csv</span>
              <input
                type="file"
                aria-label="Chọn tệp .txt hoặc .csv"
                accept=".txt,.csv,text/plain,text/csv"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 10,
              alignItems: 'center',
            }}
          >
            <Segmented
              label="Định dạng import"
              value={importFormat}
              onChange={setImportFormat}
              options={[
                { value: 'txt', label: '.txt (N.)' },
                { value: 'csv', label: '.csv (STT,NoiDung)' },
              ]}
            />
            <Segmented
              label="Chế độ import"
              value={importMode}
              onChange={setImportMode}
              options={[
                { value: 'append', label: 'Thêm / ghi đè trùng STT' },
                { value: 'replace', label: 'Thay thế toàn bộ' },
              ]}
            />
          </div>

          <Input.TextArea
            aria-label="Nội dung import theo STT"
            rows={4}
            value={importRaw}
            placeholder={
              importFormat === 'txt'
                ? '1. Caption cho file 1_video.mp4\n\n2. Caption cho file 2_video.mp4'
                : 'STT,NoiDung\n1,"Caption 1"\n2,"Caption 2"'
            }
            onChange={(e) => {
              setImportRaw(e.target.value)
              setImportSummary(null)
              setImportReadError(null)
            }}
          />

          {importFileName && (
            <div style={{ fontSize: 12, color: p.muted }}>
              Tệp đã chọn: <strong>{importFileName}</strong>
            </div>
          )}

          {importReadError && (
            <Alert type="error" showIcon title={importReadError} />
          )}

          {parsedImport &&
            (parsedImport.ok ? (
              parsedImport.items.length > 0 ? (
                <div style={{ fontSize: 13, color: p.mint }}>
                  Hợp lệ: {parsedImport.items.length} mục có STT.
                </div>
              ) : (
                <Alert
                  type="warning"
                  showIcon
                  title="Chưa có dòng dữ liệu hợp lệ nào."
                />
              )
            ) : (
              <Alert type="error" showIcon title={parsedImport.message} />
            ))}

          {importSummary && (
            <Alert type="success" showIcon title={importSummary} />
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              disabled={!canImport || busy}
              onClick={submitImport}
              style={{
                ...pillStyle(p, 'primary', 38),
                fontFamily: 'inherit',
                opacity: !canImport || busy ? 0.5 : 1,
                cursor: !canImport || busy ? 'not-allowed' : 'pointer',
              }}
            >
              {importing ? 'Đang import...' : 'Import theo STT'}
            </button>
          </div>
        </div>
      )}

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
            const badLink = kind === 'link' && !isValidHttpUrl(it.text)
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
                  {it.seq !== null && it.seq !== undefined ? (
                    <Tag color={p.lilac} bg="rgba(180,163,242,.16)">
                      STT {it.seq}
                    </Tag>
                  ) : strategy === 'sequential' && isTextPool ? (
                    <Tag color={p.amber} bg={p.badgeBg}>
                      Chưa có STT
                    </Tag>
                  ) : null}
                  {badLink && (
                    <Tag color={p.amber} bg={p.badgeBg}>
                      URL lạ
                    </Tag>
                  )}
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
