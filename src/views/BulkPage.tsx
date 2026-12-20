import type { T } from '../i18n'
import type { SeriesRow } from '../services/collection'
import { AppLayout, type Notice } from './Layout'

/** Marks a list of numbers at once: ranges, single numbers and special issues. */
export function BulkPage({ t, notice, series }: { t: T; notice: Notice | null; series: SeriesRow }) {
  const base = `/serie/${series.id}`
  return (
    <AppLayout title={t('Mark several numbers')} t={t} tab="collection" notice={notice} back={{ href: base, label: series.name }}>
      <form class="form" method="post" action={`${base}/numeri`}>
        <div class="field">
          <label for="numbers">{t('Numbers')}</label>
          <input class="input" id="numbers" name="numbers" required maxlength={20000} placeholder="1-120, 125, 418 bis" autocomplete="off" aria-describedby="numbers-hint" />
          <p class="hint" id="numbers-hint">
            {t('Ranges with a dash, separated by commas; special issues with their suffix (418 bis).')}
          </p>
        </div>
        <fieldset class="choice-row">
          <legend>{t('Mark as')}</legend>
          <label class="choice">
            <input type="radio" name="action" value="owned" checked />
            <span>{t('Got it')}</span>
          </label>
          <label class="choice">
            <input type="radio" name="action" value="missing" />
            <span>{t('Missing')}</span>
          </label>
          <label class="choice">
            <input type="radio" name="action" value="skipped" />
            <span>{t('Not interested')}</span>
          </label>
        </fieldset>
        <details class="more">
          <summary>{t('Purchase date and price (only for "Got it")')}</summary>
          <div class="form">
            <div class="field">
              <label for="purchasedOn">{t('Purchase date')}</label>
              <input class="input" id="purchasedOn" name="purchasedOn" type="date" />
            </div>
            <div class="field">
              <label for="price">{t('Price')}</label>
              <input class="input" id="price" name="price" inputmode="decimal" maxlength={20} placeholder="5,80" />
            </div>
          </div>
        </details>
        <button type="submit" class="btn btn-primary btn-block">
          {t('Save')}
        </button>
      </form>
    </AppLayout>
  )
}
