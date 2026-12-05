/* Vela Voice Studio — clone progress panel, convenience API.
   The CSS drives all visuals from data-state on each .cp-step, so this file is
   optional: the site agent can set the attributes from its own clone flow and
   skip this JS entirely.

   window.VelaCloneProgress
     .init(rootEl, opts)            wire up one panel
     .set(index, state, message?)   state: pending | active | done | error
     .percent(n)                    move the bar directly
     .startTimer() / .stopTimer()
     .reset()                       everything back to pending
     .mapEngineState(str)           maps common engine strings to a step index
*/
(function () {
  'use strict';

  var STATES = ['pending', 'active', 'done', 'error'];

  function panel(root) {
    var steps = Array.prototype.slice.call(root.querySelectorAll('.cp-step'));
    var fill = root.querySelector('[data-cp-fill]');
    var bar = root.querySelector('.cp-bar');
    var foot = root.querySelector('[data-cp-foot]');
    var timerEl = root.querySelector('[data-cp-timer]');
    var started = null;
    var tick = null;

    function paint() {
      var done = steps.filter(function (s) { return s.dataset.state === 'done'; }).length;
      var pct = steps.length ? Math.round((done / steps.length) * 100) : 0;
      if (fill) fill.style.width = pct + '%';
      if (bar) bar.setAttribute('aria-valuenow', String(pct));
    }

    function setTimerText() {
      if (!timerEl || !started) return;
      var s = Math.floor((Date.now() - started) / 1000);
      var m = String(Math.floor(s / 60)).padStart(2, '0');
      var ss = String(s % 60).padStart(2, '0');
      timerEl.textContent = m + ':' + ss;
    }

    return {
      set: function (i, state, message) {
        var el = steps[i];
        if (!el || STATES.indexOf(state) === -1) return;
        el.dataset.state = state;
        if (message) {
          var small = el.querySelector('small');
          if (small) small.textContent = message;
        }
        paint();
      },
      percent: function (n) {
        if (fill) fill.style.width = Math.max(0, Math.min(100, n)) + '%';
        if (bar) bar.setAttribute('aria-valuenow', String(Math.round(n)));
      },
      startTimer: function () {
        started = Date.now();
        setTimerText();
        if (tick) clearInterval(tick);
        tick = setInterval(setTimerText, 1000);
      },
      stopTimer: function () {
        if (tick) clearInterval(tick);
        tick = null;
      },
      reset: function () {
        steps.forEach(function (s) { s.dataset.state = 'pending'; });
        paint();
        if (timerEl) timerEl.textContent = '00:00';
      },
      setFoot: function (text) { if (foot) foot.textContent = text; },
      paint: paint
    };
  }

  var current = null;

  window.VelaCloneProgress = {
    init: function (root, opts) {
      current = panel(root);
      current.paint();
      if (opts && opts.startTimer) current.startTimer();
      return current;
    },
    set: function (i, state, msg) { if (current) current.set(i, state, msg); },
    percent: function (n) { if (current) current.percent(n); },
    startTimer: function () { if (current) current.startTimer(); },
    stopTimer: function () { if (current) current.stopTimer(); },
    reset: function () { if (current) current.reset(); },
    setFoot: function (t) { if (current) current.setFoot(t); },
    /* Map the strings a clone backend usually returns onto a step index. */
    mapEngineState: function (s) {
      s = String(s || '').toLowerCase();
      if (/upload|received|sample/.test(s)) return 0;
      if (/clean|normal|denoise|prep/.test(s)) return 1;
      if (/train|clone|synth|model/.test(s)) return 2;
      if (/ready|first|preview|done|complete/.test(s)) return 3;
      return -1;
    }
  };
})();
