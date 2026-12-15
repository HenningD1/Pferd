// ============================================================
// APP – Oberfläche, Ganganalyse-Ablauf, Box live, Zeitstrahl
// ============================================================
const VERSION = 'V17';
const $ = (id) => document.getElementById(id);
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const speicher = {
  lies(k, std) { try { const v = localStorage.getItem('gangbild.' + k); return v ? JSON.parse(v) : std; } catch { return std; } },
  schreib(k, v) { try { localStorage.setItem('gangbild.' + k, JSON.stringify(v)); return true; } catch (e) { protokoll('Speichern fehlgeschlagen: ' + e.message, 'fehler'); return false; } }
};
const fmt = (v, d = 1) => Number.isFinite(v) ? v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–';
const vz = (v, d = 1) => Number.isFinite(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v), d) : '–';
const uhr = (ms) => new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const tagSchluessel = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const herunterladen = (name, inhalt, typ) => { const b = inhalt instanceof Blob ? inhalt : new Blob([inhalt], { type: typ }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
const STATUS = { auffaellig: ['ernst', 'Auffällig'], unauffaellig: ['gut', 'Unauffällig'], warnung: ['warn', 'Warnung'], info: ['info', 'Hinweis'], alarm: ['krit', 'Alarm'], hinweis: ['warn', 'Hinweis'] };
const statusHtml = (s) => { const [k, w] = STATUS[s] || STATUS.info; return `<span class="status ${k}"><i></i>${w}</span>`; };

// ---------- Ablaufprotokoll ----------
const protokollEintraege = [];
function protokoll(text, typ = 'info') {
  const e = { zeit: Date.now(), text, typ }; protokollEintraege.unshift(e); if (protokollEintraege.length > 300) protokollEintraege.pop();
  const li = document.createElement('li'); if (typ === 'fehler') li.className = 'fehler';
  li.innerHTML = `<time>${new Date(e.zeit).toLocaleTimeString('de-DE')}</time>${esc(text)}`;
  const l = $('protokollListe'); l.prepend(li); while (l.children.length > 300) l.lastChild.remove();
  if (typ === 'fehler') { const z = $('zaehlerFehler'); z.hidden = false; z.textContent = String(protokollEintraege.filter(x => x.typ === 'fehler').length); }
}
window.addEventListener('error', (e) => protokoll('Fehler: ' + e.message, 'fehler'));
window.addEventListener('unhandledrejection', (e) => protokoll('Fehler: ' + (e.reason?.message || e.reason), 'fehler'));

// ---------- Regelwerk laden ----------
let RW = ladeRegelwerk();
function ladeRegelwerk() {
  const std = JSON.parse(JSON.stringify(REGELWERK_STANDARD));
  const gesp = speicher.lies('regelwerk', null);
  if (gesp?.regeln) for (const r of std.regeln) { const g = gesp.regeln.find(x => x.id === r.id); if (g?.parameter) for (const k of Object.keys(r.parameter)) if (Number.isFinite(g.parameter[k])) r.parameter[k] = g.parameter[k]; }
  return std;
}

// ---------- Navigation, Leiste, Theme ----------
const ANSICHTEN = ['gang', 'ergebnis', 'box', 'verlauf', 'tagebuch', 'kosten', 'regeln', 'anleitung', 'einstellungen'];
function zeige(ziel) {
  for (const a of ANSICHTEN) $('ansicht-' + a).hidden = a !== ziel;
  document.querySelectorAll('.eintrag[data-ziel]').forEach(b => { if (b.dataset.ziel === ziel) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  if (ziel === 'ergebnis') zeichneErgebnis();
  if (ziel === 'verlauf') zeichneVerlauf();
  if (ziel === 'regeln') zeichneRegeln();
  if (ziel === 'einstellungen') { zeichneReiterEinstellungen(); TB.zeichneEditor(); }
  if (ziel === 'tagebuch') TB.oeffne();
  if (ziel === 'kosten') KO.zeichne();
  if (window.matchMedia('(max-width: 600px)').matches) setzeLeiste(false);
  $('inhalt').scrollTo?.(0, 0); window.scrollTo(0, 0);
}
document.querySelectorAll('.eintrag[data-ziel]').forEach(b => b.addEventListener('click', () => zeige(b.dataset.ziel)));
function setzeLeiste(offen) {
  if (offen && window.matchMedia('(max-width: 600px)').matches && $('protokollPanel').dataset.offen === 'true') setzePanel(false);
  $('leiste').dataset.offen = String(offen); $('menueKnopf').setAttribute('aria-expanded', String(offen));
  document.body.dataset.leiste = offen ? 'offen' : 'zu'; speicher.schreib('leiste', offen);
  setTimeout(neuZeichnen, 480);
}
$('menueKnopf').addEventListener('click', () => setzeLeiste($('leiste').dataset.offen !== 'true'));
// ---------- Tippen auf die Leiste (Regeln R49/R50) ----------
// Schmale Leiste: Tipp auf freie Fläche öffnet sofort; Tipp auf ein Symbol wechselt nur die Seite,
//   Doppeltipp auf ein Symbol öffnet zusätzlich.
// Offene Leiste: ein Tipp (Symbol oder freie Fläche) macht sie schmal.
// Ausgenommen: Menü-Knopf, Schalter, Gruppenkopf. Zeit über e.timeStamp; Umschalten beim Symbol erst nach
// dessen Klick (iOS liefert den Klick später als pointerup).
const AUSNAHME = '#menueKnopf, [role="switch"], .gruppe > summary';
let tipp = null, offenBeiDown = false, doppel = null, schliessenNachKlick = false, nachZiehen = false;
const fuehreDoppelAus = () => { if (!doppel) return; clearTimeout(doppel.timer); const z = doppel.ziel; doppel = null; setzeLeiste(z); };
$('leiste').addEventListener('pointerdown', (e) => { offenBeiDown = $('leiste').dataset.offen === 'true'; });
$('leiste').addEventListener('pointerup', (e) => {
  if (nachZiehen || e.target.closest(AUSNAHME)) return;
  const symbol = !!e.target.closest('button, a, summary, input, label');
  const zweiter = tipp && e.timeStamp - tipp.t < 600 && Math.hypot(e.clientX - tipp.x, e.clientY - tipp.y) < 60;
  if (zweiter) {
    const vorher = tipp.vorher; tipp = null; schliessenNachKlick = false;
    if (symbol) doppel = { ziel: !vorher, timer: setTimeout(fuehreDoppelAus, 350) };   // freie Fläche: erster Tipp hat schon umgeschaltet
    return;
  }
  tipp = { t: e.timeStamp, x: e.clientX, y: e.clientY, vorher: offenBeiDown };
  if (!symbol) setzeLeiste(!offenBeiDown);           // freie Fläche: sofort umschalten
  else if (offenBeiDown) schliessenNachKlick = true;  // Symbol auf offener Leiste: nach dem Klick schließen
});
// Nach einem Ziehen keinen Klick auslösen (Fangphase, vor den Knöpfen)
$('leiste').addEventListener('click', (e) => { if (nachZiehen) { nachZiehen = false; e.preventDefault(); e.stopPropagation(); } }, true);
$('leiste').addEventListener('click', () => {
  if (doppel) { fuehreDoppelAus(); return; }
  if (schliessenNachKlick) { schliessenNachKlick = false; setzeLeiste(false); }
});

// ---------- Reiter per Ziehen sortieren (Regel R51) ----------
// Gedrückt halten (Touch 380 ms) oder mit der Maus ziehen; andere Einträge weichen animiert aus.
const navListe = document.querySelector('#leiste nav > ul');
let zug = null;
navListe.addEventListener('pointerdown', (e) => {
  const li = e.target.closest('li[data-reiter]'); if (!li || e.button > 0) return;
  zug = { li, x0: e.clientX, y0: e.clientY, aktiv: false, maus: e.pointerType === 'mouse', timer: null };
  if (!zug.maus) zug.timer = setTimeout(() => zug && starteZug(e.clientY), 380);
});
function starteZug(y) {
  zug.aktiv = true; zug.greif = y - zug.li.getBoundingClientRect().top; zug.dy = 0;
  zug.li.classList.add('zieht'); navigator.vibrate?.(10);
  tipp = null; doppel = null; schliessenNachKlick = false;
}
function verschiebe(y) {
  const li = zug.li, alle = [...navListe.querySelectorAll('li[data-reiter]:not([hidden])')];
  const natTop = li.getBoundingClientRect().top - zug.dy;
  const mitte = y - zug.greif + li.offsetHeight / 2;
  const rest = alle.filter(x => x !== li);
  let ziel = rest.find(x => { const r = x.getBoundingClientRect(); return mitte < r.top + r.height / 2; }) || null;
  if (ziel !== li.nextElementSibling || (!ziel && li !== alle[alle.length - 1])) {
    const vorher = new Map(rest.map(x => [x, x.getBoundingClientRect().top]));
    if (ziel) navListe.insertBefore(li, ziel); else navListe.append(li);
    for (const x of rest) { const d = vorher.get(x) - x.getBoundingClientRect().top; if (d) x.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }); }
  }
  const neuTop = li.getBoundingClientRect().top - zug.dy;
  zug.dy = y - zug.greif - neuTop; li.style.transform = `translateY(${zug.dy}px) scale(1.03)`;
  void natTop;
}
document.addEventListener('pointermove', (e) => {
  if (!zug) return; const d = Math.hypot(e.clientX - zug.x0, e.clientY - zug.y0);
  if (!zug.aktiv) { if (zug.maus && d > 6) starteZug(zug.y0); else if (!zug.maus && d > 10) { clearTimeout(zug.timer); zug = null; } if (!zug?.aktiv) return; }
  e.preventDefault(); verschiebe(e.clientY);
});
document.addEventListener('touchmove', (e) => { if (zug?.aktiv) e.preventDefault(); }, { passive: false });
const beendeZug = () => {
  if (!zug) return; clearTimeout(zug.timer);
  if (zug.aktiv) {
    const li = zug.li; li.classList.remove('zieht');
    li.animate([{ transform: li.style.transform }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    li.style.transform = ''; nachZiehen = true; setTimeout(() => { nachZiehen = false; }, 400);
    speichereReiter(); protokoll('Reihenfolge der Seitenleiste gespeichert');
  }
  zug = null;
};
document.addEventListener('pointerup', beendeZug); document.addEventListener('pointercancel', beendeZug);
navListe.addEventListener('contextmenu', (e) => { if (e.target.closest('li[data-reiter]')) e.preventDefault(); });

// ---------- Reiter: Reihenfolge und Sichtbarkeit (Einstellungen) ----------
const REITER = [['gang', 'Ganganalyse'], ['ergebnis', 'Ergebnisse'], ['box', 'Box live'], ['verlauf', 'Zeitstrahl'], ['tagebuch', 'Tagebuch'], ['kosten', 'Kosten'], ['regeln', 'Regelwerk'], ['anleitung', 'Anleitung'], ['protokoll', 'Protokoll'], ['messungen', 'Messungen (Gruppe)']];
const reiterLi = (id) => navListe.querySelector(`li[data-reiter="${id}"]`);
function leseReiter() {
  const c = speicher.lies('leiste.reiter', {}), alle = REITER.filter(r => r[0] !== 'messungen').map(r => r[0]);
  let r = Array.isArray(c.reihenfolge) ? c.reihenfolge.filter(id => alle.includes(id)) : [...alle];
  for (const id of alle) if (!r.includes(id)) { const i = alle.indexOf(id), vor = alle.slice(0, i).reverse().find(x => r.includes(x)); r.splice(vor ? r.indexOf(vor) + 1 : 0, 0, id); }
  return { reihenfolge: r, versteckt: Array.isArray(c.versteckt) ? c.versteckt : [] };
}
function speichereReiter(versteckt = leseReiter().versteckt) {
  speicher.schreib('leiste.reiter', { reihenfolge: [...navListe.querySelectorAll('li[data-reiter]')].map(li => li.dataset.reiter), versteckt });
  zeichneReiterEinstellungen();
}
function wendeReiterAn() {
  const c = leseReiter();
  for (const id of c.reihenfolge) { const li = reiterLi(id); if (li) navListe.append(li); }
  navListe.querySelectorAll('li[data-reiter]').forEach(li => li.hidden = c.versteckt.includes(li.dataset.reiter));
  $('messGruppe').hidden = c.versteckt.includes('messungen');
  const aktiv = document.querySelector('.eintrag[aria-current="page"]')?.dataset.ziel;
  if (aktiv && c.versteckt.includes(aktiv)) zeige(c.reihenfolge.find(id => !c.versteckt.includes(id) && id !== 'protokoll') || 'einstellungen');
}
function zeichneReiterEinstellungen() {
  const c = leseReiter(), liste = $('reiterListe'); if (!liste) return;
  const ids = [...c.reihenfolge, 'messungen'];
  liste.innerHTML = ids.map((id, i) => { const name = REITER.find(r => r[0] === id)?.[1] || id, gruppe = id === 'messungen', aus = c.versteckt.includes(id);
    return `<li class="sort-zeile ${aus ? 'ist-aus' : ''}" data-id="${id}"><div class="sort-kopf">${gruppe ? '<span class="griff" style="visibility:hidden" aria-hidden="true"></span>' : '<span class="griff" title="Ziehen zum Verschieben" aria-hidden="true">⠿</span>'}
      <label><input type="checkbox" data-sichtbar="${id}" ${aus ? '' : 'checked'}><span>${esc(name)}</span></label>
      ${gruppe ? '' : `<button class="knopf leise" data-hoch="${id}" ${i === 0 ? 'disabled' : ''} aria-label="${esc(name)} nach oben">↑</button><button class="knopf leise" data-runter="${id}" ${i === c.reihenfolge.length - 1 ? 'disabled' : ''} aria-label="${esc(name)} nach unten">↓</button>`}</div></li>`; }).join('');
}
$('reiterListe').addEventListener('change', (e) => {
  const id = e.target.dataset.sichtbar; if (!id) return; const c = leseReiter();
  const versteckt = e.target.checked ? c.versteckt.filter(x => x !== id) : [...new Set([...c.versteckt, id])];
  speicher.schreib('leiste.reiter', { reihenfolge: c.reihenfolge, versteckt }); wendeReiterAn(); zeichneReiterEinstellungen();
  protokoll(`Reiter „${REITER.find(r => r[0] === id)[1]}“ ${e.target.checked ? 'eingeblendet' : 'ausgeblendet'}`);
});
$('reiterListe').addEventListener('click', (e) => {
  const hoch = e.target.closest('[data-hoch]')?.dataset.hoch, runter = e.target.closest('[data-runter]')?.dataset.runter, id = hoch || runter; if (!id) return;
  const c = leseReiter(), r = [...c.reihenfolge], i = r.indexOf(id), j = hoch ? i - 1 : i + 1; if (j < 0 || j >= r.length) return;
  [r[i], r[j]] = [r[j], r[i]]; speicher.schreib('leiste.reiter', { reihenfolge: r, versteckt: c.versteckt }); wendeReiterAn(); zeichneReiterEinstellungen();
  document.querySelector(`[data-${hoch ? 'hoch' : 'runter'}="${id}"]`)?.focus();
});
$('reiterZurueck').addEventListener('gehalten', () => { speicher.schreib('leiste.reiter', {}); wendeReiterAn(); zeichneReiterEinstellungen(); protokoll('Seitenleiste auf Standard zurückgesetzt'); });
$('messGruppe').querySelector('summary').addEventListener('click', (e) => { if ($('leiste').dataset.offen !== 'true') { e.preventDefault(); setzeLeiste(true); $('messGruppe').open = true; } });
$('protokollKnopf').addEventListener('click', () => setzePanel($('protokollPanel').dataset.offen !== 'true'));
$('protokollZu').addEventListener('click', () => setzePanel(false));
function setzePanel(offen) { if (offen && window.matchMedia('(max-width: 600px)').matches && $('leiste').dataset.offen === 'true') setzeLeiste(false);
  $('protokollPanel').dataset.offen = String(offen); $('protokollKnopf').setAttribute('aria-expanded', String(offen)); if (offen) { $('zaehlerFehler').hidden = true; $('protokollZu').focus(); } }
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('protokollPanel').dataset.offen === 'true') { setzePanel(false); $('protokollKnopf').focus(); } });
// Klick/Tippen außerhalb (Regel R49): Panel schließt bei jedem Tipp außerhalb des Panels (auch in der Leiste),
// die Leiste reduziert sich bei jedem Tipp außerhalb von Leiste und Panel auf die schmale Icon-Leiste.
let schluckeKlick = false;
document.addEventListener('pointerdown', (e) => {
  const imPanel = e.target.closest('#protokollPanel'), inLeiste = e.target.closest('#leiste'), aufPanelKnopf = e.target.closest('#protokollKnopf');
  const panelOffen = $('protokollPanel').dataset.offen === 'true', leisteOffen = $('leiste').dataset.offen === 'true';
  const handy = window.matchMedia('(max-width: 600px)').matches;
  if (panelOffen && !imPanel && !aufPanelKnopf) { setzePanel(false); if (handy && !inLeiste) schluckeKlick = true; }
  if (leisteOffen && !inLeiste && !imPanel) { setzeLeiste(false); if (handy) schluckeKlick = true; }  // auf dem Handy: dieser Tipp schließt nur
}, true);
document.addEventListener('click', (e) => { if (schluckeKlick) { schluckeKlick = false; e.preventDefault(); e.stopPropagation(); } }, true);
document.addEventListener('pointercancel', () => { schluckeKlick = false; }, true);
function setzeTheme(dunkel, merken = true) {
  document.documentElement.dataset.theme = dunkel ? 'dark' : 'light'; $('nachtSchalter').setAttribute('aria-checked', String(dunkel));
  if (merken) speicher.schreib('theme', dunkel ? 'dark' : 'light'); neuZeichnen();
}
$('nachtSchalter').addEventListener('click', () => setzeTheme(document.documentElement.dataset.theme !== 'dark'));
$('transparenzSchalter').addEventListener('click', () => { const an = $('transparenzSchalter').getAttribute('aria-checked') !== 'true'; $('transparenzSchalter').setAttribute('aria-checked', String(an)); document.documentElement.dataset.transparenz = an ? 'reduziert' : ''; speicher.schreib('transparenz', an); });
function initOberflaeche() {
  const th = speicher.lies('theme', null);
  setzeTheme(th ? th === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches, false);
  if (speicher.lies('transparenz', false)) $('transparenzSchalter').click();
  const schmal = window.matchMedia('(max-width: 600px)').matches;
  setzeLeiste(schmal ? false : speicher.lies('leiste', true));
  $('versionAnzeige').textContent = VERSION;
  protokoll(`Gangbild ${VERSION} gestartet`);
}
let zeichenTimer; window.addEventListener('resize', () => { clearTimeout(zeichenTimer); zeichenTimer = setTimeout(neuZeichnen, 150); });
function neuZeichnen() {
  if (!$('ansicht-ergebnis').hidden) zeichneErgebnis();
  if (!$('ansicht-verlauf').hidden) zeichneVerlauf();
  if (!$('ansicht-gang').hidden && G.geladen) zeichneVorschau();
}

// ============================================================
// GANGANALYSE
// ============================================================
const G = { geladen: false, arbeitW: 0, arbeitH: 0, ziel: Gang.zielAusRgb(255, 43, 180, 18), bild: null, abbruch: false, laeuft: false, blobs: [] };
const qv = $('quellVideo');
const arbeit = document.createElement('canvas'); const actx = arbeit.getContext('2d', { willReadFrequently: true });
const sucheZu = (t) => new Promise((res) => { let fertig = false; const ok = () => { if (fertig) return; fertig = true; qv.removeEventListener('seeked', ok); res(); }; qv.addEventListener('seeked', ok); qv.currentTime = Math.min(Math.max(0, t), qv.duration || t); setTimeout(ok, 3000); });

$('videoDatei').addEventListener('change', async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try { await ladeVideo(f); } catch (err) { protokoll('Video konnte nicht geladen werden: ' + err.message, 'fehler'); $('videoInfo').textContent = 'Video konnte nicht geladen werden.'; }
});
async function ladeVideo(f) {
  G.datei = f.name; G.geladen = false;
  if (qv.src) URL.revokeObjectURL(qv.src);
  qv.src = URL.createObjectURL(f);
  await new Promise((res, rej) => { qv.onloadedmetadata = res; qv.onerror = () => rej(new Error('Format wird nicht unterstützt')); });
  const sc = Math.min(1, 1080 / Math.min(qv.videoWidth, qv.videoHeight));
  G.arbeitW = Math.round(qv.videoWidth * sc); G.arbeitH = Math.round(qv.videoHeight * sc);
  arbeit.width = G.arbeitW; arbeit.height = G.arbeitH;
  const fps = await erkenneFps();
  if (fps) { $('fpsFeld').value = fps; $('fpsHinweis').textContent = `erkannt: ${fps} fps`; } else $('fpsHinweis').textContent = 'nicht erkannt – bitte prüfen';
  $('zeitRegler').max = qv.duration.toFixed(2); $('zeitRegler').disabled = false;
  $('startZeit').value = 0; $('endZeit').value = qv.duration.toFixed(2); $('startZeit').max = $('endZeit').max = qv.duration.toFixed(2);
  $('videoInfo').textContent = `${f.name} · ${qv.videoWidth}×${qv.videoHeight} · ${fmt(qv.duration, 1)} s`;
  if (Math.min(qv.videoWidth, qv.videoHeight) < 720) protokoll(`Geringe Auflösung (${qv.videoWidth}×${qv.videoHeight}) – für Messungen besser 1080p oder 4K.`, 'fehler');
  G.geladen = true; $('auswerten').disabled = false; $('vorschauLeer').hidden = true; $('vorschau').hidden = false;
  if (!$('pferdName').value) $('pferdName').value = f.name.replace(/\.[^.]+$/, '');
  protokoll(`Video geladen: ${f.name} (${qv.videoWidth}×${qv.videoHeight}, ${fmt(qv.duration, 1)} s)`);
  await geheZu(Math.min(1, qv.duration / 2));
}
async function erkenneFps() {
  if (!('requestVideoFrameCallback' in HTMLVideoElement.prototype)) return null;
  const zeiten = [];
  try {
    await new Promise((res) => {
      const cb = (now, meta) => { zeiten.push(meta.mediaTime); if (zeiten.length < 25) qv.requestVideoFrameCallback(cb); else res(); };
      qv.requestVideoFrameCallback(cb); qv.playbackRate = 1; qv.play().catch(res); setTimeout(res, 2500);
    });
  } finally { qv.pause(); }
  const d = []; for (let i = 1; i < zeiten.length; i++) if (zeiten[i] > zeiten[i - 1]) d.push(zeiten[i] - zeiten[i - 1]);
  const m = Sig.median(d); if (!Number.isFinite(m) || m <= 0) return null;
  const roh = 1 / m, std = [24, 25, 30, 48, 50, 60, 100, 120, 240];
  return std.reduce((b, s) => Math.abs(s - roh) < Math.abs(b - roh) ? s : b, 30);
}
async function geheZu(t) {
  await sucheZu(t); actx.drawImage(qv, 0, 0, G.arbeitW, G.arbeitH);
  G.bild = actx.getImageData(0, 0, G.arbeitW, G.arbeitH);
  $('zeitRegler').value = t; $('zeitAnzeige').textContent = fmt(t, 2) + ' s';
  erkenneVorschau();
}
function erkenneVorschau() {
  if (!G.bild) return;
  G.blobs = Gang.findeBlobs(G.bild.data, G.arbeitW, G.arbeitH, G.ziel);
  const r = Gang.ordneZu(G.blobs);
  const n = G.blobs.length;
  $('erkennungInfo').textContent = n ? `${n} Punkt${n > 1 ? 'e' : ''} erkannt${r?.untenL ? ' · Fesseln gefunden' : ''}` : 'keine Punkte erkannt';
  zeichneVorschau(r);
}
function zeichneVorschau(r = Gang.ordneZu(G.blobs)) {
  const c = $('vorschau'), x = c.getContext('2d');
  c.width = G.arbeitW; c.height = G.arbeitH; if (!G.bild) return;
  x.putImageData(G.bild, 0, 0);
  const lw = Math.max(2, G.arbeitW / 300), fs = Math.max(14, G.arbeitW / 45);
  x.lineWidth = lw; x.font = `600 ${fs}px ${css('--schrift')}`;
  const ring = (b, txt) => { if (!b) return; const rad = Math.max(8, Math.sqrt(b.a / Math.PI) * 2.2);
    x.strokeStyle = css('--ring-hell'); x.lineWidth = lw + 2; x.beginPath(); x.arc(b.x, b.y, rad, 0, 7); x.stroke();
    x.strokeStyle = css('--ring-dunkel'); x.lineWidth = lw; x.beginPath(); x.arc(b.x, b.y, rad, 0, 7); x.stroke();
    if (txt) { const w = x.measureText(txt).width + 12; x.fillStyle = css('--overlay-grund'); x.fillRect(b.x + rad + 4, b.y - fs * 0.75, w, fs * 1.5); x.fillStyle = css('--overlay-text'); x.fillText(txt, b.x + rad + 10, b.y + fs * 0.35); } };
  for (const b of G.blobs) ring(b, '');
  if (r) { ring(r.prim, 'Hauptmarker'); ring(r.untenL, 'Fessel (Bild links)'); ring(r.untenR, 'Fessel (Bild rechts)'); ring(r.obenL, 'Hüfte (Bild links)'); ring(r.obenR, 'Hüfte (Bild rechts)'); }
}
$('zeitRegler').addEventListener('input', (e) => { if (G.geladen && !G.laeuft) geheZu(parseFloat(e.target.value)); });
$('vorschau').addEventListener('click', (e) => {
  if (!G.bild) return;
  const c = e.currentTarget, rc = c.getBoundingClientRect();
  const px = Math.round((e.clientX - rc.left) / rc.width * G.arbeitW), py = Math.round((e.clientY - rc.top) / rc.height * G.arbeitH);
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = py - 2; y <= py + 2; y++) for (let xx = px - 2; xx <= px + 2; xx++) { if (xx < 0 || y < 0 || xx >= G.arbeitW || y >= G.arbeitH) continue; const o = (y * G.arbeitW + xx) * 4; r += G.bild.data[o]; g += G.bild.data[o + 1]; b += G.bild.data[o + 2]; n++; }
  setzeZiel(r / n, g / n, b / n);
  protokoll(`Markerfarbe übernommen: rgb(${Math.round(r / n)}, ${Math.round(g / n)}, ${Math.round(b / n)})`);
});
function setzeZiel(r, g, b) {
  G.ziel = Gang.zielAusRgb(r, g, b, +$('toleranz').value);
  const hex = '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  $('farbWahl').value = hex; $('farbprobe').style.background = hex; erkenneVorschau();
}
$('farbWahl').addEventListener('input', (e) => { const h = e.target.value; setzeZiel(parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)); });
$('toleranz').addEventListener('input', (e) => { $('tolAnzeige').textContent = e.target.value + '°'; G.ziel.tol = +e.target.value; erkenneVorschau(); });
$('farbprobe').style.background = $('farbWahl').value;
$('startSetzen').addEventListener('click', () => $('startZeit').value = (+$('zeitRegler').value).toFixed(2));
$('endeSetzen').addEventListener('click', () => $('endZeit').value = (+$('zeitRegler').value).toFixed(2));
$('abbrechen').addEventListener('click', () => { G.abbruch = true; });
$('auswerten').addEventListener('click', werteAus);

