import { neon } from '@neondatabase/serverless';

/*
 * De database bouwt zichzelf op: bij de eerste query van een functie-instantie lopen alle
 * statements hieronder in één transactie (één round-trip naar Neon). Alles is idempotent
 * ("if not exists", "on conflict do nothing"), dus bestaande data blijft altijd staan.
 * Nieuwe kolommen voeg je toe met een extra "alter table ... add column if not exists".
 */
const SCHEMA = [
  // ---------- acties en giften ----------
  `create table if not exists projects (
     slug text primary key,
     name text not null,
     description text not null default '',
     sort int not null default 100,
     active boolean not null default true,
     owner_name text,
     owner_email text,
     created_at timestamptz not null default now()
   )`,
  `alter table projects add column if not exists goal_cents int`,
  `create table if not exists donations (
     id text primary key,
     project_slug text not null,
     amount_cents int not null check (amount_cents > 0),
     name text,
     message text,
     email text,
     source text not null default 'online',
     created_at timestamptz not null default now()
   )`,
  `alter table donations add column if not exists payment_intent text`,
  `alter table donations add column if not exists hidden boolean not null default false`,
  `alter table donations add column if not exists hide_amount boolean not null default false`,
  `alter table donations add column if not exists refunded_cents int not null default 0`,
  `alter table donations add column if not exists played_at timestamptz`, // verzoeknummer: gedraaid door de DJ
  `create index if not exists donations_payment_intent on donations (payment_intent)`,
  `create index if not exists donations_email on donations (email)`,

  // ---------- inschrijvingen en vrijwilligers ----------
  `create table if not exists registrations (
     id text primary key,
     kind text not null,
     name text,
     email text,
     people int,
     data jsonb not null default '{}',
     status text not null default 'nieuw',
     created_at timestamptz not null default now()
   )`,
  `create index if not exists registrations_email on registrations (email)`,
  `create table if not exists shifts (
     id text primary key,
     day date not null,
     starts text not null,
     ends text not null,
     role text not null,
     capacity int not null default 2 check (capacity > 0),
     notes text not null default ''
   )`,
  `create table if not exists shift_signups (
     id text primary key,
     shift_id text not null references shifts(id) on delete cascade,
     name text not null,
     email text not null,
     phone text,
     status text not null default 'ingeschreven',
     created_at timestamptz not null default now()
   )`,

  // ---------- accounts ----------
  `create table if not exists users (
     id text primary key,
     email text not null unique,
     name text,
     created_at timestamptz not null default now(),
     last_login_at timestamptz
   )`,
  `create table if not exists login_tokens (
     token_hash text primary key,
     email text not null,
     expires_at timestamptz not null,
     used_at timestamptz,
     created_at timestamptz not null default now()
   )`,

  // ---------- nieuwsbrief en berichten ----------
  `create table if not exists subscribers (
     email text primary key,
     name text,
     status text not null default 'pending',
     token text not null unique,
     source text,
     created_at timestamptz not null default now(),
     confirmed_at timestamptz,
     unsubscribed_at timestamptz
   )`,
  `create table if not exists posts (
     id text primary key,
     title text not null,
     body text not null default '',
     published boolean not null default false,
     created_at timestamptz not null default now(),
     published_at timestamptz,
     sent_at timestamptz,
     sent_count int not null default 0
   )`,

  // ---------- programma en partners ----------
  `create table if not exists program_days (
     day date primary key,
     title text not null,
     subtitle text not null default '',
     foot text not null default ''
   )`,
  `create table if not exists program_items (
     id text primary key,
     day date not null,
     starts text not null default '',
     ends text not null default '',
     title text not null,
     description text not null default '',
     link text not null default '',
     link_label text not null default '',
     highlight boolean not null default false,
     sort int not null default 0
   )`,
  `create table if not exists partners (
     id text primary key,
     name text not null,
     tier text not null default 'partner',
     url text not null default '',
     logo text,
     logo_type text,
     sort int not null default 100,
     active boolean not null default true,
     updated_at timestamptz not null default now()
   )`,

  // ---------- rate limiting ----------
  `create table if not exists throttle (key text primary key, count int not null, reset_at timestamptz not null)`,

  // ---------- mails die wachten (Resend nog niet ingesteld of even onbereikbaar) ----------
  `create table if not exists mail_outbox (
     id text primary key,
     message jsonb not null,
     created_at timestamptz not null default now(),
     attempts int not null default 0,
     last_error text,
     sent_at timestamptz
   )`,
  `create index if not exists mail_outbox_waiting on mail_outbox (created_at) where sent_at is null`,

  // ---------- startinhoud (wordt nooit overschreven) ----------
  `insert into projects (slug, name, description, sort) values
     ('warme-pot', 'De Warme Pot', 'De algemene pot. Wordt verdeeld over Gent Samen Solidair, Reno vzw en Hospitality Hotel.', 0),
     ('verzoeknummer', 'Verzoeknummertje', 'Zet je nummer in je boodschap. We geven het door aan de DJ.', 10),
     ('soepverdeling', 'Warmste soepverdeling', 'Je vrije bijdrage voor de soep van maandag 21 december.', 20),
     ('kerstbrunch', 'Kerstbrunch voor de buurt', 'Je vrije bijdrage voor de brunch van zaterdag 19 december.', 30)
   on conflict (slug) do nothing`,
  `insert into program_days (day, title, foot) values
     ('2026-12-18', 'De wArmste Après-Ski', 'Muziek tot 24 uur'),
     ('2026-12-19', 'De wArmste Party', 'Muziek tot 23 uur'),
     ('2026-12-20', 'Buurtfeest', 'Muziek tot 22 uur'),
     ('2026-12-21', 'De wArmste Bingo', 'Rustige achtergrondmuziek'),
     ('2026-12-22', 'De wArmste Quiz', 'Rustige achtergrondmuziek')
   on conflict (day) do nothing`,
  `insert into program_items (id, day, starts, ends, title, description, link, link_label, highlight, sort) values
     ('vr-afterwork', '2026-12-18', '16:00', '', 'Afterwork in de Beestig Wünderbar', 'We trappen af met onze partners en sponsors.', '', '', false, 10),
     ('vr-verzoek', '2026-12-18', '16:00', '24:00', 'Verzoeknummertjes', 'De DJ draait je verzoeknummertjes voor het goede doel.', 'project:verzoeknummer', 'Vraag er een aan', false, 20),
     ('za-brunch', '2026-12-19', '11:00', '14:00', 'Kerstbrunch voor de buurt', 'Gratis, voor buren. Inschrijven tot 16 december.', 'form:brunch', 'Schrijf je in', false, 10),
     ('za-openair', '2026-12-19', '16:00', '23:00', 'Xmas Open Air', 'Met ''t Kanon x Amigo, Charlatan, Bolis Pupul en Lucky Tree.', '', '', true, 20),
     ('zo-bazaar', '2026-12-20', '13:00', '15:00', 'Grime en animatie', 'Voor de kleintjes.', '', '', false, 30),
     ('zo-disco', '2026-12-20', '15:00', '', 'Kinderdisco', '', '', '', false, 40),
     ('zo-bands', '2026-12-20', '17:00', '22:00', 'De wArmste bands', 'De line-up maken we binnenkort bekend.', '', '', true, 50),
     ('ma-markt', '2026-12-21', 'Overdag', '', 'Makersmarkt: koop je cadeaus voor kerst', 'De uren volgen.', 'form:makers', 'Standje aanvragen', false, 5),
     ('ma-soep', '2026-12-21', '12:00', '18:00', 'Warmste soepverdeling', 'Tegen vrije bijdrage. Iedereen is welkom.', 'project:soepverdeling', 'Geef voor de soep', false, 10),
     ('ma-bingo', '2026-12-21', '19:00', '22:00', 'Xmas Bingo', 'Buren krijgen voorrang.', 'form:bingo', 'Schrijf je in', true, 30),
     ('di-markt', '2026-12-22', 'Overdag', '', 'Closet sale: verkoop uit je eigen kast', 'De uren volgen.', 'form:makers', 'Standje aanvragen', false, 10),
     ('di-quiz', '2026-12-22', '19:00', '22:00', 'Quizmas: de Beestige Quiz', 'Buren krijgen voorrang.', 'form:quiz', 'Schrijf je ploeg in', true, 20)
   on conflict (id) do nothing`,
];

let sql;
let ready;

function connection() {
  if (!sql) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL ontbreekt');
    sql = neon(process.env.DATABASE_URL);
  }
  return sql;
}

function ensureSchema() {
  ready ??= connection()
    .transaction(SCHEMA.map((statement) => connection().query(statement)))
    .catch((error) => {
      ready = null;
      throw error;
    });
  return ready;
}

/** Eén query. Rijen komen terug als array van objecten. */
export async function query(text, params = []) {
  await ensureSchema();
  return connection().query(text, params);
}

/** Meerdere queries atomair in één round-trip: alles of niets. */
export async function transaction(queries) {
  await ensureSchema();
  const db = connection();
  return db.transaction(queries.map(([text, params = []]) => db.query(text, params)));
}
