import { useQueries } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import type { PageDto, ScheduleRule } from '@tap/shared'
import { Alert } from 'antd'
import { type ReactNode, useState } from 'react'
import { useGroups } from '../features/pages/groups.api'
import {
  effectiveRuleKey,
  fetchEffectiveRule,
  useApplyRule,
  useRemoveOwnRule,
} from '../features/pages/rules.api'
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
  useSetPageStatus,
  useSetPublishMode,
} from '../features/pages/use-pages'
import {
  Accent,
  PageHeader,
  panelStyle,
  pillStyle,
  usePalette,
} from '../shared/ui/atoms/design'

export const Route = createFileRoute('/fanpage')({
  component: FanpagePage,
})

type RuleTarget = { kind: 'pages' } | { kind: 'group'; id: string }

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

function FanpagePage() {
  const p = usePalette()
  const pages = usePages()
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
  const [picked, setPicked] = useState<string[]>([])
  const [focus, setFocus] = useState<string | null>(null)
  const [ruleTarget, setRuleTarget] = useState<RuleTarget>({ kind: 'pages' })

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
  const effectiveById = Object.fromEntries(
    list.map((x, i) => [x.id, effective[i]?.data]),
  )
  const ruleSummary = Object.fromEntries(
    list.flatMap((x) => {
      const e = effectiveById[x.id]
      return e ? [[x.id, describeRule(e.rule)]] : []
    }),
  )

  // Chỉ giữ lựa chọn còn hiển thị; không chọn gì thì lấy trang đầu.
  const selection = picked.filter((id) => visible.some((x) => x.id === id))
  const selectedIds =
    selection.length > 0 ? selection : visible[0] ? [visible[0].id] : []
  const focusPage: PageDto | undefined =
    visible.find((x) => x.id === focus && selectedIds.includes(x.id)) ??
    visible.find((x) => x.id === selectedIds[0])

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

  let panel: ReactNode = null
  if (ruleTarget.kind === 'group') {
    const g = groupList.find((x) => x.id === ruleTarget.id)
    // Không có API đọc quy tắc nhóm: lấy từ một trang đang theo quy tắc nhóm.
    const known = g?.pageIds
      .map((id) => effectiveById[id])
      .find((e) => e?.source === 'group')?.rule
    panel = g ? (
      <>
        <PanelHeading eyebrow="Quy tắc của nhóm" title={g.name}>
          <p style={{ margin: '8px 0 0', fontSize: 13, color: p.muted }}>
            Áp cho mọi trang trong nhóm chưa có quy tắc riêng.{' '}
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
          </p>
        </PanelHeading>
        <RulePanel
          key={`group:${g.id}:${JSON.stringify(known ?? null)}`}
          value={known ?? null}
          saving={applyRule.isPending}
          onSave={saveRule([{ type: 'group', id: g.id }])}
        />
      </>
    ) : null
  } else if (focusPage) {
    const single = selectedIds.length === 1
    const eff = effectiveById[focusPage.id]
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
          value={focusPage.publishMode}
          disabled={setMode.isPending}
          onChange={(mode) => setMode.mutateAsync({ ids: selectedIds, mode })}
        />
        {eff ? (
          <RulePanel
            key={`${selectedIds.join(',')}:${eff.source}:${JSON.stringify(eff.rule)}`}
            value={eff.rule}
            saving={applyRule.isPending}
            source={single ? eff.source : undefined}
            groupName={groupName}
            inheriting={removeRule.isPending}
            onUseInherited={
              single && eff.source === 'page'
                ? () => removeRule.mutate({ type: 'page', id: focusPage.id })
                : undefined
            }
            onSave={saveRule(
              selectedIds.map((id) => ({ type: 'page' as const, id })),
            )}
          />
        ) : (
          <div style={{ color: p.muted }}>Đang tải quy tắc...</div>
        )}
      </>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <PageHeader
        eyebrow={
          pages.data
            ? `${list.length} trang · ${groupList.length} nhóm · ${fbCount} Facebook tự đăng`
            : 'Đang tải'
        }
        title={
          <>
            Fanpage<Accent>.</Accent>
          </>
        }
        actions={
          <>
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
              Nhập token
            </button>
          </>
        }
      />
      {actionError && (
        <Alert type="error" showIcon message={actionError.message} />
      )}
      {pages.isError && (
        <Alert type="error" showIcon message="Không tải được danh sách trang" />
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
                ? 'Chưa có trang nào. Bấm "Nhập token" để lấy danh sách trang.'
                : 'Không có trang nào trong bộ lọc này.'}
            </div>
          ) : (
            <>
              <PagesTable
                pages={visible}
                selectedIds={selectedIds}
                focusId={focusPage?.id ?? null}
                onSelect={select}
                ruleSummary={ruleSummary}
                pendingCounts={pending.data ?? {}}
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
