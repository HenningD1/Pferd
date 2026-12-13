// ============================================================
// BOX-LOGIK – reiner Zustandsautomat (ohne Kamera, testbar)
// Eingang je Takt: erkannter Pferde-Rahmen, Bewegung, Zeit.
// Ausgang: Zustand (stehen/liegen/fressen/unsichtbar), Ereignisse, Alarme.
// ============================================================
class BoxLogik {
  constructor(RW, kalib) {
    this.setRegeln(RW);
    this.kalib = kalib || { proben: [], zone: null };   // proben: [{unten, hoehe}] beim Stehen; zone: [x0,y0,x1,y1] normiert
    this.zustand = 'unsichtbar'; this.seit = null;
    this.kandidat = null; this.kandidatSeit = null;
    this.segmente = [];          // {z, start, ende}
    this.ereignisse = [];        // {typ, t, text}
    this.hinlegen = []; this.unruhe = [];
    this.unruheSeit = null; this.unruheGemeldet = false;
    this.letzterAlarm = {}; this.letztesFressen = null; this.startZeit = null;
    this.hoehenVerlauf = [];
  }
  setRegeln(RW) { this.R = Object.fromEntries(RW.regeln.map(r => [r.id, r.parameter])); }

  // Erwartete Stehhöhe an der Bildposition (Unterkante) – lineares Modell aus Kalibrierproben
  erwarteteHoehe(unten) {
    const p = this.kalib.proben;
    if (p.length >= 10) {
      const r = Sig.regression(p.map(q => q.unten), p.map(q => q.hoehe));
      const spanne = Math.max(...p.map(q => q.unten)) - Math.min(...p.map(q => q.unten));
      if (spanne > 0.08 && r.b > 0) return r.a + r.b * unten;
      return Sig.median(p.map(q => q.hoehe));
    }
    // Ohne Kalibrierung: 90-%-Wert der bisher gesehenen Höhen
    const h = this.hoehenVerlauf; if (h.length < 20) return NaN;
    const s = [...h].sort((a, b) => a - b); return s[Math.floor(s.length * 0.9)];
  }
  kalibriert() { return this.kalib.proben.length >= 10; }
  kalibrierProbe(box) { if (box) this.kalib.proben.push({ unten: box.y + box.h, hoehe: box.h }); if (this.kalib.proben.length > 600) this.kalib.proben.shift(); }

  // Rohzustand eines einzelnen Takts
  rohZustand(m) {
    if (!m.box) return { z: 'unsichtbar', anteil: NaN };
    const b = m.box; this.hoehenVerlauf.push(b.h); if (this.hoehenVerlauf.length > 3000) this.hoehenVerlauf.shift();
    const erw = this.erwarteteHoehe(b.y + b.h), anteil = b.h / erw;
    if (Number.isFinite(anteil) && anteil < this.R.B0.hoehen_anteil) return { z: 'liegen', anteil };
    const zo = this.kalib.zone;
    if (zo) {
      const ix = Math.max(0, Math.min(b.x + b.w, zo[2]) - Math.max(b.x, zo[0])), iy = Math.max(0, Math.min(b.y + b.h, zo[3]) - Math.max(b.y, zo[1]));
      const ueb = (ix * iy) / ((zo[2] - zo[0]) * (zo[3] - zo[1]));
      if (ueb >= this.R.B0b.ueberdeckung && (m.bewegungZone ?? 0) >= 0.015) return { z: 'fressen', anteil };
    }
    return { z: 'stehen', anteil };
  }

