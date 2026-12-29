import type { T } from '../i18n'
import { priceInput } from '../lib/format'
import { formatKey, type IssueKey } from '../lib/numbers'
import type { SeriesRow } from '../services/collection'
import type { VersionRow } from '../services/issues'
import { scriptJson } from '../services/lookup'
import { photoUrl } from '../services/photos'
import { AppLayout, type Notice } from './Layout'
import { PhotoEditor, photoData } from './PhotoEditor'

type Props = {
  t: T
  notice: Notice | null
  series: SeriesRow
  issueKey: IssueKey
  version: VersionRow
  /** The title already saved for the issue, shown in its field. */
  issueTitle: string | null
  /** Position among the versions of the issue, for "Version 2" when it has no name. */
  index: number
  /** The issue page. */
  base: string
  /** Opened from the newsstand right after a purchase: back and save return to the keypad. */
  fromEdicola?: boolean
}

export function versionName(t: T, version: Pick<VersionRow, 'label'>, index: number): string {
  return version.label ?? t('Version {n}', { n: index + 1 })
}

/**
 * Photo of one cover: taken or picked, its four corners found (and draggable onto the edges), title and
 * price read on the cover, then straightened and reduced on the phone (public/js/photo.js). The original
 * never leaves the phone; title and price are sent as written in their fields. Without network the
 * photo waits on the phone (public/js/photo-page.js).
 */
export function PhotoPage({ t, notice, series, issueKey, version, issueTitle, index, base, fromEdicola = false }: Props) {
  const name = versionName(t, version, index)
  const issueName = t('{series} no. {number}', { series: series.name, number: formatKey(issueKey) })
  const action = `${base}/versioni/${version.id}/foto`
  const data = photoData(t, fromEdicola ? `${action}?from=edicola` : action)
  const back = fromEdicola
    ? { href: `/edicola/${series.id}?n=${encodeURIComponent(formatKey(issueKey))}`, label: t('Back to the number') }
    : { href: base, label: issueName }
  return (
    <AppLayout title={t('Photo of the cover')} t={t} tab={fromEdicola ? 'edicola' : 'collection'} notice={notice} back={back} scripts={['/js/photo-page.js']}>
      <p class="photo-subject">
        {issueName} · {name}
      </p>

      {version.photo_type !== null && (
        <figure class="photo-current" id="photo-current">
          <img src={photoUrl(version, 'cover')} alt={t('Your photo of {name}', { name })} />
        </figure>
      )}

      <PhotoEditor
        t={t}
        hasPhoto={version.photo_type !== null}
        title={issueTitle ?? ''}
        price={version.price_cents !== null ? priceInput(version.price_cents) : ''}
      />

      {version.photo_type !== null && (
        <form class="section" method="post" action={`${action}/elimina`}>
          <button type="submit" class="btn btn-quiet btn-block">
            <i class="ti ti-trash" aria-hidden="true"></i>
            {t('Delete the photo')}
          </button>
        </form>
      )}

      <script type="application/json" id="photo-data" dangerouslySetInnerHTML={{ __html: scriptJson(data) }}></script>
    </AppLayout>
  )
}
