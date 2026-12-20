import { Hono, type Context } from 'hono'
import { deleteCookie, getCookie } from 'hono/cookie'
import type { AppEnv } from '../env'
import { translator } from '../i18n'
import { burnPasswordCheck, verifyPassword } from '../lib/crypto'
import { underLimit } from '../lib/rateLimit'
import { CLEAR_SITE_DATA } from '../middleware/security'
import { mailReady, sendMail } from '../services/mailer'
import { destroySession, SESSION_COOKIE } from '../services/session'
import { consumeToken, issueToken, tokenIsValid } from '../services/tokens'
import { createUser, findUserByEmail, markEmailVerified, setPassword } from '../services/users'
import { emailSchema, loginSchema, PASSWORD_MIN, resetPasswordSchema, signupSchema, tokenSchema } from '../validation'
import { CheckEmailPage, ConfirmEmailPage, ForgotPasswordPage, LoginPage, ResetPasswordPage, SignupPage } from '../views/AuthPages'
import type { Notice } from '../views/Layout'
import { clientIp, danger, formFields, noticeFrom, redirectWith, renderPage, startSession } from './helpers'

export const authRoutes = new Hono<AppEnv>()
const t = translator()

const typedEmail = (fields: Record<string, string>) => (fields.email ?? '').trim().slice(0, 254)
const origin = (c: Context<AppEnv>) => new URL(c.req.url).origin
const mailUnavailable = (): Notice => ({ kind: 'danger', text: t('Emails cannot be sent right now. Try again later.') })

/** Runs a send; a provider failure is logged and reported as false instead of a 500 page. */
async function delivered(send: () => Promise<void>): Promise<boolean> {
  try {
    await send()
    return true
  } catch (error) {
    console.error('email not sent', error)
    return false
  }
}

function mailText(lines: string[]): string {
  return [...lines, '', t('Celomanca')].join('\n')
}

async function sendVerifyMail(c: Context<AppEnv>, to: string, token: string) {
  await sendMail(c.env, {
    to,
    subject: t('Confirm your email for Celomanca'),
    text: mailText([
      t('Hello,'),
      '',
      t('to confirm your email and open your notebook, use this link within 24 hours:'),
      `${origin(c)}/email/conferma?token=${token}`,
      '',
      t('If you did not sign up for Celomanca, ignore this message.'),
    ]),
  })
}

/** Signup with an address that already has an account: tell the owner, not the visitor. */
async function sendAlreadyRegisteredMail(c: Context<AppEnv>, to: string) {
  await sendMail(c.env, {
    to,
    subject: t('Your Celomanca account'),
    text: mailText([
      t('Hello,'),
      '',
      t('someone tried to sign up with this email, but it already has an account.'),
      t('If it was you and you forgot the password, choose a new one here:'),
      `${origin(c)}/password/dimenticata`,
      '',
      t('If it was not you, ignore this message: nothing has changed.'),
    ]),
  })
}

async function sendResetMail(c: Context<AppEnv>, to: string, token: string) {
  await sendMail(c.env, {
    to,
    subject: t('New password for Celomanca'),
    text: mailText([
      t('Hello,'),
      '',
      t('to choose a new password use this link within one hour:'),
      `${origin(c)}/password/nuova?token=${token}`,
      '',
      t('If you did not ask for it, ignore this message: the password stays the same.'),
    ]),
  })
}

// Pages for visitors only: a signed-in user goes to the collection.
for (const path of ['/registrati', '/accedi', '/password/dimenticata']) {
  authRoutes.get(path, async (c, next) => (c.get('user') ? c.redirect('/collezione', 303) : next()))
}

// Signup

authRoutes.get('/registrati', (c) => renderPage(c, <SignupPage t={t} notice={noticeFrom(c, t)} email="" />))

function signupError(path: PropertyKey | undefined): Notice {
  if (path === 'privacy') return { kind: 'danger', text: t('Tick the box to say you have read the privacy notice.') }
  if (path === 'password') return { kind: 'danger', text: t('The password must be at least {n} characters.', { n: PASSWORD_MIN }) }
  return { kind: 'danger', text: t('Check the email address.') }
}

