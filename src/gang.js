// ============================================================
// GANG – Lahmheitsanalyse aus Video mit farbigen Klebepunkten
// Ablauf: Marker finden → Rollen zuordnen → Signal glätten →
// Schritte finden → Seite bestimmen → Kennwerte → Regeln
// ============================================================
const zahl = (v, d = 1) => Number.isFinite(v) ? v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–';
const Gang = {
  // ---------- 1. Markererkennung ----------
  zielAusRgb(r, g, b, toleranzGrad) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0; if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; }
    const s = mx ? d / mx : 0, v = mx / 255;
    return { h, s, v, tol: toleranzGrad, sMin: Math.max(0.28, s * 0.55), vMin: Math.max(0.22, v * 0.45), rgb: [r, g, b] };
  },

  // Findet farbige Flecken. Rückgabe: [{x, y, a}] in Pixeln des übergebenen Bildes
  findeBlobs(data, W, H, ziel) {
    const sch = 2, w2 = (W / sch) | 0, h2 = (H / sch) | 0;
    const { h: h0, tol, sMin, vMin } = ziel;
    const passt = (o) => {
      const r = data[o], g = data[o + 1], b = data[o + 2];
      const mx = r > g ? (r > b ? r : b) : (g > b ? g : b), mn = r < g ? (r < b ? r : b) : (g < b ? g : b), d = mx - mn;
      if (mx < vMin * 255 || !d || d < sMin * mx) return false;
      let h; if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360;
      let dh = Math.abs(h - h0); if (dh > 180) dh = 360 - dh; return dh <= tol;
    };
    const lab = new Int32Array(w2 * h2), par = [0];
    const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
      if (!passt(((y * sch) * W + x * sch) * 4)) continue;
      const i = y * w2 + x, l = x ? lab[i - 1] : 0, u = y ? lab[i - w2] : 0;
      if (!l && !u) { lab[i] = par.length; par.push(par.length); }
      else if (l && u) { const a = find(l), b = find(u); lab[i] = a < b ? a : b; if (a !== b) par[a > b ? a : b] = a < b ? a : b; }
      else lab[i] = l || u;
    }
    const st = new Map();
    for (let i = 0; i < lab.length; i++) { if (!lab[i]) continue; const r = find(lab[i]), x = i % w2, y = (i / w2) | 0;
      let s = st.get(r); if (!s) st.set(r, s = { x0: x, x1: x, y0: y, y1: y, n: 0 });
      if (x < s.x0) s.x0 = x; if (x > s.x1) s.x1 = x; if (y < s.y0) s.y0 = y; if (y > s.y1) s.y1 = y; s.n++; }
    const out = [], maxA = W * H * 0.02;
    for (const s of st.values()) {
      if (s.n < 1) continue;
      let sx = 0, sy = 0, a = 0;
      const xa = Math.max(0, (s.x0 - 1) * sch), xe = Math.min(W - 1, (s.x1 + 2) * sch), ya = Math.max(0, (s.y0 - 1) * sch), ye = Math.min(H - 1, (s.y1 + 2) * sch);
      for (let y = ya; y <= ye; y++) for (let x = xa; x <= xe; x++) if (passt((y * W + x) * 4)) { sx += x; sy += y; a++; }
      if (a >= 3 && a <= maxA) out.push({ x: sx / a, y: sy / a, a });
    }
    return out;
  },

  // ---------- 2. Rollen zuordnen (bildbezogen) ----------
  // Oben-Mitte = Hauptmarker (Stirn bzw. Kruppe), unten = Fesseln, seitlich oben = Hüfthöcker
  ordneZu(blobs) {
    if (!blobs || !blobs.length) return null;
    const b = [...blobs].sort((p, q) => p.y - q.y), top = b[0];
    const dTop = 2 * Math.sqrt(top.a / Math.PI), spread = b[b.length - 1].y - top.y;
    let oben = b, unten = [];
    if (b.length >= 2 && spread > 10 * dTop) { const g = top.y + spread * 0.5; oben = b.filter(p => p.y < g); unten = b.filter(p => p.y >= g); }
    unten = unten.sort((p, q) => q.y - p.y).slice(0, 2).sort((p, q) => p.x - q.x);
    const xc = unten.length === 2 ? (unten[0].x + unten[1].x) / 2 : Sig.median(oben.map(p => p.x));
    const prim = oben.reduce((m, p) => Math.abs(p.x - xc) < Math.abs(m.x - xc) ? p : m, oben[0]);
    const rest = oben.filter(p => p !== prim && Math.abs(p.y - prim.y) < 6 * dTop);
    const obenL = rest.filter(p => p.x < prim.x).sort((p, q) => q.x - p.x)[0] || null;
    const obenR = rest.filter(p => p.x > prim.x).sort((p, q) => p.x - q.x)[0] || null;
    return { prim, untenL: unten.length === 2 ? unten[0] : null, untenR: unten.length === 2 ? unten[1] : null, obenL, obenR };
  },

  // ---------- 3. Auswertung einer Bildfolge ----------
  // frames: [{t, blobs}], opt: {fps, markerMm, richtung: 'auto'|'vorn'|'hinten', H}
  verarbeite(frames, opt) {
    const n = frames.length, fps = opt.fps;
    if (n < fps * 2) throw new Error('Abschnitt zu kurz – mindestens 2 Sekunden auswählen.');
    const rollen = frames.map(f => Gang.ordneZu(f.blobs));
    // Sprünge des Hauptmarkers verwerfen
    let letzt = null, verworfen = 0;
    for (const r of rollen) {
      if (!r) continue;
      if (letzt && verworfen < 6 && Math.hypot(r.prim.x - letzt.x, r.prim.y - letzt.y) > 0.06 * opt.H) { r.prim = null; verworfen++; continue; }
      letzt = r.prim; verworfen = 0;
    }
    const t = frames.map(f => f.t), arr = (f) => rollen.map(r => (r && r.prim && f(r)) ? f(r) : NaN);
    const yP = arr(r => r.prim.y), aP = arr(r => r.prim.a);
    const quote = yP.filter(Number.isFinite).length / n;
    if (quote < 0.5) throw new Error(`Hauptmarker nur in ${Math.round(quote * 100)} % der Bilder gefunden – Markerfarbe oder Toleranz prüfen.`);

    // Richtung: kommt das Pferd näher, wird der Marker größer
    const reg = Sig.regression(t, aP.map(a => Math.log(a)));
    let richtung = opt.richtung, richtungQuelle = 'gewählt';
    if (richtung === 'auto') { richtung = reg.b > 0 ? 'vorn' : 'hinten'; richtungQuelle = Math.abs(reg.b) > 0.03 ? 'automatisch' : 'automatisch (unsicher)'; }
    const bereich = richtung === 'vorn' ? 'Vorhand' : 'Hinterhand';
    // Bild-links ist bei Ansicht von vorn die rechte Pferdeseite
    const linksIstL = richtung === 'hinten';
    const yFL = arr(r => (linksIstL ? r.untenL : r.untenR)?.y), yFR = arr(r => (linksIstL ? r.untenR : r.untenL)?.y);
    const yHL = arr(r => (linksIstL ? r.obenL : r.obenR)?.y), yHR = arr(r => (linksIstL ? r.obenR : r.obenL)?.y);

    // Maßstab mm/Pixel aus dem bekannten Markerdurchmesser, als glatte Kurve über die Zeit
    const dpx = aP.map(a => 2 * Math.sqrt(a / Math.PI));
    const roh = dpx.map(d => opt.markerMm / d);
    const fit = Sig.poly2(t, roh);
    const mmPx = t.map(fit);
    // Höhe in mm relativ zur Bildmitte: so hebt sich die Perspektive (näher/weiter) weitgehend auf
    const cy = opt.H / 2, fc = Math.min(10, fps * 0.3);
    const fP = Sig.fuelle(yP);
    const inMm = (werte) => Array.from(werte, (y, i) => (cy - y) * mmPx[i]);
    const hLP = Sig.tiefpass(inMm(fP.werte), fc, fps);
    // Schrittperiode (halber Zyklus) per Autokorrelation
    const grob = Sig.gleitMittel(hLP, Sig.ungerade(fps));
    const hp = hLP.map((v, i) => v - grob[i]);
    const per = Sig.periode(hp, Math.round(0.2 * fps), Math.round(0.5 * fps));
    if (!Number.isFinite(per.lag)) throw new Error('Kein gleichmäßiger Bewegungstakt erkennbar.');
    const P = per.lag, zyklusFenster = Sig.ungerade(2 * P);
    const trend = Sig.gleitMittel(hLP, zyklusFenster);
    const dmm = hLP.map((v, i) => v - trend[i]);
    const d = dmm;
    const rand = zyklusFenster >> 1;
    const mins = Sig.minima(d, Math.max(2, Math.round(0.35 * P)), rand, Math.round(0.6 * P));

    // Fesseln → welches Bein steht beim Tiefpunkt?
    const detr = (y) => { const f = Sig.fuelle(y); if (f.gueltig < 0.6) return null; const h = Sig.tiefpass(inMm(f.werte), fc, fps); const tr = Sig.gleitMittel(h, zyklusFenster); return h.map((v, i) => v - tr[i]); };
    const hfL = detr(yFL), hfR = detr(yFR);
    const fesseln = !!(hfL && hfR);
    const stimmen = mins.map(i => { if (!fesseln) return null; const diff = hfL[i] - hfR[i]; return { seite: diff > 0 ? 'R' : 'L', w: Math.abs(diff) }; });

    // In zusammenhängende Läufe teilen, je Lauf das abwechselnde Muster wählen
    const laeufe = []; let lauf = [];
    mins.forEach((m, k) => { if (lauf.length && m - mins[k - 1] > 1.6 * P) { laeufe.push(lauf); lauf = []; } lauf.push(k); });
    if (lauf.length) laeufe.push(lauf);
    const seiten = new Array(mins.length).fill(null); let treffer = 0, gezaehlt = 0;
    for (const L of laeufe) {
      let score = 0; L.forEach((k, j) => { const s = stimmen[k]; if (s) score += (s.seite === (j % 2 ? 'R' : 'L') ? 1 : -1) * s.w; });
      const ersterL = score >= 0;
      L.forEach((k, j) => { const sei = (j % 2 === 0) === ersterL ? 'L' : 'R'; seiten[k] = sei; const s = stimmen[k]; if (s) { gezaehlt++; if (s.seite === sei) treffer++; } });
    }
    const uebereinstimmung = gezaehlt ? treffer / gezaehlt : 0;

    // Hüfthöcker (nur Ansicht von hinten)
    const hipL = richtung === 'hinten' ? detr(yHL) : null, hipR = richtung === 'hinten' ? detr(yHR) : null;

    // Bewegungszyklen: L-Tiefpunkt → R-Tiefpunkt → nächster L-Tiefpunkt
    const zyklen = [];
    for (const L of laeufe) for (let j = 0; j + 2 < L.length; j++) {
      const k = L[j]; if (seiten[k] !== 'L') continue;
      const a = mins[k], b = mins[L[j + 1]], c = mins[L[j + 2]];
      const dauer = (c - a) / fps; if (dauer < 0.4 || dauer > 1.4) continue;
      let lk = 0; for (let i = a; i <= c; i++) if (fP.luecke[i]) lk++;
      if (lk > 3) continue;
      const lin = (i) => dmm[a] + (dmm[c] - dmm[a]) * (i - a) / (c - a), v = (i) => dmm[i] - lin(i);
      let maxL = -Infinity, maxR = -Infinity;
      for (let i = a; i <= b; i++) maxL = Math.max(maxL, v(i));
      for (let i = b; i <= c; i++) maxR = Math.max(maxR, v(i));
      const minL = 0, minR = v(b);
      const z = { t: t[a], dauer, dmin: minR - minL, dmax: maxL - maxR, hub: ((maxL - minL) + (maxR - minR)) / 2 };
      if (hipL && hipR) {
        const sp = (h) => { let lo = Infinity, hi = -Infinity; for (let i = a; i <= c; i++) { const m = h[i]; if (m < lo) lo = m; if (m > hi) hi = m; } return hi - lo; };
        z.hhd = sp(hipR) - sp(hipL);
      }
      zyklen.push(z);
    }
    const kw = (key) => { const w = zyklen.map(z => z[key]).filter(Number.isFinite); return { mittel: Sig.mittel(w), sd: Sig.sd(w), n: w.length }; };
    const r1 = (v) => Math.round(v * 10) / 10;
    return {
      bereich, richtung, richtungQuelle,
      n: zyklen.length,
      dmin: kw('dmin'), dmax: kw('dmax'), hub: kw('hub'), hhd: hipL && hipR ? kw('hhd') : null,
      seiteBekannt: fesseln, uebereinstimmung,
      mmProPx: Sig.median(mmPx), mmProPxStreuung: Sig.sd(roh.map((v, i) => v - mmPx[i])) / Sig.median(mmPx), zyklusDauer: Sig.mittel(zyklen.map(z => z.dauer)),
      erkennungsQuote: quote, fps,
      zyklen: zyklen.map(z => ({ t: r1(z.t), dauer: Math.round(z.dauer * 1000) / 1000, dmin: r1(z.dmin), dmax: r1(z.dmax), hub: r1(z.hub), hhd: z.hhd != null ? r1(z.hhd) : null })),
      signal: { t: t.slice(rand, n - rand).map(v => Math.round(v * 1000) / 1000), h: dmm.slice(rand, n - rand).map(r1), minima: mins.map((i, k) => ({ i: i - rand, seite: seiten[k] })).filter(m => m.i >= 0 && m.i < n - 2 * rand) }
    };
  },

  // ---------- 4. Regeln auf eine Messung anwenden ----------
  bewerte(k, RW) {
    const R = Object.fromEntries(RW.regeln.map(r => [r.id, r.parameter]));
    const bef = [], vorn = k.bereich === 'Vorhand';
    const add = (regel, status, text) => bef.push({ regel, status, text });
    const belastbar = k.n >= R.Q1.min;
    if (!belastbar) add('Q1', 'warnung', `Nur ${k.n} Bewegungszyklen ausgewertet (mindestens ${R.Q1.min}). Ergebnis nicht belastbar – längere Strecke oder mehrere Durchgänge filmen.`);
    const maxPx = vorn ? R.Q2.kopf_mm_px : R.Q2.becken_mm_px;
    if (k.mmProPx > maxPx) add('Q2', 'warnung', `Ein Pixel entspricht ${zahl(k.mmProPx, 1)} mm (Grenze ${maxPx} mm). Näher heran, Tele-Objektiv oder 4K nutzen.`);
    if (Number.isFinite(k.zyklusDauer) && (k.zyklusDauer < R.Q3.min_s || k.zyklusDauer > R.Q3.max_s)) add('Q3', 'warnung', `Ein Bewegungszyklus dauert im Mittel ${zahl(k.zyklusDauer, 2)} s – passt nicht sicher zum Trab.`);
    let seiteOk = k.seiteBekannt && k.uebereinstimmung >= R.Q4.min_quote;
    if (!k.seiteBekannt) add('Q4', 'info', 'Keine Fesselmarker erkannt – Stärke wird angegeben, die Seite bleibt offen.');
    else if (!seiteOk) add('Q4', 'warnung', `Seitenzuordnung nur zu ${Math.round(k.uebereinstimmung * 100)} % eindeutig – Seite wird nicht angegeben.`);
    const seiteTxt = (m) => seiteOk ? (m > 0 ? 'rechts' : 'links') : 'Seite offen';
    const pruefe = (id, wert, name) => {
      const g = R[id].grenzwert_mm, m = wert.mittel, sd = wert.sd;
      if (!Number.isFinite(m)) return null;
      const txt = `${name} ${m > 0 ? '+' : ''}${zahl(m, 1)} mm ± ${zahl(sd, 1)} (Grenzwert ${g} mm)`;
      if (Math.abs(m) >= g) {
        if (Number.isFinite(sd) && Math.abs(m) <= R.Q5.faktor * sd) { add(id, 'warnung', `${txt}: Grenzwert überschritten, aber uneinheitlich (Streuung zu groß).`); return null; }
        add(id, belastbar ? 'auffaellig' : 'info', `${txt}: auffällig, ${seiteTxt(m)}.`);
        return seiteOk ? (m > 0 ? 'R' : 'L') : '?';
      }
      add(id, 'unauffaellig', `${txt}: unauffällig.`); return null;
    };
    let seite = null;
    if (vorn) { const a = pruefe('V1', k.dmin, 'HDmin'), b = pruefe('V2', k.dmax, 'HDmax'); seite = a || b; }
    else {
      const a = pruefe('H1', k.dmin, 'PDmin'), b = pruefe('H2', k.dmax, 'PDmax'); seite = a || b;
      if (k.hhd && Number.isFinite(k.hhd.mittel) && seite && seite !== '?') {
        const hs = k.hhd.mittel > 0 ? 'R' : 'L';
        add('H3', hs === seite ? 'info' : 'warnung', hs === seite ? `Hüfthöcker-Hub bestätigt die Seite (${zahl(k.hhd.mittel, 1)} mm).` : `Hüfthöcker-Hub zeigt auf die andere Seite (${zahl(k.hhd.mittel, 1)} mm) – Befund unsicher.`);
      }
    }
    const status = bef.some(b => b.status === 'auffaellig') ? 'auffaellig' : bef.some(b => b.status === 'warnung') ? 'warnung' : 'unauffaellig';
    return { befunde: bef, status, seite, belastbar };
  },

  // Gesamtbewertung je Pferd: jüngste Vorhand- und Hinterhandmessung kombinieren
  gesamt(messungen, RW) {
    const neu = (b) => messungen.filter(m => m.k.bereich === b).sort((x, y) => y.datum.localeCompare(x.datum))[0];
    const v = neu('Vorhand'), h = neu('Hinterhand');
    const bv = v && Gang.bewerte(v.k, RW), bh = h && Gang.bewerte(h.k, RW);
    const out = [];
    const sn = (s) => s === 'R' ? 'rechts' : s === 'L' ? 'links' : 'Seite offen';
    if (bv) out.push({ regel: 'V', status: bv.seite ? 'auffaellig' : bv.status === 'warnung' ? 'warnung' : 'unauffaellig', text: bv.seite ? `Vorhand: Hinweis auf Lahmheit ${sn(bv.seite)}.` : 'Vorhand: keine Auffälligkeit über den Grenzwerten.' });
    else out.push({ regel: 'V', status: 'info', text: 'Vorhand: noch keine Messung (Video von vorn).' });
    if (bh) out.push({ regel: 'H', status: bh.seite ? 'auffaellig' : bh.status === 'warnung' ? 'warnung' : 'unauffaellig', text: bh.seite ? `Hinterhand: Hinweis auf Lahmheit ${sn(bh.seite)}.` : 'Hinterhand: keine Auffälligkeit über den Grenzwerten.' });
    else out.push({ regel: 'H', status: 'info', text: 'Hinterhand: noch keine Messung (Video von hinten).' });
    if (bv?.seite && bh?.seite && bv.seite !== '?' && bh.seite !== '?') {
      if (bv.seite === bh.seite) out.push({ regel: 'K1', status: 'info', text: `Kopfnicken und Hinterhand-Befund liegen beide ${sn(bh.seite)}: Das Kopfnicken kann eine Ausgleichsbewegung der Hinterhand sein. Primär die Hinterhand ${sn(bh.seite)} abklären lassen.` });
      else out.push({ regel: 'K2', status: 'info', text: `Vorhand ${sn(bv.seite)} und Hinterhand ${sn(bh.seite)} liegen diagonal: Die Beckenasymmetrie kann eine Ausgleichsbewegung der Vorhand sein. Primär die Vorhand ${sn(bv.seite)} abklären lassen.` });
    }
    out.push({ regel: 'G1', status: 'info', text: 'Gilt nur für Trab an der Hand auf gerader Linie. Kein Ersatz für die tierärztliche Untersuchung.' });
    return { befunde: out, v, h };
  }
};
