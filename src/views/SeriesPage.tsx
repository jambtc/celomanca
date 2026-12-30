import type { T } from '../i18n'
import { urlKey } from '../lib/numbers'
import { longDate, nextRelease } from '../lib/release'
import type { Entry, SeriesRow, Summary } from '../services/collection'
import { frequencyLabel } from './labels'
import { AppLayout, type Notice } from './Layout'
import { NumberMark } from './marks'

type Props = {
  t: T
  notice: Notice | null
  series: SeriesRow
  previous: SeriesRow | null
  entries: Entry[]
  summary: Summary
  /** Thumbnails of the covers I photographed, per issue; the first one stands for the number. */
  photos: (entry: Entry) => string[]
  /** Today in Italy, for the expected date of the next number. */
  today: string
}

export function SeriesPage({ t, notice, series, previous, entries, summary, photos, today }: Props) {
  const next = nextRelease(series)
  const base = `/serie/${series.id}`
  const missing = entries.filter((entry) => entry.state === 'missing')
  const thumbOf = (entry: Entry) => photos(entry)[0]
  const withoutPhoto = entries.filter((entry) => entry.state === 'owned' && !thumbOf(entry))
  const anyPhoto = entries.some((entry) => thumbOf(entry))
  return (
    <AppLayout title={series.name} t={t} tab="collection" notice={notice} back={{ href: '/collezione', label: t('My collection') }} scripts={anyPhoto ? ['/js/covers.js'] : []}>
      <p class="series-meta">
        {[series.publisher, frequencyLabel(t, series.frequency)].filter(Boolean).join(' · ')}
        <br />
        {series.last_released_number === null ? t('Last issue released: not set yet.') : t('Last issue released: no. {n}', { n: series.last_released_number })}
        {next && (
          <>
            <br />
            <strong class="series-next">{t('Next issue: no. {n}, expected on {date}', { n: next.number, date: longDate(next.on, today) })}</strong>
          </>
        )}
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
        <a class="btn" href={`${base}/segna`}>
          <i class="ti ti-check" aria-hidden="true"></i>
          {t('Mark several numbers')}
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

      <section class="section" aria-labelledby="all-title">
        <div class="section-head">
          <h2 id="all-title">{t('All issues')}</h2>
          {entries.length > 0 && (
            <div class="section-tools">
              <a class="btn" href={`${base}/sfoglia`}>
                <i class="ti ti-cards" aria-hidden="true"></i>
                {t('Browse')}
              </a>
              {anyPhoto && (
                <button
                  type="button"
                  class="btn covers-toggle"
                  id="covers-toggle"
                  aria-controls="all-numbers"
                  aria-pressed="false"
                  aria-label={t('Show the covers')}
                  title={t('Show the covers')}
                  hidden
                >
                  <i class="ti ti-photo" aria-hidden="true"></i>
                </button>
              )}
            </div>
          )}
        </div>
        {entries.length === 0 ? (
          <p class="handnote">{t('Set the last issue released, or mark the issues you have.')}</p>
        ) : (
          <>
            <div class="numbers" id="all-numbers">
              {entries.map((entry) => (
                <NumberMark t={t} entry={entry} href={`${base}/numeri/${urlKey(entry)}`} thumb={thumbOf(entry)} />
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

      {summary.owned > 0 && (
        <section class="section" aria-labelledby="no-photo-title">
          <h2 id="no-photo-title">{t('Without a photo')}</h2>
          {withoutPhoto.length === 0 ? (
            <p class="handnote">{t('Every issue you have has its cover photo.')}</p>
          ) : (
            <details class="more">
              <summary>{t('Issues without a photo: {n}', { n: withoutPhoto.length })}</summary>
              <p class="hint">{t('Open a number to photograph its cover.')}</p>
              <div class="numbers">
                {withoutPhoto.map((entry) => (
                  <NumberMark t={t} entry={entry} href={`${base}/numeri/${urlKey(entry)}`} />
                ))}
              </div>
            </details>
          )}
        </section>
      )}
    </AppLayout>
  )
}
