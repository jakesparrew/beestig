import { query } from './db.js';
import { clean, containsLink, EMAIL, newId, normalizeEmail } from './util.js';

/*
 * Alle inschrijfformulieren. De site bouwt de velden op uit deze lijst (GET /api/register),
 * de server valideert ermee (POST /api/register). Eén bron, dus nooit uit sync.
 * Tijden in Belgische tijd (+01:00 in december).
 */
const name = { label: 'Je naam', max: 80, required: true, autocomplete: 'name' };
const email = { label: 'E-mailadres', email: true, required: true, autocomplete: 'email' };
const phone = { label: 'Gsm-nummer', max: 30, autocomplete: 'tel' };
const neighbour = { label: 'Ik woon in de buurt van de Oude Beestenmarkt', checkbox: true, hint: 'Buren krijgen voorrang.' };
const newsletter = { label: 'Hou me op de hoogte via de nieuwsbrief', checkbox: true };

export const STATUSES = ['nieuw', 'bevestigd', 'wachtlijst', 'geannuleerd', 'afgehandeld', 'online'];

/*
 * De straten van de buurt rond de Oude Beestenmarkt (rood op het buurtplan van de organisatie).
 * Alleen wie hier woont, kan zich inschrijven voor de kerstbrunch. Dezelfde lijst staat op de
 * homepagina (#buurt); een test kijkt na dat beide gelijk blijven.
 */
export const NEIGHBOURHOOD_STREETS = [
  'Bisdomkaai',
  'Gebroeders van Eyckstraat',
  'Gildestraat',
  'Keizer Karelstraat',
  'Kruideniersstraat',
  'Oude Beestenmarkt',
  'Pieter de Keyserestraat',
  'Reep',
  'Sint-Jacobsnieuwstraat',
  'Zilverenberg',
];

/*
 * Ticketbalie: zodra er een ticketpagina is, zet je de link hier (https://…). Dan toont het formulier
 * een knop om meteen te betalen. Zolang het null is, krijgt men na het inschrijven automatisch een
 * eigen betaallink (api/_lib/tickets.js).
 */
export const TICKET_LINKS = {
  bingo: 'https://ticketbalie.com/events/88287f5a-8535-4530-b960-7b0b8dcb8980/event?eventId=a3329637-a166-4e8f-a6db-ff5afcb9fd2c',
  quiz: 'https://ticketbalie.com/events/88287f5a-8535-4530-b960-7b0b8dcb8980/event?eventId=3d2d8e3b-f51c-4521-ae2d-b3d73af5c4f0',
};

