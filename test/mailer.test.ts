import { afterEach, describe, expect, it, vi } from 'vitest'
import { BREVO_URL, MailNotConfigured, MailNotSent, mailReady, sendMail } from '../src/services/mailer'

const mail = { to: 'reader@example.com', subject: 'Conferma', text: 'Ciao' }
const brevo = { BREVO_API_KEY: 'test-key', MAIL_FROM: 'no-reply@example.com', MAIL_FROM_NAME: 'Celomanca' }

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('mailReady', () => {
  it('needs the development log or both the Brevo key and the sender', () => {
    expect(mailReady({})).toBe(false)
    expect(mailReady({ EMAIL_DEV_LOG: '1' })).toBe(true)
    expect(mailReady({ BREVO_API_KEY: 'test-key' })).toBe(false)
    expect(mailReady({ MAIL_FROM: 'no-reply@example.com' })).toBe(false)
    expect(mailReady({ BREVO_API_KEY: ' ', MAIL_FROM: 'no-reply@example.com' })).toBe(false)
    expect(mailReady(brevo)).toBe(true)
  })
})

describe('sendMail', () => {
  it('posts a text email to Brevo with the key in the header', async () => {
    const fetchMock = vi.fn(async () => new Response('{"messageId":"x"}', { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)
    await sendMail(brevo, mail)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(BREVO_URL)
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>)['api-key']).toBe('test-key')
    expect(JSON.parse(String(init.body))).toEqual({
      sender: { email: 'no-reply@example.com', name: 'Celomanca' },
      to: [{ email: 'reader@example.com' }],
      subject: 'Conferma',
      textContent: 'Ciao',
    })
  })

  it("fails with the status and Brevo's reason when Brevo refuses", async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"code":"unauthorized","message":"Key not found"}', { status: 401 })))
    const error = await sendMail(brevo, mail).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(MailNotSent)
    expect(String(error)).toContain('401: unauthorized Key not found')
    expect(String(error)).not.toContain('test-key')
    expect(String(error)).not.toContain('reader@example.com')
  })

  it('copes with a refusal that is not JSON', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>bad gateway</html>', { status: 502 })))
    expect(String(await sendMail(brevo, mail).catch((e: unknown) => e))).toContain('502: no details')
  })

  it('refuses to send without configuration', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(sendMail({}, mail)).rejects.toBeInstanceOf(MailNotConfigured)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('writes to the log instead of sending in local development', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    await sendMail({ ...brevo, EMAIL_DEV_LOG: '1' }, mail)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(String(log.mock.calls[0]?.[0])).toContain('reader@example.com')
  })
})
