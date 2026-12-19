import { DownOutlined } from '@ant-design/icons'
import { useQueries } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import type { PageDto, ScheduleRule } from '@tap/shared'
import { Alert, Button, Dropdown } from 'antd'
import { type ReactNode, useState } from 'react'
import { useGroups } from '../features/pages/groups.api'
import {
  effectiveRuleKey,
  fetchEffectiveRule,
  useApplyRule,
  useGlobalRule,
  useOwnRule,
  useRemoveOwnRule,
  useSaveGlobalRule,
} from '../features/pages/rules.api'
import {
  BioBatchModal,
  type BioTarget,
} from '../features/pages/ui/BioBatchModal'
import { BioHistoryDrawer } from '../features/pages/ui/BioHistoryDrawer'
import {
  type GroupFilter,
  GroupManager,
} from '../features/pages/ui/GroupManager'
import { ImportPagesModal } from '../features/pages/ui/ImportPagesModal'
import { PagesTable } from '../features/pages/ui/PagesTable'
import { PublishModePicker } from '../features/pages/ui/PublishModePicker'
import { describeRule, RulePanel } from '../features/pages/ui/RulePanel'
import {
  useCheckPage,
  usePages,
  usePendingCounts,
  useRemovePages,
  useSetPageStatus,
  useSetPublishMode,
} from '../features/pages/use-pages'
import { PoolDrawer } from '../features/pools/ui/PoolDrawer'
import { useSaveSettings, useSettings } from '../features/settings/use-settings'
import {
  Accent,
  PageHeader,
  panelStyle,
  pillStyle,
  usePalette,
} from '../shared/ui/atoms/design'
import { RemoveItemsModal } from '../shared/ui/molecules/RemoveItemsModal'

export const Route = createFileRoute('/fanpage')({
  component: FanpagePage,
})

type RuleTarget =
  | { kind: 'pages' }
  | { kind: 'group'; id: string }
  | { kind: 'global' }

function PanelHeading({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string
  title: string
  children?: ReactNode
}) {
  const p = usePalette()
  return (
    <div>
      <div
        style={{
          fontSize: 12,
          fontWeight: 700,
          letterSpacing: '.12em',
          textTransform: 'uppercase',
          color: p.dim,
        }}
      >
        {eyebrow}
      </div>
      <h2
        style={{
          margin: '8px 0 0',
          fontSize: 28,
          fontWeight: 800,
          letterSpacing: '-0.03em',
        }}
      >
        {title}
      </h2>
      {children}
    </div>
  )
}

/** Báo lỗi tải dữ liệu kèm nút thử lại. */
function LoadError({
  message,
  onRetry,
}: {
  message: string
  onRetry: () => void
}) {
  return (
    <Alert
      type="error"
      showIcon
      message={message}
      action={
        <Button size="small" shape="round" onClick={onRetry}>
          Thử lại
        </Button>
      }
    />
  )
}

