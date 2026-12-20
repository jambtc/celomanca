import { Hono, type Context } from 'hono'
import { deleteCookie } from 'hono/cookie'
import type { AppEnv, SessionUser } from '../env'
import { translator } from '../i18n'
import { verifyPassword } from '../lib/crypto'
import { formatKey, parseIssueList, parseUrlKey, urlKey, type IssueKey } from '../lib/numbers'
import { underLimit } from '../lib/rateLimit'
import { CLEAR_SITE_DATA } from '../middleware/security'
import { computeEntries, latestMissing, stateOf, summarize, type Entry, type SeriesRow } from '../services/collection'
import { collectionCsv, collectionJson, loadCollection } from '../services/export'
import { addVersion, applyBulk, deleteIssue, deleteVersion, getIssue, listAllVersions, listSeriesVersions, suggestedPrice, updateIssue, type VersionRow } from '../services/issues'
import { clientEntries, lookup, lookupData, parseLookup, type OfflineData } from '../services/lookup'
import { createSeries, deleteSeries, getSeries, listAllIssues, listIssues, listSeries, listSeriesWithSummary, setFollowed, updateSeries } from '../services/series'
import { SESSION_COOKIE } from '../services/session'
import { deleteUser, findUserById, setPassword } from '../services/users'
import { bulkSchema, changePasswordSchema, deleteAccountSchema, deleteSeriesSchema, idParam, issueSchema, purchaseSchema, seriesSchema, versionSchema } from '../validation'
import { AccountPage } from '../views/AccountPage'
import { CollectionPage } from '../views/CollectionPage'
import { EdicolaIndexPage, EdicolaSeriesPage } from '../views/EdicolaPages'
import { keypadText } from '../views/HomePage'
import { IssuePage } from '../views/IssuePage'
import { NotFoundPage } from '../views/NotFoundPage'
import { SeriesFormPage } from '../views/SeriesFormPage'
import { SeriesPage } from '../views/SeriesPage'
import { clientIp, formFields, noticeFrom, redirectWith, renderPage, startSession } from './helpers'

/** Pages behind sign-in. Every series lookup is scoped to the signed-in user. */
export const collectionRoutes = new Hono<AppEnv>()
const t = translator()

const me = (c: Context<AppEnv>): SessionUser => c.get('user')!
const notFound = (c: Context<AppEnv>) => renderPage(c, <NotFoundPage t={t} />, 404)

/** The series from the :id parameter, only if it belongs to me. */
async function seriesParam(c: Context<AppEnv>): Promise<SeriesRow | null> {
  const id = idParam.safeParse(c.req.param('id'))
  return id.success ? getSeries(c.env.DB, me(c).id, id.data) : null
}

/** Series plus issue key from the URL; the issue is always looked up inside that series. */
async function issueParams(c: Context<AppEnv>): Promise<{ series: SeriesRow; key: IssueKey } | null> {
  const key = parseUrlKey(c.req.param('key') ?? '')
  if (!key) return null
  const series = await seriesParam(c)
  return series ? { series, key } : null
}

/** Version labels for the newsstand answer: cover names, or a count when they have none. */
function labelsFor(versions: VersionRow[]): (entry: Entry) => string[] {
  const byIssue = Map.groupBy(versions, (version) => version.issue_id)
  return (entry) => {
    const own = entry.issue ? (byIssue.get(entry.issue.id) ?? []) : []
    const labels = own.map((version) => version.label).filter((label): label is string => label !== null)
    if (labels.length > 0) return labels
    return own.length > 1 ? [t('{n} versions', { n: own.length })] : []
  }
}

/** A day in Italy as YYYY-MM-DD; today by default, the purchase date of an issue bought at the newsstand. */
function dayInItaly(date = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(date)
}
const todayInItaly = () => dayInItaly()

/** Numbers shown in the "still missing" row above the keypad. */
export const MISSING_SHOWN = 6

/** A date sent by the phone: not before 2000, not after tomorrow (a phone clock a little ahead). */
function plausiblePurchaseDate(on: string): boolean {
  return on >= '2000-01-01' && on <= dayInItaly(new Date(Date.now() + 86_400_000))
}

// Dashboard

collectionRoutes.get('/collezione', async (c) => {
  const items = await listSeriesWithSummary(c.env.DB, me(c).id)
  return renderPage(c, <CollectionPage t={t} notice={noticeFrom(c, t)} items={items} />)
})

