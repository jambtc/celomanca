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

/** Pages carry the collection: never kept by shared caches. */
export const noStore = createMiddleware(async (c, next) => {
  await next()
  c.header('Cache-Control', 'no-store')
})