async function werteAus() {
  const fps = +$('fpsFeld').value, start = +$('startZeit').value, ende = Math.min(+$('endZeit').value, qv.duration);
  const richtung = document.querySelector('input[name="richtung"]:checked').value, markerMm = +$('markerMm').value;
  if (!(ende > start)) { $('laufStatus').textContent = 'Ende muss nach dem Start liegen.'; return; }
  const n = Math.floor((ende - start) * fps); G.laeuft = true; G.abbruch = false;
  $('auswerten').disabled = true; $('abbrechen').hidden = false; $('fortschritt').hidden = false; $('fortschritt').value = 0;
  protokoll(`Auswertung gestartet: ${fmt(start, 2)}–${fmt(ende, 2)} s, ${n} Bilder`);
  const frames = [], t0 = performance.now();
  try {
    for (let i = 0; i < n; i++) {
      if (G.abbruch) throw new Error('Abgebrochen.');
      const t = start + (i + 0.5) / fps;
      await sucheZu(t); actx.drawImage(qv, 0, 0, G.arbeitW, G.arbeitH);
      const img = actx.getImageData(0, 0, G.arbeitW, G.arbeitH);
      frames.push({ t, blobs: Gang.findeBlobs(img.data, G.arbeitW, G.arbeitH, G.ziel) });
      if (i % 10 === 0) { $('fortschritt').value = i / n; $('laufStatus').textContent = `Bild ${i} von ${n}`; $('auswerten').textContent = `Auswertung ${Math.round(i / n * 100)} %`; }
    }
    const k = Gang.verarbeite(frames, { fps, markerMm, richtung, H: G.arbeitH });
    const m = { id: 'm' + Date.now(), datum: new Date().toISOString(), pferd: $('pferdName').value.trim() || 'Pferd', datei: G.datei, start, ende, k };
    MESS.unshift(m); speichereMessungen(); MESS_AUSWAHL = m.id;
    protokoll(`Auswertung fertig in ${fmt((performance.now() - t0) / 1000, 1)} s: ${k.bereich}, ${k.n} Zyklen`);
    $('laufStatus').textContent = 'Fertig.'; zeige('ergebnis');
  } catch (err) { $('laufStatus').textContent = err.message; protokoll('Auswertung: ' + err.message, 'fehler'); }
  finally { G.laeuft = false; $('auswerten').disabled = false; $('auswerten').textContent = 'Abschnitt auswerten'; $('abbrechen').hidden = true; $('fortschritt').hidden = true; }
}

// ---------- Messungen speichern & anzeigen ----------
let MESS = speicher.lies('messungen', []), MESS_AUSWAHL = MESS[0]?.id || null;
function speichereMessungen() { MESS = MESS.slice(0, 40); speicher.schreib('messungen', MESS); aktualisiereMessListe(); }
function staffeln(el) { if (!el) return; el.classList.add('staffel'); [...el.children].forEach((c, i) => c.style.setProperty('--i', Math.min(i, 12))); }
function aktualisiereMessListe() {
  $('zaehlerMess').textContent = MESS.length;
  $('messListe').innerHTML = MESS.slice(0, 12).map(m => { const b = Gang.bewerte(m.k, RW); const [k, w] = STATUS[b.status] || STATUS.info;
    return `<li><button class="eintrag unter" data-mess="${m.id}" title="${esc(m.pferd)} · ${m.k.bereich} · ${w}"><span class="status ${k}" style="border:0;padding:0"><i></i></span><span class="label">${esc(m.pferd)} · ${m.k.bereich === 'Vorhand' ? 'vorn' : 'hinten'} · ${new Date(m.datum).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}</span></button></li>`; }).join('') || '<li class="klein gedimmt label" style="padding:6px 10px">noch keine</li>';
  staffeln($('messListe'));
  $('messListe').querySelectorAll('[data-mess]').forEach(b => b.addEventListener('click', () => { MESS_AUSWAHL = b.dataset.mess; zeige('ergebnis'); }));
}
aktualisiereMessListe();

