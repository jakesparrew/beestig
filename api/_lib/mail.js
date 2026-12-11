import { query } from './db.js';
import { describe, FORMS } from './forms.js';
import { euro, newId } from './util.js';

/*
 * Mails via Resend (https://resend.com). Zonder RESEND_API_KEY en MAIL_FROM wordt er
 * niets verstuurd en werkt de rest gewoon. Een mislukte mail breekt nooit een gift of
 * inschrijving: we loggen de fout en gaan verder.
 */

const SIGNATURE = 'Warme groeten,\nCafé Copain, BarBroos, CLAW, Café Guido en de Dekenij Beestig';
const FOOTER = 'Een Beestig Warme Winter · Oude Beestenmarkt, Gent · vr 18 t.e.m. di 22 december 2026';
const CAUSES = 'Gent Samen Solidair, Reno vzw en Hospitality Hotel';
const RESEND = 'https://api.resend.com';

export const mailConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/*
 * Platte tekst → HTML-mail in de stijl van de site: rode achtergrond, witte kaart met
 * zwarte rand en harde schaduw, ronde titel en gele accenten. Alles inline en in tabellen,
 * zodat het ook in Outlook en Gmail goed oogt. Links worden klikbaar; `button` zet één
 * grote knop onder de tekst (bv. de betaallink).
 */
const C = { red: '#e03247', redDark: '#b3182c', black: '#1d1d1b', yellow: '#edd64a', paper: '#fffdf6', muted: '#3f3b38' };
const SERIF = "'Fraunces','Cooper Black',Georgia,'Times New Roman',serif";
const SANS = "Arial,Helvetica,sans-serif";

export function toHtml(text, { footerHtml = '', button = null } = {}) {
  const blocks = String(text).split(/\n{2,}/);
  // De knop komt net onder de alinea met dezelfde link (bv. "Betaal hier…"), anders onderaan.
  const at = button?.url ? blocks.findIndex((block) => block.includes(button.url)) : -1;
  const body = blocks
    .map((block, i) => {
      const html = escapeHtml(block)
        .replace(/https?:\/\/[^\s<]+/g, (url) => `<a href="${url}" style="color:${C.redDark};font-weight:bold;text-decoration:underline;word-break:break-all">${url}</a>`)
        .replace(/\n/g, '<br>');
      return `<p style="margin:0 0 16px">${html}</p>${i === at ? '%%KNOP%%' : ''}`;
    })
    .join('');
  const knop = button?.url
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 20px"><tr><td style="background:${C.yellow};border:3px solid ${C.black};border-radius:999px;box-shadow:4px 4px 0 ${C.black}">
<a href="${escapeHtml(button.url)}" style="display:inline-block;padding:13px 26px;font-family:${SANS};font-size:17px;font-weight:bold;color:${C.black};text-decoration:none">${escapeHtml(button.label || 'Open de link')} &rarr;</a></td></tr></table>`
    : '';
  return `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:${C.red}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.red}"><tr><td align="center" style="padding:28px 14px 36px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px">