function FanpagePage() {
  const p = usePalette()
  const pages = usePages()
  const removePages = useRemovePages()
  const [removing, setRemoving] = useState<PageDto[]>([])
  const groups = useGroups()
  const pending = usePendingCounts()
  const check = useCheckPage()
  const setStatus = useSetPageStatus()
  const setMode = useSetPublishMode()
  const applyRule = useApplyRule()
  const removeRule = useRemoveOwnRule()
  const [importing, setImporting] = useState(false)
  const [creatingGroup, setCreatingGroup] = useState(false)
  const [filter, setFilter] = useState<GroupFilter>('all')
  const [bio, setBio] = useState<BioTarget>()
  const [historyOpen, setHistoryOpen] = useState(false)
  const [bioPools, setBioPools] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [focus, setFocus] = useState<string | null>(null)
  const [ruleTarget, setRuleTarget] = useState<RuleTarget>({ kind: 'pages' })
  const globalRule = useGlobalRule()
  const saveGlobalRule = useSaveGlobalRule()
  const settings = useSettings()
  const saveSettings = useSaveSettings()

  const list = pages.data ?? []
  const groupList = groups.data ?? []
  const groupNames: Record<string, string> = Object.fromEntries(
    groupList.map((g) => [g.id, g.name]),
  )
  const visible = list.filter((x) =>
    filter === 'all'
      ? true
      : filter === 'none'
        ? !x.groupId
        : x.groupId === filter,
  )

  // Quy tắc hiệu lực của từng trang: tóm tắt trên thẻ và giá trị cho khung quy tắc.
  const effective = useQueries({
    queries: list.map((x) => ({
      queryKey: effectiveRuleKey(x.id),
      queryFn: () => fetchEffectiveRule(x.id),
    })),
  })
  const effectiveQuery = Object.fromEntries(
    list.map((x, i) => [x.id, effective[i]]),
  )
  // Lỗi tải ⇒ "?"; đang tải ⇒ không có khoá (thẻ hiện "…").
  const ruleSummary = Object.fromEntries(
    list.flatMap((x) => {
      const q = effectiveQuery[x.id]
      if (q?.data) return [[x.id, describeRule(q.data.rule)]]
      return q?.isError ? [[x.id, '?']] : []
    }),
  )

  // Chỉ giữ lựa chọn còn hiển thị; không chọn gì thì lấy trang đầu.
  const selection = picked.filter((id) => visible.some((x) => x.id === id))
  const selectedIds =
    selection.length > 0 ? selection : visible[0] ? [visible[0].id] : []
  const focusPage: PageDto | undefined =
    visible.find((x) => x.id === focus && selectedIds.includes(x.id)) ??
    visible.find((x) => x.id === selectedIds[0])

  // Quy tắc riêng của nhóm: giá trị cho khung quy tắc nhóm, và để biết
  // nút bỏ quy tắc riêng rơi về quy tắc nhóm hay về mặc định chung.
  const groupRule = useOwnRule(
    'group',
    ruleTarget.kind === 'group' ? ruleTarget.id : null,
  )
  const focusGroupRule = useOwnRule('group', focusPage?.groupId ?? null)

  const select = (ids: string[], f: string) => {
    setPicked(ids)
    setFocus(f)
    setRuleTarget({ kind: 'pages' })
    applyRule.reset()
  }

  const actionError =
    check.error ?? setStatus.error ?? setMode.error ?? removeRule.error
  const fbCount = list.filter((x) => x.publishMode === 'facebook').length

  const saveRule =
    (targets: { type: 'page' | 'group'; id: string }[]) =>
    (rule: ScheduleRule) =>
      applyRule.mutate({ targets, rule })

  const backToPages = (
    <button
      type="button"
      onClick={() => setRuleTarget({ kind: 'pages' })}
      style={{
        padding: 0,
        border: 0,
        background: 'transparent',
        color: p.accentText,
        fontFamily: 'inherit',
        fontWeight: 600,
        cursor: 'pointer',
      }}
    >
      Quay lại trang
    </button>
  )

  let panel: ReactNode = null
  if (ruleTarget.kind === 'global') {
    panel = (
      <>
        <PanelHeading eyebrow="Quy tắc hẹn lịch" title="Mặc định chung">
          <p style={{ margin: '8px 0 0', fontSize: 13, color: p.muted }}>
            Dùng cho trang không có quy tắc riêng và nhóm của trang cũng không
            có. {backToPages}
          </p>
        </PanelHeading>
        {settings.data && (
          <PublishModePicker
            note="(mặc định cho trang chưa chọn riêng)"
            pages={[
              { id: 'global', publishMode: settings.data.defaultPublishMode },
            ]}
            disabled={saveSettings.isPending}
            onChange={async (_ids, mode) => {
              await saveSettings.mutateAsync({ defaultPublishMode: mode })
              return { failed: [] }
            }}
          />
        )}
        {saveSettings.isError && (
          <Alert type="error" showIcon message={saveSettings.error.message} />
        )}
        {saveGlobalRule.isError && (
          <Alert type="error" showIcon message={saveGlobalRule.error.message} />
        )}
        {saveGlobalRule.isSuccess && (
          <Alert
            type="success"
            showIcon
            message="Đã lưu quy tắc mặc định chung"
          />
        )}
        {globalRule.isError ? (
          <LoadError
            message={`Không tải được quy tắc mặc định: ${globalRule.error.message}`}
            onRetry={() => void globalRule.refetch()}
          />
        ) : globalRule.isSuccess ? (
          <RulePanel
            key={`global:${JSON.stringify(globalRule.data)}`}
            value={globalRule.data}
            saving={saveGlobalRule.isPending}
            onSave={(rule) => saveGlobalRule.mutate(rule)}
          />
        ) : (
          <div style={{ color: p.muted }}>Đang tải quy tắc...</div>
        )}
      </>
    )
  } else if (ruleTarget.kind === 'group') {
    const g = groupList.find((x) => x.id === ruleTarget.id)
    panel = g ? (
      <>
        <PanelHeading eyebrow="Quy tắc hẹn lịch" title={`Nhóm ${g.name}`}>
          <p style={{ margin: '8px 0 0', fontSize: 13, color: p.muted }}>
            Áp cho mọi trang trong nhóm chưa có quy tắc riêng. {backToPages}
          </p>
        </PanelHeading>
        {groupRule.isError ? (
          <LoadError
            message={`Không tải được quy tắc nhóm: ${groupRule.error.message}`}
            onRetry={() => void groupRule.refetch()}
          />
        ) : groupRule.isSuccess ? (
          <RulePanel
            key={`group:${g.id}:${JSON.stringify(groupRule.data)}`}
            value={groupRule.data}
            saving={applyRule.isPending}
            onSave={saveRule([{ type: 'group', id: g.id }])}
            removing={removeRule.isPending}
            removeLabel="Bỏ quy tắc nhóm"
            removable={Boolean(groupRule.data)}
            removeHint={
              groupRule.data
                ? 'Bỏ xong, các trang trong nhóm (không có quy tắc riêng) dùng quy tắc mặc định chung.'
                : 'Nhóm chưa có quy tắc nên không có gì để bỏ.'
            }
            onRemove={() => removeRule.mutate({ type: 'group', id: g.id })}
          />
        ) : (
          <div style={{ color: p.muted }}>Đang tải quy tắc...</div>
        )}
      </>
    ) : null
  } else if (focusPage) {
    const single = selectedIds.length === 1
    const effQ = effectiveQuery[focusPage.id]
    const eff = effQ?.data
    const selectedPages = list.filter((x) => selectedIds.includes(x.id))
    const ownRuleIds = selectedIds.filter(
      (id) => effectiveQuery[id]?.data?.source === 'page',
    )
    const groupName = focusPage.groupId
      ? (groupNames[focusPage.groupId] ?? null)
      : null
    panel = (
      <>
        <PanelHeading
          eyebrow="Quy tắc hẹn lịch"
          title={
            single ? focusPage.name : `${selectedIds.length} trang đã chọn`
          }
        />
        <PublishModePicker
          pages={selectedPages}
          disabled={setMode.isPending}
          onChange={(ids, mode) => setMode.mutateAsync({ ids, mode })}
        />
        {eff ? (
          <RulePanel
            key={`${selectedIds.join(',')}:${eff.source}:${JSON.stringify(eff.rule)}`}
            value={eff.rule}
            saving={applyRule.isPending}
            source={single ? eff.source : undefined}
            groupName={groupName}
            removing={removeRule.isPending}
            removeLabel={
              single
                ? 'Bỏ quy tắc riêng'
                : `Bỏ quy tắc riêng (${ownRuleIds.length} trang)`
            }
            removable={ownRuleIds.length > 0}
            removeHint={
              ownRuleIds.length === 0
                ? single
                  ? 'Trang chưa có quy tắc riêng nên không có gì để bỏ.'
                  : 'Các trang đã chọn chưa có quy tắc riêng nên không có gì để bỏ.'
                : single
                  ? focusGroupRule.data
                    ? `Bỏ xong, trang dùng quy tắc của nhóm "${groupName}".`
                    : 'Bỏ xong, trang dùng quy tắc mặc định chung.'
                  : 'Bỏ xong, các trang dùng quy tắc của nhóm, hoặc mặc định chung nếu nhóm chưa có.'
            }
            onRemove={() =>
              void Promise.all(
                ownRuleIds.map((id) =>
                  removeRule.mutateAsync({ type: 'page', id }),
                ),
              ).catch(() => {})
            }
            onSave={saveRule(
              selectedIds.map((id) => ({ type: 'page' as const, id })),
            )}
          />
        ) : effQ?.isError ? (
          <LoadError
            message={`Không tải được quy tắc: ${effQ.error.message}`}
            onRetry={() => void effQ.refetch()}
          />
        ) : (
          <div style={{ color: p.muted }}>Đang tải quy tắc...</div>
        )}
      </>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      {bio && <BioBatchModal target={bio} onClose={() => setBio(undefined)} />}
      {historyOpen && (
        <BioHistoryDrawer onClose={() => setHistoryOpen(false)} />
      )}
      <PoolDrawer
        title="Kho tiểu sử"
        kinds={['bio']}
        open={bioPools}
        onClose={() => setBioPools(false)}
      />
      <PageHeader
        eyebrow={
          pages.data
            ? `${list.length} trang · ${groups.data ? groupList.length : '?'} nhóm · ${fbCount} Facebook tự đăng`
            : 'Đang tải'
        }
        title={
          <>
            Fanpage<Accent>.</Accent>
          </>
        }
        actions={
          <>
            <Dropdown
              trigger={['click']}
              menu={{
                items: [
                  { key: 'pools', label: 'Kho tiểu sử' },
                  { key: 'history', label: 'Lịch sử đổi tiểu sử / Hoàn tác' },
                ],
                onClick: ({ key }) =>
                  key === 'pools' ? setBioPools(true) : setHistoryOpen(true),
              }}
            >
              <button type="button" style={pillStyle(p, 'outline')}>
                Tiểu sử <DownOutlined style={{ fontSize: 12, marginLeft: 6 }} />
              </button>
            </Dropdown>
            <button
              type="button"
              style={pillStyle(p, 'outline')}
              onClick={() => {
                saveGlobalRule.reset()
                setRuleTarget({ kind: 'global' })
              }}
            >
              Quy tắc chung
            </button>
            <button
              type="button"
              onClick={() => setCreatingGroup(true)}
              style={pillStyle(p, 'outline')}
            >
              Tạo nhóm
            </button>
            <button
              type="button"
              onClick={() => setImporting(true)}
              style={pillStyle(p, 'primary')}
            >
              + Thêm trang
            </button>
          </>
        }
      />
      {actionError && (
        <Alert type="error" showIcon message={actionError.message} />
      )}
      {pages.isError && (
        <LoadError
          message="Không tải được danh sách trang"
          onRetry={() => void pages.refetch()}
        />
      )}
      {groups.isError && (
        <LoadError
          message={`Không tải được danh sách nhóm: ${groups.error.message}`}
          onRetry={() => void groups.refetch()}
        />
      )}
      {pending.isError && (
        <LoadError
          message={`Không đếm được số bài chờ: ${pending.error.message}`}
          onRetry={() => void pending.refetch()}
        />
      )}
      <GroupManager
        groups={groupList}
        pages={list}
        filter={filter}
        onFilterChange={(f) => {
          setFilter(f)
          setPicked([])
        }}
        selectedIds={selectedIds}
        onGroupBio={(g) =>
          setBio({ scope: 'group', groupId: g.id, name: g.name })
        }
        onEditGroupRule={(id) => {
          applyRule.reset()
          setRuleTarget({ kind: 'group', id })
        }}
        creating={creatingGroup}
        onCreatingChange={setCreatingGroup}
      />
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 20,
          alignItems: 'flex-start',
        }}
      >
        <div
          style={{
            flex: '3 1 460px',
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          {pages.data && visible.length === 0 ? (
            <div style={{ ...panelStyle(p), color: p.muted }}>
              {list.length === 0
                ? 'Chưa có trang nào. Bấm "+ Thêm trang" rồi dán token để lấy danh sách trang.'
                : 'Không có trang nào trong bộ lọc này.'}
            </div>
          ) : (
            <>
              {selection.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 14px',
                    borderRadius: 10,
                    background: p.text,
                    color: p.bg,
                  }}
                >
                  <span style={{ fontSize: 14, fontWeight: 600 }}>
                    Đã chọn {selection.length} trang
                  </span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <Button
                      shape="round"
                      onClick={() =>
                        setBio({ scope: 'pages', pageIds: selection })
                      }
                    >
                      Đổi tiểu sử ({selection.length} trang)
                    </Button>
                    {selection.length > 1 && (
                      <Button
                        shape="round"
                        danger
                        onClick={() =>
                          setRemoving(
                            visible.filter((page) =>
                              selection.includes(page.id),
                            ),
                          )
                        }
                      >
                        Xóa {selection.length} trang
                      </Button>
                    )}
                    <Button
                      shape="round"
                      type="text"
                      style={{ color: p.bg }}
                      onClick={() => setPicked([])}
                    >
                      Bỏ chọn
                    </Button>
                  </div>
                </div>
              )}
              {removing.length > 0 && (
                <RemoveItemsModal
                  items={removing}
                  noun="trang"
                  onRemove={(ids) => removePages.mutateAsync(ids)}
                  onClose={(done) => {
                    setRemoving([])
                    if (done) {
                      setPicked([])
                      setFocus(null)
                    }
                  }}
                  skipReason="Trang có bài hoặc bình luận chờ đăng, đang đăng, đang nhập video hoặc cập nhật tiểu sử sẽ được giữ lại."
                >
                  Xóa trang khỏi ứng dụng và gỡ khóa truy cập đã lưu. Fanpage,
                  bài trên Facebook và lịch sử trong ứng dụng vẫn được giữ. Bạn
                  có thể nhập lại trang bằng token.
                </RemoveItemsModal>
              )}
              <PagesTable
                onRemove={(page) => setRemoving([page])}
                onBio={(page) =>
                  setBio({ scope: 'page', pageId: page.id, name: page.name })
                }
                pages={visible}
                selectedIds={selectedIds}
                focusId={focusPage?.id ?? null}
                onSelect={select}
                ruleSummary={ruleSummary}
                pendingCounts={pending.isError ? null : pending.data}
                groupNames={groupNames}
                busyId={
                  check.isPending
                    ? check.variables
                    : setStatus.isPending
                      ? setStatus.variables.id
                      : null
                }
                onCheck={(id) => check.mutate(id)}
                onToggle={(page) =>
                  setStatus.mutate({
                    id: page.id,
                    status: page.status === 'disabled' ? 'active' : 'disabled',
                  })
                }
              />
              <span style={{ fontSize: 12, color: p.dim }}>
                Giữ Shift hoặc kéo chuột qua các thẻ để chọn nhiều trang và áp
                quy tắc một lần.
              </span>
            </>
          )}
        </div>
        {panel && (
          <aside
            aria-label="Quy tắc hẹn lịch"
            style={{
              ...panelStyle(p),
              flex: '2 1 380px',
              minWidth: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 24,
            }}
          >
            {panel}
            {applyRule.isError && (
              <Alert type="error" showIcon message={applyRule.error.message} />
            )}
            {applyRule.isSuccess && (
              <Alert
                type="success"
                showIcon
                message={`Đã lưu quy tắc (${applyRule.data.applied} mục)`}
              />
            )}
          </aside>
        )}
      </div>
      <ImportPagesModal open={importing} onClose={() => setImporting(false)} />
    </div>
  )
}
