export type BusinessType = 'sole-trader' | 'landlord' | 'both' | 'other'
export type QualifyingIncomeBand = 'over-50k' | '30k-to-50k' | '20k-to-30k' | 'under-20k'
export type RecordKeepingMethod = 'mtd-software' | 'spreadsheets' | 'paper' | 'accountant'
export type MtdCohort = 'april-2026' | 'april-2027' | 'april-2028' | 'not-mandated'
export type ReadinessTier = 'ready' | 'almost-ready' | 'action-needed'

export interface MtdAssessmentInput {
  businessType: BusinessType
  qualifyingIncome: QualifyingIncomeBand
  recordKeeping: RecordKeepingMethod
  separateBankAccount: boolean
  vatRegistered: boolean
}

export interface MtdAssessment {
  cohort: MtdCohort
  mandateDate: string | null
  score: number
  tier: ReadinessTier
  summary: string
  checklist: string[]
  disclaimer: string
}

export interface LeadValidationInput {
  email: string
  consent: boolean
  endpoint?: string
}

export type LeadValidationResult =
  | { ok: true; mode: 'offline-copy-only'; email: string }
  | { ok: true; mode: 'https-post'; email: string; endpoint: string }
  | { ok: false; error: string }

export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string }
) => Promise<{ ok: boolean; status: number }>

export interface LeadSubmissionInput {
  email: string
  consent: boolean
  assessment: MtdAssessment
  endpoint?: string
  fetchImpl?: FetchLike
}

export type LeadSubmissionResult =
  | { ok: true; delivered: true }
  | { ok: true; delivered: false; reason: 'capture_not_configured' }
  | { ok: false; delivered: false; error: string }

const BUSINESS_TYPES: readonly BusinessType[] = ['sole-trader', 'landlord', 'both', 'other']
const INCOME_BANDS: readonly QualifyingIncomeBand[] = [
  'over-50k',
  '30k-to-50k',
  '20k-to-30k',
  'under-20k',
]
const RECORD_METHODS: readonly RecordKeepingMethod[] = [
  'mtd-software',
  'spreadsheets',
  'paper',
  'accountant',
]

const RECORD_SCORES: Record<RecordKeepingMethod, number> = {
  'mtd-software': 55,
  accountant: 45,
  spreadsheets: 30,
  paper: 10,
}

const COHORT_DATES: Record<Exclude<MtdCohort, 'not-mandated'>, string> = {
  'april-2026': '2026-04-06',
  'april-2027': '2027-04-06',
  'april-2028': '2028-04-06',
}

const INCOME_TO_COHORT: Record<Exclude<QualifyingIncomeBand, 'under-20k'>, MtdCohort> = {
  'over-50k': 'april-2026',
  '30k-to-50k': 'april-2027',
  '20k-to-30k': 'april-2028',
}

const DISCLAIMER =
  'Guidance only, not regulated tax advice. Confirm your obligations with HMRC or a qualified accountant.'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

const validateAssessmentInput = (input: MtdAssessmentInput): void => {
  if (!BUSINESS_TYPES.includes(input.businessType)) {
    throw new Error(`Invalid businessType: ${String(input.businessType)}`)
  }
  if (!INCOME_BANDS.includes(input.qualifyingIncome)) {
    throw new Error(`Invalid qualifyingIncome: ${String(input.qualifyingIncome)}`)
  }
  if (!RECORD_METHODS.includes(input.recordKeeping)) {
    throw new Error(`Invalid recordKeeping: ${String(input.recordKeeping)}`)
  }
  if (typeof input.separateBankAccount !== 'boolean') {
    throw new Error('separateBankAccount must be a boolean')
  }
  if (typeof input.vatRegistered !== 'boolean') {
    throw new Error('vatRegistered must be a boolean')
  }
}

const resolveCohort = (
  businessType: BusinessType,
  qualifyingIncome: QualifyingIncomeBand
): { cohort: MtdCohort; mandateDate: string | null } => {
  if (businessType === 'other' || qualifyingIncome === 'under-20k') {
    return { cohort: 'not-mandated', mandateDate: null }
  }
  const cohort = INCOME_TO_COHORT[qualifyingIncome]
  if (cohort === 'not-mandated') {
    return { cohort: 'not-mandated', mandateDate: null }
  }
  return { cohort, mandateDate: COHORT_DATES[cohort] }
}

const computeScore = (input: MtdAssessmentInput): number => {
  const base = RECORD_SCORES[input.recordKeeping]
  const bankBonus = input.separateBankAccount ? 25 : 0
  const vatBonus = input.vatRegistered ? 20 : input.recordKeeping === 'mtd-software' ? 10 : 0
  return Math.max(0, Math.min(100, base + bankBonus + vatBonus))
}

