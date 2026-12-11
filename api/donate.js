import { currentUser } from './_lib/accounts.js';
import { getStripe, parseDonation, processPaidSession } from './_lib/gifts.js';
import { clientIp, json, readJson, siteUrl } from './_lib/http.js';
import { activeProjectSlugs } from './_lib/projects.js';
import { allow } from './_lib/throttle.js';

/**
 * POST /api/donate → maakt een Stripe Checkout-sessie en geeft de betaal-URL terug.
 * De gift komt pas in de database als hij echt betaald is (webhook of bedankpagina).
 */
export async function POST(req) {
  const stripe = getStripe();
  if (!stripe) return json({ error: 'Online doneren staat nog niet open. Probeer het binnenkort opnieuw.' }, 503);
  if (!(await allow(`donate:${clientIp(req)}`, 30, 600))) return json({ error: 'Even rustig aan: probeer het over een paar minuten opnieuw.' }, 429);

  const body = await readJson(req);
  const projects = await activeProjectSlugs();
  const gift = parseDonation(body, projects.map((p) => p.slug));
  if (gift.error) return json({ error: gift.error }, 400);

  const project = projects.find((p) => p.slug === gift.projectSlug);
  const user = await currentUser(req).catch(() => null);
  const site = siteUrl(req);
  const back = gift.projectSlug === 'warme-pot' ? `${site}/#doneer` : `${site}/actie/${gift.projectSlug}`;
  const metadata = {
    project: gift.projectSlug,
    name: gift.name,
    message: gift.message,
    hide_amount: gift.hideAmount ? '1' : '0',
    newsletter: gift.newsletter ? '1' : '0',
  };
  const lineItems = [
    {
      quantity: 1,
      price_data: {
        currency: 'eur',
        unit_amount: gift.amountCents,
        product_data: { name: `Gift voor ${project.name}`, description: 'Een Beestig Warme Winter, voor Gentse dak- en thuislozen' },
      },
    },
  ];

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      submit_type: 'donate',
      locale: 'nl',
      line_items: lineItems,
      customer_email: user?.email,
      metadata,
      payment_intent_data: { description: `Een Beestig Warme Winter: ${project.name}`, metadata },
      custom_text: {
        submit: { message: 'Alles gaat naar Gent Samen Solidair, Reno vzw en Hospitality Hotel. Bedankt!' },
      },
      success_url: `${site}/bedankt?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: back,
    });
    return json({ url: session.url });
  } catch (error) {
    console.error('[donate]', error);
    return json({ error: 'De betaalpagina kon niet geopend worden. Probeer het opnieuw.' }, 502);
  }
}

/**
 * GET /api/donate?session_id=cs_... → status van een gift, voor de bedankpagina.
 * Is de betaling rond, dan verwerken we ze meteen (ook als de webhook nog niet kwam).
 */
export async function GET(req) {
  const stripe = getStripe();
  const sessionId = new URL(req.url).searchParams.get('session_id') ?? '';
  if (!stripe || !/^cs_[A-Za-z0-9_]{10,200}$/.test(sessionId)) return json({ status: 'unknown' }, 400);

  let session;
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId);
  } catch {
    return json({ status: 'unknown' }, 404);
  }
  const gift = await processPaidSession(session, siteUrl(req));
  if (gift) return json({ status: 'paid', ...gift });
  // Bancontact en co. kunnen even "processing" blijven; de webhook rondt dan later af.
  return json({ status: session.status === 'complete' ? 'processing' : 'open' });
}