export const FORMS = {
  brunch: {
    approvedText: 'Goed nieuws: je inschrijving voor de kerstbrunch is goedgekeurd. Je bent welkom!\n\nZaterdag 19 december, van 11 tot 14 uur, in de kerstserre op de Oude Beestenmarkt. De brunch is gratis.',
    title: 'Kerstbrunch voor de buurt',
    intro:
      'Zaterdag 19 december, van 11 tot 14 uur, in de kerstserre. Gratis, alleen voor wie in de buurt van de Oude Beestenmarkt woont.',
    closes: '2026-12-16T23:59:59+01:00',
    approval: true,
    confirmation:
      'We hebben je aanvraag voor de kerstbrunch goed ontvangen. Let op: ze is nog niet definitief. De organisatie kijkt eerst na of je in de buurt woont. Je krijgt een mail zodra je inschrijving goedgekeurd is. De brunch is zaterdag 19 december, van 11 tot 14 uur, in de kerstserre op de Oude Beestenmarkt, en is gratis.',
    fields: {
      name,
      email,
      street: { label: 'Je straat', choice: NEIGHBOURHOOD_STREETS, required: true, autocomplete: 'address-line1', hint: 'Alleen de straten van de buurt. Je straat staat er niet bij? Stuur ons een bericht.' },
      number: { label: 'Huisnummer (en bus)', max: 12, required: true, hint: 'Bijvoorbeeld: 12 of 4/001' },
      people: { label: 'Met hoeveel personen kom je?', int: [1, 10], required: true },
      notes: { label: 'Dieetwensen of allergieën', max: 300, multiline: true },
      newsletter,
    },
  },
  quiz: {
    title: 'Quizmas: de Beestige Quiz',
    intro: 'Dinsdag 22 december, van 19 tot 22 uur. Inschrijven kost € 30 per ploeg van maximaal 4 personen. Alles gaat naar het goede doel.',
    closes: '2026-12-22T16:00:00+01:00',
    price: '€ 30 per ploeg (max. 4 personen)',
    ticketUrl: TICKET_LINKS.quiz,
    confirmation:
      'We hebben je ploeg genoteerd voor Quizmas op dinsdag 22 december om 19 uur. Je plaats is pas zeker als je betaald hebt: € 30 per ploeg. Betaal meteen via de knop, of later via de betaallink in je mail. De plaatsen zijn beperkt en buren krijgen voorrang.',
    fields: {
      team: { label: 'Naam van je ploeg', max: 60, required: true },
      name,
      email,
      people: { label: 'Aantal spelers (maximaal 4)', int: [1, 4], required: true },
      neighbour,
      newsletter,
    },
  },
  bingo: {
    title: 'Xmas Bingo',
    intro: 'Maandag 21 december, van 19 tot 22 uur. 10 rondes, met prijzen. Kies: € 25 per persoon all-in voor alle 10 rondes (vooraf online betalen), of € 3 per ronde (ter plaatse betalen). Alles gaat naar het goede doel.',
    closes: '2026-12-21T16:00:00+01:00',
    price: '€ 25 per persoon all-in (10 rondes) of € 3 per ronde',
    ticketUrl: TICKET_LINKS.bingo,
    confirmation:
      'We hebben je genoteerd voor de Xmas Bingo op maandag 21 december om 19 uur. Koos je all-in (€ 25 per persoon)? Betaal dan meteen via de knop, of later via de betaallink in je mail. Je plaats is zeker zodra je betaald hebt. Koos je per ronde (€ 3)? Dan betaal je ter plaatse. De plaatsen zijn beperkt en buren krijgen voorrang.',
    fields: {
      name,
      email,
      people: { label: 'Met hoeveel kom je?', int: [1, 8], required: true },
      ticket: { label: 'Hoe speel je?', choice: ['All-in: 10 rondes voor € 25 per persoon, vooraf online betalen', 'Per ronde: € 3, ter plaatse betalen'], required: true },
      neighbour,
      newsletter,
    },
  },
  makers: {
    title: 'Standje op de makersmarkt of closet sale',
    intro: 'Huur een standje in de kerstserre. Maandag 21 december is er een makersmarkt: verkoop wat je zelf maakt, voor wie nog kerstcadeaus zoekt. Dinsdag 22 december is er een closet sale: verkoop kleren en spullen uit je eigen kast. Je kunt je voor één dag of voor beide inschrijven.',
    price: '€ 5 per standje per dag. Dat geld gaat integraal naar het goede doel.',
    closes: '2026-12-19T23:59:59+01:00',
    confirmation: 'Bedankt voor je aanvraag voor een standje. We bekijken alle aanvragen en nemen contact met je op over je plekje.',
    fields: {
      name,
      email,
      phone,
      day: { label: 'Waarvoor schrijf je je in?', choice: ['Makersmarkt, maandag 21 december', 'Closet sale, dinsdag 22 december', 'Allebei'], required: true },
      craft: { label: 'Wat maak of verkoop je?', max: 400, required: true, multiline: true, hint: 'Bijvoorbeeld: keramiek, juwelen, prints, of vintage kleren uit mijn kast.' },
      link: { label: 'Website of Instagram', max: 200 },
    },
  },
  vrijwilliger: {
    title: 'Word vrijwilliger',
    intro: 'Duid aan op welke dagen je kan: één dag of meer. Een shift duurt 8 uur. Per dag krijg je € 40 vrijwilligersvergoeding, een maaltijd en drankbonnen. Liever meteen een shift kiezen? Dat kan op de vrijwilligerspagina.',
    closes: '2026-12-22T12:00:00+01:00',
    confirmation: 'Wat fijn dat je wilt helpen! We nemen contact met je op met de praktische afspraken en het dienstrooster.',
    fields: {
      name,
      email,
      phone: { ...phone, hint: 'Handig om je snel te bereiken tijdens de vijf dagen.' },
      days: {
        label: 'Op welke dagen kan je? (één of meer)',
        multi: ['Vr 18 december', 'Za 19 december', 'Zo 20 december', 'Ma 21 december', 'Di 22 december', 'Afbraak (23 december)'],
        required: true,
      },
      tasks: { label: 'Wat doe je graag?', multi: ['Bar', 'Soep en eten', 'Onthaal en donaties', 'Opbouw en afbraak', 'Opkuis', 'Kinderanimatie'] },
      notes: { label: 'Nog iets dat we moeten weten?', max: 300, multiline: true },
    },
  },
  actie: {
    title: 'Start je eigen actie',
    intro: 'Taarten bakken, een loopje, een veiling? Zet je eigen actie op. Je krijgt een eigen pagina met teller, en alles gaat naar het goede doel.',
    confirmation: 'Bedankt voor je actie! We bekijken ze zo snel mogelijk. Zodra ze online staat, krijg je een mail met de link naar je eigen pagina, die je kunt delen.',
    // De opbrengst moet binnen zijn uiterlijk 31 december (zie de site), dus daarna geen nieuwe acties meer.
    closes: '2026-12-31T23:59:59+01:00',
    fields: {
      title: { label: 'Naam van je actie', max: 60, required: true, hint: 'Bijvoorbeeld: Taarten van Veerle' },
      name,
      email,
      description: { label: 'Wat ga je doen, en waarom?', max: 500, required: true, multiline: true },
      where: { label: 'Waar en wanneer?', max: 200, hint: 'Bijvoorbeeld: zaterdag 19 december aan de kerk van Sint-Jacobs.' },
      goal: { label: 'Hoeveel wil je ophalen? (€)', int: [0, 100000], hint: 'Laat je dit leeg, dan tonen we geen doel.' },
      rules: {
        label: 'Ik ga akkoord met de spelregels: de netto-opbrengst gaat volledig naar het goede doel, ik regel zelf eventuele vergunningen, mijn actie heeft geen politieke, religieuze of commerciële boodschap, en het team mag een actie weigeren of offline halen.',
        checkbox: true,
        required: true,
      },
    },
  },
  plein: {
    title: 'Iets doen op het plein',
    intro: 'Wil je zelf iets doen op het plein of in de kerstserre, ten voordele van het goede doel? Een optreden, een workshop, iets verkopen, een animatie voor kinderen, een inzameling? Vertel ons wat je wilt doen en op welke dag. Je aanvraag is pas definitief als de organisatie ze goedkeurt.',
    approval: true,
    approvedText: 'Je voorstel om iets te doen op het plein is goedgekeurd. We nemen nog contact met je op om de praktische afspraken vast te leggen: het juiste uur, de plek en wat je nodig hebt.',
    confirmation: 'Bedankt voor je voorstel! Je aanvraag is nog niet definitief: we bekijken ze met de organisatie en laten je zo snel mogelijk weten of het past. Je krijgt een mail zodra ze goedgekeurd is.',
    fields: {
      name,
      email,
      phone: { ...phone, hint: 'Handig om snel af te spreken.' },
      group: { label: 'Namens wie? (vereniging, school, groep of bedrijf)', max: 100, hint: 'Laat leeg als je het alleen doet.' },
      what: { label: 'Wat wil je doen?', max: 80, required: true, hint: 'Kort, bijvoorbeeld: kerstliedjes zingen met ons koor' },
      description: { label: 'Vertel er meer over', max: 800, required: true, multiline: true, hint: 'Wat gebeurt er precies, voor wie, en hoe brengt het iets op voor het goede doel?' },
      days: {
        label: 'Op welke dag(en)? (één of meer)',
        multi: ['Vr 18 december', 'Za 19 december', 'Zo 20 december', 'Ma 21 december', 'Di 22 december'],
        required: true,
      },
      time: { label: 'Welk uur en hoe lang?', max: 120, hint: 'Bijvoorbeeld: zaterdag rond 15 uur, een half uur.' },
      people: { label: 'Met hoeveel personen ben je?', int: [1, 100], required: true },
      needs: { label: 'Wat heb je nodig?', multi: ['Een plek in de serre', 'Een plek buiten op het plein', 'Het podium of geluid', 'Stroom', 'Een tafel en stoelen', 'Niets speciaals'] },
      publicOk: {
        label: 'Jullie mogen mijn activiteit op de website tonen zodra ze goedgekeurd is.',
        checkbox: true,
        hint: 'We tonen alleen wat je doet, namens wie en op welke dag. Nooit je naam, e-mailadres of gsm-nummer.',
      },
      rules: {
        label: 'Ik ga akkoord: de opbrengst gaat volledig naar het goede doel, mijn activiteit heeft geen politieke, religieuze of commerciële boodschap, en de organisatie beslist of en wanneer ze past in het programma.',
        checkbox: true,
        required: true,
      },
    },
  },
  sponsor: {
    title: 'Sponsor worden',
    intro: 'Zet je naam bij iets warms. Laat je gegevens achter, dan nemen we contact met je op.',
    confirmation: 'Bedankt voor je interesse om te sponsoren! We nemen snel contact met je op om alles af te spreken.',
    fields: {
      company: { label: 'Bedrijf of organisatie', max: 100, required: true, autocomplete: 'organization' },
      name,
      email,
      phone,
      pack: { label: 'Welk pakket?', choice: ['Beestig Brons', 'Beestig Zilver', 'Beestig Goud', 'Weet ik nog niet'], required: true },
      notes: { label: 'Bericht', max: 500, multiline: true },
    },
  },
  contact: {
    title: 'Stel je vraag',
    intro: 'Een vraag als buur, als pers of gewoon uit nieuwsgierigheid? We antwoorden zo snel mogelijk.',
    confirmation: 'Bedankt voor je bericht. We antwoorden zo snel mogelijk.',
    fields: {
      name,
      email,
      topic: { label: 'Waarover gaat het?', choice: ['Ik ben een buur', 'Pers', 'Doneren', 'Iets anders'], required: true },
      message: { label: 'Je vraag', max: 1500, required: true, multiline: true },
    },
  },
};

