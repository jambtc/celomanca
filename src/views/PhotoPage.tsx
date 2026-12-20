import type { T } from '../i18n'
import { priceInput } from '../lib/format'
import { formatKey, type IssueKey } from '../lib/numbers'
import type { SeriesRow } from '../services/collection'
import type { VersionRow } from '../services/issues'
import { scriptJson } from '../services/lookup'
import { PHOTO_SIZES, photoUrl } from '../services/photos'
import { AppLayout, type Notice } from './Layout'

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
}

export function versionName(t: T, version: Pick<VersionRow, 'label'>, index: number): string {
  return version.label ?? t('Version {n}', { n: index + 1 })
}

/**
 * Photo of one cover: taken or picked, its four corners found (and draggable onto the edges), title and
 * price read on the cover, then straightened and reduced on the phone (public/js/photo.js). The original
 * never leaves the phone; title and price are sent as written in their fields.
 */
export function PhotoPage({ t, notice, series, issueKey, version, issueTitle, index, base }: Props) {
  const name = versionName(t, version, index)
  const issueName = t('{series} no. {number}', { series: series.name, number: formatKey(issueKey) })
  const action = `${base}/versioni/${version.id}/foto`
  const data = {
    action,
    sizes: { cover: PHOTO_SIZES.cover.side, thumb: PHOTO_SIZES.thumb.side },
    // A little below the server limits, so a photo the phone accepts is never refused.
    maxBytes: { cover: PHOTO_SIZES.cover.maxBytes - 20_000, thumb: PHOTO_SIZES.thumb.maxBytes - 5_000 },
    text: {
      corners: [t('Top left corner'), t('Top right corner'), t('Bottom right corner'), t('Bottom left corner')],
      reading: t('Opening the photo…'),
      unreadable: t('This photo cannot be opened. Try another one, or take it again.'),
      preparing: t('Straightening and reducing the photo…'),
      sending: t('Sending…'),
      tooBig: t('The photo is still too heavy after reducing it. Crop it closer to the cover.'),
      failed: t('The photo was not saved. Check the connection and try again.'),
      signedOut: t('Your session has expired: sign in again, then repeat the photo.'),
      readingCover: t('Reading the title and price on the cover…'),
      readDone: t('Read on the cover: check them before saving.'),
      readNothing: t('They cannot be read on this cover: write them here if you like.'),
      badPrice: t('The price is not valid: write it like 5,80.'),
      badFields: t('Check the title and the price, then save again.'),
    },
  }
  return (
    <AppLayout title={t('Photo of the cover')} t={t} tab="collection" notice={notice} back={{ href: base, label: issueName }} scripts={['/js/photo.js']}>
      <p class="photo-subject">
        {issueName} · {name}
      </p>

      {version.photo_type !== null && (
        <figure class="photo-current" id="photo-current">
          <img src={photoUrl(version, 'cover')} alt={t('Your photo of {name}', { name })} />
        </figure>
      )}

      <noscript>
        <p class="notice notice-error">{t('Preparing the photo needs JavaScript, which is turned off in this browser.')}</p>
      </noscript>

      <div class="photo-pick" id="photo-pick">
        <input class="file-input visually-hidden" id="photo-camera" type="file" accept="image/*" capture="environment" />
        <label class="btn btn-big btn-block btn-primary" for="photo-camera">
          <i class="ti ti-camera" aria-hidden="true"></i>
          {version.photo_type === null ? t('Take the photo') : t('Take a new photo')}
        </label>
        <input class="file-input visually-hidden" id="photo-gallery" type="file" accept="image/*" />
        <label class="btn btn-big btn-block" for="photo-gallery">
          <i class="ti ti-photo" aria-hidden="true"></i>
          {t('Pick from the gallery')}
        </label>
        <p class="hint">{t('Only the cropped cover is sent, reduced on this phone. The original photo stays here, and so does its position data.')}</p>
      </div>

      <section class="photo-edit" id="photo-edit" hidden aria-labelledby="photo-edit-title">
        <h2 id="photo-edit-title" class="handnote">
          {t('Check the four corners: drag them onto the edges of the cover if needed.')}
        </h2>
        <div class="photo-stage" id="photo-stage"></div>
        <div class="actions-row">
          <button type="button" class="btn" id="photo-rotate">
            <i class="ti ti-rotate-clockwise" aria-hidden="true"></i>
            {t('Rotate')}
          </button>
          <button type="button" class="btn btn-quiet" id="photo-again">
            <i class="ti ti-arrow-back-up" aria-hidden="true"></i>
            {t('Another photo')}
          </button>
        </div>
        <div class="photo-read form" role="group" aria-labelledby="photo-read-title">
          <div>
            <h3 id="photo-read-title">{t('Title and price')}</h3>
            <p class="hint photo-read-status" id="photo-read-status" role="status" aria-live="polite"></p>
          </div>
          <div class="field">
            <label for="read-title">{t('Title')}</label>
            <input class="input" id="read-title" maxlength={200} autocomplete="off" value={issueTitle ?? ''} />
          </div>
          <div class="field">
            <label for="read-price">{t('Cover price')}</label>
            <input
              class="input"
              id="read-price"
              inputmode="decimal"
              maxlength={20}
              autocomplete="off"
              placeholder="5,80"
              value={version.price_cents !== null ? priceInput(version.price_cents) : ''}
            />
            <p class="hint">{t('What you leave empty stays as it is.')}</p>
          </div>
        </div>
        <button type="button" class="btn btn-big btn-block btn-primary photo-save" id="photo-save">
          <i class="ti ti-check" aria-hidden="true"></i>
          {t('Save the photo')}
        </button>
      </section>

      <p class="photo-status" id="photo-status" role="status" aria-live="polite"></p>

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
