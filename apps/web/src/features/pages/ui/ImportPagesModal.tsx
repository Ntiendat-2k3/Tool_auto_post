import { Link } from '@tanstack/react-router'
import { Alert, Avatar, Button, Checkbox, Input, Modal } from 'antd'
import { useState } from 'react'
import { ApiError } from '../../../shared/lib/http'
import type { PageCandidate } from '../pages.api'
import { useCandidates, useImportPages } from '../use-pages'

export function ImportPagesModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const [token, setToken] = useState('')
  const [candidates, setCandidates] = useState<PageCandidate[] | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const candidatesM = useCandidates()
  const importM = useImportPages()

  const close = () => {
    setToken('')
    setCandidates(null)
    setSelected([])
    candidatesM.reset()
    importM.reset()
    onClose()
  }

  const error = candidatesM.error ?? importM.error
  const notConfigured =
    error instanceof ApiError && error.code === 'app_not_configured'

  const next = () =>
    candidatesM.mutate(token, {
      onSuccess: (list) => {
        setCandidates(list)
        setSelected([])
      },
    })

  const doImport = () =>
    importM.mutate(
      { userToken: token, pageIds: selected },
      { onSuccess: close },
    )

  return (
    <Modal
      open={open}
      title="Nhập trang"
      onCancel={close}
      destroyOnHidden
      footer={
        candidates === null ? (
          <Button
            type="primary"
            shape="round"
            disabled={!token.trim()}
            loading={candidatesM.isPending}
            onClick={next}
          >
            Tiếp tục
          </Button>
        ) : (
          <>
            <Button shape="round" onClick={() => setCandidates(null)}>
              Quay lại
            </Button>
            <Button
              type="primary"
              shape="round"
              disabled={selected.length === 0}
              loading={importM.isPending}
              onClick={doImport}
            >
              Nhập
            </Button>
          </>
        )
      }
    >
      {candidates === null ? (
        <div style={{ display: 'grid', gap: 8 }}>
          <label htmlFor="user-token">
            Dán User Token từ Graph API Explorer
          </label>
          <Input.Password
            id="user-token"
            autoComplete="off"
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
        </div>
      ) : candidates.length === 0 ? (
        <div>Tài khoản này không quản lý trang nào.</div>
      ) : (
        <Checkbox.Group
          value={selected}
          onChange={(v) => setSelected(v as string[])}
          style={{ display: 'grid', gap: 12 }}
        >
          {candidates.map((c) => (
            <Checkbox key={c.id} value={c.id}>
              <Avatar size={28} src={c.pictureUrl ?? undefined} />{' '}
              <span style={{ marginLeft: 6 }}>{c.name}</span>
            </Checkbox>
          ))}
        </Checkbox.Group>
      )}
      {error && (
        <Alert
          style={{ marginTop: 16 }}
          type="error"
          showIcon
          message={error.message}
          action={
            notConfigured ? (
              <Link to="/cai-dat" onClick={close}>
                Mở Cài đặt
              </Link>
            ) : undefined
          }
        />
      )}
    </Modal>
  )
}
