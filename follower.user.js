// ==UserScript==
// @name         Follower IG
// @description  Confronta follower e seguiti (solo lettura, tutto in locale)
// @version      1.0
// @match        https://www.instagram.com/*
// @grant        none
// @run-at       document-idle
// @noframes
// ==/UserScript==

(function () {
  async function avvia() {
  const ID = 'igfc-box';
  const old = document.getElementById(ID);
  if (old) old.remove();
  const el = (t, txt, css) => { const e = document.createElement(t); if (txt != null) e.textContent = txt; if (css) e.style.cssText = css; return e; };
  const box = el('div', null, 'position:fixed;inset:0;z-index:2147483647;background:#fff;color:#111;overflow:auto;-webkit-overflow-scrolling:touch;padding:16px 16px 40px;font:16px/1.45 -apple-system,system-ui,sans-serif;text-align:left');
  box.id = ID;
  const btnCss = 'padding:10px 12px;border:1px solid #bbb;border-radius:10px;background:#fff;color:#111;font:inherit';
  const close = el('button', 'Chiudi', btnCss + ';float:right');
  close.onclick = () => box.remove();
  const st = el('p', 'Avvio…', 'margin:8px 0;font-weight:600');
  box.append(close, el('h2', 'Follower', 'margin:0 0 8px;font-size:22px'), st);
  document.body.appendChild(box);

  if (!/(^|\.)instagram\.com$/.test(location.hostname)) { st.textContent = 'Apri instagram.com in Safari, fai login, poi tocca di nuovo il segnalibro.'; return; }
  const uid = (document.cookie.match(/(?:^|;\s*)ds_user_id=(\d+)/) || [])[1];
  if (!uid) { st.textContent = 'Non risulti loggato su instagram.com. Fai login e riprova.'; return; }

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const HDR = () => {
    const h = {
      'X-IG-App-ID': '936619743392459',
      'X-ASBD-ID': '359341',
      'X-IG-WWW-Claim': claim,
      'X-Web-Session-ID': sess,
      'X-Requested-With': 'XMLHttpRequest',
      'Accept': '*/*'
    };
    const c = (document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/) || [])[1];
    if (c) h['X-CSRFToken'] = c;
    return h;
  };
  let claim = '0';
  try { claim = sessionStorage.getItem('www-claim-v2') || '0'; } catch (e) {}
  const grp = () => (Math.random().toString(36).slice(2) + '000000').slice(0, 6);
  const sess = grp() + ':' + grp() + ':' + grp();
  async function get(kind) {
    const out = [];
    let max = '', page = 0, soft = 0;
    for (;;) {
      const url = '/api/v1/friendships/' + uid + '/' + kind + '/?count=50&search_surface=follow_list_page' + (max ? '&max_id=' + encodeURIComponent(max) : '');
      let r, j = null, tries = 0;
      for (;;) {
        r = await fetch(url, { credentials: 'include', headers: HDR() });
        const nc = r.headers.get('x-ig-set-www-claim');
        if (nc) { claim = nc; try { sessionStorage.setItem('www-claim-v2', nc); } catch (e) {} }
        if (r.status === 429 && tries < 3) { tries++; st.textContent = 'Instagram chiede una pausa: attendo 60 secondi…'; await sleep(60000); continue; }
        if (r.status === 401 || r.status === 403) throw new Error('sessione non valida o richiesta bloccata (' + r.status + '): apri Instagram, controlla login/verifiche e riprova');
        if (!r.ok) throw new Error('Instagram ha risposto ' + r.status + ' (' + kind + ')');
        const t = await r.text();
        try { j = JSON.parse(t.replace(/^for \(;;\);/, '')); } catch (e) { j = null; }
        if (j && typeof j === 'object' && Array.isArray(j.users) && j.status !== 'fail') break;
        if (j && (j.message || j.status === 'fail') && /login_required|checkpoint|challenge/.test(JSON.stringify(j))) throw new Error('Instagram chiede login o verifica: aprilo e completa la verifica');
        if (++soft > 3) throw new Error('Instagram non ha risposto con dati validi (probabile limite o cambio di Instagram)');
        st.textContent = 'Risposta non valida da Instagram: attendo 60 secondi e riprovo…';
        await sleep(60000);
      }
      const us = j.users;
      us.forEach(u => out.push(String(u.username).toLowerCase()));
      st.textContent = (kind === 'followers' ? 'Leggo i follower: ' : 'Leggo i seguiti: ') + out.length + '…';
      let nx = j.next_max_id;
      if ((nx === undefined || nx === null || nx === '') && j.has_more === true && us.length) nx = us[us.length - 1].pk_id || us[us.length - 1].pk;
      nx = (nx === undefined || nx === null || nx === '') ? '' : (typeof nx === 'object' ? JSON.stringify(nx) : String(nx));
      if (!nx || nx === max) break;
      max = nx;
      page++;
      await sleep(1200 + Math.random() * 1300);
      if (page % 10 === 0) await sleep(8000);
    }
    return out;
  }

  let following, followers;
  try {
    following = new Set(await get('following'));
    await sleep(2000);
    followers = new Set(await get('followers'));
  } catch (e) { st.textContent = 'Errore: ' + e.message + '. Riprova tra qualche minuto.'; return; }

  const KEY = 'igfc_storico_' + uid;
  let hist = [];
  try { hist = JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) {}
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const base = [...hist].reverse().find(s => s.date !== today) || null;
  hist = hist.filter(s => s.date !== today).concat([{ date: today, followers: [...followers].sort() }]).slice(-30);
  try { localStorage.setItem(KEY, JSON.stringify(hist)); } catch (e) {}

  const minus = (a, b) => [...a].filter(x => !b.has(x)).sort();
  const bf = base ? new Set(base.followers) : null;
  const res = {
    nonTiSeguono: minus(following, followers),
    tolti: bf ? minus(bf, followers) : [],
    nuovi: bf ? minus(followers, bf) : [],
    nonSegui: minus(followers, following)
  };
  const recip = [...followers].filter(x => following.has(x)).length;
  st.textContent = 'Follower ' + followers.size + ' · Seguiti ' + following.size + ' · Reciproci ' + recip + (base ? ' · Confronto con il ' + base.date : '');

  const tabs = el('div', null, 'display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:12px 0');
  const list = el('div', null, 'display:flex;flex-direction:column');
  box.append(tabs, list);
  const defs = [['nonTiSeguono', 'Non ti seguono'], ['tolti', 'Tolto il follow'], ['nuovi', 'Nuovi follower'], ['nonSegui', 'Non segui tu']];
  let cur = 'nonTiSeguono';
  function render() {
    tabs.textContent = '';
    defs.forEach(([k, label]) => {
      const b = el('button', label + ' (' + res[k].length + ')', btnCss + (k === cur ? ';background:#111;color:#fff;border-color:#111' : ''));
      b.onclick = () => { cur = k; render(); };
      tabs.appendChild(b);
    });
    list.textContent = '';
    const items = res[cur];
    if (!items.length) {
      list.appendChild(el('p', (cur === 'tolti' || cur === 'nuovi') && !base ? 'Primo controllo salvato. Dalla prossima volta vedi qui le differenze.' : 'Nessuno.', 'color:#555'));
      return;
    }
    items.forEach(u => {
      const a = el('a', '@' + u, 'padding:12px 4px;border-bottom:1px solid #eee;color:#0645ad;text-decoration:none');
      a.href = '/' + encodeURIComponent(u) + '/';
      a.target = '_blank';
      list.appendChild(a);
    });
  }
  render();
  }
  function bottone() {
    if (document.getElementById('igfc-btn')) return;
    const b = document.createElement('button');
    b.id = 'igfc-btn';
    b.textContent = 'Follower';
    b.style.cssText = 'position:fixed;right:12px;bottom:90px;z-index:2147483646;padding:10px 14px;border:0;border-radius:20px;background:#0a84ff;color:#fff;border:2px solid #fff;font:600 15px -apple-system,system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.3)';
    b.onclick = () => avvia();
    document.body.appendChild(b);
  }
  bottone();
  setInterval(bottone, 3000);
})();