function zeichneErgebnis() {
  const m = MESS.find(x => x.id === MESS_AUSWAHL) || MESS[0];
  $('ergebnisLeer').hidden = !!m; $('gesamtKarte').hidden = !m; $('messKarte').hidden = !m; if (!m) return;
  const k = m.k, vorn = k.bereich === 'Vorhand', N = vorn ? ['HDmin', 'HDmax'] : ['PDmin', 'PDmax'];
  const ges = Gang.gesamt(MESS.filter(x => x.pferd === m.pferd), RW);
  $('gesamtKarte').innerHTML = `<div class="karte-kopf"><h2>Gesamtbewertung · ${esc(m.pferd)}</h2><span class="klein gedimmt">jüngste Messung von vorn und von hinten</span></div>
    <ul class="befunde">${ges.befunde.map(b => `<li class="befund">${statusHtml(b.status)}<div>${esc(b.text)}<div class="regel">Regel ${b.regel}</div></div></li>`).join('')}</ul>`;
  const bw = Gang.bewerte(k, RW);
  $('messKarte').innerHTML = `<div class="karte-kopf"><div><h2>${esc(m.pferd)} · ${k.bereich} (${vorn ? 'Kopf, von vorn' : 'Kruppe, von hinten'})</h2>
      <p class="klein gedimmt">${new Date(m.datum).toLocaleString('de-DE')} · ${esc(m.datei || '')} · ${fmt(m.start, 1)}–${fmt(m.ende, 1)} s · Richtung ${k.richtungQuelle}</p></div>${statusHtml(bw.status)}</div>
    <div class="kacheln">
      <div class="kachel"><span class="name">${N[0]} (Stützphase)</span><span class="wert">${vz(k.dmin.mittel)} mm</span><span class="klein gedimmt">± ${fmt(k.dmin.sd)} mm</span></div>
      <div class="kachel"><span class="name">${N[1]} (Abfußen)</span><span class="wert">${vz(k.dmax.mittel)} mm</span><span class="klein gedimmt">± ${fmt(k.dmax.sd)} mm</span></div>
      <div class="kachel"><span class="name">Bewegungszyklen</span><span class="wert">${k.n}</span><span class="klein gedimmt">Ø ${fmt(k.zyklusDauer, 2)} s</span></div>
      <div class="kachel"><span class="name">Auflösung</span><span class="wert">${fmt(k.mmProPx)} mm</span><span class="klein gedimmt">pro Pixel</span></div>
      <div class="kachel"><span class="name">Seitenzuordnung</span><span class="wert">${k.seiteBekannt ? Math.round(k.uebereinstimmung * 100) + ' %' : 'offen'}</span><span class="klein gedimmt">${k.seiteBekannt ? 'über Fesselmarker' : 'keine Fesselmarker'}</span></div>
      ${k.hhd ? `<div class="kachel"><span class="name">Hüfthöcker-Hub (R−L)</span><span class="wert">${vz(k.hhd.mittel)} mm</span><span class="klein gedimmt">± ${fmt(k.hhd.sd)} mm</span></div>` : ''}
    </div>
    <ul class="befunde">${bw.befunde.map(b => `<li class="befund">${statusHtml(b.status)}<div>${esc(b.text)}<div class="regel">Regel ${b.regel}</div></div></li>`).join('')}</ul>
    <h3>Vertikalbewegung ${vorn ? 'Kopf' : 'Kruppe'} (ohne Trend)</h3>
    <div class="diagramm"><canvas id="dSignal" height="200" role="img" aria-label="Vertikalbewegung über die Zeit mit Tiefpunkten"></canvas><div class="tooltip" id="tipSignal"></div></div>
    <div class="legende"><span><i style="background:var(--serie1);border-radius:50%"></i>Tiefpunkt, Stütze links</span><span><i style="background:var(--serie2)"></i>Tiefpunkt, Stütze rechts</span></div>
    <h3>${N[0]} und ${N[1]} je Bewegungszyklus</h3>
    <div class="diagramm"><canvas id="dZyklen" height="180" role="img" aria-label="Asymmetrie je Bewegungszyklus mit Grenzwertband"></canvas><div class="tooltip" id="tipZyklen"></div></div>
    <div class="legende"><span><i style="background:var(--text);border-radius:50%"></i>${N[0]}</span><span><i style="border:2px solid var(--text);border-radius:50%;width:8px;height:8px"></i>${N[1]}</span><span><i style="background:var(--aktiv)"></i>Bereich unter dem Grenzwert</span><span class="gedimmt">oben = rechts, unten = links</span></div>
    <details class="aufklapp"><summary>Werte als Tabelle</summary><div class="tabelle-huelle"><table><thead><tr><th>Zyklus</th><th>Zeit (s)</th><th>Dauer (s)</th><th>${N[0]} (mm)</th><th>${N[1]} (mm)</th><th>Hub (mm)</th>${k.hhd ? '<th>Hüfte R−L (mm)</th>' : ''}</tr></thead><tbody>
      ${k.zyklen.map((z, i) => `<tr><td>${i + 1}</td><td>${fmt(z.t, 2)}</td><td>${fmt(z.dauer, 2)}</td><td>${vz(z.dmin)}</td><td>${vz(z.dmax)}</td><td>${fmt(z.hub)}</td>${k.hhd ? `<td>${vz(z.hhd)}</td>` : ''}</tr>`).join('')}</tbody></table></div></details>
    <div class="zeile"><button class="knopf" id="csvMess">Als CSV herunterladen</button><button class="knopf leise halten" id="loescheMess" title="Zum Löschen 1 s halten">Halten zum Löschen</button></div>`;
  document.querySelectorAll('#gesamtKarte .befunde, #messKarte .befunde, #messKarte .kacheln').forEach(staffeln);
  zeichneSignal(k); zeichneZyklen(k, vorn ? RW.regeln.find(r => r.id === 'V1').parameter.grenzwert_mm : RW.regeln.find(r => r.id === 'H1').parameter.grenzwert_mm);
  $('csvMess').onclick = () => { const z = k.zyklen.map((z, i) => [i + 1, z.t, z.dauer, z.dmin, z.dmax, z.hub, z.hhd ?? ''].join(';'));
    const s = k.signal.t.map((t, i) => [t, k.signal.h[i]].join(';'));
    herunterladen(`${m.pferd}_${k.bereich}_${m.datum.slice(0, 10)}.csv`, `# ${m.pferd} ${k.bereich} ${m.datum}\nZyklus;t_s;Dauer_s;${N[0]}_mm;${N[1]}_mm;Hub_mm;Huefte_R-L_mm\n${z.join('\n')}\n\nt_s;Hoehe_mm\n${s.join('\n')}\n`.replace(/\./g, ','), 'text/csv'); };
  $('loescheMess').addEventListener('gehalten', () => { MESS = MESS.filter(x => x.id !== m.id); MESS_AUSWAHL = MESS[0]?.id; speichereMessungen(); zeichneErgebnis(); protokoll('Messung gelöscht'); });
}
$('exportAlle').addEventListener('click', () => herunterladen(`gangbild_messungen_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ version: VERSION, messungen: MESS }, null, 1), 'application/json'));
$('importMess').addEventListener('change', async (e) => { try { const d = JSON.parse(await e.target.files[0].text()); const neu = (d.messungen || []).filter(m => m.k && !MESS.some(x => x.id === m.id)); MESS = [...neu, ...MESS]; speichereMessungen(); zeichneErgebnis(); protokoll(`${neu.length} Messungen importiert`); } catch (err) { protokoll('Import fehlgeschlagen: ' + err.message, 'fehler'); } });

// ---------- Diagramme (Canvas) ----------
function leinwand(c) { const dpr = window.devicePixelRatio || 1, w = c.clientWidth || 600, h = +c.getAttribute('height'); c.style.height = h + 'px'; c.width = w * dpr; c.height = h * dpr; const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); return { x, w, h }; }
function achsen(x, w, h, rd, yMin, yMax, xMin, xMax, xEinheit, yEinheit) {
  const text = css('--text'); x.font = `12px ${css('--schrift')}`; x.fillStyle = text; x.globalAlpha = 0.74;
  const sy = (v) => rd.t + (h - rd.t - rd.b) * (1 - (v - yMin) / (yMax - yMin)), sx = (v) => rd.l + (w - rd.l - rd.r) * (v - xMin) / (xMax - xMin);
  const schritt = (span) => { const r = span / 4, p = 10 ** Math.floor(Math.log10(r)); return [1, 2, 5, 10].map(m => m * p).find(s => s >= r); };
  const ys = schritt(yMax - yMin); x.strokeStyle = text; x.textAlign = 'right';
  for (let v = Math.ceil(yMin / ys) * ys; v <= yMax; v += ys) { const y = sy(v); x.globalAlpha = 0.1; x.beginPath(); x.moveTo(rd.l, y); x.lineTo(w - rd.r, y); x.stroke(); x.globalAlpha = 0.74; x.fillText(fmt(v, 0), rd.l - 6, y + 4); }
  const xs = schritt(xMax - xMin); x.textAlign = 'center';
  for (let v = Math.ceil(xMin / xs) * xs; v <= xMax; v += xs) x.fillText(fmt(v, xs < 1 ? 1 : 0), sx(v), h - rd.b + 16);
  x.textAlign = 'left'; x.fillText(yEinheit, 4, 12); x.textAlign = 'right'; x.fillText(xEinheit, w - rd.r, h - 4); x.globalAlpha = 1;
  return { sx, sy };
}
function tooltip(tip, c, px, py, html) { tip.innerHTML = html; tip.style.opacity = 1; const w = tip.offsetWidth; tip.style.left = Math.min(Math.max(0, px + 12), c.clientWidth - w) + 'px'; tip.style.top = Math.max(0, py - 40) + 'px'; }
function zeichneSignal(k) {
  const c = $('dSignal'); if (!c) return; const { x, w, h } = leinwand(c), s = k.signal; if (!s.t.length) return;
  const rd = { l: 40, r: 10, t: 18, b: 24 }; const hv = s.h.filter(Number.isFinite); const lim = Math.max(10, ...hv.map(Math.abs)) * 1.1;
  const { sx, sy } = achsen(x, w, h, rd, -lim, lim, s.t[0], s.t[s.t.length - 1], 's', 'mm');
  x.strokeStyle = css('--text'); x.globalAlpha = 0.85; x.lineWidth = 2; x.lineJoin = 'round'; x.beginPath();
  s.t.forEach((t, i) => i ? x.lineTo(sx(t), sy(s.h[i])) : x.moveTo(sx(t), sy(s.h[i]))); x.stroke(); x.globalAlpha = 1;
  const ring = css('--flaeche');
  for (const m of s.minima) { if (!m.seite) continue; const px = sx(s.t[m.i]), py = sy(s.h[m.i]);
    x.fillStyle = m.seite === 'L' ? css('--serie1') : css('--serie2'); x.strokeStyle = ring; x.lineWidth = 2; x.beginPath();
    if (m.seite === 'L') x.arc(px, py, 5, 0, 7); else x.rect(px - 5, py - 5, 10, 10); x.fill(); x.stroke(); }
  const tip = $('tipSignal');
  c.onpointermove = (e) => { const r = c.getBoundingClientRect(), px = e.clientX - r.left; let bi = 0, bd = Infinity; s.t.forEach((t, i) => { const d = Math.abs(sx(t) - px); if (d < bd) { bd = d; bi = i; } });
    tooltip(tip, c, px, e.clientY - r.top, `${fmt(s.t[bi], 2)} s · ${vz(s.h[bi])} mm`); };
  c.onpointerleave = () => tip.style.opacity = 0;
}
function zeichneZyklen(k, g) {
  const c = $('dZyklen'); if (!c) return; const { x, w, h } = leinwand(c), z = k.zyklen; if (!z.length) return;
  const rd = { l: 40, r: 10, t: 18, b: 24 }; const lim = Math.max(g * 2, ...z.flatMap(q => [Math.abs(q.dmin), Math.abs(q.dmax)])) * 1.15;
  const { sx, sy } = achsen(x, w, h, rd, -lim, lim, 0.5, z.length + 0.5, 'Zyklus', 'mm');
  x.fillStyle = css('--aktiv'); x.fillRect(rd.l, sy(g), w - rd.l - rd.r, sy(-g) - sy(g));
  x.strokeStyle = css('--text'); x.globalAlpha = 0.5; x.beginPath(); x.moveTo(rd.l, sy(0)); x.lineTo(w - rd.r, sy(0)); x.stroke(); x.globalAlpha = 1;
  const ring = css('--flaeche'), t = css('--text');
  z.forEach((q, i) => { const px = sx(i + 1);
    x.fillStyle = t; x.strokeStyle = ring; x.lineWidth = 2; x.beginPath(); x.arc(px - 5, sy(q.dmin), 5, 0, 7); x.fill(); x.stroke();
    x.strokeStyle = t; x.beginPath(); x.arc(px + 5, sy(q.dmax), 4.5, 0, 7); x.stroke(); });
  const tip = $('tipZyklen');
  c.onpointermove = (e) => { const r = c.getBoundingClientRect(), px = e.clientX - r.left; const i = Math.min(z.length - 1, Math.max(0, Math.round((px - rd.l) / (w - rd.l - rd.r) * z.length - 0.5)));
    tooltip(tip, c, px, e.clientY - r.top, `Zyklus ${i + 1}: min ${vz(z[i].dmin)} mm · max ${vz(z[i].dmax)} mm`); };
  c.onpointerleave = () => tip.style.opacity = 0;
}

// ============================================================
// REGELWERK-ANSICHT
// ============================================================
const PARAM_NAMEN = { max: 'Maximum', min: 'Minimum', kopf_mm_px: 'Kopf', becken_mm_px: 'Becken', min_s: 'Minimum', max_s: 'Maximum', min_quote: 'Mindestanteil', faktor: 'Faktor', grenzwert_mm: 'Grenzwert', hoehen_anteil: 'Höhenanteil', haltezeit_s: 'Haltezeit', ueberdeckung: 'Überdeckung', max_min: 'Maximum', anzahl: 'Anzahl', fenster_min: 'Zeitfenster', bewegung: 'Bewegung', dauer_s: 'Dauer', max_h: 'Maximum', min_min: 'Minimum', pause_min: 'Pause' };
function zeichneRegeln() {
  const gruppen = [...new Set(RW.regeln.map(r => r.gruppe))];
  const fuelle = (txt, p) => esc(txt).replace(/\{(\w+)\}/g, (_, k) => `<strong>${fmt(p[k], Number.isInteger(p[k]) ? 0 : 2)}</strong>`);
  $('regelListe').innerHTML = gruppen.map(g => `<h2 style="margin-top:8px">${esc(g)}</h2>` + RW.regeln.filter(r => r.gruppe === g).map(r => `
    <div class="karte regel-karte"><div class="regel-kopf"><span class="regel-id">${r.id}</span><h3>${esc(r.titel)}</h3><span class="marke">${r.art}</span></div>
      <p>Wenn ${fuelle(r.wenn, r.parameter)}, dann ${fuelle(r.dann, r.parameter)}</p>
      ${Object.keys(r.parameter).length ? `<div class="raster">${Object.entries(r.parameter).map(([k, v]) => `<label class="feld">${PARAM_NAMEN[k] || k} <small>(${esc(r.einheit[k] || '')})</small><input type="number" step="any" data-regel="${r.id}" data-param="${k}" value="${v}"></label>`).join('')}</div>` : ''}
      <p class="klein gedimmt">Begründung: ${esc(r.begruendung)}</p>
      ${r.quelle ? `<p class="klein">Quelle: <a href="${esc(r.quelle.url)}" target="_blank" rel="noopener">${esc(r.quelle.text)}</a></p>` : '<p class="klein gedimmt">Quelle: eigene Festlegung dieser App (noch nicht validiert)</p>'}
    </div>`).join('')).join('');
}
$('regelnSpeichern').addEventListener('click', () => {
  document.querySelectorAll('#regelListe input[data-regel]').forEach(i => { const v = parseFloat(i.value); if (Number.isFinite(v)) RW.regeln.find(r => r.id === i.dataset.regel).parameter[i.dataset.param] = v; });
  speicher.schreib('regelwerk', RW); BOX.logik?.setRegeln(RW); aktualisiereMessListe(); zeichneRegeln(); protokoll('Regelwerk gespeichert');
});
$('regelnZurueck').addEventListener('gehalten', () => { speicher.schreib('regelwerk', null); RW = ladeRegelwerk(); BOX.logik?.setRegeln(RW); zeichneRegeln(); aktualisiereMessListe(); protokoll('Regelwerk auf Standard zurückgesetzt'); });
$('regelnExport').addEventListener('click', () => herunterladen('gangbild_regelwerk.json', JSON.stringify(RW, null, 2), 'application/json'));
$('regelnImport').addEventListener('change', async (e) => { try { const d = JSON.parse(await e.target.files[0].text()); speicher.schreib('regelwerk', d); RW = ladeRegelwerk(); BOX.logik?.setRegeln(RW); zeichneRegeln(); protokoll('Regelwerk importiert'); } catch (err) { protokoll('Import fehlgeschlagen: ' + err.message, 'fehler'); } });

// ============================================================
// BOX LIVE
// ============================================================
const BOX = { laeuft: false, modell: null, stream: null, logik: null, kalibBis: 0, zoneModus: false, letztesBild: 0, aufnahme: null, vorher: null, letzteMessung: null };
const lv = $('liveVideo');
const bew = document.createElement('canvas'); bew.width = 160; bew.height = 90; const bctx = bew.getContext('2d', { willReadFrequently: true });
const KALIB_KEY = 'box.kalibrierung';
const ZUSTAND_NAME = { stehen: 'Stehen', liegen: 'Liegen', fressen: 'Fressen', unsichtbar: 'Nicht im Bild' };

// IndexedDB für Clips und Standbilder
const DB = {
  db: null,
  async oeffne() { if (this.db) return this.db; this.db = await new Promise((res, rej) => { const r = indexedDB.open('gangbild', 2); r.onupgradeneeded = () => { const db = r.result;
      for (const s of ['clips', 'bilder']) if (!db.objectStoreNames.contains(s)) { const st = db.createObjectStore(s, { keyPath: 'id', autoIncrement: true }); st.createIndex('tag', 'tag'); }
      if (!db.objectStoreNames.contains('tbBilder')) db.createObjectStore('tbBilder', { keyPath: 'id' }).createIndex('eintrag', 'eintrag'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('Datenbank ist in einem anderen Tab geöffnet')); }); return this.db; },
  speichere(store, obj) { return this.tx(store, 'readwrite', s => s.put(obj)); },
  async index(store, idx, key) { const db = await this.oeffne(); return new Promise((res) => { const r = db.transaction(store).objectStore(store).index(idx).getAll(key); r.onsuccess = () => res(r.result || []); r.onerror = () => res([]); }); },
  async zaehle(store, idx) { const db = await this.oeffne(); return new Promise((res) => { const m = new Map(), r = db.transaction(store).objectStore(store).index(idx).openKeyCursor();
    r.onsuccess = () => { const c = r.result; if (!c) return res(m); m.set(c.key, (m.get(c.key) || 0) + 1); c.continue(); }; r.onerror = () => res(m); }); },
  async tx(store, mode, fn) { const db = await this.oeffne(); return new Promise((res, rej) => { const t = db.transaction(store, mode), s = t.objectStore(store); const r = fn(s); t.oncomplete = () => res(r?.result); t.onerror = () => rej(t.error); }); },
  put(store, obj) { return this.tx(store, 'readwrite', s => s.add(obj)); },
  async tag(store, tag) { const db = await this.oeffne(); return new Promise((res) => { const r = db.transaction(store).objectStore(store).index('tag').getAll(tag); r.onsuccess = () => res(r.result || []); r.onerror = () => res([]); }); },
  del(store, id) { return this.tx(store, 'readwrite', s => s.delete(id)); },
  async begrenze(store, max) { const db = await this.oeffne(); const keys = await new Promise(res => { const r = db.transaction(store).objectStore(store).getAllKeys(); r.onsuccess = () => res(r.result); }); for (const k of keys.slice(0, Math.max(0, keys.length - max))) await this.del(store, k); }
};

// Verlauf (Segmente, Ereignisse) über Sitzungen hinweg
let VERLAUF = speicher.lies('box.verlauf', { segmente: [], ereignisse: [] });
let VERLAUF_BASIS = null;
function sichereVerlauf() {
  if (!BOX.logik) return;
  const grenze = Date.now() - 14 * 86400000;
  VERLAUF = { segmente: [...VERLAUF_BASIS.segmente, ...BOX.logik.segmente].filter(s => s.ende > grenze), ereignisse: [...VERLAUF_BASIS.ereignisse, ...BOX.logik.ereignisse].filter(e => e.t > grenze) };
  speicher.schreib('box.verlauf', VERLAUF);
}

async function kamerasAuflisten() {
  try { const d = await navigator.mediaDevices.enumerateDevices(); const sel = $('kameraWahl'), alt = sel.value;
    sel.innerHTML = '<option value="">Standardkamera</option>' + d.filter(x => x.kind === 'videoinput').map((x, i) => `<option value="${x.deviceId}">${esc(x.label || 'Kamera ' + (i + 1))}</option>`).join(''); sel.value = alt; } catch { }
}
async function ladeModell() {
  if (BOX.modell) return BOX.modell;
  if (window.__detektorOverride) { BOX.modell = { detect: window.__detektorOverride }; $('modellStatus').textContent = 'Testdetektor aktiv'; return BOX.modell; }
  $('modellStatus').textContent = 'KI-Modell wird geladen …'; $('liveFlaeche').classList.add('skelett');
  const lade = (src) => new Promise((res, rej) => { if (document.querySelector(`script[src="${src}"]`)) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Laden fehlgeschlagen: ' + src)); document.head.append(s); });
  await lade('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js');
  await lade('https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2.2.3/dist/coco-ssd.min.js');
  const base = document.querySelector('input[name="modell"]:checked').value;
  try { BOX.modell = await cocoSsd.load({ base }); } finally { $('liveFlaeche').classList.remove('skelett'); }
  $('modellStatus').textContent = `KI-Modell bereit (${base === 'mobilenet_v2' ? 'genau' : 'schnell'})`; protokoll('KI-Modell geladen: COCO-SSD ' + base);
  return BOX.modell;
}
const TIERE = { horse: 1, cow: 0.8, sheep: 0.7, dog: 0.6, bear: 0.6, elephant: 0.5, zebra: 0.8, giraffe: 0.4, cat: 0.4 };
function waehlePferd(pred, vw, vh) {
  let best = null, bs = 0;
  for (const p of pred) { const g = TIERE[p.class]; if (!g || p.score < 0.3) continue; const s = p.score * g; if (s > bs) { bs = s; best = p; } }
  if (!best) return null; const [x, y, w, h] = best.bbox; return { x: x / vw, y: y / vh, w: w / vw, h: h / vh, klasse: best.class, score: best.score };
}
function bewegung(box, zone) {
  bctx.drawImage(lv, 0, 0, bew.width, bew.height); const d = bctx.getImageData(0, 0, bew.width, bew.height).data;
  const g = new Uint8Array(bew.width * bew.height); for (let i = 0; i < g.length; i++) g[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10;
  const vorher = BOX.vorher; BOX.vorher = g; if (!vorher) return { b: 0, z: 0 };
  const anteil = (r) => { if (!r) return 0; const x0 = Math.max(0, Math.floor(r.x * bew.width)), x1 = Math.min(bew.width, Math.ceil((r.x + r.w) * bew.width)), y0 = Math.max(0, Math.floor(r.y * bew.height)), y1 = Math.min(bew.height, Math.ceil((r.y + r.h) * bew.height));
    let n = 0, m = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * bew.width + x; n++; if (Math.abs(g[i] - vorher[i]) > 20) m++; } return n ? m / n : 0; };
  return { b: anteil(box), z: zone ? anteil({ x: zone[0], y: zone[1], w: zone[2] - zone[0], h: zone[3] - zone[1] }) : 0 };
}

$('boxStart').addEventListener('click', starteBox);
$('boxStopp').addEventListener('click', stoppeBox);
async function starteBox() {
  try {
    $('boxStart').disabled = true; $('boxInfo').textContent = 'Kamera wird gestartet …';
    BOX.audio = BOX.audio || new (window.AudioContext || window.webkitAudioContext)(); BOX.audio.resume();
    const id = $('kameraWahl').value;
    BOX.stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: id ? { exact: id } : undefined, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    lv.srcObject = BOX.stream; await lv.play(); lv.hidden = false; $('liveLeer').hidden = true; kamerasAuflisten();
    await ladeModell();
    BOX.logik = new BoxLogik(RW, speicher.lies(KALIB_KEY, { proben: [], zone: null }));
    VERLAUF_BASIS = JSON.parse(JSON.stringify(VERLAUF));
    BOX.laeuft = true; BOX.letztesBild = 0; BOX.vorher = null;
    $('boxStopp').disabled = false; ['kalibStart', 'zoneZeichnen', 'zoneLoeschen'].forEach(k => $(k).disabled = false); $('zaehlerLive').hidden = false;
    $('boxInfo').textContent = `${lv.videoWidth}×${lv.videoHeight}`; aktualisiereKalibInfo();
    try { BOX.wake = await navigator.wakeLock?.request('screen'); } catch { }
    protokoll('Box-Überwachung gestartet'); boxTakt();
  } catch (err) { $('boxStart').disabled = false; $('boxInfo').textContent = err.message; protokoll('Box live: ' + err.message, 'fehler'); stoppeBox(true); }
}
function stoppeBox(still) {
  BOX.laeuft = false; clearTimeout(BOX.timer); sichereVerlauf();
  BOX.stream?.getTracks().forEach(t => t.stop()); BOX.stream = null; lv.hidden = true; $('liveLeer').hidden = false;
  $('boxStart').disabled = false; $('boxStopp').disabled = true; $('zaehlerLive').hidden = true; ['kalibStart', 'zoneZeichnen', 'zoneLoeschen'].forEach(k => $(k).disabled = true);
  setzeZustandChip('aus'); BOX.wake?.release?.(); if (still !== true) protokoll('Box-Überwachung gestoppt');
}
document.addEventListener('visibilitychange', async () => { if (BOX.laeuft && document.visibilityState === 'visible') { try { BOX.wake = await navigator.wakeLock?.request('screen'); } catch { } } });

async function boxTakt() {
  if (!BOX.laeuft) return; const t0 = performance.now();
  try {
    const vw = lv.videoWidth, vh = lv.videoHeight;
    const pred = await BOX.modell.detect(lv, 10, 0.25);
    const box = waehlePferd(pred, vw, vh), zone = BOX.logik.kalib.zone;
    const bw = bewegung(box, zone);
    const jetzt = Date.now();
    if (BOX.kalibBis > jetzt && box) BOX.logik.kalibrierProbe(box);
    if (BOX.kalibBis && BOX.kalibBis <= jetzt) { BOX.kalibBis = 0; speicher.schreib(KALIB_KEY, BOX.logik.kalib); aktualisiereKalibInfo(); protokoll(`Kalibrierung gespeichert (${BOX.logik.kalib.proben.length} Proben)`); }
    const r = BOX.logik.takt(jetzt, { box, bewegung: bw.b, bewegungZone: bw.z });
    BOX.letzteMessung = { box, r, bw };
    $('kalibStart').textContent = BOX.kalibBis > jetzt ? `Kalibriert … ${Math.ceil((BOX.kalibBis - jetzt) / 1000)} s` : 'Stehhöhe kalibrieren (30 s)';
    setzeZustandChip(r.zustand, r.seit);
    $('liveWerte').textContent = box ? `Höhe ${Number.isFinite(r.anteil) ? Math.round(r.anteil * 100) + ' %' : '–'} · Bewegung ${Math.round(bw.b * 100)} % · ${box.klasse} ${Math.round(box.score * 100)} %` : 'kein Pferd erkannt';
    zeichneLive(box, r);
    for (const e of r.neueEreignisse) { protokoll(e.text); if ($('optClips').checked) nimmClipAuf(e.typ); }
    for (const a of r.alarme) loeseAlarmAus(a);
    if ($('optBilder').checked && jetzt - BOX.letztesBild >= +$('bildAbstand').value * 60000) { BOX.letztesBild = jetzt; sichereStandbild('regelmäßig'); }
    if (jetzt - (BOX.letztesSichern || 0) > 10000) { BOX.letztesSichern = jetzt; sichereVerlauf(); }
  } catch (err) { protokoll('Auswertung Box: ' + err.message, 'fehler'); }
  const intervall = 1000 / Math.max(0.5, +$('takt').value || 2);
  BOX.timer = setTimeout(boxTakt, Math.max(0, intervall - (performance.now() - t0)));
}
function setzeZustandChip(z, seit) {
  const c = $('zustandChip'); c.className = 'zustand-chip z-' + z;
  $('zustandText').textContent = z === 'aus' ? 'Aus' : `${ZUSTAND_NAME[z]}${seit ? ' · seit ' + Math.max(0, Math.round((Date.now() - seit) / 60000)) + ' min' : ''}`;
}
function zeichneLive(box, r) {
  const c = $('liveUeber'), dpr = window.devicePixelRatio || 1, w = lv.clientWidth, h = lv.clientHeight;
  c.style.width = w + 'px'; c.style.height = h + 'px'; c.style.left = lv.offsetLeft + 'px'; c.style.top = lv.offsetTop + 'px';
  c.width = w * dpr; c.height = h * dpr; const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
  const zone = BOX.zoneEntwurf || BOX.logik?.kalib.zone;
  if (zone) { x.setLineDash([6, 4]); x.strokeStyle = css('--zone'); x.lineWidth = 2; x.strokeRect(zone[0] * w, zone[1] * h, (zone[2] - zone[0]) * w, (zone[3] - zone[1]) * h); x.setLineDash([]);
    x.font = `600 13px ${css('--schrift')}`; x.fillStyle = css('--overlay-grund'); x.fillRect(zone[0] * w, zone[1] * h - 20, 86, 20); x.fillStyle = css('--overlay-text'); x.fillText('Futterzone', zone[0] * w + 6, zone[1] * h - 6); }
  if (box) { x.strokeStyle = css('--markierung'); x.lineWidth = 3; x.strokeRect(box.x * w, box.y * h, box.w * w, box.h * h);
    const txt = ZUSTAND_NAME[r?.roh] || ''; x.font = `600 14px ${css('--schrift')}`; const tw = x.measureText(txt).width + 14;
    x.fillStyle = css('--overlay-grund'); x.fillRect(box.x * w, Math.max(0, box.y * h - 24), tw, 24); x.fillStyle = css('--overlay-text'); x.fillText(txt, box.x * w + 7, Math.max(0, box.y * h - 24) + 17); }
  if (BOX.kalibBis > Date.now()) { x.fillStyle = css('--overlay-grund'); x.fillRect(8, 8, 220, 28); x.fillStyle = css('--zone'); x.font = `600 13px ${css('--schrift')}`; x.fillText(`Kalibrierung … ${Math.ceil((BOX.kalibBis - Date.now()) / 1000)} s`, 16, 27); }
}
function aktualisiereKalibInfo() {
  const k = BOX.logik?.kalib || speicher.lies(KALIB_KEY, { proben: [] });
  $('kalibInfo').textContent = `${k.proben.length >= 10 ? 'Stehhöhe kalibriert (' + k.proben.length + ' Proben)' : 'Stehhöhe nicht kalibriert'}${k.zone ? ' · Futterzone gesetzt' : ' · keine Futterzone'}`;
}
$('kalibStart').addEventListener('click', () => { BOX.kalibBis = Date.now() + 30000; protokoll('Kalibrierung läuft 30 s – Pferd sollte stehen und sich in der Box bewegen'); });
$('zoneLoeschen').addEventListener('gehalten', () => { if (!BOX.logik) return; BOX.logik.kalib.zone = null; speicher.schreib(KALIB_KEY, BOX.logik.kalib); aktualisiereKalibInfo(); protokoll('Futterzone gelöscht'); });
$('zoneZeichnen').addEventListener('click', () => { BOX.zoneModus = !BOX.zoneModus; $('zoneZeichnen').setAttribute('aria-pressed', String(BOX.zoneModus)); $('zoneZeichnen').textContent = BOX.zoneModus ? 'Rechteck aufziehen …' : 'Futterzone einzeichnen'; });
(() => {
  const c = $('liveUeber'); let start = null;
  const pos = (e) => { const r = c.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
  c.addEventListener('pointerdown', (e) => { if (!BOX.zoneModus) return; start = pos(e); c.setPointerCapture(e.pointerId); });
  c.addEventListener('pointermove', (e) => { if (!start) return; const p = pos(e); BOX.zoneEntwurf = [Math.min(start[0], p[0]), Math.min(start[1], p[1]), Math.max(start[0], p[0]), Math.max(start[1], p[1])]; zeichneLive(BOX.letzteMessung?.box, BOX.letzteMessung?.r); });
  c.addEventListener('pointerup', () => { if (!start) return; start = null; const z = BOX.zoneEntwurf; BOX.zoneEntwurf = null;
    if (z && (z[2] - z[0]) > 0.02 && (z[3] - z[1]) > 0.02 && BOX.logik) { BOX.logik.kalib.zone = z; speicher.schreib(KALIB_KEY, BOX.logik.kalib); protokoll('Futterzone gespeichert'); }
    BOX.zoneModus = false; $('zoneZeichnen').setAttribute('aria-pressed', 'false'); $('zoneZeichnen').textContent = 'Futterzone einzeichnen'; aktualisiereKalibInfo(); });
})();

// ---------- Alarme ----------
function piep() {
  if (!$('optTon').checked || !BOX.audio) return; const a = BOX.audio;
  [0, 0.35, 0.7].forEach(dt => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; o.connect(g); g.connect(a.destination);
    const t = a.currentTime + dt; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25); o.start(t); o.stop(t + 0.3); });
}
async function loeseAlarmAus(a) {
  protokoll(`${a.stufe === 'alarm' ? 'ALARM' : 'Hinweis'} (${a.regel}): ${a.titel} – ${a.text}`, a.stufe === 'alarm' ? 'fehler' : 'info');
  $('alarmTitel').textContent = a.titel + ':'; $('alarmText').textContent = a.text; $('alarmband').dataset.aktiv = 'true';
  $('alarmband').querySelector('.status').className = 'status ' + (a.stufe === 'alarm' ? 'krit' : 'warn'); $('alarmband').querySelector('.status').lastChild.textContent = a.stufe === 'alarm' ? 'Alarm' : 'Hinweis';
  piep();
  if ($('optMitteilung').checked && 'Notification' in window && Notification.permission === 'granted') { try { new Notification('Gangbild: ' + a.titel, { body: a.text, tag: a.regel }); } catch { } }
  if ($('optHandy').checked) sendeHandy(a.titel, a.text).catch(err => protokoll('Handy-Mitteilung fehlgeschlagen: ' + err.message, 'fehler'));
  if ($('optClips').checked) nimmClipAuf('alarm-' + a.regel);
  sichereStandbild('alarm-' + a.regel);
}
$('alarmQuittieren').addEventListener('click', () => $('alarmband').dataset.aktiv = 'false');
$('optMitteilung').addEventListener('change', async (e) => { if (e.target.checked && 'Notification' in window && Notification.permission !== 'granted') { const p = await Notification.requestPermission(); if (p !== 'granted') { e.target.checked = false; protokoll('Browser-Mitteilungen wurden nicht erlaubt', 'fehler'); } } speichereOptionen(); });
function ntfyUrl(extra) { const s = $('ntfyServer').value.replace(/\/+$/, ''), t = $('ntfyThema').value.trim(); if (!t) throw new Error('Kein ntfy-Thema eingetragen'); const q = new URLSearchParams(extra); if ($('ntfyMail').value.trim()) q.set('email', $('ntfyMail').value.trim()); return `${s}/${encodeURIComponent(t)}?${q}`; }
async function sendeHandy(titel, text) {
  let bild = null; if ($('ntfyBild').checked && BOX.stream) bild = await standbildBlob();
  const r = bild ? await fetch(ntfyUrl({ title: 'Gangbild: ' + titel, message: text, priority: 'high', tags: 'horse', filename: 'box.jpg' }), { method: 'PUT', body: bild })
    : await fetch(ntfyUrl({ title: 'Gangbild: ' + titel, priority: 'high', tags: 'horse' }), { method: 'POST', body: text });
  if (!r.ok) throw new Error('Server antwortet ' + r.status); protokoll('Handy-Mitteilung gesendet');
}
$('ntfyTest').addEventListener('click', async () => { const k = $('ntfyTest'); k.textContent = 'Wird gesendet …';
  try { await sendeHandy('Test', 'Wenn du das liest, kommen Alarme auf dem Handy an.'); k.textContent = 'Gesendet ✓'; }
  catch (err) { k.textContent = 'Fehlgeschlagen'; protokoll('Testnachricht fehlgeschlagen: ' + err.message, 'fehler'); }
  setTimeout(() => k.textContent = 'Testnachricht senden', 3000); });
const OPTIONEN = ['optTon', 'optMitteilung', 'optHandy', 'optClips', 'optBilder', 'clipDauer', 'bildAbstand', 'ntfyServer', 'ntfyThema', 'ntfyMail', 'ntfyBild', 'takt'];
function speichereOptionen() { speicher.schreib('box.optionen', Object.fromEntries(OPTIONEN.map(k => [k, $(k).type === 'checkbox' ? $(k).checked : $(k).value]))); }
(() => { const o = speicher.lies('box.optionen', {}); for (const k of OPTIONEN) if (k in o) { if ($(k).type === 'checkbox') $(k).checked = o[k]; else $(k).value = o[k]; }
  if (!$('ntfyThema').value) $('ntfyThema').value = 'gangbild-' + Math.random().toString(36).slice(2, 10);
  OPTIONEN.forEach(k => $(k).addEventListener('change', speichereOptionen)); speichereOptionen(); })();

// ---------- Aufzeichnung ----------
function standbildBlob() { const c = document.createElement('canvas'); c.width = lv.videoWidth; c.height = lv.videoHeight; c.getContext('2d').drawImage(lv, 0, 0); return new Promise(r => c.toBlob(r, 'image/jpeg', 0.75)); }
async function sichereStandbild(anlass) { if (!BOX.stream) return; try { const b = await standbildBlob(); const t = Date.now(); await DB.put('bilder', { tag: tagSchluessel(t), t, anlass, blob: b }); DB.begrenze('bilder', 600); } catch (err) { protokoll('Standbild: ' + err.message, 'fehler'); } }
function nimmClipAuf(anlass) {
  if (!BOX.stream || BOX.aufnahme || !window.MediaRecorder) return;
  const typ = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find(t => MediaRecorder.isTypeSupported(t)); if (!typ) return;
  const teile = [], rec = new MediaRecorder(BOX.stream, { mimeType: typ, videoBitsPerSecond: 2_500_000 }), t = Date.now();
  BOX.aufnahme = rec; rec.ondataavailable = (e) => e.data.size && teile.push(e.data);
  rec.onstop = async () => { BOX.aufnahme = null; const blob = new Blob(teile, { type: typ }); try { await DB.put('clips', { tag: tagSchluessel(t), t, anlass, typ, blob }); DB.begrenze('clips', 150); protokoll(`Clip gespeichert (${anlass})`); } catch (err) { protokoll('Clip: ' + err.message, 'fehler'); } };
  rec.start(1000); setTimeout(() => rec.state !== 'inactive' && rec.stop(), (+$('clipDauer').value || 20) * 1000);
}

// ============================================================
// ZEITSTRAHL
// ============================================================
const Z_FARBE = { stehen: '--serie1', liegen: '--serie2', fressen: '--serie3', unsichtbar: '--neutral' };
function aktuelleSegmente() { if (BOX.laeuft) sichereVerlauf(); return VERLAUF; }
async function zeichneVerlauf() {
  const v = aktuelleSegmente();
  const tage = [...new Set([...v.segmente.map(s => tagSchluessel(s.start)), tagSchluessel(Date.now())])].sort().reverse();
  const sel = $('tagWahl'), alt = sel.value; sel.innerHTML = tage.map(t => `<option value="${t}">${new Date(t + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })}</option>`).join('');
  sel.value = tage.includes(alt) ? alt : tage[0]; const tag = sel.value;
  const von = new Date(tag + 'T00:00').getTime(), bis = von + 86400000;
  const seg = v.segmente.filter(s => s.ende > von && s.start < bis), ev = v.ereignisse.filter(e => e.t >= von && e.t < bis);
  const dauer = (z) => seg.filter(s => s.z === z).reduce((a, s) => a + Math.min(s.ende, bis) - Math.max(s.start, von), 0) / 60000;
  const ueberwacht = seg.reduce((a, s) => a + Math.min(s.ende, bis) - Math.max(s.start, von), 0) / 60000;
  const liegeSeg = seg.filter(s => s.z === 'liegen'), laengste = liegeSeg.reduce((m, s) => Math.max(m, s.ende - s.start), 0) / 60000;
  const hm = (min) => min >= 60 ? `${Math.floor(min / 60)} h ${Math.round(min % 60)} min` : `${Math.round(min)} min`;
  $('tagKacheln').innerHTML = [['Überwacht', hm(ueberwacht)], ['Liegen', hm(dauer('liegen'))], ['Stehen', hm(dauer('stehen'))], ['Fressen', hm(dauer('fressen'))], ['Hingelegt', ev.filter(e => e.typ === 'hinlegen').length + '×'], ['Längste Liegephase', hm(laengste)], ['Alarme', ev.filter(e => e.typ === 'alarm').length + '']]
    .map(([n, w]) => `<div class="kachel"><span class="name">${n}</span><span class="wert">${w}</span></div>`).join('');
  staffeln($('tagKacheln'));
  $('zsLegende').innerHTML = Object.entries(Z_FARBE).map(([z, f]) => `<span><i style="background:var(${f})"></i>${ZUSTAND_NAME[z]}</span>`).join('') + '<span>▼ Hinlegen</span><span>◆ Unruhe</span><span>● Alarm</span>';
  const c = $('zeitstrahl'), { x, w, h } = leinwand(c), rd = { l: 10, r: 10 }, sx = (t) => rd.l + (w - rd.l - rd.r) * (t - von) / 86400000;
  const text = css('--text'); x.font = `12px ${css('--schrift')}`; x.fillStyle = css('--flaeche-tief'); x.fillRect(rd.l, 40, w - rd.l - rd.r, 40);
  for (const s of seg) { x.fillStyle = css(Z_FARBE[s.z]); const a = sx(Math.max(s.start, von)), b = sx(Math.min(s.ende, bis)); x.fillRect(a, 40, Math.max(1, b - a - (b - a > 4 ? 2 : 0)), 40); }
  x.fillStyle = text; x.globalAlpha = 0.74; x.textAlign = 'center';
  for (let hh = 0; hh <= 24; hh += 3) { const px = sx(von + hh * 3600000); x.fillText(String(hh).padStart(2, '0') + ':00', Math.min(w - 22, Math.max(22, px)), 100); x.globalAlpha = 0.15; x.fillRect(px, 36, 1, 48); x.globalAlpha = 0.74; }
  x.globalAlpha = 1;
  for (const e of ev) { const px = sx(e.t); x.fillStyle = e.typ === 'alarm' ? css('--krit') : text; x.beginPath();
    if (e.typ === 'hinlegen') { x.moveTo(px - 5, 20); x.lineTo(px + 5, 20); x.lineTo(px, 30); } else if (e.typ === 'unruhe') { x.moveTo(px, 18); x.lineTo(px + 5, 24); x.lineTo(px, 30); x.lineTo(px - 5, 24); } else if (e.typ === 'alarm') x.arc(px, 12, 5, 0, 7); else continue; x.fill(); }
  const tip = $('zsTip');
  c.onpointermove = (e) => { const r = c.getBoundingClientRect(), px = e.clientX - r.left, t = von + (px - rd.l) / (w - rd.l - rd.r) * 86400000; const s = seg.find(q => q.start <= t && q.ende >= t);
    tooltip(tip, c, px, e.clientY - r.top, s ? `${ZUSTAND_NAME[s.z]} · ${uhr(s.start)}–${uhr(s.ende)} (${hm((s.ende - s.start) / 60000)})` : `${uhr(t)} · keine Überwachung`); };
  c.onpointerleave = () => tip.style.opacity = 0;
  $('ereignisTabelle').innerHTML = `<thead><tr><th>Zeit</th><th>Art</th><th>Text</th></tr></thead><tbody>${ev.map(e => `<tr><td>${uhr(e.t)}</td><td>${e.typ}</td><td style="text-align:left">${esc(e.text)}</td></tr>`).join('') || '<tr><td colspan="3">keine Ereignisse</td></tr>'}</tbody>`;
  $('tagExport').onclick = () => herunterladen(`gangbild_box_${tag}.csv`, 'Zustand;Start;Ende;Dauer_min\n' + seg.map(s => [ZUSTAND_NAME[s.z], new Date(s.start).toLocaleString('de-DE'), new Date(s.ende).toLocaleString('de-DE'), ((s.ende - s.start) / 60000).toFixed(1).replace('.', ',')].join(';')).join('\n') + '\n\nZeit;Ereignis;Text\n' + ev.map(e => [new Date(e.t).toLocaleString('de-DE'), e.typ, e.text].join(';')).join('\n'), 'text/csv');
  $('tagLoeschen').ongehalten = null; $('tagLoeschen').onclick = null; BOX.tagLoeschenTag = tag; $('tagLoeschen').__aktion = () => { VERLAUF.segmente = VERLAUF.segmente.filter(s => tagSchluessel(s.start) !== tag); VERLAUF.ereignisse = VERLAUF.ereignisse.filter(e => tagSchluessel(e.t) !== tag); if (VERLAUF_BASIS) VERLAUF_BASIS = JSON.parse(JSON.stringify(VERLAUF)); speicher.schreib('box.verlauf', VERLAUF); zeichneVerlauf(); };
  // Galerien
  try {
    const [clips, bilder] = await Promise.all([DB.tag('clips', tag), DB.tag('bilder', tag)]);
    const alteUrls = [...document.querySelectorAll('#clipGalerie video, #bildGalerie img')].map(el => el.src);
    $('clipInfo').textContent = `${clips.length} Clips`; $('bildInfo').textContent = `${bilder.length} Bilder`;
    $('clipGalerie').innerHTML = clips.reverse().map(c => `<figure><video src="${URL.createObjectURL(c.blob)}" controls preload="metadata"></video><figcaption>${uhr(c.t)} · ${esc(c.anlass)} <button class="knopf leise" data-dl="${c.id}">Laden</button></figcaption></figure>`).join('') || '<p class="gedimmt klein">keine Clips an diesem Tag</p>';
    $('bildGalerie').innerHTML = bilder.reverse().slice(0, 300).map(b => `<figure><img src="${URL.createObjectURL(b.blob)}" alt="Standbild ${uhr(b.t)}" loading="lazy"><figcaption>${uhr(b.t)} · ${esc(b.anlass)}</figcaption></figure>`).join('') || '<p class="gedimmt klein">keine Standbilder an diesem Tag</p>';
    setTimeout(() => alteUrls.forEach(u => URL.revokeObjectURL(u)), 1000);
    $('clipGalerie').querySelectorAll('[data-dl]').forEach(btn => btn.onclick = () => { const c = clips.find(q => q.id === +btn.dataset.dl); herunterladen(`box_${tag}_${uhr(c.t).replace(':', '-')}.${c.typ.includes('mp4') ? 'mp4' : 'webm'}`, c.blob); });
  } catch (err) { protokoll('Galerie: ' + err.message, 'fehler'); }
}
$('tagWahl').addEventListener('change', zeichneVerlauf);

// ============================================================
// TAGEBUCH-ANSICHT
// ============================================================
const TB = {
  eintraege: speicher.lies('tagebuch', []).map(e => Tagebuch.migriere(e)),
  anp: { ...Tagebuch.leereAnpassung(), ...speicher.lies('tagebuch.anpassung', {}) },
  aktuell: null, eigenFeld: null, editorOffen: new Set(speicher.lies('tagebuch.editorOffen', [])),
  modell() { return Tagebuch.modell(TB.anp); },
  speichereAnp() { speicher.schreib('tagebuch.anpassung', TB.anp); },
  heute() { return tagSchluessel(Date.now()); },
  pferde() { return [...new Set([...speicher.lies('pferde', []), ...TB.eintraege.map(e => e.pferd), ...MESS.map(m => m.pferd)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de')); },
  speichereListe() { TB.eintraege.sort((a, b) => b.datum.localeCompare(a.datum) || a.pferd.localeCompare(b.pferd)); speicher.schreib('tagebuch', TB.eintraege); },
  oeffne() { if (!$('tbDatum').value) $('tbDatum').value = TB.heute(); TB.fuellePferde(); TB.lade(); },
  fuellePferde() {
    const p = TB.pferde(), alt = $('tbPferd').value || speicher.lies('tagebuch.pferd', p[0] || '');
    $('tbPferd').innerHTML = p.map(n => `<option>${esc(n)}</option>`).join('') + '<option value="__neu">+ Neues Pferd …</option>';
    $('tbPferd').value = p.includes(alt) ? alt : (p[0] || '__neu'); $('tbNeuFeld').hidden = $('tbPferd').value !== '__neu';
    const f = $('tbFilter').value; $('tbFilter').innerHTML = '<option value="">alle</option>' + p.map(n => `<option>${esc(n)}</option>`).join(''); $('tbFilter').value = p.includes(f) ? f : '';
  },
  pferd() { return $('tbPferd').value === '__neu' ? $('tbNeu').value.trim() : $('tbPferd').value; },
  lade() {
    const d = $('tbDatum').value, p = TB.pferd(), e = TB.eintraege.find(x => x.datum === d && x.pferd === p);
    TB.aktuell = e ? JSON.parse(JSON.stringify(e)) : Tagebuch.leer(d, p, TB.modell()); TB.eigenFeld = null;
    $('tbLoeschen').hidden = !e; $('tbHinweis').textContent = e ? 'Vorhandener Eintrag – Änderungen überschreiben ihn.' : 'Neuer Eintrag, alles auf „unauffällig“ vorausgewählt.';
    TB.zeichneFormular(); TB.zeichneAuto(); TB.zeichneListe(); TBB.zeige();
  },
  zaehle() { const n = Tagebuch.befunde(TB.aktuell, RW, TB.modell()).length; $('tbStatus').textContent = n ? `${n} Auffälligkeit${n > 1 ? 'en' : ''}` : 'alles unauffällig'; },
  // Aufklappbare Karte (R52): Zustand je Karte gemerkt, rechts im Kopf eine Kurzfassung für die Übersicht
  klappKarte(key, titel, inhalt) {
    const offen = speicher.lies('klapp.' + key, true);
    return `<details class="karte aufklapp-karte" data-klapp="${key}" ${offen ? 'open' : ''}><summary><h2>${titel}</h2><span class="klein gedimmt karte-zusatz" data-zusatz="${key}"></span><span class="klapp" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></span></summary>${inhalt}</details>`;
  },
  zusaetze() {
    const e = TB.aktuell; if (!e) return; const m = TB.modell(), setze = (key, text, warn) => { const el = document.querySelector(`[data-zusatz="${key}"]`); if (el) { el.textContent = text; el.classList.toggle('warn', !!warn); } };
    for (const g of m) { const felder = g.felder.filter(f => !f.aus);
      if (g.id === 'g_vital') { setze(g.id, felder.filter(f => Number.isFinite(e.vital[f.id])).map(f => `${String(e.vital[f.id]).replace('.', ',')} ${f.einheit}`).join(' · ') || 'nicht gemessen'); continue; }
      if (felder.some(f => f.typ === 'mehrfach')) { setze(g.id, e.ereignisse.join(', ') || 'nichts'); continue; }
      if (g.info) { setze(g.id, felder.map(f => Tagebuch.wahl(e, f).text).filter(t => t && t !== '–').join(' · ')); continue; }
      const n = felder.filter(f => f.typ === 'auswahl' && Tagebuch.wahl(e, f).status === 'auffaellig').length;
      setze(g.id, n ? `${n} auffällig` : 'unauffällig', n); }
    const p = TB.pferd(), d = $('tbDatum').value;
    $('tbKopfZusatz').textContent = [p, d ? new Date(d + 'T12:00').toLocaleDateString('de-DE') : ''].filter(Boolean).join(' · ');
    $('tbNotizZusatz').textContent = (e.notiz || '').trim() ? '„' + e.notiz.trim().slice(0, 40) + (e.notiz.trim().length > 40 ? '…' : '') + '“' : 'leer';
    TB.klappKnopf();
  },
  klappKnopf() { const alle = [...document.querySelectorAll('#ansicht-tagebuch details[data-klapp]')].filter(d => !d.hidden); $('tbAlleKlapp').textContent = alle.some(d => d.open) ? 'Alle einklappen' : 'Alle aufklappen'; },
  // Kontextmenüs zu den gewählten Ereignissen
  detailsHtml() {
    const e = TB.aktuell; if (!e) return ''; e.details ||= {}; TB.detailEvs = [...e.ereignisse];
    return TB.detailEvs.map((ev, i) => { const d = e.details[ev] || {};
      const feld = (f) => { const id = `det_${i}_${f.id}`, attr = `id="${id}" data-det="${i}|${f.id}"`, v = d[f.id];
        if (f.typ === 'mehrfach') return `<div class="feld breit"><span>${esc(f.name)}</span><div class="chips">${f.optionen.map(o => `<label class="chip"><input type="checkbox" data-det-mehr="${i}|${f.id}" value="${esc(o)}" ${(v || []).includes(o) ? 'checked' : ''}>${esc(o)}</label>`).join('')}</div></div>`;
        if (f.typ === 'auswahl') return `<label class="feld">${esc(f.name)}<select ${attr}><option value="">–</option>${f.optionen.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
        if (f.typ === 'datum') return `<label class="feld">${esc(f.name)}<input type="date" ${attr} value="${esc(v || '')}">${f.hinweis ? `<span class="klein gedimmt">${esc(f.hinweis)}</span>` : ''}</label>`;
        if (f.typ === 'betrag') return `<label class="feld">${esc(f.name)}<input type="text" inputmode="decimal" autocomplete="off" ${attr} value="${esc(v || '')}" placeholder="${esc(f.platz || '')}"><span class="klein gedimmt">erscheint unter Kosten</span></label>`;
        if (f.typ === 'zahl') return `<label class="feld">${esc(f.name)}<input type="text" inputmode="decimal" autocomplete="off" ${attr} value="${esc(v || '')}"></label>`;
        if (f.typ === 'text') return `<label class="feld breit">${esc(f.name)}<input type="text" autocomplete="off" ${attr} value="${esc(v || '')}" placeholder="${esc(f.platz || '')}"></label>`;
        return `<div class="feld breit"><label for="${id}">${esc(f.name)}</label><input type="text" autocomplete="off" ${attr} value="${esc(v || '')}" placeholder="${esc(f.platz || 'eintragen oder unten auswählen')}"><div class="vorschlaege" data-vorschlaege="${id}">${TB.vorschlagChips(f, v, id)}</div></div>`; };
      return `<section class="ereignis-detail" aria-label="${esc(ev)}"><h3>${esc(ev)}</h3><div class="raster">${Tagebuch.detailFelder(ev).map(feld).join('')}</div></section>`; }).join('');
  },
  vorschlagChips(f, wert, id) {
    const q = (wert || '').trim().toLowerCase();
    return Tagebuch.vorschlaege(TB.eintraege, f).filter(x => x.toLowerCase() !== q && (!q || x.toLowerCase().includes(q))).slice(0, 8)
      .map(x => `<button type="button" class="chip" data-vorschlag="${esc(x)}" data-ziel="${id}">${esc(x)}</button>`).join('');
  },
  detailFeld(el) { const [i, fid] = (el.dataset.det || el.dataset.detMehr).split('|'), ev = TB.detailEvs[+i]; return { ev, fid, f: Tagebuch.detailFelder(ev).find(x => x.id === fid) }; },
  setzeDetail(el, vorschlaegeNeu = true) {
    const a = TB.aktuell, { ev, fid, f } = TB.detailFeld(el); if (!ev) return; (a.details[ev] ||= {});
    if (el.dataset.detMehr) a.details[ev][fid] = [...document.querySelectorAll(`[data-det-mehr="${el.dataset.detMehr}"]:checked`)].map(x => x.value);
    else a.details[ev][fid] = el.value;
    if (vorschlaegeNeu && f?.typ === 'liste') { const box = document.querySelector(`[data-vorschlaege="${el.id}"]`); if (box) box.innerHTML = TB.vorschlagChips(f, el.value, el.id); }
  },
  zeichneFormular() {
    const e = TB.aktuell, R = Object.fromEntries(RW.regeln.map(r => [r.id, r.parameter])), m = TB.modell();
    const neuForm = (f) => TB.eigenFeld !== f.id ? '' : `<div class="neu-wert" data-neu-form="${f.id}"><input type="text" data-neu-text="${f.id}" placeholder="Eigener Wert" autocomplete="off">
      ${f.typ === 'auswahl' && !f.info ? `<select data-neu-status="${f.id}" aria-label="Bewertung"><option value="auffaellig">gilt als auffällig</option><option value="normal">gilt als unauffällig</option><option value="neutral">nicht bewerten</option></select>` : ''}
      <button class="knopf" data-neu="${f.id}">Hinzufügen</button><button class="knopf leise" data-neu-abbruch="${f.id}">Abbrechen</button></div>`;
    const auswahl = (f) => {
      const w = Tagebuch.wahl(e, f), abw = w.status === 'auffaellig';
      const opts = f.optionen.filter(o => !o.aus || o.id === w.id);
      const beine = f.beine && abw ? `<div class="chips">${TB_BEINE.map(([k, n]) => `<label class="chip" title="${n}"><input type="checkbox" data-bein="${f.id}" value="${k}" ${(e.beine[f.id] || []).includes(k) ? 'checked' : ''}>${k}</label>`).join('')}</div>` : '';
      const grad = f.grad && abw ? `<label class="feld">Lahmheitsgrad (AAEP)<select data-grad="${f.id}">${['–', '1 – kaum sichtbar', '2 – nur unter Bedingungen', '3 – im Trab deutlich', '4 – auch im Schritt', '5 – belastet kaum'].map((t, k) => `<option value="${k}" ${(e.grad[f.id] || 0) == k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : '';
      return `<div class="feld tb-feld"><span class="kopf"><label for="tb_${f.id}">${esc(f.name)}</label>${abw ? '<span class="status warn"><i></i>auffällig</span>' : ''}</span>
        <select id="tb_${f.id}" data-feld="${f.id}">${opts.map(o => `<option value="${o.id}" ${o.id === w.id ? 'selected' : ''}>${esc(o.text)}</option>`).join('')}${w.id && !opts.some(o => o.id === w.id) ? `<option value="${w.id}" selected>${esc(w.text)}</option>` : ''}<option value="__eigen">+ Eigener Wert …</option></select>
        ${beine || grad ? `<div class="tb-zusatz">${beine}${grad}</div>` : ''}${neuForm(f)}</div>`;
    };
    const zahl = (f) => { const x = e.vital[f.id], p = R[f.regel], abw = Number.isFinite(x) && p && (x < p.min || x > p.max);
      return `<label class="feld tb-feld"><span class="kopf"><span>${esc(f.name)} (${f.einheit})</span><span class="status warn" data-vital-status="${f.id}" ${abw ? '' : 'hidden'}><i></i>auffällig</span></span><input type="text" inputmode="decimal" autocomplete="off" data-vital="${f.id}" value="${Number.isFinite(x) ? String(x).replace('.', ',') : ''}" placeholder="${p ? String(p.min).replace('.', ',') + '–' + String(p.max).replace('.', ',') : ''}"></label>`; };
    const mehrfach = (f) => `<div class="feld tb-feld" style="grid-column:1/-1"><div class="chips">${f.optionen.filter(o => !o.aus || e.ereignisse.includes(o.text)).map(o => `<label class="chip"><input type="checkbox" data-ereignis value="${esc(o.text)}" ${e.ereignisse.includes(o.text) ? 'checked' : ''}>${esc(o.text)}</label>`).join('')}
      <button class="chip" data-eigen-chip="${f.id}" type="button">+ Eigenes</button></div>${neuForm(f)}<div class="ereignis-details" id="tbEreignisDetails">${TB.detailsHtml()}</div></div>`;
    $('tbFormular').innerHTML = m.filter(g => !g.aus).map(g => { const felder = g.felder.filter(f => !f.aus); if (!felder.length) return '';
      return TB.klappKarte(g.id, esc(g.titel), `<div class="raster">${felder.map(f => ({ ...f, info: g.info })).map(f => f.typ === 'zahl' ? zahl(f) : f.typ === 'mehrfach' ? mehrfach(f) : auswahl(f)).join('')}</div>${g.id === 'g_vital' ? '<p class="klein gedimmt">Normalbereich in Ruhe, Regelwerk T1–T3</p>' : ''}`); }).join('');
    $('tbNotiz').value = e.notiz || '';
    TB.zaehle(); TB.zusaetze();
    if (TB.eigenFeld) document.querySelector(`[data-neu-text="${TB.eigenFeld}"]`)?.focus();
  },
  zeichneAuto() {
    const d = $('tbDatum').value, p = TB.pferd(), von = new Date(d + 'T00:00').getTime(), bis = von + 86400000;
    const seg = VERLAUF.segmente.filter(x => x.ende > von && x.start < bis), ev = VERLAUF.ereignisse.filter(x => x.t >= von && x.t < bis);
    const min = (z) => Math.round(seg.filter(x => x.z === z).reduce((a, x) => a + Math.min(x.ende, bis) - Math.max(x.start, von), 0) / 60000);
    const mess = MESS.filter(m => m.pferd === p && tagSchluessel(new Date(m.datum).getTime()) === d), teile = [];
    if (seg.length) teile.push(`Box: ${min('liegen')} min Liegen, ${min('fressen')} min Fressen, ${ev.filter(x => x.typ === 'hinlegen').length}× hingelegt, ${ev.filter(x => x.typ === 'alarm').length} Alarme`);
    for (const mm of mess) { const b = Gang.bewerte(mm.k, RW); teile.push(`Ganganalyse ${mm.k.bereich}: ${STATUS[b.status][1]}${b.seite && b.seite !== '?' ? ' (' + (b.seite === 'R' ? 'rechts' : 'links') + ')' : ''}`); }
    $('tbAuto').hidden = !teile.length;
    $('tbAuto').open = speicher.lies('klapp.auto', true);
    $('tbAuto').innerHTML = `<summary><h2>Automatisch erfasst</h2><span class="klein gedimmt karte-zusatz">${teile.length} aus Box und Ganganalyse</span><span class="klapp" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></span></summary><ul class="befunde">${teile.map(t => `<li class="befund">${statusHtml('info')}<div>${esc(t)}</div></li>`).join('')}</ul>`;
  },
  zeichneListe() {
    const f = $('tbFilter').value, m = TB.modell(), liste = TB.eintraege.filter(e => !f || e.pferd === f).slice(0, 60);
    $('tbListe').innerHTML = liste.map(e => { const b = Tagebuch.befunde(e, RW, m);
      const datum = new Date(e.datum + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: '2-digit' });
      const aktiv = TB.aktuell && e.datum === TB.aktuell.datum && e.pferd === TB.aktuell.pferd;
      return `<li><button class="tb-eintrag" data-tb="${e.id}" ${aktiv ? 'aria-current="true"' : ''}><span class="datum">${datum}</span><span>${esc(e.pferd)}</span>${statusHtml(b.length ? 'hinweis' : 'unauffaellig').replace('Hinweis', b.length + ' auffällig')}
        ${b.length || e.ereignisse.length || e.notiz ? `<span class="details">${esc([...b, ...e.ereignisse.map(ev => { const t = Tagebuch.detailText(e, ev); return t ? `${ev} (${t.length > 60 ? t.slice(0, 60) + '…' : t})` : ev; }), e.notiz ? '„' + e.notiz.slice(0, 80) + (e.notiz.length > 80 ? '…' : '') + '“' : ''].filter(Boolean).join(' · '))}</span>` : ''}</button></li>`; }).join('')
      || '<li class="klein gedimmt">Noch keine Einträge.</li>';
    staffeln($('tbListe')); TBB.markiereListe(); $('tbListeZusatz').textContent = `${liste.length} Eintr${liste.length === 1 ? 'ag' : 'äge'}`;
  },
  // Eigenen Wert anlegen (aus Tagebuch oder Editor)
  neuerWert(fid, text, status) {
    text = (text || '').trim(); if (!text) return null;
    const f = Tagebuch.alleFelder(TB.modell()).find(x => x.id === fid); if (!f) return null;
    const vorhanden = f.optionen.find(o => o.text.toLowerCase() === text.toLowerCase()); if (vorhanden) { if (vorhanden.aus) { TB.anp.optionenAus[fid] = (TB.anp.optionenAus[fid] || []).filter(x => x !== vorhanden.id); TB.speichereAnp(); } return vorhanden; }
    const st = f.typ === 'mehrfach' || f.info ? 'info' : (status || 'auffaellig');
    const o = { id: 'c' + Date.now().toString(36), text, status: st };
    (TB.anp.eigene[fid] ||= []).push(o); TB.speichereAnp(); protokoll(`Tagebuch: eigener Wert „${text}“ bei ${f.name} angelegt`); return o;
  },
  // ---------- Editor in den Einstellungen ----------
  zeichneEditor() {
    const m = TB.modell(), offen = (k) => TB.editorOffen.has(k) ? 'open' : '';
    const pfeile = (i, n, name) => `<button class="knopf leise" data-hoch ${i === 0 ? 'disabled' : ''} aria-label="${esc(name)} nach oben">↑</button><button class="knopf leise" data-runter ${i === n - 1 ? 'disabled' : ''} aria-label="${esc(name)} nach unten">↓</button>`;
    const griff = '<span class="griff" title="Ziehen zum Verschieben" aria-hidden="true">⠿</span>';
    $('tbEditor').innerHTML = `<ul class="sort-liste" data-ebene="gruppen">${m.map((g, gi) => `
      <li class="sort-zeile ${g.aus ? 'ist-aus' : ''}" data-id="${g.id}"><div class="sort-kopf">${griff}<label><input type="checkbox" data-aus="gruppe" data-id="${g.id}" ${g.aus ? '' : 'checked'}><span>${esc(g.titel)}</span></label>${pfeile(gi, m.length, g.titel)}</div>
        <details data-key="g:${g.id}" ${offen('g:' + g.id)}><summary>${g.felder.length} Feld${g.felder.length > 1 ? 'er' : ''}</summary>
          <ul class="sort-liste" data-ebene="felder" data-gruppe="${g.id}">${g.felder.map((f, fi) => `
            <li class="sort-zeile ${f.aus ? 'ist-aus' : ''}" data-id="${f.id}"><div class="sort-kopf">${griff}<label><input type="checkbox" data-aus="feld" data-id="${f.id}" ${f.aus ? '' : 'checked'}><span>${esc(f.name)}${f.typ === 'zahl' ? ' <span class="marke-status">Zahl</span>' : ''}</span></label>${pfeile(fi, g.felder.length, f.name)}</div>
              ${f.optionen ? `<details data-key="f:${f.id}" ${offen('f:' + f.id)}><summary>${f.optionen.length} Werte</summary>
                <ul class="sort-liste" data-ebene="optionen" data-feld="${f.id}">${f.optionen.map((o, oi) => `
                  <li class="sort-zeile ${o.aus ? 'ist-aus' : ''}" data-id="${o.id}"><div class="sort-kopf">${griff}<label><input type="checkbox" data-aus="option" data-feld="${f.id}" data-id="${o.id}" ${o.aus ? '' : 'checked'} ${o.id === 'b0' && f.typ === 'auswahl' ? 'disabled title="Vorauswahl bleibt sichtbar"' : ''}><span>${esc(o.text)}<small class="marke-status">${o.eigen ? 'eigen · ' : ''}${TB_STATUS_NAME[o.status]}</small></span></label>${o.eigen ? `<button class="knopf leise halten" data-loesche="${f.id}|${o.id}" title="Zum Löschen 1 s halten" aria-label="${esc(o.text)} löschen (halten)">✕</button>` : ''}${pfeile(oi, f.optionen.length, o.text)}</div></li>`).join('')}
                </ul>
                <div class="neu-wert"><input type="text" data-ed-text="${f.id}" placeholder="Eigener Wert" autocomplete="off">${f.typ === 'auswahl' && !g.info ? `<select data-ed-status="${f.id}" aria-label="Bewertung"><option value="auffaellig">gilt als auffällig</option><option value="normal">gilt als unauffällig</option><option value="neutral">nicht bewerten</option></select>` : ''}<button class="knopf" data-ed-neu="${f.id}">Hinzufügen</button></div>
              </details>` : ''}</li>`).join('')}
          </ul></details></li>`).join('')}</ul>`;
    document.querySelectorAll('#tbEditor [data-loesche]').forEach(b => b.addEventListener('gehalten', () => {
      const [fid, oid] = b.dataset.loesche.split('|'); TB.anp.eigene[fid] = (TB.anp.eigene[fid] || []).filter(o => o.id !== oid);
      TB.anp.optionen[fid] = (TB.anp.optionen[fid] || []).filter(x => x !== oid); TB.speichereAnp(); TB.nachAnpassung(); protokoll('Tagebuch: eigener Wert gelöscht (bestehende Einträge behalten ihren Text)');
    }));
  },
  nachAnpassung() { TB.zeichneEditor(); if (!$('ansicht-tagebuch').hidden && TB.aktuell) { TB.zeichneFormular(); TB.zeichneListe(); } },
  // Reihenfolge einer Ebene speichern
  speichereReihenfolge(ul) {
    const ids = [...ul.children].map(li => li.dataset.id), eb = ul.dataset.ebene;
    if (eb === 'gruppen') TB.anp.gruppen = ids; else if (eb === 'felder') TB.anp.felder[ul.dataset.gruppe] = ids; else if (eb === 'optionen') TB.anp.optionen[ul.dataset.feld] = ids;
    TB.speichereAnp(); TB.nachAnpassung();
  }
};
// --- Tagebuch: Bedienung ---
$('tbDatum').addEventListener('change', () => TB.lade());
$('tbPferd').addEventListener('change', () => { $('tbNeuFeld').hidden = $('tbPferd').value !== '__neu'; if ($('tbPferd').value === '__neu') $('tbNeu').focus(); else { speicher.schreib('tagebuch.pferd', $('tbPferd').value); TB.lade(); } });
// Neuer Name: Formular nicht neu aufbauen (sonst gehen Eingaben verloren, wenn man direkt ein Auswahlfeld antippt)
$('tbNeu').addEventListener('change', () => { const p = TB.pferd(); if (TB.eintraege.some(e => e.datum === $('tbDatum').value && e.pferd === p)) TB.lade(); else if (TB.aktuell) TB.aktuell.pferd = p; TBB.zeige(); TB.zusaetze(); });
$('tbFormular').addEventListener('change', (e) => {
  const t = e.target, a = TB.aktuell; if (!a) return;
  if (t.dataset.feld) {
    const fid = t.dataset.feld;
    if (t.value === '__eigen') { TB.eigenFeld = fid; t.value = a.werte[fid] ?? 'b0'; TB.zeichneFormular(); return; }
    a.werte[fid] = t.value; const f = Tagebuch.alleFelder(TB.modell()).find(x => x.id === fid), w = Tagebuch.wahl(a, f);
    if (w.status !== 'auffaellig') { delete a.beine[fid]; delete a.grad[fid]; }
    TB.zeichneFormular(); $('tb_' + fid)?.focus();
  } else if (t.dataset.bein) a.beine[t.dataset.bein] = [...document.querySelectorAll(`[data-bein="${t.dataset.bein}"]:checked`)].map(x => x.value);
  else if (t.dataset.grad) a.grad[t.dataset.grad] = +t.value;
  else if (t.dataset.ereignis !== undefined) { a.ereignisse = [...document.querySelectorAll('[data-ereignis]:checked')].map(x => x.value); $('tbEreignisDetails').innerHTML = TB.detailsHtml(); }
  else if (t.dataset.det || t.dataset.detMehr) TB.setzeDetail(t, false);   // beim Verlassen nicht neu zeichnen, sonst verschwindet ein gerade getippter Vorschlag
  else if (t.dataset.vital) {   // nicht neu aufbauen: Fokus wandert gerade ins nächste Feld
    const id = t.dataset.vital, v = parseFloat(t.value.replace(',', '.')); if (Number.isFinite(v)) a.vital[id] = v; else delete a.vital[id];
    const d = Tagebuch.alleFelder(TB.modell()).find(q => q.id === id), p = RW.regeln.find(r => r.id === d.regel)?.parameter;
    document.querySelector(`[data-vital-status="${id}"]`).hidden = !(Number.isFinite(v) && p && (v < p.min || v > p.max));
  }
  TB.zaehle(); TB.zusaetze();
});
$('tbFormular').addEventListener('input', (e) => { if (e.target.dataset.det && TB.aktuell) TB.setzeDetail(e.target); });
$('tbFormular').addEventListener('click', (e) => {
  const vs = e.target.closest('[data-vorschlag]'); if (vs) { const ziel = $(vs.dataset.ziel); ziel.value = vs.dataset.vorschlag; TB.setzeDetail(ziel); return; }
  const chip = e.target.closest('[data-eigen-chip]'); if (chip) { TB.eigenFeld = chip.dataset.eigenChip; TB.zeichneFormular(); return; }
  const ab = e.target.closest('[data-neu-abbruch]'); if (ab) { TB.eigenFeld = null; TB.zeichneFormular(); return; }
  const neu = e.target.closest('[data-neu]'); if (!neu) return;
  const fid = neu.dataset.neu, o = TB.neuerWert(fid, document.querySelector(`[data-neu-text="${fid}"]`).value, document.querySelector(`[data-neu-status="${fid}"]`)?.value);
  if (!o) { document.querySelector(`[data-neu-text="${fid}"]`).focus(); return; }
  const f = Tagebuch.alleFelder(TB.modell()).find(x => x.id === fid);
  if (f.typ === 'mehrfach') { if (!TB.aktuell.ereignisse.includes(o.text)) TB.aktuell.ereignisse.push(o.text); } else TB.aktuell.werte[fid] = o.id;
  TB.eigenFeld = null; TB.zeichneFormular(); TB.zeichneEditor();
});
$('tbFormular').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset.neuText) { e.preventDefault(); document.querySelector(`[data-neu="${e.target.dataset.neuText}"]`).click(); } if (e.key === 'Escape' && TB.eigenFeld) { TB.eigenFeld = null; TB.zeichneFormular(); } });
$('tbNotiz').addEventListener('input', () => { if (TB.aktuell) { TB.aktuell.notiz = $('tbNotiz').value; TB.zusaetze(); } });
// Aufklappzustand merken (toggle steigt nicht auf → Capture), Schalter „Alle ein-/aufklappen“
document.querySelectorAll('details[data-klapp]').forEach(d => { d.open = speicher.lies('klapp.' + d.dataset.klapp, true); });
document.addEventListener('toggle', (e) => { const d = e.target; if (d.dataset?.klapp) { speicher.schreib('klapp.' + d.dataset.klapp, d.open); TB.klappKnopf(); } }, true);
$('tbAlleKlapp').addEventListener('click', () => { const alle = [...document.querySelectorAll('#ansicht-tagebuch details[data-klapp]')].filter(d => !d.hidden), zu = alle.some(d => d.open);
  alle.forEach(d => { d.open = !zu; speicher.schreib('klapp.' + d.dataset.klapp, !zu); }); TB.klappKnopf(); });
