import Stripe from 'stripe';
import { query } from './db.js';
import { actionDonation, donationThanks, sendMail } from './mail.js';
import { subscribe } from './newsletter.js';
import { clean, containsLink, normalizeEmail } from './util.js';

export const GOAL_CENTS = 1_500_000;
export const MIN_CENTS = 200;
export const MAX_CENTS = 1_000_000;

/** Verzoeknummers zijn giften voor deze actie; het nummer staat in de boodschap. */
export const SONG_PROJECT = 'verzoeknummer';
export const SONG_MIN_CENTS = 500;

/** Valideert wat de browser stuurt: { error } of een nette gift. */
export function parseDonation(body, projectSlugs) {
  const amountCents = Number(body?.amountCents);
  if (!Number.isInteger(amountCents) || amountCents < MIN_CENTS || amountCents > MAX_CENTS) {
    return { error: 'Kies een bedrag tussen € 2 en € 10.000.' };
  }
  const projectSlug = typeof body.project === 'string' ? body.project : '';
  if (!projectSlugs.includes(projectSlug)) return { error: 'Kies waarvoor je geeft.' };
  const name = clean(body.name, 60);
  const message = clean(body.message, 140);
  if (containsLink(name) || containsLink(message)) return { error: 'Links zijn niet toegestaan in je naam of boodschap.' };
  if (projectSlug === SONG_PROJECT) {
    if (!message) return { error: 'Welk nummer wil je horen? Vul de artiest en de titel in.' };
    if (amountCents < SONG_MIN_CENTS) return { error: 'Een nummer aanvragen kan vanaf € 5.' };
  }
  return {
    amountCents,
    projectSlug,
    name,
    message,
    hideAmount: body.hideAmount === true,
    newsletter: body.newsletter === true,
  };
}

let stripe;
export function getStripe() {
  stripe ??= process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
  return stripe;
}

/** Idempotent: Stripe stuurt een webhook soms meer dan eens. Geeft true als de gift nieuw is. */
export async function recordDonation({ id, projectSlug, amountCents, name, message, email, source = 'online', paymentIntent = null, hideAmount = false }) {
  const rows = await query(
    `insert into donations (id, project_slug, amount_cents, name, message, email, source, payment_intent, hide_amount)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9) on conflict (id) do nothing returning id`,
    [id, projectSlug, amountCents, name || null, message || null, email ? normalizeEmail(email) : null, source, paymentIntent, hideAmount],
  );
  return rows.length > 0;
}

/**
 * Verwerkt een betaalde Checkout-sessie: gift bewaren en (alleen de eerste keer) mails sturen
 * en, als de gever dat aanvinkte, inschrijven op de nieuwsbrief. Aangeroepen door de webhook
 * én door de bedankpagina; wie eerst komt, telt. Null voor sessies die niet van ons zijn.
 */
export async function processPaidSession(session, site) {
  if (session.payment_status !== 'paid' || !session.metadata?.project) return null;

  const meta = session.metadata;
  const email = session.customer_details?.email ?? session.customer_email ?? null;
  const amountCents = session.amount_total;
  const isNew = await recordDonation({
    id: session.id,
    projectSlug: meta.project,
    amountCents,
    name: meta.name,
    message: meta.message,
    email,
    paymentIntent: typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null,
    hideAmount: meta.hide_amount === '1',
  });
  const [project] = await query('select name, owner_name, owner_email from projects where slug = $1', [meta.project]);
  const projectName = project?.name ?? 'Een Beestig Warme Winter';

  if (isNew) {
    await Promise.allSettled([
      sendMail({ to: email, ...donationThanks({ name: meta.name, amountCents, projectName, projectSlug: meta.project, site, receiptUrl: `${site}/betaalbewijs?session_id=${session.id}` }) }),
      project?.owner_email &&
        sendMail({
          to: project.owner_email,
          ...actionDonation({ ownerName: project.owner_name, projectName, slug: meta.project, amountCents, donorName: meta.name, message: meta.message, site }),
        }),
      meta.newsletter === '1' && email && subscribe({ email, name: meta.name, source: 'gift', site }),
    ]);
  }
  return { amountCents, projectSlug: meta.project, projectName, name: meta.name || null, ...receiptDetails(session) };
}

