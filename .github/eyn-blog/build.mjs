// eyn-blog-build 20
// Blog builder for a site made with Website Maker on everythingyouneed.dev.
// Reads posts/*.json, .blog/config.json, .blog/site.json and .blog/template.html, and writes the post pages,
// posts.json, feed.xml and the post lists inside the pages of the site. With a blog page chosen in Website Maker
// (site.json: blog.page, e.g. news.html) the overview goes into that page and the posts into news/; otherwise
// everything goes into blog/.
// Runs in GitHub Actions (.github/workflows/eyn-blog.yml) with plain Node, without packages.
// Without --out it builds in the repo itself and the workflow commits the result.
// With --out <dir> it copies the site to <dir> first and builds there (the upload for GitHub Pages from Actions).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const outAt = process.argv.indexOf('--out');
const OUT = outAt > 0 ? process.argv[outAt + 1] : '';
if (OUT) {
  // Werkmappen, de bronbestanden van de blog, geïmporteerde repo's en de versleutelde kopie van Website Maker horen niet op de site.
  const skip = new Set(['.git', '.github', '.blog', '.webdesign', 'repos', 'posts', 'node_modules', OUT]);
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync('.')) if (!skip.has(f)) fs.cpSync(f, path.join(OUT, f), { recursive: true });
  for (const f of ['.blog', 'posts']) if (fs.existsSync(f)) fs.cpSync(f, path.join(OUT, f), { recursive: true });
  process.chdir(OUT);
}