// Newsstand

collectionRoutes.get('/edicola', async (c) => {
  const series = (await listSeries(c.env.DB, me(c).id)).filter((row) => row.followed)
  if (series.length === 1) return c.redirect(`/edicola/${series[0]!.id}`, 303)
  return renderPage(c, <EdicolaIndexPage t={t} notice={noticeFrom(c, t)} series={series} />)
})

// Newsstand without network: the phone keeps this copy and queues purchases (public/js/sync.js).

collectionRoutes.get('/edicola/dati', async (c) => {
  const user = me(c)
  const [series, issues, versions] = await Promise.all([listSeries(c.env.DB, user.id), listAllIssues(c.env.DB, user.id), listAllVersions(c.env.DB, user.id)])
  const issuesBySeries = Map.groupBy(issues, (issue) => issue.series_id)
  const labels = labelsFor(versions)
  const data: OfflineData = {
    format: 1,
    user: user.id,
    at: new Date().toISOString(),
    series: series
      .filter((row) => row.followed)
      .map((row) => ({
        id: row.id,
        name: row.name,
        start: row.start_number,
        last: row.last_released_number,
        entries: clientEntries(computeEntries(row, issuesBySeries.get(row.id) ?? []), labels),
      })),
  }
  return c.json(data)
})

/** A purchase queued offline. Idempotent on `ref`; JSON answers for the sync script. */
collectionRoutes.post('/edicola/acquisti', async (c) => {
  const parsed = purchaseSchema.safeParse(await formFields(c))
  const key = parsed.success ? parseUrlKey(parsed.data.key) : null
  if (!parsed.success || !key || !plausiblePurchaseDate(parsed.data.on)) return c.json({ error: 'invalid' }, 400)
  const series = await getSeries(c.env.DB, me(c).id, parsed.data.series)
  if (!series) return c.json({ error: 'not_found' }, 404)
  const result = await addVersion(c.env.DB, series.id, key, { purchasedOn: parsed.data.on }, parsed.data.ref)
  return result.ok ? c.json({ ok: true }) : c.json({ error: 'version_limit' }, 409)
})

collectionRoutes.get('/edicola/:id', async (c) => {
  const series = await seriesParam(c)
  if (!series) return notFound(c)
  const [issues, versions, all] = await Promise.all([
    listIssues(c.env.DB, series.id),
    listSeriesVersions(c.env.DB, series.id),
    listSeries(c.env.DB, me(c).id),
  ])
  const others = all.filter((row) => row.followed && row.id !== series.id).length > 0
  const entries = computeEntries(series, issues)
  const labels = labelsFor(versions)
  const value = (c.req.query('n') ?? '').slice(0, 16)
  const key = parseLookup(value)
  const answer = key ? lookup(series, entries, key, labels) : null
  const data = lookupData(series, entries, labels, `/serie/${series.id}/numeri/`, keypadText(t))
  const missing = latestMissing(entries, MISSING_SHOWN)
  return renderPage(
    c,
    <EdicolaSeriesPage t={t} notice={noticeFrom(c, t)} series={series} value={value} answer={answer} data={data} others={others} missing={missing} />,
  )
})

// Series

collectionRoutes.get('/serie/nuova', async (c) => {
  const others = await listSeries(c.env.DB, me(c).id)
  return renderPage(c, <SeriesFormPage t={t} notice={noticeFrom(c, t)} series={null} others={others} />)
})

collectionRoutes.post('/serie', async (c) => {
  const parsed = seriesSchema.safeParse(await formFields(c))
  if (!parsed.success) return redirectWith(c, '/serie/nuova', 'invalid')
  const result = await createSeries(c.env.DB, me(c).id, parsed.data)
  if (!result.ok) return redirectWith(c, '/serie/nuova', result.reason)
  return redirectWith(c, `/serie/${result.id}`, 'created')
})

collectionRoutes.get('/serie/:id', async (c) => {
  const series = await seriesParam(c)
  if (!series) return notFound(c)
  const [issues, previous] = await Promise.all([
    listIssues(c.env.DB, series.id),
    series.previous_series_id === null ? null : getSeries(c.env.DB, me(c).id, series.previous_series_id),
  ])
  const entries = computeEntries(series, issues)
  return renderPage(c, <SeriesPage t={t} notice={noticeFrom(c, t)} series={series} previous={previous} entries={entries} summary={summarize(entries)} />)
})

