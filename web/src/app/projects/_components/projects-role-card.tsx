'use client'

import { motion } from 'framer-motion'
import Link from 'next/link'
import type { Project } from '@/app/projects/data'
import { ui } from '@/i18n/en'
import { ProjectTagBadge } from './project-tag-badge'
import { CARD_VARIANTS, CardPlaceholderContent } from './projects-card-media'
import { YouTubePlayer } from './video-player'

export const RoleCard = ({
  project,
  i,
  onHoverChange,
}: {
  project: Project
  i: number
  onHoverChange?: (h: boolean) => void
}) => {
  const videoSection = project.youtubeId && (
    <YouTubePlayer
      youtubeId={project.youtubeId}
      title={project.title}
      imgSrc={project.image}
      sizes="(max-width: 768px) 100vw, 50vw"
      playButtonSize="sm"
    />
  )

  return (
    <motion.div
      custom={i}
      variants={CARD_VARIANTS}
      initial="hidden"
      animate="show"
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
      className="mb-6 transition-transform duration-300 hover:scale-[1.02]"
    >
      <Link
        href={`/projects/${project.slug}`}
        className="group relative rounded-xl overflow-hidden bg-surface-container-lowest hover:shadow-xl transition-all duration-300 block"
      >
        <div className="absolute inset-y-0 left-0 w-[3px] bg-secondary rounded-full scale-y-0 origin-bottom group-hover:scale-y-100 transition-transform duration-300" />

        <div className="p-6 md:p-8 flex flex-col md:flex-row md:gap-16">
          <div className="md:w-[48%] shrink-0 mb-6 md:mb-0 flex flex-col">
            <span className="px-3 py-1 bg-secondary-container text-on-secondary-container rounded-full text-xs font-bold font-headline uppercase tracking-wider self-start mb-4">
              {project.category}
            </span>
            <h3 className="ds-card-title mb-1">{project.title}</h3>
            <span className="text-xs font-headline font-bold text-secondary uppercase tracking-widest block mb-3">
              / {ui.projects.typeLabel(project.type ?? '')}
            </span>
            <p className="text-on-surface-variant leading-relaxed font-body text-lg mb-6">
              {project.description}
            </p>
            <div className="flex flex-wrap gap-2 mb-6">
              {project.tags.map((tag) => (
                <ProjectTagBadge key={tag} tag={tag} />
              ))}
            </div>
          </div>

          <div className="hidden md:flex md:flex-1 flex-col justify-center">
            {videoSection ?? <CardPlaceholderContent />}
          </div>
        </div>
      </Link>
    </motion.div>
  )
}
