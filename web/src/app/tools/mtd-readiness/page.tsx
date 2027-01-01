import type { Metadata } from 'next'
import type { ReactElement } from 'react'
import { MtdReadinessChecker } from './_components/mtd-readiness-checker'

export const metadata: Metadata = {
  title: 'UK MTD-Readiness Checker for Sole Traders',
  description:
    'Check your UK Making Tax Digital for Income Tax start date, readiness score, and personalised preparation checklist.',
  robots: {
    index: false,
    follow: false,
  },
}

export default function MtdReadinessPage(): ReactElement {
  return (
    <main className="pt-32 pb-20 px-6 max-w-3xl mx-auto space-y-8">
      <header className="space-y-3">
        <p className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
          Free tool
        </p>
        <h1 className="text-3xl md:text-4xl font-extrabold text-on-surface">
          UK MTD-Readiness Checker for Sole Traders
        </h1>
        <p className="text-base text-on-surface-variant">
          Find your HMRC Making Tax Digital for Income Tax start date and get a practical, copyable
          checklist tailored to how you keep records today.
        </p>
      </header>

      <MtdReadinessChecker />
    </main>
  )
}
