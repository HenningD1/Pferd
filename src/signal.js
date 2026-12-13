// ============================================================
// SIGNAL – kleine, prüfbare Bausteine der Signalverarbeitung
// ============================================================
const Sig = {
  mittel(a) { let s = 0, n = 0; for (const v of a) if (Number.isFinite(v)) { s += v; n++; } return n ? s / n : NaN; },
  sd(a) { const m = Sig.mittel(a); let s = 0, n = 0; for (const v of a) if (Number.isFinite(v)) { s += (v - m) ** 2; n++; } return n > 1 ? Math.sqrt(s / (n - 1)) : NaN; },
  median(a) { const b = a.filter(Number.isFinite).sort((x, y) => x - y); if (!b.length) return NaN; const k = b.length >> 1; return b.length % 2 ? b[k] : (b[k - 1] + b[k]) / 2; },
  ungerade(n) { n = Math.max(1, Math.round(n)); return n % 2 ? n : n + 1; },

  // Lücken (NaN) linear füllen; liefert auch eine Maske der gefüllten Stellen
  fuelle(a) {
    const n = a.length, w = Float64Array.from(a), luecke = new Uint8Array(n);
    let erster = -1;
    for (let i = 0; i < n; i++) if (Number.isFinite(w[i])) { erster = i; break; }
    if (erster < 0) return { werte: w, luecke: luecke.fill(1), gueltig: 0 };
    for (let i = 0; i < erster; i++) { w[i] = w[erster]; luecke[i] = 1; }
    let letzter = erster;
    for (let i = erster + 1; i < n; i++) {
      if (Number.isFinite(w[i])) {
        for (let k = letzter + 1; k < i; k++) { w[k] = w[letzter] + (w[i] - w[letzter]) * (k - letzter) / (i - letzter); luecke[k] = 1; }
        letzter = i;
      }
    }
    for (let i = letzter + 1; i < n; i++) { w[i] = w[letzter]; luecke[i] = 1; }
    let g = 0; for (let i = 0; i < n; i++) if (!luecke[i]) g++;
    return { werte: w, luecke, gueltig: g / n };
  },

  // Zentrierter gleitender Mittelwert (am Rand mit verfügbaren Werten)
  gleitMittel(a, fenster) {
    const n = a.length, h = fenster >> 1, out = new Float64Array(n);
    const ps = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) ps[i + 1] = ps[i] + a[i];
    for (let i = 0; i < n; i++) { const lo = Math.max(0, i - h), hi = Math.min(n - 1, i + h); out[i] = (ps[hi + 1] - ps[lo]) / (hi - lo + 1); }
    return out;
  },
  gleitMedian(a, fenster) {
    const n = a.length, h = fenster >> 1, out = new Float64Array(n);
    for (let i = 0; i < n; i++) { const lo = Math.max(0, i - h), hi = Math.min(n - 1, i + h); out[i] = Sig.median(Array.from(a.slice(lo, hi + 1))); }
    return out;
  },

  // Butterworth-Tiefpass 2. Ordnung, vorwärts + rückwärts (phasenfrei)
  tiefpass(a, fc, fs) {
    const n = a.length; if (n < 8 || fc >= fs / 2) return Float64Array.from(a);
    const w0 = 2 * Math.PI * fc / fs, cw = Math.cos(w0), al = Math.sin(w0) / (2 * Math.SQRT1_2);
    const a0 = 1 + al, b0 = (1 - cw) / 2 / a0, b1 = (1 - cw) / a0, b2 = b0, a1 = -2 * cw / a0, a2 = (1 - al) / a0;
    const pad = Math.min(n - 1, Math.round(fs * 0.5));
    const x = new Float64Array(n + 2 * pad);
    for (let i = 0; i < pad; i++) x[i] = 2 * a[0] - a[pad - i];
    for (let i = 0; i < n; i++) x[pad + i] = a[i];
    for (let i = 0; i < pad; i++) x[pad + n + i] = 2 * a[n - 1] - a[n - 2 - i];
    const lauf = (s) => { const y = new Float64Array(s.length); let x1 = s[0], x2 = s[0], y1 = s[0], y2 = s[0];
      for (let i = 0; i < s.length; i++) { const v = b0 * s[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = s[i]; y2 = y1; y1 = v; y[i] = v; } return y; };
    let y = lauf(x); y.reverse(); y = lauf(y); y.reverse();
    return y.slice(pad, pad + n);
  },

  // Normierte Autokorrelation; gibt beste Verzögerung (in Samples, verfeinert) im Bereich zurück
  periode(a, minLag, maxLag) {
    const n = a.length, m = Sig.mittel(a); let e = 0;
    for (let i = 0; i < n; i++) e += (a[i] - m) ** 2;
    if (!e) return { lag: NaN, guete: 0 };
    const r = []; let best = -Infinity, bi = -1;
    for (let L = minLag; L <= Math.min(maxLag, n - 2); L++) {
      let s = 0; for (let i = 0; i + L < n; i++) s += (a[i] - m) * (a[i + L] - m);
      const v = s / e; r.push(v); if (v > best) { best = v; bi = L; }
    }
    if (bi < 0) return { lag: NaN, guete: 0 };
    const k = bi - minLag; let lag = bi;
    if (k > 0 && k < r.length - 1) { const d = r[k - 1] - 2 * r[k] + r[k + 1]; if (d) lag = bi + 0.5 * (r[k - 1] - r[k + 1]) / d; }
    return { lag, guete: best };
  },

  // Lokale Minima mit Mindestabstand
  minima(a, halbFenster, rand, minAbstand) {
    const n = a.length, kand = [];
    for (let i = Math.max(rand, halbFenster); i < n - Math.max(rand, halbFenster); i++) {
      let ok = true;
      for (let k = i - halbFenster; k <= i + halbFenster; k++) if (a[k] < a[i] || (a[k] === a[i] && k < i)) { ok = false; break; }
      if (ok) kand.push(i);
    }
    const out = [];
    for (const i of kand) {
      if (out.length && i - out[out.length - 1] < minAbstand) { if (a[i] < a[out[out.length - 1]]) out[out.length - 1] = i; }
      else out.push(i);
    }
    return out;
  },

  // Ausgleichspolynom 2. Grades (robust gegen Rauschen im Maßstab)
  poly2(x, y) {
    const S = Array(5).fill(0), T = Array(3).fill(0); let x0 = 0, n = 0;
    for (let i = 0; i < x.length; i++) if (Number.isFinite(y[i])) { x0 += x[i]; n++; }
    x0 /= n || 1;
    for (let i = 0; i < x.length; i++) { if (!Number.isFinite(y[i])) continue; const u = x[i] - x0; let p = 1;
      for (let k = 0; k < 5; k++) { S[k] += p; if (k < 3) T[k] += p * y[i]; p *= u; } }
    const M = [[S[0], S[1], S[2]], [S[1], S[2], S[3]], [S[2], S[3], S[4]]];
    const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const D = det(M); if (!D) { const m = Sig.mittel(y); return () => m; }
    const c = [0, 1, 2].map(j => det(M.map((r, i) => r.map((v, k) => k === j ? T[i] : v))) / D);
    return (xx) => { const u = xx - x0; return c[0] + c[1] * u + c[2] * u * u; };
  },

  regression(x, y) {
    let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < x.length; i++) if (Number.isFinite(x[i]) && Number.isFinite(y[i])) { n++; sx += x[i]; sy += y[i]; sxx += x[i] * x[i]; sxy += x[i] * y[i]; }
    const d = n * sxx - sx * sx; if (n < 2 || !d) return { a: n ? sy / n : NaN, b: 0, n };
    const b = (n * sxy - sx * sy) / d; return { a: (sy - b * sx) / n, b, n };
  }
};
