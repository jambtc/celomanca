import { it } from './it'

/**
 * English source messages are the catalog keys (same model as Yii::t).
 * Placeholders use {name}. Output encoding is done by the JSX renderer.
 */
export type Locale = 'en' | 'it'

const CATALOGS: Record<Locale, Readonly<Record<string, string>>> = {
  en: {},
  it,
}

/** Single-user app in Italian. */
export const LOCALE: Locale = 'it'

export function t(locale: Locale, message: string, params: Record<string, string | number> = {}): string {
  const template = CATALOGS[locale][message] ?? message
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in params ? String(params[key]) : match))
}

export type T = (message: string, params?: Record<string, string | number>) => string

export function translator(locale: Locale = LOCALE): T {
  return (message, params) => t(locale, message, params)
}
