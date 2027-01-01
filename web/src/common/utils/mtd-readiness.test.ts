import { describe, expect, it, vi } from 'vitest'
import {
  assessMtdReadiness,
  formatChecklistText,
  submitLeadCapture,
  validateLeadSubmission,
  type MtdAssessmentInput,
} from './mtd-readiness'

const makeInput = (overrides: Partial<MtdAssessmentInput> = {}): MtdAssessmentInput => ({
  businessType: 'sole-trader',
  qualifyingIncome: 'over-50k',
  recordKeeping: 'spreadsheets',
  separateBankAccount: true,
  vatRegistered: false,
  ...overrides,
})

describe('assessMtdReadiness', () => {
  it('maps qualifying income bands to HMRC statutory start dates', () => {
    expect(assessMtdReadiness(makeInput({ qualifyingIncome: 'over-50k' }))).toMatchObject({
      cohort: 'april-2026',
      mandateDate: '2026-04-06',
    })
    expect(assessMtdReadiness(makeInput({ qualifyingIncome: '30k-to-50k' }))).toMatchObject({
      cohort: 'april-2027',
      mandateDate: '2027-04-06',
    })
    expect(assessMtdReadiness(makeInput({ qualifyingIncome: '20k-to-30k' }))).toMatchObject({
      cohort: 'april-2028',
      mandateDate: '2028-04-06',
    })
    expect(assessMtdReadiness(makeInput({ qualifyingIncome: 'under-20k' }))).toMatchObject({
      cohort: 'not-mandated',
      mandateDate: null,
    })
    expect(
      assessMtdReadiness(makeInput({ businessType: 'other', qualifyingIncome: 'over-50k' }))
    ).toMatchObject({
      cohort: 'not-mandated',
      mandateDate: null,
    })
  })

  it('scores readiness tiers deterministically across record-keeping methods', () => {
    const ready = assessMtdReadiness(
      makeInput({ recordKeeping: 'mtd-software', separateBankAccount: true, vatRegistered: true })
    )
    expect(ready.score).toBe(100)
    expect(ready.tier).toBe('ready')

    const mtdNoVat = assessMtdReadiness(
      makeInput({ recordKeeping: 'mtd-software', separateBankAccount: false, vatRegistered: false })
    )
    expect(mtdNoVat.score).toBe(65)
    expect(mtdNoVat.tier).toBe('almost-ready')

    const accountant = assessMtdReadiness(
      makeInput({ recordKeeping: 'accountant', separateBankAccount: true, vatRegistered: false })
    )
    expect(accountant.score).toBe(70)
    expect(accountant.tier).toBe('almost-ready')

    const paper = assessMtdReadiness(
      makeInput({
        businessType: 'both',
        recordKeeping: 'paper',
        separateBankAccount: false,
        vatRegistered: false,
      })
    )
    expect(paper.score).toBe(10)
    expect(paper.tier).toBe('action-needed')
    expect(paper.checklist.length).toBeGreaterThanOrEqual(3)
    expect(paper.disclaimer).toMatch(/guidance only/i)
  })

  it('throws on invalid enum or boolean inputs', () => {
    expect(() =>
      assessMtdReadiness(
        makeInput({ businessType: 'company' as MtdAssessmentInput['businessType'] })
      )
    ).toThrow(/businessType/)
    expect(() =>
      assessMtdReadiness(
        makeInput({ qualifyingIncome: 'huge' as MtdAssessmentInput['qualifyingIncome'] })
      )
    ).toThrow(/qualifyingIncome/)
    expect(() =>
      assessMtdReadiness(
        makeInput({ recordKeeping: 'memory' as MtdAssessmentInput['recordKeeping'] })
      )
    ).toThrow(/recordKeeping/)
    expect(() =>
      assessMtdReadiness(makeInput({ separateBankAccount: 'yes' as unknown as boolean }))
    ).toThrow(/separateBankAccount/)
    expect(() => assessMtdReadiness(makeInput({ vatRegistered: 1 as unknown as boolean }))).toThrow(
      /vatRegistered/
    )
  })
})