const buildChecklist = (
  input: MtdAssessmentInput,
  cohort: MtdCohort,
  mandateDate: string | null
): string[] => {
  const items: string[] = []
  if (input.recordKeeping !== 'mtd-software') {
    items.push(
      'Move digital records into HMRC-recognised MTD for Income Tax software (or bridging software if you use spreadsheets).'
    )
  }
  if (!input.separateBankAccount) {
    items.push(
      'Open or dedicate a separate business bank account to keep self-employment or property transactions easy to reconcile.'
    )
  }
  if (cohort !== 'not-mandated' && mandateDate) {
    items.push(
      `Plan your HMRC MTD for Income Tax sign-up ahead of ${mandateDate} and map your quarterly update calendar.`
    )
  } else {
    items.push(
      'Review your gross qualifying income each tax year in case you cross an HMRC MTD threshold later.'
    )
  }
  items.push(
    'Prepare a simple workflow for quarterly income and expense updates plus your end-of-year Final Declaration.'
  )
  return items
}

const buildSummary = (
  cohort: MtdCohort,
  mandateDate: string | null,
  tier: ReadinessTier
): string => {
  const timing =
    cohort === 'not-mandated' || !mandateDate
      ? 'Based on your answers, you are not currently mandated for MTD for Income Tax.'
      : `Based on your answers, your HMRC MTD for Income Tax start date is ${mandateDate}.`
  const status: Record<ReadinessTier, string> = {
    ready: 'Your setup looks ready for digital quarterly reporting.',
    'almost-ready': 'You have solid foundations with a few practical gaps to close.',
    'action-needed': 'Start early to move records and routines into place before the deadline.',
  }
  return `${timing} ${status[tier]}`
}

export const assessMtdReadiness = (input: MtdAssessmentInput): MtdAssessment => {
  validateAssessmentInput(input)
  const { cohort, mandateDate } = resolveCohort(input.businessType, input.qualifyingIncome)
  const score = computeScore(input)
  const tier: ReadinessTier = score >= 80 ? 'ready' : score >= 50 ? 'almost-ready' : 'action-needed'
  return {
    cohort,
    mandateDate,
    score,
    tier,
    summary: buildSummary(cohort, mandateDate, tier),
    checklist: buildChecklist(input, cohort, mandateDate),
    disclaimer: DISCLAIMER,
  }
}

export const formatChecklistText = (assessment: MtdAssessment): string => {
  const dateLine = assessment.mandateDate ? assessment.mandateDate : 'Not mandated'
  const numbered = assessment.checklist.map((item, idx) => `${idx + 1}. ${item}`).join('\n')
  return [
    'UK MTD for Income Tax Readiness Checklist',
    `Cohort: ${assessment.cohort}`,
    `Mandate date: ${dateLine}`,
    `Score: ${assessment.score}/100 (${assessment.tier})`,
    '',
    assessment.summary,
    '',
    'Next steps:',
    numbered,
    '',
    assessment.disclaimer,
  ].join('\n')
}

export const validateLeadSubmission = (input: LeadValidationInput): LeadValidationResult => {
  const email = typeof input.email === 'string' ? input.email.trim() : ''
  if (!email || email.length > 254 || /[\u0000-\u001f\u007f]/.test(email)) {
    return { ok: false, error: 'Please enter a valid email address.' }
  }
  if (!EMAIL_PATTERN.test(email)) {
    return { ok: false, error: 'Please enter a valid email address.' }
  }
  if (input.consent !== true) {
    return { ok: false, error: 'Please confirm GDPR opt-in consent before continuing.' }
  }
  const rawEndpoint = typeof input.endpoint === 'string' ? input.endpoint.trim() : ''
  if (!rawEndpoint) {
    return { ok: true, mode: 'offline-copy-only', email }
  }
  try {
    const parsed = new URL(rawEndpoint)
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'Capture endpoint must use HTTPS.' }
    }
    return { ok: true, mode: 'https-post', email, endpoint: parsed.toString() }
  } catch {
    return { ok: false, error: 'Capture endpoint must be a valid HTTPS URL.' }
  }
}

export const submitLeadCapture = async (
  input: LeadSubmissionInput
): Promise<LeadSubmissionResult> => {
  const validation = validateLeadSubmission({
    email: input.email,
    consent: input.consent,
    endpoint: input.endpoint,
  })
  if (!validation.ok) {
    return { ok: false, delivered: false, error: validation.error }
  }
  if (validation.mode === 'offline-copy-only') {
    return { ok: true, delivered: false, reason: 'capture_not_configured' }
  }
  const fetchFn: FetchLike = input.fetchImpl ?? fetch
  try {
    const res = await fetchFn(validation.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: validation.email,
        consent: true,
        cohort: input.assessment.cohort,
        mandateDate: input.assessment.mandateDate,
        score: input.assessment.score,
        tier: input.assessment.tier,
        source: 'mtd-readiness-checker',
      }),
    })
    return res.ok
      ? { ok: true, delivered: true }
      : { ok: false, delivered: false, error: 'submit_failed' }
  } catch {
    return { ok: false, delivered: false, error: 'submit_failed' }
  }
}
