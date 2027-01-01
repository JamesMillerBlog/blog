'use client'

import { useMemo, useState, type FormEvent, type ReactElement } from 'react'
import {
  assessMtdReadiness,
  formatChecklistText,
  submitLeadCapture,
  type BusinessType,
  type QualifyingIncomeBand,
  type ReadinessTier,
  type RecordKeepingMethod,
} from '@/common/utils/mtd-readiness'

const BUSINESS_OPTIONS: readonly { value: BusinessType; label: string }[] = [
  { value: 'sole-trader', label: 'Sole trader' },
  { value: 'landlord', label: 'Landlord (property income)' },
  { value: 'both', label: 'Both sole trader and landlord' },
  { value: 'other', label: 'Other (not sole trader/landlord)' },
]

const INCOME_OPTIONS: readonly { value: QualifyingIncomeBand; label: string }[] = [
  { value: 'over-50k', label: 'Over GBP 50,000' },
  { value: '30k-to-50k', label: 'GBP 30,001 to 50,000' },
  { value: '20k-to-30k', label: 'GBP 20,001 to 30,000' },
  { value: 'under-20k', label: 'GBP 20,000 or under' },
]

const RECORD_OPTIONS: readonly { value: RecordKeepingMethod; label: string }[] = [
  { value: 'mtd-software', label: 'HMRC-recognised MTD software' },
  { value: 'accountant', label: 'Accountant or bookkeeper manages records' },
  { value: 'spreadsheets', label: 'Spreadsheets' },
  { value: 'paper', label: 'Paper records or bank statements' },
]

const TIER_LABELS: Record<ReadinessTier, string> = {
  ready: 'Ready',
  'almost-ready': 'Almost ready',
  'action-needed': 'Action needed',
}

const CAPTURE_ENDPOINT = process.env.NEXT_PUBLIC_MTD_CAPTURE_URL ?? ''