  // Ein Takt; t in ms. Gibt {zustand, anteil, neueEreignisse, alarme}
  takt(t, m) {
    if (this.startZeit == null) this.startZeit = t;
    const neu = [], alarme = [];
    const roh = this.rohZustand(m);
    // Entprellen: neuer Zustand muss eine Haltezeit überdauern
    const halte = (roh.z === 'fressen' ? this.R.B0b.haltezeit_s : this.R.B0.haltezeit_s) * 1000;
    if (this.seit == null) { this.zustand = roh.z; this.seit = t; this.segmente.push({ z: roh.z, start: t, ende: t }); }
    if (roh.z !== this.zustand) {
      if (this.kandidat !== roh.z) { this.kandidat = roh.z; this.kandidatSeit = t; }
      else if (t - this.kandidatSeit >= halte) {
        const alt = this.zustand; this.zustand = roh.z; this.seit = this.kandidatSeit;
        const seg = this.segmente[this.segmente.length - 1]; seg.ende = this.kandidatSeit;
        this.segmente.push({ z: roh.z, start: this.kandidatSeit, ende: t });
        if (roh.z === 'liegen' && alt !== 'unsichtbar') { this.hinlegen.push(this.kandidatSeit); neu.push({ typ: 'hinlegen', t: this.kandidatSeit, text: 'Pferd hat sich hingelegt' }); }
        if (alt === 'liegen' && roh.z !== 'unsichtbar') neu.push({ typ: 'aufstehen', t: this.kandidatSeit, text: 'Pferd ist aufgestanden' });
        this.kandidat = null; this.unruheSeit = null; this.unruheGemeldet = false;
      }
    } else this.kandidat = null;
    this.segmente[this.segmente.length - 1].ende = t;
    if (this.zustand === 'fressen') this.letztesFressen = t;

    // Unruhe im Liegen
    if (this.zustand === 'liegen' && (m.bewegung ?? 0) >= this.R.B3.bewegung) {
      if (this.unruheSeit == null) this.unruheSeit = t;
      if (!this.unruheGemeldet && t - this.unruheSeit >= this.R.B3.dauer_s * 1000) { this.unruheGemeldet = true; this.unruhe.push(t); neu.push({ typ: 'unruhe', t, text: 'Starke Bewegung im Liegen (Wälzen?)' }); }
    } else { this.unruheSeit = null; this.unruheGemeldet = false; }

    // Alarmregeln
    const pause = this.R.B7.pause_min * 60000;
    const alarm = (id, stufe, titel, text) => { if (this.letzterAlarm[id] && t - this.letzterAlarm[id] < pause) return; this.letzterAlarm[id] = t; alarme.push({ regel: id, stufe, titel, text, t }); };
    if (this.zustand === 'liegen' && t - this.seit > this.R.B1.max_min * 60000) alarm('B1', 'alarm', 'Langes Liegen', `Das Pferd liegt seit ${Math.round((t - this.seit) / 60000)} min am Stück.`);
    const imFenster = (arr, min) => arr.filter(x => t - x <= min * 60000).length;
    const nH = imFenster(this.hinlegen, this.R.B2.fenster_min);
    if (nH >= this.R.B2.anzahl) alarm('B2', 'alarm', 'Häufiges Hinlegen', `${nH}-mal hingelegt in ${this.R.B2.fenster_min} min – mögliches Kolikzeichen.`);
    const nU = imFenster(this.unruhe, this.R.B3.fenster_min);
    if (nU >= this.R.B3.anzahl) alarm('B3', 'alarm', 'Unruhe im Liegen', `${nU}-mal starke Bewegung im Liegen in ${this.R.B3.fenster_min} min – mögliches Wälzen.`);
    const ohneFressen = t - (this.letztesFressen ?? this.startZeit);
    if (this.kalib.zone && ohneFressen > this.R.B4.max_h * 3600000) alarm('B4', 'hinweis', 'Lange kein Fressen', `Seit ${(ohneFressen / 3600000).toFixed(1)} h kein Fressen erkannt.`);
    if (this.zustand === 'unsichtbar' && t - this.seit > this.R.B6.max_min * 60000) alarm('B6', 'hinweis', 'Pferd nicht erkannt', `Seit ${Math.round((t - this.seit) / 60000)} min kein Pferd im Bild erkannt – Kamera prüfen.`);
    if (t - this.startZeit >= 24 * 3600000) {
      const liegen = this.dauer('liegen', t - 24 * 3600000, t) / 60000;
      if (liegen < this.R.B5.min_min) alarm('B5', 'hinweis', 'Wenig Liegen', `In den letzten 24 h nur ${Math.round(liegen)} min Liegen erkannt.`);
    }
    this.ereignisse.push(...neu, ...alarme.map(a => ({ typ: 'alarm', t: a.t, text: `${a.titel}: ${a.text}`, regel: a.regel })));
    return { zustand: this.zustand, seit: this.seit, roh: roh.z, anteil: roh.anteil, neueEreignisse: neu, alarme };
  }

  // Summe der Dauer eines Zustands im Zeitraum
  dauer(z, von, bis) {
    let s = 0; for (const g of this.segmente) if (g.z === z) s += Math.max(0, Math.min(g.ende, bis) - Math.max(g.start, von)); return s;
  }
}
