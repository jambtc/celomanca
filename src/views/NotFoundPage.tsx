import type { T } from '../i18n'
import { PublicLayout } from './Layout'

export function NotFoundPage({ t }: { t: T }) {
  return (
    <PublicLayout title={t('Page not found')} t={t}>
      <h1 class="page-title">{t('This page is not in the notebook.')}</h1>
      <p>{t('The address may be wrong, or the page was removed.')}</p>
      <a class="btn btn-primary" href="/">
        {t('Back to the start')}
      </a>
    </PublicLayout>
  )
}
