/* Schachbrett-Anzeige: Figuren, Markierungen, Pfeile, Tippen und Ziehen. */
(function (root) {
  'use strict';

  var FILES = 'abcdefgh';
  var NS = 'http://www.w3.org/2000/svg';

  function CBoard(el, svg, opts) {
    this.el = el; this.svg = svg; this.opts = opts || {};
    this.flip = false; this.fen = ''; this.last = null; this.sel = null; this.targets = [];
    this.check = null; this.badge = null; this.locked = false;
    el.classList.add('cb');
    var self = this;
    el.addEventListener('pointerdown', function (e) { self._down(e); });
    el.addEventListener('pointerup', function (e) { self._up(e); });
    el.addEventListener('pointercancel', function () { self._ghostOff(); self.drag = null; });
    el.addEventListener('pointermove', function (e) { self._move(e); });
  }

  CBoard.prototype.sqAt = function (e) {
    var t = document.elementFromPoint(e.clientX, e.clientY);
    while (t && t !== this.el && !(t.dataset && t.dataset.sq)) t = t.parentNode;
    return t && t.dataset ? t.dataset.sq : null;
  };

  CBoard.prototype._down = function (e) {
    if (this.locked) return;
    var s = this.sqAt(e);
    if (!s) return;
    var self = this;
    if (this.sel && this.targets.indexOf(s) >= 0) { this._try(this.sel, s); return; }
    var t = this.opts.getTargets ? this.opts.getTargets(s) : [];
    if (t.length) {
      this.sel = s; this.targets = t; this.drag = { from: s, x: e.clientX, y: e.clientY, moved: false };
      this.render();
      try { this.el.setPointerCapture(e.pointerId); } catch (x) { /* egal */ }
    } else { this.sel = null; this.targets = []; this.render(); }
  };
  CBoard.prototype._move = function (e) {
    if (!this.drag) return;
    if (!this.drag.moved && Math.abs(e.clientX - this.drag.x) + Math.abs(e.clientY - this.drag.y) < 6) return;
    this.drag.moved = true;
    var r = this.el.getBoundingClientRect(), w = r.width / 8;
    if (!this.ghost) {
      var src = this.el.querySelector('[data-sq="' + this.drag.from + '"] .pc');
      if (!src) return;
      this.ghost = src.cloneNode(true);
      this.ghost.className += ' ghost';
      this.ghost.style.width = this.ghost.style.height = w + 'px';
      this.ghost.style.position = 'fixed';
      this.ghost.style.pointerEvents = 'none';
      this.ghost.style.zIndex = 20;
      document.body.appendChild(this.ghost);
      src.style.opacity = '.3';
    }
    this.ghost.style.left = (e.clientX - w / 2) + 'px';
    this.ghost.style.top = (e.clientY - w / 2) + 'px';
  };
  CBoard.prototype._ghostOff = function () {
    if (this.ghost && this.ghost.parentNode) this.ghost.parentNode.removeChild(this.ghost);
    this.ghost = null;
  };
  CBoard.prototype._up = function (e) {
    var d = this.drag; this.drag = null;
    var hadGhost = !!this.ghost;
    this._ghostOff();
    if (!d) return;
    var s = this.sqAt(e);
    if (d.moved && s && s !== d.from && this.targets.indexOf(s) >= 0) this._try(d.from, s);
    else if (hadGhost) this.render();
  };
  CBoard.prototype._try = function (from, to) {
    this.sel = null; this.targets = [];
    if (this.opts.onMove) this.opts.onMove(from, to);
    this.render();
  };

  /* state: {fen, flip, last:[from,to], check:'e1', badge:{sq, cls, sym, color}} */
  CBoard.prototype.set = function (st) {
    if (st.fen !== undefined) this.fen = st.fen;
    if (st.flip !== undefined) this.flip = st.flip;
    if ('last' in st) this.last = st.last;
    if ('check' in st) this.check = st.check;
    if ('badge' in st) this.badge = st.badge;
    if (st.reset) { this.sel = null; this.targets = []; }
    this.render();
  };

  CBoard.prototype.render = function () {
    var rows = this.fen.split(' ')[0].split('/'), pcs = {}, r, f, i;
    for (r = 0; r < 8; r++) {
      f = 0;
      for (i = 0; i < rows[r].length; i++) {
        var c = rows[r][i];
        if (/\d/.test(c)) f += +c;
        else { pcs[FILES[f] + (8 - r)] = (c === c.toUpperCase() ? 'w' : 'b') + c.toUpperCase(); f++; }
      }
    }
    var html = '', self = this;
    for (var rr = 0; rr < 8; rr++) {
      for (var ff = 0; ff < 8; ff++) {
        var file = this.flip ? 7 - ff : ff, rank = this.flip ? rr + 1 : 8 - rr, name = FILES[file] + rank;
        var light = (file + rank) % 2 === 1;
        var cls = 'cs ' + (light ? 'l' : 'd');
        if (this.last && (this.last[0] === name || this.last[1] === name)) cls += ' last';
        if (this.sel === name) cls += ' selc';
        if (this.check === name) cls += ' chk';
        var tgt = this.targets.indexOf(name) >= 0;
        if (tgt) cls += pcs[name] ? ' tcap' : ' tmove';
        html += '<div class="' + cls + '" data-sq="' + name + '">';
        if (pcs[name]) html += '<div class="pc ' + pcs[name] + '"></div>';
        if (this.badge && this.badge.sq === name) html += '<span class="badge" style="background:' + this.badge.color + '">' + this.badge.sym + '</span>';
        if (ff === 0) html += '<i class="co r">' + rank + '</i>';
        if (rr === 7) html += '<i class="co f">' + FILES[file] + '</i>';
        html += '</div>';
      }
    }
    this.el.innerHTML = html;
    if (this.svg && this._arrows) this.arrows(this._arrows);
  };

  CBoard.prototype._xy = function (sq) {
    var file = FILES.indexOf(sq[0]), rank = +sq[1];
    var x = this.flip ? 7 - file : file, y = this.flip ? rank - 1 : 8 - rank;
    return [x * 100 + 50, y * 100 + 50];
  };

  /* list: [{from,to,color}] */
  CBoard.prototype.arrows = function (list) {
    this._arrows = list || [];
    if (!this.svg) return;
    var s = '';
    this._arrows.forEach(function (a, n) {
      var p = this._xy(a.from), q = this._xy(a.to);
      var dx = q[0] - p[0], dy = q[1] - p[1], len = Math.sqrt(dx * dx + dy * dy) || 1;
      var ux = dx / len, uy = dy / len, head = 34;
      var ex = q[0] - ux * head, ey = q[1] - uy * head;
      var sx = p[0] + ux * 18, sy = p[1] + uy * 18;
      var px = -uy * 22, py = ux * 22;
      s += '<g opacity=".82" fill="' + a.color + '" stroke="' + a.color + '">' +
        '<line x1="' + sx + '" y1="' + sy + '" x2="' + ex + '" y2="' + ey + '" stroke-width="14" stroke-linecap="round"/>' +
        '<polygon stroke="none" points="' + q[0] + ',' + q[1] + ' ' + (ex + px) + ',' + (ey + py) + ' ' + (ex - px) + ',' + (ey - py) + '"/></g>';
    }, this);
    this.svg.innerHTML = s;
  };

  root.CBoard = CBoard;
})(window);