<tr><td style="padding:0 6px 16px;font-family:${SERIF};font-size:30px;line-height:1.05;font-weight:900;color:#ffffff">Een <span style="color:${C.yellow}">Beestig</span> Warme Winter</td></tr>
<tr><td style="background:${C.paper};border:4px solid ${C.black};border-radius:22px;box-shadow:6px 6px 0 ${C.black};padding:26px 24px 10px;font-family:${SANS};font-size:16px;line-height:1.55;color:${C.black}">
<div style="display:inline-block;background:${C.yellow};border:2px solid ${C.black};border-radius:999px;padding:3px 12px;margin:0 0 18px;font-family:${SANS};font-size:12px;font-weight:bold;letter-spacing:0.06em;text-transform:uppercase">18 &ndash; 22 december &middot; Oude Beestenmarkt</div>
${at >= 0 ? body.replace('%%KNOP%%', knop) : body + knop}</td></tr>
<tr><td style="padding:18px 6px 0;font-family:${SANS};font-size:12px;line-height:1.5;color:#ffffff">${escapeHtml(FOOTER)}${footerHtml}</td></tr>
</table></td></tr></table></body></html>`;
}

function payload({ to, subject, text, replyTo, headers, footerHtml, button }) {
  return {
    from: process.env.MAIL_FROM,
    to: [to],
    subject,
    text: `${text}\n\n--\n${FOOTER}`,
    html: toHtml(text, { footerHtml, button }),
    reply_to: replyTo || process.env.MAIL_REPLY_TO || undefined,
    headers,
  };
}

/** Eén mail naar Resend. Null als het lukte, anders de fout. id = Idempotency-Key (geen dubbele mails). */
async function deliver(message, id) {
  try {
    const res = await fetch(`${RESEND}/emails`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'content-type': 'application/json',
        ...(id ? { 'idempotency-key': id } : {}),
      },
      body: JSON.stringify(payload(message)),
    });
    if (res.ok) return null;
    const error = `${res.status} ${(await res.text()).slice(0, 300)}`;
    console.error('[mail]', error);
    return error;
  } catch (error) {
    console.error('[mail]', error);
    return String(error?.message ?? error).slice(0, 300);
  }
}

/**
 * Verstuurt een mail. Lukt dat niet (Resend nog niet ingesteld of even weg), dan komt ze in de
 * wachtrij en vertrekt ze later via flushOutbox (beheer, Claude of de nachtelijke cron), zodat
 * geen bevestiging verloren gaat. queue: false voor mails die later geen zin meer hebben
 * (inloglinks, testmails). Geeft true als de mail nu meteen vertrokken is.
 */
export async function sendMail(message, { queue = true } = {}) {
  if (!message.to) return false;
  const error = mailConfigured() ? await deliver(message) : 'Resend is nog niet ingesteld';
  if (!error) return true;
  if (queue) {
    // Een mislukte wachtrij mag een gift of inschrijving nooit breken.
    await query('insert into mail_outbox (id, message, last_error) values ($1, $2::jsonb, $3)', [newId(), JSON.stringify(message), error]).catch(
      (e) => console.error('[mail outbox]', e),
    );
  }
  return false;
}

const MAX_ATTEMPTS = 5;

export async function waitingMails() {
  const [row] = await query(`select count(*)::int as n from mail_outbox where sent_at is null and attempts < ${MAX_ATTEMPTS}`);
  return row.n;
}

/**
 * Verstuurt wachtende mails, oudste eerst. Na 5 mislukte pogingen geven we een mail op.
 * ponytail: één voor één met een korte pauze (Resend: 2 per seconde), max 25 per keer; bij
 * een grote achterstand druk je in /admin gewoon opnieuw.
 */
export async function flushOutbox(limit = 25) {
  if (!mailConfigured()) return { sent: 0, waiting: await waitingMails() };
  const rows = await query(
    `select id, message from mail_outbox where sent_at is null and attempts < ${MAX_ATTEMPTS} order by created_at limit $1`,
    [limit],
  );
  let sent = 0;
  for (const [i, row] of rows.entries()) {
    if (i) await new Promise((resolve) => setTimeout(resolve, 550));
    const error = await deliver(row.message, row.id);
    if (error) await query('update mail_outbox set attempts = attempts + 1, last_error = $2 where id = $1', [row.id, error]);
    else {
      sent += 1;
      await query('update mail_outbox set sent_at = now(), last_error = null where id = $1', [row.id]);
    }
  }
  return { sent, waiting: await waitingMails() };
}

/** Veel mails tegelijk (nieuwsbrief): per 100 via de batch-API. Geeft het aantal verstuurde terug. */
export async function sendBatch(messages) {
  if (!mailConfigured()) return 0;
  let sent = 0;
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100).map(payload);
    try {
      const res = await fetch(`${RESEND}/emails/batch`, {
        method: 'POST',
        headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify(chunk),
      });
      if (res.ok) sent += chunk.length;
      else console.error('[mail batch]', res.status, await res.text());
    } catch (error) {
      console.error('[mail batch]', error);
    }
  }
  return sent;
}

/* ---------- de mails zelf ---------- */

export function donationThanks({ name, amountCents, projectName, projectSlug, site, receiptUrl = null }) {
  const share = projectSlug === 'warme-pot' ? `${site}/#doneer` : `${site}/actie/${projectSlug}`;
  return {
    subject: 'Bedankt voor je gift, dat is beestig warm!',
    button: { label: 'Volg de teller', url: `${site}/#doneer` },
    text: `Dag ${name || 'warme gever'},

Bedankt! Je gift van ${euro(amountCents)} voor "${projectName}" is goed aangekomen.

Wat gebeurt er met je geld?
Alles wat we inzamelen gaat naar drie Gentse organisaties die dak- en thuislozen helpen: ${CAUSES}. Bij de laatste telling in Gent hadden 2.490 mensen geen vaste, veilige plek om te wonen, en ongeveer 1 op de 6 van hen was tussen 16 en 25 jaar. Eind januari 2027 maken we bekend hoeveel naar welke organisatie gaat.

Volg de teller: ${site}/#doneer
Zelf je vrienden warm maken? Deel deze link: ${share}

Kom ook langs! Van vrijdag 18 tot en met dinsdag 22 december staat onze verwarmde kerstserre op de Oude Beestenmarkt in Gent, met elke dag een ander programma: ${site}/#programma

${SIGNATURE}

${receiptUrl ? `Je betaalbewijs (om af te drukken of als PDF te bewaren, bijvoorbeeld voor je boekhouding): ${receiptUrl}\n\n` : ''}Deze mail en het betaalbewijs zijn geen fiscaal attest: een gift aan deze actie geeft geen belastingvermindering.`,
  };
}

