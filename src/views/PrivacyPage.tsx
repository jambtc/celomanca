import type { T } from '../i18n'
import { PublicLayout } from './Layout'

type Props = { t: T; controller: string | null; contact: string | null; signedIn: boolean }

/** Privacy notice (GDPR art. 13). Controller and contact come from configuration. */
export function PrivacyPage({ t, controller, contact, signedIn }: Props) {
  const missing = <span class="todo">{t('to be completed')}</span>
  return (
    <PublicLayout title={t('Privacy')} t={t} signedIn={signedIn} canonical="/privacy">
      <article class="prose">
        <h1 class="page-title">{t('Privacy notice')}</h1>
        <p>{t('What Celomanca does with your data, in plain words.')}</p>

        <h2>{t('Who is responsible')}</h2>
        <p>
          {t('Data controller')}: {controller ?? missing}
          <br />
          {t('Contact')}: {contact === null ? missing : contact.includes('@') ? <a href={`mailto:${contact}`}>{contact}</a> : contact}
        </p>
        <p>{t('No data protection officer (DPO) has been appointed, as it is not required.')}</p>

        <h2>{t('What we keep')}</h2>
        <ul>
          <li>{t('Your email address, to sign you in and send you the confirmation and password links.')}</li>
          <li>{t('Your password, only in a form that cannot be read back (a salted hash).')}</li>
          <li>{t('Your collection: series, issues, versions, purchase dates and prices you enter.')}</li>
          <li>{t('Photos of your covers, if you take them: only the cropped cover and a small thumbnail, reduced on your phone before sending. The original photo and its position data never leave the phone.')}</li>
          <li>{t('If you create it, the address of your release calendar, only in a form that cannot be read back. The calendar holds series names, numbers and expected dates; whoever has the address can read it.')}</li>
          <li>{t('A technical cookie that keeps you signed in. No advertising or tracking cookies.')}</li>
          <li>{t('Technical logs and abuse protection: Cloudflare records the requests (IP address, date and time, page, browser) to run and protect the service. Sign-in, signup and password requests are counted per IP address and email for one minute, to stop abuse (legitimate interest, GDPR art. 6.1.f).')}</li>
        </ul>

        <h2>{t('Why')}</h2>
        <p>{t('Only to provide the service you asked for (GDPR art. 6.1.b). Your data is not sold, shared for marketing or used for profiling.')}</p>

        <h2>{t('Where')}</h2>
        <p>{t('The service runs on Cloudflare, which hosts the data on our behalf. Cloudflare may process data outside the EU: the transfer is covered by the EU-US Data Privacy Framework and by the standard contractual clauses.')}</p>
        <p>{t('Cover photos are stored with Cloudflare R2 in the European Union and can be seen only from your account.')}</p>
        <p>{t('If you add the release calendar to Google Calendar, Apple Calendar or another app, that service downloads it from Celomanca and keeps a copy under its own privacy terms.')}</p>
        <p>{t('Emails are sent through Brevo (Sendinblue SAS, France), which receives the address and the content of each email. Links in the emails pass through its server, which counts opens and clicks anonymously, without linking them to the recipient.')}</p>

        <h2>{t('For how long')}</h2>
        <ul>
          <li>{t('Account and collection: until you delete the account.')}</li>
          <li>
            {t(
              'Cover photos: until you delete the version, the series or the account. The thumbnails kept on the phone for use without network, and the photos taken without network still waiting to be sent, are deleted when you sign out.',
            )}
          </li>
          <li>{t('Calendar address: until you make a new one or delete the account.')}</li>
          <li>{t('Sign-in sessions: at most 30 days.')}</li>
          <li>{t('Links sent by email: one hour for the password, one day for the confirmation.')}</li>
        </ul>

        <h2>{t('Your rights')}</h2>
        <p>{t('You can see, correct, download and delete your data. From the Account page you download the collection and delete the account with everything in it. For anything else write to the contact above. You can also complain to the Italian data protection authority (Garante per la protezione dei dati personali).')}</p>
      </article>
    </PublicLayout>
  )
}
