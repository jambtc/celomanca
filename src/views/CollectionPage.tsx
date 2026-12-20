import type { T } from '../i18n'
import { longDate, nextRelease } from '../lib/release'
import type { Entry, SeriesRow, Summary } from '../services/collection'
import { frequencyLabel } from './labels'
import { AppLayout, type Notice } from './Layout'
import { NumberMark } from './marks'

type Item = { series: SeriesRow; entries: Entry[]; summary: Summary }
type Props = { t: T; notice: Notice | null; items: Item[]; today: string }

/** Missing numbers shown on the dashboard line, before "and N more". */
const MISSING_PREVIEW = 8

function SeriesLine({ t, item, today }: { t: T; item: Item; today: string }) {
  const missing = item.entries.filter((entry) => entry.state === 'missing')
  const href = `/serie/${item.series.id}`
  const next = item.series.followed ? nextRelease(item.series) : null
  return (
    <li>
      <a class="series-line" href={href}>
        <span class="series-name">{item.series.name}</span>
        <span class="series-meta">
          {[item.series.publisher, frequencyLabel(t, item.series.frequency), next ? t('no. {n} on {date}', { n: next.number, date: longDate(next.on, today) }) : null]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </a>
      <div class="tally">
        <span class="owned">{t('{n} got', { n: item.summary.owned })}</span>
        <span class="missing">{t('{n} missing', { n: item.summary.missing })}</span>
        {item.summary.skipped > 0 && <span class="skipped">{t('{n} not interested', { n: item.summary.skipped })}</span>}
      </div>
      {missing.length > 0 && (
        <div class="numbers" aria-label={t('Missing in {series}', { series: item.series.name })}>
          {missing.slice(0, MISSING_PREVIEW).map((entry) => (
            <NumberMark t={t} entry={entry} href={`${href}/numeri/${entry.suffix ? `${entry.number}-${entry.suffix}` : entry.number}`} />
          ))}
          {missing.length > MISSING_PREVIEW && (
            <a class="num num-wide" href={href}>
              {t('+{n}', { n: missing.length - MISSING_PREVIEW })}
            </a>
          )}
        </div>
      )}
    </li>
  )
}

/** The dashboard: newsstand first, then the notebook of followed series. */
export function CollectionPage({ t, notice, items, today }: Props) {
  const followed = items.filter((item) => item.series.followed)
  const archived = items.filter((item) => !item.series.followed)
  return (
    <AppLayout title={t('My collection')} t={t} tab="collection" notice={notice}>
      {items.length === 0 ? (
        <section class="slip">
          <h2>{t('An empty page')}</h2>
          <p>{t('Start with the series you follow: name, how often it comes out, the number your collection starts from. Then mark the numbers you have.')}</p>
          <a class="btn btn-primary btn-big btn-block" href="/serie/nuova">
            <i class="ti ti-plus" aria-hidden="true"></i>
            {t('Write the first series')}
          </a>
        </section>
      ) : (
        <>
          <a class="btn btn-primary btn-big btn-block" href="/edicola">
            <i class="ti ti-building-store" aria-hidden="true"></i>
            {t('At the newsstand: got it or missing?')}
          </a>
          <section class="section" aria-labelledby="followed-title">
            <h2 id="followed-title">{t('Series I follow')}</h2>
            {followed.length === 0 ? (
              <p class="handnote">{t('No followed series: they are all archived.')}</p>
            ) : (
              <ul class="lines">
                {followed.map((item) => (
                  <SeriesLine t={t} item={item} today={today} />
                ))}
              </ul>
            )}
            <div class="actions-row">
              <a class="btn" href="/serie/nuova">
                <i class="ti ti-plus" aria-hidden="true"></i>
                {t('New series')}
              </a>
            </div>
          </section>
          {archived.length > 0 && (
            <section class="section" aria-labelledby="archived-title">
              <h2 id="archived-title">{t('Archived')}</h2>
              <ul class="lines">
                {archived.map((item) => (
                  <SeriesLine t={t} item={item} today={today} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </AppLayout>
  )
}
