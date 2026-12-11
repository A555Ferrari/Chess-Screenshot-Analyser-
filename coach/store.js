/* Speicher: alles bleibt im Browser (localStorage). Nichts wird hochgeladen. */
(function (root) {
  'use strict';

  var KEY = 'schach-coach.v1';
  var mem = null;

  function blank() {
    return { v: 1, skill: 2.5, startSet: false, settings: { live: true, auto: true, level: 3, color: 'r' }, games: [], puzzles: [] };
  }

  function load() {
    if (mem) return mem;
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) { mem = JSON.parse(raw); if (!mem || mem.v !== 1) mem = blank(); }
    } catch (e) { mem = null; }
    if (!mem) mem = blank();
    return mem;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(mem)); return true; } catch (e) { return false; }
  }
  function replace(data) { mem = data; save(); }

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  /* ---------- PGN mit Auswertung ---------- */
  function pgnOf(game, CL) {
    var res = game.result === 'win' ? (game.color === 'w' ? '1-0' : '0-1')
            : game.result === 'loss' ? (game.color === 'w' ? '0-1' : '1-0') : '1/2-1/2';
    var me = 'Ich', opp = 'Coach-Stufe ' + game.level;
    var out = ['[Event "Schach-Coach"]', '[Date "' + game.date.slice(0, 10).replace(/-/g, '.') + '"]',
      '[White "' + (game.color === 'w' ? me : opp) + '"]', '[Black "' + (game.color === 'b' ? me : opp) + '"]',
      '[Result "' + res + '"]'];
    var mv = [];
    game.plies.forEach(function (p, i) {
      var s = (i % 2 === 0 ? (i / 2 + 1) + '. ' : '') + p.san;
      var c = [];
      var e = p.eval || p;
      if (e.cls && e.cls !== 'best' && e.cls !== 'forced') {
        var cl = CL[e.cls];
        var mine = (i % 2 === 0) === (game.color === 'w');
        var txt = cl.label + (e.loss >= 5 ? ' (-' + Math.round(e.loss) + ' %)' : '');
        if (e.bestSan && e.loss >= 5) txt += ', besser: ' + e.bestSan;
        c.push((mine ? 'Ich: ' : 'Coach: ') + txt);
      }
      mv.push(s + (c.length ? ' {' + c.join('; ') + '}' : ''));
    });
    return out.join('\n') + '\n\n' + mv.join(' ') + ' ' + res + '\n';
  }

  /* ---------- Text für Claude ---------- */
  function exportForClaude(data, CL, TAGS, n) {
    var games = data.games.slice(-(n || 5));
    var lines = [];
    lines.push('# Schach-Coach: meine Partien (zum Auswerten)');
    lines.push('Bitte analysiere meine Partien und gib mir konkrete Tipps: wiederkehrende Fehler, was ich üben soll, Eröffnungsvorschläge.');
    lines.push('Aktuelle Coach-Stufe: ' + data.skill.toFixed(1) + ' von 10. Partien insgesamt: ' + data.games.length + '.');
    var tagTotals = {};
    data.games.forEach(function (g) {
      Object.keys(g.tags || {}).forEach(function (t) { tagTotals[t] = (tagTotals[t] || 0) + g.tags[t]; });
    });
    var tl = Object.keys(tagTotals).sort(function (a, b) { return tagTotals[b] - tagTotals[a]; });
    if (tl.length) {
      lines.push('', '## Häufigste Fehler-Muster (alle Partien)');
      tl.forEach(function (t) { lines.push('- ' + (TAGS[t] ? TAGS[t].title : t) + ': ' + tagTotals[t] + 'x'); });
    }
    lines.push('', '## Letzte Partien');
    games.forEach(function (g, i) {
      lines.push('', '### Partie ' + (data.games.length - games.length + i + 1) + ' (' + g.date.slice(0, 10) + ', ' +
        (g.color === 'w' ? 'Weiss' : 'Schwarz') + ', Stufe ' + g.level + ', ' +
        (g.result === 'win' ? 'Sieg' : g.result === 'loss' ? 'Niederlage' : 'Remis') +
        (g.accuracy !== null && g.accuracy !== undefined ? ', Genauigkeit ' + Math.round(g.accuracy) + ' %' : '') + ')');
      lines.push('```', pgnOf(g, CL).trim(), '```');
    });
    return lines.join('\n');
  }

  root.CoachStore = { load: load, save: save, replace: replace, uid: uid, blank: blank, pgnOf: pgnOf, exportForClaude: exportForClaude };
})(window);