describe('formatChecklistText', () => {
  it('formats mandated and not-mandated assessments with zero links', () => {
    const mandated = assessMtdReadiness(
      makeInput({ recordKeeping: 'paper', separateBankAccount: false })
    )
    const text = formatChecklistText(mandated)
    expect(text).toContain('2026-04-06')
    expect(text).toContain('1. ')
    expect(text).toContain(mandated.disclaimer)
    expect(text).not.toMatch(/https?:\/\//i)

    const notMandated = assessMtdReadiness(makeInput({ qualifyingIncome: 'under-20k' }))
    expect(formatChecklistText(notMandated)).toContain('Not mandated')
  })
})

describe('validateLeadSubmission', () => {
  it('rejects invalid emails, missing consent, and non-HTTPS endpoints', () => {
    expect(validateLeadSubmission({ email: '', consent: true }).ok).toBe(false)
    expect(validateLeadSubmission({ email: 'not-an-email', consent: true }).ok).toBe(false)
    expect(
      validateLeadSubmission({ email: `${'a'.repeat(250)}@example.com`, consent: true }).ok
    ).toBe(false)
    expect(validateLeadSubmission({ email: 'user\n@example.com', consent: true }).ok).toBe(false)
    expect(validateLeadSubmission({ email: 'trader@example.com', consent: false }).ok).toBe(false)
    expect(
      validateLeadSubmission({
        email: 'trader@example.com',
        consent: true,
        endpoint: 'http://insecure.example/leads',
      }).ok
    ).toBe(false)
    expect(
      validateLeadSubmission({
        email: 'trader@example.com',
        consent: true,
        endpoint: 'javascript:alert(1)',
      }).ok
    ).toBe(false)
    expect(
      validateLeadSubmission({
        email: 'trader@example.com',
        consent: true,
        endpoint: 'not a url',
      }).ok
    ).toBe(false)
  })

  it('returns offline-copy-only when endpoint is empty and https-post when valid', () => {
    expect(
      validateLeadSubmission({ email: ' trader@example.com ', consent: true, endpoint: '  ' })
    ).toEqual({
      ok: true,
      mode: 'offline-copy-only',
      email: 'trader@example.com',
    })
    expect(
      validateLeadSubmission({
        email: 'trader@example.com',
        consent: true,
        endpoint: 'https://leads.example.invalid/mtd',
      })
    ).toEqual({
      ok: true,
      mode: 'https-post',
      email: 'trader@example.com',
      endpoint: 'https://leads.example.invalid/mtd',
    })
  })
})

describe('submitLeadCapture', () => {
  it('returns validation failure without calling fetchImpl', async () => {
    const fetchImpl = vi.fn()
    const result = await submitLeadCapture({
      email: 'bad',
      consent: true,
      assessment: assessMtdReadiness(makeInput()),
      endpoint: 'https://leads.example.invalid/mtd',
      fetchImpl,
    })
    expect(result.ok).toBe(false)
    expect(result.delivered).toBe(false)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('makes zero network calls when endpoint is unset', async () => {
    const fetchImpl = vi.fn()
    const result = await submitLeadCapture({
      email: 'trader@example.com',
      consent: true,
      assessment: assessMtdReadiness(makeInput()),
      endpoint: '',
      fetchImpl,
    })
    expect(result).toEqual({ ok: true, delivered: false, reason: 'capture_not_configured' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('posts JSON payload over HTTPS and handles non-2xx and thrown errors', async () => {
    const assessment = assessMtdReadiness(makeInput())
    const okFetch = vi.fn().mockResolvedValue({ ok: true, status: 200 })
    const okResult = await submitLeadCapture({
      email: 'trader@example.com',
      consent: true,
      assessment,
      endpoint: 'https://leads.example.invalid/mtd',
      fetchImpl: okFetch,
    })
    expect(okResult).toEqual({ ok: true, delivered: true })
    expect(okFetch).toHaveBeenCalledTimes(1)

    const badStatusFetch = vi.fn().mockResolvedValue({ ok: false, status: 500 })
    const badStatusResult = await submitLeadCapture({
      email: 'trader@example.com',
      consent: true,
      assessment,
      endpoint: 'https://leads.example.invalid/mtd',
      fetchImpl: badStatusFetch,
    })
    expect(badStatusResult).toEqual({ ok: false, delivered: false, error: 'submit_failed' })

    const throwingFetch = vi.fn().mockRejectedValue(new Error('offline'))
    const thrownResult = await submitLeadCapture({
      email: 'trader@example.com',
      consent: true,
      assessment,
      endpoint: 'https://leads.example.invalid/mtd',
      fetchImpl: throwingFetch,
    })
    expect(thrownResult).toEqual({ ok: false, delivered: false, error: 'submit_failed' })
  })
})
