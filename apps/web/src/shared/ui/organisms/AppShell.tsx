import { DashboardOutlined } from '@ant-design/icons'
import { Link, useRouterState } from '@tanstack/react-router'
import { Layout, Menu, Typography } from 'antd'
import type { ReactNode } from 'react'

export const menuItems = [
  {
    key: '/',
    icon: <DashboardOutlined />,
    label: <Link to="/">Tổng quan</Link>,
  },
]

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const selected =
    menuItems.find((m) => m.key !== '/' && pathname.startsWith(m.key))?.key ??
    '/'

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Layout.Sider theme="light" width={220}>
        <Typography.Title level={4} style={{ margin: 16 }}>
          Tool Auto Post
        </Typography.Title>
        <Menu mode="inline" selectedKeys={[selected]} items={menuItems} />
      </Layout.Sider>
      <Layout>
        <Layout.Content style={{ padding: 24 }}>{children}</Layout.Content>
      </Layout>
    </Layout>
  )
}