$('tbAllesNormal').addEventListener('click', () => { const a = TB.aktuell; for (const f of Tagebuch.alleFelder(TB.modell())) if (f.typ === 'auswahl' && !f.info) a.werte[f.id] = 'b0'; a.beine = {}; a.grad = {}; TB.zeichneFormular(); $('tbHinweis').textContent = 'Alle Beobachtungen auf „unauffällig“ gesetzt.'; });
$('tbWieLetzt').addEventListener('click', () => {
  const p = TB.pferd(), d = $('tbDatum').value, v = TB.eintraege.find(e => e.pferd === p && e.datum < d);
  if (!v) { $('tbHinweis').textContent = 'Kein früherer Eintrag für dieses Pferd.'; return; }
  Object.assign(TB.aktuell, JSON.parse(JSON.stringify({ werte: v.werte, texte: v.texte, stati: v.stati, beine: v.beine, grad: v.grad })), { vital: {}, ereignisse: [], details: {}, notiz: '' });
  TB.zeichneFormular(); $('tbHinweis').textContent = `Auswahl vom ${new Date(v.datum + 'T12:00').toLocaleDateString('de-DE')} übernommen (ohne Vitalwerte, Ereignisse, Notiz).`;
});
$('tbZuAnpassen').addEventListener('click', () => { zeige('einstellungen'); $('einstTagebuch').open = true; setTimeout(() => $('einstTagebuch').scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); });
$('tbSpeichern').addEventListener('click', () => {
  const p = TB.pferd(); if (!p) { $('tbStatus').textContent = 'Bitte ein Pferd auswählen oder eingeben.'; return; }
  const a = TB.aktuell, m = TB.modell(); a.pferd = p; a.datum = $('tbDatum').value || TB.heute(); a.notiz = $('tbNotiz').value; a.geaendert = new Date().toISOString();
  // Details nur für gewählte Ereignisse behalten, leere Werte weglassen
  a.details = Object.fromEntries(Object.entries(a.details || {}).filter(([ev]) => a.ereignisse.includes(ev))
    .map(([ev, d]) => [ev, Object.fromEntries(Object.entries(d).filter(([, v]) => Array.isArray(v) ? v.length : String(v ?? '').trim() !== '').map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]))]).filter(([, d]) => Object.keys(d).length));
  for (const f of Tagebuch.alleFelder(m)) if (f.typ === 'auswahl') { const w = Tagebuch.wahl(a, f); a.texte[f.id] = w.text; a.stati[f.id] = w.status; }   // Kopie für später gelöschte Werte
  TB.eintraege = TB.eintraege.filter(e => !(e.datum === a.datum && e.pferd === a.pferd)); TB.eintraege.push(JSON.parse(JSON.stringify(a))); TB.speichereListe();
  speicher.schreib('pferde', [...new Set([...speicher.lies('pferde', []), p])]); speicher.schreib('tagebuch.pferd', p);
  TB.fuellePferde(); $('tbPferd').value = p; $('tbNeuFeld').hidden = true; TB.lade();
  $('tbSpeichern').style.minWidth = $('tbSpeichern').offsetWidth + 'px';   // Breite halten, sonst rutscht der Löschen-Knopf unter dem Finger weg
  $('tbSpeichern').textContent = 'Gespeichert ✓'; setTimeout(() => $('tbSpeichern').textContent = 'Eintrag speichern', 2000);
  protokoll(`Tagebuch: ${p}, ${a.datum} gespeichert`);
});
$('tbLoeschen').addEventListener('gehalten', async () => { const a = TB.aktuell; await TBB.loescheEintrag(`${a.pferd}|${a.datum}`); TB.eintraege = TB.eintraege.filter(e => !(e.datum === a.datum && e.pferd === a.pferd)); TB.speichereListe(); TB.lade(); protokoll(`Tagebuch: Eintrag ${a.pferd}, ${a.datum} gelöscht`); });
$('tbFilter').addEventListener('change', () => TB.zeichneListe());
$('tbListe').addEventListener('click', (e) => { const b = e.target.closest('[data-tb]'); if (!b) return; const x = TB.eintraege.find(q => q.id === b.dataset.tb); if (!x) return;
  $('tbDatum').value = x.datum; if (![...$('tbPferd').options].some(o => o.value === x.pferd)) TB.fuellePferde(); $('tbPferd').value = x.pferd; $('tbNeuFeld').hidden = true; TB.lade(); $('inhalt').scrollIntoView({ behavior: 'smooth' }); });