/**
 * Wat er op het betaalbewijs komt (naast bedrag en actie): datum van betaling en een referentie.
 * De referentie is die van Stripe, zodat de organisatie een betaling altijd kan terugvinden.
 * Geen e-mailadres of kaartgegevens: wie de link heeft, ziet alleen wat op het bewijs staat.
 */
export function receiptDetails(session) {
  const paymentIntent = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null;
  return {
    paidAt: Number.isFinite(session.created) ? new Date(session.created * 1000).toISOString() : null,
    reference: paymentIntent ?? session.id,
    currency: (session.currency ?? 'eur').toUpperCase(),
  };
}

/** Terugbetaling via Stripe (webhook charge.refunded): het terugbetaalde deel telt niet meer mee. */
export async function recordRefund(paymentIntent, refundedCents) {
  if (!paymentIntent) return false;
  const rows = await query(
    `update donations set refunded_cents = least(amount_cents, $2) where payment_intent = $1 returning id`,
    [paymentIntent, refundedCents],
  );
  return rows.length > 0;
}

export async function setDonationHidden(id, hidden) {
  const rows = await query('update donations set hidden = $2 where id = $1 returning id', [id, Boolean(hidden)]);
  return rows.length > 0;
}

export async function addCashEntry({ label, amountCents, projectSlug }) {
  const id = `kassa_${crypto.randomUUID()}`;
  await recordDonation({ id, projectSlug, amountCents, name: label, source: 'kassa' });
  return id;
}

export async function deleteCashEntry(id) {
  const rows = await query(`delete from donations where id = $1 and source = 'kassa' returning id`, [id]);
  return rows.length > 0;
}

const NET = 'd.amount_cents - d.refunded_cents';

/** Publiek: teller, totalen per actie en de warme muur. Nooit e-mailadressen, nooit verborgen boodschappen. */
export async function summary(projectSlug = null) {
  const [[totals], projects, recent, top] = await Promise.all([

    query(`select coalesce(sum(${NET}), 0)::int as total_cents,
                  (count(*) filter (where d.source = 'online' and d.refunded_cents < d.amount_cents))::int as count
           from donations d`),
    query(`select p.slug, p.name, p.description, p.sort, p.goal_cents, p.owner_name,
                  coalesce(sum(${NET}), 0)::int as total_cents,
                  (count(d.id) filter (where d.source = 'online' and d.refunded_cents < d.amount_cents))::int as count
           from projects p left join donations d on d.project_slug = p.slug
           where p.active
           group by p.slug order by p.sort, p.name`),
    query(
      `select d.name, d.message, d.amount_cents, d.hide_amount, p.name as project, d.created_at
       from donations d left join projects p on p.slug = d.project_slug
       where d.source = 'online' and not d.hidden and d.refunded_cents = 0
         and ($1::text is null or d.project_slug = $1)
       order by d.created_at desc limit 500`, // ponytail: de muur toont max. 500 giften; daarna paginering
      [projectSlug],
    ),
    // Top 10: alleen giften waarvan de gever het bedrag wil tonen.
    query(
      `select d.name, d.message, d.amount_cents, p.name as project
       from donations d left join projects p on p.slug = d.project_slug
       where d.source = 'online' and not d.hidden and not d.hide_amount and d.refunded_cents = 0
         and ($1::text is null or d.project_slug = $1)
       order by d.amount_cents desc, d.created_at limit 10`,
      [projectSlug],
    ),
  ]);
  return {
    totalCents: totals.total_cents,
    count: totals.count,
    projects: projects.map((p) => ({
      slug: p.slug,
      name: p.name,
      description: p.description,
      goalCents: p.goal_cents,
      ownerName: p.owner_name,
      totalCents: p.total_cents,
      count: p.count,
    })),
    recent: recent.map((r) => ({
      name: r.name,
      message: r.message,
      amountCents: r.hide_amount ? null : r.amount_cents,
      project: r.project,
      createdAt: r.created_at,
    })),
    top: top.map((r) => ({ name: r.name, message: r.message, amountCents: r.amount_cents, project: r.project })),
  };
}

