import type { T } from '../i18n'
import { formatPrice } from '../lib/format'
import { computeEntries, type IssueRow, type SeriesRow } from './collection'
import { listAllVersions, type VersionRow } from './issues'
import { listAllIssues, listSeries } from './series'
import { stateLabel } from '../views/labels'

export type Collection = { series: SeriesRow[]; issues: IssueRow[]; versions: VersionRow[] }

export async function loadCollection(db: D1Database, userId: number): Promise<Collection> {
  const [series, issues, versions] = await Promise.all([listSeries(db, userId), listAllIssues(db, userId), listAllVersions(db, userId)])
  return { series, issues, versions }
}

/**
 * A cell for spreadsheets: quoted, and text starting with a formula character is prefixed with an
 * apostrophe so Excel/LibreOffice never run it (CSV injection).
 */
export function csvCell(value: string | number | null): string {
  let text = value === null ? '' : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

/** One row per owned version; missing and skipped issues get one row without a version. */
export function collectionCsv(collection: Collection, t: T): string {
  const issuesBySeries = Map.groupBy(collection.issues, (issue) => issue.series_id)
  const versionsByIssue = Map.groupBy(collection.versions, (version) => version.issue_id)
  const rows: (string | number | null)[][] = [
    [t('Series'), t('Publisher'), t('Number'), t('Suffix'), t('Title'), t('Status'), t('Version'), t('Purchase date'), t('Price')],
  ]
  for (const series of collection.series) {
    for (const entry of computeEntries(series, issuesBySeries.get(series.id) ?? [])) {
      const base = [series.name, series.publisher, entry.number, entry.suffix, entry.issue?.title ?? null, stateLabel(t, entry.state)]
      const versions = entry.issue ? (versionsByIssue.get(entry.issue.id) ?? []) : []
      if (versions.length === 0) {
        rows.push([...base, null, null, null])
        continue
      }
      versions.forEach((version, index) => {
        rows.push([
          ...base,
          version.label ?? t('Version {n}', { n: index + 1 }),
          version.purchased_on,
          version.price_cents === null ? null : formatPrice(version.price_cents),
        ])
      })
    }
  }
  // Semicolons and BOM: what Excel expects with Italian regional settings.
  return `﻿${rows.map((row) => row.map(csvCell).join(';')).join('\r\n')}\r\n`
}

/** Raw data for backup: series with their issues and versions. */
export function collectionJson(collection: Collection, exportedAt: Date) {
  const issuesBySeries = Map.groupBy(collection.issues, (issue) => issue.series_id)
  const versionsByIssue = Map.groupBy(collection.versions, (version) => version.issue_id)
  return {
    format: 'celomanca-export',
    version: 1,
    exportedAt: exportedAt.toISOString(),
    series: collection.series.map((series) => ({
      id: series.id,
      name: series.name,
      publisher: series.publisher,
      frequency: series.frequency,
      releaseDay: series.release_day,
      startNumber: series.start_number,
      lastReleasedNumber: series.last_released_number,
      followed: series.followed === 1,
      previousSeriesId: series.previous_series_id,
      issues: (issuesBySeries.get(series.id) ?? []).map((issue) => ({
        number: issue.number,
        suffix: issue.suffix,
        title: issue.title,
        skipped: issue.skipped === 1,
        versions: (versionsByIssue.get(issue.id) ?? []).map((version) => ({
          label: version.label,
          purchasedOn: version.purchased_on,
          priceCents: version.price_cents,
        })),
      })),
    })),
  }
}