$('tbExportCsv').addEventListener('click', () => {
  const felder = Tagebuch.alleFelder(TB.modell()), m = TB.modell();
  const kopf = ['Datum', 'Pferd', ...felder.filter(f => f.typ !== 'mehrfach').map(f => f.typ === 'zahl' ? `${f.name} (${f.einheit})` : f.name), 'Ereignisse', 'Ereignis-Details', 'Auffälligkeiten', 'Notiz'];
  const zeilen = TB.eintraege.map(e => [e.datum, e.pferd, ...felder.filter(f => f.typ !== 'mehrfach').map(f => f.typ === 'zahl' ? (Number.isFinite(e.vital[f.id]) ? String(e.vital[f.id]).replace('.', ',') : '') : Tagebuch.wahl(e, f).text + ((e.beine[f.id] || []).length ? ' (' + e.beine[f.id].join(', ') + ')' : '') + (e.grad[f.id] ? ', Grad ' + e.grad[f.id] : '')), e.ereignisse.join(', '), e.ereignisse.map(ev => { const t = Tagebuch.detailText(e, ev); return t ? `${ev}: ${t}` : ''; }).filter(Boolean).join(' | '), Tagebuch.befunde(e, RW, m).length, (e.notiz || '').replace(/[\n;]/g, ' ')].map(x => `"${String(x).replace(/"/g, '""')}"`).join(';'));
  herunterladen(`gangbild_tagebuch_${TB.heute()}.csv`, '﻿' + [kopf.join(';'), ...zeilen].join('\n'), 'text/csv');
});
// Sicherung als .gangbild: Kopfzeile + JSON + Rohdaten aller Fotos/Videos hintereinander.
// Die Blobs werden nur referenziert, nicht als Base64 in den Speicher kopiert – wichtig bei großen Videos.
$('tbExportJson').addEventListener('click', async () => {
  const k = $('tbExportJson'); k.textContent = 'Wird erstellt …';
  try {
    const db = await DB.oeffne(), alle = await new Promise((res) => { const r = db.transaction('tbBilder').objectStore('tbBilder').getAll(); r.onsuccess = () => res(r.result || []); r.onerror = () => res([]); });
    const teile = [], medien = []; let pos = 0;
    const anhaengen = (blob) => { if (!blob) return null; const t = { start: pos, laenge: blob.size, typ: blob.type }; teile.push(blob); pos += blob.size; return t; };
    for (const m of alle) { const { blob, vorschau, ...meta } = m; medien.push({ ...meta, daten: anhaengen(blob), vorschauDaten: anhaengen(vorschau) }); }
    const kopf = new TextEncoder().encode(JSON.stringify({ format: 'gangbild-sicherung', version: VERSION, tagebuch: TB.eintraege, anpassung: TB.anp, kosten: { ausgaben: KO.ausgaben, kategorien: KO.eigeneKat, einnahmeKategorien: KO.eigeneEin, geloescht: KO.geloescht }, medien }));
    const datei = new Blob([`GANGBILD1\n${kopf.length}\n`, kopf, ...teile], { type: 'application/octet-stream' });
    herunterladen(`gangbild_sicherung_${TB.heute()}.gangbild`, datei);
    const nv = alle.filter(m => m.art === 'video').length;
    const nf = alle.length - nv; k.textContent = `Gespeichert ✓ (${nf} Foto${nf === 1 ? '' : 's'}, ${nv} Video${nv === 1 ? '' : 's'} · ${kb(datei.size)})`;
  } catch (err) { k.textContent = 'Fehlgeschlagen'; protokoll('Sicherung fehlgeschlagen: ' + err.message, 'fehler'); }
  setTimeout(() => k.textContent = 'Sicherung mit Fotos und Videos', 3000);
});
$('tbImport').addEventListener('change', async (e) => {
  const datei = e.target.files[0]; e.target.value = ''; if (!datei) return;
  try {
    let d, daten = null;
    const anfang = await datei.slice(0, 32).text();
    if (anfang.startsWith('GANGBILD1\n')) {
      const z2 = anfang.indexOf('\n', 10), laenge = Number(anfang.slice(10, z2)), kopfStart = z2 + 1;
      d = JSON.parse(await datei.slice(kopfStart, kopfStart + laenge).text()); daten = datei.slice(kopfStart + laenge);
    } else d = JSON.parse(await datei.text());                                     // ältere JSON-Sicherung (V11–V13)
    const neu = (d.tagebuch || []).filter(x => x.datum && x.pferd && !TB.eintraege.some(y => y.datum === x.datum && y.pferd === x.pferd)).map(x => Tagebuch.migriere(x));
    TB.eintraege.push(...neu); if (d.anpassung) for (const [fid, liste] of Object.entries(d.anpassung.eigene || {})) for (const o of liste) if (!(TB.anp.eigene[fid] ||= []).some(x => x.id === o.id)) TB.anp.eigene[fid].push(o);
    let nk = 0; if (d.kosten) { const z = Kosten.zusammenfuehren(KO.ausgaben, KO.geloescht, d.kosten.ausgaben || [], d.kosten.geloescht || []); KO.ausgaben = z.liste; KO.geloescht = z.geloescht; nk = z.neu + z.aktualisiert;
      for (const k of d.kosten.kategorien || []) if (!KO.eigeneKat.includes(k)) KO.eigeneKat.push(k);
      for (const k of d.kosten.einnahmeKategorien || []) if (!KO.eigeneEin.includes(k)) KO.eigeneEin.push(k); KO.speichere(); }
    let nb = 0;
    const stueck = (t) => t ? daten.slice(t.start, t.start + t.laenge, t.typ) : null;
    for (const m of d.medien || []) { try { const { daten: dt, vorschauDaten: vd, ...meta } = m; await DB.speichere('tbBilder', { ...meta, blob: stueck(dt), vorschau: stueck(vd) }); nb++; } catch { } }
    for (const b of d.bilder || []) { try { const blob = await (await fetch(b.daten)).blob(); const vorschau = (await TBB.verkleinere(blob, 360)).blob;
      await DB.speichere('tbBilder', { id: b.id, eintrag: b.eintrag, t: b.t, art: 'bild', name: b.name, text: b.text || '', typ: blob.type, groesse: blob.size, original: b.original, w: b.w, h: b.h, blob, vorschau }); nb++; } catch { } }
    TB.speichereAnp(); TB.speichereListe(); TB.oeffne(); TB.zeichneEditor(); protokoll(`Sicherung geladen: ${neu.length} Tagebucheinträge, ${nb} Fotos/Videos, ${nk} Ausgaben`);
  } catch (err) { protokoll('Tagebuch-Import fehlgeschlagen: ' + err.message, 'fehler'); }
});