authRoutes.post('/registrati', async (c) => {
  const fields = await formFields(c)
  const email = typedEmail(fields)
  if (!(await underLimit(c.env.SIGNUP_RATE_LIMITER, `ip:${clientIp(c)}`))) {
    return renderPage(c, <SignupPage t={t} notice={danger(t, 'slow_down')} email={email} />, 429)
  }
  const parsed = signupSchema.safeParse(fields)
  if (!parsed.success) return renderPage(c, <SignupPage t={t} notice={signupError(parsed.error.issues[0]?.path[0])} email={email} />, 400)
  if (!mailReady(c.env)) return renderPage(c, <SignupPage t={t} notice={mailUnavailable()} email={email} />, 503)

  // Same page whether the address is new or not: the page never says who has an account.
  // Both cases send an email, so a provider failure gives the same answer for both too.
  const result = await createUser(c.env.DB, parsed.data.email, parsed.data.password)
  const sent = await delivered(async () => {
    if (result.ok) await sendVerifyMail(c, parsed.data.email, await issueToken(c.env.DB, result.id, 'verify_email'))
    else await sendAlreadyRegisteredMail(c, parsed.data.email)
  })
  if (!sent) return renderPage(c, <SignupPage t={t} notice={mailUnavailable()} email={email} />, 503)
  return renderPage(c, <CheckEmailPage t={t} notice={null} />)
})

// Email confirmation: the link opens a page with a button, so mail scanners that open links
// do not use it up.

authRoutes.get('/email/conferma', async (c) => {
  const token = (c.req.query('token') ?? '').slice(0, 64)
  const valid = await tokenIsValid(c.env.DB, token, 'verify_email')
  return renderPage(c, <ConfirmEmailPage t={t} notice={null} token={valid ? token : ''} valid={valid} />, valid ? 200 : 400)
})

authRoutes.post('/email/conferma', async (c) => {
  const parsed = tokenSchema.safeParse(await formFields(c))
  const userId = parsed.success ? await consumeToken(c.env.DB, parsed.data.token, 'verify_email') : null
  if (userId === null) return renderPage(c, <ConfirmEmailPage t={t} notice={null} token="" valid={false} />, 400)
  await markEmailVerified(c.env.DB, userId)
  await startSession(c, userId, true)
  return redirectWith(c, '/collezione', 'welcome')
})

authRoutes.post('/email/invia', async (c) => {
  if (!(await underLimit(c.env.SIGNUP_RATE_LIMITER, `ip:${clientIp(c)}`))) {
    return renderPage(c, <CheckEmailPage t={t} notice={danger(t, 'slow_down')} />, 429)
  }
  if (!mailReady(c.env)) return renderPage(c, <CheckEmailPage t={t} notice={mailUnavailable()} />, 503)
  const parsed = emailSchema.safeParse(await formFields(c))
  if (parsed.success) {
    const user = await findUserByEmail(c.env.DB, parsed.data.email)
    // Failure only logged: the answer must not depend on whether the address has an account.
    if (user && user.email_verified_at === null) await delivered(async () => sendVerifyMail(c, user.email, await issueToken(c.env.DB, user.id, 'verify_email')))
  }
  return renderPage(c, <CheckEmailPage t={t} notice={null} />)
})

// Sign in / out

authRoutes.get('/accedi', (c) => renderPage(c, <LoginPage t={t} notice={noticeFrom(c, t)} email="" unverified={false} />))

