'use client'

import { useState } from 'react'
import Image from 'next/image'
import { Project } from '@/app/projects/data'

const youtubeThumbnail = (youtubeId: string, quality: 'max' | 'hq' = 'max') =>
  `https://img.youtube.com/vi/${youtubeId}/${quality === 'max' ? 'maxresdefault' : 'hqdefault'}.jpg`

const PlayButton = ({ size = 'md' }: { size?: 'sm' | 'md' }) => {
  const dims = size === 'sm' ? 'w-14 h-14' : 'w-16 h-16'
  const iconDims = size === 'sm' ? 'w-5 h-5' : 'w-6 h-6'
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black/20 hover:bg-black/30 transition-colors">
      <div
        className={`${dims} rounded-full bg-on-surface/90 flex items-center justify-center shadow-lg`}
      >
        <svg className={`${iconDims} text-surface ml-1`} fill="currentColor" viewBox="0 0 24 24">
          <path d="M8 5v14l11-7z" />
        </svg>
      </div>
    </div>
  )
}

type YouTubePlayerProps = {
  youtubeId: string
  title: string
  imgSrc?: string | null
  priority?: boolean
  sizes?: string
  className?: string
  hoverScale?: boolean
  playButtonSize?: 'sm' | 'md'
  onPlayClick?: () => void
}

const ThumbnailOverlay = ({
  title,
  imgSrc,
  youtubeId,
  sizes,
  priority,
  hoverScale,
  playButtonSize,
  onPlay,
}: {
  title: string
  imgSrc: string
  youtubeId: string
  sizes: string
  priority?: boolean
  hoverScale: boolean
  playButtonSize: 'sm' | 'md'
  onPlay: () => void
}) => {
  const [imageLoaded, setImageLoaded] = useState(false)
  const [src, setSrc] = useState(imgSrc)

  return (
    <>
      {!imageLoaded && <div className="absolute inset-0 bg-surface-container animate-pulse" />}
      <Image
        src={src}
        alt={title}
        onLoad={() => setImageLoaded(true)}
        onError={() => {
          setSrc(youtubeThumbnail(youtubeId, 'hq'))
          setImageLoaded(true)
        }}
        fill
        sizes={sizes}
        priority={priority}
        className={`object-cover transition-all duration-500 ${hoverScale ? 'group-hover:scale-[1.02]' : ''} ${imageLoaded ? 'opacity-100' : 'opacity-0'}`}
      />
      {imageLoaded && (
        <button
          type="button"
          aria-label={`Play video: ${title}`}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            onPlay()
          }}
          className="absolute inset-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
        >
          <PlayButton size={playButtonSize} />
        </button>
      )}
    </>
  )
}

export const YouTubePlayer = ({
  youtubeId,
  title,
  imgSrc: externalSrc,
  priority,
  sizes = '(max-width: 768px) 100vw, 50vw',
  className = '',
  hoverScale = false,
  playButtonSize = 'md',
  onPlayClick,
}: YouTubePlayerProps) => {
  const [playing, setPlaying] = useState(false)
  const thumbSrc = externalSrc || youtubeThumbnail(youtubeId)

  const handlePlay = () => {
    if (onPlayClick) onPlayClick()
    else setPlaying(true)
  }

  return (
    <div
      className={`relative w-full aspect-video rounded-lg overflow-hidden bg-surface-container-low ${className}`}
    >
      {playing ? (
        <iframe
          src={`https://www.youtube.com/embed/${youtubeId}?autoplay=1`}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          className="absolute inset-0 w-full h-full border-0"
        />
      ) : (
        <ThumbnailOverlay
          title={title}
          imgSrc={thumbSrc}
          youtubeId={youtubeId}
          sizes={sizes}
          priority={priority}
          hoverScale={hoverScale}
          playButtonSize={playButtonSize}
          onPlay={handlePlay}
        />
      )}
    </div>
  )
}

const NoMedia = () => (
  <div className="aspect-video rounded-xl bg-surface-container-low flex items-center justify-center">
    <span className="text-on-surface-variant font-body text-sm">No media yet</span>
  </div>
)

export const VideoPlayer = ({ project, priority }: { project: Project; priority?: boolean }) => {
  if (!project.youtubeId) return <NoMedia />

  return (
    <YouTubePlayer
      youtubeId={project.youtubeId}
      title={project.title}
      imgSrc={project.image ?? `https://img.youtube.com/vi/${project.youtubeId}/maxresdefault.jpg`}
      priority={priority}
      sizes="(max-width: 768px) 100vw, 800px"
      className="rounded-xl cursor-pointer"
      playButtonSize="md"
    />
  )
}
