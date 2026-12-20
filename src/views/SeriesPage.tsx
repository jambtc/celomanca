import type { T } from '../i18n'
import { urlKey } from '../lib/numbers'
import type { Entry, SeriesRow, Summary } from '../services/collection'
import { frequencyLabel } from './labels'
import { AppLayout, type Notice } from './Layout'
import { MarksLegend, NumberMark } from './marks'

type Props = {
  t: T
  notice: Notice | null
  series: SeriesRow
  previous: SeriesRow | null
  entries: Entry[]
  summary: Summary
}

export function SeriesPage({ t, notice, series, previous, entries, summary }: Props) {
  const base = `/serie/${series.id}`
  const missing = entries.filter((entry) => entry.state === 'missing')
  return (
    <AppLayout title={series.name} t={t} tab="collection" notice={notice} back={{ href: '/collezione', label: t('My collection') }}>
      <p class="series-meta">
        {[series.publisher, frequencyLabel(t, series.frequency)].filter(Boolean).join(' · ')}
        <br />
        {series.last_released_number === null ? t('Last issue released: not set yet.') : t('Last issue released: no. {n}', { n: series.last_released_number })}
        {previous && (
          <>
            <br />
            {t('Continues from')} <a href={`/serie/${previous.id}`}>{previous.name}</a>
          </>
        )}
      </p>
      <div class="tally">
        <span class="owned">{t('{n} got', { n: summary.owned })}</span>
        <span class="missing">{t('{n} missing', { n: summary.missing })}</span>
        {summary.skipped > 0 && <span class="skipped">{t('{n} not interested', { n: summary.skipped })}</span>}
      </div>

      <div class="actions-row">
        <a class="btn btn-primary" href={`/edicola/${series.id}`}>
          <i class="ti ti-building-store" aria-hidden="true"></i>
          {t('Check a number')}
        </a>
      </div>

      <section class="section" aria-labelledby="missing-title">
        <h2 id="missing-title">{t('Missing issues')}</h2>
        {missing.length === 0 ? (
          <p class="handnote">{entries.length === 0 ? t('Set the last issue released, or mark the issues you have.') : t('Nothing missing. Well done!')}</p>
        ) : (
          <div class="numbers">
            {missing.map((entry) => (
              <NumberMark t={t} entry={entry} href={`${base}/numeri/${urlKey(entry)}`} />
            ))}
          </div>
        )}
      </section>

      <section class="section" aria-labelledby="update-title">
        <h2 id="update-title">{t('Mark several numbers')}</h2>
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
                <input class="input" id="price" name="price" inputmode="decimal" maxlength={20} placeholder="4,90" />
              </div>
            </div>
          </details>
          <button type="submit" class="btn btn-primary btn-block">
            {t('Write them in')}
          </button>
        </form>
      </section>

      <section class="section" aria-labelledby="all-title">
        <h2 id="all-title">{t('All issues')}</h2>
        {entries.length === 0 ? (
          <p class="handnote">{t('Set the last issue released, or mark the issues you have.')}</p>
        ) : (
          <>
            <MarksLegend t={t} />
            <div class="numbers">
              {entries.map((entry) => (
                <NumberMark t={t} entry={entry} href={`${base}/numeri/${urlKey(entry)}`} />
              ))}
            </div>
          </>
        )}
      </section>

      <div class="actions-row section">
        <a class="btn" href={`${base}/modifica`}>
          <i class="ti ti-pencil" aria-hidden="true"></i>
          {t('Edit series')}
        </a>
        <form method="post" action={`${base}/segui`}>
          <input type="hidden" name="followed" value={series.followed ? '0' : '1'} />
          <button type="submit" class="btn btn-quiet">
            <i class={`ti ${series.followed ? 'ti-archive' : 'ti-eye'}`} aria-hidden="true"></i>
            {series.followed ? t('Archive') : t('Follow again')}
          </button>
        </form>
      </div>
    </AppLayout>
  )
}