export function registrationConfirmation({ kind, data, site, pay = null }) {
  const form = FORMS[kind];
  return {
    subject: `Ontvangen: ${form.title}`,
    button: pay ? { label: pay.ticketbalie ? 'Betaal via Ticketbalie' : `Betaal nu ${euro(pay.cents)}`, url: pay.url } : null,
    text: `Dag ${data.name || ''},

${form.confirmation}
${pay ? `\nBetaal hier ${euro(pay.cents)}, dan is je plaats zeker:\n${pay.url}\n\nDe link blijft werken: betaal gerust later via deze mail.\n` : ''}
Dit hebben we genoteerd:
${describe(kind, data)}

Klopt er iets niet, of wil je annuleren? Antwoord gewoon op deze mail.

Het volledige programma vind je op ${site}/#programma

${SIGNATURE}`,
  };
}

/** Kerstbrunch: de organisatie keurde de inschrijving goed (de buur woont in de buurt). */
export function registrationApproved({ kind, data, site }) {
  const form = FORMS[kind];
  return {
    subject: `Goedgekeurd: ${form.title}`,
    button: { label: 'Bekijk het programma', url: `${site}/programma` },
    text: `Dag ${data.name || ''},

${form.approvedText ?? `Goed nieuws: je inschrijving voor "${form.title}" is goedgekeurd.`}

Dit hebben we genoteerd:
${describe(kind, data)}

${kind === 'brunch' ? 'Kan je toch niet komen? Antwoord gewoon op deze mail, dan geven we je plaats aan een andere buur.' : 'Vragen of iets veranderd? Antwoord gewoon op deze mail.'}

Het volledige programma vind je op ${site}/programma

${SIGNATURE}`,
  };
}

export function registrationNotice({ kind, data, site, pay = null }) {
  const form = FORMS[kind];
  return {
    subject: `[Beestig] Nieuw: ${form.title} · ${data.name ?? ''}`,
    text: `Er is een nieuwe inschrijving binnengekomen: ${form.title}.

${describe(kind, data)}
${form.approval ? '\nNog goed te keuren: kijk na of dit adres in de buurt ligt. Zet de status in /admin op "bevestigd" om goed te keuren (de buur krijgt dan automatisch een mail), of op "afgehandeld" als het niet klopt.\n' : ''}${pay ? `\nTe betalen: ${euro(pay.cents)}. ${pay.ticketbalie ? 'De deelnemer kreeg de Ticketbalie-link. Kijk in Ticketbalie of er betaald is en zet de status hier dan op "bevestigd".' : 'De betaallink is automatisch meegestuurd. Na betaling staat de inschrijving vanzelf op "bevestigd" en telt het bedrag mee op de teller.'}\n` : form.price ? `\nPrijs: ${form.price}. Niets online te betalen voor deze inschrijving.\n` : ''}
Alle inschrijvingen: ${site}/admin`,
  };
}

