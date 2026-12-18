import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/thu-muc-nhap')({
  beforeLoad: () => {
    throw redirect({ to: '/kho-noi-dung', replace: true })
  },
})
