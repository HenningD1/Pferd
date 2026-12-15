// ============================================================
// TAGEBUCH – tägliche Beobachtungen per Auswahlfeldern
// Datenmodell mit festen IDs, damit Werte und Kategorien umsortiert,
// ausgeblendet und um eigene Werte ergänzt werden können.
//   Gruppe (Kategorie) → Feld → Option (Wert)
//   Option.status: normal (Vorauswahl) | auffaellig | neutral (z. B. „nicht beobachtet“) | info (wird nicht bewertet)
// Einträge speichern die Options-ID (b0, b1 … eingebaut; c… eigene) plus Text und Status als Kopie.
// ============================================================
const TB_STANDARD = [
  { id: 'g_befinden', titel: 'Befinden & Fütterung', felder: [
    { id: 'befinden', name: 'Allgemeinbefinden', typ: 'auswahl', optionen: ['munter, aufmerksam', 'ruhig', 'matt, teilnahmslos', 'unruhig, nervös'], neutral: [1] },
    { id: 'fressen', name: 'Fressen', typ: 'auswahl', optionen: ['normal', 'langsamer / weniger', 'frisst nicht', 'mehr als sonst'] },
    { id: 'trinken', name: 'Trinken', typ: 'auswahl', optionen: ['normal', 'weniger', 'mehr', 'nicht beobachtet'], neutral: [3] },
    { id: 'kot', name: 'Kot (Äppel)', typ: 'auswahl', optionen: ['normal geformt', 'weich', 'Durchfall / Kotwasser', 'trocken, fest', 'wenig', 'kein Kot gesehen'] },
    { id: 'urin', name: 'Urin', typ: 'auswahl', optionen: ['normal', 'nicht beobachtet', 'auffällig (Farbe, Menge)'], neutral: [1] }
  ] },
  { id: 'g_bewegung', titel: 'Bewegung', felder: [
    { id: 'gang', name: 'Gangbild', typ: 'auswahl', optionen: ['taktrein', 'leicht unregelmäßig', 'deutlich lahm', 'nicht beurteilt'], neutral: [3], beine: true, grad: true },
    { id: 'liegen', name: 'Liegen / Wälzen', typ: 'auswahl', optionen: ['unauffällig', 'auffällig viel liegen', 'häufiges Wälzen', 'nicht beobachtet'], neutral: [3] },
    { id: 'verhalten', name: 'Verhalten bei der Arbeit', typ: 'auswahl', optionen: ['wie immer', 'unwillig', 'guckig / schreckhaft', 'schnell müde', 'nicht gearbeitet'], neutral: [4] }
  ] },
  { id: 'g_koerper', titel: 'Körper', felder: [
    { id: 'hufe', name: 'Hufe', typ: 'auswahl', optionen: ['unauffällig', 'warm', 'Pulsation fühlbar', 'Eisen locker', 'Eisen verloren', 'Strahlfäule / Geruch'], beine: true },
    { id: 'beine', name: 'Beine', typ: 'auswahl', optionen: ['unauffällig', 'Schwellung / Galle', 'vermehrte Wärme', 'Wunde', 'Mauke'], beine: true },
    { id: 'haut', name: 'Haut & Fell', typ: 'auswahl', optionen: ['unauffällig', 'Wunde / Kratzer', 'Scheuerstelle', 'Schwellung / Beule', 'Ekzem / Juckreiz', 'Druckstelle Sattel / Geschirr'] },
    { id: 'kopf', name: 'Augen, Nase, Atmung', typ: 'auswahl', optionen: ['klar, frei', 'Auge tränt', 'Nasenausfluss', 'Husten', 'Atmung angestrengt'] }
  ] },
  { id: 'g_arbeit', titel: 'Arbeit & Haltung', info: true, felder: [
    { id: 'arbeit', name: 'Arbeit', typ: 'auswahl', optionen: ['Pause', 'Koppel / Paddock', 'Führen / Spaziergang', 'Longe', 'Reiten', 'Fahren', 'Führanlage'] },
    { id: 'dauer', name: 'Dauer', typ: 'auswahl', optionen: ['–', '15 min', '30 min', '45 min', '60 min', '90 min', 'über 90 min'] },
    { id: 'intensitaet', name: 'Intensität', typ: 'auswahl', optionen: ['–', 'leicht', 'mittel', 'anstrengend'] },
    { id: 'haltung', name: 'Haltung heute', typ: 'auswahl', optionen: ['Box', 'Box + Paddock', 'Weide', 'Offenstall'] }
  ] },
  { id: 'g_vital', titel: 'Vitalwerte (optional)', felder: [
    { id: 'temp', name: 'Temperatur', typ: 'zahl', einheit: '°C', regel: 'T1' },
    { id: 'puls', name: 'Puls in Ruhe', typ: 'zahl', einheit: '/min', regel: 'T2' },
    { id: 'atmung', name: 'Atmung in Ruhe', typ: 'zahl', einheit: '/min', regel: 'T3' }
  ] },
  { id: 'g_ereignis', titel: 'Besonderes heute', felder: [
    { id: 'ereignisse', name: 'Ereignisse', typ: 'mehrfach', optionen: ['Hufschmied', 'Tierarzt', 'Entwurmung', 'Impfung', 'Zahnarzt', 'Physio / Osteopath', 'Sattler', 'Medikament', 'Futterumstellung', 'Transport / Turnier'] }
  ] }
];
const TB_BEINE = [['VL', 'vorn links'], ['VR', 'vorn rechts'], ['HL', 'hinten links'], ['HR', 'hinten rechts']];
const TB_STATUS_NAME = { normal: 'unauffällig (Vorauswahl)', auffaellig: 'auffällig', neutral: 'neutral', info: 'nur Info' };

