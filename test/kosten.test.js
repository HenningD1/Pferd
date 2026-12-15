const assert = require('assert');
const { Kosten } = require('../src/kosten.js');
let n = 0; const ok = (a, b, t) => { assert.deepStrictEqual(a, b, t); n++; };
ok(Kosten.betrag('1.234,50 €'), 1234.5, 'deutsch'); ok(Kosten.betrag('45,5'), 45.5); ok(Kosten.betrag('45.50'), 45.5); ok(Kosten.betrag('1.200'), 1200); ok(Number.isNaN(Kosten.betrag('')), true);
ok(Kosten.plusMonate('2026-12', 1), '2027-01'); ok(Kosten.plusMonate('2026-01', -1), '2025-12'); ok(Kosten.abstand('2026-01', '2026-12'), 11);
const ausgaben = [
  { id: 'a1', datum: '2026-09-01', pferd: 'Jonny', kategorie: 'Stall / Pension', betrag: '450', monatlich: true },
  { id: 'a2', datum: '2026-10-15', pferd: 'Jonny', kategorie: 'Futter & Zusätze', betrag: '89,90' },
  { id: 'a3', datum: '2026-11-31', pferd: 'Lotte', kategorie: 'Sonstiges', betrag: '10' },
  { id: 'a4', datum: '2026-01-31', pferd: 'Jonny', kategorie: 'Versicherung', betrag: '12', monatlich: true, bis: '2026-03' }
];
const tb = [{ pferd: 'Jonny', datum: '2026-12-03', ereignisse: ['Tierarzt', 'Medikament'], details: { Tierarzt: { wer: 'Praxis X', kosten: '120,00' }, Medikament: { kosten: '35' }, Hufschmied: { kosten: '99' } } }];
const p = Kosten.posten(ausgaben, tb, '2026-12');
const j = Kosten.filter(p, 'Jonny'), mon = Kosten.proMonat(j);
ok(mon.get('2026-09'), 450); ok(mon.get('2026-10'), 539.9); ok(mon.get('2026-12'), 605); ok(mon.get('2026-02'), 12); ok(mon.get('2026-04'), undefined, 'Versicherung endet im März');
ok(p.find(x => x.id === 'a4@2026-02').datum, '2026-02-28', 'Tag auf Monatsende gekürzt');
ok(p.filter(x => x.quelle === 'tagebuch').length, 2, 'nur gewählte Ereignisse');
// Schnitt Jonny, laufend Dez: abgeschlossene Monate Jan–Nov, Summe 36 + 450*3 + 89.9 = 1475.9, 11 Monate
let s = Kosten.schnitt(j, '2026-12', 'alle'); ok([s.von, s.bis, s.monate, s.summe, s.schnitt], ['2026-01', '2026-11', 11, 1475.9, 134.17]);
s = Kosten.schnitt(j, '2026-12', '3'); ok([s.von, s.monate, s.summe, s.schnitt], ['2026-09', 3, 1439.9, 479.97]);
s = Kosten.schnitt(j, '2026-12', '12'); ok([s.von, s.monate], ['2026-01', 11], 'nicht vor erstem Monat');
s = Kosten.schnitt(Kosten.filter(p, 'Lotte'), '2026-11', 'alle'); ok([s.nurLaufend, s.schnitt, s.monate], [true, 10, 1]);
ok(Kosten.nachKategorie(j.filter(x => x.monat === '2026-12'))[0].kategorie, 'Stall / Pension');
ok(Kosten.csv(j).split('\n').length, j.length + 1);
console.log(`ALLE KOSTEN-TESTS OK (${n})`);
// --- V17: Einnahmen, verteilte Anschaffungen, Personen, Abgleich ---
{
  const e = [
    { id: 's', datum: '2026-09-01', pferd: 'Jonny', kategorie: 'Stall / Pension', betrag: 450, monatlich: true, person: 'Henning' },
    { id: 'r', datum: '2026-10-01', pferd: 'Jonny', art: 'einnahme', kategorie: 'Reitbeteiligung', betrag: 150, monatlich: true, person: 'Henning' },
    { id: 'h', datum: '2026-11-20', pferd: 'Jonny', kategorie: 'Futter & Zusätze', betrag: 100, verteilen: 3, person: 'Lea' }
  ];
  const v = Kosten.posten(e, [], '2026-12'), g = Kosten.posten(e, [], '2026-12', 'gezahlt');
  const h = v.filter(x => x.ref === 'h'); ok(h.map(x => [x.monat, x.betrag]), [['2026-11', 33.33], ['2026-12', 33.33]], 'Anteil 3 liegt im Januar, noch nicht fällig');
  ok(Kosten.posten(e, [], '2027-01').filter(x => x.ref === 'h').map(x => x.betrag), [33.33, 33.33, 33.34], 'Cent-Rest im letzten Anteil');
  ok(g.filter(x => x.ref === 'h').map(x => [x.monat, x.betrag]), [['2026-11', 100]], 'gezahlt: ganzer Betrag im Kaufmonat');
  ok(Kosten.bilanz(v.filter(x => x.monat === '2026-12')), { ausgaben: 483.33, einnahmen: 150, netto: 333.33 });
  const s = Kosten.schnitt(v, '2026-12', 'alle'); ok([s.monate, s.summe, s.schnitt], [3, 450 + 300 + 300 + 33.33, 361.11], 'Eigenanteil Sep–Nov');
  ok(Kosten.schnitt(v, '2026-12', 'alle', 'einnahme').summe, 300);
  ok(Kosten.nachPerson(v.filter(x => x.monat === '2026-11')), [{ person: 'Henning', bezahlt: 450, erhalten: 150 }, { person: 'Lea', bezahlt: 33.33, erhalten: 0 }]);
  const z = Kosten.zusammenfuehren([{ id: 'a', geaendert: 5, betrag: 1 }, { id: 'b', geaendert: 5 }], [], [{ id: 'a', geaendert: 9, betrag: 2 }, { id: 'c', geaendert: 1 }, { id: 'd', geaendert: 1 }], [{ id: 'b', t: 7 }, { id: 'd', t: 3 }]);
  ok([z.liste.map(x => x.id + (x.betrag || '')), z.neu, z.aktualisiert, z.entfernt], [['a2', 'c'], 1, 1, 1], 'neuer gewinnt, Grabsteine greifen');
}
console.log(`ALLE KOSTEN-TESTS V17 OK (${n})`);
