(function () {
  var d = document, root = d.documentElement, io, timer;
  function closeNav() {
    d.querySelectorAll('.nav-t[aria-expanded="true"]').forEach(function (t) {
      t.setAttribute('aria-expanded', 'false');
      var n = d.getElementById(t.getAttribute('aria-controls'));
      if (n) n.classList.remove('open');
    });
  }
  // CSV van Google Sheets naar rijen (gelijk houden met parseCsv in de Website Maker).
  function csv(t) {
    var rows = [], row = [], cell = '', q = false, i, c;
    for (i = 0; i < t.length; i++) {
      c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    rows = rows.filter(function (r) { return r.some(function (x) { return x.trim(); }); }).slice(0, 500);
    var n = 0;
    rows.forEach(function (r) { r.forEach(function (x, i) { if (x.trim() && i + 1 > n) n = i + 1; }); });
    return rows.map(function (r) { return r.slice(0, Math.min(n, 30)); });
  }
  // "Nieuwste laden": de tabel opnieuw vullen met de CSV van nu. Lukt dat niet, dan het ingesloten blad.
  function ggLive(b) {
    var fig = b.closest('.gg'), t = fig && fig.querySelector('.gg-t');
    if (!t) return;
    b.disabled = true;
    fetch(b.dataset.csv, { cache: 'no-store', credentials: 'omit' }).then(function (r) {
      if (!r.ok || /html/i.test(r.headers.get('content-type') || '')) throw new Error('csv');
      return r.text();
    }).then(function (text) {
      var rows = csv(text);
      if (!rows.length) throw new Error('csv');
      var head = d.createElement('thead'), body = d.createElement('tbody'), tr = d.createElement('tr');
      rows[0].forEach(function (x) { var th = d.createElement('th'); th.scope = 'col'; th.textContent = x; tr.append(th); });
      head.append(tr);
      rows.slice(1).forEach(function (r) {
        var row = d.createElement('tr');
        for (var i = 0; i < rows[0].length; i++) { var td = d.createElement('td'); td.textContent = r[i] || ''; row.append(td); }
        body.append(row);
      });
      t.replaceChildren(head, body);
      b.closest('.gg-bar').remove();
    }).catch(function () {
      if (b.dataset.src) {
        var w = d.createElement('div'), f = d.createElement('iframe');
        w.className = 'gg-f';
        w.style.height = '600px';
        f.src = b.dataset.src;
        f.title = b.textContent;
        w.append(f);
        t.parentNode.replaceWith(w);
        b.closest('.gg-bar').remove();
      } else { b.disabled = false; b.textContent = b.dataset.fail || ''; }
    });
  }
  function lightbox(img) {
    var box = d.createElement('div'), big = new Image(), close = d.createElement('button');
    box.className = 'lb';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    big.src = img.currentSrc || img.src;
    big.alt = img.alt;
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.textContent = '\u00d7';
    box.append(big, close);
    d.body.append(box);
    close.focus();
    function end() { box.remove(); d.removeEventListener('keydown', key); if (img.focus) img.focus(); }
    function key(e) { if (e.key === 'Escape') end(); }
    box.addEventListener('click', end);
    d.addEventListener('keydown', key);
  }
  d.addEventListener('click', function (e) {
    var t = e.target.closest('.nav-t');
    if (t) {
      var open = t.getAttribute('aria-expanded') !== 'true';
      closeNav();
      if (open) {
        t.setAttribute('aria-expanded', 'true');
        var n = d.getElementById(t.getAttribute('aria-controls'));
        if (n) n.classList.add('open');
      }
      return;
    }
    if (e.target.closest('.nav a')) closeNav();
    if (e.target.closest('.theme-t')) {
      var dark = root.dataset.theme ? root.dataset.theme !== 'dark' : !matchMedia('(prefers-color-scheme: dark)').matches;
      root.dataset.theme = dark ? 'dark' : 'light';
      try { localStorage.setItem('theme', root.dataset.theme); } catch (x) {}
      return;
    }
    var img = e.target.closest('[data-lb] img');
    if (img) { lightbox(img); return; }
    var v = e.target.closest('button.vid-ph[data-src]');
    if (v) {
      var f = d.createElement('iframe');
      f.src = v.dataset.src + (v.dataset.src.indexOf('?') > -1 ? '&' : '?') + 'autoplay=1';
      f.title = v.dataset.title || '';
      f.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
      f.allowFullscreen = true;
      v.replaceWith(f);
      return;
    }
    // Google (Drive, Docs, Sheets …): pas na een klik verbinden met Google.
    var g = e.target.closest('button.emb-ph[data-src]');
    if (g) {
      var gf = d.createElement('iframe');
      gf.src = g.dataset.src;
      gf.title = g.dataset.title || '';
      gf.allow = 'fullscreen';
      gf.allowFullscreen = true;
      gf.referrerPolicy = 'strict-origin-when-cross-origin';
      g.replaceWith(gf);
      return;
    }
    var gl = e.target.closest('button.gg-live[data-csv]');
    if (gl) { ggLive(gl); return; }
    if (e.target.closest('.to-top')) window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  d.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeNav();
    if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-lb] img')) lightbox(e.target);
  });
  function countUp(el) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.querySelectorAll('.st b').forEach(function (b) {
      var m = b.textContent.match(/^(\D*)(\d[\d.,]*)(.*)$/);
      if (!m || b.dataset.n) return;
      var orig = b.textContent, raw = m[2], dec = (raw.match(/[.,](\d{1,2})$/) || [])[1];
      var target = parseFloat(raw.replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.'));
      if (!isFinite(target)) return;
      b.dataset.n = 1;
      var places = dec ? dec.length : 0, sep = dec ? raw.charAt(raw.length - dec.length - 1) : '.', t0 = performance.now();
      (function step(now) {
        var p = Math.min(1, (now - t0) / 1400), val = target * (1 - Math.pow(1 - p, 3));
        b.textContent = p < 1 ? m[1] + val.toFixed(places).replace('.', sep) + m[3] : orig;
        if (p < 1) requestAnimationFrame(step);
      })(t0);
    });
  }
  function reveal() {
    var els = d.querySelectorAll('[data-anim]:not(.in)');
    if (io) io.disconnect();
    if (!('IntersectionObserver' in window)) { els.forEach(function (el) { el.classList.add('in'); }); return; }
    io = new IntersectionObserver(function (list) {
      list.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add('in');
        countUp(en.target);
        io.unobserve(en.target);
      });
    }, { rootMargin: '0px 0px -6% 0px' });
    els.forEach(function (el) { io.observe(el); });
  }
  function countdown() {
    d.querySelectorAll('.cd[data-cd]').forEach(function (el) {
      var end = +el.dataset.cd;
      if (!end) return;
      var left = Math.max(0, end - Date.now());
      if (!left && el.dataset.done) {
        var p = d.createElement('p');
        p.className = 'cd-done';
        p.textContent = el.dataset.done;
        el.replaceChildren(p);
        el.removeAttribute('data-cd');
        return;
      }
      var v = [Math.floor(left / 864e5), Math.floor(left / 36e5) % 24, Math.floor(left / 6e4) % 60, Math.floor(left / 1e3) % 60];
      el.querySelectorAll('b').forEach(function (b, i) { b.textContent = String(v[i]).padStart(2, '0'); });
    });
  }
  function init() {
    reveal();
    countdown();
    clearInterval(timer);
    if (d.querySelector('.cd[data-cd]')) timer = setInterval(countdown, 1000);
  }
  window.addEventListener('scroll', function () {
    var top = d.querySelector('.to-top');
    if (top) top.classList.toggle('on', window.scrollY > 600);
  }, { passive: true });
  window.siteInit = init;
  init();

  /* Zoekfunctie in de header: de index staat als JSON in de header (.srch-data). */
  var sb = null, sIn = null, sList = null, sHits = [], sIdx = -1, sData = null, sLast = null, sTimer;
  function sNorm(str) {
    var out = '', map = [];
    str = String(str || '');
    for (var i = 0; i < str.length; i++) {
      var ch = str.charAt(i).toLowerCase();
      if (ch.normalize) ch = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      for (var j = 0; j < ch.length; j++) { out += ch.charAt(j); map.push(i); }
    }
    return { s: out, m: map };
  }
  function sTerms(q) { return sNorm(q).s.split(/\s+/).filter(Boolean); }
  function sEsc(v) { return String(v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function sMark(orig, n, terms, cut) {
    var r = [];
    terms.forEach(function (t) {
      var p = n.s.indexOf(t);
      while (p > -1) { r.push([n.m[p], n.m[p + t.length - 1] + 1]); p = n.s.indexOf(t, p + t.length); }
    });
    r.sort(function (a, b) { return a[0] - b[0]; });
    var start = 0, end = orig.length;
    if (cut) {
      var first = r.length ? r[0][0] : 0;
      start = Math.max(0, first - 50);
      if (start > 0) { var sp = orig.indexOf(' ', start); if (sp > -1 && sp < first) start = sp + 1; }
      end = Math.min(orig.length, start + 170);
      if (end < orig.length) { var sp2 = orig.lastIndexOf(' ', end); if (sp2 > start + 100) end = sp2; }
    }
    var out = '', pos = start;
    r.forEach(function (x) {
      var a = Math.max(x[0], pos), b = Math.min(x[1], end);
      if (b <= a) return;
      out += sEsc(orig.slice(pos, a)) + '<mark>' + sEsc(orig.slice(a, b)) + '</mark>';
      pos = b;
    });
    out += sEsc(orig.slice(pos, end));
    return (start > 0 ? '\u2026' : '') + out + (end < orig.length ? '\u2026' : '');
  }
  function sFind(terms) {
    var out = [];
    var o = sData.o || {};
    sData.items.forEach(function (it, i) {
      if (o.pages && it.a) return;
      var score = 0;
      for (var k = 0; k < terms.length; k++) {
        var t = terms[k], inT = it.nt.s.indexOf(t), inX = it.nx.s.indexOf(t), inN = it.nn.indexOf(t);
        if (inT < 0 && inX < 0 && inN < 0) return;
        score += (inT === 0 ? 7 : inT > 0 ? 4 : 0) + (inX > -1 ? 1 : 0) + (inN > -1 ? 1 : 0);
      }
      if (!it.a) score += 2;
      out.push({ it: it, sc: score, i: i });
    });
    out.sort(function (a, b) { return b.sc - a.sc || a.i - b.i; });
    return out.slice(0, o.max || 40);
  }
  var sIcoP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>';
  var sIcoS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16"/></svg>';
  function sRow(h, n, terms) {
    var it = h.it, same = it.p === sData.cur;
    var href = same ? '#' + it.a : it.f + (it.a ? '#' + it.a : '');
    var x = it.x && (sData.o || {}).snip !== false ? (terms.length ? sMark(it.x, it.nx, terms, true) : sEsc(it.x)) : '';
    return '<a class="srch-r" role="option" id="srch-o' + n + '" href="' + sEsc(href) + '"' +
      (same ? ' data-same="' + sEsc(it.a) + '"' : '') + (sData.edit && !same ? ' data-wd-page="' + sEsc(it.p) + '"' : '') + '>' +
      '<span class="srch-i">' + (it.a ? sIcoS : sIcoP) + '</span><span class="srch-c"><b>' + (terms.length ? sMark(it.t, it.nt, terms, false) : sEsc(it.t)) + '</b>' +
      (x ? '<span>' + x + '</span>' : '') + '</span>' + ((sData.o || {}).keys ? '<kbd class="srch-e" aria-hidden="true">↵</kbd>' : '') + '</a>';
  }
  function sActive(i) {
    sIdx = i;
    var rs = sList.querySelectorAll('.srch-r');
    rs.forEach(function (r, k) { r.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
    if (rs[i]) { sIn.setAttribute('aria-activedescendant', rs[i].id); rs[i].scrollIntoView({ block: 'nearest' }); }
    else sIn.removeAttribute('aria-activedescendant');
  }
  function sRender() {
    var q = sIn.value.trim(), terms = sTerms(q);
    sHits = [];
    if (!terms.length) {
      var pg = '';
      if ((sData.o || {}).list !== false) sData.items.forEach(function (it) { if (!it.a && !it.b && sHits.length < 8) { var h = { it: it }; pg += sRow(h, sHits.length, []); sHits.push(h); } });
      sList.innerHTML = pg ? '<div class="srch-g" aria-hidden="true">' + sEsc(sData.tx.pages || '') + '</div>' + pg : '';
      sActive(pg ? 0 : -1);
      return;
    }
    var found = sFind(terms);
    if (!found.length) { sList.innerHTML = '<p class="srch-0">' + sEsc(sData.tx.none) + ' \u201c' + sEsc(q) + '\u201d</p>'; sActive(-1); return; }
    var groups = [], by = {};
    found.forEach(function (h) {
      var g = by[h.it.p];
      if (!g) { g = by[h.it.p] = { n: h.it.n, hs: [] }; groups.push(g); }
      g.hs.push(h);
    });
    var html = '', n = 0;
    groups.forEach(function (g) {
      html += '<div class="srch-g" aria-hidden="true">' + sEsc(g.n) + '</div>';
      g.hs.forEach(function (h) {
        html += sRow(h, n, terms);
        sHits.push(h);
        n++;
      });
    });
    sList.innerHTML = html;
    sActive(0);
  }
  function sPrep(it) { it.nt = sNorm(it.t); it.nx = sNorm(it.x); it.nn = sNorm(it.n).s; }
  // Blogberichten (titel, categorieën en de tekst zelf) uit <map>/search.json: één keer laden, pas als iemand zoekt.
  var sBlog = null, sBlogBusy = false;
  function sBlogAdd() {
    if (!sData || !sData.bl) return;
    if (sBlog) { if (!sData.blAdded) { sData.blAdded = 1; sBlog.forEach(sPrep); sData.items = sData.items.concat(sBlog); } return; }
    if (sBlogBusy || !window.fetch) return;
    sBlogBusy = true;
    fetch(sData.bl, { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      sBlog = ((j && j.posts) || []).map(function (x) {
        return { p: '__blog', f: x.u, n: sData.bn || '', t: String(x.t || ''), x: String(x.x || ''), a: '', b: 1 };
      });
      sBlogAdd();
      if (sb && !sb.hidden && sIn.value.trim()) sRender();
    }).catch(function () { sBlog = []; });
  }
  function sBuild() {
    sb = d.createElement('div');
    sb.className = 'srch';
    sb.hidden = true;
    sb.innerHTML = '<div class="srch-box" role="dialog" aria-modal="true"><div class="srch-in"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>' +
      '<input type="search" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" role="combobox" aria-expanded="true" aria-controls="srch-list" aria-autocomplete="list">' +
      '<button type="button" class="srch-x"></button></div><div class="srch-list" id="srch-list" role="listbox"></div><div class="srch-f"></div></div>';
    d.body.append(sb);
    sIn = sb.querySelector('input');
    sList = sb.querySelector('.srch-list');
    sIn.addEventListener('input', sRender);
    sList.addEventListener('mousemove', function (e) {
      var r = e.target.closest('.srch-r');
      if (r) { var i = +r.id.slice(6); if (i !== sIdx) sActive(i); }
    });
  }
  function sOpen(btn) {
    var el = d.querySelector('.srch-data');
    if (!el) return;
    try { sData = JSON.parse(el.textContent); } catch (x) { return; }
    if (sData.bi) sData.items = sData.items.concat(sData.bi);
    sData.items.forEach(sPrep);
    sBlogAdd();
    if (!sb) sBuild();
    closeNav();
    sLast = btn || d.activeElement;
    sIn.placeholder = sData.ph;
    sIn.setAttribute('aria-label', sData.tx.btn);
    sb.querySelector('.srch-box').setAttribute('aria-label', sData.tx.btn);
    sb.querySelector('.srch-x').setAttribute('aria-label', sData.tx.close);
    var o = sData.o || {};
    sb.querySelector('.srch-x').innerHTML = o.keys ? '<kbd>Esc</kbd>' : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
    sb.querySelector('.srch-f').hidden = !o.keys;
    sb.querySelector('.srch-f').innerHTML = String(sData.tx.keys || '').split(' \u00b7 ').map(function (part) {
      var k = part.split(' '), key = k.shift();
      var keys = key === '\u2191\u2193' ? '<kbd>\u2191</kbd><kbd>\u2193</kbd>' : '<kbd>' + sEsc(key) + '</kbd>';
      return '<span>' + keys + ' ' + sEsc(k.join(' ')) + '</span>';
    }).join('');
    clearTimeout(sTimer);
    sb.hidden = false;
    root.classList.add('srch-on');
    sIn.value = '';
    sRender();
    requestAnimationFrame(function () { sb.classList.add('open'); });
    sIn.focus();
  }
  function sClose(keep) {
    if (!sb || sb.hidden) return;
    sb.classList.remove('open');
    root.classList.remove('srch-on');
    sTimer = setTimeout(function () { sb.hidden = true; }, 180);
    if (!keep && sLast && sLast.focus) sLast.focus();
  }
  function sFlash(el) {
    el.classList.remove('srch-hit');
    void el.offsetWidth;
    el.classList.add('srch-hit');
    setTimeout(function () { el.classList.remove('srch-hit'); }, 1900);
  }
  function sGo(r, e) {
    var same = r.hasAttribute('data-same'), a = r.getAttribute('data-same');
    sClose(true);
    if (same) {
      e.preventDefault();
      var t = a && d.getElementById(a);
      if (t) { t.scrollIntoView({ behavior: 'smooth', block: 'start' }); sFlash(t); try { history.replaceState(null, '', '#' + a); } catch (x) {} }
      else window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (e.defaultPrevented) return;
    if (sData.edit) { e.preventDefault(); return; }
    try { sessionStorage.setItem('srch-flash', r.getAttribute('href').split('#')[1] || ''); } catch (x) {}
  }
  d.addEventListener('click', function (e) {
    var b = e.target.closest('.srch-t');
    if (b) { sOpen(b); return; }
    if (!sb || sb.hidden) return;
    var r = e.target.closest('.srch-r');
    if (r) { sGo(r, e); return; }
    if (e.target.closest('.srch-x') || !e.target.closest('.srch-box')) sClose();
  });
  d.addEventListener('keydown', function (e) {
    if (!sb || sb.hidden) {
      var btn = d.querySelector('.srch-t');
      if (!btn || btn.hasAttribute('data-nokey')) return;
      var tag = (e.target.tagName || '').toLowerCase();
      var typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
      if (((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) || (e.key === '/' && !typing)) { e.preventDefault(); sOpen(btn); }
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); sClose(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (sHits.length) sActive((sIdx + (e.key === 'ArrowDown' ? 1 : -1) + sHits.length) % sHits.length);
    } else if (e.key === 'Enter') {
      var r = sList.querySelector('#srch-o' + sIdx);
      if (r) { e.preventDefault(); r.click(); }
    } else if (e.key === 'Tab') { e.preventDefault(); sIn.focus(); }
  });
  try {
    var fl = sessionStorage.getItem('srch-flash');
    if (fl !== null) {
      sessionStorage.removeItem('srch-flash');
      var ft = fl && d.getElementById(fl);
      if (ft) setTimeout(function () { sFlash(ft); }, 350);
    }
  } catch (x) {}
  // Flipbooks uit de branch website-media: GitHub stuurt ze als tekst, dus we halen ze op en tonen ze als HTML.
  // Pas als ze bijna in beeld komen, want een flipbook is al gauw enkele MB.
  var fbs = d.querySelectorAll('iframe[data-eyn-src]');
  function fbLoad(f, n) {
    if (f.getAttribute('data-on')) return;
    f.setAttribute('data-on', '1');
    fetch(f.getAttribute('data-eyn-src')).then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); }).then(function (t) {
      f.src = URL.createObjectURL(new Blob([t], { type: 'text/html;charset=utf-8' }));
    }).catch(function () {
      f.removeAttribute('data-on');
      if ((n || 0) < 2) setTimeout(function () { fbLoad(f, (n || 0) + 1); }, 2500);
    });
  }
  if (fbs.length) {
    if ('IntersectionObserver' in window) {
      var fio = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { fio.unobserve(e.target); fbLoad(e.target); } }); }, { rootMargin: '600px 0px' });
      fbs.forEach(function (f) { fio.observe(f); });
    } else fbs.forEach(function (f) { fbLoad(f); });
  }
  d.addEventListener('input', function (e) {
    var r = e.target;
    if (r.matches && r.matches('.ba input[type=range]')) r.closest('.ba').style.setProperty('--pos', r.value + '%');
  });
})();

// Galerijtabjes: klik op de titel van een galerij om de foto's te tonen of te verbergen
(function () {
  function init() {
    document.querySelectorAll('.s-gallery.g-tabs').forEach(function (s) {
      var head = s.querySelector('.s-head');
      if (!head) return; // zonder titel valt er niets aan te klikken: laat de foto's staan
      s.classList.add('g-tabs-on');
      head.setAttribute('role', 'button');
      head.setAttribute('tabindex', '0');
      head.setAttribute('aria-expanded', 'false');
    });
  }
  function toggle(head) {
    var open = head.closest('.s-gallery').classList.toggle('open');
    head.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  document.addEventListener('click', function (e) {
    var h = e.target.closest('.s-gallery.g-tabs-on .s-head');
    if (h) toggle(h);
  });
  document.addEventListener('keydown', function (e) {
    var h = e.target.closest && e.target.closest('.s-gallery.g-tabs-on .s-head');
    if (h && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(h); }
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();


