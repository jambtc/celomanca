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
import {
  addVersion,
  applyBulk,
  deleteIssue,
  deleteVersion,
  getIssue,
  getVersion,
  listAllVersions,
  listSeriesVersions,
  setIssueTitle,
  setVersionPrice,
  suggestedPrice,
  updateIssue,
  updateVersionPurchase,
  versionByRef,
  type VersionRow,
} from '../services/issues'
import { imageType } from '../lib/image'
import {
  deletePhotoObjects,
  deleteUserPhotos,
  findOwnedVersion,
  PHOTO_SIZES,
  photoKey,
  photoUrl,
  removePhoto,
  savePhoto,
  seriesPhotoVersions,
  type PhotoSize,
} from '../services/photos'
import { clientEntries, lookup, lookupData, parseLookup, type OfflineData } from '../services/lookup'
import { calendarLinks, calendarSince, catchUpReleases, createCalendarToken } from '../services/releases'
import { dayInItaly } from '../lib/release'
import { nowSeconds } from '../lib/db'
import { createSeries, deleteSeries, getSeries, listAllIssues, listIssues, listSeries, listSeriesWithSummary, setFollowed, updateSeries } from '../services/series'
import { SESSION_COOKIE } from '../services/session'
import { deleteUser, findUserById, setPassword } from '../services/users'
import { browseMarkSchema, bulkSchema, changePasswordSchema, deleteAccountSchema, deleteSeriesSchema, idParam, issueSchema, photoTextSchema, purchasePhotoSchema, purchaseSchema, seriesSchema, versionSchema } from '../validation'
import { AccountPage } from '../views/AccountPage'
import { CollectionPage } from '../views/CollectionPage'
import { EdicolaIndexPage, EdicolaSeriesPage } from '../views/EdicolaPages'
import { keypadText } from '../views/HomePage'
import { IssuePage } from '../views/IssuePage'
import { PhotoPage } from '../views/PhotoPage'
import { NotFoundPage } from '../views/NotFoundPage'
import { SeriesFormPage } from '../views/SeriesFormPage'
import { SeriesPage } from '../views/SeriesPage'
import { BrowsePage, slideId, type CoverUrls } from '../views/BrowsePage'
import { BulkPage } from '../views/BulkPage'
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

/** Thumbnails of the covers I photographed, for the newsstand answer. */
function photosFor(versions: VersionRow[]): (entry: Entry) => string[] {
  const byIssue = Map.groupBy(
    versions.filter((version) => version.photo_type !== null),
    (version) => version.issue_id,
  )
  return (entry) => (entry.issue ? (byIssue.get(entry.issue.id) ?? []).map((version) => photoUrl(version, 'thumb')) : [])
}

/** The first cover I photographed of each issue, thumbnail and full size, for Browse. */
function coversFor(versions: VersionRow[]): (entry: Entry) => CoverUrls | null {
  const byIssue = Map.groupBy(
    versions.filter((version) => version.photo_type !== null),
    (version) => version.issue_id,
  )
  return (entry) => {
    const first = entry.issue ? byIssue.get(entry.issue.id)?.[0] : undefined
    return first ? { thumb: photoUrl(first, 'thumb'), cover: photoUrl(first, 'cover') } : null
  }
}

/** Today in Italy: the purchase date of an issue bought at the newsstand, the day releases are counted to. */
const todayInItaly = () => dayInItaly()

/** Numbers whose expected day has come count as released before the collection is shown. */
const catchUp = (c: Context<AppEnv>) => catchUpReleases(c.env.DB, me(c).id, todayInItaly())

/** Numbers shown in the "still missing" row above the keypad. */
export const MISSING_SHOWN = 6

/** A date sent by the phone: not before 2000, not after tomorrow (a phone clock a little ahead). */
function plausiblePurchaseDate(on: string): boolean {
  return on >= '2000-01-01' && on <= dayInItaly(new Date(Date.now() + 86_400_000))
}

