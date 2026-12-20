import type { T } from '../i18n'
import { PASSWORD_MIN } from '../validation'
import { PublicLayout, type Notice } from './Layout'

type Base = { t: T; notice: Notice | null }

function EmailField({ t, value = '' }: { t: T; value?: string }) {
  return (
    <div class="field">
      <label for="email">{t('Email')}</label>
      <input class="input" id="email" name="email" type="email" autocomplete="email" required maxlength={254} value={value} />
    </div>
  )
}

function NewPasswordField({ t, label }: { t: T; label: string }) {
  return (
    <div class="field">
      <label for="password">{label}</label>
      <input class="input" id="password" name="password" type="password" autocomplete="new-password" required minlength={PASSWORD_MIN} maxlength={200} aria-describedby="password-hint" />
      <p class="hint" id="password-hint">
        {t('At least {n} characters. A short sentence is easier to remember.', { n: PASSWORD_MIN })}
      </p>
    </div>
  )
}

export function SignupPage({ t, notice, email }: Base & { email: string }) {
  return (
    <PublicLayout title={t('Sign up')} t={t} notice={notice}>
      <h1 class="page-title">{t('Start your mancolista')}</h1>
      <p>{t('An email and a password. We send you a link to confirm the address.')}</p>
      <form class="form" method="post" action="/registrati">
        <EmailField t={t} value={email} />
        <NewPasswordField t={t} label={t('Password')} />
        <label class="check">
          <input type="checkbox" name="privacy" value="1" required />
          <span>
            {t('I have read the')} <a href="/privacy">{t('privacy notice')}</a>
          </span>
        </label>
        <button type="submit" class="btn btn-primary btn-big btn-block">
          {t('Create the account')}
        </button>
      </form>
      <p class="section">
        {t('Already have an account?')} <a href="/accedi">{t('Sign in')}</a>
      </p>
    </PublicLayout>
  )
}

export function LoginPage({ t, notice, email, unverified }: Base & { email: string; unverified: boolean }) {
  return (
    <PublicLayout title={t('Sign in')} t={t} notice={notice}>
      <h1 class="page-title">{t('Back to your notebook')}</h1>
      {unverified && (
        <form class="slip" method="post" action="/email/invia">
          <p>{t('Confirm your email first: open the link we sent you. Did not get it?')}</p>
          <input type="hidden" name="email" value={email} />
          <button type="submit" class="btn">
            {t('Send the link again')}
          </button>
        </form>
      )}
      <form class="form" method="post" action="/accedi">
        <EmailField t={t} value={email} />
        <div class="field">
          <label for="password">{t('Password')}</label>
          <input class="input" id="password" name="password" type="password" autocomplete="current-password" required maxlength={200} />
        </div>
        <label class="check">
          <input type="checkbox" name="remember" value="1" checked />
          <span>{t('Stay signed in on this device')}</span>
        </label>
        <button type="submit" class="btn btn-primary btn-big btn-block">
          {t('Sign in')}
        </button>
      </form>
      <p class="section">
        <a href="/password/dimenticata">{t('Forgot your password?')}</a>
        <br />
        {t('New here?')} <a href="/registrati">{t('Create an account')}</a>
      </p>
    </PublicLayout>
  )
}

/** After signup, resend or password request: the same words whether the email exists or not. */
export function CheckEmailPage({ t, notice }: Base) {
  return (
    <PublicLayout title={t('Check your email')} t={t} notice={notice}>
      <h1 class="page-title">{t('Check your email')}</h1>
      <p>{t('If the address is right, a message with a link is on its way. The link works once and expires.')}</p>
      <p class="hint">{t('Nothing after a few minutes? Look in the spam folder, or ask again.')}</p>
      <a class="btn" href="/accedi">
        {t('Go to sign in')}
      </a>
    </PublicLayout>
  )
}

export function ConfirmEmailPage({ t, notice, token, valid }: Base & { token: string; valid: boolean }) {
  return (
    <PublicLayout title={t('Confirm your email')} t={t} notice={notice}>
      <h1 class="page-title">{t('Confirm your email')}</h1>
      {valid ? (
        <form class="form" method="post" action="/email/conferma">
          <p>{t('One tap and the notebook is yours.')}</p>
          <input type="hidden" name="token" value={token} />
          <button type="submit" class="btn btn-primary btn-big btn-block">
            {t('Confirm and start')}
          </button>
        </form>
      ) : (
        <>
          <p>{t('This link no longer works: it was already used or has expired.')}</p>
          <a class="btn" href="/accedi">
            {t('Go to sign in')}
          </a>
        </>
      )}
    </PublicLayout>
  )
}

export function ForgotPasswordPage({ t, notice }: Base) {
  return (
    <PublicLayout title={t('Forgot your password?')} t={t} notice={notice}>
      <h1 class="page-title">{t('Forgot your password?')}</h1>
      <p>{t('Write your email: we send you a link to choose a new one. It lasts one hour.')}</p>
      <form class="form" method="post" action="/password/dimenticata">
        <EmailField t={t} />
        <button type="submit" class="btn btn-primary btn-big btn-block">
          {t('Send the link')}
        </button>
      </form>
      <p class="section">
        <a href="/accedi">{t('Back to sign in')}</a>
      </p>
    </PublicLayout>
  )
}

export function ResetPasswordPage({ t, notice, token, valid }: Base & { token: string; valid: boolean }) {
  return (
    <PublicLayout title={t('New password')} t={t} notice={notice}>
      <h1 class="page-title">{t('New password')}</h1>
      {valid ? (
        <form class="form" method="post" action="/password/nuova">
          <input type="hidden" name="token" value={token} />
          <NewPasswordField t={t} label={t('New password')} />
          <p class="hint">{t('Every device signed in with the old password will be signed out.')}</p>
          <button type="submit" class="btn btn-primary btn-big btn-block">
            {t('Save the new password')}
          </button>
        </form>
      ) : (
        <>
          <p>{t('This link no longer works: it was already used or has expired.')}</p>
          <a class="btn" href="/password/dimenticata">
            {t('Ask for a new link')}
          </a>
        </>
      )}
    </PublicLayout>
  )
}
