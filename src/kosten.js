// ============================================================
// Kosten: Ausgaben und Einnahmen je Pferd, Eigenanteil, Durchschnitt pro Monat
// Reine Rechenlogik (ohne DOM), damit sie in Node getestet werden kann.
// Quellen der Posten: manuell erfasst, monatlich wiederkehrend (z. B. Stallmiete),
// auf mehrere Monate verteilte Anschaffungen und Kostenfelder der Ereignis-Menüs im Tagebuch.
// Vorzeichen: Ausgaben zählen positiv, Einnahmen negativ → Summe = Eigenanteil („netto“).
// ============================================================
const KOSTEN_KATEGORIEN = ['Stall / Pension', 'Futter & Zusätze', 'Einstreu', 'Tierarzt & Impfung', 'Hufschmied', 'Medikamente & Wurmkur',
  'Zahnarzt', 'Physio / Osteopath', 'Sattler & Ausrüstung', 'Versicherung', 'Unterricht / Training', 'Turnier & Transport', 'Sonstiges'];
const EINNAHME_KATEGORIEN = ['Reitbeteiligung', 'Unterricht / Beritt', 'Turnier-Preisgeld', 'Deckgeld', 'Verkauf', 'Sonstige Einnahme'];
// Ereignis im Tagebuch → Kostenkategorie (eigene Ereignisse → Sonstiges)
const KOSTEN_AUS_EREIGNIS = {
  'Hufschmied': 'Hufschmied', 'Tierarzt': 'Tierarzt & Impfung', 'Impfung': 'Tierarzt & Impfung', 'Entwurmung': 'Medikamente & Wurmkur',
  'Medikament': 'Medikamente & Wurmkur', 'Zahnarzt': 'Zahnarzt', 'Physio / Osteopath': 'Physio / Osteopath', 'Sattler': 'Sattler & Ausrüstung',
  'Futterumstellung': 'Futter & Zusätze', 'Transport / Turnier': 'Turnier & Transport'
};
const MONATE_KURZ = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const MONATE_LANG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const rund2 = (v) => Math.round(v * 100) / 100;

