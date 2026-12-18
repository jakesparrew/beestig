import { countUsers } from './accounts.js';
import {
  deletePartner,
  deleteProgramItem,
  parsePartner,
  parseProgramItem,
  savePartner,
  saveProgramDay,
  saveProgramItem,
} from './content.js';
import { FORMS, getRegistration, listRegistrations, registrationCounts, setRegistrationStatus, STATUSES } from './forms.js';
import { addCashEntry, deleteCashEntry, donationTotals, getStripe, setDonationHidden, setSongPlayed } from './gifts.js';
import { flushOutbox, mailConfigured, registrationApproved, sendMail, waitingMails } from './mail.js';
import { deletePost, parsePost, savePost, sendPost, subscriberCounts } from './newsletter.js';
import { approveAction, createProject, getProject, parseProjectFields, updateProject } from './projects.js';
import { deleteShift, parseShift, saveShift, setSignupStatus, SIGNUP_STATUSES } from './shifts.js';
import { clean, eurosToCents } from './util.js';

/*
 * Alle beheerhandelingen op één plek. Het beheerscherm (/api/admin) en de MCP-server
 * (/api/mcp, voor Claude) roepen exact dezelfde functies aan. Elke functie geeft
 * { ok: true, ... } of { error, status } terug.
 */

const fail = (error, status = 400) => ({ error, status });

export function config() {
  const key = process.env.STRIPE_SECRET_KEY ?? '';
  return {
    stripe: Boolean(key),
    stripeMode: key.startsWith('sk_live') ? 'live' : key ? 'test' : null,
    webhook: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
    mail: mailConfigured(),
    notifyEmail: process.env.NOTIFY_EMAIL || null,
    siteUrl: process.env.SITE_URL || null,
    accounts: (process.env.SESSION_SECRET ?? '').length >= 16,
    mcp: (process.env.MCP_TOKEN ?? '').length >= 24,
  };
}

export async function overview() {
  const [totals, registrations, subscribers, users, pending, mailWaiting] = await Promise.all([
    donationTotals(),
    registrationCounts(),
    subscriberCounts(),
    countUsers(),
    listRegistrations({ kind: 'actie', status: 'nieuw' }),
    waitingMails(),
  ]);
  return {
    ok: true,
    totals: { ...totals, percent: Math.round((totals.totalCents / totals.goalCents) * 1000) / 10 },
    registrations,
    pendingActions: pending.map((r) => ({ id: r.id, title: r.data.title, by: r.name, email: r.email, description: r.data.description })),
    subscribers,
    users,
    mailWaiting,
    config: config(),
  };
}

/** Wachtende mails versturen (bv. meteen nadat Resend ingesteld is). */
export async function flushMails() {
  if (!mailConfigured()) return fail('Mail is nog niet ingesteld (RESEND_API_KEY en MAIL_FROM). De mails blijven veilig wachten.');
  return { ok: true, ...(await flushOutbox()) };
}

export async function addCash({ label, amountEur, amountCents, project = 'warme-pot' }) {
  const text = clean(label, 80);
  const cents = amountCents ?? eurosToCents(amountEur);
  if (!text) return fail('Geef een omschrijving, bv. "Bar 5% vrijdag".');
  if (!Number.isInteger(cents) || cents < 1 || cents > 10_000_000) return fail('Ongeldig bedrag.');
  if (!(await getProject(String(project)))) return fail('Onbekende actie.');
  const id = await addCashEntry({ label: text, amountCents: cents, projectSlug: String(project) });
  return { ok: true, id };
}

export async function deleteCash({ id }) {
  return (await deleteCashEntry(String(id ?? ''))) ? { ok: true } : fail('Niet gevonden (online giften kan je niet wissen; terugbetalen gaat via Stripe).', 404);
}

export async function hideDonation({ id, hidden = true }) {
  return (await setDonationHidden(String(id ?? ''), hidden)) ? { ok: true } : fail('Gift niet gevonden.', 404);
}

export async function songPlayedOp({ id, played = true }) {
  return (await setSongPlayed(String(id ?? ''), played)) ? { ok: true } : fail('Verzoekje niet gevonden.', 404);
}

export async function saveProjectOp(body) {
  const parsed = parseProjectFields(body, { partial: Boolean(body.slug) });
  if (parsed.error) return fail(parsed.error);
  if (body.slug) {
    return (await updateProject(String(body.slug), parsed.fields)) ? { ok: true, slug: body.slug } : fail('Actie niet gevonden.', 404);
  }
  const slug = await createProject(parsed.fields);
  return slug ? { ok: true, slug } : fail('Er bestaat al een actie met die naam.', 409);
}