export const MtdReadinessChecker = (): ReactElement => {
  const [businessType, setBusinessType] = useState<BusinessType>('sole-trader')
  const [qualifyingIncome, setQualifyingIncome] = useState<QualifyingIncomeBand>('over-50k')
  const [recordKeeping, setRecordKeeping] = useState<RecordKeepingMethod>('spreadsheets')
  const [separateBankAccount, setSeparateBankAccount] = useState(false)
  const [vatRegistered, setVatRegistered] = useState(false)

  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle')
  const [email, setEmail] = useState('')
  const [consent, setConsent] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [leadMessage, setLeadMessage] = useState<string | null>(null)
  const [leadIsError, setLeadIsError] = useState(false)

  const assessment = useMemo(
    () =>
      assessMtdReadiness({
        businessType,
        qualifyingIncome,
        recordKeeping,
        separateBankAccount,
        vatRegistered,
      }),
    [businessType, qualifyingIncome, recordKeeping, separateBankAccount, vatRegistered]
  )

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(formatChecklistText(assessment))
      setCopyStatus('copied')
    } catch {
      setCopyStatus('error')
    }
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    setSubmitting(true)
    setLeadMessage(null)
    setLeadIsError(false)
    const result = await submitLeadCapture({
      email,
      consent,
      assessment,
      endpoint: CAPTURE_ENDPOINT,
    })
    setSubmitting(false)
    if (!result.ok) {
      setLeadIsError(true)
      setLeadMessage(
        result.error === 'submit_failed'
          ? 'Could not send your checklist right now. Please copy it above instead.'
          : result.error
      )
      return
    }
    if (result.delivered) {
      setLeadMessage('Checklist sent. Check your inbox shortly.')
      return
    }
    setLeadMessage(
      'Email delivery is not enabled yet. Use the Copy checklist button above to save your personalised plan.'
    )
  }

  return (
    <div className="space-y-8">
      <section className="rounded-2xl bg-surface-container-low p-6 md:p-8 space-y-6">
        <h2 className="text-xl font-bold text-on-surface">1. Your tax profile</h2>

        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-on-surface">Business type</legend>
          <select
            aria-label="Business type"
            value={businessType}
            onChange={(e) => setBusinessType(e.target.value as BusinessType)}
            className="w-full rounded-xl bg-surface-container-lowest px-4 py-3 text-sm text-on-surface"
          >
            {BUSINESS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-on-surface">
            Qualifying annual gross income
          </legend>
          <select
            aria-label="Qualifying annual gross income"
            value={qualifyingIncome}
            onChange={(e) => setQualifyingIncome(e.target.value as QualifyingIncomeBand)}
            className="w-full rounded-xl bg-surface-container-lowest px-4 py-3 text-sm text-on-surface"
          >
            {INCOME_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-on-surface">Current record-keeping</legend>
          <select
            aria-label="Current record-keeping"
            value={recordKeeping}
            onChange={(e) => setRecordKeeping(e.target.value as RecordKeepingMethod)}
            className="w-full rounded-xl bg-surface-container-lowest px-4 py-3 text-sm text-on-surface"
          >
            {RECORD_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-on-surface">Additional setup</legend>
          <label className="flex items-center gap-3 text-sm text-on-surface">
            <input
              type="checkbox"
              checked={separateBankAccount}
              onChange={(e) => setSeparateBankAccount(e.target.checked)}
              className="h-4 w-4 rounded"
            />
            <span>I use a separate business bank account</span>
          </label>
          <label className="flex items-center gap-3 text-sm text-on-surface">
            <input
              type="checkbox"
              checked={vatRegistered}
              onChange={(e) => setVatRegistered(e.target.checked)}
              className="h-4 w-4 rounded"
            />
            <span>I am already VAT registered</span>
          </label>
        </fieldset>
      </section>

      <section aria-live="polite" className="rounded-2xl bg-surface-container p-6 md:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-on-surface">2. Your readiness result</h2>
          <span className="rounded-full bg-surface-container-highest px-3 py-1 text-xs font-bold text-on-surface">
            {TIER_LABELS[assessment.tier]} ({assessment.score}/100)
          </span>
        </div>

        <p className="text-sm font-semibold text-on-surface">
          {assessment.mandateDate
            ? `Mandate date: ${assessment.mandateDate} (${assessment.cohort})`
            : 'Cohort: not currently mandated'}
        </p>

        <p className="text-sm text-on-surface-variant">{assessment.summary}</p>

        <ol className="list-decimal space-y-2 pl-5 text-sm text-on-surface">
          {assessment.checklist.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>

        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={handleCopy}
            className="rounded-xl bg-on-surface px-5 py-2.5 text-sm font-semibold text-surface transition-opacity hover:opacity-90"
          >
            Copy checklist
          </button>
          {copyStatus === 'copied' && (
            <span className="text-sm text-on-surface-variant">Checklist copied to clipboard.</span>
          )}
          {copyStatus === 'error' && (
            <span className="text-sm text-on-surface-variant">
              Clipboard unavailable. Please select and copy the steps above.
            </span>
          )}
        </div>

        <p className="text-xs text-on-surface-variant">{assessment.disclaimer}</p>
      </section>

      <section className="rounded-2xl bg-surface-container-low p-6 md:p-8 space-y-4">
        <h2 className="text-xl font-bold text-on-surface">3. Save a copy by email (optional)</h2>
        <p className="text-sm text-on-surface-variant">
          Your email is only used to send this checklist when email capture is enabled. Nothing is
          sent unless you explicitly opt in below.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <label className="block space-y-1.5 text-sm font-semibold text-on-surface">
            <span>Email address</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl bg-surface-container-lowest px-4 py-3 text-sm font-normal text-on-surface"
            />
          </label>

          <label className="flex items-start gap-3 text-sm text-on-surface">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-1 h-4 w-4 rounded"
            />
            <span>
              I give explicit UK GDPR consent to use my email address solely to receive this MTD
              readiness checklist.
            </span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-on-surface px-5 py-2.5 text-sm font-semibold text-surface transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {submitting ? 'Sending...' : 'Email me this checklist'}
          </button>

          {leadMessage && (
            <p role={leadIsError ? 'alert' : 'status'} className="text-sm text-on-surface-variant">
              {leadMessage}
            </p>
          )}
        </form>
      </section>
    </div>
  )
}