const Kosten = {
  // „1.234,50 €“, „45,5“, „45.50“ → Zahl; leer/ungültig → NaN
  betrag(text) {
    if (typeof text === 'number') return text;
    let s = String(text ?? '').replace(/[€\s]/g, '').trim(); if (!s) return NaN;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');          // „1.200“ = tausend­zweihundert
    const v = Number(s); return Number.isFinite(v) ? rund2(v) : NaN;
  },
  monat: (datum) => String(datum).slice(0, 7),                                   // „2026-12-15“ → „2026-12“
  plusMonate(m, n) { const [j, mo] = m.split('-').map(Number), t = j * 12 + (mo - 1) + n; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; },
  abstand(a, b) { const [ja, ma] = a.split('-').map(Number), [jb, mb] = b.split('-').map(Number); return (jb * 12 + mb) - (ja * 12 + ma); },
  name(m, lang = true) { const [j, mo] = m.split('-').map(Number); return `${(lang ? MONATE_LANG : MONATE_KURZ)[mo - 1]} ${j}`; },
  tageImMonat(m) { const [j, mo] = m.split('-').map(Number); return new Date(j, mo, 0).getDate(); },
  tagIn(m, tag) { return `${m}-${String(Math.min(tag, Kosten.tageImMonat(m))).padStart(2, '0')}`; },

  // Alle Posten bis einschließlich bisMonat.
  // modus 'verteilt': Anschaffungen mit verteilen = n erscheinen als n gleiche Monatsanteile (Cent-Rest im letzten Anteil).
  // modus 'gezahlt': jede Zahlung im Monat, in dem sie bezahlt wurde.
  posten(eintraege, tagebuch, bisMonat, modus = 'verteilt') {
    const p = [];
    for (const a of eintraege || []) {
      const betrag = Kosten.betrag(a.betrag); if (!Number.isFinite(betrag)) continue;
      const art = a.art === 'einnahme' ? 'einnahme' : 'ausgabe', vz = art === 'einnahme' ? -1 : 1, start = Kosten.monat(a.datum), tag = Number(String(a.datum).slice(8, 10)) || 1;
      const basis = { ...a, art, gesamt: betrag };
      if (a.monatlich) {
        const ende = a.bis && a.bis < bisMonat ? a.bis : bisMonat;
        for (let m = start, i = 0; m <= ende && i < 600; m = Kosten.plusMonate(m, 1), i++)
          p.push({ ...basis, betrag, wert: vz * betrag, id: `${a.id}@${m}`, datum: Kosten.tagIn(m, tag), monat: m, quelle: 'monatlich', ref: a.id });
        continue;
      }
      const n = Math.max(1, Math.min(120, Math.round(Number(a.verteilen) || 1)));
      if (n === 1 || modus === 'gezahlt') { p.push({ ...basis, betrag, wert: vz * betrag, monat: start, quelle: n > 1 ? 'anschaffung' : 'manuell', ref: a.id, anteile: n }); continue; }
      const teil = Math.floor(betrag / n * 100) / 100;
      for (let i = 0; i < n; i++) {
        const m = Kosten.plusMonate(start, i); if (m > bisMonat) break;
        const b = i === n - 1 ? rund2(betrag - teil * (n - 1)) : teil;
        p.push({ ...basis, betrag: b, wert: vz * b, id: `${a.id}#${i + 1}`, datum: i ? Kosten.tagIn(m, 1) : a.datum, monat: m, quelle: 'verteilt', ref: a.id, anteil: i + 1, anteile: n });
      }
    }
    for (const e of tagebuch || []) for (const [ev, d] of Object.entries(e.details || {})) {
      const betrag = Kosten.betrag(d?.kosten); if (!Number.isFinite(betrag) || betrag === 0 || !(e.ereignisse || []).includes(ev)) continue;
      const wer = typeof d.wer === 'string' && d.wer.trim() ? d.wer.trim() : '';
      p.push({ id: `tb:${e.pferd}|${e.datum}|${ev}`, art: 'ausgabe', datum: e.datum, monat: Kosten.monat(e.datum), pferd: e.pferd, kategorie: KOSTEN_AUS_EREIGNIS[ev] || 'Sonstiges',
        betrag, wert: betrag, gesamt: betrag, notiz: [ev, wer].filter(Boolean).join(' · '), quelle: 'tagebuch', ref: `${e.pferd}|${e.datum}` });
    }
    return p.sort((a, b) => a.datum.localeCompare(b.datum) || a.kategorie.localeCompare(b.kategorie, 'de'));
  },
  filter: (posten, pferd) => pferd ? posten.filter(x => x.pferd === pferd) : posten,
  summe: (liste) => rund2(liste.reduce((s, x) => s + x.betrag, 0)),
  // Ausgaben, Einnahmen und Eigenanteil (= Ausgaben − Einnahmen) einer Liste
  bilanz(liste) {
    const aus = rund2(liste.filter(x => x.art !== 'einnahme').reduce((s, x) => s + x.betrag, 0)), ein = rund2(liste.filter(x => x.art === 'einnahme').reduce((s, x) => s + x.betrag, 0));
    return { ausgaben: aus, einnahmen: ein, netto: rund2(aus - ein) };
  },
  proMonat(posten, art) { const m = new Map(); for (const x of posten) if (!art || x.art === art) m.set(x.monat, rund2((m.get(x.monat) || 0) + (art ? x.betrag : x.wert))); return m; },
  nachKategorie(liste) {
    const m = new Map(); for (const x of liste) m.set(x.kategorie, (m.get(x.kategorie) || 0) + x.betrag);
    const ges = Kosten.summe(liste); return [...m.entries()].map(([k, v]) => ({ kategorie: k, betrag: rund2(v), anteil: ges ? v / ges : 0 })).sort((a, b) => b.betrag - a.betrag);
  },
  // Wer hat wie viel bezahlt bzw. erhalten (nur Posten mit Namen)
  nachPerson(liste) {
    const m = new Map(); for (const x of liste) { if (!x.person) continue; const z = m.get(x.person) || { person: x.person, bezahlt: 0, erhalten: 0 };
      if (x.art === 'einnahme') z.erhalten = rund2(z.erhalten + x.betrag); else z.bezahlt = rund2(z.bezahlt + x.betrag); m.set(x.person, z); }
    return [...m.values()].sort((a, b) => b.bezahlt - a.bezahlt);
  },
  // Durchschnitt pro Monat = Summe ÷ Anzahl Monate im Zeitraum (Monate ohne Posten zählen mit 0 €).
  // Summe über x.wert, also Eigenanteil (Ausgaben − Einnahmen); mit art nur Ausgaben bzw. nur Einnahmen.
  // Gezählt werden nur abgeschlossene Monate vor dem laufenden Monat, frühestens ab dem ersten Monat mit Posten.
  // Gibt es noch keinen abgeschlossenen Monat, wird der laufende Monat genommen (und so gekennzeichnet).
  schnitt(posten, laufend, zeitraum, art) {
    const wert = (l) => rund2(l.reduce((s, x) => s + (art ? (x.art === art ? x.betrag : 0) : x.wert), 0));
    const vorher = posten.filter(x => x.monat < laufend);
    if (!vorher.length) {
      const jetzt = posten.filter(x => x.monat === laufend), s = wert(jetzt);
      return { schnitt: s, summe: s, monate: jetzt.length ? 1 : 0, von: laufend, bis: laufend, nurLaufend: true };
    }
    const bis = Kosten.plusMonate(laufend, -1), erster = vorher.reduce((m, x) => x.monat < m ? x.monat : m, vorher[0].monat);
    let von = zeitraum === 'alle' ? erster : Kosten.plusMonate(laufend, -Number(zeitraum)); if (von < erster) von = erster;
    const monate = Kosten.abstand(von, bis) + 1, summe = wert(vorher.filter(x => x.monat >= von && x.monat <= bis));
    return { schnitt: rund2(summe / monate), summe, monate, von, bis, nurLaufend: false };
  },
  // Abgleich zweier Geräte: Einträge über id, neuere Änderung gewinnt; Löschungen als Grabsteine {id, t}
  zusammenfuehren(lokal, geloeschtLokal, fremd, geloeschtFremd) {
    const liste = [...lokal], grab = new Map((geloeschtLokal || []).map(g => [g.id, g.t])); let neu = 0, aktualisiert = 0, entfernt = 0;
    for (const g of geloeschtFremd || []) {
      if ((grab.get(g.id) || 0) < g.t) grab.set(g.id, g.t);
      const i = liste.findIndex(a => a.id === g.id); if (i >= 0 && (liste[i].geaendert || 0) <= g.t) { liste.splice(i, 1); entfernt++; }
    }
    for (const a of fremd || []) {
      if (!a?.id || (grab.get(a.id) || 0) >= (a.geaendert || 0)) continue;
      const i = liste.findIndex(x => x.id === a.id);
      if (i < 0) { liste.push(a); neu++; } else if ((a.geaendert || 0) > (liste[i].geaendert || 0)) { liste[i] = a; aktualisiert++; }
    }
    return { liste, geloescht: [...grab.entries()].map(([id, t]) => ({ id, t })), neu, aktualisiert, entfernt };
  },
  csv(posten) {
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const quelle = { manuell: 'erfasst', monatlich: 'monatlich wiederkehrend', verteilt: 'Anschaffung (Monatsanteil)', anschaffung: 'Anschaffung', tagebuch: 'Tagebuch' };
    return ['Datum;Monat;Pferd;Art;Kategorie;Betrag (EUR);Bezahlt/erhalten von;Notiz;Quelle', ...posten.map(x => [x.datum, x.monat, x.pferd, x.art === 'einnahme' ? 'Einnahme' : 'Ausgabe', x.kategorie,
      String(x.betrag.toFixed(2)).replace('.', ','), x.person || '', x.notiz || '', quelle[x.quelle] + (x.anteil ? ` ${x.anteil}/${x.anteile}` : '')].map(q).join(';'))].join('\n');
  }
};
if (typeof module !== 'undefined') module.exports = { Kosten, KOSTEN_KATEGORIEN, EINNAHME_KATEGORIEN, KOSTEN_AUS_EREIGNIS };