// --- Tagebuch: Fotos und Videos (lokal in IndexedDB, je Eintrag = Pferd + Datum) ---
// Fotos werden verkleinert (R29), Videos im Original gespeichert; je Video ein Vorschaubild.
// Upload-Regeln R62–R66: Ablage antwortet beim Darüberziehen, ehrlicher Fortschritt je Datei,
// Fehler und Wiederholen in derselben Zeile, Vorschau statt Dateiname, jede Datei eigene Spur.
const istVideo = (f) => (f.type || '').startsWith('video/') || /\.(mp4|mov|m4v|webm|3gp)$/i.test(f.name || '');
const istFoto = (f) => (f.type || '').startsWith('image/') || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name || '');
const dauerText = (s) => Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '';
const ABLAGE_TITEL = 'Fotos oder Videos auswählen oder hierher ziehen', ABLAGE_TEXT = 'Fotos werden verkleinert · Videos bleiben im Original';
const kb = (b) => b >= 1048576 ? fmt(b / 1048576, 1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const TBB = {
  spuren: [], urls: [], offen: null,
  schluessel() { const p = TB.pferd(), d = $('tbDatum').value; return p && d ? `${p}|${d}` : null; },
  async zeige() {
    const k = TBB.schluessel();
    $('tbAblage').setAttribute('aria-disabled', String(!k));
    $('tbAblageTitel').textContent = k ? ABLAGE_TITEL : 'Erst Pferd und Datum wählen';
    const liste = k ? (await DB.index('tbBilder', 'eintrag', k)).sort((a, b) => a.t - b.t) : [];
    const alt = TBB.urls; TBB.urls = [];
    $('tbGalerie').innerHTML = liste.map(b => { const video = b.art === 'video', quelle = b.vorschau || (video ? null : b.blob);
      const u = quelle ? URL.createObjectURL(quelle) : ''; if (u) TBB.urls.push(u);
      const bild = u ? `<img src="${u}" alt="${esc(b.text || (video ? 'Video' : 'Foto'))}" loading="lazy">` : `<span class="ohne-vorschau">${esc(b.name || 'Video')}</span>`;
      const marke = video ? `<span class="video-marke"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>${dauerText(b.dauer) || 'Video'}</span>` : '';
      return `<li><button class="bild-kachel" data-bild="${b.id}" aria-label="${video ? 'Video' : 'Foto'} öffnen${b.text ? ': ' + esc(b.text) : ''}">${bild}${marke}${b.text ? `<span class="unterschrift">${esc(b.text)}</span>` : ''}</button></li>`; }).join('');
    setTimeout(() => alt.forEach(u => URL.revokeObjectURL(u)), 1000);
    staffeln($('tbGalerie'));
    const nv = liste.filter(b => b.art === 'video').length, nf = liste.length - nv;
    $('tbBildZaehler').textContent = [nf ? `${nf} Foto${nf > 1 ? 's' : ''}` : '', nv ? `${nv} Video${nv > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ') || 'keine';
  },
  async verkleinere(quelle, max) {
    const bmp = await createImageBitmap(quelle, { imageOrientation: 'from-image' });
    const f = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.round(bmp.width * f); c.height = Math.round(bmp.height * f);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
    let b = await new Promise(r => c.toBlob(r, 'image/webp', 0.82));          // R29: WebP, wo der Browser es kann
    if (!b || b.type !== 'image/webp') b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
    return { blob: b, w: c.width, h: c.height };
  },
  hinzufuegen(dateien) {
    const k = TBB.schluessel(); if (!k) { $('tbStatus').textContent = 'Bitte zuerst Pferd und Datum wählen.'; return; }
    for (const f of dateien) {
      const video = istVideo(f); if (!video && !istFoto(f)) continue;
      let url = ''; if (!video) try { url = URL.createObjectURL(f); } catch { }
      TBB.spuren.push({ id: 's' + Math.random().toString(36).slice(2), datei: f, url, video, name: f.name || (video ? 'Video' : 'Foto'), groesse: f.size, eintrag: k, zustand: 'warten', prozent: 0, stufe: 'Wartet …' });
    }
    TBB.zeichneSpuren(); navigator.storage?.persist?.().catch(() => { }); TBB.arbeite();
  },
  laeuft: false,
  async arbeite() { if (TBB.laeuft) return; TBB.laeuft = true; try { let s; while ((s = TBB.spuren.find(x => x.zustand === 'warten'))) await TBB.eine(s); } finally { TBB.laeuft = false; } },
  // Video: Metadaten lesen und ein Vorschaubild ziehen. Kann der Browser das Format nicht abspielen
  // (z. B. HEVC-.mov in manchen Desktop-Browsern), wird das Video trotzdem im Original gespeichert.
  async videoInfo(datei) {
    const v = document.createElement('video'), u = URL.createObjectURL(datei);
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = u;
    const warte = (ereignis, ms) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('Zeit')), ms);
      v.addEventListener(ereignis, () => { clearTimeout(t); res(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(t); rej(new Error('Format')); }, { once: true }); });
    try {
      await warte('loadedmetadata', 15000);
      const info = { dauer: v.duration, w: v.videoWidth, h: v.videoHeight, vorschau: null };
      try {
        const ziel = Math.min(1, (Number.isFinite(v.duration) ? v.duration : 2) * 0.25), gesucht = warte('seeked', 8000);
        v.currentTime = ziel; await gesucht;
        if (v.videoWidth) { const f = Math.min(1, 480 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas');
          c.width = Math.round(v.videoWidth * f); c.height = Math.round(v.videoHeight * f); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
          let b = await new Promise(r => c.toBlob(r, 'image/webp', 0.8)); if (!b || b.type !== 'image/webp') b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
          info.vorschau = b; }
      } catch { }
      return info;
    } catch { return { dauer: NaN, w: 0, h: 0, vorschau: null, unlesbar: true }; }
    finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(u); }
  },
  async platzFrei(bytes) {
    try { const e = await navigator.storage?.estimate?.(); if (e?.quota && e.quota - (e.usage || 0) < bytes * 1.1) return Math.max(0, e.quota - (e.usage || 0)); } catch { }
    return null;
  },
  async eineVideo(s) {
    try {
      s.zustand = 'laeuft';
      const frei = await TBB.platzFrei(s.groesse);
      s.platzFehlt = frei !== null; if (s.platzFehlt) throw new Error(`Nicht genug Speicher (frei ca. ${kb(frei)})`);
      if (!s.info) { s.stufe = 'Video einlesen, Vorschaubild …'; s.prozent = 20; TBB.zeichneSpuren(); s.info = await TBB.videoInfo(s.datei);
        if (s.info.vorschau) s.url = URL.createObjectURL(s.info.vorschau); }
      s.stufe = `Speichern (${kb(s.groesse)}) …`; s.prozent = 60; TBB.zeichneSpuren();
      await DB.speichere('tbBilder', { id: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), eintrag: s.eintrag, t: Date.now(), art: 'video', name: s.name,
        typ: s.datei.type || 'video/mp4', groesse: s.groesse, w: s.info.w, h: s.info.h, dauer: s.info.dauer, blob: s.datei, vorschau: s.info.vorschau, text: '' });
      s.zustand = 'fertig'; s.prozent = 100;
      s.stufe = `Gespeichert ✓ · ${dauerText(s.info.dauer) || 'Länge unbekannt'}${s.info.unlesbar ? ' · in diesem Browser nicht abspielbar, Original bleibt erhalten' : ''}`; TBB.zeichneSpuren();
      protokoll(`Tagebuch: Video „${s.name}“ gespeichert (${kb(s.groesse)})`);
      TBB.zeige(); TBB.markiereListe();
      setTimeout(() => { TBB.entferneSpur(s.id); }, s.info.unlesbar ? 6000 : 1800);
    } catch (err) {
      s.zustand = 'fehler'; s.prozent = s.info ? 60 : 0;
      s.stufe = s.platzFehlt ? err.message + ' – Platz schaffen und erneut versuchen' : 'Speichern fehlgeschlagen: ' + (err.message || err);
      TBB.zeichneSpuren(); protokoll(`Tagebuch: Video „${s.name}“ – ${s.stufe}`, 'fehler');
    }
  },
  async eine(s) {
    if (s.video) return TBB.eineVideo(s);
    try {
      s.zustand = 'laeuft';
      if (!s.gross) { s.stufe = 'Einlesen und verkleinern …'; s.prozent = 15; TBB.zeichneSpuren(); s.gross = await TBB.verkleinere(s.datei, 1600); }
      if (!s.klein) { s.stufe = 'Vorschau erstellen …'; s.prozent = 60; TBB.zeichneSpuren(); s.klein = (await TBB.verkleinere(s.gross.blob, 360)).blob; }
      s.stufe = 'Speichern …'; s.prozent = 80; TBB.zeichneSpuren();
      await DB.speichere('tbBilder', { id: 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), eintrag: s.eintrag, t: Date.now(), name: s.name, typ: s.gross.blob.type,
        groesse: s.gross.blob.size, original: s.groesse, w: s.gross.w, h: s.gross.h, blob: s.gross.blob, vorschau: s.klein, text: '' });
      s.zustand = 'fertig'; s.prozent = 100; s.stufe = `Gespeichert ✓ · ${kb(s.groesse)} → ${kb(s.gross.blob.size)}`; TBB.zeichneSpuren();
      protokoll(`Tagebuch: Bild „${s.name}“ gespeichert (${kb(s.gross.blob.size)})`);
      TBB.zeige(); TBB.markiereListe();
      setTimeout(() => { TBB.entferneSpur(s.id); }, 1800);
    } catch (err) {
      s.zustand = 'fehler'; s.prozent = s.gross ? 60 : 0;
      s.stufe = !s.gross ? 'Format kann nicht gelesen werden (z. B. HEIC am PC) – als JPG speichern und erneut wählen' : 'Speichern fehlgeschlagen: ' + (err.message || err);
      TBB.zeichneSpuren(); protokoll(`Tagebuch: Bild „${s.name}“ – ${s.stufe}`, 'fehler');
    }
  },
  entferneSpur(id) { const s = TBB.spuren.find(x => x.id === id); if (s?.url) URL.revokeObjectURL(s.url); TBB.spuren = TBB.spuren.filter(x => x.id !== id); TBB.zeichneSpuren(); },
  zeichneSpuren() {
    const sp = TBB.spuren; if (!sp.length) { $('tbSpuren').innerHTML = ''; return; }
    const fertig = sp.filter(s => s.zustand === 'fertig').length, fehler = sp.filter(s => s.zustand === 'fehler').length;
    $('tbSpuren').innerHTML = `<div class="spuren-kopf">${fertig} von ${sp.length} gespeichert${fehler ? ` · ${fehler} fehlgeschlagen` : ''}</div>` + sp.map(s => `
      <div class="spur" data-zustand="${s.zustand}">${s.url ? `<img src="${s.url}" alt="" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'platz'}))">` : '<span class="platz"></span>'}
        <div><div class="name">${esc(s.name)}</div><div class="info">${kb(s.groesse)} · ${esc(s.stufe)}</div></div>
        <div class="zeile">${s.zustand === 'fehler' ? `${s.gross || s.video ? `<button class="knopf" data-spur-neu="${s.id}">${s.video ? 'Erneut versuchen' : 'Ab Speichern fortsetzen'}</button>` : ''}<button class="knopf leise" data-spur-weg="${s.id}">Entfernen</button>` : `<span class="info">${s.prozent} %</span>`}</div>
        ${s.zustand !== 'fehler' ? `<progress max="100" value="${s.prozent}" aria-label="Fortschritt ${esc(s.name)}"></progress>` : ''}</div>`).join('');
  },
  async markiereListe() {
    const n = await DB.zaehle('tbBilder', 'eintrag').catch(() => new Map());
    document.querySelectorAll('#tbListe [data-tb]').forEach(b => { const e = TB.eintraege.find(x => x.id === b.dataset.tb); const z = e && n.get(`${e.pferd}|${e.datum}`);
      b.querySelector('.foto-zahl')?.remove(); if (z) b.querySelector('.datum').insertAdjacentHTML('beforeend', `<span class="foto-zahl klein gedimmt" aria-label="${z} Fotos oder Videos">📷 ${z}</span>`); });
  },
  async oeffne(id) {
    const b = await DB.tx('tbBilder', 'readonly', s => s.get(id)); if (!b) return; TBB.offen = b;
    const video = b.art === 'video', u = URL.createObjectURL(b.blob);
    $('bildGross').hidden = video; $('videoGross').hidden = !video;
    if (video) { $('videoGross').src = u; if (b.vorschau) { const p = URL.createObjectURL(b.vorschau); $('videoGross').poster = p; setTimeout(() => URL.revokeObjectURL(p), 60000); } else $('videoGross').removeAttribute('poster'); }
    else { $('bildGross').src = u; $('bildGross').alt = b.text || 'Foto'; }
    $('bildDetails').textContent = [b.w ? `${b.w} × ${b.h}` : '', video ? dauerText(b.dauer) : '', kb(b.groesse) + (b.original ? ' (Original ' + kb(b.original) + ')' : ''), new Date(b.t).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })].filter(Boolean).join(' · ');
    $('bildLoeschen').textContent = video ? 'Video löschen (halten)' : 'Foto löschen (halten)';
    $('bildText').value = b.text || ''; $('bildDialog').showModal();
    $('bildDialog').addEventListener('close', () => { $('videoGross').pause(); setTimeout(() => { if (!$('bildDialog').open) { $('videoGross').removeAttribute('src'); $('videoGross').load(); } URL.revokeObjectURL(u); }, 300); }, { once: true });
  },
  async loescheEintrag(key) { const l = await DB.index('tbBilder', 'eintrag', key); for (const b of l) await DB.del('tbBilder', b.id); }
};
$('tbBildDatei').addEventListener('change', (e) => { TBB.hinzufuegen([...e.target.files]); e.target.value = ''; });
$('tbKamera').addEventListener('change', (e) => { TBB.hinzufuegen([...e.target.files]); e.target.value = ''; });
$('tbVideoKamera').addEventListener('change', (e) => { TBB.hinzufuegen([...e.target.files]); e.target.value = ''; });
(() => {
  const a = $('tbAblage'); let tiefe = 0;
  const zuruecksetzen = () => { tiefe = 0; a.dataset.ziel = 'false'; $('tbAblageTitel').textContent = TBB.schluessel() ? ABLAGE_TITEL : 'Erst Pferd und Datum wählen'; $('tbAblageText').textContent = ABLAGE_TEXT; };
  a.addEventListener('dragenter', (e) => { e.preventDefault(); tiefe++; a.dataset.ziel = 'true';
    const n = [...(e.dataTransfer?.items || [])].filter(i => i.kind === 'file').length;
    $('tbAblageTitel').textContent = 'Loslassen zum Hinzufügen'; $('tbAblageText').textContent = n ? `${n} Datei${n > 1 ? 'en' : ''} · wird an ${TB.pferd() || '?'}, ${new Date(($('tbDatum').value || TB.heute()) + 'T12:00').toLocaleDateString('de-DE')} gehängt` : ''; });
  a.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  a.addEventListener('dragleave', () => { if (--tiefe <= 0) zuruecksetzen(); });
  a.addEventListener('drop', (e) => { e.preventDefault(); zuruecksetzen(); TBB.hinzufuegen([...e.dataTransfer.files]); });
  document.addEventListener('paste', (e) => { if ($('ansicht-tagebuch').hidden) return; const f = [...(e.clipboardData?.files || [])].filter(x => istFoto(x) || istVideo(x)); if (f.length) { e.preventDefault(); TBB.hinzufuegen(f); } });
})();
$('tbSpuren').addEventListener('click', (e) => {
  const neu = e.target.closest('[data-spur-neu]'), weg = e.target.closest('[data-spur-weg]');
  if (neu) { const s = TBB.spuren.find(x => x.id === neu.dataset.spurNeu); if (s) { s.zustand = 'warten'; s.stufe = 'Wartet …'; TBB.zeichneSpuren(); TBB.arbeite(); } }
  if (weg) TBB.entferneSpur(weg.dataset.spurWeg);
});
$('tbGalerie').addEventListener('click', (e) => { const k = e.target.closest('[data-bild]'); if (k) TBB.oeffne(k.dataset.bild); });
$('bildText').addEventListener('change', async () => { const b = TBB.offen; if (!b) return; b.text = $('bildText').value.trim(); await DB.speichere('tbBilder', b); TBB.zeige(); });
$('bildLaden').addEventListener('click', () => { const b = TBB.offen; if (!b) return; const [p, d] = b.eintrag.split('|'); const endung = b.art === 'video' ? ((b.name || '').match(/\.(\w+)$/)?.[1] || (b.typ.includes('quicktime') ? 'mov' : b.typ.includes('webm') ? 'webm' : 'mp4')) : (b.typ.includes('webp') ? 'webp' : 'jpg');
  herunterladen(`${p}_${d}_${b.id}.${endung}`, b.blob); });
$('bildLoeschen').addEventListener('gehalten', async () => { const b = TBB.offen; if (!b) return; await DB.del('tbBilder', b.id); $('bildDialog').close(); TBB.offen = null; TBB.zeige(); TBB.markiereListe(); protokoll(`Tagebuch: ${b.art === 'video' ? 'Video' : 'Foto'} gelöscht`); });

// ---------- Kosten: Ausgaben und Einnahmen je Pferd, Eigenanteil, Ø pro Monat, Abgleich zwischen Geräten ----------
const euro = (v) => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(v);
const euroRund = (v) => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(v);
const KO = {
  ausgaben: speicher.lies('kosten.ausgaben', []),          // Ausgaben und Einnahmen (Feld art)
  geloescht: speicher.lies('kosten.geloescht', []),        // Grabsteine {id, t} für den Abgleich
  eigeneKat: speicher.lies('kosten.kategorien', []),
  eigeneEin: speicher.lies('kosten.einnahmeKategorien', []),
  monat: null,
  heute: () => TB.heute().slice(0, 7),
  ich: () => speicher.lies('kosten.ich', ''),
  speichere() { speicher.schreib('kosten.ausgaben', KO.ausgaben); speicher.schreib('kosten.geloescht', KO.geloescht); speicher.schreib('kosten.kategorien', KO.eigeneKat); speicher.schreib('kosten.einnahmeKategorien', KO.eigeneEin); },
  art: () => document.querySelector('input[name="koArt"]:checked')?.value || 'ausgabe',
  modus: () => document.querySelector('input[name="koModus"]:checked')?.value || 'verteilt',
  kategorien: (art = KO.art()) => art === 'einnahme' ? [...EINNAHME_KATEGORIEN, ...KO.eigeneEin] : [...KOSTEN_KATEGORIEN, ...KO.eigeneKat],
  pferde: () => [...new Set([...TB.pferde(), ...KO.ausgaben.map(a => a.pferd)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de')),
  personen: () => [...new Set([KO.ich(), ...KO.ausgaben.map(a => a.person)].filter(Boolean))],
  zeitraum: () => document.querySelector('input[name="koZeitraum"]:checked')?.value || '12',
  pferd: () => $('koPferd').value,
  posten: () => Kosten.filter(Kosten.posten(KO.ausgaben, TB.eintraege, KO.heute(), KO.modus()), KO.pferd()),
  loesche(id) { KO.ausgaben = KO.ausgaben.filter(z => z.id !== id); KO.geloescht = [...KO.geloescht.filter(g => g.id !== id), { id, t: Date.now() }]; KO.speichere(); },
  fuelleAuswahl() {
    const p = KO.pferde(), f = $('koPferd').value || speicher.lies('kosten.pferd', p.length === 1 ? p[0] : '');
    $('koPferd').innerHTML = '<option value="">Alle Pferde</option>' + p.map(n => `<option>${esc(n)}</option>`).join(''); $('koPferd').value = p.includes(f) ? f : '';
    const n = $('koNeuPferd').value; $('koNeuPferd').innerHTML = p.map(x => `<option>${esc(x)}</option>`).join('') + '<option value="__neu">+ Neues Pferd …</option>';
    $('koNeuPferd').value = p.includes(n) ? n : (KO.pferd() || p[0] || '__neu'); $('koNeuPferdName').hidden = $('koNeuPferd').value !== '__neu';
    KO.fuelleKategorien();
    const pe = KO.personen(), w = $('koPerson').value || KO.ich();
    $('koPerson').innerHTML = '<option value="">– keine Angabe –</option>' + pe.map(x => `<option>${esc(x)}</option>`).join('') + '<option value="__neu">+ Name …</option>';
    $('koPerson').value = pe.includes(w) ? w : ''; $('koPersonNeu').hidden = true;
    if (!$('koDatum').value) $('koDatum').value = TB.heute();
    if (document.activeElement !== $('koIch')) $('koIch').value = KO.ich();
  },
  fuelleKategorien() {
    const art = KO.art(), liste = KO.kategorien(art), k = $('koKategorie').dataset.art === art && $('koKategorie').value !== '__neu' ? $('koKategorie').value : speicher.lies('kosten.letzteKategorie.' + art, liste[0]);
    $('koKategorie').innerHTML = liste.map(x => `<option>${esc(x)}</option>`).join('') + '<option value="__neu">+ Eigene Kategorie …</option>';
    $('koKategorie').value = liste.includes(k) ? k : liste[0]; $('koKategorie').dataset.art = art; $('koKategorieNeu').hidden = true;
    const ein = art === 'einnahme';
    $('koPersonLabel').textContent = ein ? 'Erhalten von' : 'Bezahlt von';
    $('koMonatlichText').textContent = ein ? 'Monatlich wiederkehrend, z. B. Reitbeteiligung' : 'Monatlich wiederkehrend, z. B. Stallmiete oder Versicherung';
    $('koNotiz').placeholder = ein ? 'z. B. Reitbeteiligung Lisa, Preisgeld Turnier' : 'z. B. Heu 10 Ballen, Wurmkur, neue Decke';
    $('koVerteilenFeld').hidden = $('koMonatlich').checked;
  },
  zeichne() {
    KO.fuelleAuswahl(); const jetzt = KO.heute(); KO.monat = KO.monat && KO.monat <= jetzt ? KO.monat : jetzt;
    const posten = KO.posten(), m = KO.monat, imMonat = posten.filter(x => x.monat === m), b = Kosten.bilanz(imMonat);
    $('koMonat').textContent = Kosten.name(m); $('koVor').disabled = m >= jetzt;
    const nA = imMonat.filter(x => x.art !== 'einnahme').length, nE = imMonat.length - nA;
    $('koAusgaben').textContent = euro(b.ausgaben); $('koAusgabenInfo').textContent = nA ? `${nA} Posten` : 'keine';
    $('koEinnahmen').textContent = euro(b.einnahmen); $('koEinnahmenInfo').textContent = nE ? `${nE} Posten` : 'keine';
    $('koNetto').textContent = euro(b.netto); $('koNettoInfo').textContent = b.netto < 0 ? 'Überschuss – Einnahmen höher als Ausgaben' : `${Kosten.name(m)}`;
    // Durchschnitt des Eigenanteils: Summe ÷ Monate (abgeschlossene Monate, Monate ohne Posten zählen mit)
    const z = KO.zeitraum(), s = Kosten.schnitt(posten, jetzt, z), sa = Kosten.schnitt(posten, jetzt, z, 'ausgabe'), se = Kosten.schnitt(posten, jetzt, z, 'einnahme');
    KO.schnittWert = s.monate ? s.schnitt : 0;
    $('koSchnitt').textContent = s.monate ? euro(s.schnitt) : '–';
    $('koSchnittInfo').textContent = !s.monate ? 'noch keine Einträge' : (s.nurLaufend ? 'nur laufender Monat – noch kein Monat abgeschlossen' :
      `${euro(s.summe)} ÷ ${s.monate} ${s.monate === 1 ? 'Monat' : 'Monate'} (${s.von === s.bis ? Kosten.name(s.von, false) : Kosten.name(s.von, false) + ' – ' + Kosten.name(s.bis, false)})`)
      + (se.summe ? ` · Ø Ausgaben ${euro(sa.schnitt)}, Ø Einnahmen ${euro(se.schnitt)}` : '');
    const jahr = m.slice(0, 4), bj = Kosten.bilanz(posten.filter(x => x.monat.startsWith(jahr)));
    $('koJahrName').textContent = `Eigenanteil ${jahr}`; $('koJahr').textContent = euro(bj.netto);
    $('koJahrInfo').textContent = `Ausgaben ${euro(bj.ausgaben)} − Einnahmen ${euro(bj.einnahmen)}${jahr === jetzt.slice(0, 4) ? ` · bis ${Kosten.name(jetzt, false)}` : ''}`;
    KO.zeichneDiagramm(posten); KO.zeichneKategorien(imMonat); KO.zeichnePersonen(imMonat); KO.zeichneListe(imMonat);
    $('koAbgleichZusatz').textContent = KO.ich() ? `als ${KO.ich()}` : '';
  },
  zeichneDiagramm(posten) {
    const pa = Kosten.proMonat(posten, 'ausgabe'), pe = Kosten.proMonat(posten, 'einnahme'), monate = Array.from({ length: 12 }, (_, i) => Kosten.plusMonate(KO.monat, i - 11));
    const aus = monate.map(m => pa.get(m) || 0), ein = monate.map(m => pe.get(m) || 0), mitEin = ein.some(v => v > 0);
    const box = $('koDiagramm'), W = Math.max(280, box.clientWidth || 600), H = 210, L = 52, R = 8, O = 22, U = 26, pw = W - L - R, ph = H - O - U;
    const hoch = Math.max(...aus, ...ein, KO.schnittWert || 0, 1), roh = hoch / 4, mag = 10 ** Math.floor(Math.log10(roh)), schritt = [1, 2, 2.5, 5, 10].map(f => f * mag).find(x => x >= roh), max = schritt * Math.ceil(hoch / schritt);
    const y = (v) => O + ph - v / max * ph, spalte = pw / 12, eng = W < 460, bw = mitEin ? Math.min(14, spalte * 0.34) : Math.min(28, spalte * 0.62);
    const balken = (x0, v, kl) => { const h = v / max * ph, r = Math.min(4, h); return h > 0 ? `<path class="ko-balken ${kl}" pointer-events="none" d="M${x0},${O + ph} V${O + ph - h + r} Q${x0},${O + ph - h} ${x0 + r},${O + ph - h} H${x0 + bw - r} Q${x0 + bw},${O + ph - h} ${x0 + bw},${O + ph - h + r} V${O + ph} Z"/>` : ''; };
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Ausgaben${mitEin ? ' und Einnahmen' : ''} der letzten 12 Monate bis ${Kosten.name(KO.monat)}">`;
    for (let v = 0; v <= max + 1e-9; v += schritt) svg += `<line class="ko-gitter" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="achse" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${euroRund(v)}</text>`;
    monate.forEach((m, i) => {
      const cx = L + spalte * (i + 0.5), gew = m === KO.monat, a = aus[i], e = ein[i];
      const label = `${Kosten.name(m)}: Ausgaben ${euro(a)}${mitEin ? `, Einnahmen ${euro(e)}, Eigenanteil ${euro(a - e)}` : ''}`;
      svg += `<rect class="ko-treffer" data-ko-monat="${m}" x="${L + spalte * i}" y="${O}" width="${spalte}" height="${ph}" tabindex="0" role="button" aria-label="${label}"/>`;
      if (mitEin) svg += balken(cx - bw - 1, a, 'aus' + (gew ? ' gewaehlt' : '')) + balken(cx + 1, e, 'ein' + (gew ? ' gewaehlt' : ''));
      else svg += balken(cx - bw / 2, a, 'aus' + (gew ? ' gewaehlt' : ''));
      if (gew) svg += `<text class="ko-wert" x="${cx}" y="${y(Math.max(a, e)) - 6}" text-anchor="${i > 9 ? 'end' : 'middle'}">${euroRund(a)}</text>`;
      if (!eng || i % 2 === 1 || gew) svg += `<text class="achse" x="${cx}" y="${H - 8}" text-anchor="middle" font-weight="${gew ? 600 : 400}">${MONATE_KURZ[Number(m.slice(5)) - 1]}</text>`;
    });
    svg += `<line x1="${L}" x2="${W - R}" y1="${O + ph}" y2="${O + ph}" stroke="currentColor" stroke-opacity="0.35"/>`;
    if (KO.schnittWert > 0) svg += `<line class="ko-schnitt" x1="${L}" x2="${W - R}" y1="${y(KO.schnittWert)}" y2="${y(KO.schnittWert)}"/><text x="${L + 4}" y="${y(KO.schnittWert) - 6}" font-weight="600">Ø ${euroRund(KO.schnittWert)}</text>`;
    box.innerHTML = svg + '</svg><div class="ko-tipp" hidden></div>';
    $('koLegende').innerHTML = mitEin ? '<span><i class="aus"></i>Ausgaben</span><span><i class="ein"></i>Einnahmen</span><span><i class="linie"></i>Ø Eigenanteil</span>' : '';
    $('koTabelle').innerHTML = `<thead><tr><th>Monat</th><th>Ausgaben</th>${mitEin ? '<th>Einnahmen</th><th>Eigenanteil</th>' : ''}</tr></thead><tbody>` +
      monate.map((m, i) => `<tr><td>${Kosten.name(m)}</td><td>${euro(aus[i])}</td>${mitEin ? `<td>${euro(ein[i])}</td><td>${euro(aus[i] - ein[i])}</td>` : ''}</tr>`).join('') + '</tbody>';
  },
  zeichneKategorien(liste) {
    const ka = Kosten.nachKategorie(liste.filter(x => x.art !== 'einnahme')), ke = Kosten.nachKategorie(liste.filter(x => x.art === 'einnahme'));
    const zeile = (x, kl) => `<li><span>${esc(x.kategorie)}</span><span class="betrag">${euro(x.betrag)} <span class="klein gedimmt">${Math.round(x.anteil * 100)} %</span></span><span class="spur-k" aria-hidden="true"><i class="${kl}" style="width:${Math.max(2, x.anteil * 100)}%"></i></span></li>`;
    $('koKatZusatz').textContent = ka.length ? `${ka.length} im ${Kosten.name(KO.monat, false)}` : '';
    $('koKategorien').innerHTML = (ka.length ? ka.map(x => zeile(x, '')).join('') : `<li class="ko-leer">Keine Ausgaben im ${Kosten.name(KO.monat)}.</li>`)
      + (ke.length ? `<li class="ko-zwischen"><b>Einnahmen</b></li>` + ke.map(x => zeile(x, 'ein')).join('') : '');
  },
  zeichnePersonen(liste) {
    const p = Kosten.nachPerson(liste), ges = p.reduce((s, x) => s + x.bezahlt, 0);
    $('koPersonenKarte').hidden = !p.length; if (!p.length) return;
    $('koPersonenZusatz').textContent = Kosten.name(KO.monat, false);
    $('koPersonen').innerHTML = p.map(x => `<li><span>${esc(x.person)}</span><span class="betrag">${euro(x.bezahlt)}${x.erhalten ? ` <span class="klein gedimmt">erhalten ${euro(x.erhalten)}</span>` : ''}</span><span class="spur-k" aria-hidden="true"><i style="width:${ges ? Math.max(2, x.bezahlt / ges * 100) : 0}%"></i></span></li>`).join('')
      + `<li class="ko-leer klein">Ohne Tagebuch-Kosten und Einträge ohne Namen.</li>`;
  },
  zeichneListe(liste) {
    $('koListeTitel').textContent = `Einträge ${Kosten.name(KO.monat)}`; $('koListeZusatz').textContent = liste.length ? `${liste.length}` : 'keine';
    const alle = !KO.pferd(), halten = (attr, id, text) => `<button class="knopf leise halten" type="button" ${attr}="${esc(id)}" title="1 s halten">${text}</button>`;
    const marke = (x) => [x.art === 'einnahme' ? 'Einnahme' : '', x.quelle === 'monatlich' ? 'monatlich' : '', x.quelle === 'tagebuch' ? 'Tagebuch' : '',
      x.quelle === 'verteilt' ? `Anteil ${x.anteil}/${x.anteile} von ${euro(x.gesamt)}` : '', x.quelle === 'anschaffung' ? `hält ${x.anteile} Monate` : ''].filter(Boolean).map(t => `<span class="quelle">${t}</span>`).join('');
    $('koListe').innerHTML = liste.length ? [...liste].reverse().map(x => `<li><div class="kopf"><b>${esc(x.kategorie)}</b><span class="betrag">${x.art === 'einnahme' ? '+ ' : ''}${euro(x.betrag)}</span></div>
      <div class="unter">${esc([`${x.datum.slice(8, 10)}.${x.datum.slice(5, 7)}.`, alle ? x.pferd : '', x.person, x.notiz].filter(Boolean).join(' · '))}</div>${marke(x) ? `<div class="marken">${marke(x)}</div>` : ''}
      <div class="aktionen">${x.quelle === 'tagebuch' ? `<button class="knopf leise" type="button" data-ko-tagebuch="${esc(x.ref)}">Im Tagebuch öffnen</button>`
        : x.quelle === 'monatlich' ? halten('data-ko-beenden', x.ref, 'Ab hier beenden (halten)') + halten('data-ko-loeschen', x.ref, 'Ganz löschen (halten)')
        : halten('data-ko-loeschen', x.ref, x.quelle === 'verteilt' ? 'Ganz löschen (halten)' : 'Löschen (halten)')}</div></li>`).join('')
      : `<li class="ko-leer">Noch nichts eingetragen. Ausgaben und Einnahmen oben unter „Eintragen“ erfassen oder im Tagebuch bei einem Ereignis die Kosten angeben.</li>`;
    staffeln($('koListe'));
    // R21: Löschen und Beenden per Halten
    $('koListe').querySelectorAll('[data-ko-loeschen]').forEach(b => b.__aktion = () => { const a = KO.ausgaben.find(z => z.id === b.dataset.koLoeschen); KO.loesche(b.dataset.koLoeschen); KO.zeichne(); protokoll(`Kosten: ${a?.kategorie || 'Eintrag'} gelöscht`); });
    $('koListe').querySelectorAll('[data-ko-beenden]').forEach(b => b.__aktion = () => { const a = KO.ausgaben.find(z => z.id === b.dataset.koBeenden); if (!a) return;
      const bis = Kosten.plusMonate(KO.monat, -1); if (bis < Kosten.monat(a.datum)) KO.loesche(a.id); else { a.bis = bis; a.geaendert = Date.now(); KO.speichere(); }
      KO.zeichne(); protokoll(`Kosten: ${a.kategorie} läuft ab ${Kosten.name(KO.monat)} nicht mehr`); });
  },
  hinzu() {
    const art = KO.art(), betrag = Kosten.betrag($('koBetrag').value), pferd = $('koNeuPferd').value === '__neu' ? $('koNeuPferdName').value.trim() : $('koNeuPferd').value;
    let kat = $('koKategorie').value; if (kat === '__neu') kat = $('koKategorieNeu').value.trim();
    let person = $('koPerson').value; if (person === '__neu') person = $('koPersonNeu').value.trim();
    const fehler = !pferd ? 'Bitte ein Pferd angeben.' : !kat ? 'Bitte einen Namen für die Kategorie angeben.' : !Number.isFinite(betrag) || betrag <= 0 ? 'Bitte einen Betrag eintragen, z. B. 89,90.' : '';
    if (fehler) { $('koHinweis').textContent = fehler; return; }
    if (!KO.kategorien(art).includes(kat)) (art === 'einnahme' ? KO.eigeneEin : KO.eigeneKat).push(kat);
    if (!TB.pferde().includes(pferd)) speicher.schreib('pferde', [...new Set([...speicher.lies('pferde', []), pferd])]);
    const datum = $('koDatum').value || TB.heute(), monatlich = $('koMonatlich').checked, verteilen = monatlich ? 1 : Number($('koVerteilen').value) || 1;
    KO.ausgaben.push({ id: 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), art, datum, pferd, kategorie: kat, betrag, person, notiz: $('koNotiz').value.trim(),
      monatlich, bis: monatlich && $('koBis').value ? $('koBis').value : '', verteilen, erfasstVon: KO.ich(), geaendert: Date.now() });
    KO.speichere(); speicher.schreib('kosten.letzteKategorie.' + art, kat);
    if (Kosten.monat(datum) <= KO.heute()) KO.monat = Kosten.monat(datum);
    $('koBetrag').value = ''; $('koNotiz').value = ''; $('koKategorieNeu').value = ''; $('koPersonNeu').value = ''; $('koVerteilen').value = '1';
    if (KO.pferd() && KO.pferd() !== pferd) $('koPferd').value = pferd;
    KO.zeichne(); $('koKategorie').value = kat; $('koNeuPferd').value = pferd; $('koPerson').value = person;
    const k = $('koHinzu'); k.style.minWidth = k.offsetWidth + 'px'; k.textContent = 'Hinzugefügt ✓';
    $('koHinweis').textContent = `${art === 'einnahme' ? '+ ' : ''}${euro(betrag)} · ${kat}${monatlich ? ' · monatlich' : verteilen > 1 ? ` · auf ${verteilen} Monate verteilt` : ''}`; setTimeout(() => { k.textContent = 'Hinzufügen'; }, 1600);
    protokoll(`Kosten: ${art === 'einnahme' ? 'Einnahme' : 'Ausgabe'} ${euro(betrag)} für ${kat} (${pferd}) erfasst`);
  },
  // --- Abgleich: Kosten als Link teilen (komprimiert, Base64url im #-Teil, wird nicht an den Server geschickt) ---
  async packe() {
    const json = JSON.stringify({ v: 1, von: KO.ich(), t: Date.now(), e: KO.ausgaben, k: KO.eigeneKat, ke: KO.eigeneEin, g: KO.geloescht });
    let bytes = new TextEncoder().encode(json), pre = 'j';
    if (window.CompressionStream) { try { bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); pre = 'z'; } catch { } }
    let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return pre + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  async entpacke(code) {
    const pre = code[0], b64 = code.slice(1).replace(/-/g, '+').replace(/_/g, '/'), bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
    let bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    if (pre === 'z') bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    return JSON.parse(new TextDecoder().decode(bytes));
  },
  async teilen() {
    const code = await KO.packe(), link = location.href.split('#')[0] + '#kosten=' + code, n = KO.ausgaben.length;
    const text = `Gangbild – Kosten von ${KO.ich() || 'mir'} (${n} ${n === 1 ? 'Eintrag' : 'Einträge'}). Zum Übernehmen in Gangbild unter Kosten → „Mit anderem Handy abgleichen“ einfügen:\n${link}`;
    try { if (navigator.share) { await navigator.share({ title: 'Gangbild – Kosten', text }); $('koTeilenInfo').textContent = 'Geteilt ✓'; return; } }
    catch (err) { if (err?.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); $('koTeilenInfo').textContent = 'Link kopiert ✓ – jetzt z. B. in WhatsApp einfügen'; }
    catch { $('koEinfuegen').value = text; $('koEinfuegen').select(); $('koTeilenInfo').textContent = 'Kopieren nicht erlaubt – Text steht unten markiert, bitte selbst kopieren'; }
  },
  async uebernehmen(text) {
    const treffer = String(text || '').match(/kosten=([jz][A-Za-z0-9_-]+)/) || String(text || '').trim().match(/^([jz][A-Za-z0-9_-]{20,})$/);
    if (!treffer) { $('koUebernehmenInfo').textContent = 'Kein Gangbild-Link gefunden.'; return false; }
    let d; try { d = await KO.entpacke(treffer[1]); } catch { $('koUebernehmenInfo').textContent = 'Der Link ist unvollständig oder beschädigt – bitte komplett kopieren.'; return false; }
    const z = Kosten.zusammenfuehren(KO.ausgaben, KO.geloescht, d.e || [], d.g || []);
    KO.ausgaben = z.liste; KO.geloescht = z.geloescht;
    for (const k of d.k || []) if (!KO.eigeneKat.includes(k)) KO.eigeneKat.push(k);
    for (const k of d.ke || []) if (!KO.eigeneEin.includes(k)) KO.eigeneEin.push(k);
    for (const p of new Set((d.e || []).map(a => a.pferd).filter(Boolean))) if (!TB.pferde().includes(p)) speicher.schreib('pferde', [...new Set([...speicher.lies('pferde', []), p])]);
    KO.speichere(); KO.zeichne();
    const info = `${d.von ? `Von ${d.von}` : 'Übernommen'}: ${z.neu} neu, ${z.aktualisiert} aktualisiert, ${z.entfernt} gelöscht` + (z.neu + z.aktualisiert + z.entfernt ? ' ✓' : ' – war schon alles da');
    $('koUebernehmenInfo').textContent = info; protokoll('Kosten-Abgleich: ' + info); return true;
  }
};
$('koPferd').addEventListener('change', () => { speicher.schreib('kosten.pferd', $('koPferd').value); KO.zeichne(); });
$('koZurueck').addEventListener('click', () => { KO.monat = Kosten.plusMonate(KO.monat, -1); KO.zeichne(); });
$('koVor').addEventListener('click', () => { KO.monat = Kosten.plusMonate(KO.monat, 1); KO.zeichne(); });
for (const [name, key, std] of [['koZeitraum', 'kosten.zeitraum', '12'], ['koModus', 'kosten.modus', 'verteilt']]) {
  const r = document.querySelector(`input[name="${name}"][value="${speicher.lies(key, std)}"]`); if (r) r.checked = true;
  document.querySelectorAll(`input[name="${name}"]`).forEach(x => x.addEventListener('change', () => { speicher.schreib(key, x.value); KO.zeichne(); }));
}
document.querySelectorAll('input[name="koArt"]').forEach(x => x.addEventListener('change', () => KO.fuelleKategorien()));
$('koNeuPferd').addEventListener('change', () => { $('koNeuPferdName').hidden = $('koNeuPferd').value !== '__neu'; if (!$('koNeuPferdName').hidden) $('koNeuPferdName').focus(); });
$('koKategorie').addEventListener('change', () => { $('koKategorieNeu').hidden = $('koKategorie').value !== '__neu'; if (!$('koKategorieNeu').hidden) $('koKategorieNeu').focus(); });
$('koPerson').addEventListener('change', () => { $('koPersonNeu').hidden = $('koPerson').value !== '__neu'; if (!$('koPersonNeu').hidden) $('koPersonNeu').focus(); });
$('koMonatlich').addEventListener('change', () => { $('koBisFeld').hidden = !$('koMonatlich').checked; $('koVerteilenFeld').hidden = $('koMonatlich').checked; });
$('koHinzu').addEventListener('click', () => KO.hinzu());
$('koBetrag').addEventListener('keydown', (e) => { if (e.key === 'Enter') KO.hinzu(); });
$('koIch').addEventListener('change', () => { speicher.schreib('kosten.ich', $('koIch').value.trim()); KO.zeichne(); });
$('koTeilen').addEventListener('click', () => KO.teilen());
$('koUebernehmen').addEventListener('click', async () => { if (await KO.uebernehmen($('koEinfuegen').value)) $('koEinfuegen').value = ''; });
$('koCsv').addEventListener('click', () => herunterladen(`gangbild_kosten_${KO.pferd() || 'alle'}_${TB.heute()}.csv`, '﻿' + Kosten.csv(KO.posten()), 'text/csv'));
$('koListe').addEventListener('click', (e) => { const b = e.target.closest('[data-ko-tagebuch]'); if (!b) return; const [p, d] = b.dataset.koTagebuch.split('|');
  zeige('tagebuch'); $('tbDatum').value = d; if (![...$('tbPferd').options].some(o => o.value === p)) TB.fuellePferde(); $('tbPferd').value = p; $('tbNeuFeld').hidden = true; TB.lade(); });
// Link mit #kosten=… geöffnet → direkt übernehmen (nur in dem Browser, in dem der Link aufgeht)
const kostenAusLink = () => { if (!location.hash.startsWith('#kosten=')) return; const h = location.hash;
  try { history.replaceState(null, '', location.href.split('#')[0]); } catch { }
  setTimeout(async () => { zeige('kosten'); const ab = document.querySelector('details[data-klapp="ko-abgleich"]'); if (ab) ab.open = true; await KO.uebernehmen(h); ab?.scrollIntoView({ block: 'start' }); }, 300); };
kostenAusLink(); window.addEventListener('hashchange', kostenAusLink);
// Diagramm: Tipp/Hover zeigt den Wert, Antippen wählt den Monat
(() => {
  const box = $('koDiagramm'), tipp = (r) => { const t = box.querySelector('.ko-tipp'); if (!t) return; if (!r) { t.hidden = true; return; }
    const br = box.getBoundingClientRect(), rr = r.getBoundingClientRect(); t.textContent = r.getAttribute('aria-label'); t.hidden = false;
    t.style.left = Math.min(br.width - 70, Math.max(70, rr.left - br.left + rr.width / 2)) + 'px'; t.style.top = (rr.top - br.top + 14) + 'px'; };
  box.addEventListener('pointerover', (e) => { const r = e.target.closest('[data-ko-monat]'); if (r && e.pointerType === 'mouse') tipp(r); });
  box.addEventListener('pointerleave', () => tipp(null));
  box.addEventListener('focusin', (e) => { const r = e.target.closest('[data-ko-monat]'); if (r && r.matches(':focus-visible')) tipp(r); });
  box.addEventListener('focusout', () => tipp(null));
  const waehle = (r, tastatur) => { KO.monat = r.dataset.koMonat; KO.zeichne(); if (tastatur) box.querySelector(`[data-ko-monat="${KO.monat}"]`)?.focus({ preventScroll: true }); };
  box.addEventListener('click', (e) => { const r = e.target.closest('[data-ko-monat]'); if (r) waehle(r); });
  box.addEventListener('keydown', (e) => { const r = e.target.closest('[data-ko-monat]'); if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); waehle(r, true); } });
  let breite = 0; new ResizeObserver(() => { const w = box.clientWidth; if (w && Math.abs(w - breite) > 4 && !$('ansicht-kosten').hidden) { breite = w; KO.zeichneDiagramm(KO.posten()); } }).observe(box);
})();

