import { createMiddleware } from 'hono/factory'
import { csrf } from 'hono/csrf'
import { secureHeaders } from 'hono/secure-headers'

/** Global security headers. Scripts and styles only from our own origin, no inline JS. */
export const securityHeaders = secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'"],
    imgSrc: ["'self'", 'data:'],
    connectSrc: ["'self'"],
    manifestSrc: ["'self'"],
    frameAncestors: ["'none'"],
    formAction: ["'self'"],
    baseUri: ["'none'"],
    objectSrc: ["'none'"],
  },
  strictTransportSecurity: 'max-age=63072000; includeSubDomains',
  referrerPolicy: 'same-origin',
  xFrameOptions: 'DENY',
})

/** CSRF: rejects state-changing requests whose Origin is not this site. */
export const csrfProtection = csrf()

/** Pages carry the collection: never kept by caches, unless a page without personal data says otherwise. */
export const noStore = createMiddleware(async (c, next) => {
  await next()
  if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store')
})

/** Sent when signing out or deleting the account: the browser drops the offline copy and its caches. */
export const CLEAR_SITE_DATA = '"cache", "storage"'
