import type { T } from '../i18n'
import type { EntryState } from '../services/collection'
import type { Frequency } from '../validation'

export function frequencyLabel(t: T, frequency: Frequency): string {
  const labels: Record<Frequency, string> = {
    monthly: t('Monthly'),
    bimonthly: t('Every two months'),
    annual: t('Yearly'),
    irregular: t('Irregular'),
  }
  return labels[frequency]
}

export function stateLabel(t: T, state: EntryState): string {
  const labels: Record<EntryState, string> = {
    owned: t('Got it'),
    missing: t('Missing'),
    skipped: t('Not interested'),
  }
  return labels[state]
}
