import type { T } from '../i18n'
import { formatKey, type IssueKey } from '../lib/numbers'
import type { EntryState } from '../services/collection'
import { stateLabel } from './labels'

export { stateLabel }

/** A number written on the page: circled (owned), red and underlined (missing), crossed out (skipped). */
export function NumberMark({ t, entry, href }: { t: T; entry: IssueKey & { state: EntryState }; href?: string }) {
  const cls = `num num-${entry.state}${entry.suffix ? ' num-wide' : ''}`
  const content = (
    <>
      {entry.number}
      {entry.suffix && <small>{entry.suffix}</small>}
      <span class="visually-hidden">{`: ${stateLabel(t, entry.state)}`}</span>
    </>
  )
  return href ? (
    <a class={cls} href={href} title={`${formatKey(entry)}: ${stateLabel(t, entry.state)}`}>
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
