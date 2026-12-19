import { usePalette } from './design'

export function RecipientPage({ name }: { name: string | null }) {
  const p = usePalette()
  if (!name) return <>Chưa chọn</>
  return (
    <strong
      title={name}
      style={{
        color: p.text,
        background: p.active,
        padding: '3px 8px',
        borderRadius: 6,
        overflowWrap: 'anywhere',
      }}
    >
      {name}
    </strong>
  )
}
