// My AGA — student portal front end
(function () {
  const CFG = window.MYAGA_CONFIG;
  const R = window.MyAgaRecs;
  const DEMO = !CFG.API_URL || /[?&]demo\b/.test(location.search);
  const $app = document.getElementById('app');
  const state = { token: '', me: null, docs: null, tab: 'overview' };

  // ---------- helpers ----------
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k) { try { return sessionStorage.getItem(k) || ''; } catch (e) { return ''; } },
    set(k, v) { try { v ? sessionStorage.setItem(k, v) : sessionStorage.removeItem(k); } catch (e) { } }
  };
  // survives closing the browser: only the 'keep me logged in' device key
  const keep = {
    get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
    set(k, v) { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) { } }
  };
  function toast(msg, bad) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : '');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.className = 'toast', 3200);
  }
  async function api(payload) {
    if (DEMO) return window.MyAgaDemo.call(payload);
    try {
      const res = await fetch(CFG.API_URL, { method: 'POST', body: JSON.stringify(payload) }); // text/plain: no CORS preflight
      return await res.json();
    } catch (e) { return { ok: false, error: 'Could not reach the Academy system. Check your internet connection and try again.' }; }
  }
  // A remembered device gets a fresh session when the old one runs out
  // Banner photo: AGA chooses it in Student Profiles (Pocket Guide photos → Topic pictures → "My AGA page banner").
  // Read from the Pocket Guide's public photo list; remembered on this device; the built-in zebra photo otherwise.
  const PG_GALLERY = 'https://script.google.com/macros/s/AKfycbyJ3sijfiw4uparWC1Di-WnlNS7rl7-HzI6ACw2VhGJPtrzCqvwa4MiM8Wuf1iqcrWgZw/exec?action=gallery';
  const bannerUrl = v => !v ? '' : /^media\//.test(v) ? CFG.POCKET_GUIDE + v : 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(v) + '&sz=w1600';
  state.banner = keep.get('myaga_banner');
  fetch(PG_GALLERY).then(r => r.json()).then(j => {
    const v = bannerUrl(j && j.banners && j.banners.myaga);
    if (v === state.banner) return;
    state.banner = v; keep.set('myaga_banner', v);
    const h = document.querySelector('.hero.photo'); if (h) h.style.setProperty('--hero-img', v ? `url("${v}")` : '');
  }).catch(() => { });
  // withMe: the server sends the profile back in the same call (one round trip when the page opens)
  async function resume(withMe) {
    const key = keep.get('myaga_device'); if (!key) return false;
    const r = await api(Object.assign({ portal: 'resume', deviceToken: key }, withMe ? { withMe: true } : {}));
    if (r && r.ok) { state.token = r.token; store.set('myaga_token', r.token); return r; }
    if (r && r.error && !/reach the Academy/.test(r.error)) { keep.set('myaga_device', null); keep.set(CACHE_KEY, null); keep.set('myaga_home', null); }
    return false;
  }
  // A remembered phone keeps a copy of the student's last page, so My AGA opens at once and refreshes behind it.
  // (Only with "keep me logged in"; logging out deletes it.)
  const CACHE_KEY = 'myaga_cache';
  const cacheMe = me => { if (keep.get('myaga_device') && me && me.ok) { try { keep.set(CACHE_KEY, JSON.stringify({ at: Date.now(), me })); } catch (e) { } } };
  const cachedMe = () => { try { const c = JSON.parse(keep.get(CACHE_KEY) || 'null'); return c && c.me && c.me.student ? c : null; } catch (e) { return null; } };
  // First load: grey placeholders in the shape of the page (banner, tiles, cards, My Portal) fill in as data arrives
  function spinner() {
    const card = n => `<div class="sk-card">${'<span class="sk sk-line"></span>'.repeat(n)}</div>`;
    $app.innerHTML = `<div class="sk-page" aria-busy="true" aria-label="Loading your page">
      <div class="sk-hero"><span class="sk sk-av"></span><div><span class="sk sk-h1"></span><span class="sk sk-line w60"></span><span class="sk sk-btn"></span></div></div>
      <div class="home"><div class="home-main"><div class="tiles">${'<span class="sk sk-tile"></span>'.repeat(4)}</div>${card(4)}${card(3)}${card(5)}</div>
        <aside class="portal"><span class="sk sk-line w60"></span><div class="picons">${'<span class="sk sk-ico"></span>'.repeat(8)}</div>${card(4)}</aside></div>
      <p class="slow-note" id="slow-note" hidden>Connecting to the Academy… this can take up to a minute at busy times.</p></div>`;
    setTimeout(() => { const n = document.getElementById('slow-note'); if (n) n.hidden = false; }, 6000);
  }
  async function authed(payload) {
    let r = await api(Object.assign({ token: state.token }, payload));
    if (r && r.expired && await resume()) r = await api(Object.assign({ token: state.token }, payload));
    if (r && r.expired) { logout(true); }
    return r;
  }
  const fmtDate = d => {
    if (!d) return '';
    const t = new Date(String(d).length === 10 ? d + 'T00:00:00' : d);
    return isNaN(t) ? String(d) : t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  };
  const initials = s => ((s.firstNames || '?')[0] + (s.surname || '')[0]).toUpperCase();

  const IC = {
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 7v6M12 17h.01"/></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></svg>',
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5"/></svg>',
    rifle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 14h14l6-4M6 14v4h3l1-4"/></svg>',
    walk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="13" cy="4" r="2"/><path d="M10 22l2-7 3 3v6M7 12l3-4 4 1 3 4"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/></svg>',
    file: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/></svg>',
    cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    key: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/></svg>'
  };

  // ---------- login ----------
  function viewLogin(msg) {
    document.getElementById('logout-btn').hidden = true;
    document.getElementById('top-name').textContent = '';
    $app.innerHTML = `
      <div class="login">
        <div class="hero"><img src="brand/logo-white.png" alt=""><h1>My AGA</h1>
          <div class="sub">Your profile, progress and to-do list at African Guide Academy</div></div>
        <form class="card" id="login-form" autocomplete="on">
          ${DEMO ? '<div class="demo-banner">Demo mode: log in with <b>DEMO-0001</b> and PIN <b>123456</b>.</div><br>' : ''}
          ${msg ? `<div class="err">${esc(msg)}</div>` : ''}
          <div class="fld"><label for="sid">Student ID</label>
            <input id="sid" name="username" autocapitalize="characters" autocomplete="username" placeholder="e.g. STU-1A2B3C4D" required></div>
          <div class="fld"><label for="pin">PIN <span>(6 numbers)</span></label>
            <input id="pin" name="password" class="pin-input" type="password" inputmode="numeric" pattern="\\d{6}" maxlength="6" autocomplete="current-password" required></div>
          <label class="opt keep-in"><input type="checkbox" id="remember" checked><span>Keep me logged in on this device <small>(untick on a shared computer)</small></span></label>
          <button class="btn btn-primary btn-block" id="login-btn">Log in</button>
          <p class="hint" style="margin-top:14px">Your Student ID and first PIN are emailed to you when you book. Forgotten your PIN? Ask reservations or your trainer to reset it.</p>
          <a class="btn btn-block" href="#/book" style="margin-top:4px">New student? Book a course</a>
        </form>
      </div>`;
    const f = document.getElementById('login-form');
    const last = store.get('myaga_sid'); if (last) { f.sid.value = last; f.pin.focus(); }
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = document.getElementById('login-btn'); btn.disabled = true; btn.textContent = 'Checking…';
      const sid = f.sid.value.trim().toUpperCase();
      const remember = document.getElementById('remember').checked;
      const r = await api({ portal: 'login', studentId: sid, pin: f.pin.value.trim(), remember });
      if (!r.ok) return viewLogin(r.error);
      state.token = r.token; store.set('myaga_token', r.token); store.set('myaga_sid', sid);
      keep.set('myaga_device', remember && r.deviceToken ? r.deviceToken : null);
      if (r.mustChangePin) return viewChangePin(true);
      load();
    });
  }

  function viewChangePin(first) {
    $app.innerHTML = `
      <div class="login">
        <div class="hero"><img src="brand/logo-white.png" alt=""><h1>${first ? 'Choose your own PIN' : 'Change your PIN'}</h1>
          <div class="sub">${first ? 'Welcome! Replace the first-time PIN you received (usually by email when you booked) with a PIN only you know.' : 'Pick 6 numbers that are easy for you to remember.'}</div></div>
        <form class="card" id="pin-form">
          <div id="pin-msg"></div>
          <div class="fld"><label for="old">${first ? 'First-time PIN' : 'Current PIN'}</label>
            <input id="old" class="pin-input" type="password" inputmode="numeric" maxlength="6" autocomplete="current-password" required></div>
          <div class="fld"><label for="n1">New PIN</label>
            <input id="n1" class="pin-input" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password" required></div>
          <div class="fld"><label for="n2">New PIN again</label>
            <input id="n2" class="pin-input" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password" required></div>
          <button class="btn btn-primary btn-block" id="pin-btn">Save new PIN</button>
          ${first ? '' : '<button type="button" class="btn btn-block" style="margin-top:8px" id="pin-cancel">Cancel</button>'}
        </form>
      </div>`;
    const f = document.getElementById('pin-form');
    const cancel = document.getElementById('pin-cancel'); if (cancel) cancel.onclick = () => render();
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const m = document.getElementById('pin-msg');
      if (f.n1.value !== f.n2.value) { m.innerHTML = '<div class="err">The two new PINs are not the same.</div>'; return; }
      const btn = document.getElementById('pin-btn'); btn.disabled = true;
      const r = await authed({ portal: 'changePin', oldPin: f.old.value, newPin: f.n1.value });
      btn.disabled = false;
      if (!r.ok) { m.innerHTML = `<div class="err">${esc(r.error)}</div>`; return; }
      toast('Your new PIN is saved.');
      state.me ? render() : load();
    });
  }

  function logout(expired) {
    if (state.token && !expired) api({ portal: 'logout', token: state.token, deviceToken: keep.get('myaga_device') || '' });
    if (!expired) { keep.set('myaga_device', null); keep.set(CACHE_KEY, null); keep.set(HOME_KEY, null); }   // logging out forgets this device and its saved page
    state.token = ''; state.me = null; state.docs = null; store.set('myaga_token', '');
    viewLogin(expired ? 'Your session has ended. Please log in again.' : '');
  }

  // ---------- data ----------
  function showMe(r, stale) {
    state.me = r; state.stale = !!stale;
    document.getElementById('logout-btn').hidden = false;
    document.getElementById('top-name').textContent = r.student.firstNames + ' ' + r.student.surname;
    render();
  }
  async function load(prefetched) {
    if (!prefetched && !state.me) spinner();
    const r = prefetched || await authed({ portal: 'me' });
    if (!r.ok) {
      if (state.stale && !r.expired) { toast('Could not refresh your page. Showing what was saved on this phone.', true); return; }
      if (!r.expired) viewLogin(r.error); return;
    }
    if (r.mustChangePin) return viewChangePin(true);
    cacheMe(r);
    showMe(r, false);
    loadHome();
  }
  // Phase 2: documents, notes, materials, workbooks and Pocket Guide in ONE request (saved on remembered phones)
  const HOME_KEY = 'myaga_home';
  function applyHome(h, fromCache) {
    if (!h) return;
    if (h.pocketGuide) state.pg = h.pocketGuide.ok ? h.pocketGuide : null;
    if (h.docs) state.docs = h.docs.ok ? h.docs.docs : (state.docs || []);
    if (h.notes && (state.notes == null || fromCache)) state.notes = h.notes.ok ? h.notes.notes : null;   // never replace notes the student is editing
    if (h.materials) state.materials = h.materials.ok ? h.materials : null;
    if (h.workbooks) state.workbooks = h.workbooks.ok ? h.workbooks : null;
  }
  async function loadHome() {
    const h = await authed({ portal: 'home' });
    if (!h || !h.ok) return;
    if (keep.get('myaga_device')) { try { keep.set(HOME_KEY, JSON.stringify(h)); } catch (e) { } }
    applyHome(h);
    if (state.me && state.tab !== 'notes' && !location.hash.startsWith('#/wb')) render();
  }

  // ---------- main view ----------
  function render() {
    const s = state.me.student;
    const recs = R.build(s);
    const pending = (state.me.bookings || []).filter(b => b.status === 'Invited').length;
    const todoCount = recs.filter(r => r.priority !== 'low').length + pending;
    const notes = R.allComments(s);
    const courses = (s.coursesData || []).slice().sort((a, b) => String(b.startDate || '').localeCompare(String(a.startDate || '')));
    const ng = R.coursesOfType(s, 'Nature Guide')[0];
    const ngPct = ng ? overallPct(R.ngScores(s, ng)) : R.num(s.natureGuidePct);
    const walk = (s.lifetimeStats || {}).walkTotalHrs;

    const avatar = s.photoThumb ? `<img class="avatar" src="${esc(s.photoThumb)}" alt="">` : `<div class="avatar">${esc(initials(s))}</div>`;
    const quals = String(s.qualification || '').split(',').map(q => q.trim()).filter(Boolean);
    // Trainer feedback lives inside My progress; "notes" is now the student's own notes
    const openGoals = (state.notes || []).filter(n => n.kind === 'Goal' && !n.done).length;
    const tabs = [['overview', 'To do', IC.list, todoCount], ['progress', 'My progress', IC.chart], ['notes', 'My notes', IC.book, openGoals], ['details', 'My details', IC.user]];
    const next = nextStep();
    const hr = new Date().getHours(), hello = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    const cur = currentCourseLine(courses);

    $app.innerHTML = `
      ${DEMO ? '<div class="demo-banner">Demo mode: this is a made-up student, and nothing is saved.</div>' : ''}
      <section class="hero photo"${state.banner ? ` style="--hero-img:url('${esc(state.banner)}')"` : ''}>
        <div class="hero-row">${avatar}
          <div><h1>${hello}, ${esc(s.nickname || s.firstNames.split(' ')[0])}</h1>
            <div class="sub">${esc(s.firstNames)} ${esc(s.surname)} · Student ID ${esc(s.studentId)}${cur ? ' · ' + esc(cur) : ''}</div>
            ${quals.length ? `<div class="chips">${quals.map(q => `<span class="chip">${esc(q)}</span>`).join('')}</div>` : ''}</div>
        </div>
        ${next ? `<div class="next"><span class="next-chip ${next.tone}">${esc(next.status)}</span>${next.label ? `<button class="btn next-btn" data-next>${esc(next.label)}</button>` : ''}</div>` : ''}
      </section>
      <nav class="tabs">${tabs.map(([id, label, ic, n]) => `<button class="tab${state.tab === id ? ' on' : ''}" data-tab="${id}">${ic}<span>${label}</span>${n ? ` <span class="n">${n}</span>` : ''}</button>`).join('')}</nav>
      <div id="tab-body"></div>`;
    $app.querySelectorAll('.tab').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    const nb = $app.querySelector('[data-next]'); if (nb && next) nb.onclick = () => go(next.go);
    const body = document.getElementById('tab-body');
    if (state.tab === 'overview') { body.innerHTML = tabOverview(s, recs, courses, notes, { ngPct, walk }); wireBookings(body); wireHome(body); }
    if (state.tab === 'progress') body.innerHTML = tabProgress(s);
    if (state.tab === 'notes') { body.innerHTML = tabMyNotes(); wireMyNotes(body); }
    if (state.tab === 'details') { body.innerHTML = tabDetails(s); wireDetails(s); }
    if (state.tab === 'progress' || state.tab === 'details' || state.tab === 'notes') wireProgress(body);   // remember open sections
    const sa =document.getElementById('show-all'); if (sa) sa.onclick = () => { state.showAll = true; render(); };
    body.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { state.tab = b.dataset.go; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
  }

  function overallPct(scores) {
    const got = scores.filter(m => m.score != null);
    if (!got.length) return null;
    const sc = got.reduce((a, m) => a + m.score, 0), mx = got.reduce((a, m) => a + m.max, 0);
    return mx ? Math.round(sc / mx * 1000) / 10 : null;
  }

  function recList(recs) {
    if (!recs.length) return '<div class="all-good">You’re all up to date. Keep studying with the Pocket Guide!</div>';
    const SHOW = 6, more = recs.length - SHOW;
    return '<ul class="todo" id="todo">' + recs.map((r, i) => `
      <li class="${r.priority}"${i >= SHOW && !state.showAll ? ' hidden' : ''}><div class="dot">${r.priority === 'low' ? IC.check : r.priority === 'high' ? IC.alert : IC.up}</div>
        <div><span class="area">${esc(r.area)}</span><b>${esc(r.title)}</b>${r.text ? `<p>${esc(r.text)}</p>` : ''}
          ${r.actions.length ? `<div class="act">${r.actions.map(a => a.tab ? `<button class="btn" data-go="${a.tab}">${esc(a.label)}</button>`
            : `<a class="btn" href="${esc(a.href)}" target="_blank" rel="noopener">${esc(a.label)}</a>`).join('')}</div>` : ''}
        </div></li>`).join('') + '</ul>' +
      (more > 0 && !state.showAll ? `<div class="form-actions"><button class="btn" id="show-all">Show all ${recs.length}</button></div>` : '');
  }

  // Upcoming bookings: the student confirms or declines their place
  // One card per booking: all its 2-week parts together, with the invoice
  function myBookings() {
    const by = {}, out = [];
    (state.me.bookings || []).forEach(b => { const k = b.groupRef || b.bookingId; if (!by[k]) { by[k] = { parts: [] }; out.push(by[k]); } by[k].parts.push(b); });
    return out.map(g => {
      g.parts.sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)));
      const f = g.parts[0], last = g.parts[g.parts.length - 1], inv = g.parts.find(p => p.invoiceNo) || {};
      return Object.assign({}, f, { parts: g.parts, endDate: last.endDate || f.endDate, popOn: g.parts.map(p => p.popOn).filter(Boolean)[0] || '',
        invoiceNo: inv.invoiceNo || '', invoiceUrl: inv.invoiceUrl || '', invoiceTotal: inv.invoiceTotal || 0, amountPaid: inv.amountPaid || 0, invoiceCurrency: inv.invoiceCurrency || '' });
    });
  }
  const money = (cur, v) => ({ EUR: 'EUR', USD: 'USD', BWP: 'P' }[cur] || cur || '') + ' ' + (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function invoiceBox(b) {
    if (!b.invoiceNo) return '';
    const due = Math.max(0, (b.invoiceTotal || 0) - (b.amountPaid || 0));
    const status = !b.invoiceTotal ? '' : due > 0.004 ? `<span class="pill fail">Due ${esc(money(b.invoiceCurrency, due))}</span>` : '<span class="pill pass">✓ Paid in full</span>';
    return `<details class="mat-det inv-det"><summary><span>${IC.file} Invoice ${esc(b.invoiceNo)}</span>${status}</summary>
      <div class="inv-body">${b.invoiceTotal ? `<div class="kv"><span>Total</span><b>${esc(money(b.invoiceCurrency, b.invoiceTotal))}</b></div>
        <div class="kv"><span>Paid</span><b>${esc(money(b.invoiceCurrency, b.amountPaid))}</b></div>
        <div class="kv"><span>${due > 0.004 ? 'Still to pay' : 'Balance'}</span><b>${esc(money(b.invoiceCurrency, due))}</b></div>` : ''}
        <p class="hint" style="margin:6px 0 0">Use the invoice number <b>${esc(b.invoiceNo)}</b> as your payment reference.</p>
        ${b.invoiceUrl ? `<div class="form-actions"><a class="btn" href="${esc(b.invoiceUrl)}" target="_blank" rel="noopener">View invoice (PDF)</a></div>` : ''}</div></details>`;
  }
  function bookingCards() {
    const today = new Date().toISOString().slice(0, 10);
    const list = myBookings().filter(b => b.status === 'Invited' || !b.endDate || b.endDate >= today);
    if (!list.length) return '';
    return list.map(b => {
      const when = b.startDate ? fmtDate(b.startDate) + (b.endDate ? ' – ' + fmtDate(b.endDate) : '') : 'Dates to be confirmed';
      const head = `<div class="bk-when"><b>${esc(b.courseType)} · ${esc(b.parts.map(p => p.courseCode).join(' + '))}</b><span>${esc(when)}${b.parts.length > 1 ? ' · ' + b.parts.length + ' parts' : b.venue ? ' · ' + esc(b.venue) : ''}</span></div>` +
        (b.parts.length > 1 ? `<ul class="bk-parts">${b.parts.map(p => `<li>${esc(p.courseCode)} · ${esc(fmtDate(p.startDate))}${p.endDate ? ' – ' + esc(fmtDate(p.endDate)) : ''}${p.camp ? ' · ' + esc(p.camp) : ''}</li>`).join('')}</ul>` : '') + invoiceBox(b);
      // The place is confirmed once the deposit is received
      const popBtn = `<div class="form-actions"><button class="btn btn-primary" data-pop="${esc(b.bookingId)}">Upload proof of payment</button>${b.popOn ? `<span class="hint">✓ Proof of payment received ${esc(fmtDate(b.popOn))}</span>` : ''}</div>`;
      if (b.status === 'Deposit paid' || b.status === 'Paid in full') return `<div class="card full booking ok-b"><h2>${IC.check} Your place is confirmed</h2>${head}
        <p class="hint" style="margin:8px 0 0">${b.status === 'Paid in full' ? 'Paid in full, thank you.' : 'Deposit received, thank you.'} Before the course, please make sure your details, photo and passport copy are up to date.</p>
        ${b.status === 'Deposit paid' ? `<div class="form-actions"><button class="btn" data-pop="${esc(b.bookingId)}">Upload proof of payment for the balance</button></div>` : ''}</div>`;
      if (b.status === 'Confirmed' || b.status === 'Form received' || b.status === 'Invoiced') {
        const steps = ['Form received', 'Invoiced', 'Deposit paid', 'Place confirmed'], at = b.status === 'Invoiced' ? 1 : 0;
        return `<div class="card full booking"><h2>${IC.cal} Your booking</h2>${head}
          <div class="chips" style="margin-top:10px">${steps.map((s, i) => `<span class="badge ${i <= at ? 'pass' : 'pend'}">${i <= at ? '✓ ' : ''}${s}</span>`).join('')}</div>
          <p class="hint" style="margin:8px 0 0">${b.status === 'Invoiced' ? 'Your invoice has been sent. Please pay the deposit using your invoice number as the reference, then upload your proof of payment here.'
            : b.status === 'Confirmed' ? 'Thank you for confirming you will attend. Your place is confirmed once your deposit is received.'
            : 'Thank you for your booking. Reservations will send your invoice; your place is provisional until the deposit is paid.'}</p>
          ${b.status !== 'Form received' || b.popOn ? popBtn : ''}</div>`;
      }
      if (b.status === 'Released') return `<div class="card full booking no-b"><h2>${IC.alert} This provisional booking was released</h2>${head}
        <p class="hint" style="margin:8px 0 0">We didn’t receive your deposit, so the place was freed for another student. Still want to come? Email <a href="mailto:reservations@guidetrainingcourses.com">reservations@guidetrainingcourses.com</a> and we’ll re-book you: your details are kept.</p></div>`;
      if (b.status === 'Declined' || b.status === 'Cancelled') return `<div class="card full booking no-b"><h2>${IC.alert} ${b.status === 'Cancelled' ? 'This booking was cancelled' : 'You declined this course'}</h2>${head}
        <p class="hint" style="margin:8px 0 0">Changed your mind? Contact AGA reservations and we’ll do our best to help.</p></div>`;
      return `<div class="card full booking" data-bk="${esc(b.bookingId)}"><h2>${IC.cal} Please confirm your place</h2>${head}
        <div class="form-actions"><button class="btn btn-primary" data-resp="Confirmed">Yes, I’ll be there</button>
          <button class="btn" data-resp="Declined">I can’t attend</button></div>
        <div class="decline" hidden><div class="fld" style="margin-top:12px"><label>Please tell us why</label>
          <input maxlength="300" placeholder="e.g. new job, family reasons, need a later date"></div>
          <div class="form-actions"><button class="btn btn-primary" data-send>Send</button><button class="btn" data-cancel>Cancel</button></div></div></div>`;
    }).join('');
  }
  function wireBookings(root) {
    // "Upload proof of payment": go to My documents with the type preselected
    root.querySelectorAll('[data-pop]').forEach(btn => btn.onclick = () => {
      state.popBooking = btn.dataset.pop; state.tab = 'details'; state.open = state.open || {}; state.open['d-docs'] = true; render();
      const sel = document.getElementById('doc-type'); if (sel) sel.value = 'Proof of payment';
      const card = sel && sel.closest('.card'); if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      toast('Choose your proof of payment file (PDF or photo).');
    });
    root.querySelectorAll('[data-bk]').forEach(card => {
      const id = card.dataset.bk, dec = card.querySelector('.decline');
      const send = async (response, reason) => {
        card.querySelectorAll('button').forEach(b => b.disabled = true);
        const r = await authed({ portal: 'respondBooking', bookingId: id, response, reason });
        if (!r.ok) { toast(r.error, true); card.querySelectorAll('button').forEach(b => b.disabled = false); return; }
        const b = state.me.bookings.find(x => x.bookingId === id); if (b) b.status = r.status;
        toast(r.status === 'Confirmed' ? 'Thank you, your place is confirmed!' : 'Thank you for letting us know.');
        render();
      };
      card.querySelector('[data-resp=Confirmed]').onclick = () => send('Confirmed');
      card.querySelector('[data-resp=Declined]').onclick = () => { dec.hidden = false; dec.querySelector('input').focus(); };
      card.querySelector('[data-cancel]').onclick = () => { dec.hidden = true; };
      card.querySelector('[data-send]').onclick = () => {
        const why = dec.querySelector('input').value.trim();
        if (!why) { toast('Please tell us why you can’t attend.', true); return; }
        send('Declined', why);
      };
    });
  }

  // Course materials (manual, workbooks, apps): open once the deposit is received
  function materialsCard() {
    const m = state.materials;
    if (!m || !(state.me.bookings || []).length) return '';
    if (m.locked) return `<div class="card full"><h2>${IC.file} Course materials 🔒</h2><p class="hint" style="margin:0">${esc(m.message)}</p></div>`;
    const list = m.materials || [];
    if (!list.length) return `<div class="card full"><h2>${IC.file} Course materials</h2><p class="hint" style="margin:0">${esc(m.message || '')}</p></div>`;
    // Tidy groups, each folds open on its own: the 13 printable workbooks get their own group
    const groups = {}, order = [];
    const add = (g, x) => { if (!groups[g]) { groups[g] = []; order.push(g); } groups[g].push(x); };
    list.forEach(x => add(/^Workbook \d/i.test(x.name) ? 'Nature Guide workbooks (PDF to download or print)' : x.group === 'All courses' ? 'For every course: books, apps, maps and forms' : x.group + ' course', x));
    order.sort((a, b) => (/^For every/.test(a) ? 0 : /workbooks/.test(a) ? 2 : 1) - (/^For every/.test(b) ? 0 : /workbooks/.test(b) ? 2 : 1));
    const html = order.map(g => `<details class="mat-det"><summary><span>${esc(g)}</span><span class="mat-n">${groups[g].length}</span></summary>
      <ul class="mat-list">${groups[g].map(x => `<li>${IC.file}<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a></li>`).join('')}</ul></details>`).join('');
    return `<div class="card full"><h2>${IC.file} Course materials</h2><p class="hint">Your manual, workbooks and apps for your course. Tap a group to open it.</p>${html}</div>`;
  }

  // Apps and course links open once a deposit is received. Students with past courses and
  // no booking on the new system (our earlier students) keep their access.
  function unlocked() {
    const bks = state.me.bookings || [];
    if (bks.some(b => b.status === 'Deposit paid' || b.status === 'Paid in full')) return true;
    return !bks.length && (state.me.student.coursesData || []).length > 0;
  }
  // The student's Pocket Guide progress (from "Submit my progress" and live sightings in the app).
  // Students who use the app without a My AGA page are never shown anywhere; nothing changes for them.
  function pgProgress() {
    const p = state.pg;
    if (!p) return '<p class="hint">Quizzes, the manual and exam practice, all in the AGA Pocket Guide.</p>';
    if (!p.linked) return `<p class="hint">Quizzes, the manual and exam practice, all in the AGA Pocket Guide. To see your progress here, open the Pocket Guide, go to <b>Progress</b> and tap <b>Submit my progress</b> with your Omang / passport number (the same one as on your profile).</p>`;
    const st = p.study, tile = (v, l) => `<div class="pg-t"><b>${esc(v)}</b><span>${esc(l)}</span></div>`;
    const lists = st ? st.lists.slice().sort((a, b) => b.practised - a.practised).slice(0, 8) : [];
    return `<p class="hint">Your study in the Pocket Guide${st && st.lastSub ? ` · last sent ${esc(fmtDate(st.lastSub))}` : ''}. Send your latest with <b>Submit my progress</b> in the app.</p>
      <div class="pg-tiles">${tile(st ? st.points : 0, 'points')}${tile(st ? st.mastered : 0, 'mastered')}${tile(st ? st.accuracy + '%' : '–', 'correct')}${tile(p.sightings.species, 'species seen')}</div>
      ${lists.length ? '<div class="bars">' + lists.map(l => { const pr = Math.round(100 * l.practised / (l.total || 1)), ms = Math.round(100 * l.mastered / (l.total || 1));
        return `<div class="bar-row" title="${l.practised} of ${l.total} practised, ${l.mastered} mastered (3 right in a row)"><span class="lbl">${esc(l.title)}</span><span class="val">${l.practised}/${l.total}</span>
          <div class="bar pg-bar"><i class="pr" style="width:${pr}%"></i><i class="ms" style="width:${ms}%"></i></div></div>`; }).join('') + '</div>' +
        '<p class="hint" style="margin:6px 0 0"><span class="pg-key pr"></span> practised <span class="pg-key ms"></span> mastered (3 right in a row)</p>' : ''}
      ${p.exams.length ? `<h3>Exam practice</h3><ul class="pg-list">${p.exams.slice(0, 3).map(x => `<li><span>${esc(fmtDate(x.date))}</span><b>${esc(x.score || (x.correct + '/' + x.n))}</b></li>`).join('')}</ul>` : ''}
      ${p.sightings.count ? `<h3>Sightings · ${p.sightings.count} logged</h3><p class="pg-sight">${p.sightings.recent.slice(0, 6).map(x => esc(x.name)).join(' · ')}</p>` : ''}`;
  }
  // ---------- home screen (To do tab): banner next step, tiles, up next, to-do, My Portal ----------
  const todayIso = () => new Date().toISOString().slice(0, 10);
  const addDays = (iso, n) => { const d = new Date(String(iso).slice(0, 10) + 'T00:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const activeBookings = () => myBookings().filter(b => !/Released|Declined|Cancelled/.test(b.status) && (!b.endDate || b.endDate >= todayIso()));
  function currentCourseLine(courses) {
    const b = activeBookings()[0];
    if (b) return `${b.courseType} · ${b.parts.map(p => p.courseCode).join(' + ')}${b.startDate ? ' · ' + fmtDate(b.startDate) + (b.endDate ? ' – ' + fmtDate(b.endDate) : '') : ''}`;
    const c = courses[0]; return c ? `${c.type || 'Course'} · ${c.code}` : '';
  }
  function nextWorkbook() {
    const w = state.workbooks; if (!w || w.locked || !w.workbooks) return null;
    return w.workbooks.find(x => x.status === 'In progress') || w.workbooks.find(x => x.status !== 'Submitted' && x.examinable) || null;
  }
  // The one thing that matters now, shown in the banner
  function nextStep() {
    const b = activeBookings()[0];
    if (b) {
      if (b.status === 'Invited') return { tone: 'warn', status: 'Please confirm your place', label: 'Confirm my place', go: { scroll: 'c-bk' } };
      if (b.status === 'Form received') return { tone: 'info', status: 'Booking received · invoice on its way', label: 'View my booking', go: { scroll: 'c-bk' } };
      if (b.status === 'Confirmed' || b.status === 'Invoiced') return b.popOn
        ? { tone: 'info', status: 'Proof of payment received · being checked', label: 'View my booking', go: { scroll: 'c-bk' } }
        : { tone: 'warn', status: (b.invoiceNo ? 'Invoiced' : 'Provisional') + ' · deposit due', label: 'Upload proof of payment', go: { pop: b.bookingId } };
      const w = nextWorkbook();
      const due = Math.max(0, (b.invoiceTotal || 0) - (b.amountPaid || 0));
      if (b.status === 'Deposit paid' && due > 0.004) return { tone: 'ok', status: 'Place confirmed · balance ' + money(b.invoiceCurrency, due), label: 'Upload proof of payment', go: { pop: b.bookingId } };
      return { tone: 'ok', status: 'Place confirmed', label: w ? (w.status === 'In progress' ? 'Continue' : 'Start') + ' Workbook ' + w.chapter : 'Getting ready', go: w ? { href: '#/wb/' + w.id } : { scroll: 'c-ready' } };
    }
    const n = R.build(state.me.student).filter(r => r.priority === 'high').length;
    return n ? { tone: 'warn', status: n + ' thing' + (n === 1 ? '' : 's') + ' need' + (n === 1 ? 's' : '') + ' attention', label: 'See my to-do list', go: { scroll: 'c-todo' } } : null;
  }
  function openPop(id) {
    state.popBooking = id; state.tab = 'details'; state.open = state.open || {}; state.open['d-docs'] = true; render();
    const sel = document.getElementById('doc-type'); if (sel) sel.value = 'Proof of payment';
    const card = sel && sel.closest('.card'); if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    toast('Choose your proof of payment file (PDF or photo).');
  }
  // go: { tab, open } | { scroll } | { pop } | { href }
  function go(t) {
    if (!t) return;
    if (t.pop) return openPop(t.pop);
    if (t.href) { if (/^#/.test(t.href)) location.hash = t.href; else window.open(t.href, '_blank', 'noopener'); return; }
    if (t.tab) { state.tab = t.tab; if (t.open) { state.open = state.open || {}; state.open[t.open] = true; } render(); const el = t.open && document.querySelector(`[data-sec="${t.open}"]`); (el || document.body).scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (t.scroll) { if (state.tab !== 'overview') { state.tab = 'overview'; render(); } const el = document.getElementById(t.scroll); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  }
  // Dates from the booking: deposit reminder and release (Release.js: 10 and 14 days), "Before you arrive" (35 days), course dates
  function upcoming() {
    const today = todayIso(), out = [];
    activeBookings().forEach(b => {
      const open = /Form received|Confirmed|Invoiced/.test(b.status) && !b.popOn && !b.company && b.bookedOn;
      if (open) {
        const rem = b.reminderOn || addDays(b.bookedOn, 10);
        out.push({ date: rem, text: 'Deposit reminder', tone: 'a' });
        const rel = addDays(b.bookedOn, 14), rel2 = addDays(rem, 4);
        out.push({ date: rel > rel2 ? rel : rel2, text: 'Place released if no deposit', tone: 'a' });
      }
      if (b.startDate) {
        out.push({ date: addDays(b.startDate, -35), text: '"Before you arrive" email', tone: 'c' });
        b.parts.forEach((p, i) => { if (p.startDate) out.push({ date: p.startDate, text: (b.parts.length > 1 ? 'Part ' + (i + 1) + ' starts' : 'Course starts') + (p.camp || b.venue ? ' · ' + (p.camp || b.venue) : ''), tone: 'b' }); });
        if (b.endDate) out.push({ date: b.endDate, text: 'Course ends', tone: 'b' });
      }
    });
    return out.filter(e => e.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);
  }
  function upNextHtml() {
    const ev = upcoming(); if (!ev.length) return '';
    const today = todayIso();
    return `<div class="card full" id="c-next"><h2>${IC.cal} Up next</h2><div class="upnext">${ev.map(e => {
      const d = new Date(e.date + 'T00:00:00'), days = Math.round((d - new Date(today + 'T00:00:00')) / 864e5);
      return `<div class="un ${e.tone}"><div class="un-d"><b>${d.getDate()}</b><span>${d.toLocaleDateString('en-GB', { month: 'short' })}</span></div>
        <div class="un-t"><b>${esc(e.text)}</b><span>${d.toLocaleDateString('en-GB', { weekday: 'long' })} · ${days === 0 ? 'today' : days === 1 ? 'tomorrow' : 'in ' + days + ' days'}</span></div></div>`; }).join('')}</div></div>`;
  }
  function tilesHtml(t) {
    const w = state.workbooks, wbDone = w && !w.locked && w.workbooks ? w.workbooks.filter(x => x.status === 'Submitted').length : null;
    const wbAll = w && w.workbooks ? w.workbooks.filter(x => x.examinable).length || w.workbooks.length : 13, nw = nextWorkbook();
    const pg = state.pg && state.pg.study;
    const tile = (cls, go, k, v, s, pct, extra) => `<button class="tile ${cls}" data-goto='${esc(JSON.stringify(go))}'${extra || ''}><span class="k">${k}</span><span class="v">${v}</span>${pct != null ? `<span class="tbar"><i style="width:${Math.max(0, Math.min(100, pct))}%"></i></span>` : ''}<span class="s">${s}</span></button>`;
    return `<div class="tiles">
      ${tile('t1', { tab: 'progress' }, 'Nature Guide theory', t.ngPct != null ? t.ngPct + '%' : '—', 'pass mark ' + CFG.PASS_MARK + '%', t.ngPct)}
      ${tile('t2', { scroll: 'c-wb' }, 'Digital workbooks', w && w.locked ? '🔒' : wbDone != null ? wbDone + '/' + wbAll : '—', w && w.locked ? 'open after your deposit' : nw ? 'next: ' + esc(nw.chapter + ' ' + nw.title) : wbDone != null ? 'all submitted' : 'loading…', wbDone != null ? 100 * wbDone / wbAll : null)}
      ${tile('t3 ph pg', { scroll: 'c-pg' }, 'Pocket Guide', pg ? esc(pg.points) : '—', pg ? 'points · ' + pg.accuracy + '% correct' : 'study app progress', null)}
      ${tile('t4 ph walk', { tab: 'progress', open: 'walk' }, 'Walking hours', t.walk ? esc(t.walk) : '—', 'across your courses', null)}
    </div>`;
  }
  function readyHtml(s) {
    const b = activeBookings()[0]; if (!b) return '';
    const docs = state.docs, paid = /Deposit paid|Paid in full/.test(b.status);
    const missing = ['cellNumber', 'email', 'dateOfBirth', 'omangPassport', 'nationality'].filter(k => !s[k]).length;
    const passport = docs ? docs.some(d => /passport|omang/i.test(d.name)) : null;
    const row = (ok, text, go, btn) => `<li><i class="${ok ? 'y' : ok === null ? 'w' : 'n'}">${ok ? '✓' : ok === null ? '…' : '!'}</i><span>${text}</span>${!ok && go ? `<button class="lnk" data-goto='${esc(JSON.stringify(go))}'>${btn}</button>` : ''}</li>`;
    const docsRows = (state.me.readyDocs || []).map(d => `<li><i class="d">${IC.file}</i><span>${esc(d.title)}</span><a class="lnk" href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.action || 'Open')}</a></li>`).join('');
    return `<div class="side-card" id="c-ready"><h3>Getting ready</h3><ul class="ready">
      ${row(!missing, 'Personal details' + (missing ? ` (${missing} missing)` : ''), { tab: 'details', open: 'd-personal' }, 'Complete')}
      ${row(!!s.photoUrl, 'Profile photo', { tab: 'details', open: 'd-photo' }, 'Upload')}
      ${row(passport, 'Passport / Omang copy', { tab: 'details', open: 'd-docs' }, 'Upload')}
      ${row(paid || (b.popOn ? null : false), paid ? 'Deposit received' : b.popOn ? 'Proof of payment being checked' : 'Deposit and proof of payment', { pop: b.bookingId }, 'Upload')}
      ${docsRows}</ul></div>`;
  }
  function portalHtml() {
    const b = activeBookings()[0], open = unlocked(), pgUrl = CFG.POCKET_GUIDE;
    const needPop = b && (/Confirmed|Invoiced/.test(b.status) && !b.popOn || (b.status === 'Deposit paid' && (b.invoiceTotal || 0) - (b.amountPaid || 0) > 0.004));
    const icon = (svg, label, go) => `<button class="pico" data-goto='${esc(JSON.stringify(go))}'>${svg}<span>${label}</span></button>`;
    const P = {
      pen: '<svg viewBox="0 0 24 24"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
      eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
      clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
      award: '<svg viewBox="0 0 24 24"><circle cx="12" cy="9" r="5"/><path d="M8.5 13.5 7 21l5-3 5 3-1.5-7.5"/></svg>'
    };
    return `<aside class="portal">
      <h3>My Portal</h3>
      ${needPop ? `<button class="btn btn-primary btn-block" data-goto='${esc(JSON.stringify({ pop: b.bookingId }))}'>Upload proof of payment</button>` : ''}
      ${b && b.invoiceUrl ? `<a class="btn btn-block" href="${esc(b.invoiceUrl)}" target="_blank" rel="noopener">View invoice (PDF)</a>` : ''}
      <div class="picons">
        ${icon(P.pen, 'Workbooks', { scroll: 'c-wb' })}
        ${icon(IC.file, 'Materials', { scroll: 'c-mat' })}
        ${icon(P.eye, 'Pocket Guide', open ? { href: pgUrl } : { scroll: 'c-pg' })}
        ${icon(P.clock, 'Exam practice', open ? { href: pgUrl + '#/exam' } : { scroll: 'c-pg' })}
        ${icon(IC.chart, 'My results', { tab: 'progress' })}
        ${icon(IC.book, 'Notes & goals', { tab: 'notes' })}
        ${icon(IC.file, 'Documents', { tab: 'details', open: 'd-docs' })}
        ${icon(P.award, 'Certificates', { tab: 'details', open: 'd-reg' })}
      </div>
      ${readyHtml(state.me.student)}
      <p class="help">Questions? <b>reservations@guidetrainingcourses.com</b></p>
    </aside>`;
  }
  function todoHtml(recs) {
    const groups = { high: 'Needs attention', medium: 'Coming up', low: 'Done well' };
    const counts = {}; Object.keys(groups).forEach(k => { counts[k] = recs.filter(r => r.priority === k).length; });
    if (!state.todoTab || !counts[state.todoTab]) state.todoTab = Object.keys(groups).find(k => counts[k]) || 'high';
    const list = recs.filter(r => r.priority === state.todoTab);
    return `<div class="card full" id="c-todo"><h2>${IC.list} Your to-do list</h2>
      <p class="hint">Made from your latest results, trainer scores and profile.</p>
      ${recs.length ? `<div class="todo-tabs">${Object.keys(groups).map(k => `<button class="tt ${k}${state.todoTab === k ? ' on' : ''}" data-tt="${k}"${counts[k] ? '' : ' disabled'}>${groups[k]} <span>${counts[k]}</span></button>`).join('')}</div>` : ''}
      ${recList(list)}</div>`;
  }
  function notices() {
    return (state.me.notices || []).map(n => `<div class="notice">${IC.alert}<div>${n.course && !/^all$/i.test(n.course) ? `<b>${esc(n.course)}:</b> ` : ''}${esc(n.text)}</div></div>`).join('');
  }
  function wireHome(root) {
    root.querySelectorAll('[data-goto]').forEach(b => b.onclick = () => { try { go(JSON.parse(b.dataset.goto)); } catch (e) { } });
    root.querySelectorAll('[data-tt]').forEach(b => b.onclick = () => { state.todoTab = b.dataset.tt; state.showAll = false; render(); const el = document.getElementById('c-todo'); if (el) el.scrollIntoView({ block: 'nearest' }); });
  }
  function tabOverview(s, recs, courses, notes, t) {
    const latestNote = notes[0];
    const wbs = state.workbooks, wbCard = wbs && window.MyAgaWorkbook ? window.MyAgaWorkbook.card(wbs.workbooks, wbs.locked, wbs.message) : '';
    return `<div class="home"><div class="home-main">${notices()}${tilesHtml(t)}<div class="grid">
      <div class="full" id="c-bk">${bookingCards()}</div>
      ${upNextHtml()}
      ${todoHtml(recs)}
      <div class="card"><h2>${IC.cal} Your courses</h2>
        ${courses.length ? '<ul class="courses">' + courses.map(c => `<li class="course"><div class="ic">${c.type === 'Trails Guide' ? 'TG' : 'NG'}</div>
          <div><b>${esc(c.type || 'Course')} · ${esc(c.code)}</b><span>${esc(fmtDate(c.startDate))}${c.endDate ? ' – ' + esc(fmtDate(c.endDate)) : ''}${c.venue ? ' · ' + esc(c.venue) : ''}${c.trainer ? ' · ' + esc(c.trainer) : ''}</span></div></li>`).join('') + '</ul>'
          : '<p class="hint">No courses recorded yet.</p>'}</div>
      <div class="card"><h2>${IC.chat} Latest from your trainer</h2>
        ${latestNote ? noteHtml(latestNote, true) + `<div class="form-actions"><button class="btn" data-go="progress">${notes.length > 1 ? 'See all ' + notes.length + ' notes in My progress' : 'See My progress'}</button></div>` : '<p class="hint">No trainer notes yet.</p>'}</div>
      <div class="full" id="c-wb">${wbCard}</div>
      <div class="full" id="c-mat">${materialsCard()}</div>
      ${unlocked() ? `<div class="card full" id="c-pg"><h2>${IC.book} Pocket Guide</h2>
        ${pgProgress()}
        <div class="form-actions" style="margin-top:0">
          <a class="btn btn-primary" href="${esc(CFG.POCKET_GUIDE)}" target="_blank" rel="noopener">Open Pocket Guide</a>
          <a class="btn" href="${esc(CFG.POCKET_GUIDE)}#/exam" target="_blank" rel="noopener">Exam practice</a>
          <a class="btn" href="${esc(CFG.POCKET_GUIDE)}#/weak" target="_blank" rel="noopener">My weak spots</a></div></div>`
        : `<div class="card full" id="c-pg"><h2>${IC.book} Study tools 🔒</h2><p class="hint" style="margin:0">The Pocket Guide, quizzes and exam practice open here once your deposit has been received.</p></div>`}
    </div></div>${portalHtml()}</div>`;
  }

  function bars(rows, opts) {
    opts = opts || {};
    return '<div class="bars">' + rows.map(r => {
      const p = opts.ten ? (r.score == null ? null : r.score * 10) : r.pct;
      const cls = p == null ? 'none' : p >= (opts.ten ? 70 : CFG.PASS_MARK) ? '' : p >= 50 ? 'mid' : 'low';
      const val = r.score == null ? '—' : opts.ten ? r.score + '/10' : r.pct + '%';
      return `<div class="bar-row" title="${r.score == null ? 'Not assessed yet' : opts.ten ? r.score + ' out of 10' : r.score + ' out of ' + r.max}"><span class="lbl">${esc(r.label)}</span><span class="val">${val}</span>
        <div class="bar"><i class="${cls}" style="width:${p == null ? 0 : Math.min(100, p)}%"></i>${opts.ten ? '' : `<span class="pass" style="left:${CFG.PASS_MARK}%"></span>`}</div></div>`;
    }).join('') + '</div>';
  }
  const badge = p => p == null ? '<span class="badge pend">Not yet</span>' : p >= CFG.PASS_MARK ? '<span class="badge pass">PASS ' + p + '%</span>' : '<span class="badge fail">' + p + '%</span>';

  // ---------- My progress: one student record, in sections that open with a tap ----------
  // Each section header shows the result at a glance; inside are the scores and the
  // trainer's feedback for that area. Open sections stay open when the page redraws.
  const pill = (state, text) => `<span class="pill ${state}">${text}</span>`;
  const pctPill = p => p == null ? pill('pend', 'Not assessed') : p >= CFG.PASS_MARK ? pill('pass', '✓ ' + p + '%') : pill('fail', p + '%');
  const tenPill = v => v == null ? pill('pend', 'Not assessed') : v >= R.ATTR_PASS ? pill('pass', '✓ ' + v + '/10') : pill('fail', v + '/10');
  const notesChip = n => n ? `<span class="pill note-n" title="Trainer feedback">${IC.chat}${n}</span>` : '';
  function sec(id, icon, title, sub, right, body, nested) {
    const open = state.open && state.open[id];
    return `<details class="sec${nested ? ' sub' : ''}" data-sec="${esc(id)}"${open ? ' open' : ''}><summary>
      ${icon ? `<span class="sec-ic">${icon}</span>` : ''}<span class="sec-t"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span>
      <span class="sec-r">${right}</span></summary><div class="sec-b">${body}</div></details>`;
  }
  function noteHtml(n, showArea) {
    return `<div class="note"><div class="meta">${showArea ? `<b>${esc(n.area)}</b> · ` : ''}${n.trainer ? '<b>' + esc(n.trainer) + '</b>' : 'Trainer'}${n.course ? ' · ' + esc(n.course) : ''}${n.date ? ' · ' + esc(fmtDate(n.date)) : ''}</div><p>${esc(n.text)}</p></div>`;
  }
  function feedback(list, title) {
    if (!list.length) return '';
    return `<div class="fb"><h4>${IC.chat} ${title || 'Trainer feedback'}</h4><div class="notes">${list.map(n => noteHtml(n)).join('')}</div></div>`;
  }
  function tenBars(rows) {
    return '<div class="bars">' + rows.map(r => {
      const cls = r.score == null ? 'none' : r.score >= R.ATTR_PASS ? '' : r.score >= 5 ? 'mid' : 'low';
      return `<div class="bar-row"><span class="lbl">${esc(r.label)}</span><span class="val">${r.score == null ? '—' : r.score + '/10'}</span>
        <div class="bar"><i class="${cls}" style="width:${r.score == null ? 0 : Math.min(100, r.score * 10)}%"></i><span class="pass" style="left:${R.ATTR_PASS * 10}%"></span></div></div>`;
    }).join('') + '</div>';
  }

  function tabProgress(s) {
    const notes = R.allComments(s);
    const by = k => notes.filter(n => [].concat(k).includes(n.key));
    const out = [];
    const notYet = '<p class="hint" style="margin:0">Your marks appear here as soon as your trainer captures them.</p>';

    // Nature Guide theory: one section per course
    const ngCourses = R.coursesOfType(s, 'Nature Guide');
    const ngNotes = by('ngComments');
    ngCourses.forEach((c, i) => {
      const sc = R.ngScores(s, c), p = overallPct(sc), has = sc.some(m => m.score != null);
      const mine = ngNotes.filter(n => n.course === c.code || (!n.course && i === 0));
      const prac = c.assessment && c.assessment.natureGuidePractical;
      out.push(sec('ng-' + c.code, IC.book, 'Nature Guide theory', esc(c.code) + ' · ' + esc(fmtDate(c.startDate)), pctPill(has ? p : null) + notesChip(mine.length),
        (has ? `<p class="hint">Pass mark ${CFG.PASS_MARK}% (the line on each bar).</p>${bars(sc)}` : notYet) +
        (prac ? `<div class="kv"><span>Practical</span><b>${esc(prac)}</b></div>` : '') + feedback(mine)));
    });
    if (!ngCourses.length && s.modules && Object.values(s.modules).some(v => v)) {
      const sc = R.ngScores(s, null);
      out.push(sec('ng-legacy', IC.book, 'Nature Guide theory', '', pctPill(overallPct(sc)) + notesChip(ngNotes.length), bars(sc) + feedback(ngNotes)));
    }

    // Trails Guide theory and rifle handling
    const arhNotes = by('arhComments');
    R.coursesOfType(s, 'Trails Guide').forEach((c, i) => {
      const sc = R.trailsScores(s, c), has = sc.some(m => m.score != null), arh = (c.assessment && c.assessment.arh) || {};
      const comp = R.ARH.filter(([k]) => arh[k] === 'Yes').length, done = R.ARH.filter(([k]) => arh[k] === 'Yes' || arh[k] === 'No').length;
      const mine = arhNotes.filter(n => n.course === c.code || (!n.course && i === 0));
      out.push(sec('tg-' + c.code, IC.walk, 'Trails Guide & rifle handling', esc(c.code) + ' · ' + esc(fmtDate(c.startDate)),
        pctPill(has ? overallPct(sc) : null) + (done ? pill(comp === R.ARH.length ? 'pass' : 'fail', 'ARH ' + comp + '/' + R.ARH.length) : '') + notesChip(mine.length),
        (has ? `<p class="hint">Theory pass mark ${CFG.PASS_MARK}%.</p>${bars(sc)}` : notYet) +
        `<h4>Advanced Rifle Handling</h4><table class="tbl">${R.ARH.map(([k, l]) => `<tr><td>${esc(l)}</td><td class="num">${arh[k] === 'Yes' ? '<span class="badge pass">Competent</span>' : arh[k] === 'No' ? '<span class="badge fail">Not yet</span>' : '<span class="badge pend">—</span>'}</td></tr>`).join('')}</table>` +
        feedback(mine)));
    });

    // Attributes and guiding skills: each section passes at 7.5/10, overall at 75%
    const attrNoteKey = { attributes: 'attrGenericComments', comm: 'attrCommComments', guiding: 'attrGuidingComments' };
    const secs = ['attributes', 'comm', 'guiding'].map(g => R.attrSection(s, g)).filter(x => x.avg != null || by(attrNoteKey[x.key]).length);
    if (secs.length) {
      const overall = R.attrOverall(s), codes = [...new Set(secs.map(x => x.course && x.course.code).filter(Boolean))];
      const inner = secs.map(x => {
        const mine = by(attrNoteKey[x.key]);
        const weak = x.rows.filter(r => r.score != null && r.score < R.ATTR_PASS && R.TIPS[r.key]);
        return sec('at-' + x.key, '', esc(x.label), x.avg != null ? 'average of ' + x.rows.filter(r => r.score != null).length + ' scores' : '', tenPill(x.avg) + notesChip(mine.length),
          (x.avg != null ? tenBars(x.rows) : notYet) +
          (weak.length ? `<div class="tips"><h4>${IC.up} How to improve</h4><ul>${weak.map(r => `<li><b>${esc(r.label)}</b> ${esc(R.TIPS[r.key])}</li>`).join('')}</ul></div>` : '') +
          feedback(mine), true);
      }).join('');
      const allMine = secs.reduce((a, x) => a + by(attrNoteKey[x.key]).length, 0);
      out.push(sec('attr', IC.star, 'Attributes & guiding skills', 'Scored 1–10 by your trainer' + (codes.length ? ' · ' + esc(codes.join(', ')) : ''),
        pctPill(overall) + notesChip(allMine),
        `<p class="hint">Pass mark: an average of <b>${R.ATTR_PASS}/10</b> in each section, and <b>${CFG.PASS_MARK}%</b> overall. Tap a section for the scores.</p>${inner}`));
    }

    // Walking hours and encounters
    const ls = s.lifetimeStats || {}, e = ls.encounters || {}, encNotes = by('encComments');
    const encRows = [['eb', 'Elephant bull'], ['ec', 'Elephant cow'], ['bb', 'Buffalo bull'], ['bc', 'Buffalo cow'], ['lion', 'Lion / leopard']];
    if (ls.walkTotalHrs || Object.values(e).some(v => +v) || encNotes.length) out.push(sec('walk', IC.walk, 'Walking & encounters', 'Totals across all your courses',
      (ls.walkTotalHrs ? pill('info', esc(ls.walkTotalHrs) + ' hrs') : '') + notesChip(encNotes.length),
      `<table class="tbl"><tr><th>Walking hours</th><th class="num">Hours</th></tr>
        <tr><td>Lead</td><td class="num">${esc(ls.walkLeadHrs || 0)}</td></tr><tr><td>Back-up</td><td class="num">${esc(ls.walkBackupHrs || 0)}</td></tr>
        <tr><td>Participant</td><td class="num">${esc(ls.walkParticipHrs || 0)}</td></tr><tr><td><b>Total</b></td><td class="num"><b>${esc(ls.walkTotalHrs || 0)}</b></td></tr></table>
      <h4>Dangerous game encounters on foot</h4><div class="scroll-x"><table class="tbl"><tr><th></th><th class="num">Lead</th><th class="num">Back-up</th><th class="num">Participant</th></tr>
        ${encRows.map(([k, l]) => `<tr><td>${l}</td><td class="num">${esc(e[k + 'Lead'] || 0)}</td><td class="num">${esc(e[k + 'Bu'] || 0)}</td><td class="num">${esc(e[k + 'Part'] || 0)}</td></tr>`).join('')}</table></div>` + feedback(encNotes)));

    // Benchmarking
    const bm = (s.benchmarkingData || []).slice().sort((a, b) => String(b.year).localeCompare(String(a.year)));
    if (bm.length) out.push(sec('bench', IC.chart, 'Benchmarking exams', 'The yearly industry benchmarking exam · latest ' + esc(bm[0].year),
      pctPill(R.pct(bm[0].overallScore, bm[0].overallMax)),
      `<div class="scroll-x"><table class="tbl"><tr><th>Year</th><th class="num">Theory</th><th class="num">Slides</th><th class="num">Sounds</th><th class="num">Overall</th></tr>
      ${bm.map(b => `<tr><td>${esc(b.year)}</td>${['theory', 'slides', 'sounds', 'overall'].map(k => { const p = R.pct(b[k + 'Score'], b[k + 'Max']); return `<td class="num">${p == null ? '—' : badge(p)}</td>`; }).join('')}</tr>`).join('')}</table></div>`));

    // General trainer feedback (not tied to one area)
    const gen = by('generalComments');
    if (gen.length) out.push(sec('general', IC.chat, 'General trainer feedback', 'Overall comments from your trainers', notesChip(gen.length), feedback(gen, 'Feedback')));

    // (Registration & certificates now live under My details)

    if (!out.length) return '<div class="grid"><div class="card full"><p class="hint">No results have been recorded yet. They appear here as soon as your trainer captures them.</p></div></div>';
    return `<div class="grid"><div class="card full record"><div class="rec-head"><h2>${IC.chart} My progress</h2>
        <div class="rec-tools"><button class="btn" data-all="open">Open all</button><button class="btn" data-all="close">Close all</button></div></div>
      <p class="hint">Your results and your trainers’ feedback, section by section. Tap a section to open it.</p>${out.join('')}</div></div>`;
  }
  function wireProgress(body) {
    body.querySelectorAll('details.sec').forEach(d => d.addEventListener('toggle', () => { state.open = state.open || {}; state.open[d.dataset.sec] = d.open; }));
    body.querySelectorAll('[data-all]').forEach(b => b.onclick = () => {
      const open = b.dataset.all === 'open';
      body.querySelectorAll('details.sec').forEach(d => { d.open = open; });
    });
  }

  // ---------- details, photo, documents ----------
  const FIELDS = [
    ['surname', 'Surname', 'locked'], ['firstNames', 'First names', 'locked'], ['nickname', 'Nickname', 'text'],
    ['gender', 'Gender', ['', 'Male', 'Female', 'Other', 'Prefer not to say']], ['nationality', 'Nationality', 'text'],
    ['omangPassport', 'Omang / passport number', 'text'], ['passportExpiry', 'Passport expiry date', 'date'],
    ['dateOfBirth', 'Date of birth', 'date'], ['placeOfBirth', 'Place of birth', 'text'],
    ['cellNumber', 'Cell number', 'tel'], ['email', 'Email address', 'email'],
    ['employerPrivate', 'Employer (or "Private")', 'text'], ['highestEducation', 'Highest education', 'text'],
    ['firstAidCert', 'Valid First Aid certificate?', ['', 'Yes', 'No', 'Expired']], ['driversLicence', 'Driver’s licence?', ['', 'Yes', 'No', 'Learner']],
    ['bqaNo', 'BQA registration number', 'text'], ['fgasaNo', 'FGASA registration number', 'text']
  ];
  function tabDetails(s) {
    const field = ([k, label, type]) => {
      const v = s[k] || '';
      if (type === 'locked') return `<div class="fld"><label>${label} <span>(contact the Academy to change)</span></label><input value="${esc(v)}" readonly></div>`;
      if (Array.isArray(type)) return `<div class="fld"><label for="f-${k}">${label}</label><select id="f-${k}" name="${k}">${type.map(o => `<option value="${esc(o)}"${o === v ? ' selected' : ''}>${o || 'Select…'}</option>`).join('')}${v && !type.includes(v) ? `<option selected>${esc(v)}</option>` : ''}</select></div>`;
      return `<div class="fld"><label for="f-${k}">${label}</label><input id="f-${k}" name="${k}" type="${type}" value="${esc(v)}"${type === 'email' ? ' autocomplete="email"' : type === 'tel' ? ' autocomplete="tel"' : ''}></div>`;
    };
    const docs = state.docs;
    const fileList = list => '<ul class="files">' + list.map(d => `<li>${IC.file}<a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.name)}</a><span>${esc(d.date)}</span></li>`).join('') + '</ul>';
    const certs = (docs || []).filter(d => /certific|diploma|result/i.test(d.name));
    const others = (docs || []).filter(d => !certs.includes(d));
    const done = (s.coursesData || []).filter(c => c.endDate && c.endDate < new Date().toISOString().slice(0, 10))
      .sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)));
    const missing = ['cellNumber', 'email', 'dateOfBirth', 'omangPassport', 'nationality'].filter(k => !s[k]).length;
    // Registration & certificates opens by default; the rest fold away until needed
    if (!state.open || state.open['d-reg'] === undefined) { state.open = state.open || {}; state.open['d-reg'] = true; }
    const reg = `<div class="kv"><span>Qualification sought</span><b>${esc(s.qualification || '—')}</b></div>
      <div class="kv"><span>BQA registration no.</span><b>${esc(s.bqaNo || 'Not yet registered')}</b></div>
      <div class="kv"><span>FGASA membership no.</span><b>${esc(s.fgasaNo || '—')}</b></div>
      <h4>Courses completed</h4>${done.length ? '<ul class="files">' + done.map(c => `<li>${IC.cal}<span style="flex:1;color:var(--ink)">${esc(c.type || 'Course')} · ${esc(c.code)}</span><span>${esc(fmtDate(c.endDate))}</span></li>`).join('') + '</ul>' : '<p class="hint" style="margin:0">None yet.</p>'}
      <h4>Certificates</h4>${docs == null ? '<p class="hint" style="margin:0">Loading…</p>' : certs.length ? fileList(certs) : '<p class="hint" style="margin:0">Your certificates appear here once the Academy adds them to your student folder. Have one from elsewhere (e.g. First Aid)? Upload it under My documents.</p>'}
      ${s.fileUrl ? `<div class="form-actions"><a class="btn" href="${esc(s.fileUrl)}" target="_blank" rel="noopener">Download my AGA profile (PDF)</a></div>` : ''}`;
    return `<div class="grid"><div class="card full record"><div class="rec-head"><h2>${IC.user} My details</h2></div>
      <p class="hint">Your registration, certificates, personal details and documents. Tap a section to open it.</p>
      ${sec('d-reg', IC.star, 'Registration & certificates', 'BQA, FGASA, courses completed and certificates', certs.length ? pill('pass', certs.length + ' certificate' + (certs.length > 1 ? 's' : '')) : '', reg)}
      ${sec('d-personal', IC.user, 'Personal details', 'Used for your certificates and BQA/FGASA registration', missing ? pill('fail', missing + ' missing') : pill('pass', '✓ Complete'),
        `<form id="details-form"><p class="hint">Please keep these correct. Changes save straight to your AGA profile.</p>
          <div class="form">${FIELDS.map(field).join('')}</div>
          <div class="form-actions"><button class="btn btn-primary" id="save-details">Save changes</button><span class="note-s" id="dirty-note"></span></div></form>`)}
      ${sec('d-photo', IC.user, 'Profile photo', 'Passport-style: face the camera, plain background', s.photoUrl ? pill('pass', '✓ Uploaded') : pill('fail', 'Missing'),
        `<div class="photo-edit">${s.photoThumb ? `<img class="avatar" src="${esc(s.photoThumb)}" alt="">` : `<div class="avatar">${esc(initials(s))}</div>`}
          <label class="btn btn-primary">Upload new photo<input type="file" id="photo-in" accept="image/*" hidden></label></div>
        <div id="photo-msg" style="margin-top:10px"></div>`)}
      ${sec('d-docs', IC.file, 'My documents', 'Passport/Omang, licence, CV, proof of payment', docs && others.length ? pill('info', others.length + ' file' + (others.length > 1 ? 's' : '')) : '',
        `<p class="hint">Saved in your AGA student folder. PDF or photo, max 10 MB.</p>
        <div class="upload">
          <div class="fld"><label for="doc-type">What are you uploading?</label><select id="doc-type">${(state.me.docTypes || []).map(t => `<option>${esc(t)}</option>`).join('')}</select></div>
          <label class="drop"><input type="file" id="doc-in" accept="application/pdf,image/*"><b>Choose a file</b><span>or take a photo with your phone</span></label>
          <div id="doc-msg"></div>
        </div>
        <h4>Uploaded</h4>${docs == null ? '<p class="hint">Loading…</p>' : others.length ? fileList(others) : '<p class="hint">Nothing uploaded yet.</p>'}`)}
      ${sec('d-pin', IC.key, 'Login & PIN', 'Change the 6-number PIN you log in with', '', '<button class="btn" id="change-pin" type="button">Change my PIN</button>')}
    </div></div>`;
  }

  // ---------- My notes: the student's own private study notes and goals ----------
  async function loadNotes() {
    const r = await authed({ portal: 'notes' });
    state.notes = r && r.ok ? r.notes : [];
    if (state.tab === 'notes') render();
  }
  function tabMyNotes() {
    if (state.notes == null) { loadNotes(); return '<div class="grid"><div class="card full"><p class="hint">Loading your notes…</p></div></div>'; }
    const q = (state.noteQ || '').toLowerCase();
    const match = n => !q || (n.title + ' ' + n.text).toLowerCase().includes(q);
    const goals = state.notes.filter(n => n.kind === 'Goal' && match(n)).sort((a, b) => (a.done - b.done) || b.updated.localeCompare(a.updated));
    const notes = state.notes.filter(n => n.kind !== 'Goal' && match(n));
    const ed = state.noteEdit || { kind: 'Note' };
    const when = d => d ? fmtDate(d.slice(0, 10)) : '';
    return `<div class="grid"><div class="card full record">
      <div class="rec-head"><h2>${IC.book} My notes</h2>${state.notes.length > 3 ? `<input class="note-search" id="note-q" placeholder="Search my notes" value="${esc(state.noteQ || '')}">` : ''}</div>
      <p class="hint">Your private study notes and goals. Only you can see them, on any device you log in on.</p>
      <form class="note-form" id="note-form">
        <div class="seg"><label><input type="radio" name="kind" value="Note"${ed.kind !== 'Goal' ? ' checked' : ''}><span>📝 Note</span></label>
          <label><input type="radio" name="kind" value="Goal"${ed.kind === 'Goal' ? ' checked' : ''}><span>🎯 Goal</span></label></div>
        <input name="title" maxlength="120" placeholder="${ed.kind === 'Goal' ? 'e.g. Learn 20 bird calls before my exam' : 'Title, e.g. Elephant behaviour'}" value="${esc(ed.title || '')}">
        <textarea name="text" rows="4" maxlength="5000" placeholder="Write your note…">${esc(ed.text || '')}</textarea>
        <div class="form-actions" style="margin-top:0"><button class="btn btn-primary" id="note-save">${ed.id ? 'Save changes' : 'Add'}</button>
          ${ed.id ? '<button type="button" class="btn" id="note-cancel">Cancel</button>' : ''}</div>
      </form>
      ${sec('n-goals', '🎯', 'My goals', goals.length ? goals.filter(g => g.done).length + ' of ' + goals.length + ' done' : 'Set yourself goals for your course', goals.filter(g => !g.done).length ? pill('info', goals.filter(g => !g.done).length + ' open') : '',
        goals.length ? '<ul class="goals">' + goals.map(g => `<li class="${g.done ? 'done' : ''}"><label><input type="checkbox" data-goal="${esc(g.id)}"${g.done ? ' checked' : ''}><span><b>${esc(g.title || g.text)}</b>${g.title && g.text ? `<small>${esc(g.text)}</small>` : ''}</span></label>
          <span class="n-act"><button class="btn" data-edit="${esc(g.id)}">Edit</button><button class="btn" data-del="${esc(g.id)}">Delete</button></span></li>`).join('') + '</ul>'
          : '<p class="hint" style="margin:0">No goals yet. Choose 🎯 Goal above to add one.</p>')}
      ${sec('n-notes', '📝', 'My study notes', notes.length + ' note' + (notes.length === 1 ? '' : 's'), '',
        notes.length ? notes.map(n => sec('n-' + n.id, '', esc(n.title || n.text.slice(0, 60) || 'Note'), 'Updated ' + esc(when(n.updated)), '',
          `<p class="note-text">${esc(n.text)}</p><div class="form-actions"><button class="btn" data-edit="${esc(n.id)}">Edit</button><button class="btn" data-del="${esc(n.id)}">Delete</button></div>`, true)).join('')
          : '<p class="hint" style="margin:0">No notes yet. Use the box above to write your first one.</p>')}
    </div></div>`;
  }
  function wireMyNotes(body) {
    const f = document.getElementById('note-form'); if (!f) return;
    f.querySelectorAll('[name=kind]').forEach(r => r.onchange = () => { state.noteEdit = Object.assign({}, state.noteEdit, { kind: r.value, title: f.title.value, text: f.text.value }); render(); });
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const note = Object.assign({}, state.noteEdit || {}, { kind: f.kind.value, title: f.title.value.trim(), text: f.text.value.trim() });
      if (!note.title && !note.text) { toast('Write something first.', true); return; }
      const btn = document.getElementById('note-save'); btn.disabled = true;
      const r = await authed({ portal: 'noteSave', note });
      btn.disabled = false;
      if (!r.ok) { toast(r.error, true); return; }
      const now = r.updated || new Date().toISOString(), i = state.notes.findIndex(n => n.id === r.id);
      const saved = { id: r.id, kind: note.kind, title: note.title, text: note.text, done: !!note.done, created: i > -1 ? state.notes[i].created : now, updated: now };
      if (i > -1) state.notes[i] = saved; else state.notes.unshift(saved);
      state.open = state.open || {}; state.open[note.kind === 'Goal' ? 'n-goals' : 'n-notes'] = true;
      state.noteEdit = { kind: note.kind }; toast(note.kind === 'Goal' ? 'Goal saved.' : 'Note saved.'); render();
    });
    const c = document.getElementById('note-cancel'); if (c) c.onclick = () => { state.noteEdit = null; render(); };
    const q = document.getElementById('note-q');
    if (q) q.oninput = () => { state.noteQ = q.value; render(); const n = document.getElementById('note-q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
    body.querySelectorAll('[data-edit]').forEach(b => b.onclick = e => {
      e.preventDefault(); state.noteEdit = Object.assign({}, state.notes.find(n => n.id === b.dataset.edit)); render();
      document.getElementById('note-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    body.querySelectorAll('[data-del]').forEach(b => b.onclick = async e => {
      e.preventDefault();
      if (!confirm('Delete this ' + (state.notes.find(n => n.id === b.dataset.del) || {}).kind?.toLowerCase() + '? This can’t be undone.')) return;
      const r = await authed({ portal: 'noteDelete', id: b.dataset.del });
      if (!r.ok) { toast(r.error, true); return; }
      state.notes = state.notes.filter(n => n.id !== b.dataset.del); toast('Deleted.'); render();
    });
    body.querySelectorAll('[data-goal]').forEach(cb => cb.onchange = async () => {
      const g = state.notes.find(n => n.id === cb.dataset.goal); if (!g) return;
      g.done = cb.checked; render();
      const r = await authed({ portal: 'noteSave', note: g });
      if (!r.ok) { g.done = !cb.checked; toast(r.error, true); render(); } else if (g.done) toast('Well done! Goal ticked off. 🎉');
    });
  }

  function wireDetails(s) {
    const f = document.getElementById('details-form');
    const original = {}; FIELDS.forEach(([k, , t]) => { if (t !== 'locked') original[k] = s[k] || ''; });
    const changes = () => { const c = {}; Object.keys(original).forEach(k => { const v = f.elements[k].value.trim(); if (v !== original[k]) c[k] = v; }); return c; };
    f.addEventListener('input', () => {
      const c = changes();
      f.querySelectorAll('.fld').forEach(d => { const i = d.querySelector('[name]'); d.classList.toggle('changed', !!(i && i.name in c)); });
      document.getElementById('dirty-note').textContent = Object.keys(c).length ? Object.keys(c).length + ' unsaved change(s)' : '';
    });
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const c = changes(); if (!Object.keys(c).length) { toast('Nothing has changed.'); return; }
      const btn = document.getElementById('save-details'); btn.disabled = true; btn.textContent = 'Saving…';
      const r = await authed({ portal: 'updateDetails', fields: c });
      btn.disabled = false; btn.textContent = 'Save changes';
      if (!r.ok) { toast(r.error, true); return; }
      Object.assign(s, c); toast('Your details are saved.'); render();
    });
    document.getElementById('change-pin').onclick = () => viewChangePin(false);

    document.getElementById('photo-in').onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      const m = document.getElementById('photo-msg'); m.innerHTML = '<p class="hint">Uploading…</p>';
      try {
        const img = await shrinkImage(file, 900);
        const r = await authed({ portal: 'uploadPhoto', base64: img.base64, mimeType: img.mimeType });
        if (!r.ok) { m.innerHTML = `<div class="err">${esc(r.error)}</div>`; return; }
        s.photoUrl = s.photoUrl || 'set'; s.photoThumb = r.photoThumb; toast('Your photo is saved.'); render();
      } catch (x) { m.innerHTML = '<div class="err">That photo could not be read. Try a JPG or PNG.</div>'; }
    };
    document.getElementById('doc-in').onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      const m = document.getElementById('doc-msg');
      if (file.size > 10 * 1024 * 1024 && !/^image\//.test(file.type)) { m.innerHTML = '<div class="err">That file is bigger than 10 MB.</div>'; return; }
      m.innerHTML = '<p class="hint">Uploading ' + esc(file.name) + '…</p>';
      try {
        const data = /^image\//.test(file.type) ? await shrinkImage(file, 2000) : await readFile(file);
        const docType = document.getElementById('doc-type').value, isPop = docType === 'Proof of payment';
        const r = await authed({ portal: 'uploadDoc', base64: data.base64, mimeType: data.mimeType, fileName: file.name, docType,
          bookingId: isPop ? (state.popBooking || '') : '' });
        if (!r.ok) { m.innerHTML = `<div class="err">${esc(r.error)}</div>`; return; }
        if (isPop) {   // show it on the booking card straight away
          const today = new Date().toISOString().slice(0, 10);
          (state.me.bookings || []).forEach(b => { if (!state.popBooking || b.bookingId === state.popBooking) b.popOn = today; });
          state.popBooking = '';
        }
        toast(isPop ? 'Proof of payment sent to AGA reservations. Thank you!' : 'Saved to your AGA folder.');
        const d = await authed({ portal: 'docs' }); state.docs = d.ok ? d.docs : state.docs; render();
      } catch (x) { m.innerHTML = '<div class="err">That file could not be read.</div>'; }
    };
  }

  function readFile(file) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res({ base64: String(fr.result).split(',')[1], mimeType: file.type || 'application/pdf' });
      fr.onerror = rej; fr.readAsDataURL(file);
    });
  }
  // Phone photos are large: resize to at most maxPx on the long side, as JPEG
  function shrinkImage(file, maxPx) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const k = Math.min(1, maxPx / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        res({ base64: c.toDataURL('image/jpeg', 0.85).split(',')[1], mimeType: 'image/jpeg' });
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('bad image')); };
      img.src = url;
    });
  }

  // ---------- start ----------
  document.getElementById('logout-btn').onclick = () => logout(false);
  // #/book = the public booking form; anything else = My AGA (login)
  function route() {
    if (/^#\/book/.test(location.hash)) return window.MyAgaBook.render($app);
    state.token = store.get('myaga_token');
    const wbm = location.hash.match(/^#\/wb\/(\w+)/);
    if (wbm) {   // a digital workbook (workbook.js)
      const open = () => { document.getElementById('logout-btn').hidden = false; window.scrollTo(0, 0);
        window.MyAgaWorkbook.render($app, wbm[1], { authed, toast, shrinkImage }); };
      if (state.token) return open();
      return resume().then(ok => ok ? open() : viewLogin());
    }
    if (state.me && /^#\/?$/.test(location.hash)) { state.tab = 'overview'; render(); authed({ portal: 'workbooks' }).then(w => { state.workbooks = w && w.ok ? w : null; if (state.tab === 'overview' && !location.hash.startsWith('#/wb')) render(); }); return; }
    if (state.token) return load();
    // remembered phone: show the last saved page straight away, then refresh it in one call
    const c = keep.get('myaga_device') ? cachedMe() : null;
    if (c) { try { applyHome(JSON.parse(keep.get(HOME_KEY) || 'null'), true); } catch (e) { } showMe(c.me, true); } else spinner();
    resume(true).then(r => {
      if (r) return load(r.me || null);
      if (c && keep.get('myaga_device')) { toast('Could not reach the Academy. Showing what was saved on this phone.', true); return; }
      state.me = null; viewLogin();
    });
  }
  window.addEventListener('hashchange', route);
  route();
})();