/** Valideert een inschrijving: { error } of { kind, data }. */
export function parseRegistration(body, now = new Date()) {
  const form = FORMS[body?.kind];
  if (!form) return { error: 'Dit formulier bestaat niet.' };
  if (form.closes && now > new Date(form.closes)) return { error: 'De inschrijvingen hiervoor zijn afgesloten.' };

  const data = {};
  for (const [key, field] of Object.entries(form.fields)) {
    const raw = body[key];

    if (field.checkbox) {
      data[key] = raw === true || raw === 'on' || raw === 'true';
      if (field.required && !data[key]) return { error: 'Vink het akkoord aan om verder te gaan.' };
      continue;
    }
    if (field.multi) {
      const picked = (Array.isArray(raw) ? raw : raw ? [raw] : []).filter((v) => field.multi.includes(v));
      if (field.required && picked.length === 0) return { error: `Kies minstens één optie bij "${field.label}".` };
      data[key] = [...new Set(picked)];
      continue;
    }

    const value = clean(raw, field.max ?? 200, field.multiline);
    if (!value) {
      if (field.required) return { error: `Vul "${field.label}" in.` };
      continue;
    }
    if (field.int) {
      const n = Number(value);
      const [min, max] = field.int;
      if (!Number.isInteger(n) || n < min || n > max) return { error: `"${field.label}" moet tussen ${min} en ${max} liggen.` };
      data[key] = n;
    } else if (field.email) {
      if (!EMAIL.test(value)) return { error: 'Dat e-mailadres lijkt niet te kloppen.' };
      data[key] = value.toLowerCase();
    } else if (field.choice) {
      if (!field.choice.includes(value)) return { error: `Kies een optie bij "${field.label}".` };
      data[key] = value;
    } else {
      data[key] = value;
    }
  }
  // Eigen acties worden publiek: geen spamlinks.
  if ((body.kind === 'actie' || body.kind === 'plein') && (containsLink(data.title) || containsLink(data.what) || containsLink(data.description))) {
    return { error: 'Links zijn niet toegestaan in de naam of uitleg van je actie.' };
  }
  return { kind: body.kind, data };
}

