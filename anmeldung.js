(() => {
'use strict';
/* ================= Anmeldung und Verbindung zur Datenbank ================= */
// Öffentlich ist nur diese Anmeldeseite. Das Spiel liegt in der Datenbank und kommt erst nach der Anmeldung (ss_app).
const SBC = window.SS_ONLINE || {}, SB_URL = String(SBC.url || '').replace(/\/+$/, ''), SB_KEY = String(SBC.key || '');
const CLOUD = /^https?:\/\/[^\s]+$/.test(SB_URL) && SB_KEY.length > 3;
const lsG = (k, d = null) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }, lsS = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* kein Speicher */ } };
let CU = null, TOKEN = lsG('sso-token');
// Diese Werte gehören zum Konto: eigener Speicher je Spieler, dazu in der Datenbank (auf jedem Gerät gleich)
const ACC_KEY = /^(sternensturm-(diff|pilot)|starsource-(prog-[a-z]+|won|trophies|flawless|secret|watch))$/;
const accK = k => CU && ACC_KEY.test(k) ? 'ssu:' + CU.id + ':' + k : k;
const store = { get(k, d) { return lsG(accK(k), d); }, set(k, v) { lsS(accK(k), v); if (CU && ACC_KEY.test(k)) cloudSave(); } };
class RpcErr extends Error { constructor(code) { super(code); this.code = code; } }
async function rpc(fn, a = {}, o = {}) {
  if (!CLOUD) throw new RpcErr('off');
  const h = { apikey: SB_KEY, 'Content-Type': 'application/json' }; if (/^eyJ/.test(SB_KEY)) h.Authorization = 'Bearer ' + SB_KEY;
  let r, j;
  const ab = new AbortController(), t = setTimeout(() => ab.abort(), o.ms || 12000);
  try { r = await fetch(SB_URL + '/rest/v1/rpc/' + fn, { method: 'POST', headers: h, cache: 'no-store', keepalive: !!o.keep, signal: ab.signal, body: JSON.stringify(o.open ? a : Object.assign({ p_token: TOKEN || '' }, a)) }); j = await r.json().catch(() => null); }
  catch (e) { throw new RpcErr('net'); } finally { clearTimeout(t); }
  if (r.ok) { if (j && j.error) throw new RpcErr(j.error); return j; }
  const m = /^ss:(\w+)/.exec((j && j.message) || '');
  if (m && m[1] === 'login' && TOKEN && !o.open) signedOut();
  throw new RpcErr(m ? m[1] : r.status === 404 ? 'nodb' : 'fail');
}
function signedOut() { lsS('sso-token', null); lsS('sso-user', null); try { indexedDB.deleteDatabase('ss_app'); } catch (e) { /* nichts gespeichert */ } location.reload(); }
function signedIn(r) { lsS('sso-token', r.token); lsS('sso-user', JSON.stringify(r.me)); location.reload(); }
/* ---------- Spielstand des Kontos ---------- */
function mergeSave(k, a, b) {
  if (a == null) return b; if (b == null || a === b) return a;
  const js = (s, d) => { try { return JSON.parse(s) || d; } catch (e) { return d; } };
  if (/prog-|flawless/.test(k)) return String(Math.max(+a || 0, +b || 0));
  if (k === 'starsource-won') return JSON.stringify([...new Set([...js(a, []), ...js(b, [])])]);
  if (k === 'starsource-trophies') { const x = js(a, {}), y = js(b, {}); for (const i in y) x[i] = x[i] ? Math.min(x[i], y[i]) : y[i]; return JSON.stringify(x); }
  if (k === 'starsource-secret') return a === '1' || b === '1' ? '1' : a;
  return b;
}
function localSave() { const o = {}, p = 'ssu:' + CU.id + ':'; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(p) && ACC_KEY.test(k.slice(p.length))) o[k.slice(p.length)] = localStorage.getItem(k); } } catch (e) { /* kein Speicher */ } return o; }
let saveT = 0, saveDirty = false;
function cloudSave() { if (!CU) return; saveDirty = true; clearTimeout(saveT); saveT = setTimeout(cloudSaveNow, 2500); }
async function cloudSaveNow(keep) { if (!CU || !saveDirty) return; saveDirty = false; clearTimeout(saveT); try { await rpc('ss_save', { p_save: localSave() }, { keep: keep === true }); } catch (e) { saveDirty = true; if (e.code === 'net') saveT = setTimeout(cloudSaveNow, 20000); } }
addEventListener('pagehide', () => cloudSaveNow(true));
function takeSave(s) { let ch = false; const own = localSave(); for (const k of new Set([...Object.keys(own), ...Object.keys(s || {})])) { if (!ACC_KEY.test(k)) continue; const m = mergeSave(k, own[k], (s || {})[k]); if (m !== (s || {})[k]) ch = true; if (m != null) lsS(accK(k), m); } if (ch) cloudSave(); }
/* ---------- Ergebnisse gehen auch bei kurzer Störung nicht verloren ---------- */
const outKey = () => 'sso-out:' + (CU ? CU.id : ''), outGet = () => { try { return JSON.parse(lsG(outKey(), '[]')) || []; } catch (e) { return []; } };
let outBusy = false;
function outSend(fn, a) { lsS(outKey(), JSON.stringify(outGet().concat([[fn, a]]).slice(-50))); return outRun(); }
async function outRun() {
  if (outBusy || !CU) return; outBusy = true;
  try { let q; while ((q = outGet()).length) { try { await rpc(q[0][0], q[0][1]); } catch (e) { if (['net', 'fail', 'nodb', 'login'].includes(e.code)) break; } lsS(outKey(), JSON.stringify(outGet().slice(1))); } } finally { outBusy = false; }
}
/* ---------- Anmeldeseite ---------- */
const GT = {
  de: { name: 'Name', pin: 'PIN', in: 'Anmelden', haveCode: 'Ich habe einen Einmal-Code', back: 'Zurück zur Anmeldung', code: 'Einmal-Code', newPin: 'Eigener PIN (4 bis 8 Ziffern)', claim: 'Konto aktivieren', setup: 'Einrichtung', setupCode: 'Einrichtungs-Code', pass: 'Passwort (mindestens 8 Zeichen)', create: 'Admin-Konto anlegen', load: 'Verbinde …', off: 'Online ist noch nicht eingerichtet.', again: 'Noch einmal versuchen', out: 'Abmelden', app: 'Spiel-Datei laden', up: 'Hochladen', upN: '{a} von {b} hochgeladen …', loadN: 'Wird geladen … {p} %', wait: 'Das Spiel wird gerade eingerichtet. Schau später noch einmal vorbei.', e_datei: 'Das ist nicht die Spiel-Datei.',
    e_wrong: 'Name oder PIN stimmt nicht.', e_wrongcode: 'Name oder Einmal-Code stimmt nicht.', e_code: 'Der Einrichtungs-Code stimmt nicht.', e_locked: 'Zu viele Fehlversuche. Das Konto ist gesperrt.', e_pin: 'Der PIN braucht 4 bis 8 Ziffern.', e_pass: 'Das Passwort braucht mindestens 8 Zeichen.', e_name: 'Der Name braucht 2 bis 16 Zeichen.', e_taken: 'Diesen Namen gibt es schon.', e_done: 'Es gibt schon ein Admin-Konto.', e_net: 'Keine Verbindung.', e_nodb: 'Die Datenbank ist noch nicht eingerichtet.', e_fail: 'Das hat nicht geklappt.' },
  en: { name: 'Name', pin: 'PIN', in: 'Sign in', haveCode: 'I have a one-time code', back: 'Back to sign-in', code: 'One-time code', newPin: 'Your own PIN (4 to 8 digits)', claim: 'Activate account', setup: 'Setup', setupCode: 'Setup code', pass: 'Password (at least 8 characters)', create: 'Create admin account', load: 'Connecting …', off: 'Online is not set up yet.', again: 'Try again', out: 'Sign out', app: 'Load game file', up: 'Upload', upN: '{a} of {b} uploaded …', loadN: 'Loading … {p} %', wait: 'The game is being set up. Please come back later.', e_datei: 'That is not the game file.',
    e_wrong: 'Wrong name or PIN.', e_wrongcode: 'Wrong name or one-time code.', e_code: 'Wrong setup code.', e_locked: 'Too many failed attempts. The account is locked.', e_pin: 'The PIN needs 4 to 8 digits.', e_pass: 'The password needs at least 8 characters.', e_name: 'The name needs 2 to 16 characters.', e_taken: 'This name is taken.', e_done: 'There already is an admin account.', e_net: 'No connection.', e_nodb: 'The database is not set up yet.', e_fail: 'That did not work.' },
};
const gLang = () => { const l = lsG('starsource-lang', (navigator.language || 'de').slice(0, 2) === 'de' ? 'de' : 'en'); return l === 'en' ? 'en' : 'de'; };
const gt = k => GT[gLang()][k] || k;
const HERO = `<svg class="hero" viewBox="0 0 640 760" aria-hidden="true"><defs>
<radialGradient id="hE"><stop offset="0" stop-color="#ffb35a"/><stop offset=".38" stop-color="#ff6a34"/><stop offset=".72" stop-color="#b8144e"/><stop offset="1" stop-color="#5c0c33"/></radialGradient>
<radialGradient id="hG"><stop offset="0" stop-color="#c0245a" stop-opacity=".62"/><stop offset=".55" stop-color="#5a1766" stop-opacity=".28"/><stop offset="1" stop-color="#1a0b3c" stop-opacity="0"/></radialGradient>
<linearGradient id="hB" x1="0" x2="1"><stop offset="0" stop-color="#8d93a5"/><stop offset=".5" stop-color="#fff"/><stop offset="1" stop-color="#8d93a5"/></linearGradient>
<linearGradient id="hW" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef1f8"/><stop offset="1" stop-color="#9aa1b4"/></linearGradient>
<linearGradient id="hC" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b8f0ff"/><stop offset="1" stop-color="#1f74d8"/></linearGradient>
<linearGradient id="hF" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fe0ff"/><stop offset="1" stop-color="#2a7cc8" stop-opacity="0"/></linearGradient></defs>
<ellipse cx="320" cy="270" rx="320" ry="270" fill="url(#hG)"/>
<g class="heye"><ellipse cx="320" cy="230" rx="246" ry="126" fill="#16040f"/><ellipse cx="320" cy="230" rx="234" ry="114" fill="url(#hE)"/>
<g fill="none" stroke="#5a0f1e" stroke-opacity=".6" stroke-width="4"><path d="M246 128q50 30 42 66M396 130q-2 42-38 56M132 168q70 14 108 38M508 172q-60 36-106 34M90 230q80-12 134 2M550 234q-80 6-130-2M136 296q56-32 108-38M504 298q-54-12-98-40M250 334q-4-44 38-60M390 336q-44-30-40-60"/></g>
<g class="hpup"><ellipse cx="320" cy="230" rx="27" ry="100" fill="#08020a"/></g><ellipse cx="252" cy="188" rx="30" ry="15" fill="#fff" fill-opacity=".8" transform="rotate(-24 252 188)"/></g>
<g class="hship"><path class="hfl" d="M292 652h56l-20 92h-16z" fill="url(#hF)"/><path d="M276 486L138 628l-6 40 146-34zM364 486l138 142 6 40-146-34z" fill="url(#hW)"/><path d="M138 566l-28 106h34zM502 566l28 106h-34z" fill="#d42a48"/><path d="M248 594v42l-88 10zM392 594v42l88 10z" fill="#ef3550"/>
<path d="M320 290q-52 110-50 362h100q2-252-50-362z" fill="url(#hB)" stroke="#474d5e" stroke-width="5"/><ellipse cx="320" cy="448" rx="20" ry="66" fill="url(#hC)"/></g></svg>`;
function stars(n) { let s = 7, h = ''; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < n; i++) { const z = r(); h += `<i style="left:${(r() * 100).toFixed(2)}%;top:${(r() * 100).toFixed(2)}%;--s:${(1 + z * 2).toFixed(1)}px;--o:${(.25 + z * .6).toFixed(2)};--d:${(-r() * 6).toFixed(1)}s"></i>`; } return h; }
const SKY = `<div class="sky" aria-hidden="true">${stars(90)}</div>`, LOGO = '<div class="logo"><b>Star <span>Source</span></b><i>Invasion of the Swarm</i></div>';
function gate(view, err) {
  const g = document.getElementById('gate'); g.hidden = false; document.documentElement.lang = gLang();
  const f = (id, l, a) => `<label for="${id}">${l}</label><input id="${id}" ${a} required>`, nm = f('gN', gt('name'), `maxlength="16" autocomplete="username" autocapitalize="words" spellcheck="false" value="${(lsG('sso-name', '') || '').replace(/[&<>"]/g, '')}"`);
  const body = view === 'load' ? `<p class="gload" id="gLoad" role="status">${gt('load')}</p>`
    : view === 'off' ? `<p>${gt('off')}</p>`
      : view === 'net' ? `<p class="gerr" role="alert">${gt('e_' + (err || 'net'))}</p><button class="go" type="button" data-g="again">${gt('again')}</button>${TOKEN ? `<button class="link" type="button" data-g="out">${gt('out')}</button>` : ''}`
        : view === 'wait' ? `<p>${gt('wait')}</p><button class="go" type="button" data-g="again">${gt('again')}</button><button class="link" type="button" data-g="out">${gt('out')}</button>`
        : view === 'app' ? `<h1>${gt('app')}</h1><form data-f="app">${f('gA', 'star-source-app.json', 'type="file" accept=".json,application/json"')}<button class="go" type="submit">${gt('up')}</button></form><p class="gload" id="gLoad" role="status"></p><button class="link" type="button" data-g="out">${gt('out')}</button>`
        : view === 'setup' ? `<h1>${gt('setup')}</h1><form data-f="setup">${f('gC', gt('setupCode'), 'autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12"')}${nm}${f('gP', gt('pass'), 'type="password" minlength="8" maxlength="72" autocomplete="new-password"')}<button class="go" type="submit">${gt('create')}</button></form>`
          : view === 'code' ? `<form data-f="code">${nm}${f('gC', gt('code'), 'autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" maxlength="10"')}${f('gP', gt('newPin'), 'type="password" inputmode="numeric" pattern="[0-9]{4,8}" maxlength="8" autocomplete="new-password"')}<button class="go" type="submit">${gt('claim')}</button></form><button class="link" type="button" data-g="in">${gt('back')}</button>`
            : `<form data-f="in">${nm}${f('gP', gt('pin'), 'type="password" maxlength="72" autocomplete="current-password"')}<button class="go" type="submit">${gt('in')}</button></form><button class="link" type="button" data-g="code">${gt('haveCode')}</button>`;
  g.innerHTML = SKY + HERO + `<div class="glang"><button type="button" data-gl="de" aria-pressed="${gLang() === 'de'}">DE</button><button type="button" data-gl="en" aria-pressed="${gLang() === 'en'}">EN</button></div><div class="gbox">${LOGO}${body}${view === 'load' ? '' : `<p class="gerr" id="gErr" role="alert">${err && view !== 'net' ? gt('e_' + err) : ''}</p>`}</div>`;
  g.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.gl) { lsS('starsource-lang', b.dataset.gl); gate(view, err); return; }
    if (b.dataset.g === 'again') { location.reload(); return; }
    if (b.dataset.g === 'out') { rpc('ss_logout').catch(() => {}).then(signedOut); return; }
    if (b.dataset.g) gate(b.dataset.g);
  };
  g.onsubmit = async e => {
    e.preventDefault(); const k = e.target.dataset.f, v = i => { const el = document.getElementById(i); return el ? el.value.trim() : ''; }, bt = e.target.querySelector('.go'), er = document.getElementById('gErr');
    bt.disabled = true; er.textContent = '';
    if (k === 'app') { try { await appPut(document.getElementById('gA').files[0], t => { document.getElementById('gLoad').textContent = t; }); location.reload(); } catch (x) { bt.disabled = false; document.getElementById('gLoad').textContent = ''; er.textContent = gt(GT.de['e_' + x.code] ? 'e_' + x.code : 'e_fail'); } return; }
    lsS('sso-name', v('gN'));
    try { signedIn(await (k === 'in' ? rpc('ss_login', { p_name: v('gN'), p_pin: document.getElementById('gP').value }, { open: 1 }) : k === 'code' ? rpc('ss_claim', { p_name: v('gN'), p_code: v('gC'), p_pin: v('gP') }, { open: 1 }) : rpc('ss_setup', { p_code: v('gC'), p_name: v('gN'), p_pass: document.getElementById('gP').value }, { open: 1 }))); }
    catch (x) { bt.disabled = false; er.textContent = GT.de['e_' + x.code] ? gt('e_' + x.code) : gt('e_fail'); }
  };
  const first = [...g.querySelectorAll('input')].find(i => !i.value) || g.querySelector('.go'); if (first) first.focus({ preventScroll: true });
}
/* ---------- Das Spiel aus der Datenbank ---------- */
// Geladene Dateien bleiben im Gerät (IndexedDB), nur Neues wird geholt. Beim Abmelden werden sie gelöscht.
const idb = () => idb.p || (idb.p = new Promise(r => { try { const q = indexedDB.open('ss_app', 1); q.onupgradeneeded = () => q.result.createObjectStore('f'); q.onsuccess = () => { q.result.onversionchange = () => q.result.close(); r(q.result); }; q.onerror = () => r(null); } catch (e) { r(null); } }));
const idbDo = async (m, f) => { const d = await idb(); if (!d) return null; return new Promise(r => { try { const q = f(d.transaction('f', m).objectStore('f')); q.onsuccess = () => r(q.result); q.onerror = () => r(null); } catch (e) { r(null); } }); };
let APP = null;
async function appFile(n) {
  const h = APP.files[n]; if (!h) throw new RpcErr('weg'); let c = await idbDo('readonly', s => s.get(n));
  if (!c || c.h !== h) { c = { h, d: await rpc('ss_app_file', { p_name: n }, { ms: 120000 }) }; await idbDo('readwrite', s => s.put(c, n)); } return c.d;
}
// Musik und Geräusche als Bytes
const asset = async n => { const d = await appFile(n); return Uint8Array.from(atob(d.slice(d.indexOf(',') + 1)), c => c.charCodeAt(0)).buffer; };
const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
// Neue Spiel-Datei hochladen (nur Admin): nur geänderte Teile, die Version zuletzt
async function appPut(file, tell) {
  let j; try { j = JSON.parse(await file.text()); } catch (e) { throw new RpcErr('datei'); } if (!j || j.app !== 'Star Source App' || !j.files || !j.files['game.js']) throw new RpcErr('datei');
  const now = await rpc('ss_app'), names = Object.keys(j.files), all = []; let i = 0;
  for (const n of names) { const h = await sha(j.files[n]); all.push(n + h); if (now.files[n] !== h) await rpc('ss_app_put', { p_name: n, p_data: j.files[n] }, { ms: 180000 }); tell(gt('upN').replace('{a}', ++i).replace('{b}', names.length)); }
  await rpc('ss_app_done', { p_v: (await sha(all.sort().join())).slice(0, 12), p_names: names });
}
async function runGame() {
  const names = Object.keys(APP.files).filter(n => !n.includes('/')), F = {}; let n = 0; const L = document.getElementById('gLoad');
  for (const k of await idbDo('readonly', s => s.getAllKeys()) || []) if (!APP.files[k]) await idbDo('readwrite', s => s.delete(k));
  await Promise.all(names.map(async f => { F[f] = await appFile(f); if (L) L.textContent = gt('loadN').replace('{p}', Math.round(++n / names.length * 100)); }));
  const st = document.createElement('style'); st.textContent = F['style.css']; document.head.appendChild(st); document.body.insertAdjacentHTML('beforeend', F['body.html']);
  const GAME = eval('(' + F['game.js'] + ')'), g = document.getElementById('gate'); // läuft hier drin, damit das Spiel Konto und Verbindung kennt
  g.hidden = true; g.innerHTML = ''; document.getElementById('wrap').hidden = false; document.getElementById('ui').hidden = false; GAME(); outRun();
}
async function boot() {
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  if (!CLOUD) { gate('off'); return; }
  gate('load');
  if (TOKEN) {
    try {
      APP = await rpc('ss_app', {}, { ms: 15000 }); CU = APP.me; if (!APP.v) { gate(CU.admin ? 'app' : 'wait'); return; }
      takeSave(APP.save); lsS('sso-user', JSON.stringify(CU)); await runGame();
    } catch (e) { if (e.code !== 'login') { if (!(e instanceof RpcErr)) console.error(e); gate('net', e.code === 'nodb' ? 'nodb' : e.code === 'net' ? 'net' : 'fail'); } }
    return;
  }
  try { const i = await rpc('ss_info', {}, { open: 1, ms: 9000 }); gate(i.ready ? 'in' : 'setup'); } catch (e) { gate('net', e.code === 'nodb' ? 'nodb' : 'net'); }
}
boot();
})();
