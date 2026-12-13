// Prüft den Analysekern ohne Video: simulierte Markerpositionen → Kennwerte
const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = {}; vm.createContext(ctx);
for (const f of ['regelwerk.js', 'signal.js', 'gang.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../src', f), 'utf8') + '\n;this.Sig=typeof Sig!=="undefined"?Sig:this.Sig;this.Gang=typeof Gang!=="undefined"?Gang:this.Gang;this.RW=typeof REGELWERK_STANDARD!=="undefined"?REGELWERK_STANDARD:this.RW;', ctx);
const { simuliere } = require('./sim.js');
let fehler = 0;
const pruef = (name, ist, soll, tol) => { const ok = Math.abs(ist - soll) <= tol; if (!ok) fehler++; console.log(`${ok ? 'OK  ' : 'FEHL'} ${name}: ist ${ist.toFixed(2)}, soll ${soll} ± ${tol}`); };

const faelle = [
  { name: 'Vorn, rechts lahm (HDmin +15, HDmax +8)', o: { richtung: 'vorn', asymMin: 0.015, asymMax: 0.008 }, soll: { dmin: 15, dmax: 8, seite: 'R', bereich: 'Vorhand' } },
  { name: 'Vorn, links lahm (HDmin −10, HDmax 0)', o: { richtung: 'vorn', asymMin: -0.010, asymMax: 0 }, soll: { dmin: -10, dmax: 0, seite: 'L', bereich: 'Vorhand' } },
  { name: 'Hinten, rechts lahm (PDmin +6, PDmax +4) mit Hüfte', o: { richtung: 'hinten', asymMin: 0.006, asymMax: 0.004, A: 0.03, mitHuefte: true }, soll: { dmin: 6, dmax: 4, seite: 'R', bereich: 'Hinterhand' } },
  { name: 'Vorn, gesund', o: { richtung: 'vorn', asymMin: 0, asymMax: 0 }, soll: { dmin: 0, dmax: 0, seite: null, bereich: 'Vorhand' } },
];
for (const F of faelle) {
  console.log('\n' + F.name);
  const fr = simuliere({ ...F.o, z0: 24, z1: 4 });
  const k = ctx.Gang.verarbeite(fr.map(f => ({ t: f.t, blobs: f.blobs })), { fps: 60, markerMm: 50, richtung: 'auto', H: 1280 });
  const b = ctx.Gang.bewerte(k, ctx.RW);
  console.log(`  Richtung ${k.richtung} (${k.richtungQuelle}), Zyklen ${k.n}, mm/px ${k.mmProPx.toFixed(2)}, Übereinst. ${(k.uebereinstimmung * 100).toFixed(0)} %, Zyklus ${k.zyklusDauer.toFixed(2)} s`);
  pruef('dmin', k.dmin.mittel, F.soll.dmin, 2); pruef('dmax', k.dmax.mittel, F.soll.dmax, 2);
  if (k.bereich !== F.soll.bereich) { fehler++; console.log('FEHL bereich', k.bereich); }
  if (b.seite !== F.soll.seite) { fehler++; console.log(`FEHL seite: ${b.seite} soll ${F.soll.seite}`); } else console.log(`OK   seite ${b.seite}`);
  if (k.hhd) console.log(`  HHD ${k.hhd.mittel.toFixed(1)} mm`);
  b.befunde.forEach(x => console.log(`  [${x.regel}/${x.status}] ${x.text}`));
}
console.log(fehler ? `\n${fehler} FEHLER` : '\nALLE TESTS OK');
process.exit(fehler ? 1 : 0);