/** Wat de browser nodig heeft om de formulieren te tonen. */
export function publicForms(now = new Date()) {
  return Object.fromEntries(
    Object.entries(FORMS).map(([kind, { title, intro, closes, confirmation, fields, approval, price, ticketUrl }]) => [
      kind,
      {
        title,
        intro,
        confirmation,
        closes: closes ?? null,
        closed: Boolean(closes && now > new Date(closes)),
        fields,
        approval: Boolean(approval),
        price: price ?? null,
        ticketUrl: ticketUrl ?? null,
      },
    ]),
  );
}

/** Leesbare samenvatting van een inschrijving, voor mails. */
export function describe(kind, data) {
  const form = FORMS[kind];
  return Object.entries(form.fields)
    .filter(([key]) => data[key] !== undefined && data[key] !== '' && !(Array.isArray(data[key]) && !data[key].length))
    .map(([key, field]) => {
      const value = data[key];
      const shown = Array.isArray(value) ? value.join(', ') : value === true ? 'ja' : value === false ? 'nee' : value;
      return `${field.label}: ${shown}`;
    })
    .join('\n');
}

/* ---------- opslag ---------- */

export async function insertRegistration(kind, data) {
  const id = newId();
  await query(
    `insert into registrations (id, kind, name, email, people, data) values ($1, $2, $3, $4, $5, $6)`,
    [id, kind, data.name ?? null, data.email ? normalizeEmail(data.email) : null, data.people ?? null, JSON.stringify(data)],
  );
  return id;
}

