import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MtdReadinessChecker } from './mtd-readiness-checker'

describe('MtdReadinessChecker', () => {
  it('updates cohort and readiness score as answers change', async () => {
    const user = userEvent.setup()
    render(<MtdReadinessChecker />)

    expect(screen.getByText(/Mandate date: 2026-04-06/)).toBeInTheDocument()

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Qualifying annual gross income' }),
      '30k-to-50k'
    )
    expect(screen.getByText(/Mandate date: 2027-04-06/)).toBeInTheDocument()

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Current record-keeping' }),
      'mtd-software'
    )
    await user.click(screen.getByRole('checkbox', { name: /separate business bank account/i }))
    await user.click(screen.getByRole('checkbox', { name: /VAT registered/i }))
    expect(screen.getByText(/Ready \(100\/100\)/)).toBeInTheDocument()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Business type' }), 'other')
    expect(screen.getByText(/Cohort: not currently mandated/)).toBeInTheDocument()
  })

  it('copies checklist text and handles clipboard errors', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    render(<MtdReadinessChecker />)
    await user.click(screen.getByRole('button', { name: 'Copy checklist' }))
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Checklist copied to clipboard.')).toBeInTheDocument()

    writeText.mockRejectedValueOnce(new Error('denied'))
    await user.click(screen.getByRole('button', { name: 'Copy checklist' }))
    expect(await screen.findByText(/Clipboard unavailable/i)).toBeInTheDocument()
  })

  it('keeps GDPR consent unchecked by default and falls back offline with zero fetches', async () => {
    const user = userEvent.setup()
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    render(<MtdReadinessChecker />)
    const consentCheckbox = screen.getByRole('checkbox', { name: /explicit UK GDPR consent/i })
    expect(consentCheckbox).not.toBeChecked()

    await user.type(screen.getByRole('textbox', { name: 'Email address' }), 'trader@example.com')
    await user.click(screen.getByRole('button', { name: 'Email me this checklist' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/GDPR opt-in consent/i)

    await user.click(consentCheckbox)
    await user.click(screen.getByRole('button', { name: 'Email me this checklist' }))
    expect(await screen.findByRole('status')).toHaveTextContent(
      /Email delivery is not enabled yet/i
    )
    expect(fetchSpy).not.toHaveBeenCalled()

    fetchSpy.mockRestore()
  })
})