authRoutes.post('/accedi', async (c) => {
  const fields = await formFields(c)
  const email = typedEmail(fields)
  const wrong = (): Notice => ({ kind: 'danger', text: t('Wrong email or password.') })
  const parsed = loginSchema.safeParse(fields)
  if (!parsed.success) return renderPage(c, <LoginPage t={t} notice={wrong()} email={email} unverified={false} />, 400)

  const allowed =
    (await underLimit(c.env.LOGIN_RATE_LIMITER, `ip:${clientIp(c)}`)) && (await underLimit(c.env.LOGIN_RATE_LIMITER, `email:${parsed.data.email}`))
  if (!allowed) return renderPage(c, <LoginPage t={t} notice={danger(t, 'slow_down')} email={email} unverified={false} />, 429)

  const user = await findUserByEmail(c.env.DB, parsed.data.email)
  // Unknown address: the same work as a wrong password, so timing does not tell them apart.
  const valid = user ? await verifyPassword(parsed.data.password, user.password_hash) : (await burnPasswordCheck(parsed.data.password), false)
  if (!user || !valid) return renderPage(c, <LoginPage t={t} notice={wrong()} email={email} unverified={false} />, 400)
  if (user.email_verified_at === null) return renderPage(c, <LoginPage t={t} notice={null} email={user.email} unverified={true} />, 403)

  await startSession(c, user.id, parsed.data.remember === '1')
  return c.redirect('/collezione', 303)
})

authRoutes.post('/esci', async (c) => {
  const token = getCookie(c, SESSION_COOKIE)
  if (token) await destroySession(c.env.DB, token)
  deleteCookie(c, SESSION_COOKIE, { path: '/', secure: true })
  c.header('Clear-Site-Data', CLEAR_SITE_DATA)
  return redirectWith(c, '/', 'signed_out')
})

// Password reset

authRoutes.get('/password/dimenticata', (c) => renderPage(c, <ForgotPasswordPage t={t} notice={noticeFrom(c, t)} />))

authRoutes.post('/password/dimenticata', async (c) => {
  if (!(await underLimit(c.env.RESET_RATE_LIMITER, `ip:${clientIp(c)}`))) {
    return renderPage(c, <ForgotPasswordPage t={t} notice={danger(t, 'slow_down')} />, 429)
  }
  const parsed = emailSchema.safeParse(await formFields(c))
  if (!parsed.success) return renderPage(c, <ForgotPasswordPage t={t} notice={{ kind: 'danger', text: t('Check the email address.') }} />, 400)
  if (!mailReady(c.env)) return renderPage(c, <ForgotPasswordPage t={t} notice={mailUnavailable()} />, 503)
  if (!(await underLimit(c.env.RESET_RATE_LIMITER, `email:${parsed.data.email}`))) {
    return renderPage(c, <CheckEmailPage t={t} notice={null} />)
  }
  const user = await findUserByEmail(c.env.DB, parsed.data.email)
  // Failure only logged: the answer must not depend on whether the address has an account.
  if (user) await delivered(async () => sendResetMail(c, user.email, await issueToken(c.env.DB, user.id, 'reset_password')))
  return renderPage(c, <CheckEmailPage t={t} notice={null} />)
})

authRoutes.get('/password/nuova', async (c) => {
  const token = (c.req.query('token') ?? '').slice(0, 64)
  const valid = await tokenIsValid(c.env.DB, token, 'reset_password')
  return renderPage(c, <ResetPasswordPage t={t} notice={null} token={valid ? token : ''} valid={valid} />, valid ? 200 : 400)
})

authRoutes.post('/password/nuova', async (c) => {
  const fields = await formFields(c)
  const parsed = resetPasswordSchema.safeParse(fields)
  if (!parsed.success) {
    const token = tokenSchema.safeParse(fields)
    const valid = token.success && (await tokenIsValid(c.env.DB, token.data.token, 'reset_password'))
    const notice: Notice = { kind: 'danger', text: t('The password must be at least {n} characters.', { n: PASSWORD_MIN }) }
    return renderPage(c, <ResetPasswordPage t={t} notice={valid ? notice : null} token={valid ? token.data!.token : ''} valid={valid} />, 400)
  }
  const userId = await consumeToken(c.env.DB, parsed.data.token, 'reset_password')
  if (userId === null) return renderPage(c, <ResetPasswordPage t={t} notice={null} token="" valid={false} />, 400)
  await setPassword(c.env.DB, userId, parsed.data.password)
  // The link reached the mailbox: the address is confirmed too.
  await markEmailVerified(c.env.DB, userId)
  return redirectWith(c, '/accedi', 'password_reset')
})
