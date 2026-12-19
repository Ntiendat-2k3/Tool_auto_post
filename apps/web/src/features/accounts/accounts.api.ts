import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type AccountDto, accountDto } from '@tap/shared'
import { z } from 'zod'
import { http } from '../../shared/lib/http'
import { pageCandidateSchema } from '../pages/pages.api'

const enc = encodeURIComponent

const addResult = z.object({
  account: accountDto,
  linked: z.number(),
  candidates: z.array(pageCandidateSchema),
})
export type AddAccountResult = z.infer<typeof addResult>

export function fetchAccounts(): Promise<AccountDto[]> {
  return http('/api/accounts', { schema: z.array(accountDto) })
}

export function addAccount(userToken: string): Promise<AddAccountResult> {
  return http('/api/accounts', {
    method: 'POST',
    json: { userToken },
    schema: addResult,
  })
}

export function refreshAccount(id: string): Promise<AddAccountResult> {
  return http(`/api/accounts/${enc(id)}/refresh`, {
    method: 'POST',
    schema: addResult,
  })
}

export function setAccountStatus(
  id: string,
  status: 'active' | 'disabled',
): Promise<AccountDto> {
  return http(`/api/accounts/${enc(id)}`, {
    method: 'PATCH',
    json: { status },
    schema: accountDto,
  })
}

export function removeAccount(id: string): Promise<unknown> {
  return http(`/api/accounts/${enc(id)}`, { method: 'DELETE' })
}

export function useAccounts() {
  return useQuery({ queryKey: ['accounts'], queryFn: fetchAccounts })
}

function useAccountMutation<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['accounts'] })
      qc.invalidateQueries({ queryKey: ['pages'] })
    },
  })
}

export const useAddAccount = () => useAccountMutation(addAccount)
export const useRefreshAccount = () => useAccountMutation(refreshAccount)
export const useSetAccountStatus = () =>
  useAccountMutation((v: { id: string; status: 'active' | 'disabled' }) =>
    setAccountStatus(v.id, v.status),
  )
export const useRemoveAccount = () => useAccountMutation(removeAccount)
