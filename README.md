# Een Beestig Warme Winter

De site van de kerstserre op de Oude Beestenmarkt in Gent (vr 18 t.e.m. di 22 december 2026). Er wordt online gegeven voor Gentse jongeren zonder thuis, en er zijn accounts, een nieuwsbrief, een programma dat je zelf beheert, vrijwilligersshifts, en beheer via Claude (MCP).

## Technisch

- **Site:** statisch in `public/`, zonder framework en zonder build-stap.
- **Functies:** in `api/`, op Vercel.
- **Database:** Neon (Postgres). De tabellen maken en migreren zichzelf.
- **Betalingen:** Stripe Checkout.
- **Mails:** Resend.
- **Online zetten:** vanzelf. Vercel bouwt de site na elke push naar `site/warme-winter` (de productietak). Andere branches krijgen een preview, met dezelfde live database.

## Pagina's

| Pagina | Wat |
|---|---|
| `/programma` | Volledig programma per dag: tijdlijn, inschrijven, "in je agenda" per onderdeel |
| `/` | Alles over het event: uitleg, programma (uit de database), grondplan, eten en drinken, goede doel, geven, acties, inschrijven, nieuws, buren, praktisch, sponsors, FAQ, EN/FR |
| `/actie/<naam>` | Pagina per actie, met eigen teller, doel en deelknoppen |
| `/bedankt` | Na het betalen: kijkt de betaling na, telt ze meteen mee, deelknoppen |
| `/nieuws` | Berichten en inschrijven op de nieuwsbrief |
| `/vrijwilligers` | Vrijwilligers kiezen een shift; volle shifts zijn dicht |
| `/account` | Inloggen met een link (geen wachtwoord) |
| `/teller` | Voor het LED-scherm in de serre |
| `/verzoekjes` | Verzoeknummers: LED-scherm (QR-code links en rechts, top 5 van de wachtrij, totaalbalk) en aanvraagformulier op één link |
| `/dj` | Voor de DJ (login van het beheer): nummers afvinken, terugzetten of verbergen |
| `/admin` | Beheer |
| `/privacy` | Privacyverklaring |

**Wat je in je account kan:**
- je giften, inschrijvingen en shifts zien
- je eigen actie bewerken
- de nieuwsbrief aan- of uitzetten
- je gegevens downloaden of je account wissen

**Wat er op het LED-scherm (`/teller`) staat:**
- het totaal, een QR-code, de laatste giften en wat er nu bezig is
- een feestje bij elke € 1.000
- `?voor=<actie>` toont één actie, `?qr=0` laat de QR-code weg

**Verzoeknummers (`/verzoekjes` en `/dj`):**
- op een gsm staat het formulier bovenaan; op een groot scherm staat het onder het LED-scherm (`/verzoekjes#geef`)
- `/actie/verzoeknummer` stuurt door naar `/verzoekjes`
- een verzoekje is een gewone gift voor de actie `verzoeknummer`, vanaf € 2 (`MIN_CENTS`, zoals elke gift); het nummer staat in de boodschap
- wie meer geeft, staat hoger; bij gelijke bedragen gaat wie eerst gaf voor
- "Gedraaid" haalt een nummer uit de wachtrij, "Verberg" ook van de warme muur; het geld blijft meetellen
- `/dj` opent met `DJ_PASSWORD` (alleen de wachtrij, niet de rest van het beheer) of met de login van `/admin`

## Beweging en ontwerp

Het concept is "van koud naar warm". Alles valt terug op een rustige versie bij `prefers-reduced-motion`, en alles pauzeert buiten beeld.

- **Hero:** sneeuw valt en smelt, warme vonken stijgen op, en de titel "ontdooit" via de breedte-as van Archivo.
- **Thermometer:** aan de rechterkant van het scherm, gaat van −4° naar 22° naarmate je verder scrolt.
- **De warmte volgt het geld:** hoe dichter bij € 15.000, hoe warmer de kleuren (`--warmth`).
- **Binnenkomen bij het scrollen:** elementen schuiven in beeld, de teller telt op, het grondplan tekent zichzelf.
- **Lint met de laatste giften:** het heeft een pauzeknop (WCAG 2.2.2).
- **Vonkenregen:** na een gift en bij mijlpalen.
- **Tussen pagina's:** vloeiende overgangen met view transitions.

## Zo werkt geven

1. De bezoeker kiest een bedrag (€ 10 / **€ 25** / € 50 / € 100, of een eigen bedrag vanaf € 2) en kiest waarvoor: de Warme Pot of een actie. Daarna opent **Stripe Checkout**.
2. Na het betalen vraagt `/bedankt` aan Stripe of de betaling rond is en telt de gift meteen mee.
3. De **webhook** doet hetzelfde. Wie eerst komt, telt. Een gift telt nooit dubbel en er gaat maar één bedankmail uit.
4. Een **terugbetaling** (`charge.refunded`) gaat automatisch van de teller af.

