import type { AccountDto, AccountStatus } from '@tap/shared'
import {
  Alert,
  Button,
  Checkbox,
  Input,
  message,
  Popconfirm,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd'
import { useState } from 'react'
import { useImportPages } from '../../pages/use-pages'
import {
  type AddAccountResult,
  useAccounts,
  useAddAccount,
  useRefreshAccount,
  useRemoveAccount,
  useSetAccountStatus,
} from '../accounts.api'

const STATUS: Record<AccountStatus, { label: string; color: string }> = {
  active: { label: 'Hoạt động', color: 'green' },
  token_invalid: { label: 'Cần dán lại token', color: 'orange' },
  disabled: { label: 'Đã tắt', color: 'default' },
}

const errMsg = (e: unknown) =>
  e instanceof Error ? e.message : 'Có lỗi xảy ra'

/** Quản lý các quản trị viên dùng để đăng bài xoay vòng. */
export function AccountsPanel() {
  const { data: accounts = [], isLoading } = useAccounts()
  const add = useAddAccount()
  const refresh = useRefreshAccount()
  const setStatus = useSetAccountStatus()
  const remove = useRemoveAccount()
  const importPages = useImportPages()
  const [token, setToken] = useState('')
  const [result, setResult] = useState<{
    token: string
    data: AddAccountResult
  } | null>(null)
  const [picked, setPicked] = useState<string[]>([])

  const onAdd = async () => {
    try {
      const data = await add.mutateAsync(token.trim())
      setResult({ token: token.trim(), data })
      setPicked([])
      setToken('')
      message.success(`Đã liên kết ${data.linked} trang`)
    } catch (e) {
      message.error(errMsg(e))
    }
  }

  const onImport = async () => {
    if (!result) return
    try {
      await importPages.mutateAsync({
        userToken: result.token,
        pageIds: picked,
      })
      message.success(`Đã nhập ${picked.length} trang`)
      setResult(null)
    } catch (e) {
      message.error(errMsg(e))
    }
  }

  const onRefresh = async (a: AccountDto) => {
    try {
      const data = await refresh.mutateAsync(a.id)
      message.success(`Đã liên kết ${data.linked} trang`)
    } catch (e) {
      message.error(errMsg(e))
    }
  }

  return (
    <Space orientation="vertical" style={{ width: '100%' }}>
      <Typography.Text type="secondary">
        Thêm các quản trị viên thật của trang. Bài sẽ được đăng xoay vòng giữa
        các tài khoản; tài khoản mất quyền sẽ tự bị bỏ qua.
      </Typography.Text>
      <Space.Compact style={{ width: '100%' }}>
        <Input.Password
          placeholder="Dán user token của tài khoản Facebook"
          value={token}
          onChange={(e) => setToken(e.target.value)}
        />
        <Button
          type="primary"
          loading={add.isPending}
          disabled={!token.trim()}
          onClick={onAdd}
        >
          Thêm tài khoản
        </Button>
      </Space.Compact>

      {result && result.data.candidates.length > 0 && (
        <Alert
          type="info"
          message={`Tài khoản này còn quản lý ${result.data.candidates.length} trang chưa có trong ứng dụng`}
          description={
            <Space orientation="vertical">
              <Checkbox.Group
                value={picked}
                onChange={(v) => setPicked(v as string[])}
                options={result.data.candidates.map((c) => ({
                  label: c.name,
                  value: c.id,
                }))}
              />
              <Button
                size="small"
                disabled={picked.length === 0}
                loading={importPages.isPending}
                onClick={onImport}
              >
                Nhập trang đã chọn
              </Button>
            </Space>
          }
          closable
          onClose={() => setResult(null)}
        />
      )}

      <Table<AccountDto>
        rowKey="id"
        size="small"
        loading={isLoading}
        dataSource={accounts}
        pagination={false}
        columns={[
          {
            title: 'Tài khoản',
            dataIndex: 'name',
            render: (name: string, a) => (
              <Space orientation="vertical" size={0}>
                <span>{name}</span>
                {a.status === 'token_invalid' && (
                  <Typography.Text type="warning" style={{ fontSize: 12 }}>
                    Dán lại token để làm mới danh sách trang
                  </Typography.Text>
                )}
              </Space>
            ),
          },
          {
            title: 'Trạng thái',
            dataIndex: 'status',
            render: (s: AccountStatus) => (
              <Tag color={STATUS[s].color}>{STATUS[s].label}</Tag>
            ),
          },
          {
            title: 'Trang đăng được',
            render: (_: unknown, a) => `${a.activePageCount}/${a.pageCount}`,
          },
          {
            title: 'Kiểm tra lần cuối',
            dataIndex: 'lastCheckedAt',
            render: (v: string | null) =>
              v ? new Date(v).toLocaleString('vi-VN') : '—',
          },
          {
            title: '',
            render: (_: unknown, a) => (
              <Space>
                <Button
                  size="small"
                  disabled={!a.hasUserToken || a.status === 'disabled'}
                  title={
                    a.hasUserToken
                      ? undefined
                      : 'Tài khoản chuyển từ token cũ, hãy dán token để thêm lại'
                  }
                  onClick={() => onRefresh(a)}
                >
                  Làm mới
                </Button>
                <Button
                  size="small"
                  onClick={() =>
                    setStatus.mutate(
                      {
                        id: a.id,
                        status: a.status === 'disabled' ? 'active' : 'disabled',
                      },
                      { onError: (e) => message.error(errMsg(e)) },
                    )
                  }
                >
                  {a.status === 'disabled' ? 'Bật' : 'Tắt'}
                </Button>
                <Popconfirm
                  title={`Xoá tài khoản ${a.name}?`}
                  description="Các trang chỉ còn tài khoản này sẽ không đăng được."
                  okText="Xoá"
                  cancelText="Huỷ"
                  onConfirm={() =>
                    remove.mutate(a.id, {
                      onError: (e) => message.error(errMsg(e)),
                    })
                  }
                >
                  <Button size="small" danger>
                    Xoá
                  </Button>
                </Popconfirm>
              </Space>
            ),
          },
        ]}
      />
    </Space>
  )
}
