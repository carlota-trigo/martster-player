// Lee la página pública de una carta de Hitify (hitify.app/p/CODIGO)
// y devuelve el título y el artista de la canción.
// El navegador no puede leer hitify.app directamente, por eso pasa por aquí.

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': status === 200 ? 'public, max-age=86400' : 'no-store',
    },
  });

const decode = s => (s || '')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&#x27;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

function meta(html, prop) {
  const a = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)`, 'i'));
  const b = html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`, 'i'));
  return decode((a || b || [])[1]);
}

function fromJsonLd(html) {
  const blocks = [...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)];
  for (const [, raw] of blocks) {
    try {
      const data = [].concat(JSON.parse(raw));
      for (const d of data.flatMap(x => x['@graph'] || [x])) {
        if (/MusicRecording/i.test(d['@type'] || '') && d.name) {
          const by = d.byArtist;
          const artist = Array.isArray(by) ? by.map(x => x.name).join(' ') : (by && by.name) || by || '';
          return { title: d.name, artist };
        }
      }
    } catch {}
  }
  return null;
}

function clean(s) {
  return s
    .replace(/\s*[|·–—-]\s*Hitify.*$/i, '')
    .replace(/^Hitify\s*[|·–—:-]\s*/i, '')
    .trim();
}

function parse(html) {
  const ld = fromJsonLd(html);
  if (ld) return { ...ld, query: `${ld.title} ${ld.artist}`.trim(), source: 'json-ld' };

  const h1 = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1];
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
  const candidates = [meta(html, 'og:title'), meta(html, 'twitter:title'), decode(title), decode(h1)]
    .map(clean).filter(s => s && !/^hitify$/i.test(s));

  for (const c of candidates) {
    // "Canción" by Artista  /  Canción by Artista
    const by = c.match(/^[“"']?(.+?)[”"']?\s+by\s+(.+)$/i);
    if (by) return { title: by[1].trim(), artist: by[2].trim(), query: `${by[1]} ${by[2]}`, source: 'by' };
  }
  if (candidates.length) {
    const q = candidates[0].replace(/[“”"]/g, '').replace(/\s[-–—]\s/g, ' ');
    return { title: '', artist: '', query: q, source: 'text' };
  }
  return null;
}

export default async (req) => {
  const code = new URL(req.url).searchParams.get('code') || '';
  if (!/^[A-Za-z0-9_-]{3,24}$/.test(code)) return json({ error: 'código no válido' }, 400);

  let html;
  try {
    const r = await fetch(`https://hitify.app/p/${code}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Martster player)', 'Accept-Language': 'en' },
    });
    if (!r.ok) return json({ error: `Hitify respondió ${r.status}` }, 502);
    html = await r.text();
  } catch (e) {
    return json({ error: 'no se pudo conectar con Hitify' }, 502);
  }

  const info = parse(html);
  if (!info || !info.query) return json({ error: 'no encuentro la canción en la página' }, 404);
  return json(info);
};

export { parse };
