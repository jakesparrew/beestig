import { readFileSync } from 'node:fs';
import { getProject } from './_lib/projects.js';

/*
 * GET /actie/<naam> (rewrite in vercel.json): public/actie.html met de titel en het
 * deelvoorbeeld van die actie erin, zodat WhatsApp en Facebook de naam van de actie tonen.
 * De rest van de pagina vult actie.js in de browser aan.
 */
const page = readFileSync(new URL('../public/actie.html', import.meta.url), 'utf8');

const attr = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function summary(project) {
  const text = String(project.description ?? '').split(/\n\s*\n/)[0].replace(/\s+/g, ' ').trim();
  if (!text) return `Een actie${project.owner_name ? ` van ${project.owner_name}` : ''} voor Gentse dak- en thuislozen. Elke euro blijft in Gent.`;
  return text.length > 160 ? `${text.slice(0, 157).trimEnd()}…` : text;
}

/** Vervangt de inhoud van een meta-tag; een functie als vervanging, zodat "$" in teksten veilig is. */
const setMeta = (html, attrName, value) =>
  html.replace(new RegExp(`(<meta ${attrName} content=")[^"]*`), (_, start) => start + attr(value));

export function renderActionPage(project) {
  if (!project) return page;
  const title = `${project.name} · Een Beestig Warme Winter`;
  let html = page.replace(/<title>[^<]*<\/title>/, () => `<title>${attr(title)}</title>`);
  html = setMeta(html, 'name="description"', summary(project));
  html = setMeta(html, 'property="og:title"', title);
  return setMeta(html, 'property="og:description"', summary(project));
}

export async function GET(req) {
  const slug = new URL(req.url).searchParams.get('slug') ?? '';
  // Verzoeknummers hebben één eigen pagina, met het formulier en het LED-scherm samen.
  if (slug === 'verzoeknummer') return new Response(null, { status: 307, headers: { location: '/verzoekjes#geef' } });
  // undefined = database even onbereikbaar: dan de gewone pagina, actie.js probeert het zelf opnieuw.
  const found = /^[a-z0-9-]{1,48}$/.test(slug) ? await getProject(slug).catch(() => undefined) : null;
  const project = found?.active ? found : null;
  return new Response(renderActionPage(project), {
    status: project || found === undefined ? 200 : 404,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, max-age=0, must-revalidate',
      'vercel-cdn-cache-control': 'max-age=60, stale-while-revalidate=600',
    },
  });
}

/** Ook voor HEAD (linkcheckers, sommige previews). */
export { GET as HEAD };