const read = (f, d = '') => { try { return fs.readFileSync(f, 'utf8'); } catch { return d; } };
const json = (f, d) => { try { return JSON.parse(read(f)) ?? d; } catch { return d; } };
const changed = [];
const write = (f, s) => { if (read(f, null) === s) return; fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); changed.push(f); };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slugify = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'x';
// Tekst zonder tags: blokken worden een spatie, opmaak in een zin (strong, a, …) verdwijnt gewoon.
const plain = (h) => String(h || '').replace(/<\/(p|h\d|li|div|blockquote|figcaption|pre|td|th)>|<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();

// A draft or scheduled post: AES-256-GCM with the key of the blog (secret EYN_BLOG_KEY). Without the key it is skipped.
let shut = 0;
const open = (p) => {
  if (!p || p.format !== 'eyn-blog-sealed/1') return p;
  try {
    const raw = Buffer.from(p.data, 'base64'), d = crypto.createDecipheriv('aes-256-gcm', Buffer.from(process.env.EYN_BLOG_KEY || '', 'base64'), Buffer.from(p.iv, 'base64'));
    d.setAAD(Buffer.from('eyn-blog-post/1'));
    d.setAuthTag(raw.subarray(-16));
    return JSON.parse(Buffer.concat([d.update(raw.subarray(0, -16)), d.final()]).toString('utf8'));
  } catch { shut++; return null; }
};
const cfg = Object.assign({ title: '', desc: '', rss: true, cats: true, tags: true, read: true, author: true, share: true, schedule: true }, json('.blog/config.json', {}));
const site = json('.blog/site.json', {});
const L = Object.assign({ blog: 'Blog', all: 'All posts', none: 'No posts yet.', read: '{n} min read', by: 'By', newer: 'Newer', older: 'Older', share: 'Share', cats: 'Categories', tags: 'Tags', rss: 'RSS feed', back: 'Back to the blog', copy: 'Copy link', copied: 'Link copied', mail: 'E-mail', ig_btn: 'Instagram story', ig_note: 'Link copied. Share the photo to your Instagram story and paste the link with the Link sticker. On a computer: open Instagram on your phone.' }, site.labels || {});
const lang = site.lang || 'en';
const [owner, repo] = String(process.env.GITHUB_REPOSITORY || '/').split('/');
const guess = owner ? (repo.toLowerCase() === owner.toLowerCase() + '.github.io' ? 'https://' + repo : 'https://' + owner + '.github.io/' + repo) : '';
// Strip a page name / query / hash someone pasted by mistake (…/chiro-blanden/nieuws.html -> …/chiro-blanden).
const cleanBase = (u) => String(u || '').trim().replace(/[?#].*$/, '').replace(/\/[^\/]*\.html?$/i, '').replace(/\/+$/, '');
// Het adres komt van Website Maker (site.json), anders van GitHub Pages zelf.
const base = cleanBase(site.url || process.env.SITE_URL || cfg.url || guess);
// Waar de blog staat: een pagina van de site (overzicht) met een map voor de berichten, of de oude map blog/.
const PAGE = /^[a-z0-9][a-z0-9-]*\.html$/.test(site.blog?.page || '') && fs.existsSync(site.blog.page) ? site.blog.page : '';
const DIR = PAGE ? PAGE.replace(/\.html$/, '') : 'blog';
const HOME = PAGE || 'blog/';
const abs = (u) => (/^https?:/.test(u) ? u : base ? base + '/' + u : u);
const tpl = read('.blog/template.html');
if (!tpl.includes('<!--EYN-BLOG-->')) {
  console.log('No .blog/template.html yet. Publish the site from Website Maker with the blog switched on.');
  if (OUT) for (const f of ['.blog', 'posts']) fs.rmSync(f, { recursive: true, force: true });
  process.exit(0);
}

// Berichten: concepten nooit, berichten met een datum in de toekomst pas vanaf die datum (als plannen aan staat).
const tzOk = (z) => { try { return !!z && !!new Intl.DateTimeFormat('en', { timeZone: z }); } catch { return false; } };
const siteTz = [cfg.tz, site.tz].find(tzOk) || '';
const now = Date.now();
const all = (fs.existsSync('posts') ? fs.readdirSync('posts') : []).filter((f) => f.endsWith('.json')).map((f) => open(json('posts/' + f, null))).filter((p) => p && p.slug && p.title);
// The photos of a scheduled post are inside it, and only become files when the post goes online.
for (const p of all) if (p.files && !p.draft && (!cfg.schedule || !p.date || new Date(p.date).getTime() <= Date.now()))
  for (const [f, data] of Object.entries(p.files)) if (/^[a-z0-9-]+\/img\/[a-z0-9-]+\/[a-z0-9.-]+$/.test(f) && !f.includes('..') && !fs.existsSync(f)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(data, 'base64')); changed.push(f); }
const posts = all
  .filter((p) => !p.draft && (!cfg.schedule || !p.date || new Date(p.date).getTime() <= now))
  .map((p) => {
    const text = plain(p.html), slug = slugify(p.slug);
    const ex = String(p.excerpt || '').trim() || (text.length > 180 ? text.slice(0, 180).replace(/\s\S*$/, '') + '…' : text);
    return { ...p, slug, tz: tzOk(p.tz) ? p.tz : siteTz, url: DIR + '/' + slug + '.html', read: cfg.read ? Math.max(1, Math.round(text.split(' ').length / 220)) : 0, excerpt: ex, cats: (p.cats || []).filter(Boolean), tags: (p.tags || []).filter(Boolean), date: p.date || new Date(0).toISOString() };
  })
  .sort((a, b) => new Date(b.date) - new Date(a.date));

// Houd gelijk met postCards() in tools/web-builder/index.html (zelfde opmaak en klassen).
function postCards(list, o, Lb, base2 = '') {
  const n = Math.max(1, Math.min(999, +o.n || 3));
  const by = { old: (a, b) => new Date(a.date) - new Date(b.date), az: (a, b) => String(a.title).localeCompare(String(b.title), o.lang || 'en'), za: (a, b) => String(b.title).localeCompare(String(a.title), o.lang || 'en') }[o.s];
  const items = (by ? [...list].sort(by) : list).filter((x) => !o.cat || (x.cats || []).some((c) => String(c).toLowerCase() === String(o.cat).toLowerCase())).slice(0, n);
  if (!items.length) return '<p class="pl-none">' + esc(o.none || Lb.none) + '</p>';
  const date = (d, tz) => { try { return new Intl.DateTimeFormat(o.lang || 'en', { dateStyle: 'medium', ...(tz ? { timeZone: tz } : {}) }).format(new Date(d)); } catch { try { return new Intl.DateTimeFormat(o.lang || 'en', { dateStyle: 'medium' }).format(new Date(d)); } catch { return ''; } } };
  const href = (u) => esc(/^(https?:|data:|#)/.test(u) ? u : base2 + u);
  return items.map((x, i) => '<article class="pl-card' + (o.v === 'featured' && i === 0 ? ' is-big' : '') + '">'
    + (x.cover && o.v !== 'list' ? '<a class="pl-img" href="' + href(x.url) + '" tabindex="-1" aria-hidden="true"><img src="' + href(x.cover) + '" alt="" loading="lazy" decoding="async"></a>' : '')
    + '<div class="pl-body">' + (o.m ? '<p class="pl-meta"><time datetime="' + esc(x.date) + '">' + esc(date(x.date, x.tz)) + '</time>' + (x.cats?.length ? ' · ' + esc(x.cats[0]) : '') + (x.read ? ' · ' + esc(Lb.read.replace('{n}', x.read)) : '') + '</p>' : '')
    + '<h3 class="pl-t"><a href="' + href(x.url) + '">' + esc(x.title) + '</a></h3>' + (o.x && x.excerpt ? '<p class="pl-x">' + esc(x.excerpt) + '</p>' : '') + '</div></article>').join('');
}

// Datums in de tijdzone van de schrijver (bericht) of van de site, niet in die van de server van GitHub (UTC):
// anders werd 4 december 00:00 in België hier 3 december.
const fmt = (d, tz) => { try { return new Intl.DateTimeFormat(lang, { dateStyle: 'long', ...(tz ? { timeZone: tz } : {}) }).format(new Date(d)); } catch { return ''; } };
const blogTitle = cfg.title || L.blog;
// Een pagina in de map van de blog: de site zelf als sjabloon, met <base href="../"> zodat alle links vanaf de hoofdmap werken.
// src: een andere pagina als basis (bv. de blogpagina zelf voor de pagina's per categorie); standaard het sjabloon.
// Afbeelding van de site zelf (og:image in het sjabloon): terugval als een bericht geen eigen foto heeft.
const siteImage = (tpl.match(/<meta property="og:image" content="([^"]*)"/) || [])[1] || '';
const unesc = (s) => String(s).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
// Eerste foto in de tekst van een bericht (geen data:-URL's: die tonen sociale netwerken niet).
const firstImg = (h) => { const m = String(h || '').match(/<img[^>]+src="(?!data:)([^"]+)"/i); return m ? unesc(m[1]) : ''; };
function page({ title, desc, file, image, body, ld, type = 'website', src, meta = [] }) {
  const url = base ? base + '/' + file : '';
  image = image || unesc(siteImage);
  const tw = (k, v) => v && '<meta name="twitter:' + k + '" content="' + esc(v) + '">';
  let h = (src ?? tpl).replace(/<title>[\s\S]*?<\/title>/, () => '<title>' + esc(title) + '</title>')
    .replace(/\n?[ \t]*<meta (?:name="description"|property="(?:og|article):[^"]+"|name="twitter:[^"]+")[^>]*>/g, '')
    .replace(/\n?[ \t]*<link rel="canonical"[^>]*>/g, '');
  const head = [
    '<base href="../">',
    desc && '<meta name="description" content="' + esc(desc) + '">',
    url && '<link rel="canonical" href="' + esc(url) + '">',
    '<meta property="og:type" content="' + type + '">',
    '<meta property="og:title" content="' + esc(title) + '">',
    desc && '<meta property="og:description" content="' + esc(desc) + '">',
    url && '<meta property="og:url" content="' + esc(url) + '">',
    site.name && '<meta property="og:site_name" content="' + esc(site.name) + '">',
    '<meta property="og:locale" content="' + esc(String(lang).replace('-', '_')) + '">',
    image && '<meta property="og:image" content="' + esc(abs(image)) + '">',
    image && '<meta property="og:image:alt" content="' + esc(title) + '">',
    ...meta,
    '<meta name="twitter:card" content="' + (image ? 'summary_large_image' : 'summary') + '">',
    tw('title', title), tw('description', desc), image && tw('image', abs(image)),
    cfg.rss && '<link rel="alternate" type="application/rss+xml" title="' + esc(blogTitle) + '" href="feed.xml">',
    ld && '<script type="application/ld+json">' + JSON.stringify(ld).replace(/</g, '\\u003c') + '<\/script>'
  ].filter(Boolean).join('\n');
  h = h.replace(/(<meta name="viewport"[^>]*>)/, (m) => m + '\n' + head).replace('href="#main"', () => 'href="' + file + '#main"');
  return h.replace('<!--EYN-BLOG-->', () => body);
}
const chips = (list, prefix) => list.map((c) => '<a class="bl-chip" href="' + DIR + '/' + prefix + '-' + slugify(c) + '.html">' + (prefix === 'tag' ? '#' : '') + esc(c) + '</a>').join('');
// Blokken van de site onderaan een bericht (gekozen in de blog-editor): dezelfde HTML als op de site, in een kader,
// zoals op de site of over de volle breedte. Gelijk houden met BLOCK_CSS/pvBlocks in de editor.
const LOOKS = ['auto', 'site', 'full'];
const BLOCK_CSS = '.bl-blocks{display:grid;gap:1.75rem;margin-top:2.25rem}.bl-embed-t{margin:0 0 .7rem}.bl-embed>.s{padding:calc(var(--space,64px)*.5) 0}.bl-embed--auto>.s{border:1px solid color-mix(in srgb,currentColor 14%,transparent);border-radius:var(--r,12px);overflow:hidden}.bl-embed--auto>.s>.wrap{max-width:none;padding-inline:clamp(1rem,3vw,1.75rem)}.bl-embed--site>.s>.wrap{max-width:none;padding-inline:0}.bl-embed--full{width:100vw;margin-inline:calc(50% - 50vw)}.bl-embed--full>.s{padding:var(--space,64px) 0}';
const safeBlock = (h) => String(h).replace(/<script[\s\S]*?<\/script\s*>/gi, '').replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
function blocksHtml(p) {
  const list = (Array.isArray(p.blocks) ? p.blocks : []).filter((b) => b && typeof b.html === 'string' && b.html.trim());
  if (!list.length) return '';
  return '<style>' + BLOCK_CSS + '</style><div class="bl-blocks">' + list.map((b) => '<div class="bl-embed bl-embed--' + (LOOKS.includes(b.look) ? b.look : 'auto') + '">' + (b.title ? '<h2 class="bl-embed-t">' + esc(b.title) + '</h2>' : '') + safeBlock(b.html) + '</div>').join('') + '</div>';
}
// Deelknoppen: welke en in welke volgorde kies je in de blog-editor (config.json: shareOn). Gelijk houden met SHARE_KEYS daar.
const SHARE_NAMES = { x: 'X', facebook: 'Facebook', linkedin: 'LinkedIn', whatsapp: 'WhatsApp', telegram: 'Telegram', threads: 'Threads', bluesky: 'Bluesky', reddit: 'Reddit', mail: 'E-mail', instagram: 'Instagram', copy: '' };
const shareOn = (Array.isArray(cfg.shareOn) ? cfg.shareOn : ['x', 'facebook', 'linkedin', 'whatsapp', 'mail', 'copy']).filter((k) => k in SHARE_NAMES);
const SHARE = '<script>document.querySelectorAll("[data-share]").forEach(function(a){var u=encodeURIComponent(location.href.split("#")[0]),t=encodeURIComponent(document.title),tu=t+"%20"+u;a.href={x:"https://x.com/intent/post?url="+u+"&text="+t,facebook:"https://www.facebook.com/sharer/sharer.php?u="+u,linkedin:"https://www.linkedin.com/sharing/share-offsite/?url="+u,whatsapp:"https://wa.me/?text="+tu,telegram:"https://t.me/share/url?url="+u+"&text="+t,threads:"https://www.threads.net/intent/post?text="+tu,bluesky:"https://bsky.app/intent/compose?text="+tu,reddit:"https://www.reddit.com/submit?url="+u+"&title="+t,mail:"mailto:?subject="+t+"&body="+u}[a.dataset.share]||"#";});'
  // Instagram heeft geen deellink. Op een gsm opent de deelknop van het toestel met de foto van het bericht (kies daar Instagram-story),
  // en de link staat op het klembord voor de sticker Link. De foto halen we vooraf op: na een await mag de browser niet meer delen.
  + '(function(){var b=document.querySelector("[data-ig]");if(!b)return;var note=document.querySelector(".bl-ig-note"),file=null,m=document.querySelector("meta[property=\\"og:image\\"]");'
  + 'if(m&&navigator.canShare&&window.fetch)fetch(m.content).then(function(r){return r.ok?r.blob():null}).then(function(x){if(!x||!/^image\\//.test(x.type))return;var f=new File([x],"story."+(x.type.split("/")[1]||"jpg").replace("jpeg","jpg"),{type:x.type});if(navigator.canShare({files:[f]}))file=f;}).catch(function(){});'
  + 'b.onclick=function(){try{navigator.clipboard.writeText(location.href.split("#")[0])}catch(e){}if(note)note.hidden=false;if(file)navigator.share({files:[file]}).catch(function(){});};})();<\/script>';

// Schrijvers: alleen het pad van de foto staat leesbaar in .blog/users/<id>.json (de rest is versleuteld); een bericht verwijst met by naar dat id.
const writers = Object.fromEntries((fs.existsSync('.blog/users') ? fs.readdirSync('.blog/users') : []).filter((f) => f.endsWith('.json')).map((f) => { const u = json('.blog/users/' + f, {}); return [f.slice(0, -5), { name: u.name || '', avatar: typeof u.avatar === 'string' && /^[a-z0-9-]+\/img\/_writers\/[a-z0-9._-]+\.webp$/.test(u.avatar) ? u.avatar : '' }]; }));
const initials = (n) => esc(String(n).trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase());
const okImg = (src) => typeof src === 'string' && /^(https:\/\/|[a-z0-9-]+\/img\/)/.test(src);
const galleryOf = (p) => (Array.isArray(p.gallery) ? p.gallery : []).map((g) => (typeof g === 'string' ? { src: g } : g || {})).filter((g) => okImg(g.src));
// Breedte van de omslagfoto in procent (gekozen in de editor); 100 = de volle breedte zoals vroeger.
const coverW = (p) => { const w = Math.round(+p.coverW); return w >= 20 && w < 100 ? w : 100; };

// <eyn-photos> Foto's onder een bericht: openen in een venster op de pagina (met vorige/volgende) en apart in view.html.
// De blog-editor neemt dit stuk letterlijk over voor zijn voorbeeld: houd het zelfstandig (geen andere namen van hierboven).
const PHOTO_L = {
  nl: { photo: 'Foto {i} van {n}', photos: "Foto's", close: 'Sluiten', prev: 'Vorige', next: 'Volgende', open: 'Openen in een nieuw venster', back: 'Terug naar het bericht' },
  en: { photo: 'Photo {i} of {n}', photos: 'Photos', close: 'Close', prev: 'Previous', next: 'Next', open: 'Open in a new window', back: 'Back to the post' },
  es: { photo: 'Foto {i} de {n}', photos: 'Fotos', close: 'Cerrar', prev: 'Anterior', next: 'Siguiente', open: 'Abrir en una ventana nueva', back: 'Volver a la entrada' },
  fr: { photo: 'Photo {i} sur {n}', photos: 'Photos', close: 'Fermer', prev: 'Précédente', next: 'Suivante', open: 'Ouvrir dans une nouvelle fenêtre', back: "Retour à l'article" },
  de: { photo: 'Foto {i} von {n}', photos: 'Fotos', close: 'Schließen', prev: 'Zurück', next: 'Weiter', open: 'In neuem Fenster öffnen', back: 'Zurück zum Beitrag' },
  it: { photo: 'Foto {i} di {n}', photos: 'Foto', close: 'Chiudi', prev: 'Precedente', next: 'Successiva', open: 'Apri in una nuova finestra', back: "Torna all'articolo" },
  pt: { photo: 'Foto {i} de {n}', photos: 'Fotos', close: 'Fechar', prev: 'Anterior', next: 'Próxima', open: 'Abrir em nova janela', back: 'Voltar ao post' }
};
// Draait in de browser van de bezoeker (als tekst in de pagina gezet): klik op een foto van .bl-gallery opent hem groot.
function eynLightbox(L) {
  var links = [].slice.call(document.querySelectorAll('.bl-gallery a'));
  if (!links.length) return;
  var svg = function (d) { return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>'; };
  var st = document.createElement('style');
  st.textContent = '.bl-gallery a{cursor:zoom-in}.bl-lb{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;background:rgba(8,10,14,.95);color:#fff;font:15px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif}.bl-lb[hidden]{display:none}'
    + '.bl-lb-bar{display:flex;align-items:center;gap:.5rem;padding:.6rem .8rem}.bl-lb-n{flex:1;opacity:.85}.bl-lb button,.bl-lb a{display:inline-grid;place-items:center;width:44px;height:44px;padding:0;border:0;border-radius:50%;background:rgba(255,255,255,.12);color:#fff;cursor:pointer}'
    + '.bl-lb button:hover,.bl-lb a:hover{background:rgba(255,255,255,.26)}.bl-lb a[hidden],.bl-lb button[hidden]{display:none}.bl-lb-stage{position:relative;flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:0 4rem 1rem;touch-action:pan-y}'
    + '.bl-lb-stage img{display:block;max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;border-radius:6px;user-select:none;-webkit-user-drag:none}.bl-lb-prev,.bl-lb-next{position:absolute;top:50%;transform:translateY(-50%)}.bl-lb-prev{left:.7rem}.bl-lb-next{right:.7rem}'
    + '@media(max-width:640px){.bl-lb-stage{padding:0 .4rem 4.5rem}.bl-lb-prev,.bl-lb-next{top:auto;bottom:1rem;transform:none}.bl-lb-prev{left:calc(50% - 54px)}.bl-lb-next{right:calc(50% - 54px)}}';
  document.head.appendChild(st);
  var box = document.createElement('div');
  box.className = 'bl-lb';
  box.hidden = true;
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', L.photos);
  box.innerHTML = '<div class="bl-lb-bar"><span class="bl-lb-n" aria-live="polite"></span><a class="bl-lb-open" target="_blank" rel="noopener">' + svg('M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5') + '</a><button type="button" class="bl-lb-x">' + svg('M6 6l12 12M18 6 6 18') + '</button></div>'
    + '<div class="bl-lb-stage"><button type="button" class="bl-lb-prev">' + svg('M15 6l-6 6 6 6') + '</button><img alt=""><button type="button" class="bl-lb-next">' + svg('M9 6l6 6-6 6') + '</button></div>';
  document.body.appendChild(box);
  var q = function (s) { return box.querySelector(s); }, img = q('img'), num = q('.bl-lb-n'), open = q('.bl-lb-open'), stage = q('.bl-lb-stage');
  [[open, L.open], [q('.bl-lb-x'), L.close], [q('.bl-lb-prev'), L.prev], [q('.bl-lb-next'), L.next]].forEach(function (x) { x[0].title = x[1]; x[0].setAttribute('aria-label', x[1]); });
  q('.bl-lb-prev').hidden = q('.bl-lb-next').hidden = links.length < 2;
  var cur = 0, last = null;
  function show(k) {
    cur = (k + links.length) % links.length;
    var a = links[cur], im = a.querySelector('img'), h = a.getAttribute('href') || '';
    img.src = im.currentSrc || im.src;
    img.alt = im.alt || '';
    num.textContent = L.photo.replace('{i}', cur + 1).replace('{n}', links.length);
    open.hidden = !h || h.charAt(0) === '#';
    if (!open.hidden) open.href = a.href;
  }
  function close() { box.hidden = true; document.documentElement.style.overflow = ''; if (last) last.focus(); }
  links.forEach(function (a, k) {
    a.addEventListener('click', function (e) {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
      e.preventDefault();
      last = a;
      show(k);
      box.hidden = false;
      document.documentElement.style.overflow = 'hidden';
      q('.bl-lb-x').focus();
    });
  });
  q('.bl-lb-x').onclick = close;
  q('.bl-lb-prev').onclick = function () { show(cur - 1); };
  q('.bl-lb-next').onclick = function () { show(cur + 1); };
  stage.addEventListener('click', function (e) { if (e.target === stage) close(); });
  document.addEventListener('keydown', function (e) {
    if (box.hidden) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowLeft') show(cur - 1);
    else if (e.key === 'ArrowRight') show(cur + 1);
  });
  // Vegen op een gsm: naar links = volgende, naar rechts = vorige.
  var x0 = null;
  stage.addEventListener('pointerdown', function (e) { x0 = e.clientX; });
  stage.addEventListener('pointerup', function (e) { if (x0 === null) return; var dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 50 && links.length > 1) show(cur + (dx < 0 ? 1 : -1)); });
}
// </eyn-photos>
const PL = Object.assign({}, PHOTO_L.en, PHOTO_L[String(lang).slice(0, 2)] || {});
const PHOTO_JS = '<script>(' + eynLightbox + ')(' + JSON.stringify(PL).replace(/</g, '\\u003c') + ');<\/script>';
// De losse fotopagina (in een nieuw venster): <map>/view.html#<bericht>/<nummer>. Heet een bericht zelf 'view', dan view-photos.html.
const VIEW = DIR + '/' + (posts.some((p) => p.slug === 'view') ? 'view-photos' : 'view') + '.html';

const files = new Set();
posts.forEach((p, i) => {
  const newer = posts[i - 1], older = posts[i + 1];
  const cats = cfg.cats ? p.cats : [];
  const gallery = galleryOf(p), cw = coverW(p);
  const avatar = writers[p.by]?.avatar || '';
  const body = '<section class="s bl-head al-c"><div class="wrap">'
    + '<p class="eyebrow"><a href="' + HOME + '">' + esc(blogTitle) + '</a>' + (cats[0] ? ' · <a href="' + DIR + '/category-' + slugify(cats[0]) + '.html">' + esc(cats[0]) + '</a>' : '') + '</p>'
    + '<h1 class="t2">' + esc(p.title) + '</h1>'
    + '<p class="bl-meta"><time datetime="' + esc(p.date) + '">' + esc(fmt(p.date, p.tz)) + '</time>' + (cfg.read ? ' · ' + esc(L.read.replace('{n}', p.read)) : '') + (cfg.author && p.author ? ' · ' + esc(L.by) + ' ' + esc(p.author) : '') + '</p>'
    + '</div></section>'
    + (p.cover ? '<section class="s bl-cover"><div class="wrap"><img src="' + esc(p.cover) + '" alt="" decoding="async"' + (cw < 100 ? ' style="display:block;width:' + cw + '%;margin-inline:auto"' : '') + '></div></section>' : '')
    + '<article class="s bl-post"><div class="wrap"><div class="rich bl-body">' + String(p.html || '') + '</div>'
    + blocksHtml(p)
    + (gallery.length ? '<div class="bl-gallery">' + gallery.map((g, k) => '<a href="' + VIEW + '#' + p.slug + '/' + (k + 1) + '" target="_blank" rel="noopener"><img src="' + esc(g.src) + '" alt="' + esc(g.alt || '') + '" loading="lazy" decoding="async"></a>').join('') + '</div>' + PHOTO_JS : '')
    + '<footer class="bl-foot">'
    + (cfg.tags && p.tags.length ? '<div class="bl-tags"><span class="bl-label">' + esc(L.tags) + '</span>' + chips(p.tags, 'tag') + '</div>' : '')
    + (cfg.share && shareOn.length ? '<div class="bl-share"><span class="bl-label">' + esc(L.share) + '</span>' + shareOn.map((k) => k === 'copy'
      ? '<button class="bl-chip" type="button" onclick="var b=this;navigator.clipboard&&navigator.clipboard.writeText(location.href.split(\'#\')[0]).then(function(){b.textContent=' + esc(JSON.stringify(L.copied)) + '})">' + esc(L.copy) + '</button>'
      : k === 'instagram' ? '<button class="bl-chip" type="button" data-ig>' + esc(L.ig_btn) + '</button>'
      : '<a class="bl-chip" data-share="' + k + '" href="#" target="_blank" rel="noopener">' + esc(k === 'mail' ? L.mail : SHARE_NAMES[k]) + '</a>').join('')
      + (shareOn.includes('instagram') ? '<p class="bl-ig-note" hidden style="flex-basis:100%;margin:.3rem 0 0;font-size:.9em;opacity:.8">' + esc(L.ig_note) + '</p>' : '') + '</div>' : '')
    + (cfg.author && p.author ? '<div class="bl-author">' + (avatar ? '<img src="' + esc(avatar) + '" alt="" width="96" height="96" loading="lazy">' : '<span aria-hidden="true">' + initials(p.author) + '</span>') + '<div><small>' + esc(L.by) + '</small><b>' + esc(p.author) + '</b></div></div>' : '')
    + (newer || older ? '<nav class="bl-pager">' + (newer ? '<a class="prev" href="' + newer.url + '"><small>' + esc(L.newer) + '</small>' + esc(newer.title) + '</a>' : '') + (older ? '<a class="next" href="' + older.url + '"><small>' + esc(L.older) + '</small>' + esc(older.title) + '</a>' : '') + '</nav>' : '')
    + '<p><a href="' + HOME + '">← ' + esc(L.back) + '</a></p>'
    + '</footer></div></article>' + (cfg.share ? SHARE : '');
  const ld = { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.title, datePublished: p.date, dateModified: p.updated || p.date, ...(p.author ? { author: { '@type': 'Person', name: p.author } } : {}), ...(p.cover ? { image: abs(p.cover) } : {}), ...(base ? { mainEntityOfPage: base + '/' + p.url } : {}), description: p.excerpt };
  // Wat sociale netwerken tonen bij delen: omslagfoto, anders de eerste foto uit de tekst of galerij, anders die van de site.
  const shareImg = p.cover || firstImg(p.html) || gallery[0]?.src || '';
  if (shareImg && !ld.image) ld.image = abs(shareImg);
  const am = (k, v) => v && '<meta property="article:' + k + '" content="' + esc(v) + '">';
  const meta = [am('published_time', p.date), am('modified_time', p.updated || p.date), cfg.author && am('author', p.author), am('section', cats[0]), ...(cfg.tags ? p.tags.map((t) => am('tag', t)) : [])];
  write(p.url, page({ title: p.title + ' | ' + (site.name || blogTitle), desc: p.excerpt, file: p.url, image: shareImg, body, ld, type: 'article', meta }));
  files.add(p.url);
});

// Fotopagina: alle foto's van de galerijen, groot, met vorige/volgende en een strook kleine foto's. Geen inhoud voor
// zoekmachines (noindex, niet in de sitemap). Zonder galerijen geen pagina (de opruimstap hieronder haalt hem weg).
const photoSets = Object.fromEntries(posts.map((p) => [p.slug, { t: p.title, u: p.url, g: galleryOf(p).map((g) => ({ s: g.src, a: g.alt || '' })) }]).filter(([, x]) => x.g.length));
if (Object.keys(photoSets).length) {
  const icon = (tpl.match(/<link rel="(?:shortcut )?icon"[^>]*>/i) || [''])[0];
  const accent = /^#[0-9a-f]{3,8}$/i.test(site.color || '') ? site.color : '#3b82f6';
  // Draait in de browser van de bezoeker.
  const viewer = function (SETS, L) {
    var $ = function (s) { return document.querySelector(s); }, img = $('#img'), strip = $('#strip'), slug = '', i = 0;
    function go(s, k, push) {
      if (!SETS[s]) s = Object.keys(SETS)[0];
      var set = SETS[s], n = set.g.length;
      k = ((k % n) + n) % n;
      var newSet = s !== slug;
      slug = s; i = k;
      img.src = set.g[k].s;
      img.alt = set.g[k].a || '';
      $('#n').textContent = L.photo.replace('{i}', k + 1).replace('{n}', n);
      $('#t').textContent = set.t;
      $('#back').href = set.u;
      document.title = set.t + ' · ' + L.photo.replace('{i}', k + 1).replace('{n}', n);
      $('#prev').hidden = $('#next').hidden = n < 2;
      if (newSet) strip.innerHTML = set.g.map(function (g, j) { return '<button type="button" data-k="' + j + '"><img src="' + g.s.replace(/"/g, '&quot;') + '" alt="" loading="lazy"></button>'; }).join('');
      strip.hidden = n < 2;
      [].forEach.call(strip.children, function (b, j) { b.classList.toggle('on', j === k); if (j === k) { b.setAttribute('aria-current', 'true'); b.scrollIntoView({ block: 'nearest', inline: 'center' }); } else b.removeAttribute('aria-current'); });
      var h = '#' + s + '/' + (k + 1);
      if (location.hash !== h) history[push ? 'pushState' : 'replaceState'](null, '', h);
    }
    function fromHash() { var m = decodeURIComponent(location.hash.slice(1)).match(/^([a-z0-9-]+)(?:\/(\d+))?/) || []; go(m[1] || '', Math.max(0, (+m[2] || 1) - 1)); }
    $('#prev').onclick = function () { go(slug, i - 1); };
    $('#next').onclick = function () { go(slug, i + 1); };
    strip.onclick = function (e) { var b = e.target.closest('[data-k]'); if (b) go(slug, +b.dataset.k); };
    document.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft') go(slug, i - 1); else if (e.key === 'ArrowRight') go(slug, i + 1); });
    var x0 = null, stage = $('#stage');
    stage.addEventListener('pointerdown', function (e) { x0 = e.clientX; });
    stage.addEventListener('pointerup', function (e) { if (x0 === null) return; var dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 50) go(slug, i + (dx < 0 ? 1 : -1)); });
    window.addEventListener('hashchange', fromHash);
    $('#back').lastChild.textContent = L.back;
    [['#prev', L.prev], ['#next', L.next]].forEach(function (x) { $(x[0]).title = x[1]; $(x[0]).setAttribute('aria-label', x[1]); });
    strip.setAttribute('aria-label', L.photos);
    fromHash();
  };
  const svg = (d) => '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>';
  const css = '*{box-sizing:border-box}html,body{height:100%;margin:0}body{display:flex;flex-direction:column;background:#0b0d12;color:#fff;font:15px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif}'
    + 'header{display:flex;align-items:center;gap:.8rem;padding:.6rem .9rem;border-bottom:1px solid rgba(255,255,255,.1)}#back{display:inline-flex;align-items:center;gap:.35rem;flex:none;padding:.45rem .8rem;border-radius:999px;background:rgba(255,255,255,.1);color:#fff;text-decoration:none}#back:hover{background:rgba(255,255,255,.2)}'
    + '#t{flex:1;min-width:0;overflow:hidden;font-weight:700;text-overflow:ellipsis;white-space:nowrap}#n{flex:none;opacity:.75}'
    + '#stage{position:relative;flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:1rem 4.5rem;touch-action:pan-y}#img{display:block;max-width:100%;max-height:100%;object-fit:contain;border-radius:6px;user-select:none;-webkit-user-drag:none}'
    + '#prev,#next{position:absolute;top:50%;transform:translateY(-50%);display:grid;place-items:center;width:48px;height:48px;border:0;border-radius:50%;background:rgba(255,255,255,.12);color:#fff;cursor:pointer}#prev:hover,#next:hover{background:rgba(255,255,255,.26)}#prev{left:.8rem}#next{right:.8rem}[hidden]{display:none!important}'
    + '#strip{display:flex;gap:.4rem;padding:.6rem .9rem .9rem;overflow-x:auto;scrollbar-width:thin}#strip button{flex:none;width:84px;height:62px;padding:0;border:2px solid transparent;border-radius:8px;background:#1f2430;opacity:.6;cursor:pointer;overflow:hidden}#strip button:hover{opacity:1}'
    + '#strip button.on{border-color:' + accent + ';opacity:1}#strip img{display:block;width:100%;height:100%;object-fit:cover}'
    + '@media(max-width:640px){#stage{padding:.5rem .4rem 4.8rem}#prev,#next{top:auto;bottom:1rem;transform:none}#prev{left:calc(50% - 58px)}#next{right:calc(50% - 58px)}#n{display:none}}';
  write(VIEW, '<!doctype html>\n<html lang="' + esc(lang) + '">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="robots" content="noindex">\n<title>' + esc(PL.photos + ' | ' + (site.name || blogTitle)) + '</title>\n<base href="../">\n' + (icon ? icon + '\n' : '') + '<style>' + css + '</style>\n</head>\n<body>\n'
    + '<header><a id="back" href="' + HOME + '">' + svg('M15 6l-6 6 6 6') + '<span>' + esc(L.back) + '</span></a><span id="t">' + esc(blogTitle) + '</span><span id="n" aria-live="polite"></span></header>\n'
    + '<main id="stage"><button type="button" id="prev">' + svg('M15 6l-6 6 6 6') + '</button><img id="img" alt=""><button type="button" id="next">' + svg('M9 6l6 6-6 6') + '</button></main>\n'
    + '<nav id="strip"></nav>\n<noscript><p style="padding:1rem">JavaScript is needed to show the photos.</p></noscript>\n'
    + '<script>(' + viewer + ')(' + JSON.stringify(photoSets).replace(/</g, '\\u003c') + ',' + JSON.stringify(PL).replace(/</g, '\\u003c') + ');<\/script>\n</body>\n</html>\n');
  files.add(VIEW);
}

// Overzicht, categorieën en tags.
// Stijl van het overzicht, gekozen in Website Maker (zelfde namen als de varianten van de sectie Berichten).
const STYLE = ['cards', 'list', 'featured', 'wide', 'img_left', 'minimal', 'full', 'grid', 'timeline'].includes(site.blog?.style || site.style) ? (site.blog?.style || site.style) : 'cards';
// Volgorde: nieuwste eerst, tenzij in Website Maker anders gekozen (old, az, za).
const SORT = ['old', 'az', 'za'].includes(site.blog?.sort || site.sort) ? (site.blog?.sort || site.sort) : 'new';
const opts = { n: 999, v: STYLE, s: SORT, x: 1, m: 1, lang };
const catList = cfg.cats ? [...new Set(posts.flatMap((p) => p.cats))] : [];
const tagList = cfg.tags ? [...new Set(posts.flatMap((p) => p.tags))] : [];
// Categorieën, RSS en de kaarten: bovenaan het overzicht en op de pagina's per categorie of tag.
function listInner(list, current) {
  return (catList.length ? '<nav class="bl-cats" aria-label="' + esc(L.cats) + '"><a class="bl-chip" href="' + HOME + '"' + (!current ? ' aria-current="page"' : '') + '>' + esc(L.all) + '</a>' + catList.map((c) => '<a class="bl-chip" href="' + DIR + '/category-' + slugify(c) + '.html"' + (current === 'c:' + c ? ' aria-current="page"' : '') + '>' + esc(c) + '</a>').join('') + '</nav>' : '')
    + (cfg.rss && !current ? '<a class="bl-rss" href="feed.xml">' + esc(L.rss) + '</a>' : '')
    + '<div class="pl pl-' + STYLE + '">' + postCards(list, opts, L, '') + '</div>';
}
function listPage(file, title, lead, list, current = '') {
  // Met een eigen blogpagina: de pagina's per categorie en tag zijn een kopie van die pagina (zelfde kop, zelfde opmaak),
  // met alleen de berichten van die categorie of tag en die categorie aangeduid bij de knoppen.
  if (PAGE && current) {
    const src = fillPosts(read(PAGE).replace(/<!--eyn-blog-home-->[\s\S]*?<!--\/eyn-blog-home-->/, () => '<!--eyn-blog-home-->' + listInner(list, current) + '<!--/eyn-blog-home-->'));
    write(file, page({ title: title + ' | ' + blogTitle, desc: cfg.desc || site.desc || '', file, src }));
    files.add(file);
    return;
  }
  const body = '<section class="s bl-head al-c"><div class="wrap">' + (current ? '<p class="eyebrow"><a href="' + HOME + '">' + esc(blogTitle) + '</a></p>' : '') + '<h1 class="t2">' + esc(title) + '</h1>' + (lead ? '<p class="lead">' + esc(lead) + '</p>' : '') + '</div></section>'
    + '<section class="s"><div class="wrap">' + listInner(list, current) + '</div></section>';
  const isHome = file === 'blog/index.html';
  write(file, page({ title: title + (isHome ? '' : ' | ' + blogTitle) + (site.name && isHome ? ' | ' + site.name : ''), desc: lead || cfg.desc || site.desc || '', file: isHome ? 'blog/' : file, body }));
  files.add(file);
}
if (PAGE) {
  // Het overzicht staat in de blogpagina zelf, tussen <!--eyn-blog-home--> en <!--/eyn-blog-home--> (gemaakt door Website Maker).
  const s = read(PAGE), out = s.replace(/<!--eyn-blog-home-->[\s\S]*?<!--\/eyn-blog-home-->/, () => '<!--eyn-blog-home-->' + listInner(posts, '') + '<!--/eyn-blog-home-->');
  if (out !== s) write(PAGE, out);
  // Wie nog naar de map zelf gaat (…/news/), komt op het overzicht.
  write(DIR + '/index.html', '<!doctype html><meta charset="utf-8"><title>' + esc(blogTitle) + '</title><meta name="robots" content="noindex"><link rel="canonical" href="../' + PAGE + '"><meta http-equiv="refresh" content="0; url=../' + PAGE + '"><a href="../' + PAGE + '">' + esc(blogTitle) + '</a>\n');
  files.add(DIR + '/index.html');
} else listPage('blog/index.html', blogTitle, cfg.desc, posts);
catList.forEach((c) => listPage(DIR + '/category-' + slugify(c) + '.html', c, '', posts.filter((p) => p.cats.includes(c)), 'c:' + c));
tagList.forEach((t) => listPage(DIR + '/tag-' + slugify(t) + '.html', '#' + t, '', posts.filter((p) => p.tags.includes(t)), 't:' + t));

// Pagina's van berichten die niet meer bestaan (of nu een concept zijn) weghalen; afbeeldingen blijven staan.
// Ook uit blog/ als de blog intussen een eigen pagina heeft.
for (const dir of new Set([DIR, 'blog'])) {
  if (!fs.existsSync(dir)) continue;
  fs.readdirSync(dir).filter((f) => (f.endsWith('.html') || (dir !== DIR && (f === 'posts.json' || f === 'search.json'))) && !files.has(dir + '/' + f)).forEach((f) => { fs.rmSync(dir + '/' + f); changed.push(dir + '/' + f + ' (removed)'); });
}

// RSS-feed.
const rfc = (d) => new Date(d).toUTCString();
if (cfg.rss) {
  write('feed.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0">\n<channel>\n<title>' + esc(blogTitle + (site.name ? ' | ' + site.name : '')) + '</title>\n<link>' + esc(abs(HOME)) + '</link>\n<description>' + esc(cfg.desc || site.desc || '') + '</description>\n<language>' + esc(lang) + '</language>\n'
    + posts.slice(0, 30).map((p) => '<item>\n<title>' + esc(p.title) + '</title>\n<link>' + esc(abs(p.url)) + '</link>\n<guid>' + esc(abs(p.url)) + '</guid>\n<pubDate>' + rfc(p.date) + '</pubDate>\n<description>' + esc(p.excerpt) + '</description>\n</item>').join('\n')
    + '\n</channel>\n</rss>\n');
} else if (fs.existsSync('feed.xml')) { fs.rmSync('feed.xml'); changed.push('feed.xml (removed)'); }

// De lijsten met berichten in de pagina's van de site (secties 'Berichten' uit Website Maker).
function fillPosts(s) {
  return s.replace(/<!--eyn-posts (\{.*?\})-->[\s\S]*?<!--\/eyn-posts-->/g, (m, o) => {
    let opt = {};
    try { opt = JSON.parse(o); } catch { /* standaard */ }
    return '<!--eyn-posts ' + o + '-->' + postCards(posts, opt, L, '') + '<!--/eyn-posts-->';
  });
}
fs.readdirSync('.').filter((f) => f.endsWith('.html')).forEach((f) => {
  const s = read(f), out = fillPosts(s);
  if (out !== s) write(f, out);
});

// Sitemap: de blogpagina's erbij, als Website Maker er een gemaakt heeft.
if (base && fs.existsSync('sitemap.xml')) {
  // De blogpagina zelf staat er al in (die maakt Website Maker); de oude adressen in blog/ gaan eruit.
  const urls = [...(PAGE ? [] : ['blog/']), ...posts.map((p) => p.url), ...catList.map((c) => DIR + '/category-' + slugify(c) + '.html')];
  const old = new RegExp('\\n?[ \\t]*<url><loc>[^<]*\\/(?:blog|' + DIR + ')\\/[^<]*<\\/loc><\\/url>', 'g');
  let sm = read('sitemap.xml').replace(old, '');
  sm = sm.replace('</urlset>', () => urls.map((u) => '  <url><loc>' + esc(abs(u)) + '</loc></url>').join('\n') + '\n</urlset>');
  write('sitemap.xml', sm);
}

// Lijst voor het voorbeeld in Website Maker: op de site zelf (<map>/posts.json), en zolang Pages vanuit de branch
// publiceert ook in de repo (.blog/posts.json).
const index = JSON.stringify({ format: 'eyn-blog-index/1', posts: posts.map(({ slug, title, date, tz, url, cover, excerpt, cats, tags, read: r, author }) => ({ slug, title, date, tz, url, cover, excerpt, cats, tags, read: r, author })) }, null, 1) + '\n';
write(DIR + '/posts.json', index);
// Zoekindex voor de zoekfunctie in de header: titel, categorieën, tags, schrijver en de tekst van elk bericht.
// Wat in de instellingen uit staat (categorieën, tags, schrijver), staat ook niet in de zoekresultaten.
const search = JSON.stringify({ format: 'eyn-blog-search/1', posts: posts.map((p) => ({ t: p.title, u: p.url, d: p.date, x: [cfg.cats ? p.cats.join(', ') : '', cfg.tags ? p.tags.map((t) => '#' + t).join(' ') : '', cfg.author ? p.author : '', plain(p.html)].filter(Boolean).join(' · ').slice(0, 6000) })) }) + '\n';
write(DIR + '/search.json', search);
if (!OUT) write('.blog/posts.json', index);
if (OUT) for (const f of ['.blog', 'posts']) fs.rmSync(f, { recursive: true, force: true });

console.log(posts.length + ' post(s) published, ' + (all.length - posts.length) + ' draft(s) or scheduled.' + (shut ? ' ' + shut + ' locked: open the blog editor to set the key.' : ''));
console.log(changed.length ? changed.map((f) => '  ' + f).join('\n') : 'Nothing changed.');
