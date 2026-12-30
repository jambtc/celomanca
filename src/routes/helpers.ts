import type { Context } from 'hono'
import { setCookie } from 'hono/cookie'
import { html } from 'hono/html'
import type { Child } from 'hono/jsx'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { AppEnv } from '../env'
import type { T } from '../i18n'
import { createSession, SESSION_COOKIE } from '../services/session'
import type { Notice } from '../views/Layout'

/** Renders a full HTML page with doctype (without it browsers use quirks mode). */
export function renderPage(c: Context<AppEnv>, node: Child, status: ContentfulStatusCode = 200) {
  return c.html(html`<!DOCTYPE html>${node}`, status)
}

/**
 * Messages after a redirect, chosen by code from this allowlist: no text from the request is
 * ever shown back. Counts are parsed as small integers.
 */
const NOTICES: Record<string, Notice['kind']> = {
  created: 'success',
  saved: 'success',
  deleted: 'success',
  bulk: 'success',
  version_added: 'success',
  version_deleted: 'success',
  issue_deleted: 'success',
  unskipped: 'success',
  photo_saved: 'success',
  photo_deleted: 'success',
  welcome: 'success',
  password_reset: 'success',
  password_changed: 'success',
  account_deleted: 'success',
  signed_out: 'success',
  invalid: 'danger',
  duplicate: 'danger',
  limit: 'danger',
  invalid_previous: 'danger',
  numbers: 'danger',
  too_many: 'danger',
  version_limit: 'danger',
  confirm_name: 'danger',
  in_use: 'danger',
  wrong_password: 'danger',
  slow_down: 'danger',
  not_in_series: 'danger',
}

function count(value: string | undefined): number {
  return value !== undefined && /^\d{1,6}$/.test(value) ? Number(value) : 0
}

export function noticeText(t: T, code: string, changed = 0, unchanged = 0): string {
  const messages: Record<string, string> = {
    created: t('Series created.'),
    saved: t('Saved.'),
    deleted: t('Series deleted.'),
    bulk: t('Done: {changed} updated, {unchanged} already as requested.', { changed, unchanged }),
    version_added: t('Written down: you have it.'),
    version_deleted: t('Version deleted.'),
    issue_deleted: t('Issue removed.'),
    unskipped: t('Back among the missing issues.'),
    photo_saved: t('Photo saved.'),
    photo_deleted: t('Photo deleted.'),
    welcome: t('Email confirmed. Welcome to your notebook.'),
    password_reset: t('New password saved: sign in with it.'),
    password_changed: t('Password changed.'),
    account_deleted: t('Account deleted, with the whole collection.'),
    signed_out: t('Signed out.'),
    invalid: t('Some data is not valid: check the fields.'),
    duplicate: t('A series with this name already exists.'),
    limit: t('Too many series.'),
    invalid_previous: t('The previous series is not valid.'),
    numbers: t('Numbers not recognised: write for example 1-120, 125, 418 bis.'),
    too_many: t('Too many numbers in one go.'),
    version_limit: t('This issue already has the maximum number of versions.'),
    confirm_name: t('Type the exact series name to confirm.'),
    in_use: t('This issue has versions: delete them first.'),
    wrong_password: t('The password is not right.'),
    slow_down: t('Too many attempts. Wait a minute and try again.'),
    not_in_series: t('That number is not in this series.'),
  }
  return messages[code]!
}

export function noticeFrom(c: Context<AppEnv>, t: T): Notice | null {
  const code = c.req.query('msg')
  if (code === undefined || !(code in NOTICES)) return null
  return { kind: NOTICES[code]!, text: noticeText(t, code, count(c.req.query('n')), count(c.req.query('u'))) }
}

export function danger(t: T, code: string): Notice {
  return { kind: 'danger', text: noticeText(t, code) }
}

/** Redirect with a notice code (and optional counts or extra query values). */
export function redirectWith(c: Context<AppEnv>, path: string, code: string, extra: Record<string, string | number> = {}) {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(extra)) params.set(name, String(value))
  params.set('msg', code)
  return c.redirect(`${path}?${params.toString()}`, 303)
}

/** Form body as plain strings; uploaded files are dropped (only the photo route reads files). */
export async function formFields(c: Context<AppEnv>): Promise<Record<string, string>> {
  const body = await c.req.parseBody()
  const fields: Record<string, string> = {}
  for (const [name, value] of Object.entries(body)) {
    if (typeof value === 'string') fields[name] = value
  }
  return fields
}

/** Client address as Cloudflare sees it, for rate limits only. */
export function clientIp(c: Context<AppEnv>): string {
  return c.req.header('cf-connecting-ip') ?? 'unknown'
}

/** New session (new token every time: no session fixation) and its cookie. */
export async function startSession(c: Context<AppEnv>, userId: number, remember: boolean): Promise<void> {
  const { token, maxAge } = await createSession(c.env.DB, userId, remember)
  setCookie(c, SESSION_COOKIE, token, { path: '/', secure: true, httpOnly: true, sameSite: 'Lax', maxAge })
}
