import type { T } from '../i18n'
import { PHOTO_SIZES } from '../services/photos'

/** As MAX_QUEUED in public/js/photo-queue.js. */
export const MAX_QUEUED_PHOTOS = 10

/** Sizes, limits and texts for public/js/photo.js; `action` where the photo page sends it. */
export function photoData(t: T, action: string | null) {
  return {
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
      readOffline: t('Without network they cannot be read yet: write them here if you like.'),
      badPrice: t('The price is not valid: write it like 5,80.'),
      badFields: t('Check the title and the price, then save again.'),
      queuedPhoto: t('Photo kept on this phone: it is sent as soon as the network is back.'),
      queueFull: t('There are already {n} photos waiting on this phone: open Celomanca with the network to send them.', { n: MAX_QUEUED_PHOTOS }),
    },
  }
}

type Props = {
  t: T
  /** The version already has a photo: "Take a new photo". */
  hasPhoto: boolean
  title: string
  price: string
}

/**
 * The photo editor: take or pick the photo, the four corners, title and price, save. Shared by the
 * photo page and the offline newsstand; public/js/photo.js drives it.
 */
export function PhotoEditor({ t, hasPhoto, title, price }: Props) {
  return (
    <>
      <noscript>
        <p class="notice notice-error">{t('Preparing the photo needs JavaScript, which is turned off in this browser.')}</p>
      </noscript>

      <div class="photo-pick" id="photo-pick">
        <input class="file-input visually-hidden" id="photo-camera" type="file" accept="image/*" capture="environment" />
        <label class="btn btn-big btn-block btn-primary" for="photo-camera">
          <i class="ti ti-camera" aria-hidden="true"></i>
          {hasPhoto ? t('Take a new photo') : t('Take the photo')}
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
            <input class="input" id="read-title" maxlength={200} autocomplete="off" value={title} />
          </div>
          <div class="field">
            <label for="read-price">{t('Cover price')}</label>
            <input class="input" id="read-price" inputmode="decimal" maxlength={20} autocomplete="off" placeholder="5,80" value={price} />
            <p class="hint">{t('What you leave empty stays as it is.')}</p>
          </div>
        </div>
        <button type="button" class="btn btn-big btn-block btn-primary photo-save" id="photo-save">
          <i class="ti ti-check" aria-hidden="true"></i>
          {t('Save the photo')}
        </button>
      </section>

      <p class="photo-status" id="photo-status" role="status" aria-live="polite"></p>
    </>
  )
}
