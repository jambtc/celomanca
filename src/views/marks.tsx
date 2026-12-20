import type { T } from '../i18n'
import { formatKey, type IssueKey } from '../lib/numbers'
import type { EntryState } from '../services/collection'
import { stateLabel } from './labels'

export { stateLabel }

/**
 * A number written on the page: circled (owned), red and underlined (missing), crossed out (skipped).
 * With `thumb` it also carries the photo sign, and the cover that js/covers.js shows in its place.
 */
export function NumberMark({ t, entry, href, thumb }: { t: T; entry: IssueKey & { state: EntryState }; href?: string; thumb?: string }) {
  const cls = `num num-${entry.state}${entry.suffix ? ' num-wide' : ''}${thumb ? ' num-has-photo' : ''}`
  const label = thumb ? `${stateLabel(t, entry.state)}, ${t('with photo')}` : stateLabel(t, entry.state)
  const number = (
    <>
      {entry.number}
      {entry.suffix && <small>{entry.suffix}</small>}
    </>
  )
  const content = thumb ? (
    <>
      <img class="num-cover" data-src={thumb} alt="" width={44} height={66} />
      <span class="num-text">{number}</span>
      <i class="ti ti-photo num-photo" aria-hidden="true"></i>
      <span class="visually-hidden">{`: ${label}`}</span>
    </>
  ) : (
    <>
      {number}
      <span class="visually-hidden">{`: ${label}`}</span>
    </>
  )
  return href ? (
    <a class={cls} href={href} title={`${formatKey(entry)}: ${label}`}>
      {content}
    </a>
  ) : (
    <span class={cls}>{content}</span>
  )
}

export function MarksLegend({ t }: { t: T }) {
  return (
    <div class="legend" aria-hidden="true">
      <span>
        <span class="num num-owned">12</span>
        {t('got it')}
      </span>
      <span>
        <span class="num num-missing">13</span>
        {t('missing')}
      </span>
      <span>
        <span class="num num-skipped">14</span>
        {t('not interested')}
      </span>
    </div>
  )
}
