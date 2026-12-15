/* HappyHearts Main — Payroll (Dashboard tab, Admin only). Simple view: Name · Hours · Rate · Salary, one 15-day period at a time.
   Hours come from Time In / Time Out, counted only inside each person's schedule for that day; overtime only when approved.
   Tapping a name shows the days to check (late, undertime, overtime, absent, no Time Out). Schedules open in a pop-up. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  var MAP = { payroll: 'get', payRate: 'rate', payWeek: 'week', payDay: 'day' };
  var call = function (a, x) { return window.HHC.run('payroll', window.HHC.pin(), MAP[a], x || {}); };
  var peso = function (n) { return '₱' + (Number(n) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var hrs = function (m) { return ((Number(m) || 0) / 60).toFixed(2); };
  var dur = function (m) { m = Math.round(m || 0); var h = Math.floor(m / 60), x = m % 60; return h ? h + 'h' + (x ? ' ' + x + 'm' : '') : x + 'm'; };
  var tm = function (t) { return t ? new Date(t).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' }).replace(/\s?[AP]M$/i, '') : '—'; };
  var tmFull = function (t) { return t ? new Date(t).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' }) : ''; };
  var nd = function (s) { var p = String(s).split('-'); return p[1] + '/' + p[2]; };
  var lastDay = function (ym) { var p = ym.split('-'); return ym + '-' + new Date(Date.UTC(+p[0], +p[1], 0)).getUTCDate(); };
  var mname = function (ym) { return new Date(ym + '-01T00:00:00').toLocaleDateString('en-PH', { month: 'short' }); };
  var todayKey = function () { return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }); };
  var toast = function (msg, bad) { var m = $('#payMsg'); if (!m) return; m.textContent = msg; m.className = 'msg ' + (bad ? 'err' : 'ok'); clearTimeout(toast.t); toast.t = setTimeout(function () { m.textContent = ''; }, 4000); };
  var fail = function (e) { toast((e && e.message || String(e)).replace(/^Exception:\s*/, ''), true); };

  var CSS = '#payroll .pnav{display:inline-flex;align-items:center;gap:4px;background:var(--soft);border-radius:12px;padding:4px}' +
    '#payroll .pnav button{border:0;background:transparent;font:inherit;font-weight:700;cursor:pointer;min-height:38px;min-width:38px;border-radius:9px;color:var(--ink)}#payroll .pnav b{background:var(--pri);color:#fff;border-radius:9px;padding:7px 14px;font-size:15px;white-space:nowrap}' +
    '#payroll table{margin-top:10px}#payroll td,#payroll th{vertical-align:middle}' +
    '#payroll .rate{width:84px;min-height:38px;padding:5px 8px;text-align:right;background:#fffbe6;border-color:#e8c860}' +
    '#payroll tr.tot td{font-weight:800;border-top:2px solid var(--ink);font-size:17px}#payroll .sal{color:var(--ok);font-weight:700}' +
    '#payroll .nm{background:none;border:0;font:inherit;font-weight:700;cursor:pointer;padding:6px 0;color:var(--ink);text-align:left}' +
    '#payroll .chk{display:inline-block;background:#fdeaea;color:#a1121f;font-size:12.5px;font-weight:700;padding:2px 8px;border-radius:6px;margin-left:6px;white-space:nowrap}' +
    '#payroll tr.det td{background:#f7f9fd;font-size:14px;padding:7px 8px 7px 22px;line-height:1.9}' +
    '#payroll .note{display:inline-block;font-size:12.5px;font-weight:700;padding:1px 8px;border-radius:6px;background:#fff3cd;color:#7a5200;white-space:nowrap;line-height:1.6}' +
    '#payroll .note.bad{background:#fdeaea;color:#a1121f}#payroll .note.ok{background:#e7f6ec;color:#17784e}#payroll .note.chg{background:#e5eefb;color:#0b57c2}' +
    '#payroll .mini{border:1px solid var(--line);background:#fff;border-radius:8px;font:inherit;font-size:13px;font-weight:700;padding:2px 10px;cursor:pointer;min-height:30px;white-space:nowrap;width:auto}' +
    '#payroll .mini.pay{border-color:#1f7a3f;color:#1f7a3f}#payroll .mini.on{background:#1f7a3f;color:#fff}' +
    '#payroll .dh{float:right;color:var(--mute);font-variant-numeric:tabular-nums}#payroll .lnk{background:none;border:0;font:inherit;font-weight:700;color:var(--pri);cursor:pointer;padding:4px 0}' +
    '#payroll .chgin{min-height:32px;padding:3px 8px;width:120px;font-size:14px;display:inline-block}' +
    '@media(max-width:560px){#payroll td,#payroll th{padding:8px 3px}#payroll .rate{width:60px;padding:4px 5px;font-size:15px}#payroll .sal,#payroll td.n{font-size:14px}#payroll .chk{margin-left:0}#payroll tr.det td{padding-left:10px}}' +
    '.paymod{position:fixed;inset:0;background:rgba(13,22,38,.45);z-index:999;display:flex;align-items:flex-start;justify-content:center;padding:6vh 12px;overflow:auto}' +
    '.paymod .box{background:#fff;border-radius:16px;padding:18px;max-width:760px;width:100%;box-shadow:0 10px 30px rgba(0,0,0,.2)}' +
    '.paymod .sw{overflow-x:auto}.paymod table{min-width:640px}.paymod td,.paymod th{text-align:center;padding:5px 3px}.paymod td:first-child,.paymod th:first-child{text-align:left}' +
    '.paymod input{min-height:38px;padding:5px 3px;text-align:center;font-size:14px;width:100%;min-width:72px}.paymod input.off{background:#fdeaea;color:#a1121f}.paymod input.bad{outline:2px solid var(--bad)}';

  var ST = { ym: '', half: 1, data: null, open: {}, all: {}, edit: '' };
  function period() { return ST.half === 1 ? { from: ST.ym + '-01', to: ST.ym + '-15' } : { from: ST.ym + '-16', to: lastDay(ST.ym) }; }
  function step(n) {
    var h = ST.half + n, y = +ST.ym.slice(0, 4), m = +ST.ym.slice(5, 7);
    if (h > 2) { h = 1; m++; if (m > 12) { m = 1; y++; } } else if (h < 1) { h = 2; m--; if (m < 1) { m = 12; y--; } }
    ST.half = h; ST.ym = y + '-' + ('0' + m).slice(-2); ST.open = {}; ST.all = {}; ST.edit = ''; load();
  }
  function label() { return mname(ST.ym) + ' ' + (ST.half === 1 ? '1–15' : '16–' + lastDay(ST.ym).slice(8)); }

  function show() {
    var el = $('#payroll'); if (!el) return;
    if (!$('#payCss')) { var st = document.createElement('style'); st.id = 'payCss'; st.textContent = CSS; document.head.appendChild(st); }
    if (!ST.ym) { var t = todayKey(); ST.ym = t.slice(0, 7); ST.half = +t.slice(8) <= 15 ? 1 : 2; }
    if (!$('#payBody', el)) {
      el.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">' +
        '<div class="pnav"><button type="button" id="payPrev" aria-label="Previous 15 days">◀</button><b id="payLbl"></b><button type="button" id="payNext" aria-label="Next 15 days">▶</button></div>' +
        '<span class="msg" id="payMsg" style="flex:1;text-align:right"></span></div><div id="payBody"><p class="hint">Loading…</p></div>' +
        '<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><button type="button" class="btn ghost" id="paySchB" style="width:auto;min-height:40px;padding:8px 14px">🗓 Schedules</button>' +
        '<button type="button" class="btn ghost" id="payDl" style="width:auto;min-height:40px;padding:8px 14px">⬇ Excel</button>' +
        '<button type="button" class="btn ghost" id="payRef" style="width:auto;min-height:40px;padding:8px 14px" aria-label="Refresh">↻</button></div>';
      $('#payPrev').onclick = function () { step(-1); }; $('#payNext').onclick = function () { step(1); };
      $('#payRef').onclick = load; $('#payDl').onclick = download; $('#paySchB').onclick = schedules;
    }
    load();
  }
  function load() {
    $('#payLbl').textContent = label();
    var p = period(), key = p.from + p.to;
    if (!ST.data || ST.data.from + ST.data.to !== key) $('#payBody').innerHTML = '<p class="hint">Loading…</p>';
    return call('payroll', p).then(function (d) { if (period().from + period().to !== key) return; ST.data = d; draw(); return d; })
      .catch(function (e) { $('#payBody').innerHTML = '<p class="msg err">' + esc(e.message || e) + '</p>'; });
  }
  function salary(s) { return Math.round(s.totals.paid / 60 * s.rate * 100) / 100; }
  function toCheck(r) { return !!(r.late || r.ut || (r.ot && !r.otOk) || r.note === 'absent' || r.note === 'no Time Out' || r.err); }

  function draw() {
    var D = ST.data, tot = { paid: 0, sal: 0 };
    var h = '<table><thead><tr><th>Name</th><th class="n">Hours</th><th class="n">Rate</th><th class="n">Salary</th></tr></thead><tbody>';
    D.staff.forEach(function (s, si) {
      var open = !!ST.open[s.name], sal = salary(s), n = s.rows.filter(toCheck).length;
      tot.paid += s.totals.paid; tot.sal += sal;
      h += '<tr><td><button type="button" class="nm" data-open="' + si + '">' + (open ? '▾ ' : '▸ ') + esc(s.name) + '</button>' + (n ? '<span class="chk">' + n + ' to check</span>' : '') + '</td>' +
        '<td class="n"><b>' + hrs(s.totals.paid) + '</b></td>' +
        '<td class="n"><input class="rate" inputmode="decimal" data-rate="' + si + '" value="' + (s.rate ? s.rate.toFixed(2) : '') + '" placeholder="0.00" aria-label="Rate per hour of ' + esc(s.name) + '"></td>' +
        '<td class="n ' + (s.rate ? 'sal' : '') + '" id="paySal' + si + '">' + (s.rate ? peso(sal) : '<span class="hint">type a rate</span>') + '</td></tr>';
      if (open) h += details(s);
    });
    h += '<tr class="tot"><td>Total</td><td class="n">' + hrs(tot.paid) + '</td><td></td><td class="n sal" id="payTot">' + peso(tot.sal) + '</td></tr></tbody></table>';
    $('#payBody').innerHTML = h;

    $$('#payBody [data-open]').forEach(function (b) { b.onclick = function () { var s = D.staff[+b.getAttribute('data-open')]; ST.open[s.name] = !ST.open[s.name]; ST.edit = ''; draw(); }; });
    $$('#payBody [data-all]').forEach(function (b) { b.onclick = function () { var nm = b.getAttribute('data-all'); ST.all[nm] = !ST.all[nm]; draw(); }; });
    $$('#payBody [data-rate]').forEach(function (inp) {
      var si = inp.getAttribute('data-rate');
      inp.oninput = function () { var s = D.staff[+si]; s.rate = parseFloat(inp.value) || 0; var c = $('#paySal' + si); c.innerHTML = s.rate ? peso(salary(s)) : '<span class="hint">type a rate</span>'; c.className = 'n ' + (s.rate ? 'sal' : ''); $('#payTot').textContent = peso(D.staff.reduce(function (a, x) { return a + salary(x); }, 0)); };
      inp.onchange = function () { var s = D.staff[+si]; call('payRate', { name: s.name, rate: s.rate }).then(function () { toast('Saved: ' + s.name + ' ' + peso(s.rate) + ' per hour'); inp.value = s.rate ? s.rate.toFixed(2) : ''; }).catch(fail); };
    });
    $$('#payBody [data-ot]').forEach(function (b) { b.onclick = function () { var x = b.getAttribute('data-ot').split('|'), on = x[2] !== '1'; b.disabled = true; call('payDay', { name: x[0], date: x[1], ot: on }).then(function () { toast(on ? 'Overtime approved: ' + x[0] + ' ' + nd(x[1]) : 'Overtime removed: ' + x[0] + ' ' + nd(x[1])); load(); }).catch(function (e) { b.disabled = false; fail(e); }); }; });
    $$('#payBody [data-chg]').forEach(function (b) { b.onclick = function () { ST.edit = b.getAttribute('data-chg'); draw(); var i = $('#payChgIn'); if (i) i.focus(); }; });
    var sv = $('#payChgSave'), bk = $('#payChgBack'), cx = $('#payChgX');
    var saveChg = function (val) { var x = ST.edit.split('|'); call('payDay', { name: x[0], date: x[1], sched: val }).then(function () { toast(val ? 'Schedule for ' + nd(x[1]) + ' changed' : 'Back to the usual schedule'); ST.edit = ''; load(); }).catch(fail); };
    if (cx) cx.onclick = function () { ST.edit = ''; draw(); };
    if (sv) sv.onclick = function () { var v = $('#payChgIn').value.trim(); if (!v) { fail('Type the hours, e.g. 7-11 or OFF.'); return; } saveChg(v); };
    if (bk) bk.onclick = function () { saveChg(''); };
    var ci = $('#payChgIn'); if (ci) ci.onkeydown = function (e) { if (e.key === 'Enter') sv.click(); if (e.key === 'Escape') cx.click(); };
  }
  /* the days to check (or every day after "Show all days") */
  function details(s) {
    var all = !!ST.all[s.name], list = s.rows.filter(function (r) { return all ? (r.in || r.schedMin || r.changed) : toCheck(r) || (r.ot && r.otOk) || ST.edit === s.name + '|' + r.date; });
    var out = list.map(function (r) { return dayRow(s, r); }).join('');
    if (!list.length) out = '<tr class="det"><td colspan="4"><span class="hint" style="margin:0">Nothing to check' + (s.totals.days ? ' — ' + s.totals.days + ' days, all on time.' : '.') + '</span></td></tr>';
    var nm = esc(s.name);
    return out + '<tr class="det"><td colspan="4" style="text-align:right;line-height:1.4"><button type="button" class="lnk" data-all="' + nm + '">' + (all ? 'Show only days to check ‹' : 'Show all days ›') + '</button></td></tr>';
  }
  function dayRow(s, r) {
    var k = s.name + '|' + r.date, bits = [];
    bits.push(r.sched === 'OFF' ? '<b style="color:#a1121f">OFF</b>' : r.sched ? esc(r.sched) : '<span class="hint">no schedule</span>');
    if (r.changed) bits[0] += ' <span class="note chg">changed</span>';
    if (r.in) bits.push((r.note === 'worked on day off' ? 'worked ' : 'In ') + tm(r.in) + (r.out ? (r.note === 'worked on day off' ? '–' : ' · Out ') + tm(r.out) : ''));
    var notes = [];
    if (r.late) notes.push('<span class="note">late ' + dur(r.late) + '</span>');
    if (r.ut) notes.push('<span class="note">UT ' + dur(r.ut) + '</span>');
    if (r.note && r.note !== 'worked on day off') notes.push('<span class="note ' + (r.note === 'still in' ? 'chg' : 'bad') + '">' + esc(r.note) + '</span>');
    if (r.err) notes.push('<span class="note bad">' + esc(r.err) + '</span>');
    if (r.ot) notes.push('<span class="note' + (r.otOk ? ' ok' : '') + '">OT ' + dur(r.ot) + '</span> <button type="button" class="mini pay' + (r.otOk ? ' on' : '') + '" data-ot="' + esc(k) + '|' + (r.otOk ? 1 : 0) + '">' + (r.otOk ? '✓ OT paid' : 'Pay OT') + '</button>');
    var edit = ST.edit === k
      ? ' <input class="chgin" id="payChgIn" value="' + esc(r.changed ? r.sched : '') + '" placeholder="e.g. 7-11 or OFF"> <button type="button" class="mini pay on" id="payChgSave">Save</button>' + (r.changed ? ' <button type="button" class="mini" id="payChgBack">Usual schedule</button>' : '') + ' <button type="button" class="mini" id="payChgX">Cancel</button>'
      : ' <button type="button" class="mini" data-chg="' + esc(k) + '">Change</button>';
    return '<tr class="det"><td colspan="4"><span class="dh">' + (r.paid ? hrs(r.paid) + ' h' : '') + '</span><b>' + r.dow + ' ' + nd(r.date) + '</b> · ' + bits.join(' · ') + (notes.length ? ' · ' + notes.join(' ') : '') + edit + '</td></tr>';
  }

  /* ---------- Schedules pop-up ---------- */
  function schedules() {
    var D = ST.data; if (!D) return;
    var m = document.createElement('div'); m.className = 'paymod'; m.id = 'payMod';
    m.innerHTML = '<div class="box" role="dialog" aria-modal="true" aria-label="Work schedules"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><h2 style="margin:0">Work schedules</h2><button type="button" class="btn ghost" id="payModX" style="width:auto;min-height:38px;padding:6px 14px">✕ Close</button></div>' +
      '<p class="hint" style="margin:4px 0 10px">Type each person’s usual hours once, like your schedule sheet: <b>7-12, 1-4</b> · <b>8-12</b> · <b>OFF</b>. 1 to 6 o’clock means PM. Saved when you leave the box. New staff appear here by themselves. For one different day, tap the name in Payroll → <b>Change</b>.</p>' +
      '<div class="sw"><table><thead><tr><th>Name</th>' + DAYS.map(function (d) { return '<th>' + d + '</th>'; }).join('') + '<th class="n">Hrs / wk</th></tr></thead><tbody>' +
      D.staff.map(function (s, si) {
        return '<tr><td><b>' + esc(s.name) + '</b><div class="hint" style="margin:0;font-size:12px">' + esc(s.role) + '</div></td>' +
          s.week.map(function (w, di) { return '<td><input data-w="' + si + '|' + di + '" value="' + esc(w) + '" placeholder="OFF"' + (/^off$/i.test(w) ? ' class="off"' : '') + '></td>'; }).join('') +
          '<td class="n"><b id="payWk' + si + '">' + weekHrs(s.week, D.lunch) + '</b></td></tr>';
      }).join('') + '</tbody></table></div><p class="msg" id="payModMsg"></p></div>';
    document.body.appendChild(m);
    var changed = false, close = function () { m.remove(); document.removeEventListener('keydown', esc1); if (changed) load(); };
    var esc1 = function (e) { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', esc1);
    $('#payModX', m).onclick = close; m.onclick = function (e) { if (e.target === m) close(); };
    $$('[data-w]', m).forEach(function (inp) {
      inp.onchange = function () {
        var x = inp.getAttribute('data-w').split('|'), s = D.staff[+x[0]], days = s.week.slice(), msg = $('#payModMsg', m);
        days[+x[1]] = inp.value.trim();
        call('payWeek', { name: s.name, days: days }).then(function (clean) {
          s.week = clean; changed = true;
          inp.value = clean[+x[1]]; inp.classList.remove('bad'); inp.classList.toggle('off', /^off$/i.test(inp.value));
          $('#payWk' + x[0], m).textContent = weekHrs(clean, D.lunch);
          msg.className = 'msg ok'; msg.textContent = 'Saved: ' + s.name + ' ' + DAYS[+x[1]];
        }).catch(function (e) { inp.classList.add('bad'); msg.className = 'msg err'; msg.textContent = (e && e.message) || String(e); });
      };
    });
    var first = $('[data-w]', m); if (first) first.focus();
  }
  /* same reading as the server: "7-12, 1-4" → hours, lunch not counted */
  function weekHrs(week, lunch) {
    var L = [hm(lunch.start), hm(lunch.end)], t = 0;
    week.forEach(function (w) {
      String(w || '').toLowerCase().split(/[,;\/&]|\band\b/).forEach(function (part) {
        var mm = part.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:-|–|to)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/); if (!mm) return;
        var f = function (h, mi, ap) { h = +h; mi = +(mi || 0); if (ap === 'pm' && h < 12) h += 12; else if (ap === 'am' && h === 12) h = 0; else if (!ap && h >= 1 && h <= 6) h += 12; return h * 60 + mi; };
        var a = f(mm[1], mm[2], mm[3]), b = f(mm[4], mm[5], mm[6]); if (b <= a) return;
        t += (b - a) - Math.max(0, Math.min(b, L[1]) - Math.max(a, L[0]));
      });
    });
    return +(t / 60).toFixed(2);
  }
  function hm(v) { var p = String(v).split(':'); return (+p[0] || 0) * 60 + (+p[1] || 0); }

  /* ---------- Excel (CSV): summary + every day ---------- */
  function download() {
    var D = ST.data; if (!D) return;
    var q = function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var L = [['HappyHearts payroll', D.from + ' to ' + D.to], [], ['Name', 'Role', 'Days', 'Scheduled hrs', 'Rendered hrs', 'Late (times)', 'Late (min)', 'UT (min)', 'OT paid (min)', 'OT not approved (min)', 'Absent', 'Rate per hour', 'Salary']];
    var tot = 0;
    D.staff.forEach(function (s) { var T = s.totals, sal = salary(s); tot += sal; L.push([s.name, s.role, T.days, hrs(T.sched), hrs(T.paid), T.late, T.lateMin, T.ut, T.otPaid, T.ot, T.absent, s.rate.toFixed(2), sal.toFixed(2)]); });
    L.push(['Total', '', '', '', '', '', '', '', '', '', '', '', tot.toFixed(2)], [], ['Daily details'], ['Name', 'Date', 'Day', 'Schedule', 'Time In', 'Time Out', 'Rendered hrs', 'Late (min)', 'UT (min)', 'OT (min)', 'OT paid', 'Note', 'Pay']);
    D.staff.forEach(function (s) { s.rows.forEach(function (r) { if (!r.in && !r.schedMin) return; L.push([s.name, r.date, r.dow, r.sched, tmFull(r.in), tmFull(r.out), hrs(r.paid), r.late, r.ut, r.ot, r.otOk ? 'Yes' : '', r.note, (Math.round(r.paid / 60 * s.rate * 100) / 100).toFixed(2)]); }); });
    var blob = new Blob(['﻿' + L.map(function (r) { return r.map(q).join(','); }).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'HappyHearts payroll ' + D.from + ' to ' + D.to + '.csv';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  window.PAY = { show: show };
})();
