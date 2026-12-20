import type { T } from '../i18n'
import { formatDate } from '../lib/format'
import { dayInItaly } from '../lib/release'
import type { CalendarLinks } from '../services/releases'
import { PASSWORD_MIN } from '../validation'
import { AppLayout, type Notice } from './Layout'

type Props = {
  t: T
  notice: Notice | null
  email: string
  /** When the current calendar address was made (seconds); null when there is none. */
  calendarSince: number | null
  /** The address just made: shown on this page only. */
  calendar: CalendarLinks | null
}

function CalendarSection({ t, since, calendar }: { t: T; since: number | null; calendar: CalendarLinks | null }) {
  return (
    <section class="section" aria-labelledby="calendar-title">
      <h2 id="calendar-title">{t('Release calendar')}</h2>
      <p>{t('Add it to the calendar on your phone: on the expected day of each followed series you find "Go to the newsstand", until you mark the issue as bought.')}</p>
      {calendar ? (
        <div class="slip form">
          <div class="field">
            <label for="calendar-url">{t('Calendar address')}</label>
            <input class="input" id="calendar-url" readonly value={calendar.https} aria-describedby="calendar-hint" />
            <p class="hint" id="calendar-hint">
              {t('Keep it to yourself: whoever has it sees your series and their dates.')}
            </p>
          </div>
          <div class="actions">
            <a class="btn" href={calendar.webcal}>
              <i class="ti ti-calendar-plus" aria-hidden="true"></i>
              {t('Add to iPhone')}
            </a>
            <a class="btn" href={calendar.google} target="_blank" rel="noopener noreferrer">
              <i class="ti ti-brand-google" aria-hidden="true"></i>
              {t('Add to Google')}
            </a>
          </div>
          <p class="hint">{t('Google updates subscribed calendars every few hours: a bought issue may stay there until the next update.')}</p>
        </div>
      ) : (
        <form method="post" action="/account/calendario" class="form">
          {since !== null && (
            <p class="hint">
              {t('Calendar active since {date}. The address is not shown again: if you lost it, make a new one and the old one stops working.', {
                date: formatDate(dayInItaly(new Date(since * 1000))),
              })}
            </p>
          )}
          <button type="submit" class="btn">
            <i class="ti ti-calendar-plus" aria-hidden="true"></i>
            {since === null ? t('Create the calendar address') : t('Make a new address')}
          </button>
        </form>
      )}
    </section>
  )
}

export function AccountPage({ t, notice, email, calendarSince, calendar }: Props) {
  return (
    <AppLayout title={t('Account')} t={t} tab="account" notice={notice}>
      <p>
        {t('Signed in as')} <strong>{email}</strong>
      </p>
      <form method="post" action="/esci">
        <button type="submit" class="btn">
          <i class="ti ti-logout" aria-hidden="true"></i>
          {t('Sign out')}
        </button>
      </form>

      <section class="section" aria-labelledby="export-title">
        <h2 id="export-title">{t('Download the collection')}</h2>
        <p>{t('The whole collection, also as a backup.')}</p>
        <div class="actions-row">
          <a class="btn btn-primary" href="/account/esporta.csv">
            <i class="ti ti-file-spreadsheet" aria-hidden="true"></i>
            {t('Spreadsheet (CSV)')}
          </a>
          <a class="btn" href="/account/esporta.json">
            <i class="ti ti-braces" aria-hidden="true"></i>
            {t('Backup (JSON)')}
          </a>
        </div>
      </section>

      <CalendarSection t={t} since={calendarSince} calendar={calendar} />

      <section class="section" aria-labelledby="password-title">
        <h2 id="password-title">{t('Change password')}</h2>
        <form class="form" method="post" action="/account/password">
          <div class="field">
            <label for="current">{t('Current password')}</label>
            <input class="input" id="current" name="current" type="password" autocomplete="current-password" required maxlength={200} />
          </div>
          <div class="field">
            <label for="password">{t('New password')}</label>
            <input class="input" id="password" name="password" type="password" autocomplete="new-password" required minlength={PASSWORD_MIN} maxlength={200} aria-describedby="password-hint" />
            <p class="hint" id="password-hint">
              {t('At least {n} characters. Other devices will be signed out.', { n: PASSWORD_MIN })}
            </p>
          </div>
          <button type="submit" class="btn btn-block">
            {t('Save the new password')}
          </button>
        </form>
      </section>

      <form class="slip slip-red form section" method="post" action="/account/elimina">
        <h2>{t('Delete the account')}</h2>
        <p>{t('Deletes the account and the whole collection. It cannot be undone: download a copy first if you want to keep it.')}</p>
        <div class="field">
          <label for="delete-password">{t('Password')}</label>
          <input class="input" id="delete-password" name="password" type="password" autocomplete="current-password" required maxlength={200} />
        </div>
        <label class="check">
          <input type="checkbox" name="confirm" value="1" required />
          <span>{t('Yes, delete everything')}</span>
        </label>
        <button type="submit" class="btn btn-red btn-block">
          {t('Delete the account')}
        </button>
      </form>

      <p class="section hint">
        <a href="/privacy">{t('Privacy notice')}</a>
      </p>
    </AppLayout>
  )
}
