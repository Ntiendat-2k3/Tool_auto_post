import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ConfigProvider } from 'antd'
import viVN from 'antd/locale/vi_VN'
import type { ReactNode } from 'react'
import { buildTheme } from './theme'
import { useThemeMode } from './theme-mode'

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
})

export function Providers({ children }: { children: ReactNode }) {
  const { mode } = useThemeMode()
  return (
    <QueryClientProvider client={queryClient}>
      <ConfigProvider locale={viVN} theme={buildTheme(mode)}>
        {children}
      </ConfigProvider>
    </QueryClientProvider>
  )
}
