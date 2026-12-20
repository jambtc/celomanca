import type { T } from '../i18n'
import { formatDate, formatPrice, priceInput } from '../lib/format'
import { formatKey, urlKey, type IssueKey } from '../lib/numbers'
import type { EntryState, IssueRow, SeriesRow } from '../services/collection'
import type { VersionRow } from '../services/issues'
import { photoUrl } from '../services/photos'
import { AppLayout, type Notice } from './Layout'
import { versionName } from './PhotoPage'
import { stateLabel } from './labels'

type Props = {
  t: T
  notice: Notice | null
  series: SeriesRow
  issueKey: IssueKey
  issue: IssueRow | null
  state: EntryState
  versions: VersionRow[]
  /** Prefilled price for a new cover (the last one paid in this issue or series), in cents. */
  price: number | null
}

export function IssuePage({ t, notice, series, issueKey, issue, state, versions, price }: Props) {
  const base = `/serie/${series.id}/numeri/${urlKey(issueKey)}`
  // Details edit the price and date of the first version; another version is added at the bottom.
  const first = versions[0]
  const addForm = (
    <section class="section" aria-labelledby="add-title">
      <h2 id="add-title">{first ? t('Another version') : t('Got it')}</h2>
      <form class="form" method="post" action={`${base}/versioni`}>
        <div class="field">
          <label for="label">{t('Cover')}</label>
          <input class="input" id="label" name="label" maxlength={60} placeholder={t('e.g. variant cover')} />
        </div>
        {!first && (
          <>
            <div class="field">
              <label for="purchasedOn">{t('Purchase date')}</label>
              <input class="input" id="purchasedOn" name="purchasedOn" type="date" />
            </div>
            <div class="field">
              <label for="price">{t('Cover price')}</label>
              <input class="input" id="price" name="price" inputmode="decimal" maxlength={20} value={price !== null ? priceInput(price) : ''} placeholder="5,80" />
            </div>
          </>
        )}
        <button type="submit" class={`btn btn-block${first ? '' : ' btn-primary'}`}>
          {first ? t('Add version') : t('Got it')}
        </button>
      </form>
    </section>
  )
  return (
    <AppLayout
      title={t('{series} no. {number}', { series: series.name, number: formatKey(issueKey) })}
      t={t}
      tab="collection"
      notice={notice}
      back={{ href: `/serie/${series.id}`, label: series.name }}
    >
      <div class={`answer answer-${state}`}>
        <span class="answer-word">{stateLabel(t, state)}</span>
        {issue?.title && <p class="answer-meta">{issue.title}</p>}
      </div>

      <section class="section" aria-labelledby="versions-title">
        <h2 id="versions-title">{t('My versions')}</h2>
        {versions.length === 0 ? (
          <p class="handnote">{t('No version yet: when you buy it, write it here.')}</p>
        ) : (
          <ul class="versions">
            {versions.map((version, index) => (
              <li>
                <a
                  class={`version-photo${version.photo_type === null ? ' version-photo-empty' : ''}`}
                  href={`${base}/versioni/${version.id}/foto`}
                  aria-label={
                    version.photo_type === null
                      ? t('Add a photo of {name}', { name: versionName(t, version, index) })
                      : t('Photo of {name}', { name: versionName(t, version, index) })
                  }
                >
                  {version.photo_type === null ? <i class="ti ti-camera-plus" aria-hidden="true"></i> : <img src={photoUrl(version, 'thumb')} alt="" loading="lazy" />}
                </a>
                <div class="version-text">
                  <strong>{versionName(t, version, index)}</strong>
                  <div class="hint">
                    {[version.purchased_on ? formatDate(version.purchased_on) : null, version.price_cents !== null ? formatPrice(version.price_cents) : null].filter(Boolean).join(' · ')}
                  </div>
                </div>
                <form method="post" action={`${base}/versioni/${version.id}/elimina`}>
                  <button type="submit" class="btn btn-quiet" aria-label={t('Delete version')}>
                    <i class="ti ti-trash" aria-hidden="true"></i>
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      {!first && addForm}

      <section class="section" aria-labelledby="details-title">
        <h2 id="details-title">{t('Details')}</h2>
        <form class="form" method="post" action={base}>
          <div class="field">
            <label for="title">{t('Title')}</label>
            <input class="input" id="title" name="title" maxlength={200} value={issue?.title ?? ''} />
          </div>
          {first && (
            <>
              <input type="hidden" name="version" value={String(first.id)} />
              <div class="field">
                <label for="price">{t('Cover price')}</label>
                <input
                  class="input"
                  id="price"
                  name="price"
                  inputmode="decimal"
                  maxlength={20}
                  value={first.price_cents !== null ? priceInput(first.price_cents) : ''}
                  placeholder="5,80"
                />
              </div>
              <div class="field">
                <label for="purchasedOn">{t('Purchase date')}</label>
                <input class="input" id="purchasedOn" name="purchasedOn" type="date" value={first.purchased_on ?? ''} />
              </div>
            </>
          )}
          <label class="check">
            <input type="checkbox" name="skipped" value="1" checked={state === 'skipped'} disabled={state === 'owned'} />
            <span>{t('Not interested: never list it as missing')}</span>
          </label>
          {/* One filled button per page: Save once I own it, "Got it" before. */}
          <button type="submit" class={`btn btn-block${first ? ' btn-primary' : ''}`}>
            {t('Save')}
          </button>
        </form>
      </section>

      {issue && !first && (
        <form class="section" method="post" action={`${base}/elimina`}>
          <button type="submit" class="btn btn-quiet btn-block">
            <i class="ti ti-eraser" aria-hidden="true"></i>
            {t('Remove this issue from the list')}
          </button>
        </form>
      )}

      {first && addForm}
    </AppLayout>
  )
}