Wie geeft, kan anoniem blijven, het bedrag verbergen en zich inschrijven op de nieuwsbrief. Links in een naam of boodschap worden geweigerd, tegen spam op de muur. Een ongepaste boodschap verberg je met één klik in `/admin`.

Geld van ter plekke geef je in via **/admin → Kassa**: 5% van de bar en de foodstanden, het donatievarken, quiz, bingo, soep en cash van eigen acties.

## Instellen

Alle sleutels staan in Vercel onder Settings → Environment Variables. Lokaal staan ze in `.env.local`; zie `.env.example`.

| Variabele | Waarvoor | Status |
|---|---|---|
| `DATABASE_URL` | Neon | ingesteld |
| `ADMIN_PASSWORD` | Wachtwoord voor `/admin` | ingesteld |
| `DJ_PASSWORD` | Apart wachtwoord dat alleen `/dj` opent | ingesteld (productie) |
| `SESSION_SECRET` | Accounts (ondertekende sessiecookie) | ingesteld |
| `MCP_TOKEN` | Toegang voor Claude tot `/api/mcp` | ingesteld |
| `CRON_SECRET` | Beveiligt de dagelijkse opruimtaak (`/api/cleanup`) | ingesteld (productie) |
| `MAIL_REPLY_TO`, `NOTIFY_EMAIL` | Antwoorden en meldingen | `dekenijbeestig@gmail.com` |
| `ADMIN_EMAILS` | Accounts die ook in `/admin` mogen (komma's ertussen) | optioneel |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Online geven | **nog te doen** |
| `RESEND_API_KEY`, `MAIL_FROM` | Alle mails: bedankt, bevestigingen, inloglinks, nieuwsbrief | **nog te doen** |
| `SITE_URL` | Het definitieve domein, voor links in mails | **zodra er een domein is** |

**Zolang er geen Stripe-key is:** de site toont "online geven gaat binnenkort open".

**Zolang er geen Resend-key is:**
- werkt alles, behalve de mails
- gaan er geen mails verloren: bevestigingen, meldingen aan het team en de bevestigingsmails van de nieuwsbrief wachten in de database (`mail_outbox`). Zodra Resend ingesteld is, vertrekken ze met de knop **Nu versturen** in `/admin`, via Claude (`send_waiting_mails`) of vanzelf om 4 uur 's nachts. Een mislukte mail wordt tot 5 keer opnieuw geprobeerd, zonder dubbels (Idempotency-Key).
- kan je niet inloggen op de online site; lokaal toont de site dan zelf een testlink. Inloglinks en testmails wachten niet: die verlopen of zijn achteraf zinloos.

`/admin` toont bovenaan welke koppelingen al werken.

**Opruimen:** elke nacht om 4 uur roept Vercel Cron `/api/cleanup` aan. Die wist verlopen inloglinks en oude rate-limit-tellers, en vanaf 1 april 2027 ook alle inschrijvingen en shifts (behalve sponsors), zoals de privacypagina belooft. Giften blijven voor de boekhouding.

### Stripe

1. Het live Stripe-account staat op naam van **De Wereld Draait Door vzw** (0772.565.606): die ontvangt voorlopig de online giften. Op de site heet alles Beestig; de vzw staat alleen op het betaalbewijs (`public/js/betaalbewijs.js`) en de privacypagina. Verandert de vzw, pas dan die twee aan.
2. Zet **Bancontact** aan (Settings → Payment methods), en eventueel Apple Pay en Google Pay.
3. Vul `STRIPE_SECRET_KEY` in.
4. Ga naar Developers → Webhooks en maak een endpoint aan: `https://<domein>/api/stripe-webhook`. Kies de events `checkout.session.completed`, `checkout.session.async_payment_succeeded` en `charge.refunded`. Zet de signing secret in `STRIPE_WEBHOOK_SECRET`.
5. Doe een testgift met kaart `4242 4242 4242 4242`. Kijk na of ze op de teller en in `/admin` staat, en wis ze daarna in Neon.
6. Wissel naar de live keys.

### Resend

1. Voeg het domein toe in Resend en zet de DNS-records.
2. Vul `RESEND_API_KEY` en `MAIL_FROM` in.
3. Klik in `/admin` op "Stuur een testmail".

**Welke mails er vertrekken:**
- **Bedankt:** na een gift.
- **Melding aan de organisator:** bij een gift voor een eigen actie.
- **Bevestiging en melding aan het team:** bij een inschrijving of shift.
- **Inloglink:** als iemand wil inloggen.
- **Nieuwsbrief:** eerst een bevestigingsmail (dubbele opt-in). Elke nieuwsbrief heeft een uitschrijflink en één-klik-uitschrijven (RFC 8058).
- **Actie online:** als een eigen actie goedgekeurd is, krijgt de indiener een mail met de link naar de eigen pagina.

## Beheer (`/admin`)

Inloggen kan met `ADMIN_PASSWORD`, of met een account waarvan het adres in `ADMIN_EMAILS` staat.

- **Overzicht:** de teller, inschrijvingen per soort, accounts, abonnees en welke koppelingen werken.
- **Kassa en giften:**
  - geld van ter plekke ingeven
  - online giften bekijken
  - een boodschap verbergen
  - een CSV downloaden
- **Acties:**
  - ingestuurde acties met één klik online zetten (de indiener krijgt een mail)
  - naam, uitleg, doel en volgorde aanpassen
  - een actie openen of sluiten
- **Programma:** onderdelen per dag toevoegen, bewerken of wissen, en het thema en de voetnoot van elke dag. Het programma op de site en de "nu bezig"-balk volgen meteen.
- **Berichten en nieuwsbrief:** een bericht schrijven en publiceren, een test sturen en het daarna versturen naar alle bevestigde abonnees. Je kan ook de abonnees als CSV downloaden.
- **Inschrijvingen:** per soort, met het aantal personen, een status en een CSV.
- **Vrijwilligers:**
  - shifts maken (dag, uren, taak, aantal plaatsen)
  - zien wie erin staat en de status aanpassen
  - het rooster als CSV downloaden
- **Partners:** logo's per pakket (Diamond, Goud, Zilver, Brons, Partner). Ze komen op de site.
- **QR-codes:** voor affiches en tafels, als SVG.
- **Claude (MCP):** de koppelinstructies.

## Beheer via Claude (MCP)

`/api/mcp` is een MCP-server (Streamable HTTP, stateless). Verbinden met Claude Code:

```
claude mcp add --transport http beestig https://<domein>/api/mcp --header "Authorization: Bearer <MCP_TOKEN>"
```

Daarna kan je dingen vragen als:
- "Hoeveel hebben we vandaag opgehaald?"
- "Zet de taartenactie van Veerle online."
- "Voeg zondag om 14 uur een optreden toe."
- "Schrijf een bericht dat de line-up bekend is."

Claude heeft 21 tools: overzicht, giften, inschrijvingen, acties, kassa, moderatie, programma, berichten en nieuwsbrief, wachtende mails, en shifts. Ze roepen dezelfde code aan als `/admin`. Een nieuwsbrief versturen kan alleen met `confirm: true`, nadat de gebruiker bevestigd heeft. Deel het token alleen met het team.

## Lancering: checklist

- [ ] Teksten nagekeken en goedgekeurd: programma, artiesten, goede doelen, FAQ.
- [ ] Stripe live: keys, webhook en een echte testgift (en die terugbetaald).
- [ ] Resend ingesteld, testmail ontvangen, inloggen getest op de online site.
- [ ] Domein gekoppeld in Vercel en `SITE_URL` ingevuld. De `og:image`-tags en de JSON-LD (`public/*.html`) staan al op `www.beestig.gent`.
- [ ] De regel `X-Robots-Tag: noindex` uit `vercel.json` gehaald. Die staat er nu zolang de inhoud niet goedgekeurd is.
- [ ] QR-codes voor affiches gemaakt via `/admin`, met het definitieve domein.
- [ ] Shifts voor vrijwilligers ingegeven.
- [ ] Partnerlogo's ingegeven.

## Teksten aanpassen

- **Programma, berichten, acties en partners:** in `/admin` of via Claude, zonder code.
- **Uitleg, FAQ en vaste teksten:** `public/index.html`.
- **Formulieren** (velden, uitleg, deadlines, bevestigingen): `api/_lib/forms.js`.
- **Mails:** `api/_lib/mail.js`.
- **Doel (€ 15.000):** `GOAL_CENTS` in `api/_lib/gifts.js`.

## Lokaal draaien

```powershell
npm install
copy .env.example .env.local   # en vul minstens DATABASE_URL in
bun run dev                    # http://localhost:3000 (andere poort: bun dev.mjs 4321)
npm test
```

`dev.mjs` doet lokaal wat Vercel doet: `public/` serveren met nette URL's, `/actie/<naam>` en de headers uit `vercel.json` (ook de CSP), en de functies in `api/` draaien. Na een wijziging in `api/` herstart je de server.

## Opbouw van de code

```
api/                  één bestand per endpoint (Vercel-functie)
  _lib/db.js          verbinding met Neon en schema
  _lib/operations.js  alle beheerhandelingen, gedeeld door /admin en /api/mcp
  _lib/mcp.js         de MCP-tools en het JSON-RPC-protocol
  _lib/gifts.js       giften, Stripe en teller
  _lib/forms.js       inschrijfformulieren
  _lib/accounts.js    accounts en sessies
  _lib/newsletter.js  nieuwsbrief en berichten
  _lib/content.js     programma en partners
  _lib/shifts.js      vrijwilligersshifts
  _lib/projects.js    acties
  _lib/mail.js        mails en de wachtrij voor mails
  _lib/throttle.js    rate limiting
  _lib/cleanup.js     dagelijkse opruimtaak (bewaartermijn)
public/               de site (HTML, CSS, JS, beelden, lettertype)
test/                 node --test
```