export async function getRegistration(id) {
  const [row] = await query('select id, kind, name, email, data, status from registrations where id = $1', [id]);
  return row ?? null;
}

export async function setRegistrationStatus(id, status) {
  if (!STATUSES.includes(status)) return false;
  const rows = await query(`update registrations set status = $2 where id = $1 returning id`, [id, status]);
  return rows.length > 0;
}

export async function listRegistrations({ kind = null, status = null, limit = 5000 } = {}) {
  const rows = await query(
    `select id, kind, name, email, people, data, status, created_at from registrations
     where ($1::text is null or kind = $1) and ($2::text is null or status = $2)
     order by created_at desc limit $3`,
    [kind, status, limit],
  );
  return rows.map((r) => ({ id: r.id, kind: r.kind, name: r.name, email: r.email, people: r.people, data: r.data, status: r.status, createdAt: r.created_at }));
}

export async function registrationsForEmail(email) {
  const rows = await query(
    `select id, kind, people, data, status, created_at from registrations where email = $1 order by created_at desc`,
    [normalizeEmail(email)],
  );
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    title: FORMS[r.kind]?.title ?? r.kind,
    people: r.people,
    status: r.status,
    statusLabel: statusLabel(r.kind, r.status),
    createdAt: r.created_at,
    summary: describe(r.kind, r.data),
  }));
}

/** Leesbare status voor de bezoeker. Bij de kerstbrunch: pas definitief na goedkeuring. */
export function statusLabel(kind, status) {
  if (!FORMS[kind]?.approval) return status;
  if (status === 'nieuw') return 'wacht op goedkeuring';
  if (status === 'bevestigd') return 'goedgekeurd';
  if (status === 'afgehandeld') return 'niet goedgekeurd';
  return status;
}

/** Per soort: aantal actieve inschrijvingen en personen (zonder geannuleerde). */
export async function registrationCounts() {
  const rows = await query(`select kind, count(*)::int as count, coalesce(sum(people), 0)::int as people
     from registrations where status <> 'geannuleerd' group by kind`);
  return Object.fromEntries(rows.map((r) => [r.kind, { count: r.count, people: r.people }]));
}

/* ---------- goedgekeurde activiteiten op het plein: publiek ---------- */

const DAY_ORDER = FORMS.plein.fields.days.multi;

/**
 * Wat we publiek tonen van een goedgekeurde plein-aanvraag: alleen wat, namens wie, de dag(en)
 * en een korte uitleg. Nooit naam, e-mail of gsm. Alleen als de aanvrager het toeliet.
 */
export function toPublicPlein(row) {
  const d = row?.data ?? {};
  if (row?.status !== 'bevestigd' || d.publicOk !== true || !d.what) return null;
  const description = d.description ?? '';
  return {
    what: d.what,
    group: d.group || null,
    days: (d.days ?? []).filter((day) => DAY_ORDER.includes(day)).sort((a, b) => DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b)),
    description: description.length > 220 ? `${description.slice(0, 220).trim()}…` : description,
  };
}

/** Alle goedgekeurde plein-activiteiten die op de site mogen, gesorteerd op de eerste dag. */
export async function publicPleinActivities() {
  const rows = await query(
    `select data, status from registrations where kind = 'plein' and status = 'bevestigd' and data->>'publicOk' = 'true' order by created_at limit 100`,
  );
  const first = (item) => (item.days.length ? DAY_ORDER.indexOf(item.days[0]) : 99);
  return rows.map(toPublicPlein).filter(Boolean).sort((a, b) => first(a) - first(b));
}