// --- Tagebuch: Editor (Einstellungen) ---
$('tbEditor').addEventListener('toggle', (e) => { const k = e.target.dataset?.key; if (!k) return; if (e.target.open) TB.editorOffen.add(k); else TB.editorOffen.delete(k); speicher.schreib('tagebuch.editorOffen', [...TB.editorOffen]); }, true);
$('tbEditor').addEventListener('change', (e) => {
  const t = e.target, art = t.dataset.aus; if (!art) return; const id = t.dataset.id, an = t.checked;
  const umschalten = (liste) => an ? liste.filter(x => x !== id) : [...new Set([...liste, id])];
  if (art === 'gruppe') TB.anp.gruppenAus = umschalten(TB.anp.gruppenAus);
  else if (art === 'feld') TB.anp.felderAus = umschalten(TB.anp.felderAus);
  else if (art === 'option') TB.anp.optionenAus[t.dataset.feld] = umschalten(TB.anp.optionenAus[t.dataset.feld] || []);
  TB.speichereAnp(); TB.nachAnpassung();
});
$('tbEditor').addEventListener('click', (e) => {
  const neu = e.target.closest('[data-ed-neu]');
  if (neu) { const fid = neu.dataset.edNeu, o = TB.neuerWert(fid, document.querySelector(`[data-ed-text="${fid}"]`).value, document.querySelector(`[data-ed-status="${fid}"]`)?.value); if (o) { TB.editorOffen.add('f:' + fid); TB.nachAnpassung(); document.querySelector(`[data-ed-text="${fid}"]`)?.focus(); } return; }
  const k = e.target.closest('[data-hoch], [data-runter]'); if (!k) return;
  const li = k.closest('.sort-zeile'), ul = li.parentElement;
  if (k.hasAttribute('data-hoch') && li.previousElementSibling) ul.insertBefore(li, li.previousElementSibling); else if (k.hasAttribute('data-runter') && li.nextElementSibling) ul.insertBefore(li.nextElementSibling, li);
  const id = li.dataset.id, ebene = ul.dataset.ebene, richtung = k.hasAttribute('data-hoch') ? 'hoch' : 'runter';
  TB.speichereReihenfolge(ul);
  document.querySelector(`#tbEditor ul[data-ebene="${ebene}"] > li[data-id="${id}"] > .sort-kopf [data-${richtung}]`)?.focus();
});
$('tbEditor').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset.edText) { e.preventDefault(); document.querySelector(`[data-ed-neu="${e.target.dataset.edText}"]`).click(); } });
$('tbAnpassungZurueck').addEventListener('gehalten', () => { TB.anp = { ...Tagebuch.leereAnpassung(), eigene: TB.anp.eigene }; TB.speichereAnp(); TB.nachAnpassung(); protokoll('Tagebuch-Anpassung auf Standard zurückgesetzt'); });