/* ---------- verzoeknummers ---------- */

const SONGS = `from donations where project_slug = '${SONG_PROJECT}' and source = 'online'
  and message is not null and not hidden and refunded_cents = 0`;

/** Wie het meeste geeft, staat bovenaan; bij gelijke bedragen gaat wie eerst gaf voor. */
export const SONG_QUEUE_SQL = `select id, name, message, amount_cents, hide_amount, created_at, (count(*) over ())::int as waiting
  ${SONGS} and played_at is null order by amount_cents desc, created_at, id limit $1`;
export const SONGS_PLAYED_SQL = `select id, name, message ${SONGS} and played_at is not null order by played_at desc limit 5`;

/** Voor het LED-scherm (publiek): de top 5, zonder id's of e-mailadressen. */
export async function songQueue(limit = 5) {
  const [rows, totals] = await Promise.all([query(SONG_QUEUE_SQL, [limit]), donationTotals()]);
  return {
    goalCents: GOAL_CENTS,
    totalCents: totals.totalCents,
    waiting: rows[0]?.waiting ?? 0,
    queue: rows.map((r) => ({ name: r.name, song: r.message, amountCents: r.hide_amount ? null : r.amount_cents, createdAt: r.created_at })),
  };
}

/** Voor de DJ (achter de beheerlogin): de hele wachtrij en de laatste vijf gedraaide nummers, met id. */
export async function songsForDj() {
  const [queue, played] = await Promise.all([query(SONG_QUEUE_SQL, [200]), query(SONGS_PLAYED_SQL)]);
  return {
    queue: queue.map((r) => ({ id: r.id, name: r.name, song: r.message, amountCents: r.amount_cents, createdAt: r.created_at })),
    played: played.map((r) => ({ id: r.id, name: r.name, song: r.message })),
  };
}

export async function setSongPlayed(id, played) {
  const rows = await query(
    `update donations set played_at = case when $2 then now() end where id = $1 and project_slug = '${SONG_PROJECT}' returning id`,
    [id, Boolean(played)],
  );
  return rows.length > 0;
}

export async function donationsForEmail(email) {
  return query(
    `select d.id, d.amount_cents, d.refunded_cents, d.name, d.message, d.created_at, p.name as project, p.slug
     from donations d left join projects p on p.slug = d.project_slug
     where d.email = $1 order by d.created_at desc`,
    [normalizeEmail(email)],
  );
}

export async function donationTotals() {
  const [row] = await query(`select coalesce(sum(${NET}), 0)::int as total_cents,
       coalesce(sum(${NET}) filter (where d.source = 'online'), 0)::int as online_cents,
       coalesce(sum(${NET}) filter (where d.source = 'kassa'), 0)::int as kassa_cents,
       coalesce(sum(${NET}) filter (where d.source = 'ticket'), 0)::int as ticket_cents,
       (count(*) filter (where d.source = 'online'))::int as online_count,
       coalesce(sum(d.refunded_cents), 0)::int as refunded_cents
     from donations d`);
  return {
    totalCents: row.total_cents,
    onlineCents: row.online_cents,
    kassaCents: row.kassa_cents,
    ticketCents: row.ticket_cents,
    onlineCount: row.online_count,
    refundedCents: row.refunded_cents,
    goalCents: GOAL_CENTS,
  };
}

export async function listDonations({ limit = 2000, projectSlug = null, source = null } = {}) {
  const rows = await query(
    `select id, project_slug, amount_cents, refunded_cents, name, message, email, source, hidden, hide_amount, created_at
     from donations
     where ($1::text is null or project_slug = $1) and ($2::text is null or source = $2)
     order by created_at desc limit $3`,
    [projectSlug, source, limit],
  );
  return rows.map((d) => ({
    id: d.id,
    project: d.project_slug,
    amountCents: d.amount_cents,
    refundedCents: d.refunded_cents,
    name: d.name,
    message: d.message,
    email: d.email,
    source: d.source,
    hidden: d.hidden,
    hideAmount: d.hide_amount,
    createdAt: d.created_at,
  }));
}
