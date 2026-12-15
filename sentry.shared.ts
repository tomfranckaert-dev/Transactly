// Shared Sentry options. Sentry stays OFF until a DSN is set (NEXT_PUBLIC_SENTRY_DSN),
// so local development and forks without an account are unaffected.
// Privacy (AVG): no default PII, no session replay, request bodies and cookies are not sent.
export const sentryDsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

export const sentryOptions = {
  dsn: sentryDsn,
  enabled: Boolean(sentryDsn),
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV,
  tracesSampleRate: 0.1,
  sendDefaultPii: false,
};
