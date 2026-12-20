import type { T } from '../i18n'
import { nextRelease } from '../lib/release'
import type { SeriesRow } from '../services/collection'
import { FREQUENCIES } from '../validation'
import { frequencyLabel } from './labels'
import { AppLayout, type Notice } from './Layout'

type Props = {
  t: T
  notice: Notice | null
  /** Null for a new series. */
  series: SeriesRow | null
  /** Candidates for "continues from". */
  others: SeriesRow[]
}

export function SeriesFormPage({ t, notice, series, others }: Props) {
  const action = series ? `/serie/${series.id}` : '/serie'
  const next = series ? nextRelease(series) : null
  return (
    <AppLayout
      title={series ? t('Edit series') : t('New series')}
      t={t}
      tab="collection"
      notice={notice}
      back={series ? { href: `/serie/${series.id}`, label: series.name } : { href: '/collezione', label: t('My collection') }}
    >
      <form class="form" method="post" action={action}>
        <div class="field">
          <label for="name">{t('Name')}</label>
          <input class="input" id="name" name="name" required maxlength={120} value={series?.name ?? ''} placeholder="Dylan Dog" />
        </div>
        <div class="field">
          <label for="publisher">{t('Publisher')}</label>
          <input class="input" id="publisher" name="publisher" maxlength={120} value={series?.publisher ?? ''} placeholder="Sergio Bonelli Editore" />
        </div>
        <div class="field">
          <label for="frequency">{t('How often it comes out')}</label>
          <select class="select" id="frequency" name="frequency">
            {FREQUENCIES.map((frequency) => (
              <option value={frequency} selected={(series?.frequency ?? 'monthly') === frequency}>
                {frequencyLabel(t, frequency)}
              </option>
            ))}
          </select>
        </div>
        <div class="field">
          <label for="releaseDay">{t('Indicative release day')}</label>
          <input class="input" id="releaseDay" name="releaseDay" type="number" inputmode="numeric" min={1} max={31} value={series?.release_day ?? ''} aria-describedby="releaseDay-hint" />
          <p class="hint" id="releaseDay-hint">
            {t('Day of the month it reaches the newsstand; 31 means end of month.')}
          </p>
        </div>
        <div class="field">
          <label for="startNumber">{t('My collection starts from number')}</label>
          <input class="input" id="startNumber" name="startNumber" type="number" inputmode="numeric" min={0} max={99999} value={series?.start_number ?? 1} aria-describedby="startNumber-hint" />
          <p class="hint" id="startNumber-hint">
            {t('Missing issues are counted from here.')}
          </p>
        </div>
        <div class="field">
          <label for="lastReleasedNumber">{t('Last issue released')}</label>
          <input class="input" id="lastReleasedNumber" name="lastReleasedNumber" type="number" inputmode="numeric" min={0} max={99999} value={series?.last_released_number ?? ''} aria-describedby="last-hint" />
          <p class="hint" id="last-hint">
            {t('It moves forward by itself when you mark a newer issue.')}
          </p>
        </div>
        <div class="field">
          <label for="nextOn">{t('Next issue expected on')}</label>
          <input class="input" id="nextOn" name="nextOn" type="date" value={next?.on ?? ''} aria-describedby="nextOn-hint" />
          <p class="hint" id="nextOn-hint">
            {t('Worked out from the release day: move it if the publisher brings the issue forward or late, empty it to work it out again. For irregular series, set it yourself.')}
          </p>
        </div>
        {others.length > 0 && (
          <div class="field">
            <label for="previousSeriesId">{t('Continues from')}</label>
            <select class="select" id="previousSeriesId" name="previousSeriesId" aria-describedby="previous-hint">
              <option value="">{t('None')}</option>
              {others.map((other) => (
                <option value={String(other.id)} selected={series?.previous_series_id === other.id}>
                  {other.name}
                </option>
              ))}
            </select>
            <p class="hint" id="previous-hint">
              {t('For a series that restarts its numbering, e.g. a second series.')}
            </p>
          </div>
        )}
        <button type="submit" class="btn btn-primary btn-big btn-block">
          {series ? t('Save') : t('Write the series')}
        </button>
      </form>

      {series && (
        <form class="slip slip-red form section" method="post" action={`/serie/${series.id}/elimina`}>
          <h2>{t('Delete series')}</h2>
          <p>{t('Deletes the series with all its issues and versions. It cannot be undone.')}</p>
          <div class="field">
            <label for="confirmName">{t('Type the series name to confirm')}</label>
            <input class="input" id="confirmName" name="confirmName" autocomplete="off" maxlength={120} />
          </div>
          <button type="submit" class="btn btn-red btn-block">
            {t('Delete series')}
          </button>
        </form>
      )}
    </AppLayout>
  )
}
