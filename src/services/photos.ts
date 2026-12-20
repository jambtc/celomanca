import type { ImageType } from '../lib/image'

export type PhotoSize = 'cover' | 'thumb'

/** Long side in pixels and largest accepted file, per size. The phone receives the same values. */
export const PHOTO_SIZES: Record<PhotoSize, { side: number; maxBytes: number }> = {
  cover: { side: 1600, maxBytes: 900_000 },
  thumb: { side: 320, maxBytes: 120_000 },
}

/** Objects live under the user's prefix: deleting an account removes the whole prefix. */
export const userPrefix = (userId: number) => `u/${userId}/`
export const photoKey = (userId: number, versionId: number, size: PhotoSize) => `${userPrefix(userId)}v${versionId}-${size}`

/** Where the browser asks for the image; `v` changes with each new photo. */
export const photoUrl = (version: { id: number; photo_at: number | null }, size: PhotoSize) => `/foto/${version.id}/${size}?v=${version.photo_at ?? 0}`

export type OwnedPhoto = { id: number; photo_type: ImageType | null; photo_at: number | null }

/** A version of mine, by id alone (the image address carries no series). */
export async function findOwnedVersion(db: D1Database, userId: number, versionId: number): Promise<OwnedPhoto | null> {
  return db
    .prepare(
      `SELECT v.id, v.photo_type, v.photo_at FROM issue_version v
         JOIN issue i ON i.id = v.issue_id JOIN series s ON s.id = i.series_id
        WHERE v.id = ? AND s.user_id = ?`,
    )
    .bind(versionId, userId)
    .first<OwnedPhoto>()
}

export async function savePhoto(
  db: D1Database,
  bucket: R2Bucket,
  userId: number,
  versionId: number,
  type: ImageType,
  files: Record<PhotoSize, ArrayBuffer>,
): Promise<void> {
  const options = { httpMetadata: { contentType: type } }
  await Promise.all([bucket.put(photoKey(userId, versionId, 'cover'), files.cover, options), bucket.put(photoKey(userId, versionId, 'thumb'), files.thumb, options)])
  await db.prepare('UPDATE issue_version SET photo_type = ?, photo_at = ? WHERE id = ?').bind(type, Date.now(), versionId).run()
}

/** Removes the stored images of these versions (missing objects are fine). */
export async function deletePhotoObjects(bucket: R2Bucket, userId: number, versionIds: number[]): Promise<void> {
  const keys = versionIds.flatMap((id) => [photoKey(userId, id, 'cover'), photoKey(userId, id, 'thumb')])
  for (let i = 0; i < keys.length; i += 1000) await bucket.delete(keys.slice(i, i + 1000))
}

export async function removePhoto(db: D1Database, bucket: R2Bucket, userId: number, versionId: number): Promise<void> {
  await deletePhotoObjects(bucket, userId, [versionId])
  await db.prepare('UPDATE issue_version SET photo_type = NULL, photo_at = NULL WHERE id = ?').bind(versionId).run()
}

/** Versions with a photo in one series: their images go when the series goes. */
export async function seriesPhotoVersions(db: D1Database, seriesId: number): Promise<number[]> {
  const { results } = await db
    .prepare('SELECT v.id FROM issue_version v JOIN issue i ON i.id = v.issue_id WHERE i.series_id = ? AND v.photo_type IS NOT NULL')
    .bind(seriesId)
    .all<{ id: number }>()
  return results.map((row) => row.id)
}

/** Every image of the account, also any left behind by an interrupted deletion. */
export async function deleteUserPhotos(bucket: R2Bucket, userId: number): Promise<void> {
  let cursor: string | undefined
  do {
    const page = await bucket.list({ prefix: userPrefix(userId), cursor })
    const keys = page.objects.map((object) => object.key)
    if (keys.length > 0) await bucket.delete(keys)
    cursor = page.truncated ? page.cursor : undefined
  } while (cursor)
}
