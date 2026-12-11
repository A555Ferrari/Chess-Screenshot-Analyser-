/* Bewertung der Züge, Fehler-Muster, Gegnerstärke und Anpassung.
 * Reine Logik ohne Oberfläche. Läuft im Browser und in Node (zum Testen). */
(function (root) {
  'use strict';

  var VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

  /* ---------- Gewinnchance (wie Lichess) ---------- */
  function winPct(cp) {
    cp = Math.max(-1000, Math.min(1000, cp));
    return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
  }
  function moveAccuracy(loss) {
    var a = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
    return Math.max(0, Math.min(100, a));
  }

  /* ---------- Zugklassen ---------- */
  var CLASSES = {
    brilliant:  { label: 'Brillant',     sym: '!!', color: '#1baca6' },
    great:      { label: 'Starker Zug',  sym: '!',  color: '#3b8fd4' },
    best:       { label: 'Bester Zug',   sym: '★', color: '#5ba03f' },
    excellent:  { label: 'Exzellent',    sym: '✓', color: '#7cb342' },
    good:       { label: 'Gut',          sym: '✓', color: '#9aa84a' },
    inaccuracy: { label: 'Ungenau',      sym: '?!', color: '#e6a817' },
    mistake:    { label: 'Fehler',       sym: '?',  color: '#e07b1d' },
    blunder:    { label: 'Patzer',       sym: '??', color: '#d13b2f' },
    forced:     { label: 'Erzwungen',    sym: '→', color: '#8a8a8a' }
  };

  /* ---------- Fehler-Muster ---------- */
  var TAGS = {
    'mate-allowed': {
      title: 'Matt zugelassen',
      why: 'Nach diesem Zug konnte der Gegner Matt erzwingen.',
      tip: 'Prüfe vor jedem Zug alle Schachgebote des Gegners, besonders gegen deinen König.'
    },
    'missed-mate': {
      title: 'Matt verpasst',
      why: 'Hier gab es ein erzwungenes Matt.',
      tip: 'Suche in jeder Stellung zuerst alle Schachs. Oft ist eines davon der Anfang eines Matts.'
    },
    'hanging': {
      title: 'Figur eingestellt',
      why: 'Nach deinem Zug konnte der Gegner eine Figur gewinnen.',
      tip: 'Frage dich vor dem Ziehen: Welche meiner Figuren ist danach ungedeckt oder angegriffen? Schau nach jedem Gegnerzug, was er bedroht.'
    },
    'missed-tactic': {
      title: 'Taktik verpasst',
      why: 'Der beste Zug war ein Schlagzug oder ein Schach, das Vorteil brachte.',
      tip: 'Gehe in jeder Stellung die Reihenfolge durch: Schach, Schlagzug, Drohung. Nimm dir dafür jedes Mal ein paar Sekunden.'
    },
    'king-safety': {
      title: 'König unsicher',
      why: 'Der König ging früh spazieren oder wurde geschwächt.',
      tip: 'Rochiere früh und bewege den König in der Eröffnung und im Mittelspiel nicht ohne Grund.'
    },
    'opening': {
      title: 'Eröffnung',
      why: 'Ein Fehler in den ersten Zügen.',
      tip: 'Entwickle Springer und Läufer, kontrolliere das Zentrum, rochiere, und ziehe nicht mehrfach dieselbe Figur.'
    },
    'endgame': {
      title: 'Endspiel',
      why: 'Im Endspiel gab es eine genauere Fortsetzung.',
      tip: 'Im Endspiel zählen ein aktiver König und freie Bauern. Bring den König ins Zentrum und rechne Bauernrennen genau.'
    },
    'general': {
      title: 'Taktische Lücke',
      why: 'Der Gegner hatte nach diesem Zug eine starke Antwort.',
      tip: 'Prüfe nach deinem Wunschzug immer die stärkste Antwort des Gegners, bevor du ihn spielst.'
    }
  };

  function pieceCounts(chess) {
    var b = chess.board(), nonPawn = 0, queens = 0;
    b.forEach(function (row) {
      row.forEach(function (p) {
        if (!p) return;
        if (p.type === 'q') queens++;
        if (p.type !== 'p' && p.type !== 'k') nonPawn += VAL[p.type];
      });
    });
    return { nonPawn: nonPawn, queens: queens };
  }

  function sq(uci) { return { from: uci.slice(0, 2), to: uci.slice(2, 4) }; }

  /* Fehler-Muster für einen schwachen Zug bestimmen. */
  function tagMove(Chess, ply, before, after, loss) {
    var sign = ply.color === 'w' ? 1 : -1;
    var bl = before.lines[0], al = after.lines[0];
    var cb = new Chess(ply.fenBefore);
    var tags = [];

    if (al && al.mate !== null && sign * al.mate < 0 && !(bl && bl.mate !== null && sign * bl.mate < 0)) tags.push('mate-allowed');
    if (bl && bl.mate !== null && sign * bl.mate > 0 && bl.uci !== ply.uci) tags.push('missed-mate');

    if (!tags.length && al && al.uci) {
      var ca = new Chess(ply.fenAfter), t = ca.get(sq(al.uci).to);
      if (t && VAL[t.type] >= 3 && t.color === ply.color && loss >= 10) tags.push('hanging');
    }
    if (!tags.length && bl && bl.uci && loss >= 12) {
      var tgt = cb.get(sq(bl.uci).to), mv = cb.moves({ verbose: true }).filter(function (m) {
        return m.from === sq(bl.uci).from && m.to === sq(bl.uci).to;
      })[0];
      var isCap = tgt && VAL[tgt.type] >= 3;
      var isCheck = mv && /\+|#/.test(mv.san);
      var isPromo = mv && mv.flags.indexOf('p') >= 0;
      if (isCap || isCheck || isPromo) tags.push('missed-tactic');
    }
    var pc = pieceCounts(cb), moved = ply.piece;
    if (!tags.length && moved === 'k' && ply.san.indexOf('O-O') !== 0 && pc.queens > 0 && loss >= 8) tags.push('king-safety');
    if (!tags.length && ply.fullmove <= 8 && loss >= 8) tags.push('opening');
    if (!tags.length && pc.queens === 0 && pc.nonPawn <= 20 && loss >= 8) tags.push('endgame');
    if (!tags.length) tags.push('general');
    return tags;
  }

  /* Opfer: die gezogene Figur (Wert >= 3) kann danach mit Materialgewinn >= 2 geschlagen werden. */
  function isSacrifice(Chess, ply) {
    if (ply.piece === 'p' || ply.piece === 'k') return false;
    var to = ply.uci.slice(2, 4), c = new Chess(ply.fenAfter);
    var victim = VAL[ply.piece];
    if (victim < 3) return false;
    var caps = c.moves({ verbose: true }).filter(function (m) { return m.to === to && m.captured; });
    if (!caps.length) return false;
    caps.sort(function (a, b) { return VAL[a.piece] - VAL[b.piece]; });
    var cheapest = caps[0];
    c.move(cheapest);
    var recapture = c.moves({ verbose: true }).some(function (m) { return m.to === to; });
    var loss = recapture ? victim - VAL[cheapest.piece] : victim;
    return loss >= 2;
  }

  /* Bewertet einen Zug. before/after = Analyse-Ergebnisse (Zeilen aus Sicht von Weiss).
   * ply: {uci,color,fenBefore,fenAfter,san,piece,fullmove,legalCount} */
  function classify(Chess, ply, before, after) {
    var res = { cls: 'good', loss: 0, best: before.lines[0] ? before.lines[0].uci : null, tags: [], winBest: 50, winAfter: 50 };
    if (ply.legalCount === 1) { res.cls = 'forced'; res.accuracy = null; return res; }
    var sign = ply.color === 'w' ? 1 : -1;
    var bl = before.lines[0];
    if (!bl) { res.cls = 'good'; return res; }
    var winBest = winPct(sign * bl.cp);
    var winAfter = winPct(sign * after.cp);
    var loss = Math.max(0, winBest - winAfter);
    var isBest = bl.uci === ply.uci;
    var own = null;
    before.lines.forEach(function (l) { if (l.uci === ply.uci) own = l; });
    if (own) loss = Math.min(loss, Math.max(0, winBest - winPct(sign * own.cp)));
    if (winBest >= 95 && winAfter >= 85) loss = Math.min(loss, 3);
    if (winAfter <= 8 && winBest <= 15) loss = Math.min(loss, 3);
    if (isBest) loss = 0;
    res.loss = loss; res.winBest = winBest; res.winAfter = winAfter;
    res.accuracy = moveAccuracy(loss);

    if (isBest || loss < 0.5) {
      res.cls = 'best';
      var second = before.lines[1];
      if (isBest && second && winBest - winPct(sign * second.cp) >= 15 && winBest >= 25) res.cls = 'great';
    } else if (loss < 2) res.cls = 'excellent';
    else if (loss < 5) res.cls = 'good';
    else if (loss < 10) res.cls = 'inaccuracy';
    else if (loss < 20) res.cls = 'mistake';
    else res.cls = 'blunder';

    if (loss >= 5) res.tags = tagMove(Chess, ply, before, after, loss);
    // Brillant: starker Zug, der eine Figur anbietet, in einer nicht schon entschiedenen Stellung
    var cap = new Chess(ply.fenBefore).get(ply.uci.slice(2, 4));
    if (loss < 1.5 && winBest <= 92 && winAfter >= 55 && !cap && isSacrifice(Chess, ply)) res.cls = 'brilliant';
    return res;
  }

  function summarize(plies, color) {
    var counts = {}, accs = [], tags = {};
    Object.keys(CLASSES).forEach(function (k) { counts[k] = 0; });
    plies.forEach(function (p) {
      if (p.color !== color || !p.eval) return;
      counts[p.eval.cls]++;
      if (p.eval.accuracy !== null && p.eval.accuracy !== undefined) accs.push(p.eval.accuracy);
      (p.eval.tags || []).forEach(function (t) { tags[t] = (tags[t] || 0) + 1; });
    });
    var acc = accs.length ? accs.reduce(function (a, b) { return a + b; }, 0) / accs.length : null;
    return { counts: counts, accuracy: acc, tags: tags };
  }

  /* ---------- Gegner ---------- */
  var LEVELS = [
    null,
    { name: 'Einsteiger',   depth: 1,  T: 300, rnd: 0.30 },
    { name: 'Anfänger',     depth: 1,  T: 180, rnd: 0.20 },
    { name: 'Hobby',        depth: 2,  T: 120, rnd: 0.12 },
    { name: 'Gelegenheit',  depth: 3,  T: 80,  rnd: 0.06 },
    { name: 'Klub',         depth: 5,  T: 50,  rnd: 0 },
    { name: 'Klub stark',   depth: 7,  T: 30,  rnd: 0 },
    { name: 'Fortgeschritten', depth: 9, T: 18, rnd: 0 },
    { name: 'Experte',      depth: 12, T: 8,   rnd: 0 },
    { name: 'Meister',      depth: 15, T: 3,   rnd: 0 },
    { name: 'Maximum',      depth: 18, T: 0,   rnd: 0 }
  ];

  function pickOpponentMove(lines, color, level, rand) {
    rand = rand || Math.random;
    var L = LEVELS[Math.max(1, Math.min(10, level))];
    if (!lines.length) return null;
    if (L.rnd && rand() < L.rnd) return lines[Math.floor(rand() * lines.length)].uci;
    if (L.T === 0) return lines[0].uci;
    var sign = color === 'w' ? 1 : -1;
    var sc = lines.map(function (l) { return Math.max(-1000, Math.min(1000, sign * l.cp)); });
    var top = Math.max.apply(null, sc);
    var w = sc.map(function (s) { return Math.exp((s - top) / L.T); });
    var tot = w.reduce(function (a, b) { return a + b; }, 0), r = rand() * tot, i = 0;
    for (; i < w.length; i++) { r -= w[i]; if (r <= 0) break; }
    return lines[Math.min(i, lines.length - 1)].uci;
  }

  /* Stärke des Gegners nach einer Partie anpassen. result: 1 Sieg, 0.5 Remis, 0 Niederlage */
  function adaptSkill(skill, level, result, accuracy) {
    var d = (result - 0.5) * 1.2;
    if (accuracy !== null && accuracy !== undefined) {
      var target = 45 + 4 * level;
      d += Math.max(-0.4, Math.min(0.4, (accuracy - target) / 40));
    }
    return Math.max(1, Math.min(10, skill + d));
  }

  root.CoachLogic = {
    winPct: winPct, moveAccuracy: moveAccuracy, classify: classify, summarize: summarize,
    CLASSES: CLASSES, TAGS: TAGS, LEVELS: LEVELS, pickOpponentMove: pickOpponentMove,
    adaptSkill: adaptSkill, VAL: VAL, isSacrifice: isSacrifice
  };
  if (typeof module !== 'undefined') module.exports = root.CoachLogic;
})(typeof window !== 'undefined' ? window : globalThis);
