import { query } from './db.js';
import { FORMS, getRegistration } from './forms.js';
import { getStripe, recordDonation } from './gifts.js';
import { sendMail, ticketPaid } from './mail.js';

/*
 * Automatische betaallink voor de quiz en de bingo (all-in).
 *
 * De link in de mail en na het inschrijven gaat naar onze eigen site (/api/register?betaal=<id>),
 * niet rechtstreeks naar Stripe. Zo vervalt hij nooit: pas bij een klik maken we een verse
 * betaalpagina. Na betaling (webhook) staat de inschrijving op "bevestigd" en telt het bedrag
 * mee op de teller (bron "ticket": niet op de warme muur, wel in het totaal).
 */

export const TICKET_PROJECT = 'warme-pot';
export const QUIZ_CENTS = 3000; // per ploeg
export const BINGO_ALL_IN_CENTS = 2500; // per persoon

/** Wat moet deze inschrijving online betalen? Null = niets (bv. bingo per ronde, ter plaatse). */
export function ticketPrice(kind, data) {
  if (kind === 'quiz') return { cents: QUIZ_CENTS, label: 'Quizmas: inschrijving per ploeg', quantity: 1 };
  if (kind === 'bingo' && /^All-in/i.test(String(data?.ticket ?? ''))) {
    const people = Math.max(1, Math.min(8, Number(data.people) || 1));
    return { cents: BINGO_ALL_IN_CENTS * people, label: 'Xmas Bingo: all-in (10 rondes) per persoon', quantity: people };
  }
  return null;
}

export const payLink = (site, id) => `${site}/api/register?betaal=${encodeURIComponent(id)}`;

/**
 * Betaallink voor een nieuwe inschrijving, alleen als online betalen kan.
 * Staat er een Ticketbalie-link in forms.js (TICKET_LINKS), dan gaat die voor: dan betaalt men
 * daar en maakt de site zelf geen betaling aan (en zet ze de inschrijving dus ook niet vanzelf op "bevestigd").
 */
export function payLinkFor(kind, data, id, site) {
  const price = ticketPrice(kind, data);
  if (!price) return null;
  const ticketbalie = FORMS[kind]?.ticketUrl;
  if (ticketbalie) return { url: ticketbalie, cents: price.cents, ticketbalie: true };
  return getStripe() ? { url: payLink(site, id), cents: price.cents } : null;
}

const ID = /^[A-Za-z0-9_-]{6,80}$/;

/**
 * Klik op de betaallink: { redirect } naar Stripe, of naar /betaald met de reden waarom niet.
 */
export async function startTicketPayment(id, site) {
  const done = (reason) => ({ redirect: `${site}/betaald?${reason}` });
  if (!ID.test(id)) return done('fout=link');
  const reg = await getRegistration(id);
  if (!reg) return done('fout=link');
  if (reg.status === 'geannuleerd') return done('fout=geannuleerd');
  if (reg.data?.paid_cents) return done('al=1');
  // Betalen zet de inschrijving op "bevestigd": van de wachtlijst mag alleen de organisatie je halen.
  if (reg.status === 'wachtlijst') return done('fout=wachtlijst');
  const price = ticketPrice(reg.kind, reg.data);
  if (!price) return done('fout=niets');
  // Kwam er intussen een Ticketbalie-link bij? Dan stuurt ook een oude betaallink daarheen.
  const ticketbalie = FORMS[reg.kind]?.ticketUrl;
  if (ticketbalie) return { redirect: ticketbalie };
  const stripe = getStripe();
  if (!stripe) return done('fout=dicht');

  const title = FORMS[reg.kind]?.title ?? 'Een Beestig Warme Winter';
  const metadata = { ticket: reg.id, kind: reg.kind };
  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      locale: 'nl',
      customer_email: reg.email ?? undefined,
      client_reference_id: reg.id,
      line_items: [
        {
          quantity: price.quantity,
          price_data: {
            currency: 'eur',
            unit_amount: price.cents / price.quantity,
            product_data: { name: price.label, description: `${title} · Een Beestig Warme Winter, voor Gentse dak- en thuislozen` },
          },
        },
      ],
      metadata,
      payment_intent_data: { description: `Een Beestig Warme Winter: ${title}`, metadata },
      custom_text: { submit: { message: 'Alles gaat naar Gent Samen Solidair, Reno vzw en Hospitality Hotel. Bedankt!' } },
      success_url: `${site}/betaald?ok=1`,
      cancel_url: `${site}/programma`,
    });
    return { redirect: session.url };
  } catch (error) {
    console.error('[ticket]', error);
    return done('fout=stripe');
  }
}

/**
 * Betaalde ticketsessie (webhook): bedrag op de teller, inschrijving bevestigd, mail.
 * Idempotent, en elke stap apart: liep het vorige keer mis na het bewaren van het bedrag, dan
 * bevestigt de volgende poging van Stripe de inschrijving alsnog. Null voor sessies die geen ticket zijn.
 */
export async function processTicketSession(session, site) {
  const id = session.metadata?.ticket;
  if (session.payment_status !== 'paid' || !id) return null;
  const reg = await getRegistration(id);
  const title = FORMS[reg?.kind ?? session.metadata.kind]?.title ?? 'Ticket';
  await recordDonation({
    id: session.id,
    projectSlug: TICKET_PROJECT,
    amountCents: session.amount_total,
    name: `Ticket ${title}`,
    source: 'ticket',
    paymentIntent: typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null,
  });
  if (reg) {
    const confirmed = await query(
      `update registrations set status = 'bevestigd', data = data || $2::jsonb where id = $1 and data->>'paid_cents' is null returning id`,
      [reg.id, JSON.stringify({ paid_cents: session.amount_total, paid_at: new Date().toISOString() })],
    );
    if (confirmed.length && reg.email) await sendMail({ to: reg.email, ...ticketPaid({ kind: reg.kind, data: reg.data, amountCents: session.amount_total, site }) });
  }
  return { ticket: id, amountCents: session.amount_total };
}
