// ============================================================
// Kosten: Ausgaben je Pferd, Monatssumme, Durchschnitt pro Monat
// Reine Rechenlogik (ohne DOM), damit sie in Node getestet werden kann.
// Quellen der Posten: manuell erfasst, monatlich wiederkehrend (z. B. Stallmiete)
// und Kostenfelder in den Ereignis-Menüs des Tagebuchs.
// ============================================================
const KOSTEN_KATEGORIEN = ['Stall / Pension', 'Futter & Zusätze', 'Einstreu', 'Tierarzt & Impfung', 'Hufschmied', 'Medikamente & Wurmkur',
  'Zahnarzt', 'Physio / Osteopath', 'Sattler & Ausrüstung', 'Versicherung', 'Unterricht / Training', 'Turnier & Transport', 'Sonstiges'];
// Ereignis im Tagebuch → Kostenkategorie (eigene Ereignisse → Sonstiges)
const KOSTEN_AUS_EREIGNIS = {
  'Hufschmied': 'Hufschmied', 'Tierarzt': 'Tierarzt & Impfung', 'Impfung': 'Tierarzt & Impfung', 'Entwurmung': 'Medikamente & Wurmkur',
  'Medikament': 'Medikamente & Wurmkur', 'Zahnarzt': 'Zahnarzt', 'Physio / Osteopath': 'Physio / Osteopath', 'Sattler': 'Sattler & Ausrüstung',
  'Futterumstellung': 'Futter & Zusätze', 'Transport / Turnier': 'Turnier & Transport'
};
const MONATE_KURZ = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const MONATE_LANG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

const Kosten = {
  // „1.234,50 €“, „45,5“, „45.50“ → Zahl; leer/ungültig → NaN
  betrag(text) {
    if (typeof text === 'number') return text;
    let s = String(text ?? '').replace(/[€\s]/g, '').trim(); if (!s) return NaN;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');          // „1.200“ = tausend­zweihundert
    const v = Number(s); return Number.isFinite(v) ? Math.round(v * 100) / 100 : NaN;
  },
  monat: (datum) => String(datum).slice(0, 7),                                   // „2026-12-15“ → „2026-12“
  plusMonate(m, n) { const [j, mo] = m.split('-').map(Number), t = j * 12 + (mo - 1) + n; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; },
  abstand(a, b) { const [ja, ma] = a.split('-').map(Number), [jb, mb] = b.split('-').map(Number); return (jb * 12 + mb) - (ja * 12 + ma); },
  name(m, lang = true) { const [j, mo] = m.split('-').map(Number); return `${(lang ? MONATE_LANG : MONATE_KURZ)[mo - 1]} ${j}`; },
  tageImMonat(m) { const [j, mo] = m.split('-').map(Number); return new Date(j, mo, 0).getDate(); },

  // Alle Posten bis einschließlich bisMonat: wiederkehrende Ausgaben werden je Monat aufgefächert
  posten(ausgaben, tagebuch, bisMonat) {
    const p = [];
    for (const a of ausgaben || []) {
      const betrag = Kosten.betrag(a.betrag); if (!Number.isFinite(betrag)) continue;
      if (!a.monatlich) { p.push({ ...a, betrag, monat: Kosten.monat(a.datum), quelle: 'manuell', ref: a.id }); continue; }
      const start = Kosten.monat(a.datum), ende = a.bis && a.bis < bisMonat ? a.bis : bisMonat, tag = Number(a.datum.slice(8, 10)) || 1;
      for (let m = start, i = 0; m <= ende && i < 600; m = Kosten.plusMonate(m, 1), i++)
        p.push({ ...a, betrag, id: `${a.id}@${m}`, datum: `${m}-${String(Math.min(tag, Kosten.tageImMonat(m))).padStart(2, '0')}`, monat: m, quelle: 'monatlich', ref: a.id });
    }
    for (const e of tagebuch || []) for (const [ev, d] of Object.entries(e.details || {})) {
      const betrag = Kosten.betrag(d?.kosten); if (!Number.isFinite(betrag) || betrag === 0 || !(e.ereignisse || []).includes(ev)) continue;
      const wer = typeof d.wer === 'string' && d.wer.trim() ? d.wer.trim() : '';
      p.push({ id: `tb:${e.pferd}|${e.datum}|${ev}`, datum: e.datum, monat: Kosten.monat(e.datum), pferd: e.pferd, kategorie: KOSTEN_AUS_EREIGNIS[ev] || 'Sonstiges',
        betrag, notiz: [ev, wer].filter(Boolean).join(' · '), quelle: 'tagebuch', ref: `${e.pferd}|${e.datum}` });
    }
    return p.sort((a, b) => a.datum.localeCompare(b.datum) || a.kategorie.localeCompare(b.kategorie, 'de'));
  },
  filter: (posten, pferd) => pferd ? posten.filter(x => x.pferd === pferd) : posten,
  summe: (liste) => Math.round(liste.reduce((s, x) => s + x.betrag, 0) * 100) / 100,
  proMonat(posten) { const m = new Map(); for (const x of posten) m.set(x.monat, (m.get(x.monat) || 0) + x.betrag); return m; },
  nachKategorie(liste) {
    const m = new Map(); for (const x of liste) m.set(x.kategorie, (m.get(x.kategorie) || 0) + x.betrag);
    const ges = Kosten.summe(liste); return [...m.entries()].map(([k, v]) => ({ kategorie: k, betrag: Math.round(v * 100) / 100, anteil: ges ? v / ges : 0 })).sort((a, b) => b.betrag - a.betrag);
  },
  // Durchschnitt pro Monat = Summe ÷ Anzahl Monate im Zeitraum (Monate ohne Ausgaben zählen mit 0 €).
  // Gezählt werden nur abgeschlossene Monate vor dem laufenden Monat, frühestens ab dem ersten Monat mit Ausgaben.
  // Gibt es noch keinen abgeschlossenen Monat, wird der laufende Monat genommen (und so gekennzeichnet).
  schnitt(posten, laufend, zeitraum) {
    const vorher = posten.filter(x => x.monat < laufend);
    if (!vorher.length) {
      const jetzt = posten.filter(x => x.monat === laufend), s = Kosten.summe(jetzt);
      return { schnitt: s, summe: s, monate: jetzt.length ? 1 : 0, von: laufend, bis: laufend, nurLaufend: true };
    }
    const bis = Kosten.plusMonate(laufend, -1), erster = vorher.reduce((m, x) => x.monat < m ? x.monat : m, vorher[0].monat);
    let von = zeitraum === 'alle' ? erster : Kosten.plusMonate(laufend, -Number(zeitraum)); if (von < erster) von = erster;
    const monate = Kosten.abstand(von, bis) + 1, summe = Kosten.summe(vorher.filter(x => x.monat >= von && x.monat <= bis));
    return { schnitt: Math.round(summe / monate * 100) / 100, summe, monate, von, bis, nurLaufend: false };
  },
  csv(posten) {
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    return ['Datum;Monat;Pferd;Kategorie;Betrag (EUR);Notiz;Quelle', ...posten.map(x => [x.datum, x.monat, x.pferd, x.kategorie, String(x.betrag.toFixed(2)).replace('.', ','), x.notiz || '',
      { manuell: 'erfasst', monatlich: 'monatlich wiederkehrend', tagebuch: 'Tagebuch' }[x.quelle]].map(q).join(';'))].join('\n');
  }
};
if (typeof module !== 'undefined') module.exports = { Kosten, KOSTEN_KATEGORIEN, KOSTEN_AUS_EREIGNIS };
