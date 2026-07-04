import { YouTubePlayer } from './video-player'

export const CARD_VARIANTS = {
  hidden: { opacity: 0, scale: 0.92, filter: 'blur(4px)' },
  show: (i: number) => ({
    opacity: 1,
    scale: 1,
    filter: 'blur(0px)',
    transition: { type: 'spring' as const, stiffness: 500, damping: 32, delay: i * 0.02 },
  }),
}

export const CardPlaceholderContent = () => (
  <div className="flex flex-col gap-3 px-4">
    <div className="w-full h-3 rounded-full bg-surface-container-high opacity-50" />
    <div className="w-4/5 h-3 rounded-full bg-surface-container-high opacity-40" />
    <div className="w-full h-3 rounded-full bg-surface-container-high opacity-50 mt-2" />
    <div className="w-3/5 h-3 rounded-full bg-surface-container-high opacity-30" />
    <div className="w-4/5 h-3 rounded-full bg-surface-container-high opacity-40" />
    <div className="w-full h-3 rounded-full bg-surface-container-high opacity-50 mt-2" />
    <div className="w-2/3 h-3 rounded-full bg-surface-container-high opacity-30" />
  </div>
)

export const VideoSection = ({
  youtubeId,
  title,
  initialSrc,
  priority,
  hoverScale = false,
}: {
  youtubeId: string
  title: string
  initialSrc?: string | null
  priority?: boolean
  hoverScale?: boolean
}) => (
  <YouTubePlayer
    youtubeId={youtubeId}
    title={title}
    imgSrc={initialSrc}
    priority={priority}
    sizes="(max-width: 768px) 100vw, 50vw"
    hoverScale={hoverScale}
    playButtonSize="sm"
  />
)