const Tagebuch = {
  // Anpassung: { gruppen:[ids], gruppenAus:[ids], felder:{gid:[fids]}, felderAus:[fids], optionen:{fid:[oids]}, optionenAus:{fid:[oids]}, eigene:{fid:[{id,text,status}]} }
  leereAnpassung() { return { gruppen: [], gruppenAus: [], felder: {}, felderAus: [], optionen: {}, optionenAus: {}, eigene: {} }; },
  ordne(ids, reihenfolge) { const r = (reihenfolge || []).filter(id => ids.includes(id)); for (const id of ids) if (!r.includes(id)) r.push(id); return r; },

  // Vollständiges Modell (mit ausgeblendeten Teilen, markiert), in Anzeige-Reihenfolge
  modell(anp) {
    anp = { ...Tagebuch.leereAnpassung(), ...(anp || {}) };
    const gruppen = Tagebuch.ordne(TB_STANDARD.map(g => g.id), anp.gruppen).map(gid => {
      const g = TB_STANDARD.find(x => x.id === gid);
      const felder = Tagebuch.ordne(g.felder.map(f => f.id), anp.felder[gid]).map(fid => {
        const f = g.felder.find(x => x.id === fid), feld = { ...f, gruppe: gid, aus: anp.felderAus.includes(fid) };
        if (f.typ !== 'zahl') {
          const eingebaut = f.optionen.map((text, i) => ({ id: 'b' + i, text, eigen: false,
            status: g.info || f.typ === 'mehrfach' ? 'info' : i === 0 ? 'normal' : (f.neutral || []).includes(i) ? 'neutral' : 'auffaellig' }));
          const eigene = (anp.eigene[fid] || []).map(o => ({ ...o, eigen: true }));
          const alle = [...eingebaut, ...eigene], aus = anp.optionenAus[fid] || [];
          feld.optionen = Tagebuch.ordne(alle.map(o => o.id), anp.optionen[fid]).map(oid => { const o = alle.find(x => x.id === oid); return { ...o, aus: aus.includes(oid) && oid !== 'b0' }; });
          if (f.typ === 'mehrfach') feld.optionen.forEach(o => { if (o.id === 'b0') o.aus = aus.includes('b0'); });
        }
        return feld;
      });
      return { id: gid, titel: g.titel, info: !!g.info, aus: anp.gruppenAus.includes(gid), felder };
    });
    return gruppen;
  },
  alleFelder(modell) { return modell.flatMap(g => g.felder.map(f => ({ ...f, info: g.info }))); },

  leer(datum, pferd, modell) {
    const e = { id: 't' + Date.now(), datum, pferd, werte: {}, texte: {}, stati: {}, beine: {}, grad: {}, vital: {}, ereignisse: [], details: {}, notiz: '' };
    for (const f of Tagebuch.alleFelder(modell)) if (f.typ === 'auswahl') e.werte[f.id] = 'b0';
    return e;
  },
  // Alte Einträge (Index statt ID) umstellen
  migriere(e) {
    e.werte = e.werte || {}; e.texte = e.texte || {}; e.stati = e.stati || {}; e.beine = e.beine || {}; e.grad = e.grad || {}; e.vital = e.vital || {}; e.ereignisse = e.ereignisse || []; e.details = e.details || {};
    for (const k of Object.keys(e.werte)) if (typeof e.werte[k] === 'number') e.werte[k] = 'b' + e.werte[k];
    return e;
  },
  option(feld, oid) { return feld.optionen?.find(o => o.id === oid); },
  // Text und Status der gewählten Option (auch wenn sie inzwischen ausgeblendet oder gelöscht ist)
  wahl(e, feld) {
    const oid = e.werte[feld.id] ?? 'b0', o = Tagebuch.option(feld, oid);
    return { id: oid, text: o?.text ?? e.texte?.[feld.id] ?? '?', status: o?.status ?? e.stati?.[feld.id] ?? 'auffaellig' };
  },
  befunde(e, RW, modell) {
    const out = [], R = Object.fromEntries(RW.regeln.map(r => [r.id, r.parameter]));
    for (const f of Tagebuch.alleFelder(modell)) {
      if (f.typ === 'auswahl') {
        const w = Tagebuch.wahl(e, f); if (w.status !== 'auffaellig') continue;
        const beine = (e.beine?.[f.id] || []).join(', '), grad = e.grad?.[f.id];
        out.push(`${f.name}: ${w.text}${beine ? ' (' + beine + ')' : ''}${grad ? ', Grad ' + grad : ''}`);
      } else if (f.typ === 'zahl') {
        const x = e.vital?.[f.id], p = R[f.regel]; if (!Number.isFinite(x) || !p) continue;
        if (x < p.min || x > p.max) out.push(`${f.name} ${String(x).replace('.', ',')} ${f.einheit} (Normal ${String(p.min).replace('.', ',')}–${String(p.max).replace('.', ',')})`);
      }
    }
    return out;
  }
};

