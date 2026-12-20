# Celomanca

I fumetti da edicola: ce l'ho o mi manca. PWA su Cloudflare Workers + D1, un account per collezionista.

## Stack

- TypeScript, [Hono](https://hono.dev) con JSX lato server, D1 (SQLite).
- CSS proprio (`public/css/site.css`), icone Tabler e font serviti in locale; CSP `'self'`,
  niente JavaScript inline.
- Email (conferma dell'indirizzo, recupero password) tramite l'API di [Brevo](https://www.brevo.com).
- Account con email e password: PBKDF2-SHA256, sessioni in cookie `__Host-` salvate come hash,
  conferma dell'email e recupero password con link monouso, rate limiting di Cloudflare.
- Foto delle copertine: ritaglio a quattro angoli, raddrizzamento e riduzione nel browser
  (`public/js/photo.js`, `public/js/photo-core.js`); arrivano solo copertina (1600 px) e miniatura
  (320 px) in WebP o JPEG, salvate in un bucket R2 privato e lette solo attraverso il Worker.
  Gli angoli si cercano da soli staccando la copertina dallo sfondo (`public/js/photo-detect.js`);
  titolo e prezzo si leggono sul telefono con [Tesseract.js](https://github.com/naptha/tesseract.js)
  e il modello italiano (`public/js/photo-read.js`, `public/js/photo-text.js`). Il motore e il modello
  (circa 5 MB) si scaricano solo aprendo una foto; il loro worker ha una CSP propria che permette
  WebAssembly (`public/_headers`), le pagine no.
- Uso senza rete: service worker (`public/sw.js`) e copia delle serie seguite nel `localStorage`.
  Gli acquisti fatti offline restano in coda sul telefono e partono al ritorno della rete;
  ognuno ha un identificativo, così un invio ripetuto non crea doppioni.

## Sviluppo locale

Requisiti: Node 22+.

```bash
npm install
cp .dev.vars.example .dev.vars   # EMAIL_DEV_LOG=1: le email finiscono nel log
npm run db:migrate:local
npm run dev                      # http://127.0.0.1:8787
```

Per registrarsi in locale: dopo la registrazione il link di conferma compare nel log di `npm run dev`.
Il cookie di sessione `__Host-` richiede HTTPS: in locale serve un proxy HTTPS davanti a wrangler,
avviato con `npm run dev -- --host <nome> --upstream-protocol https` perché il Worker veda la stessa
origine del browser.

## Controlli

```bash
npm test            # unit test (D1 simulato con node:sqlite)
npm run typecheck
npm audit
```

## Comandi utili

- `npm run vendor:sync`: ricopia in `public/vendor` le icone Tabler e i file di Tesseract (libreria,
  worker, motore SIMD, modello italiano) dopo un aggiornamento dei pacchetti.
- `npm run icons`: rigenera le icone PNG della PWA dal logo SVG (serve `rsvg-convert`).
- `npm run cf-typegen`: rigenera `worker-configuration.d.ts` dopo una modifica a `wrangler.jsonc`.

## Configurazione

| Variabile | Dove | Descrizione |
| --- | --- | --- |
| `PRIVACY_CONTROLLER` | `vars` | Titolare del trattamento, mostrato nell'informativa privacy |
| `PRIVACY_CONTACT` | `vars` | Contatto per la privacy |
| `MAIL_FROM`, `MAIL_FROM_NAME` | `vars` | Mittente delle email (dominio autenticato su Brevo) |
| `BREVO_API_KEY` | secret | Chiave API di Brevo (`wrangler secret put BREVO_API_KEY --env production`) |
| `EMAIL_DEV_LOG` | solo `.dev.vars` | `1` = le email vanno nel log invece di partire. Mai in produzione |
| `LOGIN_RATE_LIMITER`, `SIGNUP_RATE_LIMITER`, `RESET_RATE_LIMITER` | `ratelimits` | Limiti per minuto su accesso, registrazione, recupero password |

Senza chiave Brevo e mittente, registrazione e recupero password rispondono "email non disponibili" (503).

## Pubblicazione

La configurazione di produzione è `env.production` in `wrangler.jsonc` (dominio `celomanca.jamprojects.it`).

```bash
npx wrangler r2 bucket create celomanca-covers --jurisdiction eu   # una volta sola
npm run db:migrate:production
npx wrangler secret put BREVO_API_KEY --env production
npm run deploy
```

## Inserire i numeri

Nella pagina di una serie, il campo "Numeri" accetta intervalli e albi speciali:
`1-120, 125, 418 bis`. Le azioni sono "Ce l'ho", "Manca" e "Non mi interessa".
Un albo con più copertine ha una versione per ogni copertina posseduta.

## Licenza

Codice sotto [GPL-3.0](LICENSE). Font Kalam e Atkinson Hyperlegible sotto SIL Open Font License 1.1
(`public/fonts/OFL.txt`), icone [Tabler](https://tabler.io/icons) sotto licenza MIT, Tesseract.js e
il modello italiano di Tesseract sotto Apache License 2.0 (`public/vendor/tesseract/NOTICE.txt`).
