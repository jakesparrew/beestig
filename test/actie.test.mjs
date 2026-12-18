import assert from 'node:assert/strict';
import test from 'node:test';
import { GET, renderActionPage } from '../api/actie.js';

const meta = (html, attr) => html.match(new RegExp(`<meta ${attr} content="([^"]*)"`))[1];

test('actiepagina: titel en deelvoorbeeld van de actie, veilig ge-escaped', () => {
  const html = renderActionPage({
    name: 'Taart "&" <b>$& co</b>',
    description: 'Wij bakken taarten voor $1 per stuk.\n\nTweede alinea komt niet in het voorbeeld.',
    owner_name: 'Lisa',
  });
  assert.match(html, /<title>Taart &quot;&amp;&quot; &lt;b&gt;\$&amp; co&lt;\/b&gt; · Een Beestig Warme Winter<\/title>/);
  assert.equal(meta(html, 'property="og:title"'), 'Taart &quot;&amp;&quot; &lt;b&gt;$&amp; co&lt;/b&gt; · Een Beestig Warme Winter');
  assert.equal(meta(html, 'property="og:description"'), 'Wij bakken taarten voor $1 per stuk.');
  assert.equal(meta(html, 'name="description"'), 'Wij bakken taarten voor $1 per stuk.');
});

test('actiepagina: lange uitleg wordt ingekort, lege uitleg krijgt een standaardtekst', () => {
  const long = renderActionPage({ name: 'Lang', description: 'woord '.repeat(60), owner_name: null });
  const description = meta(long, 'property="og:description"');
  assert.ok(description.length <= 160 && description.endsWith('…'));
  const empty = renderActionPage({ name: 'Leeg', description: '', owner_name: 'Sam' });
  assert.match(meta(empty, 'property="og:description"'), /^Een actie van Sam voor Gentse dak- en thuislozen/);
});

test('onbekende actie: de gewone pagina', () => {
  assert.match(renderActionPage(null), /<meta property="og:title" content="Steun deze actie · Een Beestig Warme Winter">/);
});

test('de oude link van de verzoeknummers stuurt door naar /verzoekjes', async () => {
  const res = await GET(new Request('https://www.beestig.gent/api/actie?slug=verzoeknummer'));
  assert.equal(res.status, 307);
  assert.equal(res.headers.get('location'), '/verzoekjes#geef');
});
