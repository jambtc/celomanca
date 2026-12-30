import type { T } from '../i18n'
import { formatKey, urlKey, type IssueKey } from '../lib/numbers'
import type { Entry, SeriesRow } from '../services/collection'
import { stateLabel } from './labels'
import { AppLayout, type Notice } from './Layout'

/** The cover I photographed for an issue: the thumbnail for a small screen, the full one for a sharp one. */
export type CoverUrls = { thumb: string; cover: string }

type Props = {
  t: T
  notice: Notice | null
  series: SeriesRow
  entries: Entry[]
  covers: (entry: Entry) => CoverUrls | null
}

/** Where a slide is on the page: the address of "go to this number" without JavaScript. */
export const slideId = (key: IssueKey) => `n-${urlKey(key)}`

/**
 * The series one cover at a time. Swiping is the browser's own (scroll snap), so the page works
 * without JavaScript; js/browse.js adds the buttons, the arrow keys, a tap on the next cover and
 * mouse dragging.
 */
export function BrowsePage({ t, notice, series, entries, covers }: Props) {
  const base = `/serie/${series.id}`
  const firstMissing = entries.find((entry) => entry.state === 'missing')
  return (
    <AppLayout
      title={t('Browse {series}', { series: series.name })}
      t={t}
      tab="collection"
      notice={notice}
      back={{ href: base, label: series.name }}
      heading="hidden"
      scripts={entries.length > 0 ? ['/js/browse.js'] : []}
    >
      {entries.length === 0 ? (
        <p class="handnote">{t('Set the last issue released, or mark the issues you have.')}</p>
      ) : (
        <>
          <ol class="browse-track" id="browse-track" tabindex={0} aria-label={t('Issues of {series}', { series: series.name })}>
            {entries.map((entry) => (
              <Slide t={t} base={base} entry={entry} cover={covers(entry)} />
            ))}
          </ol>
          <div class="browse-nav" id="browse-nav" hidden>
            <button type="button" class="btn" id="browse-prev">
              <i class="ti ti-chevron-left" aria-hidden="true"></i>
              {t('Previous')}
            </button>
            <button type="button" class="btn" id="browse-next">
              {t('Next')}
              <i class="ti ti-chevron-right" aria-hidden="true"></i>
            </button>
          </div>
          <div class="browse-tools">
            <form class="browse-jump" id="browse-jump" method="get" action={`${base}/sfoglia`}>
              <label class="visually-hidden" for="browse-n">
                {t('Issue number')}
              </label>
              <input class="input" id="browse-n" name="n" maxlength={16} autocomplete="off" placeholder={t('No.')} required />
              <button type="submit" class="btn">
                {t('Go to number')}
              </button>
            </form>
            {firstMissing && (
              <a class="btn" href={`#${slideId(firstMissing)}`} data-browse-to={slideId(firstMissing)}>
                <i class="ti ti-player-skip-forward" aria-hidden="true"></i>
                {t('First missing')}
              </a>
            )}
          </div>
        </>
      )}
    </AppLayout>
  )
}

function Slide({ t, base, entry, cover }: { t: T; base: string; entry: Entry; cover: CoverUrls | null }) {
  const key = urlKey(entry)
  const title = entry.issue?.title
  return (
    <li class={`browse-slide browse-${entry.state}`} id={slideId(entry)} data-key={formatKey(entry)}>
      <a class="browse-cover" href={`${base}/numeri/${key}`} aria-label={t('Open no. {n}', { n: formatKey(entry) })}>
        {cover ? (
          <img
            src={cover.thumb}
            srcset={`${cover.thumb} 320w, ${cover.cover} 1600w`}
            sizes="(max-width: 699px) 60vw, 264px"
            alt=""
            width={264}
            height={396}
            loading="lazy"
            decoding="async"
            draggable={false}
          />
        ) : (
          <span class="browse-nophoto">
            <i class="ti ti-photo-off" aria-hidden="true"></i>
            {t('No photo')}
          </span>
        )}
      </a>
      <p class="browse-number">
        {entry.number}
        {entry.suffix && <small>{entry.suffix}</small>}
      </p>
      <p class="browse-state">{stateLabel(t, entry.state)}</p>
      {title && <p class="browse-title">{title}</p>}
      {entry.state !== 'owned' && (
        <form class="browse-mark" method="post" action={`${base}/sfoglia/${key}`}>
          <input type="hidden" name="action" value={entry.state === 'missing' ? 'owned' : 'missing'} />
          <button type="submit" class="btn">
            <i class={`ti ${entry.state === 'missing' ? 'ti-circle-check' : 'ti-arrow-back-up'}`} aria-hidden="true"></i>
            {entry.state === 'missing' ? t('Got it') : t('I miss it')}
          </button>
        </form>
      )}
    </li>
  )
}