collectionRoutes.get('/serie/:id/modifica', async (c) => {
  const series = await seriesParam(c)
  if (!series) return notFound(c)
  const others = (await listSeries(c.env.DB, me(c).id)).filter((other) => other.id !== series.id)
  return renderPage(c, <SeriesFormPage t={t} notice={noticeFrom(c, t)} series={series} others={others} />)
})

collectionRoutes.post('/serie/:id', async (c) => {
  const series = await seriesParam(c)
  if (!series) return notFound(c)
  const parsed = seriesSchema.safeParse(await formFields(c))
  if (!parsed.success) return redirectWith(c, `/serie/${series.id}/modifica`, 'invalid')
  const result = await updateSeries(c.env.DB, me(c).id, series.id, parsed.data)
  if (!result.ok && result.reason === 'not_found') return notFound(c)
  if (!result.ok) return redirectWith(c, `/serie/${series.id}/modifica`, result.reason)
  return redirectWith(c, `/serie/${series.id}`, 'saved')
})

collectionRoutes.post('/serie/:id/segui', async (c) => {
  const series = await seriesParam(c)
  if (!series) return notFound(c)
  await setFollowed(c.env.DB, me(c).id, series.id, (await formFields(c)).followed === '1')
  return redirectWith(c, `/serie/${series.id}`, 'saved')
})

collectionRoutes.post('/serie/:id/elimina', async (c) => {
  const series = await seriesParam(c)
  if (!series) return notFound(c)
  const parsed = deleteSeriesSchema.safeParse(await formFields(c))
  if (!parsed.success || parsed.data.confirmName.toLowerCase() !== series.name.toLowerCase()) {
    return redirectWith(c, `/serie/${series.id}/modifica`, 'confirm_name')
  }
  await deleteSeries(c.env.DB, me(c).id, series.id)
  return redirectWith(c, '/collezione', 'deleted')
})

// Issues

collectionRoutes.post('/serie/:id/numeri', async (c) => {
  const series = await seriesParam(c)
  if (!series) return notFound(c)
  const back = `/serie/${series.id}`
  const parsed = bulkSchema.safeParse(await formFields(c))
  if (!parsed.success) return redirectWith(c, back, 'invalid')
  const list = parseIssueList(parsed.data.numbers)
  if (!list.ok) return redirectWith(c, back, list.reason === 'too_many' ? 'too_many' : 'numbers')
  const result = await applyBulk(c.env.DB, series.id, list.keys, parsed.data.action, { purchasedOn: parsed.data.purchasedOn, price: parsed.data.price })
  return redirectWith(c, back, 'bulk', { n: result.changed, u: result.unchanged })
})

collectionRoutes.get('/serie/:id/numeri/:key', async (c) => {
  const params = await issueParams(c)
  if (!params) return notFound(c)
  const { issue, versions } = await getIssue(c.env.DB, params.series.id, params.key)
  const price = await suggestedPrice(c.env.DB, params.series.id, params.key)
  return renderPage(
    c,
    <IssuePage
      t={t}
      notice={noticeFrom(c, t)}
      series={params.series}
      issueKey={params.key}
      issue={issue}
      state={stateOf(issue)}
      versions={versions}
      price={price}
    />,
  )
})

collectionRoutes.post('/serie/:id/numeri/:key', async (c) => {
  const params = await issueParams(c)
  if (!params) return notFound(c)
  const back = `/serie/${params.series.id}/numeri/${urlKey(params.key)}`
  const parsed = issueSchema.safeParse(await formFields(c))
  if (!parsed.success) return redirectWith(c, back, 'invalid')
  await updateIssue(c.env.DB, params.series.id, params.key, { title: parsed.data.title, skipped: parsed.data.skipped === '1' })
  return redirectWith(c, back, 'saved')
})

collectionRoutes.post('/serie/:id/numeri/:key/elimina', async (c) => {
  const params = await issueParams(c)
  if (!params) return notFound(c)
  const removed = await deleteIssue(c.env.DB, params.series.id, params.key)
  if (!removed) return redirectWith(c, `/serie/${params.series.id}/numeri/${urlKey(params.key)}`, 'in_use')
  return redirectWith(c, `/serie/${params.series.id}`, 'issue_deleted')
})

