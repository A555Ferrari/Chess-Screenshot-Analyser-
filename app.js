/* Schach-Screenshot-Analyse
 * Screenshot -> Brett markieren -> Figuren erkennen (ONNX) -> Stockfish.
 * Alles läuft lokal im Browser. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var GLYPH = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
  var ORDER = ['K', 'Q', 'R', 'B', 'N', 'P'];

  var state = {
    grid: null,          // 8x8, grid[row][col], row 0 = oben im Screenshot, '1' = leer
    flip: false,         // true: Schwarz unten im Screenshot
    flipManual: false,
    brush: null,         // gewählte Figur in der Palette ('1' = Radierer)
    hl: [],              // hervorgehobene Felder [row,col]
    arrow: null          // {from:[row,col], to:[row,col]}
  };
  var session = null;
  // Klassen in der Reihenfolge der Modell-Ausgabe (alphabetisch nach Schlüssel).
  var CLASSES = ['b', 'k', 'n', 'p', 'q', 'r', '1', 'B', 'K', 'N', 'P', 'Q', 'R'];
  var recogToken = 0;

  /* ---------- Modell laden ---------- */
  ort.env.wasm.wasmPaths = new URL('vendor/ort/', document.baseURI).href;
  ort.env.wasm.numThreads = 1;
  ort.InferenceSession.create('vendor/model/chess_piece_classifier.onnx', { executionProviders: ['wasm'] })
    .then(function (m) {
      session = m;
      $('modelStatus').textContent = 'Erkennungsmodell bereit.';
      if (crop.img) recognize();
    })
    .catch(function (e) {
      $('modelStatus').innerHTML = '<span class="err">Modell konnte nicht geladen werden: ' + e + '</span>';
    });

  /* ---------- Bild laden ---------- */
  var drop = $('drop');
  $('file').addEventListener('change', function (e) { if (e.target.files[0]) loadFile(e.target.files[0]); });
  ['dragover', 'dragenter'].forEach(function (t) {
    drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add('over'); });
  });
  ['dragleave', 'drop'].forEach(function (t) {
    drop.addEventListener(t, function () { drop.classList.remove('over'); });
  });
  drop.addEventListener('drop', function (e) {
    e.preventDefault();
    if (e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]);
  });
  document.addEventListener('paste', function (e) {
    var items = (e.clipboardData && e.clipboardData.items) || [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') === 0) { loadFile(items[i].getAsFile()); break; }
    }
  });

  function loadFile(file) {
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () { setImage(img); };
    img.onerror = function () { $('modelStatus').innerHTML = '<span class="err">Bild konnte nicht gelesen werden.</span>'; };
    img.src = url;
  }

  /* ---------- Zuschneiden ---------- */
  var crop = { img: null, w: 0, h: 0, x: 0, y: 0, s: 100, scale: 1 };
  var cv = $('crop');
  var drag = null;

  function setImage(img) {
    crop.img = img;
    crop.w = img.naturalWidth || img.width;
    crop.h = img.naturalHeight || img.height;
    fullSquare();
    $('step2').hidden = false;
    $('step3').hidden = false;
    $('step4').hidden = false;
    $('step2').scrollIntoView({ behavior: 'smooth', block: 'start' });
    recognize();
  }

  function fullSquare() {
    crop.s = Math.min(crop.w, crop.h);
    crop.x = (crop.w - crop.s) / 2;
    crop.y = (crop.h - crop.s) / 2;
    drawCrop();
  }

  function clampCrop() {
    crop.s = Math.max(64, Math.min(crop.s, crop.w, crop.h));
    crop.x = Math.max(0, Math.min(crop.x, crop.w - crop.s));
    crop.y = Math.max(0, Math.min(crop.y, crop.h - crop.s));
  }

  function drawCrop() {
    if (!crop.img) return;
    var maxW = Math.min(cv.parentNode.clientWidth || 480, 560);
    crop.scale = Math.min(maxW / crop.w, 560 / crop.h);
    cv.width = Math.round(crop.w * crop.scale);
    cv.height = Math.round(crop.h * crop.scale);
    var c = cv.getContext('2d');
    c.drawImage(crop.img, 0, 0, cv.width, cv.height);
    var r = { x: crop.x * crop.scale, y: crop.y * crop.scale, s: crop.s * crop.scale };
    c.fillStyle = 'rgba(0,0,0,.55)';
    c.fillRect(0, 0, cv.width, r.y);
    c.fillRect(0, r.y + r.s, cv.width, cv.height - r.y - r.s);
    c.fillRect(0, r.y, r.x, r.s);
    c.fillRect(r.x + r.s, r.y, cv.width - r.x - r.s, r.s);
    c.strokeStyle = '#ffd400';
    c.lineWidth = 2;
    c.strokeRect(r.x + 1, r.y + 1, r.s - 2, r.s - 2);
    c.fillStyle = '#ffd400';
    c.fillRect(r.x + r.s - 26, r.y + r.s - 26, 26, 26);
  }

  function pos(e) {
    var b = cv.getBoundingClientRect();
    return { x: (e.clientX - b.left) * (cv.width / b.width) / crop.scale,
             y: (e.clientY - b.top) * (cv.height / b.height) / crop.scale };
  }

  cv.addEventListener('pointerdown', function (e) {
    var p = pos(e);
    var hs = 32 / crop.scale;
    if (p.x > crop.x + crop.s - hs && p.x < crop.x + crop.s + hs / 2 &&
        p.y > crop.y + crop.s - hs && p.y < crop.y + crop.s + hs / 2) {
      drag = { mode: 'resize' };
    } else if (p.x >= crop.x && p.x <= crop.x + crop.s && p.y >= crop.y && p.y <= crop.y + crop.s) {
      drag = { mode: 'move', dx: p.x - crop.x, dy: p.y - crop.y };
    } else {
      return;
    }
    cv.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  cv.addEventListener('pointermove', function (e) {
    if (!drag) return;
    var p = pos(e);
    if (drag.mode === 'move') {
      crop.x = p.x - drag.dx;
      crop.y = p.y - drag.dy;
    } else {
      crop.s = Math.max(p.x - crop.x, p.y - crop.y);
    }
    clampCrop();
    drawCrop();
  });
  function endDrag() { if (drag) { drag = null; recognize(); } }
  cv.addEventListener('pointerup', endDrag);
  cv.addEventListener('pointercancel', endDrag);

  document.querySelector('.tools').addEventListener('click', function (e) {
    var a = e.target.getAttribute && e.target.getAttribute('data-act');
    if (!a) return;
    var step = crop.s * 0.01, grow = crop.s * 0.03;
    if (a === 'full') { fullSquare(); recognize(); return; }
    if (a === 'bigger') { crop.x -= grow / 2; crop.y -= grow / 2; crop.s += grow; }
    if (a === 'smaller') { crop.x += grow / 2; crop.y += grow / 2; crop.s -= grow; }
    if (a === 'up') crop.y -= step * 2;
    if (a === 'down') crop.y += step * 2;
    if (a === 'left') crop.x -= step * 2;
    if (a === 'right') crop.x += step * 2;
    clampCrop(); drawCrop(); recognize();
  });
  window.addEventListener('resize', drawCrop);

  /* ---------- Erkennung ---------- */
  // Liefert ein 512x512-Canvas mit dem ausgerichteten Brett.
  function alignedBoard(c) {
    var out = document.createElement('canvas');
    out.width = out.height = 512;
    var ctx = out.getContext('2d');
    var ok = false;
    try {
      processLoadedImage(c);   // vendor/chessboard_detection.js: sucht die Gitterlinien, setzt global `bbox`
      var k = c.width / 512;   // Erkennung arbeitet auf 512 px Breite
      var bw = bbox.tr.x - bbox.tl.x, bh = bbox.bl.y - bbox.tl.y;
      var rel = bw / 512;
      ok = rel > 0.85 && rel < 1.02 && Math.abs(bw - bh) < 0.04 * bw &&
           bbox.tl.x >= -4 && bbox.tl.y >= -4;
      if (ok) ctx.drawImage(c, bbox.tl.x * k, bbox.tl.y * k, bw * k, bh * k, 0, 0, 512, 512);
    } catch (e) { ok = false; }
    if (!ok) ctx.drawImage(c, 0, 0, c.width, c.height, 0, 0, 512, 512);
    var rc = $('resultCanvas');
    rc.width = rc.height = 256;
    rc.getContext('2d').drawImage(out, 0, 0, 256, 256);
    return out;
  }

  function recognize() {
    if (!session || !crop.img) return;
    var token = ++recogToken;
    var c = document.createElement('canvas');
    c.width = c.height = Math.max(64, Math.round(crop.s));
    c.getContext('2d').drawImage(crop.img, crop.x, crop.y, crop.s, crop.s, 0, 0, c.width, c.height);
    var board512 = alignedBoard(c);
    var data = new Float32Array(64 * 3 * 64 * 64);
    var tile = document.createElement('canvas');
    tile.width = tile.height = 64;
    var tctx = tile.getContext('2d');
    for (var r = 0; r < 8; r++) for (var f = 0; f < 8; f++) {
      tctx.drawImage(board512, f * 64, r * 64, 64, 64, 0, 0, 64, 64);
      var px = tctx.getImageData(0, 0, 64, 64).data;
      var base = (r * 8 + f) * 3 * 4096;
      for (var i = 0; i < 4096; i++) {
        data[base + i] = px[i * 4] / 255;
        data[base + 4096 + i] = px[i * 4 + 1] / 255;
        data[base + 8192 + i] = px[i * 4 + 2] / 255;
      }
    }
    var feeds = {};
    feeds[session.inputNames[0]] = new ort.Tensor('float32', data, [64, 3, 64, 64]);
    session.run(feeds).then(function (res) {
      if (token !== recogToken) return;
      var out = res[session.outputNames[0]].data;
      var grid = [], conf = [];
      for (var r = 0; r < 8; r++) {
        grid[r] = []; conf[r] = [];
        for (var f = 0; f < 8; f++) {
          var o = (r * 8 + f) * 13, best = 0;
          for (var k = 1; k < 13; k++) if (out[o + k] > out[o + best]) best = k;
          // Sicherheit: Das Modell liefert schon Wahrscheinlichkeiten, sonst Softmax.
          var tot = 0;
          for (var k2 = 0; k2 < 13; k2++) tot += out[o + k2];
          var sum = 0;
          if (Math.abs(tot - 1) < 0.02) sum = 1 / Math.max(out[o + best], 1e-6);
          else for (var k3 = 0; k3 < 13; k3++) sum += Math.exp(out[o + k3] - out[o + best]);
          grid[r][f] = CLASSES[best];
          conf[r][f] = 1 / sum;
        }
      }
      state.grid = grid;
      state.conf = conf;
      if (!state.flipManual) state.flip = guessFlip(state.grid);
      syncFlipRadios();
      clearAnalysis();
      render();
    }).catch(function (err) {
      $('modelStatus').innerHTML = '<span class="err">Erkennung fehlgeschlagen: ' + err + '</span>';
    });
  }

  // Weisse Bauern liegen meist weiter unten auf dem Brett als schwarze.
  function guessFlip(g) {
    var w = [], b = [];
    for (var r = 0; r < 8; r++) for (var c = 0; c < 8; c++) {
      if (g[r][c] === 'P') w.push(r); else if (g[r][c] === 'p') b.push(r);
    }
    if (!w.length || !b.length) return state.flip;
    var avg = function (a) { return a.reduce(function (x, y) { return x + y; }, 0) / a.length; };
    return avg(w) < avg(b);
  }

  /* ---------- Brett ---------- */
  var board = $('board');
  function buildBoard() {
    board.innerHTML = '';
    for (var r = 0; r < 8; r++) for (var c = 0; c < 8; c++) {
      var d = document.createElement('div');
      d.className = 'sq ' + ((r + c) % 2 ? 'd' : 'l');
      d.dataset.r = r; d.dataset.c = c;
      board.appendChild(d);
    }
  }
  buildBoard();

  board.addEventListener('click', function (e) {
    var sq = e.target.closest('.sq');
    if (!sq || !state.grid || state.brush === null) return;
    state.grid[+sq.dataset.r][+sq.dataset.c] = state.brush;
    if (state.conf) state.conf[+sq.dataset.r][+sq.dataset.c] = 1;
    clearAnalysis();
    render();
  });

  function render() {
    if (!state.grid) return;
    var sqs = board.children;
    for (var r = 0; r < 8; r++) for (var c = 0; c < 8; c++) {
      var p = state.grid[r][c], el = sqs[r * 8 + c];
      el.className = 'sq ' + ((r + c) % 2 ? 'd' : 'l') +
        (state.conf && state.conf[r][c] < 0.8 ? ' low' : '');
      el.innerHTML = p === '1' ? '' :
        '<span class="p ' + (p === p.toUpperCase() ? 'w' : 'b') + '">' + GLYPH[p.toUpperCase()] + '︎</span>';
    }
    state.hl.forEach(function (h) { sqs[h[0] * 8 + h[1]].classList.add('hl'); });
    drawArrow();
    $('fen').value = currentFen();
    $('lichess').href = 'https://lichess.org/analysis/' + currentFen().replace(/ /g, '_');
    $('flipNote').textContent = state.flipManual ? '' : 'automatisch erkannt, bei Bedarf ändern';
  }

  function buildPalette() {
    var box = $('palette');
    var items = [];
    ['K', 'Q', 'R', 'B', 'N', 'P'].forEach(function (p) { items.push(p); });
    ['k', 'q', 'r', 'b', 'n', 'p'].forEach(function (p) { items.push(p); });
    items.push('1');
    items.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.dataset.p = p;
      b.setAttribute('aria-label', p === '1' ? 'Feld leeren' : 'Figur ' + p);
      b.innerHTML = p === '1' ? '✕' :
        '<span class="p ' + (p === p.toUpperCase() ? 'w' : 'b') + '">' + GLYPH[p.toUpperCase()] + '︎</span>';
      box.appendChild(b);
    });
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      state.brush = state.brush === b.dataset.p ? null : b.dataset.p;
      Array.prototype.forEach.call(box.children, function (x) {
        x.classList.toggle('on', x.dataset.p === state.brush);
      });
    });
  }
  buildPalette();

  /* ---------- FEN ---------- */
  function turn() { return document.querySelector('input[name=turn]:checked').value; }
  function castling() {
    var s = ($('cK').checked ? 'K' : '') + ($('cQ').checked ? 'Q' : '') +
            ($('ck').checked ? 'k' : '') + ($('cq').checked ? 'q' : '');
    return s || '-';
  }
  // Brett in echter Ausrichtung (Weiss unten): bei "Schwarz unten" um 180° drehen.
  function realGrid() {
    var g = state.grid, out = [];
    for (var r = 0; r < 8; r++) {
      out[r] = [];
      for (var c = 0; c < 8; c++) out[r][c] = state.flip ? g[7 - r][7 - c] : g[r][c];
    }
    return out;
  }
  function currentFen() {
    if (!state.grid) return '';
    var rows = realGrid().map(function (row) {
      var s = '', n = 0;
      row.forEach(function (p) {
        if (p === '1') n++; else { if (n) { s += n; n = 0; } s += p; }
      });
      return s + (n ? n : '');
    });
    return rows.join('/') + ' ' + turn() + ' ' + castling() + ' - 0 1';
  }
  function loadFen(fen) {
    var rows = fen.trim().split(/\s+/)[0].split('/');
    if (rows.length !== 8) return false;
    var g = [];
    for (var i = 0; i < 8; i++) {
      var row = [];
      rows[i].split('').forEach(function (ch) {
        if (/[1-8]/.test(ch)) for (var k = 0; k < +ch; k++) row.push('1');
        else if (/[KQRBNPkqrbnp]/.test(ch)) row.push(ch);
      });
      if (row.length !== 8) return false;
      g.push(row);
    }
    var parts = fen.trim().split(/\s+/);
    if (parts[1] === 'b') document.querySelector('input[name=turn][value=b]').checked = true;
    else document.querySelector('input[name=turn][value=w]').checked = true;
    var cs = parts[2] || '-';
    $('cK').checked = cs.indexOf('K') >= 0; $('cQ').checked = cs.indexOf('Q') >= 0;
    $('ck').checked = cs.indexOf('k') >= 0; $('cq').checked = cs.indexOf('q') >= 0;
    state.grid = g; state.conf = null; state.flip = false; state.flipManual = true;
    syncFlipRadios();
    return true;
  }

  function syncFlipRadios() {
    document.querySelector('input[name=flip][value="' + (state.flip ? 1 : 0) + '"]').checked = true;
  }
  Array.prototype.forEach.call(document.querySelectorAll('input[name=flip]'), function (r) {
    r.addEventListener('change', function () {
      state.flip = r.value === '1'; state.flipManual = true; clearAnalysis(); render();
    });
  });
  Array.prototype.forEach.call(document.querySelectorAll('input[name=turn],#cK,#cQ,#ck,#cq'), function (r) {
    r.addEventListener('change', function () { clearAnalysis(); render(); });
  });
  $('fenApply').addEventListener('click', function () {
    if (loadFen($('fen').value)) { $('step3').hidden = false; $('step4').hidden = false; clearAnalysis(); render(); }
    else $('result').innerHTML = '<p class="err">Diese FEN kann ich nicht lesen.</p>';
  });
  $('fenCopy').addEventListener('click', function () {
    var t = $('fen'); t.select();
    try { navigator.clipboard.writeText(t.value); } catch (e) { document.execCommand('copy'); }
  });

  /* ---------- Pfeil / Hervorhebung ---------- */
  // echtes Feld (file 0-7 = a-h, rank 1-8) -> Gitterposition im Screenshot
  function toGrid(file, rank) {
    return state.flip ? [rank - 1, 7 - file] : [8 - rank, file];
  }
  function sqToGrid(s) { return toGrid(s.charCodeAt(0) - 97, +s[1]); }

  function drawArrow() {
    var svg = $('arrow');
    svg.innerHTML = '';
    if (!state.arrow) return;
    var a = state.arrow.from, b = state.arrow.to;
    var f = function (g) { return [g[1] * 100 + 50, g[0] * 100 + 50]; };
    var p = f(a), q = f(b);
    var dx = q[0] - p[0], dy = q[1] - p[1], len = Math.sqrt(dx * dx + dy * dy) || 1;
    var ux = dx / len, uy = dy / len;
    var tipX = q[0] - ux * 12, tipY = q[1] - uy * 12;
    var bx = tipX - ux * 38, by = tipY - uy * 38;
    var nx = -uy * 26, ny = ux * 26;
    svg.innerHTML =
      '<g fill="rgba(235,97,0,.85)" stroke="rgba(235,97,0,.85)">' +
      '<line x1="' + p[0] + '" y1="' + p[1] + '" x2="' + bx + '" y2="' + by + '" stroke-width="16" stroke-linecap="round"/>' +
      '<polygon stroke="none" points="' + tipX + ',' + tipY + ' ' + (bx + nx) + ',' + (by + ny) + ' ' + (bx - nx) + ',' + (by - ny) + '"/>' +
      '</g>';
  }

  /* ---------- Engine ---------- */
  var engine = null, engineReady = null, engineKind = '';
  function makeWorker(url) {
    return new Promise(function (resolve, reject) {
      var w;
      try { w = new Worker(url); } catch (e) { reject(e); return; }
      var timer = setTimeout(function () { w.terminate(); reject(new Error('timeout')); }, 8000);
      w.onerror = function (e) { clearTimeout(timer); w.terminate(); reject(e); };
      w.onmessage = function (e) {
        if (String(e.data).indexOf('uciok') === 0) { clearTimeout(timer); w.onmessage = null; resolve(w); }
      };
      w.postMessage('uci');
    });
  }
  function initEngine() {
    if (engineReady) return engineReady;
    engineReady = makeWorker('vendor/stockfish/stockfish.wasm.js')
      .then(function (w) { engineKind = 'WebAssembly'; return w; })
      .catch(function () {
        return makeWorker('vendor/stockfish/stockfish.js').then(function (w) { engineKind = 'asm.js'; return w; });
      })
      .then(function (w) { engine = w; return w; });
    return engineReady;
  }

  var running = false;
  var lines = {};
  var ownGame = null;

  function clearAnalysis() {
    if (running && engine) engine.postMessage('stop');
    state.arrow = null; state.hl = [];
    $('result').innerHTML = '';
    drawArrow();
    var sqs = board.children;
    for (var i = 0; i < sqs.length; i++) sqs[i].classList.remove('hl');
  }

  function uciToSan(fen, moves, max) {
    var g = new Chess(fen), out = [];
    for (var i = 0; i < moves.length && i < max; i++) {
      var m = moves[i];
      var mv = g.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
      if (!mv) break;
      out.push(mv.san);
    }
    return out;
  }

  function fmtEval(sc, fen) {
    // Stockfish meldet aus Sicht des Spielers am Zug; wir zeigen aus Sicht von Weiss.
    var sign = fen.split(' ')[1] === 'w' ? 1 : -1;
    if (sc.type === 'mate') {
      var v = sc.value * sign;
      return (v > 0 ? 'Matt in ' + v + ' für Weiss' : 'Matt in ' + (-v) + ' für Schwarz');
    }
    var cp = sc.value * sign / 100;
    return (cp > 0 ? '+' : '') + cp.toFixed(2);
  }

  function showResult(fen, final, depth, ms) {
    var keys = Object.keys(lines).map(Number).sort();
    if (!keys.length) return;
    var best = lines[keys[0]];
    var san = uciToSan(fen, best.pv, 1)[0];
    var html = '<div><span class="best">' + (san || best.pv[0]) + '</span>' +
      '<span class="eval">' + fmtEval(best.score, fen) + '</span></div>';
    html += '<ul class="lines">';
    keys.forEach(function (k) {
      var l = lines[k];
      html += '<li><b>' + fmtEval(l.score, fen) + '</b>' + uciToSan(fen, l.pv, 8).join(' ') + '</li>';
    });
    html += '</ul><div class="meta">Tiefe ' + depth + (final ? ', fertig' : ', rechnet …') +
      ' · Stockfish 10 (' + engineKind + ')</div>';
    $('result').innerHTML = html;
    var m = best.pv[0];
    if (m) {
      state.arrow = { from: sqToGrid(m.slice(0, 2)), to: sqToGrid(m.slice(2, 4)) };
      state.hl = [sqToGrid(m.slice(0, 2)), sqToGrid(m.slice(2, 4))];
      render();
    }
  }

  function setRunning(r) {
    running = r;
    $('go').disabled = r; $('stop').hidden = !r;
  }

  $('go').addEventListener('click', function () {
    if (!state.grid) return;
    var fen = currentFen();
    var game;
    try { game = new Chess(fen); } catch (e) { game = null; }
    var v = game && game.validate_fen ? game.validate_fen(fen) : { valid: true };
    if (!game || !v.valid) {
      $('result').innerHTML = '<p class="err">Die Stellung ist nicht gültig' +
        (v.error ? ' (' + v.error + ')' : '') + '. Prüfe, ob beide Könige auf dem Brett sind und die Figuren stimmen.</p>';
      return;
    }
    if (game.game_over()) {
      $('result').innerHTML = '<p>' + (game.in_checkmate() ? 'Die Stellung ist Matt.' : 'Die Stellung ist Remis (Patt oder Material).') + '</p>';
      return;
    }
    var ms = +$('time').value;
    $('result').innerHTML = '<p class="meta">Engine startet …</p>';
    setRunning(true);
    initEngine().then(function (w) {
      lines = {};
      var depth = 0, finished = false, last = 0;
      w.onmessage = function (e) {
        var s = String(e.data);
        if (s.indexOf('info') === 0 && s.indexOf(' pv ') > 0) {
          var mp = /multipv (\d+)/.exec(s), sc = /score (cp|mate) (-?\d+)/.exec(s), d = /depth (\d+)/.exec(s);
          if (!sc) return;
          if (/(lowerbound|upperbound)/.test(s)) return;
          var idx = mp ? +mp[1] : 1;
          lines[idx] = { score: { type: sc[1], value: +sc[2] }, pv: s.split(' pv ')[1].trim().split(' ') };
          if (d) depth = Math.max(depth, +d[1]);
          if (Date.now() - last > 400) { last = Date.now(); showResult(fen, false, depth); }
        } else if (s.indexOf('bestmove') === 0 && !finished) {
          finished = true;
          showResult(fen, true, depth);
          setRunning(false);
        }
      };
      w.postMessage('stop');
      w.postMessage('ucinewgame');
      w.postMessage('setoption name MultiPV value 3');
      w.postMessage('position fen ' + fen);
      w.postMessage('go movetime ' + ms);
    }).catch(function (err) {
      setRunning(false);
      $('result').innerHTML = '<p class="err">Engine konnte nicht gestartet werden: ' + err + '</p>';
    });
  });
  $('stop').addEventListener('click', function () { if (engine) engine.postMessage('stop'); });
})();
