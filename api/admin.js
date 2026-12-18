import { isAdmin, isDj, isJsonRequest, unauthorized } from './_lib/auth.js';
import { listPartners, programDays } from './_lib/content.js';
import { listRegistrations } from './_lib/forms.js';
import { listDonations, songsForDj } from './_lib/gifts.js';
import { json, readJson, siteUrl } from './_lib/http.js';
import { TOOLS } from './_lib/mcp.js';
import { listPosts, listSubscribers } from './_lib/newsletter.js';
import * as op from './_lib/operations.js';
import { listProjects } from './_lib/projects.js';
import { adminShifts } from './_lib/shifts.js';

/** GET /api/admin → alles voor het beheer. */
export async function GET(req) {
  if (!(await isAdmin(req))) return unauthorized();
  const [projects, donations, registrations, program, posts, partners, shifts, subscribers, overview] = await Promise.all([
    listProjects(),
    listDonations(),
    listRegistrations(),
    programDays(),
    listPosts(),
    listPartners({ activeOnly: false }),
    adminShifts(),
    listSubscribers(),
    op.overview(),
  ]);
  return json({
    ...overview.totals,
    projects,
    donations,
    registrations,
    program,
    posts,
    partners,
    shifts,
    subscribers,
    subscriberCounts: overview.subscribers,
    users: overview.users,
    mailWaiting: overview.mailWaiting,
    config: overview.config,
    mcpTools: TOOLS.map(({ name, title, description }) => ({ name, title, description })),
  });
}

const ACTIONS = {
  kassa: (b) => op.addCash({ label: b.label, amountCents: Number(b.amountCents), project: b.project }),
  'delete-kassa': op.deleteCash,
  'hide-donation': op.hideDonation,
  songs: () => songsForDj(), // wachtrij voor /dj
  'song-played': op.songPlayedOp,
  project: op.saveProjectOp,
  'approve-actie': (b, site) => op.approveActionOp(b, site),
  status: (b, site) => op.setStatusOp(b, site),
  'program-item': op.saveProgramItemOp,
  'program-item-delete': op.deleteProgramItemOp,
  'program-day': op.saveProgramDayOp,
  post: op.savePostOp,
  'post-delete': op.deletePostOp,
  'post-send': (b, site) => op.sendPostOp(b, site),
  partner: op.savePartnerOp,
  'partner-delete': op.deletePartnerOp,
  shift: op.saveShiftOp,
  'shift-delete': op.deleteShiftOp,
  'signup-status': op.setSignupStatusOp,
  'test-mail': (_b, site) => op.testMail(site),
  'flush-mail': () => op.flushMails(),
};

/** Het enige wat het DJ-wachtwoord (DJ_PASSWORD) mag. */
const DJ_ACTIONS = ['songs', 'song-played', 'hide-donation'];

/** POST /api/admin { action, ... } */
export async function POST(req) {
  const admin = await isAdmin(req);
  if (!admin && !isDj(req)) return unauthorized();
  if (!isJsonRequest(req)) return json({ error: 'Verwacht JSON.' }, 415);
  const body = (await readJson(req)) ?? {};
  if (!admin && !DJ_ACTIONS.includes(body.action)) return unauthorized();
  const handler = ACTIONS[body.action];
  if (!handler) return json({ error: 'Onbekende actie.' }, 400);
  const result = await handler(body, siteUrl(req));
  return result.error ? json({ error: result.error }, result.status ?? 400) : json(result);
}
