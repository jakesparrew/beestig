import { GOAL_CENTS, getStripe, songQueue, summary } from './_lib/gifts.js';
import { json } from './_lib/http.js';
import { mailConfigured } from './_lib/mail.js';

/**
 * GET /api/donations[?voor=slug] → teller, totalen per actie en de warme muur.
 * GET /api/donations?verzoekjes=1 → de top 5 van de verzoeknummers en het totaal, voor /verzoekjes.
 */
export async function GET(req) {
  const params = new URL(req.url).searchParams;
  if (params.has('verzoekjes')) {
    // Kort in de cache: wat de DJ draait of verbergt, moet snel van het scherm.
    return json(await songQueue(), 200, { 'cache-control': 'public, max-age=0, must-revalidate', 'vercel-cdn-cache-control': 'max-age=3' });
  }
  const voor = params.get('voor');
  const data = await summary(voor || null);
  // Browser: altijd vers (live teller). Vercel-CDN: max. 10 s oud, zodat duizend bezoekers geen duizend queries zijn.
  return json({ goalCents: GOAL_CENTS, donationsOpen: Boolean(getStripe()), mailOn: mailConfigured(), ...data }, 200, {
    'cache-control': 'public, max-age=0, must-revalidate',
    'vercel-cdn-cache-control': 'max-age=10, stale-while-revalidate=20',
  });
}
