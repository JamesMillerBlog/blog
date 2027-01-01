import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import MtdReadinessPage, { metadata } from './page'

describe('MtdReadinessPage', () => {
  it('sets pre-launch noindex metadata', () => {
    expect(metadata.robots).toEqual({ index: false, follow: false })
    expect(metadata.title).toBe('UK MTD-Readiness Checker for Sole Traders')
  })

  it('renders the tool heading and interactive checker', () => {
    render(<MtdReadinessPage />)
    expect(
      screen.getByRole('heading', { name: 'UK MTD-Readiness Checker for Sole Traders' })
    ).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Business type' })).toBeInTheDocument()
  })
})
