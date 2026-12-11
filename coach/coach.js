/* Schach-Coach: Oberfläche und Spielablauf. */
(function () {
  'use strict';

  var L = CoachLogic, ST = CoachStore, Chess = window.Chess, MATE = CoachEngine.MATE;
  var data = ST.load();
  var BASE = '../vendor/stockfish/';
  var opp = new CoachEngine.Engine(BASE), ana = new CoachEngine.Engine(BASE);
  var ANA_MS = 600;
  var RV = 2; // Version der Bewertungsregeln; ältere Auswertungen werden neu berechnet
  var START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pct(x) { return Math.round(x) + ' %'; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* ---------- Analyse mit Cache ---------- */
  var cache = {};
  function evalPos(fen) {
    var key = fen.split(' ').slice(0, 4).join(' ');
    if (cache[key]) return cache[key];
    var c = new Chess(fen), p;
    if (c.game_over()) {
      var cp = c.in_checkmate() ? (c.turn() === 'w' ? -MATE : MATE) : 0;
      p = Promise.resolve({ lines: [], cp: cp });
    } else {
      p = ana.search(fen, { multipv: 3, movetime: ANA_MS }).then(function (r) {
        r.cp = r.lines[0] ? r.lines[0].cp : 0;
        return r;
      });
    }
    cache[key] = p;
    p.catch(function () { delete cache[key]; });
    return p;
  }

  function uciSan(fen, uci) {
    if (!uci) return '';
    var c = new Chess(fen);
    var m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return m ? m.san : uci;
  }

  /* Partie aus gespeicherten Zügen rekonstruieren */
  function replay(game) {
    var c = new Chess(), out = [];
    game.plies.forEach(function (p) {
      var fb = c.fen(), lc = c.moves().length, col = c.turn();
      var m = c.move({ from: p.uci.slice(0, 2), to: p.uci.slice(2, 4), promotion: p.uci[4] });
      if (!m) return;
      out.push({ color: col, fenBefore: fb, fenAfter: c.fen(), san: m.san, uci: p.uci, piece: m.piece,
        fullmove: +fb.split(' ')[5], legalCount: lc });
    });
    return out;
  }

  function tagsOf(sum) { return sum.tags; }

  /* Ganze Partie auswerten */
  async function reviewGame(game, progress) {
    var rp = replay(game), n = rp.length, A = [], i;
    A[0] = await evalPos(rp[0].fenBefore);
    for (i = 0; i < n; i++) {
      progress(i + 1, n);
      A[i + 1] = await evalPos(rp[i].fenAfter);
      var after = { cp: A[i + 1].cp, lines: A[i + 1].lines };
      var ev = L.classify(Chess, rp[i], A[i], after);
      ev.bestSan = ev.best && ev.best !== rp[i].uci ? uciSan(rp[i].fenBefore, ev.best) : '';
      game.plies[i].san = rp[i].san;
      game.plies[i].color = rp[i].color;
      game.plies[i].eval = { cls: ev.cls, loss: ev.loss, accuracy: ev.accuracy, tags: ev.tags, best: ev.best, bestSan: ev.bestSan };
    }
    game.cps = A.map(function (a) { return Math.max(-1000, Math.min(1000, a.cp)); });
    var me = L.summarize(game.plies, game.color), op = L.summarize(game.plies, game.color === 'w' ? 'b' : 'w');
    game.accuracy = me.accuracy; game.oppAccuracy = op.accuracy; game.tags = me.tags; game.counts = me.counts; game.oppCounts = op.counts;
    game.reviewed = true; game.rv = RV;
    return game;
  }

  function makePuzzles(game) {
    var rp = replay(game);
    game.plies.forEach(function (p, i) {
      if (!rp[i] || p.color !== game.color || !p.eval || p.eval.loss < 12) return;
      if (data.puzzles.some(function (z) { return z.fen === rp[i].fenBefore; })) return;
      data.puzzles.push({ id: ST.uid(), fen: rp[i].fenBefore, best: p.eval.best, bestSan: p.eval.bestSan, wrong: p.uci,
        tag: (p.eval.tags && p.eval.tags[0]) || 'general', ok: 0, fail: 0, game: game.id });
    });
    if (data.puzzles.length > 80) {
      data.puzzles.sort(function (a, b) { return (a.ok >= 2 ? 1 : 0) - (b.ok >= 2 ? 1 : 0); });
      data.puzzles = data.puzzles.slice(0, 80);
    }
  }

  /* ---------- Tabs ---------- */
  var tabs = ['play', 'stats', 'train', 'import'];
  function showTab(t) {
    tabs.forEach(function (x) { $('view-' + x).hidden = x !== t; });
    Array.prototype.forEach.call(document.querySelectorAll('.tabs button'), function (b) { b.classList.toggle('on', b.dataset.tab === t); });
    if (t === 'stats') renderStats();
    if (t === 'train') startTrain();
    if (t === 'play') $('setup').hidden = !!(G || reviewing()) ;
  }
  Array.prototype.forEach.call(document.querySelectorAll('.tabs button'), function (b) {
    b.addEventListener('click', function () { showTab(b.dataset.tab); });
  });
  function reviewing() { return !$('review').hidden; }
  function pane(name) {
    $('setup').hidden = name !== 'setup'; $('game').hidden = name !== 'game'; $('review').hidden = name !== 'review';
  }

  /* ---------- Setup ---------- */
  var sel = $('level');
  L.LEVELS.forEach(function (lv, i) { if (lv) { var o = document.createElement('option'); o.value = i; o.textContent = i + ' – ' + lv.name; sel.appendChild(o); } });
  function setupInit() {
    var s = data.settings;
    Array.prototype.forEach.call(document.getElementsByName('color'), function (r) { r.checked = r.value === s.color; });
    Array.prototype.forEach.call(document.getElementsByName('lvlmode'), function (r) { r.checked = r.value === (s.auto ? 'auto' : 'fix'); });
    sel.value = s.level || 3;
    $('live').checked = !!s.live;
    $('firstRun').hidden = !!data.startSet;
    lvlNote();
  }
  function radio(name) { var v = 'r'; Array.prototype.forEach.call(document.getElementsByName(name), function (r) { if (r.checked) v = r.value; }); return v; }
  function lvlNote() {
    var auto = radio('lvlmode') === 'auto';
    sel.disabled = auto;
    var lv = Math.max(1, Math.min(10, Math.round(data.skill)));
    $('lvlNote').textContent = auto ? 'Aktuell Stufe ' + lv + ' (' + L.LEVELS[lv].name + '). Nach jeder Partie wird sie angepasst.' : 'Die Stufe bleibt fest.';
  }
  Array.prototype.forEach.call(document.getElementsByName('lvlmode'), function (r) { r.addEventListener('change', lvlNote); });
  $('startStrength').addEventListener('change', function () { data.skill = +$('startStrength').value; lvlNote(); });

  /* ---------- Spiel ---------- */
  var G = null, tok = 0;
  var board = new CBoard($('board'), $('arrows'), {
    getTargets: function (sq) {
      if (!G || G.over || G.thinking || G.chess.turn() !== G.color) return [];
      var seen = {};
      return G.chess.moves({ square: sq, verbose: true }).map(function (m) { return m.to; }).filter(function (t) { if (seen[t]) return false; seen[t] = 1; return true; });
    },
    onMove: function (from, to) { tryMove(from, to); }
  });

  $('start').addEventListener('click', function () {
    var s = data.settings;
    s.color = radio('color'); s.auto = radio('lvlmode') === 'auto'; s.level = +sel.value; s.live = $('live').checked;
    if (!data.startSet) { data.skill = +$('startStrength').value; data.startSet = true; }
    ST.save();
    startGame();
  });

  function startGame() {
    var s = data.settings, color = s.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : s.color;
    var lvF = s.auto ? Math.max(1, Math.min(10, data.skill)) : s.level;
    G = { chess: new Chess(), color: color, plies: [], token: ++tok, live: s.live, auto: s.auto, lvF: lvF,
      level: Math.round(lvF), over: false, thinking: false, hints: 0, undos: 0, date: new Date().toISOString() };
    opp.init(); ana.init();
    pane('game');
    $('oppName').textContent = 'Coach';
    $('oppLevel').textContent = 'Stufe ' + G.level + ' (' + L.LEVELS[G.level].name + ')';
    $('coachmsg').innerHTML = '';
    $('evalbar').hidden = !G.live;
    $('liveToggle').textContent = 'Coach live: ' + (G.live ? 'an' : 'aus');
    board.set({ fen: G.chess.fen(), flip: color === 'b', last: null, check: null, badge: null, reset: true });
    board.arrows([]); board.locked = false;
    renderMoves(); turnInfo();
    if (G.live) { setEval(0); }
    if (G.chess.turn() !== G.color) oppMove();
    else if (G.live) evalPos(G.chess.fen());
  }

  function turnInfo() {
    if (!G) return;
    var t = $('whoTurn');
    if (G.over) { t.textContent = 'Partie beendet'; return; }
    t.textContent = G.thinking ? 'Coach denkt …' : (G.chess.turn() === G.color ? 'Du bist am Zug (' + (G.color === 'w' ? 'Weiss' : 'Schwarz') + ')' : 'Coach ist am Zug');
  }

  function setEval(cp) {
    if (!G || !G.live) return;
    var mine = G.color === 'w' ? cp : -cp;
    $('evalfill').style.height = L.winPct(mine) + '%';
    var t = Math.abs(cp) >= MATE - 1000 ? 'M' : (Math.abs(cp) / 100).toFixed(1);
    $('evaltxt').textContent = (mine >= 0 ? '+' : '-') + t;
  }

  function checkSq(ch) {
    if (!ch.in_check()) return null;
    var t = ch.turn(), b = ch.board();
    for (var r = 0; r < 8; r++) for (var f = 0; f < 8; f++) {
      var p = b[r][f];
      if (p && p.type === 'k' && p.color === t) return 'abcdefgh'[f] + (8 - r);
    }
    return null;
  }

  function renderMoves() {
    var h = '';
    G.plies.forEach(function (p, i) {
      if (i % 2 === 0) h += '<li><b>' + (i / 2 + 1) + '.</b>';
      h += '<span' + (i === G.plies.length - 1 ? ' class="cur"' : '') + '>' + esc(p.san) + mark(p) + '</span> ';
      if (i % 2 === 1 || i === G.plies.length - 1) h += '</li>';
    });
    $('moves').innerHTML = h;
    $('moves').scrollTop = 99999;
  }
  function mark(p) {
    if (!p.eval || !G || p.color !== G.color) return '';
    var c = L.CLASSES[p.eval.cls];
    return ['inaccuracy', 'mistake', 'blunder', 'great', 'brilliant'].indexOf(p.eval.cls) >= 0 ? '<span class="m" style="color:' + c.color + '">' + c.sym + '</span>' : '';
  }

  function tryMove(from, to) {
    var cands = G.chess.moves({ square: from, verbose: true }).filter(function (m) { return m.to === to; });
    if (!cands.length) return;
    if (cands[0].promotion) { askPromo(G.color, function (p) { play(from, to, p); }, 'promo'); return; }
    play(from, to);
  }
  function askPromo(color, cb, id) {
    var box = $(id);
    box.innerHTML = '';
    ['q', 'r', 'b', 'n'].forEach(function (p) {
      var b = document.createElement('button');
      b.className = 'pc ' + color + p.toUpperCase();
      b.setAttribute('aria-label', p);
      b.addEventListener('click', function () { box.hidden = true; cb(p); });
      box.appendChild(b);
    });
    box.hidden = false;
  }

  function play(from, to, promo) {
    var ch = G.chess, fenBefore = ch.fen(), legalCount = ch.moves().length, color = ch.turn();
    var mv = ch.move({ from: from, to: to, promotion: promo });
    if (!mv) return;
    var ply = { san: mv.san, uci: from + to + (promo || ''), color: color, fenBefore: fenBefore, fenAfter: ch.fen(),
      piece: mv.piece, fullmove: +fenBefore.split(' ')[5], legalCount: legalCount };
    G.plies.push(ply);
    board.set({ fen: ch.fen(), last: [from, to], check: checkSq(ch), badge: null, reset: true });
    board.arrows([]);
    renderMoves();
    if (color === G.color && G.live) liveFeedback(ply, G.token);
    if (ch.game_over()) { finishGame(null); return; }
    if (ch.turn() !== G.color) oppMove();
    else { turnInfo(); if (G.live) evalPos(ch.fen()); }
  }

  async function liveFeedback(ply, t) {
    try {
      var B = await evalPos(ply.fenBefore), A = await evalPos(ply.fenAfter);
      if (!G || t !== G.token) return;
      var ev = L.classify(Chess, ply, B, { cp: A.cp, lines: A.lines });
      ev.bestSan = ev.best && ev.best !== ply.uci ? uciSan(ply.fenBefore, ev.best) : '';
      ply.eval = ev;
      setEval(A.cp);
      var c = L.CLASSES[ev.cls], html = '<span class="tag" style="color:' + c.color + '">' + c.sym + ' ' + c.label + '</span> ' + esc(ply.san);
      if (ev.loss >= 5) {
        html += ' (' + (ev.loss >= 10 ? '−' : '−') + Math.round(ev.loss) + ' % Gewinnchance). ' + (ev.bestSan ? 'Besser war <b>' + esc(ev.bestSan) + '</b>.' : '');
        if (ev.tags.length) { var T = L.TAGS[ev.tags[0]]; html += '<br>' + esc(T.why) + ' ' + esc(T.tip); }
      } else if (ev.cls === 'great') html += ': der einzige gute Zug.';
      else if (ev.cls === 'brilliant') html += ': du bietest eine Figur an, und es lohnt sich.';
      $('coachmsg').innerHTML = html;
      var last = G.plies[G.plies.length - 1];
      if (last === ply) board.set({ badge: { sq: ply.uci.slice(2, 4), sym: c.sym, color: c.color } });
      renderMoves();
    } catch (e) { /* Analyse nicht verfügbar */ }
  }

  async function oppMove() {
    var t = G.token, ch = G.chess;
    G.thinking = true; turnInfo();
    var lv = G.auto ? Math.floor(G.lvF) + (Math.random() < G.lvF - Math.floor(G.lvF) ? 1 : 0) : G.level;
    lv = Math.max(1, Math.min(10, lv));
    var start = Date.now(), r;
    try { r = await opp.search(ch.fen(), { multipv: 5, depth: L.LEVELS[lv].depth, movetime: 1500 }); }
    catch (e) { r = { lines: [], best: ch.moves({ verbose: true })[0] && (function (m) { return m.from + m.to + (m.promotion || ''); })(ch.moves({ verbose: true })[0]) }; }
    var wait = 500 - (Date.now() - start);
    if (wait > 0) await sleep(wait);
    if (!G || t !== G.token || G.over) return;
    var uci = L.pickOpponentMove(r.lines, ch.turn(), lv) || r.best;
    G.thinking = false;
    play(uci.slice(0, 2), uci.slice(2, 4), uci[4]);
  }

  $('hint').addEventListener('click', async function () {
    if (!G || G.over || G.thinking || G.chess.turn() !== G.color) return;
    G.hints++;
    var t = G.token, r = await evalPos(G.chess.fen());
    if (t !== G.token || !r.lines[0]) return;
    var u = r.lines[0].uci;
    board.arrows([{ from: u.slice(0, 2), to: u.slice(2, 4), color: '#3b8fd4' }]);
    $('coachmsg').innerHTML = '<span class="tag">Tipp:</span> <b>' + esc(uciSan(G.chess.fen(), u)) + '</b> ist der stärkste Zug.';
  });
  $('undo').addEventListener('click', function () {
    if (!G || G.over || G.thinking || G.chess.turn() !== G.color) return;
    if (G.plies.length < (G.color === 'w' ? 2 : 3)) return;
    G.chess.undo(); G.chess.undo(); G.plies.pop(); G.plies.pop(); G.undos++;
    var lp = G.plies[G.plies.length - 1];
    board.set({ fen: G.chess.fen(), last: lp ? [lp.uci.slice(0, 2), lp.uci.slice(2, 4)] : null, check: checkSq(G.chess), badge: null, reset: true });
    board.arrows([]); $('coachmsg').innerHTML = ''; renderMoves(); turnInfo();
    if (G.live) evalPos(G.chess.fen()).then(function (r) { setEval(r.cp); });
  });
  $('resign').addEventListener('click', function () {
    if (!G || G.over) return;
    if (G.plies.length < 2) { G = null; tok++; pane('setup'); setupInit(); return; }
    finishGame('resign');
  });
  $('liveToggle').addEventListener('click', function () {
    if (!G) return;
    G.live = !G.live;
    $('liveToggle').textContent = 'Coach live: ' + (G.live ? 'an' : 'aus');
    $('evalbar').hidden = !G.live;
    if (G.live && G.chess.turn() === G.color) evalPos(G.chess.fen()).then(function (r) { setEval(r.cp); });
    if (!G.live) { $('coachmsg').innerHTML = ''; board.set({ badge: null }); }
  });

  function finishGame(why) {
    var ch = G.chess, res, text;
    G.over = true; G.thinking = false; tok++;
    if (why === 'resign') { res = 'loss'; text = 'Du hast aufgegeben.'; }
    else if (ch.in_checkmate()) { var winner = ch.turn() === 'w' ? 'b' : 'w'; res = winner === G.color ? 'win' : 'loss'; text = 'Schachmatt. ' + (res === 'win' ? 'Du hast gewonnen.' : 'Der Coach hat gewonnen.'); }
    else { res = 'draw'; text = ch.in_stalemate() ? 'Patt. Remis.' : 'Remis.'; }
    turnInfo();
    var game = { id: ST.uid(), date: G.date, color: G.color, level: G.level, lvF: G.lvF, auto: G.auto, result: res, hints: G.hints, undos: G.undos, source: 'coach',
      plies: G.plies.map(function (p) { return { uci: p.uci, san: p.san, color: p.color, eval: p.eval && p.eval.cls ? { cls: p.eval.cls, loss: p.eval.loss, accuracy: p.eval.accuracy, tags: p.eval.tags, best: p.eval.best, bestSan: p.eval.bestSan } : undefined }; }) };
    G = null;
    if (game.plies.length < 2) { pane('setup'); setupInit(); return; }
    openReview(game, text, true);
  }

  /* ---------- Auswertung ---------- */
  var R = null; // {game, rp, idx}
  var rb = new CBoard($('rboard'), $('rarrows'), { getTargets: function () { return []; } });

  async function openReview(game, headline, isNew) {
    showTab('play'); pane('review');
    $('revTitle').textContent = headline || 'Partie-Analyse';
    $('revBody').hidden = true;
    $('revProgress').textContent = 'Der Coach wertet die Partie aus …';
    R = { game: game, rp: replay(game), idx: 0 };
    var needs = !game.reviewed || game.rv !== RV;
    if (needs) {
      try {
        await reviewGame(game, function (i, n) { $('revProgress').textContent = 'Der Coach wertet die Partie aus … Zug ' + i + ' von ' + n; });
      } catch (e) { $('revProgress').textContent = 'Auswertung nicht möglich: ' + e.message; return; }
    }
    if (isNew && !data.games.some(function (g) { return g.id === game.id; })) {
      data.games.push(game);
      if (game.source === 'coach') {
        var rn = game.result === 'win' ? 1 : game.result === 'draw' ? 0.5 : 0;
        if (game.auto) { var before = data.skill; data.skill = L.adaptSkill(data.skill, game.level, rn, game.accuracy); game.skillDelta = data.skill - before; }
      }
      makePuzzles(game);
      if (data.games.length > 150) data.games = data.games.slice(-150);
      if (!ST.save()) $('revProgress').textContent = 'Speichern im Browser nicht möglich (Speicher voll oder gesperrt).';
    } else if (needs) { ST.save(); }
    $('revProgress').textContent = '';
    fillReview();
  }

  function fillReview() {
    var g = R.game;
    $('revBody').hidden = false;
    $('accMe').textContent = g.accuracy === null || g.accuracy === undefined ? '–' : pct(g.accuracy);
    $('accOpp').textContent = g.oppAccuracy === null || g.oppAccuracy === undefined ? '–' : pct(g.oppAccuracy);
    var rows = '<tr><th></th><th>Du</th><th>Gegner</th></tr>';
    ['brilliant', 'great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'].forEach(function (k) {
      rows += '<tr><td><span class="dot" style="background:' + L.CLASSES[k].color + '"></span>' + L.CLASSES[k].label + '</td><td>' + (g.counts[k] || 0) + '</td><td>' + (g.oppCounts[k] || 0) + '</td></tr>';
    });
    $('cnt').innerHTML = rows;
    // wichtigste Momente
    var mine = g.plies.map(function (p, i) { return { p: p, i: i }; }).filter(function (x) { return x.p.color === g.color && x.p.eval; });
    var bad = mine.filter(function (x) { return x.p.eval.loss >= 10; }).sort(function (a, b) { return b.p.eval.loss - a.p.eval.loss; }).slice(0, 4);
    var good = mine.filter(function (x) { return x.p.eval.cls === 'great' || x.p.eval.cls === 'brilliant'; }).slice(0, 2);
    var key = '';
    bad.concat(good).forEach(function (x) {
      var c = L.CLASSES[x.p.eval.cls];
      key += '<li data-i="' + (x.i + 1) + '"><b style="color:' + c.color + '">' + c.sym + '</b> ' + (Math.floor(x.i / 2) + 1) + (x.i % 2 ? '…' : '.') + ' ' + esc(x.p.san) + ' – ' + c.label + (x.p.eval.bestSan ? ', besser ' + esc(x.p.eval.bestSan) : '') + '</li>';
    });
    $('key').innerHTML = key || '<li>Keine groben Fehler. Sauber gespielt.</li>';
    // Tipps
    var tl = Object.keys(g.tags || {}).sort(function (a, b) { return g.tags[b] - g.tags[a]; }).slice(0, 2), tips = '';
    tl.forEach(function (t) { var T = L.TAGS[t]; tips += '<div class="tip"><b>' + esc(T.title) + ' (' + g.tags[t] + 'x)</b>' + esc(T.tip) + '</div>'; });
    if (g.skillDelta) tips += '<div class="tip"><b>Coach-Stufe</b>' + (g.skillDelta > 0 ? 'Der Coach wird stärker.' : 'Der Coach wird etwas schwächer.') + ' Neu: ' + data.skill.toFixed(1) + ' von 10.</div>';
    $('revTips').innerHTML = tips || '<div class="tip">Keine wiederkehrenden Fehler in dieser Partie.</div>';
    drawGraph();
    goto(R.rp.length);
  }

  function drawGraph() {
    var g = R.game, n = g.cps.length - 1, pts = '';
    g.cps.forEach(function (c, i) { pts += (n ? i / n * 600 : 0).toFixed(1) + ',' + (120 - L.winPct(c) * 1.2).toFixed(1) + ' '; });
    $('graph').innerHTML = '<line x1="0" y1="60" x2="600" y2="60" stroke="currentColor" stroke-opacity=".25" stroke-dasharray="4 4"/>' +
      '<polyline fill="none" stroke="var(--accent)" stroke-width="2.5" vector-effect="non-scaling-stroke" points="' + pts + '"/>' +
      '<line id="gmark" x1="0" x2="0" y1="0" y2="120" stroke="currentColor" stroke-opacity=".5" vector-effect="non-scaling-stroke"/>';
    $('graph').style.cursor = 'pointer';
  }
  $('graph').addEventListener('click', function (e) {
    if (!R) return;
    var r = this.getBoundingClientRect(), n = R.rp.length;
    goto(Math.round((e.clientX - r.left) / r.width * n));
  });

  function goto(i) {
    var n = R.rp.length;
    i = Math.max(0, Math.min(n, i)); R.idx = i;
    var fen = i === 0 ? START_FEN : R.rp[i - 1].fenAfter, last = null, badge = null, arrows = [], msg = '';
    var g = R.game;
    if (i > 0) {
      var rp = R.rp[i - 1], p = g.plies[i - 1], ev = p.eval;
      last = [rp.uci.slice(0, 2), rp.uci.slice(2, 4)];
      var c = L.CLASSES[ev.cls];
      badge = { sq: last[1], sym: c.sym, color: c.color };
      var who = p.color === g.color ? 'Du' : 'Gegner';
      msg = '<span class="tag" style="color:' + c.color + '">' + c.sym + ' ' + c.label + '</span> ' + (Math.floor((i - 1) / 2) + 1) + (i % 2 ? '.' : '…') + ' ' + esc(rp.san) + ' (' + who + ')';
      if (ev.loss >= 5) {
        msg += ', −' + Math.round(ev.loss) + ' % Gewinnchance.';
        if (ev.bestSan) {
          msg += ' Besser: <b>' + esc(ev.bestSan) + '</b>.';
          arrows.push({ from: ev.best.slice(0, 2), to: ev.best.slice(2, 4), color: '#3b8fd4' });
        }
        if (p.color === g.color && ev.tags && ev.tags.length) { var T = L.TAGS[ev.tags[0]]; msg += '<br>' + esc(T.why) + ' ' + esc(T.tip); }
      }
    }
    var chk = new Chess(fen);
    rb.set({ fen: fen, flip: g.color === 'b', last: last, badge: badge, check: checkSq(chk), reset: true });
    rb.arrows(arrows);
    $('rmsg').innerHTML = msg;
    var m = $('gmark');
    if (m) { var x = n ? i / n * 600 : 0; m.setAttribute('x1', x); m.setAttribute('x2', x); }
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-nav]'), function (b) {
    b.addEventListener('click', function () {
      if (!R) return;
      var k = b.dataset.nav;
      goto(k === 'first' ? 0 : k === 'last' ? R.rp.length : R.idx + (k === 'next' ? 1 : -1));
    });
  });
  $('key').addEventListener('click', function (e) { var li = e.target.closest('li[data-i]'); if (li && R) goto(+li.dataset.i); });
  document.addEventListener('keydown', function (e) {
    if (!R || $('review').hidden || $('view-play').hidden) return;
    if (e.key === 'ArrowRight') goto(R.idx + 1);
    if (e.key === 'ArrowLeft') goto(R.idx - 1);
  });
  $('again').addEventListener('click', function () { R = null; pane('setup'); setupInit(); });
  $('goTrain').addEventListener('click', function () { showTab('train'); });
  $('copyClaude').addEventListener('click', function () {
    var d = { skill: data.skill, games: [R.game] };
    copyText(ST.exportForClaude(d, L.CLASSES, L.TAGS, 1), $('revProgress'));
  });

  function copyText(txt, statusEl) {
    function ok() { statusEl.textContent = 'Kopiert. Füge den Text jetzt im Chat mit Claude ein.'; }
    function fail() {
      var box = $('exBox');
      box.hidden = false; box.value = txt; box.focus(); box.select();
      statusEl.textContent = 'Automatisches Kopieren ging nicht. Der Text steht unten, markiere ihn und kopiere ihn von Hand.';
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok, fail); else fail();
  }

  /* ---------- Statistik ---------- */
  function renderStats() {
    var gs = data.games.filter(function (g) { return g.reviewed; }), w = 0, d = 0, l = 0;
    data.games.forEach(function (g) { if (g.result === 'win') w++; else if (g.result === 'draw') d++; else l++; });
    var last = gs.slice(-5).filter(function (g) { return g.accuracy !== null && g.accuracy !== undefined; });
    var avg = last.length ? last.reduce(function (a, g) { return a + g.accuracy; }, 0) / last.length : null;
    var lv = Math.max(1, Math.min(10, Math.round(data.skill)));
    $('statTop').innerHTML =
      '<div><span class="accnum">' + data.games.length + '</span><span class="muted">Partien</span></div>' +
      '<div><span class="accnum">' + w + ' / ' + d + ' / ' + l + '</span><span class="muted">Siege / Remis / Niederlagen</span></div>' +
      '<div><span class="accnum">' + (avg === null ? '–' : pct(avg)) + '</span><span class="muted">Genauigkeit (letzte 5)</span></div>' +
      '<div><span class="accnum">' + lv + '</span><span class="muted">Coach-Stufe: ' + L.LEVELS[lv].name + '</span></div>';
    var pts = '', series = gs.slice(-20).filter(function (g) { return g.accuracy !== null && g.accuracy !== undefined; });
    series.forEach(function (g, i) { pts += (series.length > 1 ? i / (series.length - 1) * 600 : 300).toFixed(1) + ',' + (140 - g.accuracy * 1.4).toFixed(1) + ' '; });
    $('accGraph').innerHTML = series.length ? '<polyline fill="none" stroke="var(--accent)" stroke-width="2.5" vector-effect="non-scaling-stroke" points="' + pts + '"/>' : '';
    $('accNote').textContent = series.length ? 'Letzte ' + series.length + ' ausgewertete Partien, 0 bis 100 %.' : 'Noch keine ausgewertete Partie.';
    var tt = {};
    data.games.forEach(function (g) { Object.keys(g.tags || {}).forEach(function (t) { tt[t] = (tt[t] || 0) + g.tags[t]; }); });
    var tl = Object.keys(tt).sort(function (a, b) { return tt[b] - tt[a]; }), wh = '';
    tl.slice(0, 5).forEach(function (t) { var T = L.TAGS[t]; wh += '<div class="weakrow"><div><b>' + esc(T.title) + '</b><br><span class="muted">' + esc(T.tip) + '</span></div><div>' + tt[t] + 'x</div></div>'; });
    $('weak').innerHTML = wh || '<p class="hint">Sobald du Partien gespielt hast, siehst du hier, was bei dir am häufigsten schiefgeht.</p>';
    var gl = '';
    data.games.slice().reverse().slice(0, 15).forEach(function (g) {
      gl += '<li data-id="' + g.id + '"><span>' + g.date.slice(0, 10) + ' · ' + (g.color === 'w' ? 'Weiss' : 'Schwarz') + (g.source === 'coach' ? ' · Stufe ' + g.level : ' · ' + esc(g.source || 'Import')) + '</span><span class="res-' + g.result + '">' +
        (g.result === 'win' ? 'Sieg' : g.result === 'loss' ? 'Niederlage' : 'Remis') + (g.accuracy !== null && g.accuracy !== undefined ? ' · ' + pct(g.accuracy) : '') + '</span></li>';
    });
    $('glist').innerHTML = gl || '<li>Noch keine Partien.</li>';
    $('trainCount').hidden = !data.puzzles.length; $('trainCount').textContent = data.puzzles.filter(function (z) { return z.ok < 2; }).length;
  }
  $('glist').addEventListener('click', function (e) {
    var li = e.target.closest('li[data-id]'); if (!li) return;
    var g = data.games.filter(function (x) { return x.id === li.dataset.id; })[0];
    if (g) openReview(g, 'Partie vom ' + g.date.slice(0, 10), false);
  });

  /* Daten */
  $('exClaude').addEventListener('click', function () { copyText(ST.exportForClaude(data, L.CLASSES, L.TAGS, 5), $('dataMsg')); });
  $('exFile').addEventListener('click', function () {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    a.download = 'schach-coach-sicherung.json'; document.body.appendChild(a); a.click(); a.remove();
    $('dataMsg').textContent = 'Sicherung gespeichert. Lege die Datei nicht in ein öffentliches Repository.';
  });
  $('imFile').addEventListener('change', function () {
    var f = this.files[0]; if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      try { var d = JSON.parse(rd.result); if (!d || d.v !== 1 || !Array.isArray(d.games)) throw 0; data = d; ST.replace(d); $('dataMsg').textContent = 'Sicherung geladen.'; renderStats(); }
      catch (e) { $('dataMsg').textContent = 'Das ist keine gültige Sicherung.'; }
    };
    rd.readAsText(f);
  });
  $('wipe').addEventListener('click', function () {
    if (!confirm('Alle Partien, Statistiken und Übungen in diesem Browser löschen?')) return;
    data = ST.blank(); ST.replace(data); $('dataMsg').textContent = 'Alles gelöscht.'; setupInit(); renderStats();
  });

  /* ---------- Üben ---------- */
  var tb = new CBoard($('tboard'), $('tarrows'), {
    getTargets: function (sq) {
      if (!T || T.done) return [];
      var seen = {};
      return T.chess.moves({ square: sq, verbose: true }).map(function (m) { return m.to; }).filter(function (t) { if (seen[t]) return false; seen[t] = 1; return true; });
    },
    onMove: function (from, to) {
      var cands = T.chess.moves({ square: from, verbose: true }).filter(function (m) { return m.to === to; });
      if (cands[0] && cands[0].promotion) askPromo(T.chess.turn(), function (p) { answer(from, to, p); }, 'tpromo');
      else answer(from, to);
    }
  });
  var T = null;
  function pickPuzzle() {
    var open = data.puzzles.filter(function (z) { return z.ok < 2; });
    if (!open.length) return null;
    var pool = open.filter(function (z) { return !T || z.id !== T.z.id; });
    pool = pool.length ? pool : open;
    pool.sort(function (a, b) { return (b.fail - b.ok) - (a.fail - a.ok); });
    return pool[Math.floor(Math.random() * Math.min(3, pool.length))];
  }
  function startTrain() {
    var z = pickPuzzle();
    $('trainBody').hidden = !z;
    $('trainIntro').textContent = z ? 'Finde den besseren Zug. Diese Stellungen stammen aus deinen eigenen Fehlern.' :
      (data.puzzles.length ? 'Alle Aufgaben gelöst. Spiele weitere Partien für neue Aufgaben.' : 'Noch keine Aufgaben. Nach deiner ersten ausgewerteten Partie erscheinen hier deine Fehler als Übungen.');
    if (!z) { T = null; return; }
    var c = new Chess(z.fen);
    T = { z: z, chess: c, done: false, tries: 0 };
    $('trainSide').textContent = (c.turn() === 'w' ? 'Weiss' : 'Schwarz') + ' am Zug';
    $('trainInfo').textContent = L.TAGS[z.tag] ? L.TAGS[z.tag].title : '';
    $('tmsg').innerHTML = '';
    tb.set({ fen: z.fen, flip: c.turn() === 'b', last: null, check: checkSq(c), badge: null, reset: true });
    tb.arrows([]);
  }
  function answer(from, to, promo) {
    var uci = from + to + (promo || ''), z = T.z;
    if (uci === z.best) {
      z.ok++; T.done = true; ST.save();
      var m = T.chess.move({ from: from, to: to, promotion: promo });
      tb.set({ fen: T.chess.fen(), last: [from, to], check: null, reset: true });
      $('tmsg').innerHTML = '<span class="tag" style="color:' + L.CLASSES.best.color + '">★ Richtig:</span> ' + esc(m.san) + (L.TAGS[z.tag] ? '<br>' + esc(L.TAGS[z.tag].tip) : '');
    } else {
      T.tries++; z.fail++; ST.save();
      var sanTry = uciSan(z.fen, uci);
      $('tmsg').innerHTML = '<span class="tag" style="color:' + L.CLASSES.mistake.color + '">Nicht ganz:</span> ' + esc(sanTry) + ' ist es nicht.' + (T.tries >= 2 ? ' Tipp: Der Zug beginnt auf ' + esc(z.best.slice(0, 2)) + '.' : ' Versuch es nochmal.');
      tb.set({ reset: true });
    }
  }
  $('tshow').addEventListener('click', function () {
    if (!T) return;
    T.z.fail++; ST.save(); T.done = true;
    tb.arrows([{ from: T.z.best.slice(0, 2), to: T.z.best.slice(2, 4), color: '#5ba03f' }]);
    $('tmsg').innerHTML = 'Lösung: <b>' + esc(T.z.bestSan || uciSan(T.z.fen, T.z.best)) + '</b>.' + (L.TAGS[T.z.tag] ? '<br>' + esc(L.TAGS[T.z.tag].tip) : '');
  });
  $('tnext').addEventListener('click', startTrain);

  /* ---------- Import ---------- */
  function gameFromPgn(pgn, color, source, extra) {
    var c = new Chess();
    if (!c.load_pgn(pgn)) throw new Error('PGN nicht lesbar');
    var hist = c.history({ verbose: true });
    if (hist.length < 4) throw new Error('Partie zu kurz');
    var h = c.header(), res = h.Result;
    var r = res === '1/2-1/2' ? 'draw' : ((res === '1-0') === (color === 'w') && (res === '1-0' || res === '0-1')) ? 'win' : (res === '1-0' || res === '0-1') ? 'loss' : 'draw';
    var g = { id: ST.uid(), date: (extra && extra.date) || new Date().toISOString(), color: color, level: 0, result: r, source: source,
      plies: hist.map(function (m) { return { uci: m.from + m.to + (m.promotion || ''), san: m.san }; }) };
    if (extra && extra.cc !== undefined) g.cc = extra.cc;
    return g;
  }
  async function importGame(g, msgEl) {
    if (data.games.length && g.cc && data.games.some(function (x) { return x.cc && x.cc.url === g.cc.url; })) { msgEl.textContent = 'Diese Partie ist schon importiert.'; return; }
    opp.init(); ana.init();
    await openReview(g, 'Importierte Partie', true);
  }
  $('pgnGo').addEventListener('click', function () {
    try { var g = gameFromPgn($('pgnIn').value, $('pgnSide').value, 'PGN'); $('pgnMsg').textContent = ''; importGame(g, $('pgnMsg')); }
    catch (e) { $('pgnMsg').textContent = e.message; }
  });

  var ccGames = [];
  $('ccUser').value = data.settings.cc || '';
  async function ccFetch(url) {
    var r = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(r.status === 404 ? 'Benutzer nicht gefunden.' : 'Chess.com antwortet mit Fehler ' + r.status + '.');
    return r.json();
  }
  $('ccLoad').addEventListener('click', async function () {
    var u = $('ccUser').value.trim().toLowerCase(), msg = $('ccMsg');
    if (!/^[a-z0-9_-]{2,40}$/.test(u)) { msg.textContent = 'Bitte einen gültigen Benutzernamen eingeben.'; return; }
    msg.textContent = 'Lade Partien …'; $('ccList').innerHTML = '';
    try {
      var arch = await ccFetch('https://api.chess.com/pub/player/' + encodeURIComponent(u) + '/games/archives');
      var months = (arch.archives || []).slice(-2).reverse(), all = [];
      for (var i = 0; i < months.length; i++) { var m = await ccFetch(months[i]); all = all.concat(m.games || []); }
      ccGames = all.filter(function (g) { return g.rules === 'chess' && g.pgn; }).map(function (g) {
        var mine = g.white.username.toLowerCase() === u ? 'w' : 'b', me = g[mine === 'w' ? 'white' : 'black'], op = g[mine === 'w' ? 'black' : 'white'];
        return { pgn: g.pgn, color: mine, url: g.url, end: g.end_time, tc: g.time_class, opp: op.username, oppRating: op.rating, res: me.result,
          acc: g.accuracies ? g.accuracies[mine === 'w' ? 'white' : 'black'] : null };
      });
      data.settings.cc = u; ST.save();
      msg.textContent = ccGames.length ? ccGames.length + ' Partien aus den letzten zwei Monaten. Tippe eine an, um sie auszuwerten.' : 'Keine Partien in den letzten zwei Monaten gefunden.';
      renderCc();
    } catch (e) { msg.textContent = (e && e.message && e.message.indexOf('Failed') < 0) ? e.message : 'Konnte Chess.com nicht erreichen. Prüfe die Verbindung und den Namen.'; }
  });
  function renderCc() {
    var list = ccGames.slice();
    if ($('ccSort').checked) list.sort(function (a, b) { return (b.acc === null ? -1 : b.acc) - (a.acc === null ? -1 : a.acc); });
    else list.sort(function (a, b) { return b.end - a.end; });
    $('ccList').innerHTML = list.slice(0, 40).map(function (g) {
      var i = ccGames.indexOf(g), win = g.res === 'win';
      return '<li data-i="' + i + '"><span>' + new Date(g.end * 1000).toISOString().slice(0, 10) + ' · ' + g.tc + ' · gegen ' + esc(g.opp) + ' (' + g.oppRating + ')</span><span class="' + (win ? 'res-win' : g.res === 'checkmated' || g.res === 'resigned' || g.res === 'timeout' || g.res === 'abandoned' ? 'res-loss' : '') + '">' +
        (win ? 'Sieg' : ['checkmated', 'resigned', 'timeout', 'abandoned'].indexOf(g.res) >= 0 ? 'Niederlage' : 'Remis') + (g.acc ? ' · ' + pct(g.acc) : '') + '</span></li>';
    }).join('');
  }
  $('ccSort').addEventListener('change', renderCc);
  $('ccList').addEventListener('click', function (e) {
    var li = e.target.closest('li[data-i]'); if (!li) return;
    var cg = ccGames[+li.dataset.i];
    try {
      var g = gameFromPgn(cg.pgn, cg.color, 'chess.com', { date: new Date(cg.end * 1000).toISOString(), cc: { url: cg.url, acc: cg.acc } });
      var rr = cg.res === 'win' ? 'win' : ['checkmated', 'resigned', 'timeout', 'abandoned'].indexOf(cg.res) >= 0 ? 'loss' : 'draw';
      g.result = rr;
      importGame(g, $('ccMsg'));
    } catch (err) { $('ccMsg').textContent = err.message; }
  });

  /* ---------- Start ---------- */
  setupInit();
  renderStats();
  window.__coach = { data: function () { return data; }, evalPos: evalPos, G: function () { return G; }, R: function () { return R; } };
})();