/** Quiz of bingo: de betaling is binnen, de plaats is zeker. */
export function ticketPaid({ kind, data, amountCents, site }) {
  const form = FORMS[kind] ?? { title: 'je inschrijving' };
  return {
    subject: `Betaald: ${form.title}`,
    button: { label: 'Bekijk het programma', url: `${site}/programma` },
    text: `Dag ${data?.name || ''},

Bedankt! We kregen je betaling van ${euro(amountCents)} voor "${form.title}". Je plaats is zeker.

Dit hebben we genoteerd:
${describe(kind, data ?? {})}

Het hele bedrag gaat naar het goede doel en telt mee op de teller: ${site}/#doneer

Tot in de kerstserre op de Oude Beestenmarkt! Kan je toch niet komen? Antwoord gewoon op deze mail.

${SIGNATURE}`,
  };
}

export function actionOnline({ ownerName, projectName, slug, site }) {
  return {
    subject: `Je actie "${projectName}" staat online`,
    button: { label: 'Bekijk je actiepagina', url: `${site}/actie/${slug}` },
    text: `Dag ${ownerName || ''},

Goed nieuws: je actie "${projectName}" staat online! Dit is je eigen pagina, met een teller die meetelt:
${site}/actie/${slug}

Deel die link met je vrienden, familie, collega's of in je WhatsApp-groepen. Alles wat via jouw pagina binnenkomt, telt mee voor de € 15.000 voor Gentse dak- en thuislozen. Je krijgt een mailtje bij elke gift.

Je pagina aanpassen (uitleg, doelbedrag)? Log in met dit e-mailadres op ${site}/account

Haal je ook cash op? Breng het binnen in de kerstserre op de Oude Beestenmarkt (18 t.e.m. 22 december), dan tellen wij het mee voor jouw actie.

${SIGNATURE}`,
  };
}

export function actionDonation({ ownerName, projectName, slug, amountCents, donorName, message, site }) {
  return {
    subject: `Nieuwe gift voor "${projectName}": ${euro(amountCents)}`,
    text: `Dag ${ownerName || ''},

${donorName || 'Iemand'} gaf net ${euro(amountCents)} voor je actie "${projectName}".${message ? `\n\nBoodschap: "${message}"` : ''}

Bekijk je teller: ${site}/actie/${slug}

Bedankt dat je mee warmte deelt!

${SIGNATURE}`,
  };
}

export function loginLink({ link }) {
  return {
    subject: 'Je inloglink voor Een Beestig Warme Winter',
    button: { label: 'Inloggen', url: link },
    text: `Hallo!

Klik op deze link om in te loggen. Hij werkt één keer en is 20 minuten geldig:
${link}

Vroeg je dit niet aan? Dan mag je deze mail gewoon negeren.

${SIGNATURE}`,
  };
}

export function subscribeConfirm({ link }) {
  return {
    subject: 'Bevestig je inschrijving op de nieuwsbrief',
    button: { label: 'Ja, bevestig', url: link },
    text: `Hallo!

Nog één klik en je krijgt het nieuws van Een Beestig Warme Winter: het programma, de line-up, hoeveel we samen ophalen en waar het geld naartoe gaat.

Bevestig hier: ${link}

Vroeg je dit niet aan? Dan hoef je niets te doen: zonder bevestiging sturen we je niets.

${SIGNATURE}`,
  };
}

export function newsletterMail({ post, site, unsubscribeUrl }) {
  return {
    subject: post.title,
    text: `${post.title}

${post.body}

Meer op ${site}

${SIGNATURE}

Geen nieuws meer van ons? Schrijf je uit: ${unsubscribeUrl}`,
  };
}

export function shiftConfirmation({ name, shift, site }) {
  const day = new Date(`${shift.day}T12:00:00+01:00`).toLocaleDateString('nl-BE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Brussels' });
  return {
    subject: `Je shift: ${shift.role} op ${day}`,
    text: `Dag ${name},

Super dat je meehelpt! Je staat ingeschreven voor:

${shift.role}
${day}, van ${shift.starts} tot ${shift.ends}
Kerstserre op de Oude Beestenmarkt, Gent

Meld je bij aankomst aan de bar. Kan je toch niet? Annuleer via ${site}/account of antwoord op deze mail, dan zoeken we iemand anders.

${SIGNATURE}`,
  };
}
