import type { T } from '../i18n'
import type { SeriesRow } from '../services/collection'
import type { LookupAnswer, LookupData } from '../services/lookup'
import { AppLayout, type Notice } from './Layout'
import { Answer, Keypad } from './Lookup'

/** Newsstand, step one: which series is the issue in your hand from? */
export function EdicolaIndexPage({ t, notice, series }: { t: T; notice: Notice | null; series: SeriesRow[] }) {
  return (
    <AppLayout title={t('At the newsstand')} t={t} tab="edicola" notice={notice}>
      {series.length === 0 ? (
        <section class="slip">
          <p>{t('No followed series yet. Write one first, then come back here.')}</p>
          <a class="btn btn-primary btn-block" href="/serie/nuova">
            {t('Write the first series')}
          </a>
        </section>
      ) : (
        <>
          <p class="handnote">{t('Which series is it?')}</p>
          <div class="actions">
            {series.map((row) => (
              <a class="btn btn-big btn-block" href={`/edicola/${row.id}`}>
                {row.name}
              </a>
            ))}
          </div>
        </>
      )}
    </AppLayout>
  )
}

type SeriesProps = {
  t: T
  notice: Notice | null
  series: SeriesRow
  value: string
  answer: LookupAnswer | null
  data: LookupData
  /** More than one followed series: link back to the choice. */
  others: boolean
}

/** Newsstand, step two: the keypad for one series, answer above it. */
export function EdicolaSeriesPage({ t, notice, series, value, answer, data, others }: SeriesProps) {
  const back = others ? { href: '/edicola', label: t('Other series') } : { href: `/serie/${series.id}`, label: t('Series page') }
  return (
    <AppLayout title={series.name} t={t} tab="edicola" notice={notice} back={back} scripts={['/js/keypad.js']}>
      <Answer t={t} answer={answer} empty={t('Type the number on the cover.')} actionBase={data.actionBase} last={series.last_released_number} />
      <Keypad t={t} action={`/edicola/${series.id}`} seriesName={series.name} value={value} data={data} />
    </AppLayout>
  )
}
