import type { RateLimiter } from './lib/rateLimit'

/** Values from `.dev.vars` (local) or `wrangler secret put` / vars (prod). */
export type Secrets = {
  /** '1' = write outgoing emails to the log instead of sending them. Local development only. */
  EMAIL_DEV_LOG?: string
  /** Brevo API key (`wrangler secret put BREVO_API_KEY --env production`). */
  BREVO_API_KEY?: string
  /** Sender address and name of outgoing emails (vars). */
  MAIL_FROM?: string
  MAIL_FROM_NAME?: string
  /** Shown in the privacy notice. */
  PRIVACY_CONTROLLER?: string
  PRIVACY_CONTACT?: string
}

/** Typed here as optional: `wrangler types` reads them from the config and the local `.dev.vars`. */
type Configured = 'EMAIL_DEV_LOG' | 'LOGIN_RATE_LIMITER' | 'SIGNUP_RATE_LIMITER' | 'RESET_RATE_LIMITER' | 'PRIVACY_CONTROLLER' | 'PRIVACY_CONTACT' | 'MAIL_FROM' | 'MAIL_FROM_NAME'

export type Bindings = Omit<CloudflareBindings, Configured> &
  Secrets & {
    LOGIN_RATE_LIMITER?: RateLimiter
    SIGNUP_RATE_LIMITER?: RateLimiter
    RESET_RATE_LIMITER?: RateLimiter
  }

export type SessionUser = { id: number; email: string }

export type AppEnv = {
  Bindings: Bindings
  Variables: {
    user: SessionUser | null
  }
}
