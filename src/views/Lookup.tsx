import type { T } from '../i18n'
import { formatKey, urlKey } from '../lib/numbers'
import { scriptJson, type LookupAnswer, type LookupData } from '../services/lookup'
import { stateLabel } from './marks'

type KeypadProps = {
  t: T
  action: string
  seriesName: string
  value: string
  data: LookupData
}

/**
 * Keypad over a plain GET form: it works without JavaScript (the server answers), and with
 * /js/keypad.js the answer appears at once from the embedded list.
 */
export function Keypad({ t, action, seriesName, value, data }: KeypadProps) {
  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9']
  return (
    <>
      <form class="lookup" method="get" action={action} data-lookup="lookup-data" data-answer="lookup-answer">
        <div class="lookup-display">
          <span class="series-tag">{seriesName}</span>
          <label class="visually-hidden" for="lookup-n">
            {t('Issue number')}
          </label>
          <input id="lookup-n" name="n" value={value} inputmode="numeric" autocomplete="off" maxlength={16} placeholder="481" />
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
      <script type="application/json" id="lookup-data" dangerouslySetInnerHTML={{ __html: scriptJson(data) }}></script>
    </>
  )
}

type AnswerProps = {
  t: T
  answer: LookupAnswer | null
  /** Shown when nothing has been checked yet. */
  empty: string
  /** Version form target for the signed-in newsstand page. */
  actionBase: string | null
}

export function noteText(t: T, answer: LookupAnswer, last: number | null): string | null {
  if (answer.note === 'beyond_last') {
    return last === null ? t('No last issue set for this series yet.') : t('After the last issue you marked as released (no. {n}).', { n: last })
  }
  if (answer.note === 'before_start') return t('Before the number your collection starts from.')
  return null
}

export function Answer({ t, answer, empty, actionBase, last }: AnswerProps & { last: number | null }) {
  return (
    <section id="lookup-answer" class={`answer${answer ? ` answer-${answer.state}` : ''}`} aria-live="polite">
      {answer ? (
        <>
          <span class="answer-word">{stateLabel(t, answer.state)}</span>
          <p class="answer-meta">
            {t('No. {number}', { number: formatKey(answer.key) })}
            {answer.versions.length > 0 && ` · ${answer.versions.join(', ')}`}
          </p>
          {noteText(t, answer, last) && <p class="answer-note">{noteText(t, answer, last)}</p>}
          {actionBase && answer.state !== 'skipped' && (
            <form method="post" action={`${actionBase}${urlKey(answer.key)}/versioni`}>
              <input type="hidden" name="from" value="edicola" />
              <button type="submit" class={`btn btn-big ${answer.state === 'owned' ? '' : 'btn-primary'}`}>
                <i class={`ti ${answer.state === 'owned' ? 'ti-copy-plus' : 'ti-check'}`} aria-hidden="true"></i>
                {answer.state === 'owned' ? t('Another version') : t('Bought it')}
              </button>
            </form>
          )}
        </>
      ) : (
        <p class="answer-empty">{empty}</p>
      )}
    </section>
  )
}