export async function approveActionOp({ registrationId }, site) {
  const result = await approveAction(String(registrationId ?? ''), site);
  return result.error ? fail(result.error, result.status) : { ok: true, ...result };
}

export async function setStatusOp({ id, status }, site = process.env.SITE_URL ?? '') {
  if (!STATUSES.includes(status)) return fail(`Status moet een van deze zijn: ${STATUSES.join(', ')}.`);
  const before = await getRegistration(String(id ?? ''));
  if (!before || !(await setRegistrationStatus(before.id, status))) return fail('Inschrijving niet gevonden.', 404);
  // Kerstbrunch: pas na goedkeuring is de inschrijving definitief. Dan krijgt de buur een mail.
  const approvedNow = FORMS[before.kind]?.approval && status === 'bevestigd' && before.status !== 'bevestigd';
  if (approvedNow && before.email) {
    await sendMail({ to: before.email, ...registrationApproved({ kind: before.kind, data: before.data, site }) });
  }
  return { ok: true, mailed: Boolean(approvedNow && before.email) };
}

export async function saveProgramItemOp(body) {
  const parsed = parseProgramItem(body);
  if (parsed.error) return fail(parsed.error);
  const id = await saveProgramItem(body.id ? String(body.id) : null, parsed.item);
  return id ? { ok: true, id } : fail('Onderdeel niet gevonden.', 404);
}

export async function deleteProgramItemOp({ id }) {
  return (await deleteProgramItem(String(id ?? ''))) ? { ok: true } : fail('Onderdeel niet gevonden.', 404);
}

export async function saveProgramDayOp(body) {
  return (await saveProgramDay(body.day, body)) ? { ok: true } : fail('Geef een geldige dag (JJJJ-MM-DD) en een titel.');
}

export async function savePostOp(body) {
  const parsed = parsePost(body);
  if (parsed.error) return fail(parsed.error);
  const id = await savePost(body.id ? String(body.id) : null, parsed.post);
  return id ? { ok: true, id } : fail('Bericht niet gevonden.', 404);
}

export async function deletePostOp({ id }) {
  return (await deletePost(String(id ?? ''))) ? { ok: true } : fail('Bericht niet gevonden.', 404);
}

export async function sendPostOp({ id, test = false, again = false }, site) {
  if (!mailConfigured()) return fail('Mail is nog niet ingesteld (RESEND_API_KEY en MAIL_FROM).');
  if (test && !process.env.NOTIFY_EMAIL) return fail('Geen testadres: zet NOTIFY_EMAIL.');
  const result = await sendPost(String(id ?? ''), site, { testTo: test ? process.env.NOTIFY_EMAIL : null, again });
  return result.error ? fail(result.error, result.status) : { ok: true, ...result };
}

export async function savePartnerOp(body) {
  const parsed = parsePartner(body);
  if (parsed.error) return fail(parsed.error);
  const id = await savePartner(body.id ? String(body.id) : null, parsed.partner);
  return id ? { ok: true, id } : fail('Partner niet gevonden.', 404);
}

export async function deletePartnerOp({ id }) {
  return (await deletePartner(String(id ?? ''))) ? { ok: true } : fail('Partner niet gevonden.', 404);
}

export async function saveShiftOp(body) {
  const parsed = parseShift(body);
  if (parsed.error) return fail(parsed.error);
  const id = await saveShift(body.id ? String(body.id) : null, parsed.shift);
  return id ? { ok: true, id } : fail('Shift niet gevonden.', 404);
}

export async function deleteShiftOp({ id }) {
  return (await deleteShift(String(id ?? ''))) ? { ok: true } : fail('Shift niet gevonden.', 404);
}

export async function setSignupStatusOp({ id, status }) {
  if (!SIGNUP_STATUSES.includes(status)) return fail(`Status moet een van deze zijn: ${SIGNUP_STATUSES.join(', ')}.`);
  return (await setSignupStatus(String(id ?? ''), status)) ? { ok: true } : fail('Inschrijving niet gevonden.', 404);
}

export async function testMail(site) {
  const to = process.env.NOTIFY_EMAIL;
  if (!mailConfigured() || !to) return fail('Mail is nog niet ingesteld (RESEND_API_KEY, MAIL_FROM en NOTIFY_EMAIL).');
  const ok = await sendMail({ to, subject: '[Beestig] Testmail', text: `Als je dit leest, werken de mails van de site.\n\nBeheer: ${site}/admin` }, { queue: false });
  return ok ? { ok: true, to } : fail('Versturen mislukt, kijk de logs na in Vercel.', 502);
}

export const stripeReady = () => Boolean(getStripe());
