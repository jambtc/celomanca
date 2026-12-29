import type { Child } from 'hono/jsx'
import type { T } from '../i18n'
import { scriptJson } from '../services/lookup'

export type Notice = { kind: 'success' | 'danger'; text: string }
export type AppTab = 'edicola' | 'collection' | 'account'

/** Public address of the site: canonical links point here, also from local copies. */
export const SITE_URL = 'https://celomanca.jamprojects.it'

/** Search engine and link preview data, for the indexed pages (those with a canonical address). */
function ShareMeta({ title, description, canonical }: { title: string; description: string; canonical: string }) {
  const url = `${SITE_URL}${canonical}`
  const image = `${SITE_URL}/img/icons/icon-512.png`
  return (
    <>
      <link rel="canonical" href={url} />
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content="Celomanca" />
      <meta property="og:locale" content="it_IT" />
      <meta property="og:url" content={url} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:image" content={image} />
      {canonical === '/' && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: scriptJson({
              '@context': 'https://schema.org',
              '@type': 'SoftwareApplication',
              name: 'Celomanca',
              url,
              description,
              applicationCategory: 'LifestyleApplication',
              operatingSystem: 'Web',
              inLanguage: 'it',
              image,
              offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
            }),
          }}
        ></script>
      )}
    </>
  )
}

function Head({ title, t, canonical }: { title: string; t: T; canonical?: string }) {
  const description = t('Your comics from the newsstand: got it or missing, in a second.')
  return (
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      <meta name="theme-color" content="#fbfaf4" />
      <meta name="description" content={description} />
      {canonical && <ShareMeta title={`${title} · Celomanca`} description={description} canonical={canonical} />}
      <meta name="mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-title" content="Celomanca" />
      <link rel="icon" type="image/svg+xml" href="/img/logo.svg" />
      <link rel="icon" type="image/png" sizes="32x32" href="/img/icons/icon-32.png" />
      <link rel="apple-touch-icon" href="/img/icons/apple-touch-icon.png" />
      <link rel="manifest" href="/manifest.webmanifest" />
      <link rel="preload" href="/fonts/kalam-700-latin.woff2" as="font" type="font/woff2" crossorigin="anonymous" />
      <link rel="preload" href="/fonts/atkinson-hyperlegible-400-latin.woff2" as="font" type="font/woff2" crossorigin="anonymous" />
      <link rel="stylesheet" href="/vendor/tabler-icons/tabler-icons.min.css" />
      <link rel="stylesheet" href="/css/site.css" />
      <script type="module" src="/js/sync.js"></script>
      <title>{`${title} · Celomanca`}</title>
    </head>
  )
}

export function Wordmark() {
  return (
    <a class="wordmark" href="/">
      Celo<span>manca</span>
    </a>
  )
}

export function NoticeBox({ notice }: { notice: Notice | null | undefined }) {
  if (!notice) return null
  const ok = notice.kind === 'success'
  return (
    <div class={`notice ${ok ? 'notice-ok' : 'notice-error'}`} role={ok ? 'status' : 'alert'}>
      <i class={`ti ${ok ? 'ti-check' : 'ti-alert-triangle'}`} aria-hidden="true"></i>
      <span>{notice.text}</span>
    </div>
  )
}

type PublicProps = {
  title: string
  t: T
  notice?: Notice | null
  signedIn?: boolean
  wide?: boolean
  scripts?: string[]
  /** Path of the page to index (only pages listed in public/sitemap.xml). */
  canonical?: string
  children: Child
}

/** Homepage, sign-in pages, privacy: one sheet, wordmark and a link on the top line. */
export function PublicLayout({ title, t, notice, signedIn = false, wide = false, scripts = [], canonical, children }: PublicProps) {
  return (
    <html lang="it" class="no-js">
      <Head title={title} t={t} canonical={canonical} />
      <body>
        <div class={wide ? 'sheet sheet-wide' : 'sheet'}>
          <header class="topline">
            <Wordmark />
            <nav aria-label={t('Account')}>
              {signedIn ? <a href="/collezione">{t('My collection')}</a> : <a href="/accedi">{t('Sign in')}</a>}
            </nav>
          </header>
          <main>
            <NoticeBox notice={notice} />
            {children}
          </main>
          <footer class="footer">
            <nav aria-label={t('Links')}>
              <a href="/privacy">{t('Privacy')}</a>
              {!signedIn && <a href="/registrati">{t('Sign up')}</a>}
              {!signedIn && <a href="/accedi">{t('Sign in')}</a>}
            </nav>
            <p>{t('Celomanca is not affiliated with any publisher. Series names belong to their owners.')}</p>
          </footer>
        </div>
        {scripts.map((src) => (
          <script type="module" src={src}></script>
        ))}
      </body>
    </html>
  )
}

type AppProps = {
  title: string
  t: T
  tab: AppTab
  notice?: Notice | null
  back?: { href: string; label: string }
  /** False when the page sets its own heading; 'hidden' keeps it for screen readers only. */
  heading?: boolean | 'hidden'
  scripts?: string[]
  children: Child
}

function Tab({ href, icon, label, active, main = false }: { href: string; icon: string; label: string; active: boolean; main?: boolean }) {
  return (
    <a href={href} class={main ? 'tab-main' : undefined} aria-current={active ? 'page' : undefined}>
      <i class={`ti ${icon}`} aria-hidden="true"></i>
      <span>{label}</span>
    </a>
  )
}

/** Signed-in pages: the sheet plus the tab strip at the bottom, within reach of the thumb. */
export function AppLayout({ title, t, tab, notice, back, heading = true, scripts = [], children }: AppProps) {
  return (
    <html lang="it" class="no-js">
      <Head title={title} t={t} />
      <body class="app" data-signed-in="1">
        <div class="sheet">
          <header class="topline">
            <Wordmark />
            {/* On the wordmark line: one line less above the content on a phone. */}
            {back && (
              <a class="back" href={back.href}>
                <i class="ti ti-chevron-left" aria-hidden="true"></i>
                <span>{back.label}</span>
              </a>
            )}
          </header>
          <main>
            {heading && <h1 class={heading === 'hidden' ? 'visually-hidden' : 'page-title'}>{title}</h1>}
            <NoticeBox notice={notice} />
            {children}
          </main>
        </div>
        <nav class="tabbar" aria-label={t('Main navigation')}>
          <Tab href="/edicola" icon="ti-building-store" label={t('Newsstand')} active={tab === 'edicola'} main />
          <Tab href="/collezione" icon="ti-notebook" label={t('Collection')} active={tab === 'collection'} />
          <Tab href="/account" icon="ti-user" label={t('Account')} active={tab === 'account'} />
        </nav>
        {scripts.map((src) => (
          <script type="module" src={src}></script>
        ))}
      </body>
    </html>
  )
}
