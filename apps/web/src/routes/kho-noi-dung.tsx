import { createFileRoute } from '@tanstack/react-router'
import { VideoLibrary } from '../features/inbox/ui/VideoLibrary'

export const Route = createFileRoute('/kho-noi-dung')({
  component: VideoLibrary,
})
