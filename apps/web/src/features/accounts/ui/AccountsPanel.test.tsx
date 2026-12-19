import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { AccountsPanel } from './AccountsPanel'

afterEach(cleanup)

const idle = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }

vi.mock('../accounts.api', () => ({
  useAccounts: () => ({
    data: [
      {
        id: 'u1',
        name: 'An',
        status: 'token_invalid',
        pageCount: 3,
        activePageCount: 2,
        lastCheckedAt: null,
        hasUserToken: true,
      },
    ],
    isLoading: false,
  }),
  useAddAccount: () => idle,
  useRefreshAccount: () => idle,
  useSetAccountStatus: () => idle,
  useRemoveAccount: () => idle,
}))

vi.mock('../../pages/use-pages', () => ({
  useImportPages: () => idle,
}))

it('hiện tài khoản, số trang và gợi ý dán lại token', () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }))
  render(<AccountsPanel />)
  expect(screen.getByText('An')).toBeTruthy()
  expect(screen.getByText('2/3')).toBeTruthy()
  expect(
    screen.getByText('Dán lại token để làm mới danh sách trang'),
  ).toBeTruthy()
})
