const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = {}; vm.createContext(ctx);
for (const f of ['regelwerk.js', 'signal.js', 'boxlogik.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../src', f), 'utf8'), ctx);
vm.runInContext('this.BoxLogik = BoxLogik; this.RW = REGELWERK_STANDARD;', ctx);
let fehler = 0; const ok = (b, txt) => { console.log((b ? 'OK   ' : 'FEHL ') + txt); if (!b) fehler++; };

const L = new ctx.BoxLogik(ctx.RW, { proben: [], zone: [0.05, 0.55, 0.25, 0.8] });
// Kalibrierung: Pferd steht an verschiedenen Stellen (weiter hinten = höher im Bild & kleiner)
for (let i = 0; i < 40; i++) { const u = 0.6 + 0.3 * (i / 39); L.kalibrierProbe({ x: 0.4, y: u - (0.25 + 0.5 * (u - 0.6)), w: 0.3, h: 0.25 + 0.5 * (u - 0.6) }); }
const steh = (u, x = 0.4) => { const h = 0.25 + 0.5 * (u - 0.6); return { x, y: u - h, w: 0.3, h }; };
const lieg = (u, x = 0.4) => { const h = 0.45 * (0.25 + 0.5 * (u - 0.6)); return { x, y: u - h, w: 0.35, h }; };
let t = 0; const dt = 500; const alle = []; const zust = {};
const lauf = (sek, f) => { for (let s = 0; s < sek * 1000; s += dt) { t += dt; const r = L.takt(t, f(t)); alle.push(...r.alarme); zust[r.zustand] = (zust[r.zustand] || 0) + dt; } };
lauf(600, () => ({ box: steh(0.85), bewegung: 0.02 }));                 // 10 min stehen vorn
ok(L.zustand === 'stehen', 'stehen erkannt (vorn, groß)');
lauf(120, () => ({ box: steh(0.75, 0.05), bewegung: 0.03, bewegungZone: 0.05 })); // am Futterplatz hinten links
ok(L.zustand === 'fressen', 'fressen erkannt (Futterzone, Bewegung)');
lauf(120, () => ({ box: steh(0.65, 0.6), bewegung: 0.02 }));            // hinten rechts stehen: kleiner, aber kein Liegen
ok(L.zustand === 'stehen', 'stehen hinten (kleiner) nicht als liegen gewertet');
lauf(70 * 60, () => ({ box: lieg(0.85), bewegung: 0.01 }));             // 70 min liegen
ok(L.zustand === 'liegen', 'liegen erkannt');
ok(alle.some(a => a.regel === 'B1'), 'Alarm B1 langes Liegen');
// dreimal hinlegen in 30 min
for (let k = 0; k < 3; k++) { lauf(240, () => ({ box: steh(0.8), bewegung: 0.05 })); lauf(240, () => ({ box: lieg(0.8), bewegung: k === 2 ? 0.3 : 0.02 })); }
ok(alle.some(a => a.regel === 'B2'), 'Alarm B2 häufiges Hinlegen');
ok(L.ereignisse.some(e => e.typ === 'unruhe'), 'Unruhe im Liegen erkannt');
// kurzes Wegtauchen < Haltezeit ändert Zustand nicht
const vor = L.zustand; lauf(4, () => ({ box: steh(0.8), bewegung: 0.05 })); ok(L.zustand === vor, 'kurze Störung (4 s) wird ignoriert');
console.log('Liegen gesamt min:', Math.round(L.dauer('liegen', 0, t) / 60000), ' Segmente:', L.segmente.length, ' Alarme:', alle.map(a => a.regel).join(','));
console.log(fehler ? `${fehler} FEHLER` : 'ALLE BOX-TESTS OK'); process.exit(fehler ? 1 : 0);
