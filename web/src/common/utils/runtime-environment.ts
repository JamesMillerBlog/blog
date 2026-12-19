export type RuntimeEnvironment = 'production' | 'staging' | 'development'

const PRODUCTION_HOSTS = ['jamesmiller.blog', 'www.jamesmiller.blog']
const STAGING_HOST = 'staging.jamesmiller.blog'

const normalise = (hostname: string): string => hostname.toLowerCase().replace(/\.$/, '')

/**
 * Maps the hostname the site is served from to its environment, so one production build
 * can be promoted between environments and still tag Sentry events correctly.
 * Anything that is not an exact production host or a staging host (or a subdomain of it)
 * is development, so look-alike hosts such as evil-jamesmiller.blog never match.
 */
export const environmentForHost = (hostname: string): RuntimeEnvironment => {
  const host = normalise(hostname)
  if (PRODUCTION_HOSTS.includes(host)) return 'production'
  if (host === STAGING_HOST || host.endsWith(`.${STAGING_HOST}`)) return 'staging'
  return 'development'
}

const isRuntimeEnvironment = (value: string | undefined): value is RuntimeEnvironment =>
  value === 'production' || value === 'staging' || value === 'development'

/** Hostname when running in a browser, else the build-time value (server render, tests). */
export const sentryEnvironment = (
  hostname: string | undefined,
  buildTimeEnvironment: string | undefined
): RuntimeEnvironment => {
  if (hostname !== undefined) return environmentForHost(hostname)
  return isRuntimeEnvironment(buildTimeEnvironment) ? buildTimeEnvironment : 'development'
}