// ------------------------------------------------------------
// Kontextmenüs zu den Ereignissen („Besonderes heute“)
// Feldtypen: liste = Freitext mit Vorschlägen (Vorwahl + früher Eingetragenes; pool = gemeinsamer Vorrat),
// auswahl = feste Liste, mehrfach = Chips, datum, text = längerer Freitext.
// ------------------------------------------------------------
const TB_EREIGNIS_DETAILS = {
  'Hufschmied': [
    { id: 'wer', name: 'Hufschmied', typ: 'liste', pool: 'hufschmied', platz: 'Name' },
    { id: 'arbeit', name: 'Arbeit', typ: 'mehrfach', optionen: ['Ausschneiden (barhuf)', 'Beschlag vorne', 'Beschlag rundum', 'Eisen neu aufgenagelt', 'Orthopädischer Beschlag', 'Klebebeschlag', 'Hufschuhe angepasst'] },
    { id: 'befund', name: 'Befund / Hinweis', typ: 'text', platz: 'z. B. Strahl ausgeschnitten, Zehe gekürzt' },
    { id: 'naechster', name: 'Nächster Termin', typ: 'datum' }
  ],
  'Tierarzt': [
    { id: 'wer', name: 'Tierarzt / Praxis', typ: 'liste', pool: 'tierarzt', platz: 'Name oder Praxis' },
    { id: 'anlass', name: 'Anlass', typ: 'auswahl', optionen: ['Routinekontrolle', 'Lahmheit', 'Kolik', 'Verletzung / Wunde', 'Atemwege', 'Haut', 'Augen', 'Fieber', 'Ankaufsuntersuchung', 'Nachkontrolle', 'Notfall'] },
    { id: 'befund', name: 'Diagnose / Befund', typ: 'text' },
    { id: 'behandlung', name: 'Behandlung', typ: 'text', platz: 'z. B. Röntgen, Spritze, Verband' },
    { id: 'kontrolle', name: 'Kontrolltermin', typ: 'datum' }
  ],
  'Entwurmung': [
    { id: 'mittel', name: 'Wirkstoff / Präparat', typ: 'liste', pool: 'wurmmittel', vorwahl: ['Ivermectin', 'Moxidectin', 'Pyrantel', 'Ivermectin + Praziquantel', 'Moxidectin + Praziquantel', 'Fenbendazol'] },
    { id: 'kotprobe', name: 'Kotprobe vorher', typ: 'auswahl', optionen: ['keine', 'negativ', 'positiv – Strongyliden', 'positiv – Spulwürmer', 'positiv – Bandwürmer'] },
    { id: 'epg', name: 'Eier pro Gramm (EpG)', typ: 'zahl' },
    { id: 'naechste', name: 'Nächste Kotprobe', typ: 'datum' }
  ],
  'Impfung': [
    { id: 'gegen', name: 'Geimpft gegen', typ: 'mehrfach', optionen: ['Influenza', 'Tetanus', 'Herpes (EHV-1/4)', 'Tollwut', 'West-Nil-Virus', 'Druse'] },
    { id: 'art', name: 'Art', typ: 'auswahl', optionen: ['Wiederholungsimpfung', 'Grundimmunisierung – 1.', 'Grundimmunisierung – 2.', 'Grundimmunisierung – 3.'] },
    { id: 'impfstoff', name: 'Impfstoff', typ: 'liste', pool: 'impfstoff', platz: 'Name laut Impfpass' },
    { id: 'wer', name: 'Tierarzt', typ: 'liste', pool: 'tierarzt' },
    { id: 'naechste', name: 'Nächste Impfung', typ: 'datum' }
  ],
  'Zahnarzt': [
    { id: 'wer', name: 'Behandler', typ: 'liste', pool: 'zahnarzt' },
    { id: 'massnahme', name: 'Maßnahme', typ: 'mehrfach', optionen: ['Kontrolle', 'Haken / Kanten geraspelt', 'Wolfszahn entfernt', 'Zahn gezogen', 'Röntgen'] },
    { id: 'sediert', name: 'Sediert', typ: 'auswahl', optionen: ['nein', 'ja'] },
    { id: 'befund', name: 'Befund', typ: 'text' },
    { id: 'naechste', name: 'Nächste Kontrolle', typ: 'datum' }
  ],
  'Physio / Osteopath': [
    { id: 'wer', name: 'Behandler', typ: 'liste', pool: 'therapeut' },
    { id: 'art', name: 'Behandlung', typ: 'mehrfach', optionen: ['Physiotherapie', 'Osteopathie', 'Chiropraktik', 'Massage', 'Akupunktur', 'Lasertherapie', 'Kinesio-Tape'] },
    { id: 'region', name: 'Behandelte Region', typ: 'mehrfach', optionen: ['Genick', 'Hals', 'Widerrist', 'Rücken', 'Lende / ISG', 'Becken', 'Schulter', 'Vorderbeine', 'Hinterbeine'] },
    { id: 'befund', name: 'Befund / Trainingsempfehlung', typ: 'text' },
    { id: 'naechster', name: 'Nächster Termin', typ: 'datum' }
  ],
  'Sattler': [
    { id: 'wer', name: 'Sattler', typ: 'liste', pool: 'sattler' },
    { id: 'massnahme', name: 'Maßnahme', typ: 'mehrfach', optionen: ['Sattelkontrolle', 'Polster angepasst', 'Kammer geändert', 'Neuer Sattel', 'Probesattel', 'Unterlage geändert'] },
    { id: 'sattel', name: 'Sattel', typ: 'liste', pool: 'sattel' },
    { id: 'befund', name: 'Befund', typ: 'text' },
    { id: 'naechste', name: 'Nächste Kontrolle', typ: 'datum' }
  ],
  'Medikament': [
    { id: 'mittel', name: 'Medikament / Wirkstoff', typ: 'liste', pool: 'medikament', vorwahl: ['Phenylbutazon', 'Meloxicam', 'Flunixin', 'Metamizol', 'Butylscopolamin', 'Omeprazol', 'Dexamethason', 'Prednisolon', 'Antibiotikum', 'Wundsalbe', 'Augensalbe', 'Hufsalbe / Huföl'] },
    { id: 'dosis', name: 'Dosis', typ: 'text', platz: 'z. B. 10 ml, 2× täglich' },
    { id: 'gabe', name: 'Gabe', typ: 'auswahl', optionen: ['oral (Futter / Paste)', 'Spritze i.v.', 'Spritze i.m.', 'äußerlich', 'ins Auge', 'Inhalation'] },
    { id: 'bis', name: 'Gabe bis', typ: 'datum' },
    { id: 'wer', name: 'Verordnet von', typ: 'liste', pool: 'tierarzt' },
    { id: 'karenz', name: 'Karenz bis (Turnier)', typ: 'datum', hinweis: 'Frist laut Tierarzt / Regelwerk eintragen' }
  ],
  'Futterumstellung': [
    { id: 'bereich', name: 'Bereich', typ: 'auswahl', optionen: ['Raufutter (Heu / Heulage)', 'Kraftfutter', 'Mineralfutter', 'Zusatzfutter', 'Anweiden / Weidegang', 'Einstreu'] },
    { id: 'futter', name: 'Neues Futter', typ: 'liste', pool: 'futter' },
    { id: 'menge', name: 'Menge', typ: 'text', platz: 'z. B. 1 kg pro Tag' },
    { id: 'umstellung', name: 'Umstellung', typ: 'auswahl', optionen: ['schrittweise', 'sofort'] },
    { id: 'grund', name: 'Grund', typ: 'text' }
  ],
  'Transport / Turnier': [
    { id: 'art', name: 'Art', typ: 'auswahl', optionen: ['Turnier', 'Lehrgang', 'Ausritt mit Transport', 'Klinik', 'Stallwechsel'] },
    { id: 'ort', name: 'Ort', typ: 'liste', pool: 'ort' },
    { id: 'fahrt', name: 'Fahrtdauer', typ: 'text', platz: 'z. B. 1,5 h' },
    { id: 'verladen', name: 'Verladen', typ: 'auswahl', optionen: ['problemlos', 'zögerlich', 'schwierig'] },
    { id: 'ergebnis', name: 'Ergebnis / Notiz', typ: 'text' }
  ]
};
const TB_DETAILS_EIGEN = [
  { id: 'wer', name: 'Durchgeführt von', typ: 'liste', pool: 'person' },
  { id: 'details', name: 'Details', typ: 'text' }
];
// Jedes Ereignis bekommt ein Kostenfeld; die Beträge erscheinen automatisch im Kostenrechner
const TB_KOSTENFELD = { id: 'kosten', name: 'Kosten (€)', typ: 'betrag', platz: 'z. B. 85,00' };
for (const liste of [...Object.values(TB_EREIGNIS_DETAILS), TB_DETAILS_EIGEN]) liste.push(TB_KOSTENFELD);
Tagebuch.detailFelder = (ev) => TB_EREIGNIS_DETAILS[ev] || TB_DETAILS_EIGEN;
Tagebuch.detailText = (e, ev) => {
  const d = (e.details || {})[ev] || {};
  return Tagebuch.detailFelder(ev).map(f => { let v = d[f.id]; if (Array.isArray(v)) v = v.join(', '); if (v == null || v === '') return '';
    if (f.typ === 'datum') v = new Date(v + 'T12:00').toLocaleDateString('de-DE'); if (f.typ === 'betrag') return `${v} €`; return (f.typ === 'liste' && f.id !== 'wer') || f.id === 'wer' ? v : `${f.name}: ${v}`; }).filter(Boolean).join(', ');
};
// Vorschläge für ein Listenfeld: Vorwahl + alles, was früher in Feldern mit demselben Vorrat eingetragen wurde
Tagebuch.vorschlaege = (eintraege, feld) => {
  const pool = feld.pool, gesehen = new Map();
  for (const e of eintraege) for (const [ev, d] of Object.entries(e.details || {})) for (const f of Tagebuch.detailFelder(ev))
    if (f.typ === 'liste' && f.pool === pool && typeof d[f.id] === 'string' && d[f.id].trim()) { const v = d[f.id].trim(); gesehen.set(v, (gesehen.get(v) || 0) + 1); }
  const frueher = [...gesehen.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
  return [...new Set([...frueher, ...(feld.vorwahl || [])])];
};
