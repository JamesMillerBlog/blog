import * as Sentry from '@sentry/nextjs'
import { sentryEnvironment } from '@/common/utils/runtime-environment'

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  // Derived from the hostname so one production build can be promoted between environments.
  environment: sentryEnvironment(
    typeof window === 'undefined' ? undefined : window.location.hostname,
    process.env.NEXT_PUBLIC_ENVIRONMENT
  ),
  enabled: process.env.NODE_ENV === 'production',
  tracesSampleRate: 0.2,
  replaysSessionSampleRate: 0.05,
  replaysOnErrorSampleRate: 1.0,
  integrations: [Sentry.replayIntegration({ maskAllText: false, blockAllMedia: false })],
})

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart
