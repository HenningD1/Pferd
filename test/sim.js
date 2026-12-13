// Simulation eines trabenden Pferdes (Pinhole-Kamera) – gemeinsam für Node-Test und Videoerzeugung
// Gibt je Bild die Markerpositionen in Bildpixeln zurück.
function simuliere(o) {
  const { fps = 60, W = 720, H = 1280, f = 1600, camH = 1.2, v = 3.2, z0 = 24, z1 = 4,
    fZyklus = 1.4, A = 0.045, asymMin = 0.015, asymMax = 0.008, richtung = 'vorn',
    markerR = 0.025, rausch = 0.25, mitFesseln = true, mitHuefte = false, seed = 1 } = o;
  let s = seed; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const gauss = () => { let u = 0, w = 0; while (!u) u = rnd(); while (!w) w = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * w); };
  const dauer = (z0 - z1) / v, n = Math.floor(dauer * fps), frames = [];
  const cx = W / 2, cy = H / 2;
  for (let i = 0; i < n; i++) {
    const t = i / fps, ph = 2 * Math.PI * fZyklus * t;
    // Abstand zur Kamera: vorn = kommt näher, hinten = entfernt sich
    const Z = richtung === 'vorn' ? z0 - v * t : z1 + v * t;
    // Vertikalbewegung Hauptmarker: Tiefpunkte bei L-Stütze (cos=1) und R-Stütze
    // dmin = minR - minL = asymMin  →  Komponente -asymMin/2·cos(ph)
    // dmax = maxNachL - maxNachR = asymMax → Komponente asymMax/2·sin(ph)
    const hHaupt = (richtung === 'vorn' ? 1.6 : 1.5) - A * Math.cos(2 * ph) - (asymMin / 2) * Math.cos(ph) + (asymMax / 2) * Math.sin(ph);
    const hub = 0.15, liftL = hub * Math.max(0, -Math.cos(ph)) ** 1.5, liftR = hub * Math.max(0, Math.cos(ph)) ** 1.5;
    // Pferdeseite links: bei Ansicht von vorn auf der Bildseite rechts (X>0)
    const sL = richtung === 'vorn' ? 1 : -1;
    const sway = 0.02 * Math.sin(ph);
    const proj = (X, Y) => ({ x: cx + f * (X + sway) / Z + gauss() * rausch, y: cy - f * (Y - camH) / Z + gauss() * rausch });
    const r = f * markerR / Z, a = Math.PI * r * r;
    const blobs = [];
    const p = proj(0, hHaupt); blobs.push({ x: p.x, y: p.y, a, rolle: 'haupt' });
    if (mitFesseln) {
      const fl = proj(sL * 0.12, 0.25 + liftL), fr = proj(-sL * 0.12, 0.25 + liftR);
      blobs.push({ x: fl.x, y: fl.y, a, rolle: 'fesselL' }, { x: fr.x, y: fr.y, a, rolle: 'fesselR' });
    }
    if (mitHuefte) {
      // Hüfthöcker: lahme Seite (rechts bei asymMin>0) mit größerem Hub
      const hl = hHaupt - 0.08 - 0.004 * Math.cos(2 * ph), hr = hHaupt - 0.08 - 0.012 * Math.cos(2 * ph + 0.3);
      const pl = proj(sL * 0.25, hl), pr = proj(-sL * 0.25, hr);
      blobs.push({ x: pl.x, y: pl.y, a, rolle: 'huefteL' }, { x: pr.x, y: pr.y, a, rolle: 'huefteR' });
    }
    frames.push({ t, blobs, r });
  }
  return frames;
}
if (typeof module !== 'undefined') module.exports = { simuliere };
