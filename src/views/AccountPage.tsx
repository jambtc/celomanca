import type { T } from '../i18n'
import { PASSWORD_MIN } from '../validation'
import { AppLayout, type Notice } from './Layout'

export function AccountPage({ t, notice, email }: { t: T; notice: Notice | null; email: string }) {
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