// Dashboard

collectionRoutes.get('/collezione', async (c) => {
  await catchUp(c)
  const items = await listSeriesWithSummary(c.env.DB, me(c).id)
  return renderPage(c, <CollectionPage t={t} notice={noticeFrom(c, t)} items={items} today={todayInItaly()} />)
})

// Newsstand

collectionRoutes.get('/edicola', async (c) => {
  const series = (await listSeries(c.env.DB, me(c).id)).filter((row) => row.followed)
  if (series.length === 1) return c.redirect(`/edicola/${series[0]!.id}`, 303)
  return renderPage(c, <EdicolaIndexPage t={t} notice={noticeFrom(c, t)} series={series} />)
})

// Newsstand without network: the phone keeps this copy and queues purchases (public/js/sync.js).

collectionRoutes.get('/edicola/dati', async (c) => {
  await catchUp(c)
  const user = me(c)
  const [series, issues, versions] = await Promise.all([listSeries(c.env.DB, user.id), listAllIssues(c.env.DB, user.id), listAllVersions(c.env.DB, user.id)])
  const issuesBySeries = Map.groupBy(issues, (issue) => issue.series_id)
  const labels = labelsFor(versions)
  const photos = photosFor(versions)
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
        entries: clientEntries(computeEntries(row, issuesBySeries.get(row.id) ?? []), labels, photos),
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
  await catchUp(c)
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
  const photos = photosFor(versions)
  const sent = c.req.query('n')
  const value = (sent ?? '').slice(0, 16)
  const key = parseLookup(value)
  const answer = key ? lookup(series, entries, key, labels, photos) : null
  const invalid = sent !== undefined && !key
  const data = lookupData(series, entries, labels, `/serie/${series.id}/numeri/`, keypadText(t), photos)
  const missing = latestMissing(entries, MISSING_SHOWN)
  // Just bought (?v= from "L'ho comprato"): the photo of that cover, if it has none yet, is the next step.
  const bought = key ? entries.find((entry) => entry.number === key.number && entry.suffix === key.suffix)?.issue : undefined
  const fresh = bought ? versions.find((version) => String(version.id) === c.req.query('v') && version.issue_id === bought.id && version.photo_type === null) : undefined
  const photoHref = key && fresh ? `/serie/${series.id}/numeri/${urlKey(key)}/versioni/${fresh.id}/foto?from=edicola` : null
  return renderPage(
    c,
    <EdicolaSeriesPage
      t={t}
      notice={noticeFrom(c, t)}
      series={series}
      value={value}
      answer={answer}
      invalid={invalid}
      data={data}
      others={others}
      missing={missing}
      entries={entries}
      photoHref={photoHref}
    />,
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
  await catchUp(c)
  const series = await seriesParam(c)
  if (!series) return notFound(c)
  const [issues, versions, previous] = await Promise.all([
    listIssues(c.env.DB, series.id),
    listSeriesVersions(c.env.DB, series.id),
    series.previous_series_id === null ? null : getSeries(c.env.DB, me(c).id, series.previous_series_id),
  ])
  const entries = computeEntries(series, issues)
  return renderPage(
    c,
    <SeriesPage
      t={t}
      notice={noticeFrom(c, t)}
      series={series}
      previous={previous}
      entries={entries}
      summary={summarize(entries)}
      photos={photosFor(versions)}
      today={todayInItaly()}
    />,
  )
})

// Browse: the series one cover at a time

collectionRoutes.get('/serie/:id/sfoglia', async (c) => {
  await catchUp(c)
  const series = await seriesParam(c)
  if (!series) return notFound(c)
  const [issues, versions] = await Promise.all([listIssues(c.env.DB, series.id), listSeriesVersions(c.env.DB, series.id)])
  const entries = computeEntries(series, issues)
  const inSeries = (key: IssueKey | null) => (key ? entries.find((entry) => entry.number === key.number && entry.suffix === key.suffix) : undefined)
  // "Go to number" without JavaScript: the page again, at that cover.
  const sent = c.req.query('n')
  if (sent !== undefined) {
    const found = inSeries(parseLookup(sent.slice(0, 16)))
    if (!found) return redirectWith(c, `/serie/${series.id}/sfoglia`, 'not_in_series')
    return c.redirect(`/serie/${series.id}/sfoglia?a=${urlKey(found)}`, 303)
  }
  // The cover to open at goes in the query, never in an anchor: Safari on the iPhone would scroll the
  // page down to an anchor and hide the top under the status bar.
  const at = inSeries(parseUrlKey(c.req.query('a') ?? ''))
  return renderPage(
    c,
    <BrowsePage t={t} notice={noticeFrom(c, t)} series={series} entries={entries} covers={coversFor(versions)} start={at ? slideId(at) : undefined} />,
  )
})

/** Marks one issue from Browse, then back to the same cover. Nothing here deletes a purchase or a photo. */
collectionRoutes.post('/serie/:id/sfoglia/:key', async (c) => {
  const params = await issueParams(c)
  if (!params) return notFound(c)
  const back = `/serie/${params.series.id}/sfoglia`
  const parsed = browseMarkSchema.safeParse(await formFields(c))
  if (!parsed.success) return redirectWith(c, back, 'invalid')
  await applyBulk(c.env.DB, params.series.id, [params.key], parsed.data.action)
  const code = parsed.data.action === 'owned' ? 'version_added' : 'unskipped'
  return c.redirect(`${back}?a=${urlKey(params.key)}&msg=${code}`, 303)
})

collectionRoutes.get('/serie/:id/modifica', async (c) => {
  await catchUp(c)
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
  // Images first: if removing them fails, the series is still there and the request can be repeated.
  await deletePhotoObjects(c.env.COVERS, me(c).id, await seriesPhotoVersions(c.env.DB, series.id))
  await deleteSeries(c.env.DB, me(c).id, series.id)
  return redirectWith(c, '/collezione', 'deleted')
})

// Issues

collectionRoutes.get('/serie/:id/segna', async (c) => {
  const series = await seriesParam(c)
  if (!series) return notFound(c)
  return renderPage(c, <BulkPage t={t} notice={noticeFrom(c, t)} series={series} />)
})

/** Errors go back to the form, the result to the series page. */
collectionRoutes.post('/serie/:id/numeri', async (c) => {
  const series = await seriesParam(c)
  if (!series) return notFound(c)
  const back = `/serie/${series.id}/segna`
  const parsed = bulkSchema.safeParse(await formFields(c))
  if (!parsed.success) return redirectWith(c, back, 'invalid')
  const list = parseIssueList(parsed.data.numbers)
  if (!list.ok) return redirectWith(c, back, list.reason === 'too_many' ? 'too_many' : 'numbers')
  const result = await applyBulk(c.env.DB, series.id, list.keys, parsed.data.action, { purchasedOn: parsed.data.purchasedOn, price: parsed.data.price })
  return redirectWith(c, `/serie/${series.id}`, 'bulk', { n: result.changed, u: result.unchanged })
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
  const { title, skipped, version, purchasedOn, price } = parsed.data
  if (version !== undefined && !(await updateVersionPurchase(c.env.DB, params.series.id, params.key, version, { purchasedOn, price }))) return notFound(c)
  await updateIssue(c.env.DB, params.series.id, params.key, { title, skipped: skipped === '1' })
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
  // The keypad then offers the photo of the cover just bought (issue #10).
  if (fromEdicola && result.versionId !== undefined) extra.v = String(result.versionId)
  return redirectWith(c, back, result.ok ? 'version_added' : 'version_limit', extra)
})

collectionRoutes.post('/serie/:id/numeri/:key/versioni/:versionId/elimina', async (c) => {
  const params = await issueParams(c)
  const versionId = idParam.safeParse(c.req.param('versionId'))
  if (!params || !versionId.success) return notFound(c)
  const version = await getVersion(c.env.DB, params.series.id, params.key, versionId.data)
  if (!version) return notFound(c)
  if (version.photo_type !== null) await deletePhotoObjects(c.env.COVERS, me(c).id, [version.id])
  await deleteVersion(c.env.DB, params.series.id, params.key, version.id)
  return redirectWith(c, `/serie/${params.series.id}/numeri/${urlKey(params.key)}`, 'version_deleted')
})

// Cover photos: cropped and reduced on the phone (public/js/photo.js), stored in R2.

/** Series, issue and version from the URL, the version only through its own series and issue. */
async function versionParams(c: Context<AppEnv>) {
  const params = await issueParams(c)
  const versionId = idParam.safeParse(c.req.param('versionId'))
  if (!params || !versionId.success) return null
  const { issue, versions } = await getIssue(c.env.DB, params.series.id, params.key)
  const index = versions.findIndex((version) => version.id === versionId.data)
  if (index === -1) return null
  return { ...params, issue, version: versions[index]!, index, base: `/serie/${params.series.id}/numeri/${urlKey(params.key)}` }
}

collectionRoutes.get('/serie/:id/numeri/:key/versioni/:versionId/foto', async (c) => {
  const params = await versionParams(c)
  if (!params) return notFound(c)
  return renderPage(
    c,
    <PhotoPage
      t={t}
      notice={noticeFrom(c, t)}
      series={params.series}
      issueKey={params.key}
      version={params.version}
      issueTitle={params.issue?.title ?? null}
      index={params.index}
      base={params.base}
      fromEdicola={c.req.query('from') === 'edicola'}
    />,
  )
})

type PhotoBody = Record<string, string | File | (string | File)[]>

/** The multipart body of a photo; a JSON refusal when it is declared too large, before reading it. */
async function photoBody(c: Context<AppEnv>): Promise<PhotoBody | Response> {
  const declared = Number(c.req.header('content-length') ?? '0')
  if (declared > PHOTO_SIZES.cover.maxBytes + PHOTO_SIZES.thumb.maxBytes + 16_384) return c.json({ error: 'too_large' }, 413)
  return c.req.parseBody()
}

/**
 * Checks and stores `cover` and `thumb` (same format, within the size limits) for this version, with
 * `title` and `price` when written (or read on the cover). A JSON refusal, or null once stored.
 */
async function storePhoto(c: Context<AppEnv>, body: PhotoBody, seriesId: number, key: IssueKey, versionId: number): Promise<Response | null> {
  const files = { cover: body.cover, thumb: body.thumb }
  if (!(files.cover instanceof File) || !(files.thumb instanceof File)) return c.json({ error: 'invalid' }, 400)
  const fields = photoTextSchema.safeParse({ title: body.title, price: body.price })
  if (!fields.success) return c.json({ error: 'invalid' }, 400)
  for (const size of ['cover', 'thumb'] as const) {
    const file = files[size] as File
    if (file.size === 0 || file.size > PHOTO_SIZES[size].maxBytes) return c.json({ error: 'too_large' }, 413)
  }
  const bytes = { cover: await (files.cover as File).arrayBuffer(), thumb: await (files.thumb as File).arrayBuffer() }
  const type = imageType(new Uint8Array(bytes.cover))
  if (type === null || imageType(new Uint8Array(bytes.thumb)) !== type) return c.json({ error: 'type' }, 415)
  await savePhoto(c.env.DB, c.env.COVERS, me(c).id, versionId, type, bytes)
  const { title, price } = fields.data
  if (title !== undefined) await setIssueTitle(c.env.DB, seriesId, key, title)
  if (price !== undefined) await setVersionPrice(c.env.DB, versionId, price)
  return null
}

/** From the photo page. JSON answers. */
collectionRoutes.post('/serie/:id/numeri/:key/versioni/:versionId/foto', async (c) => {
  const params = await versionParams(c)
  if (!params) return c.json({ error: 'not_found' }, 404)
  const body = await photoBody(c)
  if (body instanceof Response) return body
  const refused = await storePhoto(c, body, params.series.id, params.key, params.version.id)
  if (refused) return refused
  // From the newsstand: back to an empty keypad, ready for the next number.
  const next = c.req.query('from') === 'edicola' ? `/edicola/${params.series.id}` : params.base
  return c.json({ ok: true, redirect: `${next}?msg=photo_saved` })
})

/**
 * The photo of a purchase made offline, sent by the phone after that purchase: its version is found
 * by series, number and phone reference, only among my series. JSON answers.
 */
collectionRoutes.post('/edicola/acquisti/foto', async (c) => {
  const body = await photoBody(c)
  if (body instanceof Response) return body
  const parsed = purchasePhotoSchema.safeParse({ series: body.series, key: body.key, ref: body.ref })
  const key = parsed.success ? parseUrlKey(parsed.data.key) : null
  if (!parsed.success || !key) return c.json({ error: 'invalid' }, 400)
  const series = await getSeries(c.env.DB, me(c).id, parsed.data.series)
  const versionId = series ? await versionByRef(c.env.DB, series.id, key, parsed.data.ref) : null
  if (!series || versionId === null) return c.json({ error: 'not_found' }, 404)
  const refused = await storePhoto(c, body, series.id, key, versionId)
  return refused ?? c.json({ ok: true })
})

collectionRoutes.post('/serie/:id/numeri/:key/versioni/:versionId/foto/elimina', async (c) => {
  const params = await versionParams(c)
  if (!params) return notFound(c)
  await removePhoto(c.env.DB, c.env.COVERS, me(c).id, params.version.id)
  return redirectWith(c, params.base, 'photo_deleted')
})

/** The image itself, only to its owner. The address changes with every new photo, so it can be kept long. */
collectionRoutes.get('/foto/:versionId/:size', async (c) => {
  const versionId = idParam.safeParse(c.req.param('versionId'))
  const size = c.req.param('size')
  if (!versionId.success || (size !== 'cover' && size !== 'thumb')) return c.body(null, 404)
  const version = await findOwnedVersion(c.env.DB, me(c).id, versionId.data)
  if (!version?.photo_type) return c.body(null, 404)
  const object = await c.env.COVERS.get(photoKey(me(c).id, version.id, size as PhotoSize))
  if (!object) return c.body(null, 404)
  c.header('Content-Type', version.photo_type)
  c.header('Cache-Control', 'private, max-age=31536000, immutable')
  return c.body(object.body)
})

// Account

collectionRoutes.get('/account', async (c) =>
  renderPage(c, <AccountPage t={t} notice={noticeFrom(c, t)} email={me(c).email} calendarSince={await calendarSince(c.env.DB, me(c).id)} calendar={null} />),
)

/** A new calendar address, shown on this answer only: the old address stops working. */
collectionRoutes.post('/account/calendario', async (c) => {
  const token = await createCalendarToken(c.env.DB, me(c).id)
  const links = calendarLinks(new URL(c.req.url).origin, token)
  return renderPage(
    c,
    <AccountPage t={t} notice={{ kind: 'success', text: t('Calendar address ready: add it now, it will not be shown again.') }} email={me(c).email} calendarSince={nowSeconds()} calendar={links} />,
  )
})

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
  // Images first: if removing them fails, the account is still there and the request can be repeated.
  await deleteUserPhotos(c.env.COVERS, me(c).id)
  await deleteUser(c.env.DB, me(c).id)
  deleteCookie(c, SESSION_COOKIE, { path: '/', secure: true })
  c.header('Clear-Site-Data', CLEAR_SITE_DATA)
  return redirectWith(c, '/', 'account_deleted')
})
