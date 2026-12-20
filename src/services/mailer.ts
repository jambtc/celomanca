import type { Bindings } from '../env'

export type Mail = { to: string; subject: string; text: string }

type MailEnv = Pick<Bindings, 'EMAIL_DEV_LOG' | 'BREVO_API_KEY' | 'MAIL_FROM' | 'MAIL_FROM_NAME'>

export class MailNotConfigured extends Error {}
export class MailNotSent extends Error {}

/** Brevo transactional email API (HTTP: Workers cannot use SMTP). */
export const BREVO_URL = 'https://api.brevo.com/v3/smtp/email'
const SEND_TIMEOUT_MS = 10_000

/**
 * Checked before any flow that sends a link, so a missing provider gives the same answer whether
 * or not the address has an account.
 */
export function mailReady(env: MailEnv): boolean {
  return env.EMAIL_DEV_LOG === '1' || Boolean(env.BREVO_API_KEY?.trim() && env.MAIL_FROM?.trim())
}

/**
 * Outgoing email: through Brevo, or to the log in local development (`EMAIL_DEV_LOG=1`).
 * Errors carry the HTTP status and Brevo's own explanation, never the key or the email.
 */
export async function sendMail(env: MailEnv, mail: Mail): Promise<void> {
  if (env.EMAIL_DEV_LOG === '1') {
    console.log(`[email] to=${mail.to} subject=${JSON.stringify(mail.subject)}\n${mail.text}`)
    return
  }
  const key = env.BREVO_API_KEY?.trim()
  const from = env.MAIL_FROM?.trim()
  if (!key || !from) throw new MailNotConfigured('no email provider configured')

  const response = await fetch(BREVO_URL, {
    method: 'POST',
    headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: from, name: env.MAIL_FROM_NAME?.trim() || 'Celomanca' },
      to: [{ email: mail.to }],
      subject: mail.subject,
      textContent: mail.text,
    }),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  })
  if (response.ok) {
    await response.body?.cancel()
    return
  }
  throw new MailNotSent(`email provider answered ${response.status}: ${await providerReason(response)}`)
}

/** Brevo's `code` and `message` (e.g. key not found, IP not authorised), cut short. */
async function providerReason(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { code?: unknown; message?: unknown }
    return `${String(body.code ?? '')} ${String(body.message ?? '')}`.trim().slice(0, 200) || 'no details'
  } catch {
    return 'no details'
  }
}
