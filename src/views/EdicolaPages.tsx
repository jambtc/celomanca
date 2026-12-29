import type { T } from '../i18n'
import { nextToBuy, type Entry, type SeriesRow } from '../services/collection'
import { scriptJson, type LookupAnswer, type LookupData } from '../services/lookup'
import { keypadText } from './HomePage'
import { AppLayout, type Notice } from './Layout'
import { Answer, Keypad, MissingRow } from './Lookup'
import { PhotoEditor, photoData } from './PhotoEditor'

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
  /** The keypad was sent without a readable number. */
  invalid?: boolean
  data: LookupData
  /** More than one followed series: link back to the choice. */
  others: boolean
  missing: { shown: Entry[]; earlier: number }
  /** Every entry of the series, for the number the keypad suggests. */
  entries: Entry[]
  /** Photo page of the cover just bought, when it has no photo yet. */
  photoHref?: string | null
}

/** Newsstand, step two: the keypad for one series, answer and the latest missing numbers above it. */
export function EdicolaSeriesPage({ t, notice, series, value, answer, invalid = false, data, others, missing, entries, photoHref = null }: SeriesProps) {
  const back = others ? { href: '/edicola', label: t('Other series') } : { href: `/serie/${series.id}`, label: t('Series page') }
  // The series name is already written in the keypad field: the heading stays for screen readers only,
  // so the whole keypad fits on a phone screen.
  return (
    <AppLayout title={series.name} t={t} tab="edicola" notice={notice} back={back} heading="hidden" scripts={['/js/keypad.js']}>
      <Answer
        t={t}
        answer={answer}
        invalid={invalid}
        empty={t('Type the number on the cover.')}
        actionBase={data.actionBase}
        last={series.last_released_number}
        photoHref={photoHref}
      />
      <MissingRow t={t} missing={missing} href={`/serie/${series.id}`} />
      <Keypad t={t} action={`/edicola/${series.id}`} seriesName={series.name} value={value} data={data} suggestion={nextToBuy(series, entries)} />
    </AppLayout>
  )
}

/** Texts for /js/offline.js, which builds the offline newsstand from the copy kept on the phone. */
export function offlineText(t: T) {
  return {
    ...keypadText(t),
    stillMissing: t('Still missing:'),
    earlier: t('and {n} earlier'),
    dataFrom: t('Saved list on this phone, updated on {day} at {time}.'),
    pendingOne: t('1 purchase waiting: it is sent as soon as the network is back.'),
    pendingMany: t('{n} purchases waiting: they are sent as soon as the network is back.'),
    queued: t('waiting to be sent'),
    noFollowed: t('No followed series in the copy on this phone.'),
    photoPendingOne: t('1 photo waiting: it is sent as soon as the network is back.'),
    photoPendingMany: t('{n} photos waiting: they are sent as soon as the network is back.'),
    addPhoto: t('Add the photo'),
    changePhoto: t('Take the photo again'),
    photoSubject: t('{series} no. {number}'),
  }
}

/**
 * Newsstand without network. The service worker keeps this page (no personal data in it) and
 * serves it when a page cannot be loaded; the script fills it from the copy kept on the phone.
 */
export function OfflinePage({ t }: { t: T }) {
  return (
    <AppLayout title={t('At the newsstand')} t={t} tab="edicola" scripts={['/js/offline.js']}>
      <div id="offline-status" class="notice notice-info" role="status" hidden>
        <i class="ti ti-wifi-off" aria-hidden="true"></i>
        <span></span>
      </div>
      <section id="offline-empty" class="slip">
        <p>{t('This phone has no copy of your list yet. Open Celomanca once with the network: from then on the newsstand works offline too.')}</p>
        <a class="btn btn-primary btn-block" href="/accedi">
          {t('Sign in')}
        </a>
      </section>
      <div id="offline-pick" hidden>
        <p class="handnote">{t('Which series is it?')}</p>
        <div class="actions" id="offline-series"></div>
      </div>
      <div id="offline-lookup" hidden>
        <a class="back" href="/edicola" id="offline-back">
          <i class="ti ti-chevron-left" aria-hidden="true"></i>
          {t('Other series')}
        </a>
        <Answer t={t} answer={null} empty={t('Type the number on the cover.')} actionBase={null} last={null} />
        <p class="missing-row" id="missing-row"></p>
        <Keypad t={t} action="/edicola" seriesName="" value="" data={null} suggestion={null} />
      </div>
      <section id="offline-photo" hidden aria-labelledby="offline-photo-subject">
        <a class="back" href="/edicola" id="offline-photo-back">
          <i class="ti ti-chevron-left" aria-hidden="true"></i>
          {t('Back to the number')}
        </a>
        <p class="photo-subject" id="offline-photo-subject"></p>
        <PhotoEditor t={t} hasPhoto={false} title="" price="" />
      </section>
      <script type="application/json" id="photo-data" dangerouslySetInnerHTML={{ __html: scriptJson(photoData(t, null)) }}></script>
      <script type="application/json" id="offline-text" dangerouslySetInnerHTML={{ __html: scriptJson(offlineText(t)) }}></script>
    </AppLayout>
  )
}
