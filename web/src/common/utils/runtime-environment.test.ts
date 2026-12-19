import { describe, it, expect } from 'vitest'
import { environmentForHost, sentryEnvironment } from './runtime-environment'

describe('environmentForHost', () => {
  it.each([
    ['jamesmiller.blog', 'production'],
    ['www.jamesmiller.blog', 'production'],
    ['JamesMiller.Blog', 'production'],
    ['jamesmiller.blog.', 'production'],
    ['staging.jamesmiller.blog', 'staging'],
    ['pr-12.staging.jamesmiller.blog', 'staging'],
    ['a.b.staging.jamesmiller.blog', 'staging'],
    ['localhost', 'development'],
    ['127.0.0.1', 'development'],
    ['', 'development'],
    ['evil-jamesmiller.blog', 'development'],
    ['jamesmiller.blog.evil.com', 'development'],
    ['staging.jamesmiller.blog.evil.com', 'development'],
    ['evilstaging.jamesmiller.blog', 'development'],
    ['notwww.jamesmiller.blog', 'development'],
    ['blog.jamesmiller.blog', 'development'],
  ])('maps %j to %s', (hostname, expected) => {
    expect(environmentForHost(hostname)).toBe(expected)
  })
})

describe('sentryEnvironment', () => {
  it('uses the hostname when there is one', () => {
    expect(sentryEnvironment('staging.jamesmiller.blog', 'production')).toBe('staging')
  })

  it('falls back to the build-time value when there is no hostname', () => {
    expect(sentryEnvironment(undefined, 'staging')).toBe('staging')
    expect(sentryEnvironment(undefined, 'production')).toBe('production')
  })

  it('falls back to development for unknown or missing build-time values', () => {
    expect(sentryEnvironment(undefined, 'qa')).toBe('development')
    expect(sentryEnvironment(undefined, undefined)).toBe('development')
  })
})
