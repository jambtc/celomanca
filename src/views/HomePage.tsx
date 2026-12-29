import type { T } from '../i18n'
import { computeEntries, nextToBuy, type IssueRow } from '../services/collection'
import { lookupData, type LookupAnswer } from '../services/lookup'
import { Answer, Keypad } from './Lookup'
import { PublicLayout, type Notice } from './Layout'
import { MarksLegend, NumberMark } from './marks'

/** Example collection for the live demo: synthetic, and labelled as such on the page. */
export const DEMO_SERIES = { name: 'Dylan Dog', start_number: 470, last_released_number: 484 }
const DEMO_OWNED: Record<number, string[]> = {
  470: [], 471: [], 472: [], 473: [], 474: [], 475: [], 476: [], 478: [], 479: [], 480: [], 481: ['Copertina A', 'Copertina C'], 483: [],
}
const DEMO_SKIPPED = new Set([477])

export function demoEntries() {
  const issues: IssueRow[] = [...Object.keys(DEMO_OWNED).map(Number), ...DEMO_SKIPPED].map((number, index) => ({
    id: index + 1,
    series_id: 0,
    number,
    suffix: '',
    title: null,
    skipped: DEMO_SKIPPED.has(number) ? 1 : 0,
    versions: DEMO_OWNED[number] ? Math.max(1, DEMO_OWNED[number]!.length) : 0,
  }))
  return computeEntries(DEMO_SERIES, issues)
}

export function demoVersionLabels(entry: { number: number }): string[] {
  return DEMO_OWNED[entry.number] ?? []
}

export function keypadText(t: T) {
  return {
    owned: t('Got it'),
    missing: t('Missing'),
    skipped: t('Not interested'),
    number: t('No. {number}'),
    invalid: t('Type a number, for example 481 or 418 bis.'),
    beyondLast: t('After the last issue you marked as released (no. {n}).'),
    beforeStart: t('Before the number your collection starts from.'),
    noLast: t('No last issue set for this series yet.'),
    bought: t('Bought it'),
    another: t('Add version'),
  }
}

type Props = { t: T; value: string; answer: LookupAnswer | null; invalid?: boolean; notice: Notice | null; signedIn: boolean }

export function HomePage({ t, value, answer, invalid = false, notice, signedIn }: Props) {
  const entries = demoEntries()
  const data = lookupData(DEMO_SERIES, entries, demoVersionLabels, null, keypadText(t))
  return (
    <PublicLayout title={t('Got it or missing?')} t={t} notice={notice} signedIn={signedIn} wide scripts={['/js/keypad.js']} canonical="/">
      <div class="home-grid">
        <div>
          <h1 class="hero-title">
            {t('Is it')} <em>{t('missing?')}</em>
          </h1>
          <p class="lede">{t('Type the number of the issue in your hand: Celomanca tells you at once if it is already in your collection.')}</p>
          {signedIn ? (
            <a class="btn btn-primary btn-big" href="/collezione">
              {t('Open my collection')}
            </a>
          ) : (
            <>
              <a class="btn btn-primary btn-big" href="/registrati">
                {t('Start your mancolista')}
              </a>
              <p class="hint">
                {t('Free. Already have an account?')} <a href="/accedi">{t('Sign in')}</a>
              </p>
            </>
          )}
        </div>

        <section id="prova" aria-labelledby="demo-title">
          <h2 id="demo-title" class="demo-label">
            {t('Try it on an example collection')}
          </h2>
          <div class="numbers" aria-label={t('Example collection: Dylan Dog from no. 470 to 484')}>
            {entries.map((entry) => (
              <NumberMark t={t} entry={entry} />
            ))}
          </div>
          <MarksLegend t={t} />
          <Answer t={t} answer={answer} invalid={invalid} empty={t('Try 481, then 482.')} actionBase={null} last={DEMO_SERIES.last_released_number} />
          <Keypad t={t} action="/#prova" seriesName={DEMO_SERIES.name} value={value} data={data} suggestion={nextToBuy({ start_number: DEMO_SERIES.start_number }, entries)} />
        </section>
      </div>

      <section class="section" aria-labelledby="how-title">
        <h2 id="how-title">{t('Your list, the way you keep it')}</h2>
        <ol class="steps">
          <li>
            <div>
              <strong>{t('Write the series you follow')}</strong>
              <p>{t('Name, how often it comes out, the number your collection starts from. No catalogue to search.')}</p>
            </div>
          </li>
          <li>
            <div>
              <strong>{t('Mark what you have, all at once')}</strong>
              <p>{t('Write "1-120, 125, 418 bis" and they are all circled. Bis issues and variant covers have their place.')}</p>
            </div>
          </li>
          <li>
            <div>
              <strong>{t('At the newsstand, ask the keypad')}</strong>
              <p>{t('Number in, answer out: got it or missing. One tap marks it as bought.')}</p>
            </div>
          </li>
        </ol>
      </section>

      <section class="section" aria-labelledby="yours-title">
        <h2 id="yours-title">{t('Your data stays yours')}</h2>
        <p>{t('Nobody else sees your collection. You can download it as a spreadsheet whenever you like, and delete the account with everything in it.')}</p>
        <p>{t('On the phone it installs like an app: open it from the browser menu and add it to the home screen.')}</p>
        {!signedIn && (
          <a class="btn btn-primary" href="/registrati">
            {t('Start your mancolista')}
          </a>
        )}
      </section>
    </PublicLayout>
  )
}