collectionRoutes.post('/serie/:id/numeri/:key/versioni', async (c) => {
  const params = await issueParams(c)
  if (!params) return notFound(c)
  const fields = await formFields(c)
  // From the newsstand: bought now, back to the keypad with the answer for that number.
  const fromEdicola = fields.from === 'edicola'
  const back = fromEdicola ? `/edicola/${params.series.id}` : `/serie/${params.series.id}/numeri/${urlKey(params.key)}`
  const extra: Record<string, string> = fromEdicola ? { n: formatKey(params.key) } : {}
  const parsed = versionSchema.safeParse(fields)
  if (!parsed.success) return redirectWith(c, back, 'invalid', extra)
  const input = fromEdicola ? { purchasedOn: todayInItaly() } : parsed.data
  const result = await addVersion(c.env.DB, params.series.id, params.key, input)
  return redirectWith(c, back, result.ok ? 'version_added' : 'version_limit', extra)
})

collectionRoutes.post('/serie/:id/numeri/:key/versioni/:versionId/elimina', async (c) => {
  const params = await issueParams(c)
  const versionId = idParam.safeParse(c.req.param('versionId'))
  if (!params || !versionId.success) return notFound(c)
  const deleted = await deleteVersion(c.env.DB, params.series.id, params.key, versionId.data)
  if (!deleted) return notFound(c)
  return redirectWith(c, `/serie/${params.series.id}/numeri/${urlKey(params.key)}`, 'version_deleted')
})

// Account

collectionRoutes.get('/account', (c) => renderPage(c, <AccountPage t={t} notice={noticeFrom(c, t)} email={me(c).email} />))

const fileDate = (date: Date) => date.toISOString().slice(0, 10)

collectionRoutes.get('/account/esporta.csv', async (c) => {
  const now = new Date()
  const csv = collectionCsv(await loadCollection(c.env.DB, me(c).id), t)
  return c.body(csv, 200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="celomanca-${fileDate(now)}.csv"`,
  })
})

collectionRoutes.get('/account/esporta.json', async (c) => {
  const now = new Date()
  const data = collectionJson(await loadCollection(c.env.DB, me(c).id), now)
  return c.body(JSON.stringify(data, null, 2), 200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Disposition': `attachment; filename="celomanca-${fileDate(now)}.json"`,
  })
})

/** The current password, checked with the same rate limit as sign-in. */
async function passwordMatches(c: Context<AppEnv>, password: string): Promise<'ok' | 'wrong' | 'slow_down'> {
  if (!(await underLimit(c.env.LOGIN_RATE_LIMITER, `user:${me(c).id}`)) || !(await underLimit(c.env.LOGIN_RATE_LIMITER, `ip:${clientIp(c)}`))) {
    return 'slow_down'
  }
  const user = await findUserById(c.env.DB, me(c).id)
  return user && (await verifyPassword(password, user.password_hash)) ? 'ok' : 'wrong'
}

collectionRoutes.post('/account/password', async (c) => {
  const parsed = changePasswordSchema.safeParse(await formFields(c))
  if (!parsed.success) return redirectWith(c, '/account', 'invalid')
  const check = await passwordMatches(c, parsed.data.current)
  if (check !== 'ok') return redirectWith(c, '/account', check === 'wrong' ? 'wrong_password' : 'slow_down')
  // Every session is closed, this device included: open a new one here.
  await setPassword(c.env.DB, me(c).id, parsed.data.password)
  await startSession(c, me(c).id, true)
  return redirectWith(c, '/account', 'password_changed')
})

collectionRoutes.post('/account/elimina', async (c) => {
  const parsed = deleteAccountSchema.safeParse(await formFields(c))
  if (!parsed.success) return redirectWith(c, '/account', 'invalid')
  const check = await passwordMatches(c, parsed.data.password)
  if (check !== 'ok') return redirectWith(c, '/account', check === 'wrong' ? 'wrong_password' : 'slow_down')
  await deleteUser(c.env.DB, me(c).id)
  deleteCookie(c, SESSION_COOKIE, { path: '/', secure: true })
  c.header('Clear-Site-Data', CLEAR_SITE_DATA)
  return redirectWith(c, '/', 'account_deleted')
})
