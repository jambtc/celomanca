import type { T } from '../i18n'
import { formatKey, urlKey, type IssueKey } from '../lib/numbers'
import type { EntryState } from '../services/collection'
import { scriptJson, type LookupAnswer, type LookupData } from '../services/lookup'
import { NumberMark, stateLabel } from './marks'

type KeypadProps = {
  t: T
  action: string
  seriesName: string
  value: string
  /** The list for /js/keypad.js; null when another script brings its own (offline newsstand). */
  data: LookupData | null
  /** Shown in the empty field: the next number to buy. Null when a script fills it in (offline newsstand). */
  suggestion: number | null
}

/**
 * Keypad over a plain GET form: it works without JavaScript (the server answers), and with
 * /js/keypad.js the answer appears at once from the embedded list.
 */
export function Keypad({ t, action, seriesName, value, data, suggestion }: KeypadProps) {
  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9']
  return (
    <>
      <form class="lookup" method="get" action={action} data-lookup={data ? 'lookup-data' : undefined} data-answer="lookup-answer">
        <div class="lookup-display">
          <span class="series-tag">{seriesName}</span>
          <label class="visually-hidden" for="lookup-n">
            {t('Issue number')}
          </label>
          <input id="lookup-n" name="n" value={value} inputmode="numeric" autocomplete="off" maxlength={16} placeholder={suggestion === null ? undefined : String(suggestion)} />
        </div>
        <div class="keypad" role="group" aria-label={t('Keypad')}>
          {digits.map((digit) => (
            <button type="button" class="key key-js" data-key={digit}>
              {digit}
            </button>
          ))}
          <button type="button" class="key key-word key-js" data-key="bis" aria-label={t('Add bis')}>
            bis
          </button>
          <button type="button" class="key key-js" data-key="0">
            0
          </button>
          <button type="button" class="key key-js" data-key="back" aria-label={t('Delete last digit')}>
            <i class="ti ti-backspace" aria-hidden="true"></i>
          </button>
          <button type="submit" class="key key-go key-wide">
            {t('Check')}
          </button>
        </div>
      </form>
      {data && <script type="application/json" id="lookup-data" dangerouslySetInnerHTML={{ __html: scriptJson(data) }}></script>}
    </>
  )
}

type MissingRowProps = {
  t: T
  missing: { shown: (IssueKey & { state: EntryState })[]; earlier: number }
  /** Where the full list is (the series page). */
  href: string
}

/**
 * "Still missing" above the keypad: the latest missing numbers, underlined in red as in the notebook.
 * With nothing missing the row stays empty (hidden): the series page already says so.
 */
export function MissingRow({ t, missing, href }: MissingRowProps) {
  if (missing.shown.length === 0) return <p class="missing-row" id="missing-row"></p>
  return (
    <p class="missing-row" id="missing-row">
      <span class="missing-label">{t('Still missing:')}</span>
      {missing.shown.map((entry) => (
        <NumberMark t={t} entry={entry} />
      ))}
      {missing.earlier > 0 && (
        <a class="missing-earlier" href={href}>
          {t('and {n} earlier', { n: missing.earlier })}
        </a>
      )}
    </p>
  )
}

type AnswerProps = {
  t: T
  answer: LookupAnswer | null
  /** Shown when nothing has been checked yet. */
  empty: string
  /** Version form target for the signed-in newsstand page. */
  actionBase: string | null
  /** The keypad was sent without a readable number. */
  invalid?: boolean
  /** Right after "L'ho comprato": the photo page of that cover, offered as the next step. */
  photoHref?: string | null
}

export function noteText(t: T, answer: LookupAnswer, last: number | null): string | null {
  if (answer.note === 'beyond_last') {
    return last === null ? t('No last issue set for this series yet.') : t('After the last issue you marked as released (no. {n}).', { n: last })
  }
  if (answer.note === 'before_start') return t('Before the number your collection starts from.')
  return null
}

export function Answer({ t, answer, empty, actionBase, last, invalid = false, photoHref = null }: AnswerProps & { last: number | null }) {
  return (
    <section id="lookup-answer" class={`answer${answer ? ` answer-${answer.state}` : ''}`} aria-live="polite">
      {answer ? (
        <>
          <span class="answer-word">{stateLabel(t, answer.state)}</span>
          <p class="answer-meta">
            {t('No. {number}', { number: formatKey(answer.key) })}
            {answer.versions.length > 0 && ` · ${answer.versions.join(', ')}`}
          </p>
          {answer.photos.length > 0 && (
            <div class="answer-covers">
              {answer.photos.map((src) => (
                <img src={src} alt="" decoding="async" />
              ))}
            </div>
          )}
          {noteText(t, answer, last) && <p class="answer-note">{noteText(t, answer, last)}</p>}
          {/* As on the offline newsstand: the photo comes first, above "Add version". */}
          {photoHref && (
            <a class="btn btn-big btn-primary" href={photoHref}>
              <i class="ti ti-camera" aria-hidden="true"></i>
              {t('Add the photo')}
            </a>
          )}
          {actionBase && answer.state !== 'skipped' && (
            <form method="post" action={`${actionBase}${urlKey(answer.key)}/versioni`}>
              <input type="hidden" name="from" value="edicola" />
              <button type="submit" class={`btn btn-big ${answer.state === 'owned' ? '' : 'btn-primary'}`}>
                <i class={`ti ${answer.state === 'owned' ? 'ti-copy-plus' : 'ti-check'}`} aria-hidden="true"></i>
                {answer.state === 'owned' ? t('Add version') : t('Bought it')}
              </button>
            </form>
          )}
        </>
      ) : invalid ? (
        <p class="answer-error" role="alert">
          <i class="ti ti-alert-triangle" aria-hidden="true"></i>
          {t('Type a number, for example 481 or 418 bis.')}
        </p>
      ) : (
        <p class="answer-empty">{empty}</p>
      )}
    </section>
  )
}