// ---------- Ziehen in Listen mit Griff ⠿ (Einstellungen) – gleiche Bewegung wie in der Leiste (R51) ----------
function macheSortierbar(container, beiEnde) {
  let z = null;
  container.addEventListener('pointerdown', (e) => {
    const g = e.target.closest('.griff'); if (!g || !container.contains(g) || e.button > 0) return;
    const li = g.closest('.sort-zeile'); e.preventDefault(); g.setPointerCapture?.(e.pointerId);
    z = { li, ul: li.parentElement, greif: e.clientY - li.getBoundingClientRect().top, dy: 0 };
    li.classList.add('zieht'); navigator.vibrate?.(8);
  });
  container.addEventListener('pointermove', (e) => {
    if (!z) return; e.preventDefault();
    // Am Rand automatisch mitscrollen, damit man auch über lange Listen ziehen kann
    if (e.clientY < 70) window.scrollBy(0, -14); else if (e.clientY > innerHeight - 70) window.scrollBy(0, 14);
    const { li, ul } = z, rest = [...ul.children].filter(x => x !== li && x.classList.contains('sort-zeile'));
    const mitte = e.clientY - z.greif + li.offsetHeight / 2;
    const ziel = rest.find(x => { const r = x.getBoundingClientRect(); return mitte < r.top + r.height / 2; }) || null;
    if (ziel !== li.nextElementSibling && !(ziel === null && li === ul.lastElementChild)) {
      const vorher = new Map(rest.map(x => [x, x.getBoundingClientRect().top]));
      if (ziel) ul.insertBefore(li, ziel); else ul.append(li);
      for (const x of rest) { const d = vorher.get(x) - x.getBoundingClientRect().top; if (d) x.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }); }
    }
    const nat = li.getBoundingClientRect().top - z.dy; z.dy = e.clientY - z.greif - nat; li.style.transform = `translateY(${z.dy}px) scale(1.02)`;
  });
  const ende = () => { if (!z) return; const { li, ul } = z; li.classList.remove('zieht');
    li.animate([{ transform: li.style.transform || 'none' }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }); li.style.transform = ''; z = null; beiEnde(ul); };
  ['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, ende, true));
  document.addEventListener('touchmove', (e) => { if (z) e.preventDefault(); }, { passive: false });
  document.addEventListener('pointermove', (e) => { if (z && !container.contains(e.target)) container.dispatchEvent(new PointerEvent('pointermove', e)); });
}
macheSortierbar($('tbEditor'), (ul) => TB.speichereReihenfolge(ul));
macheSortierbar($('reiterListe'), () => { const c = leseReiter(); speicher.schreib('leiste.reiter', { reihenfolge: [...$('reiterListe').children].map(li => li.dataset.id).filter(id => id !== 'messungen'), versteckt: c.versteckt }); wendeReiterAn(); zeichneReiterEinstellungen(); });
// Aufklappzustand der Einstellungskarten merken
document.querySelectorAll('details[data-merken]').forEach(d => { d.open = speicher.lies(d.dataset.merken, d.open); d.addEventListener('toggle', () => speicher.schreib(d.dataset.merken, d.open)); });

// ---------- R21: Halten-Knöpfe (Maus, Touch, Tastatur) ----------
(() => {
  let ziel = null, timer = null;
  const stopp = () => { clearTimeout(timer); if (ziel) ziel.dataset.haelt = 'false'; ziel = null; };
  const start = (k) => { stopp(); ziel = k; k.dataset.haelt = 'true'; timer = setTimeout(() => { const z = ziel; stopp(); z.dispatchEvent(new CustomEvent('gehalten')); z.__aktion?.(); }, 1000); };
  document.addEventListener('pointerdown', (e) => { const k = e.target.closest('.knopf.halten'); if (k && !k.disabled) start(k); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => document.addEventListener(t, stopp, true));
  document.addEventListener('keydown', (e) => { const k = e.target.closest?.('.knopf.halten'); if (k && (e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); start(k); } });
  document.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') stopp(); });
})();
// ---------- Segmented Control mit gleitendem Indikator ----------
function setzeIndikatoren() {
  document.querySelectorAll('.segmente').forEach(seg => {
    let ind = seg.querySelector('.indikator'); if (!ind) { ind = document.createElement('span'); ind.className = 'indikator'; seg.prepend(ind); seg.addEventListener('change', setzeIndikatoren); }
    const l = seg.querySelector('input:checked')?.closest('label'); if (!l || !l.offsetWidth) return;
    ind.style.width = l.offsetWidth + 'px'; ind.style.height = l.offsetHeight + 'px'; ind.style.transform = `translate(${l.offsetLeft}px, ${l.offsetTop}px)`;
  });
}
const _zeige = zeige; zeige = (z) => { _zeige(z); requestAnimationFrame(setzeIndikatoren); };
window.addEventListener('resize', () => requestAnimationFrame(setzeIndikatoren));
// ---------- Update-Prüfung: neue Version auf GitHub Pages erkennen ----------
async function pruefeUpdate() {
  if (!/^https?:/.test(location.protocol)) return;
  try {
    const r = await fetch(location.pathname + '?v=' + Date.now(), { cache: 'no-store' }); if (!r.ok) return;
    const neu = (await r.text()).match(/const VERSION = '([^']+)'/)?.[1];
    if (neu && neu !== VERSION) { $('updateText').textContent = `Neue Version ${neu} verfügbar (du nutzt ${VERSION}).`; $('updateband').dataset.aktiv = 'true'; protokoll(`Update gefunden: ${neu}`); }
  } catch { }
}
$('updateLaden').addEventListener('click', () => { $('updateLaden').textContent = 'Lädt …'; location.replace(location.pathname + '?v=' + Date.now()); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pruefeUpdate(); });
setInterval(pruefeUpdate, 30 * 60000);
wendeReiterAn();
initOberflaeche();
requestAnimationFrame(setzeIndikatoren);
pruefeUpdate();
window.App = { TB, TBB, DB, KO,  G, BOX, Gang, zeige, werteAus, MESS: () => MESS, VERSION, setzeTheme };
