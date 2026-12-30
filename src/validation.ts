import { z } from 'zod'
import { isIsoDate, parsePriceCents } from './lib/format'
import { MAX_NUMBER } from './lib/numbers'

/** Server-side input contract for the HTML forms. Client-side checks are UX only. */

/** Empty form fields count as "not given". */
const optional = <Schema extends z.ZodType>(schema: Schema) =>
  z.preprocess((value) => (typeof value === 'string' && value.trim() === '' ? undefined : value), schema.optional())

/** Visible text, no control or invisible formatting characters. */
const text = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\p{C}]+$/u)
const issueNumber = z.coerce.number().int().min(0).max(MAX_NUMBER)
const isoDate = z.string().trim().refine(isIsoDate)
const price = z
  .string()
  .trim()
  .max(20)
  .transform((value, ctx) => {
    const cents = parsePriceCents(value)
    if (cents === null) {
      ctx.addIssue({ code: 'custom', message: 'price' })
      return z.NEVER
    }
    return cents
  })

export const FREQUENCIES = ['monthly', 'bimonthly', 'annual', 'irregular'] as const
export type Frequency = (typeof FREQUENCIES)[number]

export const seriesSchema = z
  .object({
    name: text(120),
    publisher: optional(text(120)),
    frequency: z.enum(FREQUENCIES),
    releaseDay: optional(z.coerce.number().int().min(1).max(31)),
    startNumber: z.preprocess((value) => (value === '' || value === undefined ? 1 : value), issueNumber),
    lastReleasedNumber: optional(issueNumber),
    previousSeriesId: optional(z.coerce.number().int().positive()),
    /** Expected day of the next number; empty = from the release day. */
    nextOn: optional(isoDate),
  })
  .refine((series) => series.lastReleasedNumber === undefined || series.lastReleasedNumber >= series.startNumber, {
    path: ['lastReleasedNumber'],
  })
export type SeriesInput = z.infer<typeof seriesSchema>

export const BULK_ACTIONS = ['owned', 'missing', 'skipped'] as const
export type BulkAction = (typeof BULK_ACTIONS)[number]

export const bulkSchema = z.object({
  numbers: z.string().trim().min(1).max(20000),
  action: z.enum(BULK_ACTIONS),
  purchasedOn: optional(isoDate),
  price: optional(price),
})

/** A mark set from Browse: "got it" on a missing issue, "I miss it" on one marked not interested. */
export const browseMarkSchema = z.object({ action: z.enum(['owned', 'missing']) })

export const versionSchema = z.object({
  label: optional(text(60)),
  purchasedOn: optional(isoDate),
  price: optional(price),
})
export type VersionInput = z.infer<typeof versionSchema>

/** Details of an issue; with `version`, also the price and purchase date of that version (empty clears them). */
export const issueSchema = z.object({
  title: optional(text(200)),
  skipped: optional(z.literal('1')),
  version: optional(z.coerce.number().int().positive()),
  purchasedOn: optional(isoDate),
  price: optional(price),
})

/** Title and price sent with a cover photo; empty means "leave it as it is". */
export const photoTextSchema = z.object({
  title: optional(text(200)),
  price: optional(price),
})

export const deleteSeriesSchema = z.object({ confirmName: z.string().trim().max(120) })

// Accounts
export const PASSWORD_MIN = 10
const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .regex(/^[^\s@\p{C}]+@[^\s@\p{C}]+\.[^\s@\p{C}]+$/u)
const newPassword = z.string().min(PASSWORD_MIN).max(200)
// Existing passwords are only checked for size: the rules may have changed since they were set.
const anyPassword = z.string().min(1).max(200)
const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/)

export const signupSchema = z.object({ email, password: newPassword, privacy: z.literal('1') })
export const loginSchema = z.object({ email, password: anyPassword, remember: optional(z.literal('1')) })
export const emailSchema = z.object({ email })
export const tokenSchema = z.object({ token })
export const resetPasswordSchema = z.object({ token, password: newPassword })
export const changePasswordSchema = z.object({ current: anyPassword, password: newPassword })
export const deleteAccountSchema = z.object({ password: anyPassword, confirm: z.literal('1') })

export const idParam = z.coerce.number().int().positive()

/** A purchase queued on the phone at the newsstand and sent when the network is back. */
export const purchaseSchema = z.object({
  series: idParam,
  key: z.string().trim().min(1).max(16),
  // Random UUID made on the phone: makes a repeated delivery harmless.
  ref: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
  on: isoDate,
})

/** The photo of a purchase made offline: the same series, number and reference as the purchase. */
export const purchasePhotoSchema = purchaseSchema.pick({ series: true, key: true, ref: true })
