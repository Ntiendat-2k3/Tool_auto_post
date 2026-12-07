import { theme } from 'antd'

export type DotStatus = 'ok' | 'error' | 'loading'

export function StatusDot({ status }: { status: DotStatus }) {
  const { token } = theme.useToken()
  const color = {
    ok: token.colorSuccess,
    error: token.colorError,
    loading: token.colorTextQuaternary,
  }[status]
  return (
    <span
      style={{
        display: 'inline-block',
        width: 8,
        height: 8,
        borderRadius: '50%',
        background: color,
      }}
    />
  )
}
