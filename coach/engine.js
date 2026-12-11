/* Stockfish-Wrapper: ein Web Worker, Aufträge laufen nacheinander.
 * Ergebnisse: Zeilen (MultiPV) mit Zug, Bewertung aus Sicht von Weiss und Hauptvariante. */
(function (root) {
  'use strict';

  var MATE = 10000;

  function startWorker(url) {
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

  function Engine(base) {
    this.base = base;
    this.worker = null;
    this.kind = '';
    this.queue = [];
    this.busy = false;
    this.ready = null;
  }

  Engine.prototype.init = function () {
    var self = this;
    if (this.ready) return this.ready;
    this.ready = startWorker(this.base + 'stockfish.wasm.js')
      .then(function (w) { self.kind = 'WebAssembly'; return w; })
      .catch(function () {
        return startWorker(self.base + 'stockfish.js').then(function (w) { self.kind = 'asm.js'; return w; });
      })
      .then(function (w) { self.worker = w; return self; });
    return this.ready;
  };

  /* opts: {multipv, movetime, depth}  ->  Promise({lines:[{multipv,uci,cp,mate,pv,depth}], best}) */
  Engine.prototype.search = function (fen, opts) {
    var self = this;
    return new Promise(function (resolve, reject) {
      self.queue.push({ fen: fen, opts: opts || {}, resolve: resolve, reject: reject });
      self._next();
    });
  };

  Engine.prototype._next = function () {
    var self = this;
    if (this.busy || !this.queue.length) return;
    this.busy = true;
    var job = this.queue.shift();
    this.init().then(function (eng) {
      var w = eng.worker, lines = {}, turn = job.fen.split(' ')[1] === 'b' ? -1 : 1;
      w.onmessage = function (e) {
        var s = String(e.data);
        if (s.indexOf('info') === 0 && s.indexOf(' pv ') > 0) {
          if (/(lowerbound|upperbound)/.test(s)) return;
          var sc = /score (cp|mate) (-?\d+)/.exec(s);
          if (!sc) return;
          var mp = /multipv (\d+)/.exec(s), d = /depth (\d+)/.exec(s);
          var idx = mp ? +mp[1] : 1;
          var pv = s.split(' pv ')[1].trim().split(' ');
          var cp, mate = null;
          if (sc[1] === 'mate') { mate = +sc[2] * turn; cp = (mate > 0 ? 1 : -1) * (MATE - Math.min(Math.abs(mate), 99) * 10); }
          else cp = +sc[2] * turn;
          lines[idx] = { multipv: idx, uci: pv[0], cp: cp, mate: mate, pv: pv, depth: d ? +d[1] : 0 };
        } else if (s.indexOf('bestmove') === 0) {
          var arr = Object.keys(lines).map(Number).sort(function (a, b) { return a - b; }).map(function (k) { return lines[k]; });
          var bm = s.split(' ')[1];
          self.busy = false;
          w.onmessage = null;
          job.resolve({ lines: arr, best: bm && bm !== '(none)' ? bm : null });
          self._next();
        }
      };
      w.postMessage('stop');
      w.postMessage('setoption name MultiPV value ' + (job.opts.multipv || 1));
      w.postMessage('position fen ' + job.fen);
      if (job.opts.depth) w.postMessage('go depth ' + job.opts.depth + (job.opts.movetime ? ' movetime ' + job.opts.movetime : ''));
      else w.postMessage('go movetime ' + (job.opts.movetime || 500));
    }).catch(function (err) {
      self.busy = false;
      job.reject(err);
      self._next();
    });
  };

  root.CoachEngine = { Engine: Engine, MATE: MATE };
})(window);
