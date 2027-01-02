/* HappyHearts Census pages (Entry, Records, Census, Price list) for the attendance app.
   Talks to the Apps Script through window.HHC (set up in index.html) → census(pin, action, args) in Census.gs. */
(function () {
  'use strict';
  var B = null, E = null, REC = null, REP = null, PL = { q: '' };
  var SEARCH_T = { Lab: 1, Procedure: 1, Histopath: 1 };   /* consultation and other: no search box */
  var TL = { Lab: 'Laboratory', Procedure: 'Procedure', Histopath: 'Histopath', Consult: 'Consultation', Other: 'Other' };
  var DL = { Regular: 'Regular', Senior: 'Senior', PWD: 'PWD', Complimentary: 'Free / c/o', Other: 'Custom', Markup: '▲ Inpatient (+%)', PctOff: '▼ Discount (−%)' };
  var MARKUPS = [5, 10, 15, 20, 25, 30, 40];

  /* ---------- small helpers ---------- */
  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
  function r2(n) { return Math.round(n * 100) / 100; }
  function peso(n) { n = Number(n) || 0; return (n < 0 ? '−₱' : '₱') + Math.abs(n).toLocaleString('en-PH', { maximumFractionDigits: 2 }); }
  /* All dates show as month/day/year, e.g. 12/02/2026 */
  function nd(s) { if (!s) return ''; var p = String(s).slice(0, 10).split('-'); return p.length === 3 ? p[1] + '/' + p[2] + '/' + p[0] : s; }
  function sd(s) { return nd(s); }
  function lastDay(ym) { var p = ym.split('-'); return ym + '-' + new Date(Date.UTC(+p[0], +p[1], 0)).getUTCDate(); }
  function prevDays(d, n) { var t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - n); return t.toISOString().slice(0, 10); }
  function range(a, b) { return a === b ? nd(a) : nd(a) + ' – ' + nd(b); }
  function short(n) { return String(n).replace(/\s*\(.*\)\s*$/, '').replace(' with Platelet', ''); }
  function call(action, args) { return window.HHC.run('census', window.HHC.pin(), action, args || {}); }
  /* while a click is being processed (open, save, delete), the screen shows "Processing…" and ignores more clicks,
     so nothing opens or saves twice */
  var busyN = 0, busyEl = null;
  function busy(p) {
    if (++busyN === 1) { document.body.classList.add('cz-busy'); busyEl = document.createElement('div'); busyEl.className = 'cz-proc'; busyEl.textContent = 'Processing…'; document.body.appendChild(busyEl); }
    var done = function () { if (--busyN <= 0) { busyN = 0; document.body.classList.remove('cz-busy'); if (busyEl) { busyEl.remove(); busyEl = null; } } };
    return Promise.resolve(p).then(function (x) { done(); return x; }, function (e) { done(); throw e; });
  }
  /* a quick second click on the same button or row counts once */
  document.addEventListener('click', function (e) {
    if (document.body.classList.contains('cz-busy')) { e.stopPropagation(); e.preventDefault(); return; }
    var t = e.target && e.target.closest && e.target.closest('button,[data-id],tr,.ri,a'); if (!t) return;
    var now = Date.now(); if (t._czLast && now - t._czLast < 700) { e.stopPropagation(); e.preventDefault(); return; } t._czLast = now;
  }, true);
  function toast(msg, err) {
    var t = document.createElement('div'); t.className = 'cz-toast' + (err ? ' err' : ''); t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, err ? 5000 : 2600);
  }
  function fail(e) { toast((e && e.message || String(e)).replace(/^Exception:\s*/, ''), true); }
  function modal(html) {
    var m = document.createElement('div'); m.className = 'cz-modal';
    m.innerHTML = '<div class="cz-sheet">' + html + '</div>';
    m.addEventListener('click', function (e) { if (e.target === m) m.remove(); });
    document.body.appendChild(m); return m;
  }
  /* Ask for the user's own login PIN (and a reason if needed) before changing or removing saved data. */
  function askPin(title, note, withReason) {
    return new Promise(function (resolve) {
      var d = modal('<h2>' + esc(title) + '</h2>' + (note ? '<p class="hint">' + note + '</p>' : '') +
        (withReason ? '<label>Reason</label><input id="apR" placeholder="e.g. wrong entry, duplicate">' : '') +
        '<label>Your login PIN</label><input id="apP" type="password" inputmode="numeric" autocomplete="off" maxlength="8">' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px"><button class="btn ghost" id="apX">Cancel</button><button class="btn" id="apOk">Continue</button></div>');
      var ok = function () {
        var pin = $('#apP', d).value.trim(), why = withReason ? $('#apR', d).value.trim() : '';
        if (withReason && !why) return toast('Type the reason', true);
        if (!/^\d{4,8}$/.test(pin)) return toast('Type your 4–8 digit PIN', true);
        d.remove(); resolve({ pin: pin, reason: why });
      };
      $('#apX', d).onclick = function () { d.remove(); resolve(null); };
      $('#apOk', d).onclick = ok;
      $('#apP', d).addEventListener('keydown', function (e) { if (e.key === 'Enter') ok(); });
      setTimeout(function () { var f = $(withReason ? '#apR' : '#apP', d); if (f) f.focus(); }, 50);
    });
  }
  function spin(el) { el.innerHTML = '<div class="cz-spin"></div>'; }
  /* Ultrasound & X-ray income: separate from HappyHearts income (blue box) */
  function usxrSection(T, M) {
    M = M || peso; var it = T.USXRItems || [], names = function (g) { return it.filter(function (x) { return x.group === g; }).map(function (x) { return esc(short(x.item)) + (x.count > 1 ? ' ×' + x.count : ''); }).join(', '); };
    var nu = names('Ultrasound'), nx = names('X-ray');
    return '<div class="usxr"><div class="usxr-h">Ultrasound &amp; X-ray income <span class="hint" style="font-weight:400;margin:0">(separate from HappyHearts)</span></div>' +
      row('Ultrasound (' + (T.UltrasoundN || 0) + ')' + (nu ? ' · ' + nu : ''), M(T.Ultrasound || 0)) + row('X-ray (' + (T.XrayN || 0) + ')' + (nx ? ' · ' + nx : ''), M(T.Xray || 0)) +
      row('Total collections', M((T.Ultrasound || 0) + (T.Xray || 0)), 'tot') + row('Less RDT fees / ultrasound &amp; X-ray expenses', M(-(T.ExpUSXR || 0))) +
      row('Net income · Ultrasound &amp; X-ray', M(T.USXRNet || 0), 'tot') + '</div>';
  }
  function usxrOf(v) { return (v.items || []).reduce(function (a, i) { return a + (i.group === 'Ultrasound' || i.group === 'X-ray' ? num(i.charged) || 0 : 0); }, 0); }
  function row(a, b, cls) { return '<div class="cz-r' + (cls ? ' ' + cls : '') + '"><span>' + a + '</span><b>' + b + '</b></div>'; }
  function stat(v, l) { return '<div class="stat"><b>' + esc(v) + '</b><span>' + esc(l) + '</span></div>'; }
  /* records lists kept for this session only (not saved on the computer), so going back to Records is instant */
  var RC = {}, RCn = 0;
  function listCall(r) { var k = JSON.stringify({ from: r.from, to: r.to, q: r.q || '' }); return call('listVisits', r).then(function (l) { RC[k] = l; return l; }); }
  function boot() { return B ? Promise.resolve(B) : call('bootstrap').then(function (b) { B = b;
    setTimeout(function () { listCall({ from: b.today, to: b.today, q: '' }).catch(function () {}); }, 300);   /* today's list ready before Records is opened */
    setTimeout(function () { loadDir().catch(function () {}); }, 900);   /* patient names for instant suggestions */
    return b; }); }

  /* ---------- styles (scoped to .cz) ---------- */
  var css = document.createElement('style');
  css.textContent = [
    'nav{overflow-x:auto;scrollbar-width:none}nav::-webkit-scrollbar{display:none}',
    'body.cz-busy{cursor:progress}body.cz-busy .cz-modal,body.cz-busy main,body.cz-busy section{pointer-events:none}',
    '.cbtn{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px}.cbtn .btn{display:flex;flex-direction:column;align-items:flex-start;gap:2px;min-height:72px;padding:12px 16px;text-align:left}.cbtn .btn b{font-size:20px}.cbtn .btn small{font-weight:400;font-size:13px}',
    '.cz-proc{position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:9999;background:#0d1626;color:#fff;padding:8px 18px;border-radius:999px;font-weight:700;font-size:14px;box-shadow:0 4px 16px rgba(0,0,0,.2)}',
    '.cz h2{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}',
    '.cz .grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}',
    '.cz .grid3{display:grid;grid-template-columns:1.3fr .8fr .8fr;gap:10px}',
    '@media(max-width:520px){.cz .grid3{grid-template-columns:1fr 1fr}.cz .grid3>div:first-child{grid-column:1/-1}}',
    '.cz .stats5{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:18px}',
    '.pierow{display:grid;grid-template-columns:12px minmax(120px,1.3fr) minmax(60px,2fr) auto 42px;gap:10px}@media(max-width:600px){.pierow{grid-template-columns:12px minmax(0,1fr) 40px auto 32px;gap:6px;font-size:14px}}',
    '.cz .stats5 .stat{min-width:0;overflow:hidden}.cz .stats5 .stat b{white-space:nowrap;letter-spacing:-.5px}',
    '@media(min-width:720px){.cz .stats5 .stat b{font-size:clamp(20px,2.1vw,34px)}.cz .stats5{grid-template-columns:repeat(5,minmax(0,1fr))}.cz .cols2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}.cz .cols2>.card{margin-bottom:0}.cz .cols2{margin-bottom:18px}}',
    '@media(min-width:980px){.cz-entry{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:18px;align-items:start}.cz-entry>div>.card:last-child{margin-bottom:0}.cz-right{position:sticky;top:12px}}',
    '.cz label{display:block;font-size:13px;color:var(--mute);margin:10px 0 4px}',
    '.cz textarea{font:inherit;font-size:16px;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);width:100%}',
    '.cz .chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}',
    '.cz .chips.cols{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}.cz .chips.cols .chip{text-align:left;border-radius:10px}',
    '.cz .res.cols{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));max-height:420px}',
    '.cz .res.cols .ri{border-top:0;border-bottom:1px solid var(--line);border-right:1px solid var(--line)}',
    '.cz .nosrow{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end}.cz .nosrow .nomain{flex:2 1 220px}.cz .nosrow .nosmall{flex:1 1 130px;max-width:190px}',
    '.cz .nosrow .nomain input{font-size:20px;font-weight:800;color:var(--ink,#111)}.cz .nosrow .nosmall label{font-size:11px}.cz .nosrow .nosmall input{font-size:13px;min-height:34px;padding:4px 8px}.cz .nosrow .nosmall .btn{min-height:34px;padding:4px 8px;font-size:12px}',
    '.cz .nossub{font-size:11px;color:var(--mute);font-weight:400;margin-top:2px}',
    '.cz .restored{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;background:#fff7e0;border:1.5px solid #f2c94c;color:#6b4e00;border-radius:12px;padding:10px 14px;margin:0 0 12px;font-size:14px}.cz .restored .btn{width:auto;min-height:36px;padding:6px 14px}',
    '.cz .ri.sugmsg{cursor:default;color:var(--mute)}.cz .ri.sugmsg:hover{background:none}.cz .ri.sugmsg b{color:#111}',
    '.cz .spin{display:inline-block;width:12px;height:12px;border:2px solid #cbd5e1;border-top-color:#1d4ed8;border-radius:50%;animation:czsp .7s linear infinite;vertical-align:-2px}@keyframes czsp{to{transform:rotate(360deg)}}',
    '.cz .labno{display:flex;gap:6px}.cz .labno input[readonly]{background:#f6f8fb;color:var(--mute)}.cz .labno .btn{min-height:44px;padding:6px 12px;flex:none}',
    '.cz .tot2{background:var(--soft);border:1px solid var(--line)}.cz .tot2 .big{font-size:26px;font-weight:700;color:var(--pri);font-variant-numeric:tabular-nums;margin:2px 0 8px}',
    '.cz .pl input{min-height:36px;padding:6px 6px;font-size:14px;width:70px;text-align:right;background:#fff}',
    '.cz .pl td{padding:6px 4px;vertical-align:middle}.cz .pl td.nm{min-width:170px}.cz .pl .saved{color:var(--ok);font-size:12px}',
    '.cz .pl th{font-size:12px;white-space:normal;vertical-align:bottom}',
    '.cz .chip{border:1px solid var(--line);background:#fff;border-radius:99px;padding:7px 13px;font:inherit;font-size:14px;cursor:pointer;min-height:38px}',
    '.cz .chip:hover{border-color:var(--pri);color:var(--pri)}.cz .chip.on{background:var(--pri);border-color:var(--pri);color:#fff}',
    '.cz .chip.mk{border-color:#f4b183;color:#b4530b;background:#fff7ef}.cz .chip.mk.on{background:#c2410c;border-color:#c2410c;color:#fff}',
    '.cz .chip.dc{border-color:#9bd3b4;color:#047857;background:#f0fbf5}.cz .chip.dc.on{background:#047857;border-color:#047857;color:#fff}',
    '.cz .pctbox{margin-top:10px;padding:10px 12px;border-radius:12px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:14px}',
    '.cz .pctbox.mk{background:#fff4e8;border:1.5px solid #f4b183;color:#9a3412}.cz .pctbox.dc{background:#ecfdf3;border:1.5px solid #9bd3b4;color:#065f46}',
    '.cz .pctbox input{width:80px;min-height:38px;text-align:right;font-weight:700}',
    '.cz .tg.t-mk{background:#c2410c;color:#fff}.cz .tg.t-dc{background:#047857;color:#fff}',
    '.cz .res{max-height:340px;overflow:auto;border:1px solid var(--line);border-radius:12px;margin-top:10px}',
    '.cz .ri{display:flex;justify-content:space-between;gap:12px;padding:10px 12px;border-top:1px solid var(--line);cursor:pointer}',
    '.cz .ri:first-child{border-top:0}.cz .ri:hover,.cz .ri.hi{background:var(--soft)}.cz .ri small{display:block;color:var(--mute);font-size:12px}',
    '.cz .ri .p{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}',
    '.cz .ln{border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-top:10px;background:#fbfcfe}',
    '.cz .ln .hd{display:flex;gap:8px;align-items:flex-start}.cz .ln .hd b{flex:1;font-size:15px}',
    '.cz .ln .x{border:0;background:none;color:var(--mute);font-size:22px;line-height:1;cursor:pointer;padding:0 4px}',
    '.cz .ln .f{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 10px}',
    '.cz .ln .f label{margin:6px 0 2px;font-size:12px}.cz .ln input{min-height:40px;padding:8px 10px;font-size:15px}',
    '.cz .ln .net{font-size:13px;color:var(--mute);text-align:right;margin-top:6px}',
    '.cz .tg{display:inline-block;font-size:11px;font-weight:700;padding:2px 8px;border-radius:99px;vertical-align:middle;white-space:nowrap}',
    '.cz .t-Lab{background:#e5eefb;color:#0b57c2}.cz .t-Procedure{background:#fff1dc;color:#a35a00}.cz .t-Histopath{background:#f0e8fd;color:#6b2fc0}',
    '.cz .t-Consult{background:#e3f4ea;color:#17784e}.cz .t-Other{background:#eee;color:#444}.cz .t-no{background:#fde8eb;color:#c8102e}',
    '.cz .sum{background:var(--ink);color:#fff;border-radius:16px;padding:14px 16px;margin-bottom:12px}',
    '.cz .sum .cz-r{border-color:rgba(255,255,255,.15);align-items:center}.cz .sum .cz-r span{white-space:nowrap}.cz .sum .hh b{font-size:22px}',
    '.cz-r{display:flex;justify-content:space-between;gap:12px;padding:7px 0;border-top:1px solid var(--line);font-size:15px}',
    '.cz-r:first-child{border-top:0}.cz-r b{font-variant-numeric:tabular-nums;white-space:nowrap}',
    '.cz-r.tot{border-top:2px solid var(--ink);font-weight:700}',
    '.cz .hero2{background:var(--pri);color:#fff;border:0}.cz .hero2 .big{font-size:clamp(34px,6vw,48px);font-weight:700;line-height:1.1;margin:4px 0 10px;font-variant-numeric:tabular-nums}',
    '.cz .hero2 .cz-r{border-color:rgba(255,255,255,.25)}',
    '.cz .t{width:100%;border-collapse:collapse;font-size:14px}.cz .t th{position:sticky;top:0;background:#fff}',
    '.cz .t td,.cz .t th{padding:8px 6px}.cz .scroll{max-height:460px;overflow:auto}',
    '.cz .vc{border:1px solid var(--line);border-radius:12px;padding:11px 13px;margin-bottom:8px;cursor:pointer;background:#fff}',
    '.cz .vc:hover{border-color:var(--pri)}.cz .vc .top{display:flex;justify-content:space-between;gap:10px}.cz .vc small{color:var(--mute)}',
    '.cz .vc .its{font-size:13px;color:var(--mute);margin-top:3px}.cz .void{opacity:.5;text-decoration:line-through}',
    '.cz table.plist td{padding:8px 8px;vertical-align:top;border-bottom:1px solid var(--line)}.cz table.plist tr.vc{border:0;border-radius:0;margin:0;padding:0}.cz table.plist tr.vc:hover{background:var(--soft)}',
    '.cz .warn{background:#fff4e0;color:#8a4b00;border-radius:8px;padding:6px 10px;font-size:13px;margin-top:6px}',
    '.cz .seg2{display:flex;flex-wrap:wrap;gap:6px}',
    '.cz .drrow{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:12px;padding:10px 0;border-top:1px solid #eee;font-size:15px;line-height:1.4}.cz .drrow .hint{font-size:13px}.cz .drbtn{display:flex;gap:6px}.cz .drbtn .btn{min-height:38px;width:auto;padding:6px 0;font-size:15px}.cz .drbtn [data-dr]{width:72px}.cz .drbtn [data-drx]{width:40px}',
    '.cz .czseg2{display:inline-grid;grid-template-columns:auto auto;min-width:260px}.cz .czseg2 button{padding:9px 18px}',
    '.cz-sheet .pdoc{display:flex;width:100%;align-items:center;justify-content:space-between;gap:10px;text-align:left;margin:0 0 8px;padding:13px 14px;border-radius:12px;font:inherit;font-size:15.5px;font-weight:700;background:#fff;color:#0f172a;border:1.5px solid #e2e8f0;cursor:pointer}',
    '.cz-sheet .pdoc:hover{border-color:#93c5fd}.cz-sheet .pdoc.on{background:#1d4ed8;color:#fff;border-color:#1d4ed8}.cz-sheet .pdoc small{font-weight:600;opacity:.9;white-space:nowrap;font-size:12px}',
    'input.needdoc{border-color:#dc2626!important;background:#fef2f2!important;box-shadow:0 0 0 3px rgba(220,38,38,.15)}',
    '#tabs .czbd{font-style:normal;position:absolute;top:2px;right:2px;background:#c8102e;color:#fff;font-size:11px;font-weight:800;border-radius:99px;padding:0 6px;line-height:17px;min-width:17px;text-align:center}#tabs button{position:relative}#tabs .czbd[hidden]{display:none}',
    '.cz .czseg{display:grid;grid-template-columns:repeat(4,1fr);background:var(--bg,#f1f4fa);border-radius:12px;padding:4px;gap:4px}',
    '.cz .czseg button{border:0;background:transparent;border-radius:9px;padding:9px 4px;font:inherit;font-size:15px;font-weight:600;color:var(--mute);cursor:pointer}',
    '.cz .czseg button.on{background:#fff;color:var(--pri);box-shadow:0 1px 3px rgba(0,0,0,.12)}',
    '.cz .czrow{display:flex;gap:8px;align-items:center;margin-top:10px}.cz .czrow[hidden]{display:none}.cz .czrow input,.cz .czrow select{flex:1;min-width:0;margin:0}.cz .czrow #pMonth{flex:1.5}',
    '.cz .czact{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}',
    '.cz .czlink{border:0;background:none;padding:0;font:inherit;font-size:12px;color:var(--mute);text-decoration:underline;cursor:pointer}',
    '.cz .czoldlink{display:block;margin:10px auto 0}.cz .czold{font-size:14px;display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center}',
    '.cz-toast{position:fixed;left:50%;transform:translateX(-50%);bottom:24px;z-index:99;background:#0d1626;color:#fff;padding:12px 18px;border-radius:12px;font-size:15px;max-width:92vw;box-shadow:0 8px 24px rgba(0,0,0,.2)}',
    '.cz-toast.err{background:#c8102e}',
    '.cz-modal{position:fixed;inset:0;background:rgba(13,22,38,.45);z-index:90;display:flex;align-items:flex-end;justify-content:center}',
    '.cz-sheet{background:#fff;width:100%;max-width:640px;max-height:90vh;overflow:auto;border-radius:18px 18px 0 0;padding:20px}',
    '@media(min-width:720px){.cz-modal{align-items:center}.cz-sheet{border-radius:18px}}',
    '.cz-sheet label{display:block;font-size:13px;color:var(--mute);margin:10px 0 4px}',
    '.cz-spin{width:26px;height:26px;border:3px solid var(--soft);border-top-color:var(--pri);border-radius:50%;animation:czs .8s linear infinite;margin:30px auto}',
    '@keyframes czs{to{transform:rotate(360deg)}}',
    '.cz .sug{position:relative}.cz .sug .res{position:absolute;left:0;right:0;z-index:20;background:#fff;box-shadow:0 10px 24px rgba(0,0,0,.1);margin-top:4px}',
    /* phones */
    '@media(max-width:600px){' +
      '.cz h2{font-size:18px}.cz .card{padding:14px}' +
      '.cz .chip{padding:6px 11px;font-size:14px;min-height:34px}' +
      '.cz .cz-ctl{grid-template-columns:1fr}.cz .cz-ctl>div:last-child .btn{min-height:44px;padding:8px 10px}' +
      '.cz .stats5{gap:8px}.cz .stats5 .stat{padding:10px 12px}.cz .stats5 .stat b{font-size:24px}.cz .stats5 .stat span{font-size:12.5px}' +
      '.cz-r{font-size:14px;padding:6px 0}.cz .tot2 .big{font-size:24px}' +
      '.cz .t{font-size:12.5px}.cz .t td,.cz .t th{padding:6px 5px}.cz .scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}' +
      '.cz .scroll .t{min-width:520px}.cz .plist{min-width:0!important}' +
      '.cz .hero2 .big{font-size:30px}' +
    '}',
    '@media print{header,nav,.noprint{display:none!important}main{padding:0}.cz .scroll{max-height:none;overflow:visible}.cz .hero2{background:#fff;color:#000;border:1px solid #000}.card{break-inside:avoid}}'
  ].join('\n');
  document.head.appendChild(css);

  /* ================================================================ ENTRY */
  function ageAt(bday, onDate) {
    if (!bday || !onDate) return '';
    var b = bday.split('-').map(Number), o = onDate.split('-').map(Number);
    var m = (o[0] - b[0]) * 12 + (o[1] - b[1]) - (o[2] < b[2] ? 1 : 0);
    return m < 0 ? '' : m < 12 ? m + ' mos' : String(Math.floor(m / 12));
  }
  /* Numbers: H = PATIENT No. (one per person, from the Patient Registry once it is on), P = procedure / histopath visit no., C = consult visit no.
     Shown automatically; Edit lets staff type one. Picking a patient from the suggestions brings their Patient No. */
  var NOS = [['labNo', 'Patient No.', 'H'], ['procNo', 'Procedure No.', 'P'], ['consultNo', 'Consult No.', 'C']];
  function blankNos() { return { labNo: { v: '', auto: true }, procNo: { v: '', auto: true }, consultNo: { v: '', auto: true } }; }
  function needed(lines) {
    var t = lines.map(function (l) { return l.type; });
    var lab = t.some(function (x) { return x === 'Lab' || x === 'Other'; }), proc = t.some(function (x) { return x === 'Procedure' || x === 'Histopath'; });
    return { labNo: lab || !!B.registry, procNo: proc, consultNo: t.length > 0 && !lab && !proc };
  }
  function renderNums() {
    var e = E, el = $('#eNums'); if (!el) return;
    /* nothing added yet: follow the tab that is open (Procedure / Histopath → P, Consultation → C, Lab / Other → H) */
    var nd = e.lines.length ? needed(e.lines) : needed([{ type: e.tab }]);
    var show = NOS.filter(function (n) { var o = e.nos[n[0]]; return nd[n[0]] || (o && !o.auto && o.v); });   /* numbers already given stay */
    var mainK = show.length && show[0][0] === 'labNo' ? 'labNo' : '';
    el.innerHTML = show.length ? '<div class="nosrow">' + show.map(function (n) {
      var o = e.nos[n[0]], val = o.auto ? (o.v || (e.peek && e.peek.date === e.date ? e.peek[n[0]] : '…')) : o.v;
      var reg = n[0] === 'labNo' && B.registry, note = !reg ? (o.auto ? '(auto)' : '') : o.fixed ? '(this patient’s number)' : o.auto ? '(new patient; a returning patient keeps their own)' : '';
      return '<div class="' + (n[0] === mainK || (!mainK && n === show[0]) ? 'nomain' : 'nosmall') + '"><label>' + n[1] + (note ? ' <span style="font-weight:400">' + note + '</span>' : '') + '</label><div class="labno"><input data-no="' + n[0] + '" value="' + esc(val) + '"' + (o.auto || o.fixed ? ' readonly' : '') + '>' +
        (o.auto ? '<button type="button" class="btn ghost" data-noedit="' + n[0] + '">Edit</button>' : '') + '</div></div>';
    }).join('') + '</div>' : '<p class="hint" style="margin:10px 0 0">The patient number appears when you add a test or service (H = lab / other, P = procedure / histopath, C = consult only).</p>';
    $$('[data-noedit]', el).forEach(function (b) { b.onclick = function () {
      var k = b.getAttribute('data-noedit'), o = e.nos[k]; o.v = $('input[data-no="' + k + '"]', el).value; o.auto = false; renderNums();
      var i = $('input[data-no="' + k + '"]', el); i.focus(); i.select(); }; });
    $$('input[data-no]', el).forEach(function (i) { i.addEventListener('input', function () { e.nos[i.getAttribute('data-no')].v = i.value; }); });
  }
  function blank() { return { id: null, date: B.today, nos: blankNos(), peek: null, birthday: '', patient: '', age: '', sex: '', address: '', contact: '', discountType: 'Regular', pct: 0, remarks: '', vitals: {}, lines: [], tab: B.perms.types[0], q: '', group: '', hi: 0 }; }

  /* ---------- the New patient form is kept on this computer while it is typed (autosave), so a logout or a closed page does not lose it.
     Only for the same staff, the same day; Save entry or Clear removes it ---------- */
  var DKEY = 'hh-cz-entry-draft', dkT;
  function draftUser() { var u = window.HHC && HHC.user && HHC.user(); return u ? String(u.name || '') : ''; }
  function keepDraft() {
    try {
      if (!E || E.id || !B || !draftUser()) return;
      if (!String(E.patient || '').trim() && !(E.lines || []).length) { localStorage.removeItem(DKEY); return; }
      var c = JSON.parse(JSON.stringify(E)); delete c.restoredAt;
      localStorage.setItem(DKEY, JSON.stringify({ user: draftUser(), day: B.today, at: Date.now(), e: c }));
    } catch (x) { }
  }
  function dropDraft() { try { localStorage.removeItem(DKEY); } catch (x) { } }
  function takeDraft() {
    try { var d = JSON.parse(localStorage.getItem(DKEY) || 'null'); if (!d || !d.e || d.user !== draftUser() || d.day !== B.today || Date.now() - d.at > 12 * 3600e3) return null; return d; } catch (x) { return null; }
  }
  ['input', 'change', 'click'].forEach(function (ev) { document.addEventListener(ev, function (x) { if (x.target && x.target.closest && x.target.closest('#v-entry')) { clearTimeout(dkT); dkT = setTimeout(keepDraft, 500); } }, true); });
  setInterval(function () { var v = document.getElementById('v-entry'); if (v && !v.hidden) keepDraft(); }, 5000);
  window.addEventListener('pagehide', keepDraft);

  function viewEntry() {
    var el = $('#v-entry');
    if (!E) { var dr = takeDraft(); if (dr) { E = dr.e; E.restoredAt = dr.at; } else E = blank(); }
    var e = E, P = B.perms;
    var rst = e.restoredAt && !e.id ? '<div class="restored"><span>↺ <b>Restored the entry you were typing</b> (last saved on this computer at ' + new Date(e.restoredAt).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' }) + '). Check it, then Save entry.</span><button type="button" class="btn ghost" id="eDraftClear">Clear and start new</button></div>' : '';
    el.innerHTML = '<div class="cz">' + rst + '<div class="cz-entry">' +
      '<div>' +
        (e.id ? '' : '<div id="eDrafts"></div>') +
        (e.id && !B.perms.edit ? '<p class="warn" style="margin:0 0 10px">You can change the patient\'s details (name, birthday, age, sex, address, remarks, vital signs, doctor names). Changing tests, amounts, the discount or the date needs <b>Admin</b>.</p>' : '') +
        (e.addTo ? '<div class="card" style="border-left:6px solid #0b57c2;background:#eef3fd"><b>Adding to today\'s visit ' + esc(e.addTo.nos) + '</b> (' + esc(e.addTo.patient) + ')' +
          '<p class="hint" style="margin:4px 0 0">Already paid earlier: ' + esc(e.addTo.tests.join(', ')) + (B.perms.money ? ' · ' + peso(e.addTo.collected) : '') + '. Collect only for the new tests below. One patient number for the whole day; the Lab app keeps one Access Code.</p>' +
          '<button type="button" class="czlink" id="eSep" style="margin-top:6px">Save as a separate entry instead</button></div>' : '') +
        '<div class="card"><h2>' + (e.id ? 'Edit record' : e.addTo ? 'New tests for ' + esc(e.addTo.nos) : 'New entry') + (e.id ? '<span class="tag warn">Editing</span>' : '') + '</h2>' +
          '<div><div><label>Date of visit <span style="font-weight:400">(change for late entries)</span></label><input type="date" id="eDate" value="' + esc(e.date) + '" max="' + esc(B.today) + '"></div>' +
          '</div><div id="eNums"></div>' +
          (e.emrDraft ? '<p class="warn" style="margin-top:8px"><b>From the clinic EMR:</b> ' + (e.emrConsult ? 'consultation' : 'lab / imaging request') + (e.emrDoctor ? ' by ' + esc(e.emrDoctor) : '') + '. Check the discount and the amount, then Save entry.' + (e.emrMissing && e.emrMissing.length ? '<br>Not found in the price list, add them yourself: <b>' + esc(e.emrMissing.join(', ')) + '</b>' : '') + '</p>' : '') +
          (e.date < B.today ? '<p class="warn" style="margin-top:8px">Late entry for ' + esc(nd(e.date)) + '. It will be counted on that date.</p>' : '') +
          '<div class="sug"><label>Patient name (Last, First)</label><input id="ePat" autocomplete="off" value="' + esc(e.patient) + '" placeholder="e.g. Dela Cruz, Juan"><div id="eSug"></div></div>' +
          '<div class="grid3"><div><label>Birthday</label><input type="date" id="eBday" value="' + esc(e.birthday) + '" min="1900-01-01" max="' + esc(B.today) + '"></div>' +
          '<div><label>Age' + (e.birthday ? ' <span style="font-weight:400">(from birthday)</span>' : '') + '</label><input id="eAge" inputmode="numeric" value="' + esc(e.birthday ? ageAt(e.birthday, e.date) : e.age) + '"' +
          (e.birthday ? ' readonly style="background:#f6f8fb"' : ' placeholder="type age"') + '></div>' +
          '<div><label>Sex</label><select id="eSex"><option value=""></option><option' + (e.sex === 'F' ? ' selected' : '') + '>F</option><option' + (e.sex === 'M' ? ' selected' : '') + '>M</option></select></div></div>' +
          '<label>Address <span style="font-weight:400">(printed on the doctor\'s Rx)</span></label><input id="eAddr" value="' + esc(e.address || '') + '" placeholder="e.g. Brgy. Ibabao, Cuenca, Batangas" autocomplete="off">' +
          '<label>Contact No. <span style="font-weight:400">(for follow-up reminders)</span></label><input id="eContact" value="' + esc(e.contact || '') + '" placeholder="e.g. 0917 123 4567" inputmode="tel" autocomplete="off">' +
          '<label>Discount</label><div class="seg2" id="eDisc">' + B.discounts.filter(function (d) { return d !== 'Other' || e.discountType === 'Other'; }).map(function (d) {
            return '<button type="button" class="chip' + (d === 'Markup' ? ' mk' : d === 'PctOff' ? ' dc' : '') + (e.discountType === d ? ' on' : '') + '" data-d="' + d + '">' + (d === 'Other' ? 'Saved prices' : DL[d]) + '</button>'; }).join('') + '</div><div id="ePct"></div>' +
        '</div>' +
        '<div class="card"><h2>Add tests / services</h2>' +
          '<div class="seg2" id="eTabs">' + P.types.map(function (t) { return '<button type="button" class="chip' + (e.tab === t ? ' on' : '') + '" data-t="' + t + '">' + TL[t] + '</button>'; }).join('') + '</div>' +
          '<input id="eQ" style="margin-top:12px" placeholder="Search: cbc, chem 12, ecg, 2d echo, whole abdomen, appendix…  (Enter adds the top one)" value="' + esc(e.q) + '" autocomplete="off"' + (SEARCH_T[e.tab] ? '' : ' hidden') + '>' +
          '<div id="eGroups"></div><div id="eRes"></div>' +
          '<button type="button" class="btn ghost" id="eCustom" style="margin-top:12px;min-height:40px;padding:8px 14px">+ Item not in the list</button>' +
        '</div>' +
      '</div>' +
      '<div class="cz-right">' +
        '<div class="card"><h2>Selected <span class="hint" style="margin:0" id="eCount"></span></h2><div id="eLines"></div><div id="eVit"></div>' +
          '<label>Remarks</label><textarea id="eRem" rows="2" placeholder="e.g. c/o Dr. ___, PEME, OR no.">' + esc(e.remarks) + '</textarea></div>' +
        '<div class="sum" id="eSum"></div>' +
        '<div class="grid2 noprint"><button type="button" class="btn ghost" id="eClear">' + (e.id ? 'Cancel edit' : 'Clear') + '</button><button type="button" class="btn" id="eSave">' + (e.addTo ? 'Save – add to ' + esc(e.addTo.procNo || e.addTo.labNo || e.addTo.consultNo) : 'Save entry') + '</button></div>' +
      '</div>' +
    '</div></div>';

    var map = { ePat: 'patient', eAge: 'age', eSex: 'sex', eAddr: 'address', eContact: 'contact', eRem: 'remarks' };
    Object.keys(map).forEach(function (id) { $('#' + id).addEventListener('input', function () { e[map[id]] = this.value; }); });
    /* Birthday: update the age only; redrawing the form while typing kicked the cursor out before the year was finished. */
    var bdSet = function () {
      var x = $('#eBday').value, ok = /^(19|20)\d\d-\d\d-\d\d$/.test(x) && x <= B.today, a = $('#eAge');
      e.birthday = ok ? x : '';
      if (ok) { a.value = ageAt(x, e.date); a.readOnly = true; a.style.background = '#f6f8fb'; }
      else if (a.readOnly) { a.readOnly = false; a.style.background = ''; a.value = e.age || ''; a.placeholder = 'type age'; }
    };
    $('#eBday').addEventListener('input', bdSet); $('#eBday').addEventListener('change', bdSet);
    $('#eDate').addEventListener('change', function () { if (!this.value) return; e.date = this.value; viewEntry(); });
    if (!e.peek || e.peek.date !== e.date) {
      var d = e.date;
      call('peekNos', { date: d }).then(function (p) { if (E === e && e.date === d) { p.date = d; e.peek = p; renderNums(); } }).catch(function () {});
    }
    $('#ePat').addEventListener('input', suggest);
    /* typing a different name after picking a patient: their number no longer applies */
    $('#ePat').addEventListener('input', function () { if (e.nos.labNo.fixed) { e.nos.labNo = { v: '', auto: true }; renderNums(); } });
    /* leaving the name box (or Esc) closes the suggestions; a search answer that comes later is not shown */
    $('#ePat').addEventListener('blur', function () { clearTimeout(sugT); sugN++; setTimeout(function () { var s = $('#eSug'); if (s) s.innerHTML = ''; }, 200); });
    $('#ePat').addEventListener('keydown', function (ev) { if (ev.key === 'Escape' || ev.key === 'Tab') { clearTimeout(sugT); sugN++; var s = $('#eSug'); if (s) s.innerHTML = ''; } });
    var applyAll = function () {
      if (e.discountType !== 'Other') e.lines.forEach(function (l) { l.manual = false; l.charged = defCharged(l); applyFees(l); pctPF(l); });
      reprice(); lines();
    };
    /* Inpatient markup (+5 to +40% or a custom %, orange) or a custom % discount (green) */
    var pctBox = function () {
      var el = $('#ePct'); if (!el) return;
      if (e.discountType === 'Markup') {
        var cust = e.mkCustom || (e.pct > 0 && MARKUPS.indexOf(e.pct) < 0);
        el.innerHTML = '<div class="pctbox mk"><b>Inpatient price — add:</b>' + MARKUPS.map(function (m) { return '<button type="button" class="chip mk' + (!cust && e.pct === m ? ' on' : '') + '" data-mk="' + m + '">+' + m + '%</button>'; }).join('') +
          '<button type="button" class="chip mk' + (cust ? ' on' : '') + '" data-mk="c">Custom</button>' +
          (cust ? '<span style="display:inline-flex;align-items:center;gap:4px"><b>+</b><input id="eMkIn" inputmode="decimal" value="' + (e.pct || '') + '" placeholder="e.g. 35"><b>%</b></span>' : '') +
          '<span style="flex-basis:100%;font-size:13px">Prices go UP by this %.' + (cust ? ' Type 1 to 100.' : '') + '</span></div>';
        $$('#ePct [data-mk]').forEach(function (b) { b.onclick = function () {
          var m = b.getAttribute('data-mk');
          if (m === 'c') { e.mkCustom = true; e.pct = 0; pctBox(); applyAll(); $('#eMkIn').focus(); return; }
          e.mkCustom = false; e.pct = +m; pctBox(); applyAll(); }; });
        if ($('#eMkIn')) $('#eMkIn').addEventListener('input', function () { var x = parseFloat(this.value); e.pct = x > 0 && x <= 100 ? Math.round(x * 100) / 100 : 0; applyAll(); });
      } else if (e.discountType === 'PctOff') {
        el.innerHTML = '<div class="pctbox dc"><b>Discount:</b><input id="ePctIn" inputmode="decimal" value="' + (e.pct || '') + '" placeholder="e.g. 10"><b>% off</b><span style="flex-basis:100%;font-size:13px">Prices go DOWN by this %.</span></div>';
        $('#ePctIn').addEventListener('input', function () { var x = parseFloat(this.value); e.pct = x > 0 && x < 100 ? x : 0; applyAll(); });
      } else el.innerHTML = '';
    };
    pctBox();
    $$('#eDisc .chip').forEach(function (b) { b.onclick = function () {
      var d = b.getAttribute('data-d');
      if (d !== e.discountType) { e.pct = d === 'Markup' ? 5 : 0; e.mkCustom = false; }
      e.discountType = d; $$('#eDisc .chip').forEach(function (x) { x.classList.toggle('on', x === b); });
      pctBox(); applyAll(); if (d === 'PctOff') $('#ePctIn').focus(); }; });
    $$('#eTabs .chip').forEach(function (b) { b.onclick = function () {
      e.tab = b.getAttribute('data-t'); e.group = ''; e.q = ''; $('#eQ').value = ''; $('#eQ').hidden = !SEARCH_T[e.tab];
      $$('#eTabs .chip').forEach(function (x) { x.classList.toggle('on', x === b); }); results(); renderNums(); if (SEARCH_T[e.tab]) $('#eQ').focus(); }; });
    $('#eQ').addEventListener('input', function () { e.q = this.value; e.hi = 0; results(); });
    $('#eQ').addEventListener('keydown', function (ev) {
      var items = $$('#eRes .ri');
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); if (!items.length) return; e.hi = (e.hi + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items.forEach(function (x, i) { x.classList.toggle('hi', i === e.hi); }); items[e.hi].scrollIntoView({ block: 'nearest' }); }
      if (ev.key === 'Enter') { ev.preventDefault(); if (items[e.hi]) { add(items[e.hi].getAttribute('data-id')); this.value = ''; e.q = ''; e.hi = 0; results(); } }
    });
    $('#eCustom').onclick = custom;
    $('#eClear').onclick = function () {
      if ((String(e.patient || '').trim() || (e.lines || []).length) && !e.id && !confirm('Clear this entry? What you typed will be removed.')) return;
      E = blank(); dropDraft(); viewEntry();
    };
    if ($('#eDraftClear')) $('#eDraftClear').onclick = function () { if (!confirm('Clear the restored entry and start a new one?')) return; E = blank(); dropDraft(); viewEntry(); };
    $('#eSave').onclick = save;
    if ($('#eSep')) $('#eSep').onclick = function () { e.addTo = null; e.separate = true; e.nos = blankNos(); viewEntry(); toast('This will be saved as a separate entry.'); };
    results(); lines();
    if (!e.id) drafts();
  }
  /* ---------- lab requests sent from the clinic EMR, waiting to be encoded here ---------- */
  var EMR_Q = { 'CBC with platelet count': 'cbc', 'Blood typing (ABO/Rh)': 'blood typ', 'Bleeding & clotting time': 'bleeding', '75 g OGTT': 'ogtt',
    'Uric acid (BUA)': 'uric', 'Lipid profile': 'lipid', 'SGPT (ALT)': 'sgpt', 'SGOT (AST)': 'sgot', 'Total calcium': 'calcium', 'Total protein': 'protein',
    'Bilirubin (total / direct)': 'bilirubin', 'Alkaline phosphatase': 'alkaline', 'Fecal occult blood test': 'occult', 'Urine albumin / creatinine ratio': 'albumin/creatinine',
    'HBsAg screening': 'hbsag', 'Pregnancy test (urine)': 'pregnancy', 'Dengue NS1 / IgG / IgM': 'dengue', 'FBS': 'fbs', 'RBS': 'rbs', 'HbA1c': 'hba1c', 'BUN': 'bun' };
  function matchTest(name) {
    var q = (EMR_Q[name] || String(name).replace(/\(.*?\)/g, '')).toLowerCase().trim(); if (!q) return null;
    var hay = function (p) { return (p.name + ' ' + (p.aliases || '')).toLowerCase(); };
    var pick = function (list) { return list.sort(function (a, b) { return (a.group === 'Send-out') - (b.group === 'Send-out') || (a.group === 'Packages') - (b.group === 'Packages') || a.name.length - b.name.length; })[0]; };
    var act = B.prices.filter(function (p) { return p.active && hay(p).indexOf(q) >= 0; });
    return pick(act.filter(function (p) { return p.type === 'Lab'; })) || pick(act) || null;
  }
  var DR = { list: null, at: 0 };
  function drafts(force) {
    var box = $('#eDrafts'); if (!box || B.perms.types.indexOf('Lab') < 0) return;
    var fresh = DR.list && !force && Date.now() - DR.at < 3000;
    (fresh ? Promise.resolve(DR.list) : call('emrDrafts').then(function (l) { DR = { list: l, at: Date.now() }; return l; })).then(function (list) {
      box = $('#eDrafts'); if (!box) return;
      drBadge(list.length);
      box.innerHTML = '<div class="card" style="border:2px solid #b7791f;background:#fffaf0;' + (list.length ? '' : 'padding:10px 16px') + '"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><h2 style="margin:0">From the clinic EMR' + (list.length ? ' <span class="tag warn">' + list.length + ' waiting</span>' : ' <span class="hint" style="margin:0;font-weight:400">· none waiting</span>') + '</h2><button type="button" class="btn ghost" id="drNow" style="width:auto;min-height:36px;padding:6px 12px;white-space:nowrap;flex:none">↻ Check now</button></div>' +
        list.map(function (d, i) { return '<div class="drrow">' +
          '<div><b>' + esc(d.patient) + '</b> <span class="hint" style="margin:0">' + esc(d.no) + (d.date !== B.today ? ' · ' + esc(nd(d.date)) : '') + '</span>' + (d.addTo ? ' <span class="tag" style="background:#e5eefb;color:#0b57c2">Add to ' + esc(d.addTo.procNo || d.addTo.labNo || d.addTo.consultNo) + '</span>' : '') + (d.consult ? ' <span class="tag" style="background:#e5eefb;color:#0b57c2">Consult</span>' : '') + '<br><span class="hint" style="margin:0">' + esc((d.consult ? [d.consult === 'custom' ? 'Custom consultation' : 'Consultation'] : []).concat(d.tests).join(', ')) + (d.doctor ? ' · ' + esc(d.doctor) : '') + (d.note ? ' · <i>' + esc(d.note) + '</i>' : '') + '</span></div>' +
          (E && E.emrDraft === d.id ? '<div class="drbtn"><span class="tag" style="background:#e6f4ea;color:#137333;white-space:nowrap">✓ In the form below · Save entry to finish</span></div></div>' :
          '<div class="drbtn"><button type="button" class="btn" data-dr="' + i + '">Use</button><button type="button" class="btn ghost" data-drx="' + i + '" title="Remove from this list">✕</button></div></div>'); }).join('') + '</div>';
      $('#drNow', box).onclick = function () { this.textContent = 'Checking…'; drafts(true); };
      $$('[data-dr]', box).forEach(function (b) { b.onclick = function () { useDraft(list[+b.getAttribute('data-dr')]); }; });
      $$('[data-drx]', box).forEach(function (b) { b.onclick = function () {
        var d = list[+b.getAttribute('data-drx')];
        if (!confirm('Remove ' + d.patient + ' from the EMR list? Do this only if the patient will not have the tests here. The doctor sees it as withdrawn in the EMR.')) return;
        call('emrDraftDrop', { ref: d.ref }).then(function () { drafts(true); }).catch(fail); }; });
    }).catch(function () {});
  }
  /* red number on the New patient tab: requests from the EMR waiting to be encoded */
  function drBadge(n) {
    var b = document.querySelector('#tabs button[data-v="entry"]'); if (!b) return;
    var x = b.querySelector('.czbd'); if (!x) { x = document.createElement('i'); x.className = 'czbd'; b.appendChild(x); }
    x.textContent = n || ''; x.hidden = !n;
  }
  function drPeek() { if (!B || B.perms.types.indexOf('Lab') < 0 || (DR.list && Date.now() - DR.at < 20000)) { if (DR.list) drBadge(DR.list.length); return; } call('emrDrafts').then(function (l) { DR = { list: l, at: Date.now() }; drBadge(l.length); }).catch(function () {}); }
  function addToSet(e, a) {
    e.addTo = a; e.separate = false;
    if (a) { e.nos = blankNos(); NOS.forEach(function (n) { if (a[n[0]]) e.nos[n[0]] = { v: a[n[0]], auto: false, fixed: true }; }); e.discountType = a.discountType && B.discounts.indexOf(a.discountType) >= 0 ? a.discountType : e.discountType; }
  }
  /* the EMR doctor's name, as spelled in Main's doctors list (Settings › Price list › Consultation), so the PF report stays together */
  function docMatch(n) {
    var k = function (x) { return String(x || '').split(',')[0].toLowerCase().replace(/^\s*dra?\.?\s+/, '').replace(/[^a-z]/g, ''); }, want = k(n);
    var docs = (B.names && B.names.doctors) || [], hit = docs.filter(function (x) { return k(x) === want; })[0];
    if (!hit && want.length > 3) hit = docs.filter(function (x) { var y = k(x); return y && (y.indexOf(want) >= 0 || want.indexOf(y) >= 0); })[0];
    return hit || '';   /* not in the list: reception picks the doctor */
  }
  function useDraft(d) {
    E = blank(); var e = E;
    e.email = '';
    e.patient = d.patient; e.birthday = d.birthday || ''; e.sex = d.sex || ''; e.address = d.address || ''; e.date = d.date && d.date <= B.today ? d.date : B.today;
    if (d.no) e.nos.labNo = { v: d.no, auto: false, fixed: true };
    if (d.contact) e.contact = d.contact; if (d.email) e.email = d.email;
    e.remarks = (d.consult ? 'From EMR' : 'Request from EMR') + (d.doctor ? ' · ' + d.doctor : '') + (d.note ? ' · ' + d.note : ''); e.emrDraft = d.id; e.emrDoctor = d.doctor; e.emrMissing = []; e.labVisitId = d.labVisitId || '';
    if (d.addTo) addToSet(e, d.addTo);
    e.tab = 'Lab'; viewEntry();
    var t0 = toast; toast = function () {};
    /* items from the EMR carry the Price List ID, so they fill in exactly; older requests (names only) are matched by name */
    var wanted = (d.items && d.items.length ? d.items : d.tests.map(function (n) { return { id: '', name: n }; }));
    try { wanted.forEach(function (x) {
      var p = x.id ? B.prices.filter(function (q) { return q.id === x.id && q.active; })[0] : null; if (!p) p = matchTest(x.name);
      if (p) { if (!e.lines.some(function (l) { return l.item === p.name; })) add(p.id); } else e.emrMissing.push(x.name); }); }
    finally { toast = t0; }
    var docName = d.consult ? docMatch(d.doctor) : '';
    if (d.consult && docName) { toast = function () {}; try { addConsult(d.consult, docName); } finally { toast = t0; } }
    if (d.consult) e.emrConsult = true;
    if (e.lines.length && e.lines.every(function (l) { return l.type === 'Procedure'; })) e.tab = 'Procedure';
    if (d.consult && e.lines.every(function (l) { return l.type === 'Consult'; })) e.tab = 'Consult';
    viewEntry(); window.scrollTo(0, 0);
    toast('Filled from the EMR: ' + e.lines.length + ' item(s). Check the discount and amount, then Save entry.');
    if (d.consult && !docName) pickDoctor(d.consult);   /* the EMR name is not in Main's doctors list */
  }

  var sugT, sugN = 0;
  /* all patients (name, birthday, last visit…) kept on the page, so suggestions appear while typing instead of after a server search.
     Refreshed every 5 minutes and after each save; when it finds nobody, the server is asked too before saying "no patient" */
  var DIR = null, DIR_AT = 0, dirP = null;
  function pkey(x) { return String(x || '').toLowerCase().replace(/[^a-z]/g, ''); }
  function loadDir(force) {
    if (dirP) return dirP;
    if (!force && DIR && Date.now() - DIR_AT < 300000) return Promise.resolve(DIR);
    dirP = call('patientDir').then(function (l) {
      DIR = (l || []).map(function (r) { return { name: r[0], birthday: r[1], age: r[2], sex: r[3], visits: r[4], last: r[5], address: r[6], contact: r[7], k: pkey(r[0]) }; });
      DIR_AT = Date.now(); dirP = null; return DIR;
    }, function (e) { dirP = null; throw e; });
    return dirP;
  }
  function dirFind(q) {
    var w = String(q).split(/[\s,]+/).map(pkey).filter(Boolean); if (!w.length || !DIR) return [];
    return DIR.filter(function (p) { return w.every(function (x) { return p.k.indexOf(x) >= 0; }); })
      .sort(function (a, b) { return a.last < b.last ? 1 : a.last > b.last ? -1 : 0; }).slice(0, 8);
  }
  function suggest() {
    var q = this.value, inp = this; clearTimeout(sugT); var n = ++sugN;
    if (q.trim().length < 2) { $('#eSug').innerHTML = ''; return; }
    var still = function () { return n === sugN && document.activeElement === inp && inp.value === q; };
    var ask = function (msg) {
      var s = $('#eSug'); if (s) s.innerHTML = '<div class="res"><div class="ri sugmsg"><div><span class="spin"></span> ' + msg + '</div></div></div>';
      sugT = setTimeout(function () { call('searchPatients', { q: q }).then(function (list) { if (still()) show(list); }).catch(function () { if (still()) show([]); }); }, 250);
    };
    if (DIR) { var hit = dirFind(q); if (hit.length) show(hit); else ask('Checking all patients…'); if (Date.now() - DIR_AT > 300000) loadDir().catch(function () {}); }
    else { ask('Searching…'); loadDir().catch(function () {}); }
    function show(list) {
        var s = $('#eSug'); if (!s) return;
        if (!still()) return;   /* already left the box or typed more */
        s.innerHTML = list.length ? '<div class="res">' + list.map(function (p, i) {
          return '<div class="ri" data-i="' + i + '"><div>' + (p.no ? '<b>' + esc(p.no) + '</b> · ' : '') + esc(p.name) + '<small>' + esc([p.birthday ? 'born ' + nd(p.birthday) : '', p.age, p.sex].filter(Boolean).join(' / ')) +
            (p.visits ? ' · ' + p.visits + ' visit' + (p.visits > 1 ? 's' : '') + ' · last ' + esc(nd(p.last)) : ' · no Main visit yet') + '</small></div></div>'; }).join('') + '</div>' :
          '<div class="res"><div class="ri sugmsg"><div><b>No patient found for “' + esc(q.trim()) + '”.</b><small>Check the spelling or type the surname only. If this is a new patient, continue typing the full name.</small></div></div></div>';
        $$('.ri', s).forEach(function (r) { r.onmousedown = function () {
          var p = list[+r.getAttribute('data-i')]; E.patient = p.name; E.age = p.age; E.sex = p.sex; E.birthday = p.birthday || ''; if (p.address) E.address = p.address; if (p.contact) E.contact = p.contact;
          E.nos.labNo = p.no ? { v: p.no, auto: false, fixed: true } : { v: '', auto: true };
          s.innerHTML = ''; viewEntry(); }; });
    }
  }

  function groupsOf(t) { var seen = {}, o = []; B.prices.forEach(function (p) { if (p.type === t && p.active && p.group && !seen[p.group]) { seen[p.group] = 1; o.push(p.group); } }); return o; }

  /* browsing a list (no search typed): chem packages first; procedures: chest X-ray, whole abdomen UTZ, 12-lead ECG, 2D echo first; the rest A–Z */
  var TOP_PROC = [/chest/i, /whole\s*abd/i, /\becg\b|\bekg\b|12.?lead/i, /2d.?echo/i];
  function listRank(p) {
    if (p.type === 'Procedure') { for (var i = 0; i < TOP_PROC.length; i++) if (TOP_PROC[i].test(p.name)) return i; return 9; }
    return /^chem/i.test(p.name) ? 0 : /package/i.test(p.group) ? 1 : 2;
  }
  function results() {
    var e = E, q = SEARCH_T[E.tab] ? E.q.trim().toLowerCase() : '', gs = groupsOf(e.tab);
    if (e.tab === 'Consult') {   /* consultation: the regular fee, or a custom one (₱700: ₱500 doctor + ₱200 HappyHearts by default; amounts can be changed) */
      $('#eGroups').innerHTML = '';
      $('#eRes').innerHTML = '<div class="cbtn"><button type="button" class="btn" data-cons="std">Consultation<b>' + peso(CONSULT.std) + '</b><small>Doctor ' + peso(CONSULT.stdPF) + ' · HH ' + peso(CONSULT.std - CONSULT.stdPF) + '</small></button>' +
        '<button type="button" class="btn ghost" data-cons="custom">Custom consultation<b>' + peso(CONSULT.custom) + '</b><small>Doctor ' + peso(CONSULT.customPF) + ' · HH ' + peso(CONSULT.custom - CONSULT.customPF) + '</small></button></div>' +
        '<p class="hint" style="margin:8px 0 0">Tap a consultation, then choose the doctor. The amount, the doctor\'s PF and the doctor can be changed in the Selected list.</p>';
      $$('#eRes [data-cons]').forEach(function (b) { b.onclick = function () { pickDoctor(b.getAttribute('data-cons')); }; });
      return;
    }
    $('#eGroups').innerHTML = !q && gs.length > 1 ? '<div class="chips cols">' + gs.map(function (g) {
      return '<button type="button" class="chip' + (e.group === g ? ' on' : '') + '" data-g="' + esc(g) + '">' + esc(g) + '</button>'; }).join('') + '</div>' : '';
    $$('#eGroups .chip').forEach(function (c) { c.onclick = function () { e.group = e.group === c.getAttribute('data-g') ? '' : c.getAttribute('data-g'); results(); }; });
    if (!q && !e.group && e.tab === 'Lab') {
      var pop = B.popular.map(function (n) { return B.prices.filter(function (p) { return p.name === n && p.active; })[0]; }).filter(Boolean);
      $('#eRes').innerHTML = pop.length ? '<p class="hint">Most used</p><div class="chips cols">' + pop.map(function (p) {
        return '<button type="button" class="chip" data-id="' + esc(p.id) + '">' + esc(short(p.name)) + '</button>'; }).join('') + '</div>' : '';
      $$('#eRes .chip').forEach(function (c) { c.onclick = function () { add(c.getAttribute('data-id')); }; });
      return;
    }
    var w = q.split(/\s+/).filter(Boolean);
    var list = B.prices.filter(function (p) {
      if (p.type !== e.tab || !p.active || (e.group && p.group !== e.group)) return false;
      var h = (p.name + ' ' + p.aliases + ' ' + p.category + ' ' + p.group).toLowerCase();
      return w.every(function (x) { return h.indexOf(x) >= 0; });
    }).map(function (p) {
      /* best match first: exact short name / alias, then name starts with it, then shorter names */
      var nm = p.name.toLowerCase(), al = p.aliases.toLowerCase().split(/\s*,\s*/), sc = 0;
      if (al.indexOf(q) >= 0 || short(nm) === q) sc += 100;
      if (nm.indexOf(q) === 0) sc += 50;
      if ((' ' + nm).indexOf(' ' + q) >= 0) sc += 20;
      return { p: p, sc: sc - nm.length / 100 };
    }).sort(function (a, b) { return q ? b.sc - a.sc : listRank(a.p) - listRank(b.p) || a.p.name.localeCompare(b.p.name, undefined, { numeric: true }); }).map(function (x) { return x.p; }).slice(0, 80);
    $('#eRes').innerHTML = list.length ? '<div class="res cols">' + list.map(function (p, i) {
      return '<div class="ri' + (i === e.hi ? ' hi' : '') + '" data-id="' + esc(p.id) + '"><div>' + esc(p.name) + '<small>' + esc(p.category) + (p.inHH ? '' : ' · not in HH income') + '</small></div>' +
        '<div class="p">' + (p.regular ? peso(p.regular) : '<span class="hint">Inquire</span>') + '<small>SC/PWD ' + peso(p.senior) + '</small></div></div>'; }).join('') + '</div>'
      : (q ? '<p class="hint">No match. Use “Item not in the list”.</p>' : '');
    $$('#eRes .ri').forEach(function (r) { r.onclick = function () { add(r.getAttribute('data-id')); }; });
  }

  /* Senior / PWD can have their own fees (Price list "Sr" columns); blank means same as regular. */
  function applyFees(l) {
    var sr = E.discountType === 'Senior' || E.discountType === 'PWD', f = l.fees;
    if (!f) return;
    l.readersFee = sr && f.srReadersFee != null ? f.srReadersFee : f.readersFee;
    l.rmtFee = sr && f.srRmtFee != null ? f.srRmtFee : f.rmtFee;
    l.doctorPF = sr && f.srDoctorPF != null ? f.srDoctorPF : f.doctorPF;
  }
  /* Group prices: when the patient has 3 or more lab tests, or any package, tests with a group price use it.
     No senior / PWD discount on group-priced tests, packages and items marked "No senior discount" (e.g. med cert). */
  function groupMode() {
    var labs = E.lines.filter(function (l) { return l.type === 'Lab'; });
    return labs.length >= 3 || labs.some(function (l) { return l.isPackage; });
  }
  function defCharged(l) {
    var d = E.discountType;
    if (d === 'Complimentary') return 0;
    if (d === 'Markup' && E.pct > 0) return Math.round(num(l.price) * (1 + E.pct / 100));
    if (l.type === 'Histopath' && d !== 'Markup') return l.price;   /* no senior / PWD or other discount on histopath */
    if (d === 'PctOff' && E.pct > 0) return Math.round(num(l.price) * (1 - E.pct / 100));
    if ((d === 'Senior' || d === 'PWD') && !l.noSenior && !l.grouped) return l.senior;
    return l.price;
  }
  function pctPF(l) { if (num(l.hhPct) > 0) l.doctorPF = r2(num(l.charged) - num(l.charged) * num(l.hhPct) / 100); }
  function reprice() {
    var g = groupMode();
    E.lines.forEach(function (l) {
      if (l.solo == null) return;
      l.grouped = g && l.type === 'Lab' && l.groupPrice > 0;
      l.price = l.grouped ? l.groupPrice : l.solo;
      if (E.discountType !== 'Other' && !l.manual) l.charged = defCharged(l);
      pctPF(l);
    });
  }
  /* histopath: referral ₱500 and HH ₱600 are fixed, the rest is the patho fee. Used when the Price list has no fees for the item. */
  var HISTO = { referral: 500, hh: 600 };
  function histoFees(l) {
    if (l.type !== 'Histopath') return;
    l.noSenior = true;
    var pr = num(l.price);
    if (!num(l.referralFee) && !num(l.pathoFee) && pr > HISTO.referral + HISTO.hh) { l.referralFee = HISTO.referral; l.pathoFee = pr - HISTO.referral - HISTO.hh; }
  }
  function add(id) {
    var p = B.prices.filter(function (x) { return x.id === id; })[0]; if (!p) return;
    var l = { type: p.type, group: p.group, item: p.name, price: p.regular, solo: p.regular, groupPrice: p.groupPrice, isPackage: p.group === 'Packages',
      noSenior: p.noSenior, hhPct: p.hhPct, senior: p.senior, inHH: p.inHH, showRmt: p.rmtFee > 0,
      sendOut: 0, readersFee: p.readersFee, rmtFee: p.rmtFee, doctorPF: p.doctorPF, pathoFee: p.pathoFee, referralFee: p.referralFee || 0,
      reader: '', rmt: '', doctor: '', pathologist: '', referredBy: '',
      fees: { readersFee: p.readersFee, rmtFee: p.rmtFee, doctorPF: p.doctorPF, srReadersFee: p.srReadersFee, srRmtFee: p.srRmtFee, srDoctorPF: p.srDoctorPF } };
    if (p.group === 'Send-out') { l.isCost = true; l.price = l.solo = 0; l.noSenior = true; l.sendOut = p.sendOut || 100; }
    histoFees(l);
    l.charged = defCharged(l); applyFees(l); E.lines.push(l); reprice(); lines();
    toast('Added: ' + short(p.name));
  }
  /* the two consultation choices: ₱800 (Doctor ₱600 · HH ₱200) and custom ₱700 (Doctor ₱500 · HH ₱200).
     The regular one uses the Price List item named "Consultation" when there is one, always with the ₱600 PF. */
  var CONSULT = { std: 800, stdPF: 600, custom: 700, customPF: 500 };
  /* consultation: choose the doctor right away, so the patient reaches that doctor's EMR (the doctor picked last today comes first) */
  function lastDoc() { try { var x = JSON.parse(localStorage.getItem('hh-last-doc') || 'null'); return x && x.d === B.today ? x.n : ''; } catch (e) { return ''; } }
  function pickDoctor(kind) {
    var docs = (B.names && B.names.doctors || []).slice(), last = lastDoc();
    if (!docs.length) return addConsult(kind);   /* no doctors list yet: type the doctor in Selected */
    if (last && docs.indexOf(last) > 0) { docs.splice(docs.indexOf(last), 1); docs.unshift(last); }
    var std = kind === 'std', pr = std ? CONSULT.std : CONSULT.custom, pf = std ? CONSULT.stdPF : CONSULT.customPF;
    var m = modal('<div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><h2 style="margin:0">Which doctor?</h2><button class="btn ghost" id="pdX" style="width:auto;min-height:38px;padding:6px 14px">Cancel</button></div>' +
      '<p class="hint" style="margin:4px 0 12px">' + (std ? 'Consultation' : 'Custom consultation') + ' ' + peso(pr) + ' · Doctor ' + peso(pf) + ' · HH ' + peso(pr - pf) + '</p>' +
      docs.map(function (d, i) { return '<button type="button" class="pdoc' + (d === last ? ' on' : '') + '" data-doc="' + i + '"><span>' + esc(d) + '</span>' + (d === last ? '<small>last picked today</small>' : '') + '</button>'; }).join('') +
      '<p class="hint" style="margin:8px 0 0">The amount and the doctor\'s PF can still be changed in Selected.</p>');
    $('#pdX', m).onclick = function () { m.remove(); };
    $$('[data-doc]', m).forEach(function (b) { b.onclick = function () {
      var d = docs[+b.getAttribute('data-doc')]; m.remove();
      try { localStorage.setItem('hh-last-doc', JSON.stringify({ d: B.today, n: d })); } catch (e) { }
      addConsult(kind, d);
    }; });
  }
  function addConsult(kind, doctor) {
    var std = kind === 'std', pl = std ? B.prices.filter(function (p) { return p.type === 'Consult' && p.active && /^consultation$/i.test(p.name.trim()); })[0] : null;
    if (pl) {
      add(pl.id); var a = E.lines[E.lines.length - 1];
      if (a && a.type === 'Consult') { a.doctorPF = a.fees.doctorPF = CONSULT.stdPF; a.fees.srDoctorPF = null; if (doctor) a.doctor = doctor; applyFees(a); reprice(); lines(); }
      return;
    }
    var pr = std ? CONSULT.std : CONSULT.custom, pf = std ? CONSULT.stdPF : CONSULT.customPF;
    var l = { custom: std, type: 'Consult', group: 'Consultation', item: std ? 'Consultation' : 'Consultation (custom)', price: pr, solo: pr, groupPrice: 0, senior: r2(pr * 0.8), inHH: true, noSenior: false, hhPct: 0,
      sendOut: 0, readersFee: 0, rmtFee: 0, doctorPF: pf, pathoFee: 0, referralFee: 0, reader: '', rmt: '', doctor: doctor || '', pathologist: '', referredBy: '',
      fees: { readersFee: 0, rmtFee: 0, doctorPF: pf, srReadersFee: null, srRmtFee: null, srDoctorPF: null } };
    l.charged = defCharged(l); applyFees(l); E.lines.push(l); reprice(); lines();
    toast('Added: ' + l.item + (doctor ? ' · ' + doctor : ''));
  }
  function custom() {
    var e = E;
    var m = modal('<h2>Item not in the list</h2><p class="hint">Type: <b>' + TL[e.tab] + '</b>. It will be saved to the Price list when you save the entry, so it shows next time.</p>' +
      '<label>Name</label><input id="cN"><label>Regular price</label><input id="cP" inputmode="decimal">' +
      '<div class="grid2" style="margin-top:16px;display:grid;grid-template-columns:1fr 1fr;gap:10px"><button class="btn ghost" id="cX">Cancel</button><button class="btn" id="cOk">Add</button></div>');
    $('#cX', m).onclick = function () { m.remove(); };
    $('#cOk', m).onclick = function () {
      var n = $('#cN', m).value.trim(); if (!n) return toast('Type a name', true);
      var pr = num($('#cP', m).value);
      var l = { custom: true, type: e.tab, group: 'Added items', item: n, price: pr, solo: pr, groupPrice: 0, senior: r2(pr * 0.8), inHH: true, sendOut: 0, readersFee: 0, rmtFee: 0, doctorPF: 0, pathoFee: 0, referralFee: 0, reader: '', rmt: '', doctor: '', pathologist: '', referredBy: '' };
      histoFees(l); l.charged = defCharged(l); e.lines.push(l); m.remove(); reprice(); lines();
    };
  }
  function lineHH(l) {
    if (l.isCost) return -num(l.sendOut);
    if (l.inHH === false) return 0;
    return num(l.charged) - num(l.sendOut) - num(l.readersFee) - num(l.rmtFee) - num(l.pathoFee) - num(l.referralFee) - num(l.doctorPF);
  }
  function netText(l) { if (l.isCost) return 'Deducted from HappyHearts: <b>' + peso(-num(l.sendOut)) + '</b>'; return l.inHH === false ? '<span class="tg t-no">Not in HappyHearts income</span>' : 'HappyHearts: <b>' + peso(lineHH(l)) + '</b>'; }
  function fld(i, k, label, v, list) {
    var n = ['charged', 'sendOut', 'readersFee', 'rmtFee', 'pathoFee', 'referralFee', 'doctorPF'].indexOf(k) >= 0;
    return '<div><label>' + label + '</label><input data-i="' + i + '" data-k="' + k + '" value="' + esc(v) + '"' + (n ? ' inputmode="decimal"' : '') + (list ? ' list="czdl-' + list + '"' : '') + '></div>';
  }
  /* vital signs for consults: taken at reception, sent to the doctor's EMR with the patient */
  var VITS = [['bp', 'BP', '120/80'], ['hr', 'HR', 'bpm'], ['rr', 'RR', '/min'], ['temp', 'Temp', '°C'], ['spo2', 'O₂ sat', '%'], ['wt', 'Weight', 'kg'], ['ht', 'Height', 'cm']];
  function hasConsult() { return E && E.lines.some(function (l) { return l.type === 'Consult' && !l.isCost; }); }
  function drawVit() {
    var box = $('#eVit'); if (!box) return;
    if (!hasConsult()) { box.innerHTML = ''; return; }
    var e = E; e.vitals = e.vitals || {};
    box.innerHTML = '<label style="margin-top:10px">Vital signs <span style="font-weight:400">(optional; the doctor sees them in the EMR)</span></label>' +
      '<div class="grid3" style="gap:8px">' + VITS.map(function (x) { return '<div><label style="font-size:13px;margin:0">' + x[1] + '</label><input data-vit="' + x[0] + '" value="' + esc(e.vitals[x[0]] || '') + '" placeholder="' + esc(x[2]) + '" inputmode="' + (x[0] === 'bp' ? 'text' : 'decimal') + '" maxlength="12"></div>'; }).join('') + '</div>';
    box.querySelectorAll('[data-vit]').forEach(function (i) { i.addEventListener('input', function () { e.vitals[i.dataset.vit] = i.value.trim(); }); });
  }
  function lines() {
    setTimeout(drawVit, 0);
    var e = E, n = B.names;
    $('#eCount').textContent = e.lines.length ? '(' + e.lines.length + ')' : '';
    var dl = ['readers', 'rmts', 'pathologists', 'referrers', 'doctors'].map(function (k) {
      return '<datalist id="czdl-' + k + '">' + (n[k] || []).map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist>'; }).join('');
    $('#eLines').innerHTML = dl + (e.lines.length ? e.lines.map(function (l, i) {
      var f = l.isCost ? fld(i, 'sendOut', 'Amount', l.sendOut)
        : fld(i, 'charged', 'Amount' + (num(l.price) !== num(l.charged) ? ' <span style="font-weight:400">(reg ' + peso(l.price) + ')</span>' : ''), l.charged);
      if (!l.isCost && (l.type === 'Consult' || (l.type === 'Other' && (num(l.doctorPF) || num(l.hhPct))))) f += fld(i, 'doctorPF', 'Doctor’s PF' + (num(l.hhPct) ? ' (' + (100 - num(l.hhPct)) + '%)' : ''), l.doctorPF) + fld(i, 'doctor', 'Doctor', l.doctor, 'doctors');
      if (l.type === 'Procedure' && l.inHH !== false) f += fld(i, 'readersFee', 'Reader’s fee', l.readersFee) +
        (num(l.rmtFee) || l.showRmt ? fld(i, 'rmtFee', 'RMT fee', l.rmtFee) : '');
      if (l.type === 'Histopath') f += fld(i, 'pathoFee', 'Patho fee + processing', l.pathoFee) + fld(i, 'pathologist', 'Pathologist name (who gets it)', l.pathologist, 'pathologists') +
        fld(i, 'referralFee', 'Referral fee', l.referralFee) + fld(i, 'referredBy', 'Referred by (doctor\'s name)', l.referredBy, 'referrers');
      var tags = (l.grouped ? ' <span class="tg t-Consult">group price</span>' : '') + ((l.noSenior || l.grouped) && (e.discountType === 'Senior' || e.discountType === 'PWD') ? ' <span class="tg t-Other">no senior discount</span>' : '') +
        (num(l.hhPct) ? ' <span class="tg t-Other">HH ' + num(l.hhPct) + '%</span>' : '') + (l.custom ? ' <span class="tg t-Other">new item</span>' : '') +
        (e.pct > 0 && !l.manual && num(l.price) > 0 && e.discountType === 'Markup' ? ' <span class="tg t-mk">+' + e.pct + '% inpatient</span>' : '') +
        (e.pct > 0 && !l.manual && num(l.price) > 0 && e.discountType === 'PctOff' ? ' <span class="tg t-dc">−' + e.pct + '% off</span>' : '');
      return '<div class="ln"><div class="hd"><span class="tg t-' + l.type + '">' + (l.type === 'Histopath' ? 'Histo' : l.type) + '</span><b>' + esc(l.item) + tags + '</b><button type="button" class="x" data-del="' + i + '" aria-label="Remove">×</button></div>' +
        '<div class="f">' + f + '</div><div class="net" id="czn' + i + '">' + netText(l) + '</div></div>';
    }).join('') : '<p class="hint">Nothing yet. Search on the left (or above on phones) and tap a test.</p>');
    $$('#eLines input[data-k]').forEach(function (inp) {
      inp.addEventListener('input', function () {
        var i = +inp.getAttribute('data-i'), l = e.lines[i], k = inp.getAttribute('data-k'); l[k] = inp.value;
        if (k === 'charged') { l.manual = true; if (num(l.hhPct) > 0) { pctPF(l); var pf = $('#eLines input[data-i="' + i + '"][data-k="doctorPF"]'); if (pf) pf.value = l.doctorPF; } }
        $('#czn' + i).innerHTML = netText(l); sum();
      });
    });
    $$('#eLines [data-del]').forEach(function (b) { b.onclick = function () { e.lines.splice(+b.getAttribute('data-del'), 1); reprice(); lines(); }; });
    sum(); renderNums();
  }
  function sum() {
    var t = { reg: 0, paid: 0, so: 0, pf: 0, rd: 0, rmt: 0, pa: 0, rf: 0, no: 0, hh: 0 };
    E.lines.forEach(function (l) {
      t.reg += num(l.price); t.paid += num(l.charged); t.hh += lineHH(l);
      if (l.inHH === false) { t.no += num(l.charged); return; }
      t.so += num(l.sendOut); t.pf += num(l.doctorPF); t.rd += num(l.readersFee); t.rmt += num(l.rmtFee); t.pa += num(l.pathoFee); t.rf += num(l.referralFee);
    });
    $('#eSum').innerHTML = row('Patient pays', peso(t.paid) + (t.reg !== t.paid ? ' <span style="opacity:.6;font-weight:400">(reg ' + peso(t.reg) + ')</span>' : '')) +
      (t.so ? row('Less send-out cost', peso(-t.so)) : '') + (t.pf ? row('Less doctor’s PF', peso(-t.pf)) : '') +
      (t.rd ? row('Less reader’s fee', peso(-t.rd)) : '') + (t.rmt ? row('Less RMT fee', peso(-t.rmt)) : '') +
      (t.pa ? row('Less patho fee', peso(-t.pa)) : '') + (t.rf ? row('Less referral fee', peso(-t.rf)) : '') +
      (t.no ? row('Not in HH income (US / X-ray / home service)', peso(-t.no)) : '') + row('HappyHearts income', peso(t.hh), 'hh');
  }
  function save() {
    var e = E, b = $('#eSave');
    if (!e.patient.trim()) return toast('Type the patient name', true);
    if (!e.lines.length) return toast('Add at least one test or service', true);
    if (e.discountType === 'PctOff' && !(e.pct > 0)) return toast('Type the discount % (or choose another discount)', true);
    if (e.discountType === 'Markup' && !(e.pct > 0)) return toast('Type the inpatient % (or choose +5 to +40%)', true);
    var noDoc = -1; e.lines.forEach(function (l, i) { if (noDoc < 0 && l.type === 'Consult' && !l.isCost && !String(l.doctor || '').trim()) noDoc = i; });
    if (noDoc >= 0) {
      var di = document.querySelector('#eLines input[data-i="' + noDoc + '"][data-k="doctor"]') || document.querySelector('input[data-i="' + noDoc + '"][data-k="doctor"]');
      if (di) { di.classList.add('needdoc'); di.scrollIntoView({ block: 'center', behavior: 'smooth' }); di.focus(); di.addEventListener('input', function () { di.classList.remove('needdoc'); }, { once: true }); }
      return toast('Choose the doctor for the consultation before saving', true);
    }
    b.disabled = true; b.textContent = 'Saving…';
    var v = { id: e.id, date: e.date, labNo: e.nos.labNo.auto ? '' : e.nos.labNo.v, procNo: e.nos.procNo.auto ? '' : e.nos.procNo.v,
      consultNo: e.nos.consultNo.auto ? '' : e.nos.consultNo.v, labVisitId: e.labVisitId || '', emrDraft: e.emrDraft || '', addTo: e.addTo ? e.addTo.id : '', separate: !!e.separate, dupOk: !!e.dupOk, patient: e.patient, email: e.email || '', address: e.address || '', contact: e.contact || '', birthday: e.birthday, age: e.birthday ? ageAt(e.birthday, e.date) : e.age, sex: e.sex, discountType: e.discountType, discountPct: e.pct, remarks: e.remarks, vitals: hasConsult() ? (e.vitals || {}) : {},
      lines: e.lines.map(function (l) { return { custom: !!l.custom, hhPct: num(l.hhPct), isCost: !!l.isCost, type: l.type, group: l.group, item: l.item, recordedAs: l.recordedAs, price: num(l.price), charged: num(l.charged), inHH: l.inHH !== false,
        sendOut: num(l.sendOut), readersFee: num(l.readersFee), rmtFee: num(l.rmtFee), doctorPF: num(l.doctorPF), pathoFee: num(l.pathoFee), referralFee: num(l.referralFee),
        reader: l.reader, rmt: l.rmt, doctor: l.doctor, pathologist: l.pathologist, referredBy: l.referredBy }; }) };
    (e.id ? askPin('Save changes to this patient', 'Changing or removing tests in a saved record needs your PIN.') : Promise.resolve({ pin: '' })).then(function (ap) {
    if (!ap) { b.disabled = false; b.textContent = 'Save entry'; return; }
    busy(call('saveVisit', { visit: v, pin: ap.pin })).then(function (r) {
      setTimeout(function () { loadDir(true).catch(function () {}); }, 1500);   /* the new / updated patient appears in suggestions */
      if (r.dupConsult) {   /* already a consultation with the same doctor today: usually a double entry */
        b.disabled = false; b.textContent = 'Save entry';
        var dc = r.dupConsult;
        if (!confirm(dc.patient + ' already has a consultation with ' + dc.doctor + ' today (' + dc.nos + ').\n\nThis looks like a double entry.\n\nOK = save another consultation with ' + dc.doctor + ' anyway\nCancel = go back (nothing is saved)')) return;
        e.dupOk = true; return save();
      }
      if (r.needMerge) {   /* this patient already has a record today */
        b.disabled = false; b.textContent = 'Save entry';
        var nm = r.needMerge;
        if (confirm(nm.patient + ' already has ' + nm.nos + ' today (' + nm.tests.join(', ') + ').\n\nOK = add to ' + nm.nos + ' (recommended: one entry a day; a consultation with another doctor goes here too)\nCancel = save as a separate entry')) addToSet(e, nm); else e.separate = true;
        return save();
      }
      e.lines.forEach(function (l) { [['reader', 'readers'], ['rmt', 'rmts'], ['pathologist', 'pathologists'], ['referredBy', 'referrers']].forEach(function (p) {
        var x = String(l[p[0]] || '').trim(); if (x && B.names[p[1]].indexOf(x) < 0) B.names[p[1]].push(x); }); });
      if (r.prices) B.prices = r.prices;
      toast((r.merged ? 'Added to ' : 'Saved ') + [r.labNo, r.procNo, r.consultNo].filter(Boolean).join(' · ') + (r.merged && B.perms.money ? ' · collected now ' + peso(r.collectedNow) : '') + (B.perms.full ? ' · HappyHearts ' + peso(r.hhIncome) : '') + ' · patient counted' + (r.lab ? ' · ' + r.lab : ''), /NOT sent/.test(r.lab || ''));
      if (e.emrDraft) DR.list = (DR.list || []).filter(function (x) { return x.id !== e.emrDraft; });   /* Main closes the EMR request when it saves */
      setTimeout(function () { listCall({ from: B.today, to: B.today, q: '' }).catch(function () {}); }, 400);   /* Records shows the new entry at once */
      E = blank(); dropDraft(); viewEntry(); $('#ePat').focus(); drafts(true);
    }).catch(function (err) { b.disabled = false; b.textContent = 'Save entry'; fail(err); });
    });
  }

  /* ================================================================ RECORDS */
  function nosText(v) { var t = [v.labNo, v.procNo, v.consultNo].filter(Boolean); if (!v.labNo && v.pno) t.push('patient ' + v.pno); return t.length ? ' · ' + esc(t.join(' · ')) : ''; }
  /* H (patient number) is the main number; P and C (separate logbooks) are shown small */
  function nosCell(v) {
    var main = v.labNo || v.procNo || v.consultNo; if (!main) return '—';
    var rest = [v.labNo, v.procNo, v.consultNo].filter(function (x) { return x && x !== main; });
    if (!v.labNo && v.pno) rest.push(v.pno);   /* consult-only / procedure-only line: the patient's own H number */
    return '<b>' + esc(main) + '</b>' + (rest.length ? '<div class="nossub">' + rest.map(esc).join(' · ') + '</div>' : '');
  }
  function nosTags(v) { var t = [v.labNo, v.procNo, v.consultNo].filter(Boolean); return t.map(function (x, i) { return '<span class="tg t-Lab" style="font-size:' + (i ? '10.5px;opacity:.8' : '13px') + '">' + esc(x) + '</span>'; }).join(' '); }
  /* Total of the records listed (not counting void). */
  function recentNote(from, what) { return '<div class="secnote">💵 You see ' + what + ' from <b>' + esc(nd(from)) + '</b> to today only (today and the 2 days before). Older entries: Admin only.</div>'; }
  function recTotal(list) {
    var live = list.filter(function (v) { return v.status !== 'Void' && !v.old; }), pts = {};
    live.forEach(function (v) { pts[v.date + '|' + v.patient.toLowerCase().replace(/[^a-z]/g, '')] = 1; });
    var h = '<div class="card tot2"><b>Total</b>' + row('Records', live.length + (list.length > live.length ? ' (+' + (list.length - live.length) + ' void)' : '')) + row('Patients', Object.keys(pts).length);
    if (B.perms.money && !B.perms.full) {
      /* secretary: each day's cash, and the HappyHearts share to surrender to the clinic */
      var paidOf = function (v) { return num(v.Collected) || (num(v.Gross) - num(v.Discount)) || 0; }, days = {};
      live.filter(function (v) { return !v.noMoney && !v.old; }).forEach(function (v) { var x = days[v.date] || (days[v.date] = { paid: 0, hh: 0, us: 0, n: 0 }); x.paid += paidOf(v); x.hh += num(v.HHIncome) || 0; x.us += usxrOf(v); x.n++; });
      var dk = Object.keys(days).sort().reverse(), T = { paid: 0, hh: 0, us: 0 };
      h += '<table class="t cashd"><thead><tr><th>Day</th><th class="n">Collected</th><th class="n">HappyHearts<br><span style="font-weight:600">to surrender</span></th><th class="n">US / X-ray</th></tr></thead><tbody>' +
        dk.map(function (d) { var x = days[d]; T.paid += x.paid; T.hh += x.hh; T.us += x.us;
          return '<tr><td>' + esc(sd(d)) + (d === B.today ? ' <span class="hint">(today)</span>' : '') + '<div class="hint" style="margin:0">' + x.n + ' patient(s)</div></td><td class="n">' + peso(x.paid) + '</td><td class="n"><b>' + peso(x.hh) + '</b></td><td class="n us-c">' + peso(x.us) + '</td></tr>'; }).join('') +
        '</tbody><tfoot><tr><td><b>Total</b></td><td class="n"><b>' + peso(T.paid) + '</b></td><td class="n"><b>' + peso(T.hh) + '</b></td><td class="n us-c"><b>' + peso(T.us) + '</b></td></tr></tfoot></table>' +
        '<div class="hint" style="margin:6px 0 0">HappyHearts = the clinic\'s share after doctors\' PF, reader / RMT / patho fees and send-out costs. US / X-ray is separate.</div>';
    } else if (B.perms.money) {
      var sumk = function (k) { return live.reduce(function (a, v) { return a + (num(v[k]) || 0); }, 0); };
      var us = live.reduce(function (a, v) { return a + usxrOf(v); }, 0);
      h += row('Patients paid', peso(sumk('Collected') || sumk('Gross') - sumk('Discount'))) + row('HappyHearts income', peso(sumk('HHIncome')), 'tot') +
        '<div class="usxr-t">' + row('Ultrasound &amp; X-ray income', peso(us), 'tot') + '</div><div class="hint" style="margin:6px 0 0">Ultrasound &amp; X-ray collections, separate from HappyHearts income.</div>';
    }
    return h + '</div>';
  }
  /* Patient list: one row per patient — date, patient number, name (tests below), amounts. */
  function vlist(list) {
    var money = B.perms.money, full = !!(B.perms.full || B.perms.recent), lockC = '<span title="Admin only">🔒</span>';
    return '<div class="card" style="padding:8px 12px"><div class="scroll" style="max-height:none"><table class="t plist"><thead><tr><th>Date</th><th>Patient No.</th><th>Patient / tests done</th>' +
      (money ? '<th class="n">Paid</th>' + (full ? '<th class="n">HappyHearts</th><th class="n us-c">US / X-ray</th>' : '') : '') + '</tr></thead><tbody>' +
      list.map(function (v) {
        return '<tr class="vc' + (v.status === 'Void' ? ' void' : '') + '" data-id="' + esc(v.id) + '" style="cursor:pointer">' +
          '<td style="white-space:nowrap">' + esc(nd(v.date)) + '</td>' +
          '<td style="white-space:nowrap">' + nosCell(v) + '</td>' +
          '<td><b>' + esc(v.patient) + '</b>' + (v.status === 'Void' ? ' <span class="tg t-no" style="text-decoration:none">' + (v.deletedBy ? 'deleted by ' + esc(v.deletedBy) : 'void') + '</span>' : '') + (v.old ? ' <span class="tg t-Other">old record</span>' : '') + (v.discountType !== 'Regular' ? ' <span class="tg t-Other">' + esc(DL[v.discountType] || v.discountType) + '</span>' : '') +
          '<div class="hint" style="margin:2px 0 0;font-size:13px">' + esc(v.items.map(function (i) { return short(i.item); }).join(', ')) + '</div>' +
          (money && v.payments && v.payments.length > 1 ? '<div class="hint" style="margin:2px 0 0;font-size:13px;color:#0b57c2">paid in ' + v.payments.length + ' parts: ' + v.payments.map(function (p) { return esc(p.at) + ' ' + peso(p.amt); }).join(' · ') + '</div>' : '') +
          (v.needsReview ? '<div class="warn">Check: ' + esc(v.needsReview) + '</div>' : '') + '</td>' +
          (money ? '<td class="n">' + (v.old ? '—' : v.noMoney ? lockC : peso(v.Collected || v.Gross - v.Discount)) + '</td>' +
            (full ? '<td class="n"><b>' + (v.old ? '—' : peso(v.HHIncome)) + '</b></td><td class="n us-c"><b>' + (v.old || v.status === 'Void' || !usxrOf(v) ? '—' : peso(usxrOf(v))) + '</b></td>' : '') : '') + '</tr>';
      }).join('') + '</tbody></table></div></div>';
  }
  var REC_EL = null;
  function viewRec() {
    var el = REC_EL && document.body.contains(REC_EL) && !REC_EL.closest('[hidden]') ? REC_EL : $('#v-rec'), t = B.today;
    REC = REC || { from: t, to: t, q: '' };
    var rf = B.perms.full ? '' : (B.recentFrom || prevDays(t, 2));   /* secretary: today and the 2 days before only */
    if (rf && REC.from < rf) REC.from = rf; if (rf && REC.to < rf) REC.to = t;
    el.innerHTML = '<div class="cz"><div class="card noprint"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><h2 style="margin:0">Patient list</h2><button class="btn ghost" id="rRefresh" style="width:auto;padding:8px 16px">↻ Refresh</button></div><div class="grid2" style="margin-top:10px"><div><label>From</label><input type="date" id="rF" value="' + REC.from + '"></div>' +
      '<div><label>To</label><input type="date" id="rT" value="' + REC.to + '"></div></div>' +
      '<label>Search patient name or reference no. (H, P or C), ' + (rf ? 'last 3 days' : 'all dates') + '</label><input id="rQ" value="' + esc(REC.q) + '" placeholder="e.g. Dela Cruz or H26-115"></div><div id="rList"></div></div>';
    var show = function (l, updating) {
      var el = $('#rList'); if (!el) return;
      el.innerHTML = (updating ? '<p class="hint" style="margin:0 0 6px">Updating…</p>' : '') + (B.perms.money && !B.perms.full ? recentNote(B.recentFrom || prevDays(B.today, 2), 'records') : '') + (l.length ? '<p class="hint" style="margin:0 0 8px">' + l.length + ' record(s)' + (l.length === 300 ? ' (first 300)' : '') + '</p>' + vlist(l) + recTotal(l) : '<div class="card"><p class="hint" style="margin:0">No records.</p></div>');
      $$('#rList .vc').forEach(function (c) { c.onclick = function () { openVisit(c.getAttribute('data-id')); }; });
    };
    var load = function () {
      REC = { from: $('#rF').value, to: $('#rT').value, q: $('#rQ').value };
      var k = JSON.stringify(REC), mine = ++RCn;
      /* SPEED: the last list for the same dates shows at once, then the fresh one replaces it */
      if (RC[k]) show(RC[k], true); else spin($('#rList'));
      listCall(REC).then(function (l) { if (mine === RCn) show(l, false); }).catch(fail);
    };
    if (rf) { ['#rF', '#rT'].forEach(function (s) { var x = $(s); x.min = rf; x.max = t; }); $('#rF').value = REC.from; $('#rT').value = REC.to; }
    var clampD = function () { if (!rf) return; ['#rF', '#rT'].forEach(function (s) { var x = $(s); if (x.value && x.value < rf) { x.value = rf; toast('Only today and the 2 days before. Older records: Admin.', true); } }); };
    var tm; $('#rQ').oninput = function () { clearTimeout(tm); tm = setTimeout(load, 350); };
    $('#rF').onchange = function () { clampD(); load(); }; $('#rT').onchange = function () { clampD(); load(); }; $('#rRefresh').onclick = function () { load(); toast('List updated'); }; load();
  }
  function openVisit(id) {
    busy(call('getVisit', { id: id })).then(function (v) {
      var money = B.perms.money && !v.old && !v.noMoney, full = money && !!(B.perms.full || B.perms.recent);
      var rows = v.items.map(function (i) {
        var ex = [];
        if (full) {
          if (i.sendOut) ex.push('send-out ' + peso(i.sendOut));
          if (i.doctorPF) ex.push('doctor ' + peso(i.doctorPF) + (i.doctor ? ' (' + esc(i.doctor) + ')' : ''));
          if (i.readersFee) ex.push('reader ' + peso(i.readersFee) + (i.reader ? ' (' + esc(i.reader) + ')' : ''));
          if (i.rmtFee) ex.push('RMT ' + peso(i.rmtFee) + (i.rmt ? ' (' + esc(i.rmt) + ')' : ''));
          if (i.pathoFee) ex.push('patho ' + peso(i.pathoFee) + (i.pathologist ? ' (' + esc(i.pathologist) + ')' : ''));
          if (i.referralFee) ex.push('referral ' + peso(i.referralFee) + (i.referredBy ? ' (' + esc(i.referredBy) + ')' : ''));
        } else if (i.doctor) ex.push(esc(i.doctor));
        if (!i.inHH) ex.push('not in HH income');
        return '<tr><td><span class="tg t-' + esc(i.type) + '">' + esc(i.type === 'Histopath' ? 'Histo' : i.type) + '</span> ' + esc(i.item) +
          (i.recordedAs && i.recordedAs.toLowerCase() !== i.item.toLowerCase() ? ' <span class="hint">(“' + esc(i.recordedAs) + '”)</span>' : '') +
          (ex.length ? '<div class="hint" style="margin:2px 0 0;font-size:13px">' + ex.join(' · ') + '</div>' : '') + '</td>' +
          (money ? '<td class="n">' + (i.charged || i.price ? peso(i.charged || i.price) : '') + '</td>' + (full ? '<td class="n">' + (v.source === 'Imported' ? '' : peso(i.hhNet)) + '</td>' : '') : '') + '</tr>';
      }).join('');
      var m = modal('<div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div><h2 style="margin:0">' + esc(v.patient) + '</h2><p class="hint" style="margin:4px 0 0">' +
        esc(nd(v.date)) + nosText(v) + (v.age || v.sex ? ' · ' + esc([v.age, v.sex].filter(Boolean).join('/')) : '') + (v.birthday ? ' · born ' + esc(nd(v.birthday)) : '') + ' · ' + esc(DL[v.discountType] || v.discountType) + '</p></div>' +
        '<button class="btn ghost" id="mX" style="min-height:40px;padding:8px 14px">Close</button></div>' +
        (v.status === 'Void' ? '<div class="warn">' + (v.deletedBy ? 'DELETED by ' + esc(v.deletedBy) + (v.deletedAt ? ' on ' + esc(v.deletedAt) : '') + (v.deleteReason ? ' · reason: ' + esc(v.deleteReason) : '') : 'VOID') + '. Not counted in the census or patient count.</div>' : '') + (v.needsReview ? '<div class="warn">Check: ' + esc(v.needsReview) + '</div>' : '') +
        '<div class="cz"><table class="t" style="margin-top:12px"><thead><tr><th>Test / service</th>' + (money ? '<th class="n">Charged</th>' + (full ? '<th class="n">HH</th>' : '') : '') + '</tr></thead><tbody>' + rows + '</tbody></table>' +
        (v.noMoney && B.perms.money && !v.old ? '<p class="hint">🔒 Amounts older than 3 days: Admin only.</p>' : '') +
        (money && !full ? '<div style="margin-top:12px">' + row('Total at regular price', peso(v.Gross)) + (v.Discount ? row('Discount', peso(-v.Discount)) : '') + row('Patient paid', peso(v.Collected || v.Gross - v.Discount), 'tot') + '</div>' : '') +
        (full ? '<div style="margin-top:12px">' + row('Total at regular price', peso(v.Gross)) + (v.Discount ? row('Discount', peso(-v.Discount)) : '') + row('Patient paid', peso(v.Collected || v.Gross - v.Discount)) +
          (v.SendOut ? row('Send-out', peso(-v.SendOut)) : '') + (v.DoctorPF ? row('Doctor’s PF', peso(-v.DoctorPF)) : '') + (v.ReadersFee ? row('Reader’s fee', peso(-v.ReadersFee)) : '') +
          (v.RMTFee ? row('RMT fee', peso(-v.RMTFee)) : '') + (v.PathoFee ? row('Patho fee', peso(-v.PathoFee)) : '') + (v.ReferralFee ? row('Referral fee', peso(-v.ReferralFee)) : '') +
          (v.NotInHH ? row('Not in HH income (US / X-ray / home service)', peso(-v.NotInHH)) : '') + row('HappyHearts income', peso(v.HHIncome), 'tot') + '</div>' : '') + '</div>' +
        (money && v.payments && v.payments.length > 1 ? '<p class="hint" style="color:#0b57c2">Paid in ' + v.payments.length + ' parts: ' + v.payments.map(function (p) { return esc(p.at) + ' ' + peso(p.amt) + (p.by ? ' (' + esc(p.by) + ')' : ''); }).join(' · ') + '</p>' : '') +
        (v.remarks ? '<p><b>Remarks:</b> ' + esc(v.remarks) + '</p>' : '') +
        '<p class="hint">Encoded by ' + esc(v.encodedBy || '—') + (v.source === 'Imported' ? ' · from the old Excel list' : '') + (v.old ? ' · old record: kept as a patient record only, not in the census or income' : '') + '</p>' +
        (v.closed ? '<p class="warn">Closed year (archived): view only.</p>' : '') + (B.perms.money && v.status !== 'Void' && !v.old && !v.closed && !v.noMoney ? '<div style="display:grid;grid-template-columns:' + (B.perms.edit ? '1fr 1fr' : '1fr') + ';gap:10px;margin-top:12px">' + (B.perms.edit ? '<button class="btn ghost" id="mDel" style="color:#b3261e;border-color:#f3c7cc">Delete patient</button>' : '') +
          (B.perms.edit || B.perms.details ? '<button class="btn" id="mEdit">' + (B.perms.edit ? 'Edit' : 'Edit patient details') + '</button>' : '') + '</div>' : ''));
      $('#mX', m).onclick = function () { m.remove(); };
      if ($('#mEdit', m)) $('#mEdit', m).onclick = function () {
        m.remove(); E = blank();
        var nos = blankNos(); NOS.forEach(function (n) { if (v[n[0]]) nos[n[0]] = { v: v[n[0]], auto: false, fixed: n[0] === 'labNo' && !!B.registry }; });
        Object.assign(E, { id: v.id, date: v.date, nos: nos, birthday: v.birthday || '', address: v.address || '', email: v.email || '', contact: v.contact || '', patient: v.patient, age: v.age, sex: v.sex, discountType: 'Other', vitals: Object.assign({}, v.vitals || {}), remarks: v.remarks.replace(/\s*\[edited by[^\]]*\]/g, '') });
        E.lines = v.items.map(function (i) {
          var p = B.prices.filter(function (x) { return x.name === i.item; })[0];
          return { isCost: i.group === 'Send-out', type: i.type, group: i.group, item: i.item, recordedAs: i.recordedAs, price: i.price, senior: p ? p.senior : r2(i.price * 0.8), inHH: i.inHH,
            charged: v.source === 'Imported' ? i.price : i.charged, sendOut: i.sendOut, readersFee: i.readersFee, rmtFee: i.rmtFee, doctorPF: i.doctorPF,
            pathoFee: i.pathoFee, referralFee: i.referralFee, reader: i.reader, rmt: i.rmt, doctor: i.doctor, pathologist: i.pathologist, referredBy: i.referredBy };
        });
        window.HHC.show('entry');
        if (v.source === 'Imported') toast('Old Excel record: check each amount and send-out before saving.', true);
      };
      if ($('#mDel', m)) $('#mDel', m).onclick = function () {
        var d = modal('<h2>Delete patient entry</h2><p>' + esc(v.patient) + ' · ' + esc(nd(v.date)) + nosText(v) + '</p>' +
          '<p class="hint">Use this for a wrong entry. It is removed from the census, income and patient count, but kept in the sheet with your name, the date and the reason. Its patient number is not used again.</p>' +
          '<label>Reason</label><input id="dR" placeholder="e.g. duplicate entry, wrong patient">' +
          '<label>Your login PIN</label><input id="dP" type="password" inputmode="numeric" autocomplete="off" maxlength="8">' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px"><button class="btn ghost" id="dX">Cancel</button><button class="btn" id="dOk" style="background:#b3261e">Delete</button></div>');
        $('#dX', d).onclick = function () { d.remove(); };
        $('#dOk', d).onclick = function () {
          var why = $('#dR', d).value.trim(), pin = $('#dP', d).value.trim();
          if (!why) return toast('Type the reason', true);
          if (!/^\d{4,8}$/.test(pin)) return toast('Type your 4–8 digit PIN', true);
          d.remove(); m.remove(); toast('Deleting ' + v.patient + '…');
          busy(call('deleteVisit', { id: v.id, reason: why, pin: pin })).then(function (r) { toast('Deleted. Recorded under your name.' + (r && r.lab ? ' ' + r.lab : '')); viewRec(); })
            .catch(function (e) { fail(e); viewRec(); });
        };
      };
    }).catch(fail);
  }

  /* ================================================================ CENSUS */
  var CENT = 'rec';
  function viewCen() {
    if (CENT === 'rec' && B.perms.records) {
      var host = $('#v-cen');
      host.innerHTML = '<div class="cz"><div class="czseg czseg2" style="margin-bottom:12px"><button class="on" data-ct="rec">Patient list</button><button data-ct="cen">Census</button></div></div><div id="cenRec"></div>';
      $$('#v-cen [data-ct]').forEach(function (b) { b.onclick = function () { CENT = b.getAttribute('data-ct'); viewCen(); }; });
      REC_EL = $('#cenRec'); viewRec(); return;
    }
    var el = $('#v-cen'), t = B.today, startYm = (B.censusStart || '2026-12-01').slice(0, 7);
    REP = REP || { month: t.slice(0, 7), mode: 'today', half: 'all', from: t, to: t, old: false };
    if (REP.old) REP.mode = 'month';
    var segs = REP.old ? [] : [['today', 'Today'], ['week', 'Week'], ['month', 'Month'], ['custom', 'Custom']];
    el.innerHTML = '<div class="cz">' + (B.perms.records ? '<div class="czseg czseg2 noprint" style="margin-bottom:12px"><button data-ct="rec">Patient list</button><button class="on" data-ct="cen">Census</button></div>' : '') + '<div class="card noprint">' +
      (REP.old ? '<div class="czold"><b>Old records</b> · before ' + esc(nd(B.censusStart || '2026-12-01')) + ' (patients and tests only) <button class="czlink" data-old="0">← Back to census</button></div>'
        : '<div class="czseg" id="pMode">' + segs.map(function (m) { return '<button data-m="' + m[0] + '">' + m[1] + '</button>'; }).join('') + '</div>') +
      '<div class="czrow" id="pMonthRow"><input type="month" id="pMonth" value="' + REP.month + '"' + (REP.old ? ' max="' + startYm + '"' : ' min="' + startYm + '"') + '>' +
      '<select id="pHalf"><option value="all">Whole month</option><option value="c1">1–15</option><option value="c2">16–end</option></select></div>' +
      '<div class="czrow" id="pCustom" hidden><input type="date" id="pF" value="' + REP.from + '"><span class="hint" style="margin:0">to</span><input type="date" id="pT" value="' + REP.to + '"></div>' +
      '<div class="czact"><button class="btn" id="pRefresh">↻ Refresh</button><button class="btn ghost" onclick="window.print()">Print / PDF</button></div>' +
      '</div><div id="cBody"></div>' +
      (REP.old || B.perms.labCensus ? '' : '<div class="noprint" style="text-align:center;margin:18px 0 6px"><button class="czlink" data-old="1">Old records (before ' + esc(nd(B.censusStart || '2026-12-01')) + ')</button></div>') + '</div>';
    $$('#v-cen [data-ct]').forEach(function (b) { b.onclick = function () { CENT = b.getAttribute('data-ct'); viewCen(); }; });
    $$('#v-cen [data-old]').forEach(function (b) { b.onclick = function () { REP.old = b.getAttribute('data-old') === '1'; REP.month = REP.old ? '2026-11' : t.slice(0, 7); REP.mode = REP.old ? 'month' : 'today'; REP.half = 'all'; viewCen(); }; });
    $('#pHalf').value = REP.half || 'all';
    var seq = 0;
    var run = function () {
      var ym = REP.month, f, to, my = ++seq;
      if (REP.mode === 'today') f = to = t;
      else if (REP.mode === 'week') { var dd = new Date(t + 'T00:00:00'); dd.setDate(dd.getDate() - (dd.getDay() + 6) % 7); f = dd.getFullYear() + '-' + ('0' + (dd.getMonth() + 1)).slice(-2) + '-' + ('0' + dd.getDate()).slice(-2); to = t; }
      else if (REP.mode === 'month') { f = ym + (REP.half === 'c2' ? '-16' : '-01'); to = REP.half === 'c1' ? ym + '-15' : lastDay(ym); }
      else { f = REP.from; to = REP.to; }
      $$('#pMode button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-m') === REP.mode); });
      $('#pMonthRow').hidden = REP.mode !== 'month'; $('#pCustom').hidden = REP.mode !== 'custom';
      spin($('#cBody'));
      /* only the last button pressed shows its numbers (a slower earlier answer is ignored) */
      if (B.perms.labCensus) call('labCensus', { from: f, to: to }).then(function (c) { if (my === seq) labReport(c); }).catch(function (e) { if (my === seq) fail(e); });
      else call('report', { from: f, to: to, old: REP.old }).then(function (c) { if (my === seq) report(c); }).catch(function (e) { if (my === seq) fail(e); });
      LABRUN = run;
    };
    $$('#pMode button').forEach(function (b) { b.onclick = function () { REP.mode = b.getAttribute('data-m'); run(); }; });
    $('#pMonth').onchange = function () { if (this.value) REP.month = this.value; run(); };
    $('#pHalf').onchange = function () { REP.half = this.value; run(); };
    $('#pRefresh').onclick = function () { run(); toast('Census updated'); };
    $('#pF').onchange = function () { REP.from = this.value; run(); };
    $('#pT').onchange = function () { REP.to = this.value; run(); };
    run();
  }
  /* Admin: change the doctor on consultations already saved (no doctor, or a misspelled name) */
  function fixDocs(from, to, doctor) {
    var m = modal('<h2 style="margin:0 0 4px">' + (doctor ? 'Change doctor: ' + esc(doctor) : 'Consultations with no doctor') + '</h2><p class="hint" style="margin:0 0 10px">' + esc(range(from, to)) + '</p><div id="fdBody"></div>');
    spin($('#fdBody', m));
    call('consultDocs', { from: from, to: to, doctor: doctor }).then(function (list) {
      var docs = ((B.names && B.names.doctors) || []).filter(function (d) { return d !== doctor; });
      if (!list.length) { $('#fdBody', m).innerHTML = '<p class="hint">No consultations found.</p><button class="btn ghost" id="fdX">Close</button>'; $('#fdX', m).onclick = function () { m.remove(); }; return; }
      $('#fdBody', m).innerHTML = '<div style="max-height:42vh;overflow:auto;border:1px solid #e5e9f2;border-radius:10px;margin-bottom:10px">' +
        '<label style="display:flex;gap:8px;align-items:center;padding:8px 10px;border-bottom:1px solid #e5e9f2;font-weight:600"><input type="checkbox" id="fdAll" checked style="width:20px;min-height:20px"> All ' + list.length + '</label>' +
        list.map(function (x, i) { return '<label style="display:flex;gap:8px;align-items:center;padding:8px 10px;border-bottom:1px solid #eef1f6"><input type="checkbox" class="fdC" data-i="' + i + '" checked style="width:20px;min-height:20px"><span style="flex:1"><b>' + esc(x.patient) + '</b> <span class="hint" style="margin:0">' + esc(sd(x.date)) + ' · ' + esc(x.no) + ' · ' + esc(x.item) + '</span></span><b>' + peso(x.pf) + '</b></label>'; }).join('') + '</div>' +
        '<label>Correct doctor</label><select id="fdDoc"><option value="">Choose…</option>' + docs.map(function (d) { return '<option>' + esc(d) + '</option>'; }).join('') + '</select>' +
        '<p class="hint" style="margin:6px 0 10px">Names come from Settings › Price list › Consultation › Doctors.</p>' +
        '<label>Your PIN</label><input id="fdPin" type="password" inputmode="numeric" autocomplete="off">' +
        '<div style="display:flex;gap:8px;margin-top:12px"><button class="btn" id="fdGo">Save</button><button class="btn ghost" id="fdX">Cancel</button></div>';
      $('#fdX', m).onclick = function () { m.remove(); };
      $('#fdAll', m).onchange = function () { var on = this.checked; $$('.fdC', m).forEach(function (x) { x.checked = on; }); };
      $('#fdGo', m).onclick = function () {
        var pick = $$('.fdC', m).filter(function (x) { return x.checked; }).map(function (x) { var o = list[+x.getAttribute('data-i')]; return { row: o.row, vid: o.vid, item: o.item }; });
        var d = $('#fdDoc', m).value, pin = $('#fdPin', m).value.trim(), btn = this;
        if (!pick.length) return toast('Tick at least one consultation.', true);
        if (!d) return toast('Choose the correct doctor.', true);
        if (!pin) return toast('Type your PIN.', true);
        btn.disabled = true;
        call('setConsultDoc', { items: pick, doctor: d, pin: pin }).then(function (r) {
          m.remove(); toast(r.changed + ' consultation(s) now under ' + d + (r.skipped ? ' · ' + r.skipped + ' skipped (changed meanwhile, try again)' : ''));
          if (LABRUN) LABRUN();
        }).catch(function (e) { btn.disabled = false; fail(e); });
      };
    }).catch(function (e) { m.remove(); fail(e); });
  }
  function people(title, list, total) {
    return '<div class="card"><h2>' + title + '</h2>' + row('Total', peso(total), 'tot') +
      (list && list.length ? list.map(function (d) { return row(esc(d.name), peso(d.amount)); }).join('') : '<p class="hint">None</p>') + '</div>';
  }
  /* Lab census (Medtech): lab patients, tests, per day, lab expenses. No income. */
  var LABRUN = null;
  function labReport(c) {
    var st = function (big, label, sub) { return '<div class="stat"><b>' + esc(big) + '</b><span>' + label + '</span>' + (sub ? '<div class="hint" style="margin:4px 0 0;font-size:12px">' + sub + '</div>' : '') + '</div>'; };
    var h = '<h2 style="margin:0 0 12px">Lab census · ' + esc(range(c.from, c.to)) + '</h2><div class="secnote">🧪 Laboratory patients, tests and lab expenses. No income.</div>' +
      '<div class="stats5">' + st(c.patients, 'Laboratory patients', 'each patient counted once a day') + st(c.tests, 'Lab tests done', '') + st(peso(c.expTotal), 'Lab expenses', 'reagents &amp; lab supplies') + '</div>' +
      '<div class="cols2"><div class="card"><h2>Tests done</h2>' + (c.items.length ? c.items.map(function (i) { return row(esc(i.item), i.count); }).join('') + row('Total tests', c.tests, 'tot') : '<p class="hint">No lab tests in this period.</p>') + '</div>' +
      '<div class="card"><h2>Per day</h2>' + (c.daily.length ? '<table class="t"><thead><tr><th>Day</th><th class="n">Patients</th><th class="n">Tests</th></tr></thead><tbody>' +
        c.daily.map(function (d) { return '<tr><td>' + esc(sd(d.date)) + '</td><td class="n">' + d.patients + '</td><td class="n">' + d.tests + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="hint">None.</p>') + '</div></div>' +
      '<div class="card"><h2>Lab expenses</h2><div class="noprint"><div class="grid2"><div><label>Date</label><input type="date" id="lxDate" value="' + esc(B.today) + '"></div><div><label>Amount (₱)</label><input id="lxAmt" inputmode="decimal" placeholder="e.g. 3200"></div></div>' +
        '<label>Description</label><input id="lxDesc" placeholder="e.g. CBC reagent (diluent) 1 box">' +
        '<p class="hint" style="margin:6px 0 10px">Category: <b>' + esc(c.category) + '</b> (fixed)</p><button class="btn" id="lxSave" style="background:#b3261e;width:auto;padding:10px 18px">+ Add lab expense</button></div>' +
        '<div style="margin-top:12px">' + (c.expenses.length ? c.expenses.map(function (e) { return row(esc(sd(e.date)) + ' · ' + esc(e.description || e.category) + (e.encodedBy ? ' <span class="hint">(' + esc(e.encodedBy) + ')</span>' : ''), peso(e.amount)); }).join('') : '<p class="hint">No lab expenses in this period.</p>') +
        row('Total lab expenses', peso(c.expTotal), 'tot') + '</div></div>';
    $('#cBody').innerHTML = h;
    $('#lxSave').onclick = function () {
      var b = this, amt = num($('#lxAmt').value), desc = $('#lxDesc').value.trim();
      if (!(amt > 0)) return toast('Type the amount', true);
      if (!desc) return toast('Type what was bought', true);
      b.disabled = true; b.textContent = 'Saving…';
      call('saveExp', { item: { date: $('#lxDate').value || B.today, category: c.category, description: desc, amount: amt, from: 'HH' } }).then(function (r) {
        toast('Saved lab expense ' + peso(r.amount)); if (LABRUN) LABRUN();
      }).catch(function (e) { b.disabled = false; b.textContent = '+ Add lab expense'; fail(e); });
    };
  }
  function report(c) {
    if (c.old) c.money = false;   /* old records: patient census only, money details hidden */
    var T = c.totals, h = '<h2 style="margin:0 0 12px">' + esc(range(c.from, c.to)) + (c.old ? ' · old records (patients and tests only)' : '') + '</h2>';
    if (!c.money && !c.old && B.perms.money) h += '<div class="secnote">🔒 Census: patients and tests only.</div>';
    if (!c.old && c.from > c.to) h += '<p class="hint">The census starts on ' + esc(nd(c.start)) + '. Use “Old records” for earlier months.</p>';
    if (c.money) {
      var totalCard = '<div class="card tot2"><div><b>HappyHearts total income</b> · ' + esc(range(c.from, c.to)) + '</div><div class="big">' + peso(T.TotalIncome) + '</div>' +
        row('Laboratory (after send-out)', peso(T.LabNet)) + row('Consultations (clinic share)', peso(T.ConsultNet)) +
        row('ECG / 2D Echo (after reader &amp; RMT)', peso(T.ProcedureNet)) + row('Histopath (after patho &amp; referral)', peso(T.HistoNet)) +
        (T.OtherNet ? row('Other services (clearances, certificates)', peso(T.OtherNet)) : '') +
        row('Misc income (not from patient entries)', peso(T.OtherIncome)) +
        row('Less expenses deducted from HH', peso(-T.ExpDeducted)) + row('Net income', peso(T.NetIncome), 'tot') +
        usxrSection(T) + '</div>';
    }
    var PB = c.patientsBy || {}, st2 = function (big, label, sub) { return '<div class="stat"><b>' + esc(big) + '</b><span>' + label + '</span>' + (sub ? '<div class="hint" style="margin:4px 0 0;font-size:12px">' + sub + '</div>' : '') + '</div>'; };
    h += '<div class="stats5">' + st2(c.patients, 'Total patients', 'each patient counted once a day') +
      st2(PB.Lab || 0, 'Laboratory patients', c.counts.Lab + ' lab test' + (c.counts.Lab === 1 ? '' : 's')) +
      st2(PB.Consult || 0, 'Consultation patients', c.counts.Consult + ' consult' + (c.counts.Consult === 1 ? '' : 's')) +
      st2(PB.ProcHisto || 0, 'Procedure &amp; histopath patients', c.counts.Procedure + ' procedure' + (c.counts.Procedure === 1 ? '' : 's') + ' · ' + c.counts.Histopath + ' histopath') +
      (c.money ? st2(peso(T.Expenses), 'Expenses', 'from HH ' + peso(T.ExpDeducted) + ' · from US / X-ray ' + peso(T.ExpUSXR) + ' · out of pocket ' + peso(T.ExpOutOfPocket))
        : c.usxrN ? st2(c.usxrN.us + c.usxrN.xr, 'Ultrasound &amp; X-ray', c.usxrN.us + ' ultrasound · ' + c.usxrN.xr + ' X-ray') : st2((PB.Other || 0), 'Other services patients', '')) + '</div>' +
      '<p class="hint" style="margin:-8px 0 14px">A patient with both a lab test and a procedure is counted in both boxes, but only once in Total patients.</p>';
    if (c.money) {
      var g = function (type) { return c.groups.filter(function (x) { return x.type === type; }); };
      var gt = function (list, feeLabel) {
        return list.length ? '<table class="t" style="margin-top:10px"><thead><tr><th></th><th class="n">No.</th><th class="n">Collected</th><th class="n">' + feeLabel + '</th><th class="n">HH</th></tr></thead><tbody>' +
          list.map(function (x) { return '<tr><td>' + esc(x.name) + (x.inHH ? '' : ' <span class="tg t-no">not in HH</span>') + '</td><td class="n">' + x.count + '</td><td class="n">' + peso(x.charged) + '</td><td class="n">' + (x.inHH ? peso(x.fees) : '—') + '</td><td class="n">' + peso(x.hhNet) + '</td></tr>'; }).join('') + '</tbody></table>' : '';
      };
      /* how the money collected becomes HappyHearts income (for presentations) */
      var rc = [['Collected from patients', T.Collected, 'b'], ['Send-out costs (partner labs)', -T.SendOut], ['Ultrasound, X-ray & home service (separate income)', -T.NotInHH],
        ['Doctors’ PF (consultations)', -T.DoctorPF], ['ECG / 2D echo reader’s fees', -T.ReadersFee], ['RMT fees', -T.RMTFee], ['Pathologist fees (histopath)', -T.PathoFee], ['Referral fees', -T.ReferralFee],
        ['Misc income (not from patient entries)', T.OtherIncome]].filter(function (x) { return x[2] || x[1]; });
      var rsum = rc.reduce(function (a, x) { return a + x[1]; }, 0), rdiff = Math.round((T.TotalIncome - rsum) * 100) / 100;
      if (rdiff) rc.push(['Other adjustments', rdiff]);
      h += '<div class="card recon"><h2>From collections to HappyHearts income</h2><p class="hint" style="margin:-4px 0 10px">Where the money collected from patients goes.</p>' +
        rc.map(function (x) { return '<div class="cz-r' + (x[2] ? ' tot' : '') + '"><span>' + (x[2] ? '' : (x[1] < 0 ? '<b class="rm">−</b> ' : '<b class="rp">+</b> ')) + esc(x[0]) + '</span><b>' + peso(Math.abs(x[1])) + '</b></div>'; }).join('') +
        '<div class="cz-r tot rhh"><span>= HappyHearts total income</span><b>' + peso(T.TotalIncome) + '</b></div>' +
        '<div class="cz-r"><span><b class="rm">−</b> Expenses deducted from HH</span><b>' + peso(T.ExpDeducted) + '</b></div>' +
        '<div class="cz-r tot rnet"><span>= Net income · HappyHearts</span><b>' + peso(T.NetIncome) + '</b></div>' +
        '<div class="cz-r tot rus"><span>Net income · Ultrasound &amp; X-ray (separate)</span><b>' + peso(T.USXRNet || 0) + '</b></div></div>';
      h += '<div class="cols2"><div class="card"><h2>Collections</h2>' + row('Total at regular price', peso(T.Gross)) + row('Discounts (senior, PWD, free, custom)', peso(-T.Discount)) +
        row('Collected from patients', peso(T.Collected), 'tot') + row('Send-out costs (lab)', peso(-T.SendOut)) +
        row('Not in HH income (ultrasound, X-ray, home service)', peso(T.NotInHH)) +
        (c.notInHH && c.notInHH.length ? c.notInHH.map(function (d) { return row('&nbsp;&nbsp;· ' + esc(d.name), peso(d.amount)); }).join('') : '') + '</div>' +
        '<div class="card"><h2>Consultations</h2>' + row('Doctor’s PF', peso(T.DoctorPF)) + row('HappyHearts share', peso(T.ConsultNet), 'tot') + gt(g('Consult'), 'Doctor') +
        (c.doctors.length ? '<p class="hint" style="margin-top:12px">Doctor’s PF by doctor</p>' + c.doctors.map(function (d) { return row(esc(d.name) + (B.perms.full ? ' <button type="button" class="fixd" data-fixdoc="' + esc(d.name) + '" title="Change the doctor on these consultations">' + (d.name === 'Not specified' ? 'Choose doctor' : 'Fix name') + '</button>' : ''), peso(d.amount)); }).join('') : '') + '</div></div>';
      h += '<div class="cols2"><div class="card"><h2>Procedures</h2>' + row('Reader’s fees', peso(T.ReadersFee)) + row('RMT fees', peso(T.RMTFee)) + row('HappyHearts share (ECG / 2D Echo)', peso(T.ProcedureNet), 'tot') +
        gt(g('Procedure'), 'Reader + RMT') +
        '</div>' +
        '<div class="card"><h2>Misc income</h2>' + row('Total misc income', peso(T.OtherIncome), 'tot') +
        (c.otherByCategory.length ? c.otherByCategory.map(function (d) { return row(esc(d.name), peso(d.amount)); }).join('') : '<p class="hint">None in this period.</p>') +
        '<p class="hint">Encoded in the <b>Misc</b> tab. Included in total income, not in the patient count.</p></div>' +
        '<div class="card"><h2>Expenses</h2>' + row('Deducted from HH income', peso(T.ExpDeducted)) + row('Deducted from ultrasound / X-ray (RDT fees)', peso(T.ExpUSXR)) + row('Out of pocket / c/o (not deducted)', peso(T.ExpOutOfPocket)) +
        row('Total expenses', peso(T.Expenses), 'tot') +
        (c.expByCategory.length ? c.expByCategory.map(function (d) { return row(esc(d.name), peso(d.amount)); }).join('') : '<p class="hint">None in this period.</p>') + '</div>' +
        '<div class="card"><h2>Histopathology</h2>' + row('Collected', peso(g('Histopath').reduce(function (a, x) { return a + x.charged; }, 0))) + row('Patho fee', peso(-T.PathoFee)) +
        row('Referral fee', peso(-T.ReferralFee)) + row('HappyHearts earnings', peso(T.HistoNet), 'tot') +
        (c.pathologists.length ? '<p class="hint" style="margin-top:12px">Patho fee by pathologist</p>' + c.pathologists.map(function (d) { return row(esc(d.name), peso(d.amount)); }).join('') : '') +
        (c.referrers.length ? '<p class="hint" style="margin-top:12px">Referral fee by referrer</p>' + c.referrers.map(function (d) { return row(esc(d.name), peso(d.amount)); }).join('') : '') + '</div></div>';
    }
    h += '<div class="card"><h2>Tests &amp; services done</h2>' + (c.items.length ? '<div class="scroll"><table class="t"' + (c.money ? '' : ' style="min-width:0"') + '><thead><tr><th>Item</th><th class="n">No.</th>' + (c.money ? '<th class="n">Collected</th><th class="n">HH</th>' : '') + '</tr></thead><tbody>' +
      c.items.map(function (i) { return '<tr><td><span class="tg t-' + i.type + '">' + (i.type === 'Histopath' ? 'Histo' : i.type) + '</span> ' + esc(i.item) + '</td><td class="n">' + i.count + '</td>' +
        (c.money ? '<td class="n">' + (i.charged ? peso(i.charged) : '—') + '</td><td class="n">' + (i.inHH ? (i.hhNet ? peso(i.hhNet) : '—') : '<span class="tg t-no">not in HH</span>') + '</td>' : '') + '</tr>'; }).join('') + '</tbody></table></div>' +
      '' : '<p class="hint">No entries in this period.</p>') + '</div>';
    if (c.daily.length) h += '<div class="card"><h2>Daily breakdown</h2><div class="scroll"><table class="t"><thead><tr><th>Date</th><th class="n">Patients</th><th class="n">Lab</th><th class="n">Consult</th><th class="n">Proc</th><th class="n">Histo</th>' +
      (c.money ? '<th class="n">HH income</th><th class="n">Misc income</th><th class="n">Expenses (ded.)</th><th class="n">Net</th><th class="n">Doctor PF</th><th class="n">Reader + RMT</th><th class="n">US / X-ray</th>' : '') + '</tr></thead><tbody>' +
      c.daily.map(function (d) { return '<tr><td style="white-space:nowrap">' + esc(sd(d.date)) + '</td><td class="n">' + d.patients + '</td><td class="n">' + d.Lab + '</td><td class="n">' + d.Consult + '</td><td class="n">' + d.Procedure + '</td><td class="n">' + d.Histopath + '</td>' +
        (c.money ? '<td class="n">' + peso(d.HHIncome) + '</td><td class="n">' + peso(d.OtherIncome) + '</td><td class="n">' + peso(-d.ExpDeducted) + '</td><td class="n"><b>' + peso(d.NetIncome) + '</b></td><td class="n">' + peso(d.DoctorPF) + '</td><td class="n">' + peso(d.ReadersFee + d.RMTFee) + '</td><td class="n">' + peso(d.NotInHH) + '</td>' : '') + '</tr>'; }).join('') + '</tbody></table></div></div>';
    if (c.money) h += totalCard;
    $('#cBody').innerHTML = h;
    $$('#cBody [data-fixdoc]').forEach(function (b) { b.onclick = function () { var n = b.getAttribute('data-fixdoc'); fixDocs(c.from, c.to, n === 'Not specified' ? '' : n); }; });
  }

  /* ---------- price list ---------- */
  /* Price list: type the new amount straight in the table; it saves when you leave the box. Blank senior fee = same as regular. */
  var PCOLS = {
    Lab: [['regular', 'Solo price'], ['groupPrice', 'Group price (3+ tests / package)'], ['senior', 'Senior / PWD (solo)'], ['noSenior', 'No senior discount', 'chk']],
    Other: [['regular', 'Regular price'], ['senior', 'Senior / PWD price'], ['sendOut', 'Send-out cost (send-out item)'], ['doctorPF', 'Doctor PF'], ['hhPct', 'HH % of amount'], ['noSenior', 'No senior discount', 'chk']],
    Consult: [['regular', 'Regular price'], ['senior', 'Senior / PWD price'], ['doctorPF', 'Doctor PF (regular)'], ['srDoctorPF', 'Doctor PF (senior)']],
    Procedure: [['regular', 'Regular price'], ['senior', 'Senior / PWD price'], ['readersFee', 'Reader (regular)'], ['rmtFee', 'RMT (regular)'], ['srReadersFee', 'Reader (senior)'], ['srRmtFee', 'RMT (senior)']],
    Histopath: [['regular', 'Regular price'], ['pathoFee', 'Patho fee + processing'], ['referralFee', 'Referral fee']]
  };
  function shares(p) {
    if (!p.inHH) return ['not in HH', 'not in HH'];
    if (p.hhPct > 0) return [peso(p.regular * p.hhPct / 100), peso(p.senior * p.hhPct / 100)];
    var sv = function (k) { return p['sr' + k.charAt(0).toUpperCase() + k.slice(1)] != null ? p['sr' + k.charAt(0).toUpperCase() + k.slice(1)] : p[k]; };
    var reg = p.regular - p.sendOut - p.readersFee - p.rmtFee - p.doctorPF - p.pathoFee;
    var sen = p.senior - p.sendOut - sv('readersFee') - sv('rmtFee') - sv('doctorPF') - p.pathoFee;
    return [peso(reg), peso(sen)];
  }
  /* Settings (admin only): weekly backup and "Close the year" (two confirmations + PIN). */
  function viewArchive(box) {
    spin(box);
    call('archiveInfo').then(function (a) {
      var nextYear = String(+a.thisYear + 1);
      box.innerHTML = '<div class="card"><h2>Backups &amp; closing the year</h2>' +
        row('Weekly backup (Sunday night)', a.autoBackup ? 'On' : '<span style="color:#b3261e">Off — run censusSetup in Apps Script</span>') +
        row('Last backup', esc(a.lastBackup || 'none yet')) +
        '<button class="btn ghost" id="bkNow" style="margin-top:10px">Back up now</button>' +
        '<hr style="border:0;border-top:1px solid var(--line);margin:18px 0 12px">' +
        '<p class="hint" style="margin:0 0 8px">Closing a finished year moves its patient entries, misc income and expenses into a separate archive sheet, so the app stays fast. ' +
        'They still show in the Census, Patient list and patient search, but can no longer be edited. A backup is made first.</p>' +
        (a.archived.length ? row('Closed years', esc(a.archived.join(', '))) : '') +
        (a.canClose.length ? '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin-top:8px"><div style="flex:1 1 200px"><label>Year to close</label><select id="cyY">' +
          a.canClose.map(function (y) { return '<option value="' + y.year + '">' + y.year + ' (' + y.visits + ' entries)</option>'; }).join('') + '</select></div>' +
          '<button class="btn" id="cyGo" style="background:#b3261e;flex:0 0 auto">Close this year…</button></div>'
          : '<p class="hint">Nothing to close yet. ' + esc(a.thisYear) + ' can be closed starting January 1, ' + nextYear + '.</p>') + '</div>';
      $('#bkNow', box).onclick = function () {
        askPin('Back up now', 'Makes a full copy of the spreadsheet in the “HappyHearts Main Backups” folder.').then(function (ap) {
          if (!ap) return; toast('Backing up…');
          call('backupNow', { pin: ap.pin }).then(function (r) { toast('Backup saved: ' + r.name); viewArchive(box); }).catch(fail);
        });
      };
      if ($('#cyGo', box)) $('#cyGo', box).onclick = function () {
        var y = $('#cyY', box).value, info = a.canClose.filter(function (x) { return x.year === y; })[0];
        var d1 = modal('<h2>Close ' + esc(y) + '?</h2><p>' + info.visits + ' patient entries from ' + esc(y) + ', with their misc income and expenses, will move to the archive sheet “HappyHearts Main Archive ' + esc(y) + '”.</p>' +
          '<p class="hint">You can still view them in the Census and Patient list, but you can no longer edit or delete them.</p>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px"><button class="btn ghost" id="c1X">Cancel</button><button class="btn" id="c1Ok" style="background:#b3261e">Yes, continue</button></div>');
        $('#c1X', d1).onclick = function () { d1.remove(); };
        $('#c1Ok', d1).onclick = function () {
          d1.remove();
          var d2 = modal('<h2 style="color:#b3261e">Are you really sure?</h2><p>This is the last check. After this, ' + esc(y) + ' is closed and the app cannot reopen it (the records stay safe in the archive sheet and the backup).</p>' +
            '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px"><button class="btn ghost" id="c2X">No, go back</button><button class="btn" id="c2Ok" style="background:#b3261e">Yes, close ' + esc(y) + '</button></div>');
          $('#c2X', d2).onclick = function () { d2.remove(); };
          $('#c2Ok', d2).onclick = function () {
            d2.remove();
            askPin('Close ' + y, 'Type your login PIN to close the year.').then(function (ap) {
              if (!ap) return; toast('Closing ' + y + '… this can take a minute');
              call('closeYear', { year: y, confirm: 'CLOSE ' + y, pin: ap.pin }).then(function (r) {
                toast('Closed ' + r.year + ': ' + r.visits + ' entries, ' + r.other + ' misc income, ' + r.expenses + ' expenses moved to the archive.');
                viewArchive(box);
              }).catch(fail);
            });
          };
        };
      };
    }).catch(function (e) {
      box.innerHTML = '<div class="card"><h2>Backups &amp; closing the year</h2><p class="warn">Not available yet: ' + esc((e && e.message) || e) +
        '</p><p class="hint">Update Census.gs in the Main Apps Script, run censusSetup once, then Deploy → Manage deployments → Edit → New version.</p></div>';
    });
  }
  function viewPl(target) {
    var el = $(target || '#v-pl'); if (!el) return;
    PL.pin = '';   /* locked again every time the price list is opened */
    PL.labOnly = !B.perms.prices;   /* medtech: laboratory prices, view only */
    el.innerHTML = '<div class="cz"><div class="card"><h2>' + (PL.labOnly ? 'Laboratory prices' : 'Price list') + '</h2><div id="plTop"></div></div><div id="plBody"></div><div id="plArch"></div></div>';
    priceList();
    var me = window.HHC.user && window.HHC.user();
    if (target === '#setPl' && me && me.role === 'admin') viewArchive($('#plArch'));
  }
  function priceList() {
    var allowed = !!B.perms.prices, can = allowed && !!PL.pin;   /* editing needs the PIN once (Unlock) */
    if (PL.labOnly) PL.type = 'Lab';
    PL.type = PL.type || 'Lab';
    $('#plTop').innerHTML = (PL.labOnly ? '' : '<div class="seg2">' + ['Lab', 'Procedure', 'Histopath', 'Consult', 'Other'].map(function (t) { return '<button type="button" class="chip' + (PL.type === t ? ' on' : '') + '" data-pt="' + t + '">' + TL[t] + '</button>'; }).join('') + '</div>') +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px"><input id="plQ" placeholder="Search" value="' + esc(PL.q) + '" style="flex:1 1 220px">' +
      (can ? '<button class="btn" id="plNew">+ Add ' + (PL.labOnly ? 'lab test' : 'item') + '</button>' : '') +
      (allowed && !can ? '<button class="btn" id="plUnlock" style="background:#b3261e">🔒 Unlock to edit</button>' : '') +
      (can ? '<button class="btn ghost" id="plLock">🔓 Lock</button>' : '') + '</div>' +
      '<p class="hint">' + (can ? 'Type a new amount in the table. It saves by itself when you click away (you’ll see “Saved ✓”). Leave a senior fee blank if it’s the same as regular. These are defaults: amounts can still be changed on each entry.' : allowed ? 'Locked. Tap “Unlock to edit” and type your PIN to change prices.' : 'Only Admin and Secretary can change prices.') + '</p>';
    $$('#plTop [data-pt]').forEach(function (b) { b.onclick = function () { PL.type = b.getAttribute('data-pt'); priceList(); }; });
    var draw = function () {
      PL.q = $('#plQ').value; var w = PL.q.toLowerCase().split(/\s+/).filter(Boolean), cols = PCOLS[PL.type];
      var list = B.prices.filter(function (p) { if (p.type !== PL.type) return false; var h = (p.name + ' ' + p.aliases + ' ' + p.category + ' ' + p.group).toLowerCase(); return w.every(function (x) { return h.indexOf(x) >= 0; }); });
      $('#plBody').innerHTML = '<div class="card"><div class="scroll" style="max-height:70vh"><table class="t pl"><thead><tr><th>Item</th>' + cols.map(function (c) { return '<th class="n">' + c[1] + '</th>'; }).join('') +
        '<th class="n">Clinic share (reg)</th><th class="n">Clinic share (senior)</th>' + (can ? '<th></th>' : '') + '</tr></thead><tbody>' +
        list.map(function (p) {
          var sh = shares(p);
          return '<tr class="' + (p.active ? '' : 'void') + '" data-id="' + esc(p.id) + '"><td class="nm">' + esc(p.name) + '<div class="hint" style="margin:2px 0 0;font-size:12px">' + esc(p.category) + (p.inHH ? '' : ' · not in HH income') + '</div></td>' +
            cols.map(function (c) {
              if (c[2] === 'chk') return '<td class="n"><input type="checkbox" data-k="' + c[0] + '" style="width:20px;min-height:20px"' + (p[c[0]] ? ' checked' : '') + (can ? '' : ' disabled') + '></td>';
              var v = p[c[0]] == null || (c[0] === 'groupPrice' || c[0] === 'hhPct') && !p[c[0]] ? '' : p[c[0]];
              return '<td class="n">' + (can ? '<input data-k="' + c[0] + '" inputmode="decimal" value="' + esc(v) + '"' + (/^sr/.test(c[0]) ? ' placeholder="same"' : '') + '>' : (v === '' ? 'same' : peso(v))) + '</td>';
            }).join('') +
            '<td class="n sh1">' + sh[0] + '</td><td class="n sh2">' + sh[1] + '</td>' + (can ? '<td class="n"><button class="chip" data-more>More</button> <span class="saved"></span></td>' : '') + '</tr>';
        }).join('') + '</tbody></table></div>' + (list.length ? '' : '<p class="hint">No items.</p>') + '</div>';
      if (PL.type === 'Consult' && !PL.labOnly) {
        $('#plBody').insertAdjacentHTML('beforeend', '<div class="card"><h2>Doctors</h2><p class="hint" style="margin-top:0">The names in the Doctor box of a consultation. One doctor per line. Delete a line to remove a doctor from the choices (old records keep the name).</p>' +
          (can ? '<textarea id="plDocs" style="width:100%;min-height:200px;font:inherit;padding:10px;border:1px solid var(--line);border-radius:10px">' + esc((B.names.doctors || []).join('\n')) + '</textarea><div style="margin-top:10px"><button class="btn" id="plDocSave">Save doctors</button></div>'
            : '<div style="line-height:1.9">' + (B.names.doctors || []).map(esc).join('<br>') + '</div>') + '</div>');
        if (can) $('#plDocSave').onclick = function () {
          call('saveDoctors', { doctors: $('#plDocs').value, pin: PL.pin }).then(function (list) { B.names.doctors = list; toast('Doctors saved'); draw(); }).catch(fail);
        };
      }
      if (!can) return;
      $$('#plBody tr[data-id]').forEach(function (tr) {
        var p = B.prices.filter(function (x) { return x.id === tr.getAttribute('data-id'); })[0];
        $('[data-more]', tr).onclick = function () { editPrice(p.id); };
        $$('input[data-k]', tr).forEach(function (inp) {
          inp.addEventListener('change', function () {
            var k = inp.getAttribute('data-k'), raw = inp.type === 'checkbox' ? '' : inp.value.trim();
            if (raw !== '' && !isFinite(parseFloat(raw))) { toast('Numbers only', true); return; }
            var it = Object.assign({}, p); it[k] = inp.type === 'checkbox' ? inp.checked : raw === '' ? (/^sr/.test(k) ? null : 0) : num(raw);
            if (k === 'noSenior' && !inp.checked) it.senior = '';
            var flag = $('.saved', tr); flag.textContent = 'Saving…';
            call('savePrice', { item: it, pin: PL.pin }).then(function (list) {
              B.prices = list; p = list.filter(function (x) { return x.id === it.id; })[0] || p;
              var sh = shares(p); $('.sh1', tr).innerHTML = sh[0]; $('.sh2', tr).innerHTML = sh[1]; flag.textContent = 'Saved ✓';
              setTimeout(function () { if (flag.textContent === 'Saved ✓') flag.textContent = ''; }, 2500);
            }).catch(function (e) { flag.textContent = ''; fail(e); });
          });
          inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') inp.blur(); });
        });
      });
    };
    var tm; $('#plQ').oninput = function () { clearTimeout(tm); tm = setTimeout(draw, 200); };
    if (can) $('#plNew').onclick = function () { editPrice(null); };
    if ($('#plUnlock')) $('#plUnlock').onclick = function () {
      askPin('Unlock price list', 'Changing prices needs your PIN. It stays unlocked until you leave this page.').then(function (ap) {
        if (!ap) return;
        call('checkPin', { pin: ap.pin }).then(function () { PL.pin = ap.pin; priceList(); toast('Price list unlocked'); }).catch(fail);
      });
    };
    if ($('#plLock')) $('#plLock').onclick = function () { PL.pin = ''; priceList(); };
    draw();
  }
  function editPrice(id) {
    var p = id ? B.prices.filter(function (x) { return x.id === id; })[0] : { type: 'Lab', group: '', category: '', name: '', regular: 0, senior: '', sendOut: 0, readersFee: 0, rmtFee: 0, doctorPF: 0, pathoFee: 0, referralFee: 0, groupPrice: '', hhPct: '', noSenior: false, srReadersFee: null, srRmtFee: null, srDoctorPF: null, inHH: true, aliases: '', active: true };
    var f = function (k, l, dec) { return '<div><label>' + l + '</label><input id="pe_' + k + '" value="' + esc(p[k]) + '"' + (dec ? ' inputmode="decimal"' : '') + '></div>'; };
    var g = 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px';
    var m = modal('<h2>' + (id ? 'Edit price' : 'New item') + '</h2>' + f('name', 'Name') +
      '<div style="' + g + '"><div><label>Type</label><select id="pe_type">' + (PL.labOnly ? ['Lab'] : B.types).map(function (t) { return '<option' + (t === p.type ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></div>' + f('group', 'Group (e.g. X-ray, Cardio)') + '</div>' +
      f('category', 'Category') + '<div style="' + g + '">' + f('regular', 'Regular price', 1) + f('senior', 'Senior / PWD price', 1) + '</div>' +
      '<p class="hint" style="margin:14px 0 0">Fees taken out of each entry. HappyHearts gets the rest. Leave a senior fee blank if it’s the same as regular.</p>' +
      '<div style="' + g + '">' + f('sendOut', 'Send-out cost', 1) + f('pathoFee', 'Patho fee', 1) + f('referralFee', 'Referral fee (histopath)', 1) + f('doctorPF', 'Doctor’s PF', 1) + f('srDoctorPF', 'Doctor’s PF (senior)', 1) +
        f('readersFee', 'Reader’s fee', 1) + f('srReadersFee', 'Reader’s fee (senior)', 1) + f('rmtFee', 'RMT fee', 1) + f('srRmtFee', 'RMT fee (senior)', 1) + '</div>' +
      '<div style="' + g + '">' + f('groupPrice', 'Group price (3+ lab tests / package)', 1) + f('hhPct', 'HH % of amount (e.g. 20 for clearances)', 1) + '</div>' +
      f('aliases', 'Other names for search (comma separated)') +
      '<label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" id="pe_noSenior" style="width:22px;min-height:22px"' + (p.noSenior ? ' checked' : '') + '> No senior / PWD discount</label>' +
      '<label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" id="pe_inHH" style="width:22px;min-height:22px"' + (p.inHH ? ' checked' : '') + '> Counts in HappyHearts income</label>' +
      '<label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" id="pe_active" style="width:22px;min-height:22px"' + (p.active ? ' checked' : '') + '> Active (shows in Entry)</label>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px"><button class="btn ghost" id="peX">Cancel</button><button class="btn" id="peOk">Save</button></div>' +
      (id ? '<button class="btn ghost" id="peDel" style="margin-top:10px;width:100%;color:#b3261e;border-color:#f1b5b0">🗑 Delete this item</button>' : ''));
    $('#peX', m).onclick = function () { m.remove(); };
    if ($('#peDel', m)) $('#peDel', m).onclick = function () {
      if (!confirm('Delete "' + (p.name || '') + '" from the price list?\n\nIt disappears from the price list and from Entry. Entries already saved keep it as they are.')) return;
      this.disabled = true; var b = this;
      call('deletePrice', { id: id, pin: PL.pin }).then(function (list) { B.prices = list; m.remove(); priceList(); toast('Deleted from the price list'); }).catch(function (e) { b.disabled = false; fail(e); });
    };
    $('#peOk', m).onclick = function () {
      var it = { id: id, type: $('#pe_type', m).value, inHH: $('#pe_inHH', m).checked, active: $('#pe_active', m).checked, noSenior: $('#pe_noSenior', m).checked,
        groupPrice: $('#pe_groupPrice', m).value, hhPct: $('#pe_hhPct', m).value };
      ['name', 'group', 'category', 'regular', 'senior', 'sendOut', 'doctorPF', 'readersFee', 'rmtFee', 'pathoFee', 'referralFee', 'aliases'].forEach(function (k) { it[k] = $('#pe_' + k, m).value; });
      ['srDoctorPF', 'srReadersFee', 'srRmtFee'].forEach(function (k) { var v = $('#pe_' + k, m).value.trim(); it[k] = v === '' ? null : v; });
      call('savePrice', { item: it, pin: PL.pin }).then(function (list) { B.prices = list; m.remove(); priceList(); toast('Price list saved'); }).catch(fail);
    };
  }

  /* ================================================================ OTHER INCOME */
  var OI = null;
  function viewOth() {
    var el = $('#v-oth'), t = B.today;
    OI = OI || { from: t.slice(0, 7) + '-01', to: lastDay(t.slice(0, 7)), f: { date: t, category: '', description: '', amount: '', receivedFrom: '', remarks: '' } };
    var f = OI.f;
    el.innerHTML = '<div class="cz"><div class="cz-entry">' +
      '<div><div class="card"><h2>' + (f.id ? 'Edit misc income' : 'Add misc income') + '</h2>' +
        '<p class="hint" style="margin:0">Money received that is not from a patient entry: rentals, certificates, supplies sold, etc. It is added to HappyHearts total income but not to the patient count.</p>' +
        '<div class="grid2"><div><label>Date</label><input type="date" id="oDate" value="' + esc(f.date) + '"></div>' +
        '<div><label>Amount (₱)</label><input id="oAmt" inputmode="decimal" value="' + esc(f.amount) + '"></div></div>' +
        '<label>Category</label><input id="oCat" list="czdl-ocat" value="' + esc(f.category) + '" placeholder="Pick or type a new one"><datalist id="czdl-ocat"></datalist>' +
        '<div class="chips" id="oChips"></div>' +
        '<label>Description</label><input id="oDesc" value="' + esc(f.description) + '" placeholder="e.g. December stall rental">' +
        '<label>Received from</label><input id="oFrom" value="' + esc(f.receivedFrom) + '" placeholder="optional">' +
        '<label>Remarks</label><input id="oRem" value="' + esc(f.remarks) + '" placeholder="optional, e.g. OR no.">' +
        '<div class="grid2" style="margin-top:16px"><button type="button" class="btn ghost" id="oClear">' + (f.id ? 'Cancel edit' : 'Clear') + '</button><button type="button" class="btn" id="oSave">Save</button></div>' +
      '</div></div>' +
      '<div><div class="card"><h2>Misc income list</h2><div class="grid2"><div><label>From</label><input type="date" id="oF" value="' + OI.from + '"></div><div><label>To</label><input type="date" id="oT" value="' + OI.to + '"></div></div><div id="oList" style="margin-top:12px"></div></div></div>' +
    '</div></div>';
    var keys = { oDate: 'date', oAmt: 'amount', oCat: 'category', oDesc: 'description', oFrom: 'receivedFrom', oRem: 'remarks' };
    Object.keys(keys).forEach(function (k) { $('#' + k).addEventListener('input', function () { f[keys[k]] = this.value; }); });
    $('#oClear').onclick = function () { OI.f = { date: t, category: '', description: '', amount: '', receivedFrom: '', remarks: '' }; viewOth(); };
    $('#oSave').onclick = function () {
      var b = $('#oSave');
      if (!String(f.category).trim()) return toast('Pick a category', true);
      if (!(num(f.amount) > 0)) return toast('Type the amount', true);
      b.disabled = true; b.textContent = 'Saving…';
      (f.id ? askPin('Save changes', 'Editing saved misc income needs your PIN.') : Promise.resolve({ pin: '' })).then(function (ap) {
      if (!ap) { b.disabled = false; b.textContent = 'Save'; return; }
      call('saveOther', { item: f, pin: ap.pin }).then(function (r) {
        toast('Saved misc income ' + peso(r.amount));
        OI.f = { date: f.date, category: '', description: '', amount: '', receivedFrom: '', remarks: '' }; viewOth();
      }).catch(function (e) { b.disabled = false; b.textContent = 'Save'; fail(e); });
      });
    };
    var load = function () {
      OI.from = $('#oF').value; OI.to = $('#oT').value; spin($('#oList'));
      call('listOther', { from: OI.from, to: OI.to }).then(function (r) {
        $('#czdl-ocat').innerHTML = r.categories.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('');
        $('#oChips').innerHTML = r.categories.map(function (c) { return '<button type="button" class="chip' + (c === f.category ? ' on' : '') + '" data-c="' + esc(c) + '">' + esc(c) + '</button>'; }).join('');
        $$('#oChips .chip').forEach(function (b) { b.onclick = function () { f.category = b.getAttribute('data-c'); $('#oCat').value = f.category; $$('#oChips .chip').forEach(function (x) { x.classList.toggle('on', x === b); }); }; });
        var live = r.list.filter(function (o) { return o.status !== 'Void'; });
        var total = live.reduce(function (a, o) { return a + o.amount; }, 0), byCat = {};
        live.forEach(function (o) { byCat[o.category] = (byCat[o.category] || 0) + o.amount; });
        $('#oList').innerHTML = (r.recentFrom ? recentNote(r.recentFrom, 'misc income') : '') + row('Total', peso(total), 'tot') + Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; }).map(function (k) { return row(esc(k), peso(byCat[k])); }).join('') +
          (r.list.length ? '<div class="scroll" style="margin-top:12px"><table class="t"><thead><tr><th>Date</th><th>Details</th><th class="n">Amount</th>' + (B.perms.money ? '<th></th>' : '') + '</tr></thead><tbody>' +
            r.list.map(function (o, i) { return '<tr class="' + (o.status === 'Void' ? 'void' : '') + '"><td style="white-space:nowrap">' + esc(sd(o.date)) + '</td><td><b>' + esc(o.category) + '</b>' +
              (o.description ? ' · ' + esc(o.description) : '') + '<div class="hint" style="margin:2px 0 0;font-size:12px">' + esc([o.receivedFrom, o.remarks, 'by ' + o.encodedBy].filter(Boolean).join(' · ')) + '</div></td>' +
              '<td class="n">' + peso(o.amount) + '</td>' + (B.perms.money ? '<td class="n">' + (o.status === 'Void' || o.closed ? (o.closed ? '<span class="hint">closed year</span>' : '') : (B.perms.edit ? '<button class="chip" data-e="' + i + '">Edit</button> ' : '') + '<button class="chip" data-v="' + i + '">Void</button>') + '</td>' : '') + '</tr>'; }).join('') +
            '</tbody></table></div>' : '<p class="hint">No misc income in this period.</p>');
        $$('#oList [data-e]').forEach(function (b) { b.onclick = function () { var o = r.list[+b.getAttribute('data-e')]; OI.f = Object.assign({}, o); viewOth(); window.scrollTo(0, 0); }; });
        $$('#oList [data-v]').forEach(function (b) { b.onclick = function () {
          var o = r.list[+b.getAttribute('data-v')];
          askPin('Void ' + o.category + ' ' + peso(o.amount), 'It stays in the list as void and is no longer counted.', true).then(function (ap) {
            if (ap) call('voidOther', { id: o.id, reason: ap.reason, pin: ap.pin }).then(function () { toast('Voided'); load(); }).catch(fail); }); }; });
      }).catch(fail);
    };
    $('#oF').onchange = load; $('#oT').onchange = load; load();
  }

  /* ================================================================ EXPENSES */
  var EX = null;
  function viewExp(quick) {   /* quick: redraw the form only (a choice was tapped), the list is not fetched again */
    var el = $('#v-exp'), t = B.today, blank = function (d) { return { date: d || t, category: '', description: '', amount: '', from: 'HH', paidBy: '', remarks: '' }; };
    EX = EX || { from: t.slice(0, 7) + '-01', to: lastDay(t.slice(0, 7)), f: blank(), cats: null };
    var f = EX.f, cats = EX.cats || [], adm = !!B.perms.full;
    var isRad = function (c) { return /^(rdt|rad ?tech) fee/i.test(c); };
    var choices = cats.slice(); if (f.category && !cats.some(function (c) { return c.toLowerCase() === String(f.category).toLowerCase(); })) choices.push(f.category);   /* an old entry's old category, when editing */
    el.innerHTML = '<div class="cz"><div class="cz-entry">' +
      '<div><div class="card"><h2>' + (f.id ? 'Edit expense' : 'Add expense') + '</h2>' +
        '<div class="grid2"><div><label>Date</label><input type="date" id="xDate" value="' + esc(f.date) + '"></div>' +
        '<div><label>Amount (₱)</label><input id="xAmt" inputmode="decimal" value="' + esc(f.amount) + '"></div></div>' +
        '<div style="display:flex;justify-content:space-between;align-items:flex-end"><label>Category</label>' + (adm ? '<button type="button" class="chip" id="xCats" style="color:#1d4ed8;border-color:#bfdbfe;background:#eff6ff;font-weight:700">⚙ Edit choices</button>' : '') + '</div>' +
        '<div class="chips cols" id="xChips">' + (cats.length ? choices.map(function (c) { var old = cats.indexOf(c) < 0; return '<button type="button" class="chip' + (c.toLowerCase() === String(f.category).toLowerCase() ? ' on' : '') + '" data-c="' + esc(c) + '">' + esc(c) + (old ? ' <span class="hint" style="margin:0;font-size:11px">(old)</span>' : '') + '</button>'; }).join('') : '<div class="cz-spin"></div>') + '</div>' +
        '<div style="display:flex;justify-content:space-between;align-items:flex-end"><label>Description</label>' + (/^others$/i.test(f.category) ? '<span class="hint" style="margin:0;color:#b3261e;font-weight:700">required for Others</span>' : '') + '</div>' +
        '<input id="xDesc" value="' + esc(f.description) + '" placeholder="' + (/^others$/i.test(f.category) ? 'What was bought or paid, e.g. printer ink' : 'e.g. CBC reagent, Meralco bill, name and cut-off') + '">' +
        '<label>Taken from</label><div id="xFrom" style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">' + [['HH', 'HappyHearts'], ['USXR', 'US / X-ray'], ['None', 'Out of pocket']].map(function (o) {
          return '<button type="button" class="chip" data-f="' + o[0] + '" style="justify-content:center;text-align:center;' + (f.from === o[0] ? 'border-color:#b3261e;background:#fff4f4;font-weight:700' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>' +
        '<div id="xPaidBox"' + (f.from !== 'None' ? ' hidden' : '') + '><label>Paid by / c/o</label><input id="xPaid" value="' + esc(f.paidBy) + '" placeholder="e.g. Dr. Cruz (out of pocket)"></div>' +
        '<p class="hint" style="margin:8px 0 0">Pick one of the choices. For anything else, pick <b>Others</b> and type what it was.</p>' +
        '<div class="grid2" style="margin-top:14px"><button type="button" class="btn ghost" id="xClear">' + (f.id ? 'Cancel edit' : 'Clear') + '</button><button type="button" class="btn" id="xSave" style="background:#b3261e">Save expense</button></div>' +
      '</div></div>' +
      '<div><div class="card"><h2>Expenses list</h2><div class="grid2"><div><label>From</label><input type="date" id="xF" value="' + EX.from + '"></div><div><label>To</label><input type="date" id="xT" value="' + EX.to + '"></div></div><div id="xList" style="margin-top:12px"></div></div></div>' +
    '</div></div>';
    var keys = { xDate: 'date', xAmt: 'amount', xDesc: 'description', xPaid: 'paidBy' };
    Object.keys(keys).forEach(function (k) { $('#' + k).addEventListener('input', function () { f[keys[k]] = this.value; }); });
    $$('#xChips [data-c]').forEach(function (b) { b.onclick = function () {
      f.category = b.getAttribute('data-c');
      if (isRad(f.category) && f.from !== 'USXR') { f.from = 'USXR'; toast(f.category + ': taken from ultrasound / X-ray income'); }
      viewExp(true); }; });
    $$('#xFrom [data-f]').forEach(function (b) { b.onclick = function () { f.from = b.getAttribute('data-f'); viewExp(true); }; });
    $('#xClear').onclick = function () { EX.f = blank(); viewExp(); };
    if ($('#xCats')) $('#xCats').onclick = function () { catsForm(cats, function (nc) { EX.cats = nc; EX.r = null; if (f.category && !f.id && nc.indexOf(f.category) < 0) f.category = ''; viewExp(); }); };
    $('#xSave').onclick = function () {
      var b = $('#xSave');
      if (!String(f.category).trim()) return toast('Pick a category', true);
      if (/^others$/i.test(f.category) && !String(f.description).trim()) return toast('Type what it was (required for Others)', true);
      if (!(num(f.amount) > 0)) return toast('Type the amount', true);
      b.disabled = true; b.textContent = 'Saving…';
      (f.id ? askPin('Save changes', 'Editing a saved expense needs your PIN.') : Promise.resolve({ pin: '' })).then(function (ap) {
      if (!ap) { b.disabled = false; b.textContent = 'Save expense'; return; }
      call('saveExp', { item: f, pin: ap.pin }).then(function (r) {
        toast('Saved expense ' + peso(r.amount) + (r.from === 'HH' ? ' · from HappyHearts' : r.from === 'USXR' ? ' · from ultrasound / X-ray' : ' · out of pocket / c/o'));
        EX.f = blank(f.date); viewExp();
      }).catch(function (e) { b.disabled = false; b.textContent = 'Save expense'; fail(e); });
      });
    };
    var load = function () {
      EX.from = $('#xF').value; EX.to = $('#xT').value; spin($('#xList'));
      call('listExp', { from: EX.from, to: EX.to }).then(function (r) { EX.r = r; draw(r); }).catch(fail);
    };
    var draw = function (r) {
        if (!EX.cats || EX.cats.join('|') !== r.categories.join('|')) { EX.cats = r.categories; return viewExp(true); }   /* draw the choices once they arrive */
        var live = r.list.filter(function (o) { return o.status !== 'Void'; });
        var sumF = function (fr) { return live.filter(function (o) { return o.from === fr; }).reduce(function (a, o) { return a + o.amount; }, 0); };
        var tot = live.reduce(function (a, o) { return a + o.amount; }, 0), ded = sumF('HH'), usx = sumF('USXR');
        var tag = function (o) { return o.from === 'HH' ? '<span class="tg t-no">HH</span>' : o.from === 'USXR' ? '<span class="tg t-Procedure">US / X-ray</span>' : '<span class="tg t-Other">out of pocket' + (o.paidBy ? ': ' + esc(o.paidBy) : '') + '</span>'; };
        $('#xList').innerHTML = (r.recentFrom ? recentNote(r.recentFrom, 'expenses') : '') + (r.list.length ? '<div class="scroll"><table class="t"><thead><tr><th>Date</th><th>Details</th><th class="n">Amount</th>' + (B.perms.money ? '<th></th>' : '') + '</tr></thead><tbody>' +
            r.list.map(function (o, i) {
              var lab = /reagent|lab suppl/i.test(o.category);   /* lab expenses (the medtechs add them in Census › Lab census): purple */
              return '<tr class="' + (o.status === 'Void' ? 'void' : '') + '"' + (lab && o.status !== 'Void' ? ' style="background:#faf5ff"' : '') + '><td style="white-space:nowrap">' + esc(nd(o.date)) + '</td><td><b>' + esc(o.category) + '</b>' + (o.description ? ' · ' + esc(o.description) : '') +
              (lab ? ' <span class="tg" style="background:#ede9fe;color:#6d28d9">🧪 Lab</span>' : '') + ' ' + tag(o) +
              '<div class="hint" style="margin:2px 0 0;font-size:12px">' + esc(['by ' + o.encodedBy, o.remarks].filter(Boolean).join(' · ')) + '</div></td><td class="n">' + peso(o.amount) + '</td>' +
              (B.perms.money ? '<td class="n" style="white-space:nowrap">' + (o.status === 'Void' || o.closed ? (o.closed ? '<span class="hint">closed year</span>' : '') : (B.perms.edit ? '<button class="chip" data-e="' + i + '">Edit</button> ' : '') + '<button class="chip" data-v="' + i + '">Void</button>') + '</td>' : '') + '</tr>'; }).join('') +
            '</tbody></table></div>' : '<p class="hint">No expenses in this period.</p>') +
          '<div style="margin-top:10px">' + row('From HappyHearts', peso(ded)) + row('From ultrasound / X-ray', peso(usx)) + row('Out of pocket / c/o', peso(tot - ded - usx)) + row('Total expenses', peso(tot), 'tot') + '</div>';
        $$('#xList [data-e]').forEach(function (b) { b.onclick = function () { EX.f = Object.assign({}, r.list[+b.getAttribute('data-e')]); viewExp(); window.scrollTo(0, 0); }; });
        $$('#xList [data-v]').forEach(function (b) { b.onclick = function () {
          var o = r.list[+b.getAttribute('data-v')];
          askPin('Void expense: ' + o.category + ' ' + peso(o.amount), 'It stays in the list as void and is no longer counted.', true).then(function (ap) {
            if (ap) call('voidExp', { id: o.id, reason: ap.reason, pin: ap.pin }).then(function () { toast('Voided'); load(); }).catch(fail); }); }; });
    };
    $('#xF').onchange = load; $('#xT').onchange = load;
    if (quick && EX.r) draw(EX.r); else load();
  }
  /* Admin: the fixed expense choices. Rename, reorder, add, remove; "Others" always stays last. Saved with the PIN. */
  function catsForm(cats, done) {
    var l = cats.filter(function (c) { return !/^others$/i.test(c); }), EB = 'min-height:38px;padding:0 10px;border:1px solid #cbd5e1;border-radius:9px;background:#fff;font:inherit;font-size:14px;cursor:pointer;';
    var d = modal('<h2>Expense choices</h2><p class="hint">Staff pick only from these. Anything else goes to <b>Others</b> with a description. Renaming changes the choice for new expenses; saved expenses keep their name.</p><div id="ecL"></div>' +
      '<div style="display:flex;gap:8px;margin-top:10px"><input id="ecN" placeholder="New choice" maxlength="40"><button type="button" class="btn ghost" id="ecA" style="width:auto;padding:0 16px;white-space:nowrap">+ Add</button></div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px"><button class="btn ghost" id="ecX">Cancel</button><button class="btn" id="ecS" style="background:#b3261e">Save</button></div>');
    var draw = function () {
      $('#ecL', d).innerHTML = l.map(function (c, i) {
        return '<div style="display:flex;gap:6px;align-items:center;border-bottom:1px solid var(--line);padding:6px 0"><input data-i="' + i + '" value="' + esc(c) + '" maxlength="40" style="flex:1;min-height:38px">' +
          '<button type="button" style="' + EB + '" data-up="' + i + '"' + (i ? '' : ' disabled') + '>↑</button><button type="button" style="' + EB + '" data-dn="' + i + '"' + (i < l.length - 1 ? '' : ' disabled') + '>↓</button>' +
          '<button type="button" style="' + EB + 'color:#b91c1c;border-color:#fecaca" data-rm="' + i + '">Remove</button></div>'; }).join('') +
        '<div style="display:flex;gap:6px;align-items:center;padding:8px 0;color:var(--mute)">🔒 <b style="color:var(--ink)">Others</b><span class="hint" style="margin:0 0 0 auto">always last</span></div>';
      $$('#ecL [data-i]', d).forEach(function (x) { x.oninput = function () { l[+x.dataset.i] = x.value; }; });
      $$('#ecL [data-up]', d).forEach(function (x) { x.onclick = function () { var i = +x.dataset.up; l.splice(i - 1, 0, l.splice(i, 1)[0]); draw(); }; });
      $$('#ecL [data-dn]', d).forEach(function (x) { x.onclick = function () { var i = +x.dataset.dn; l.splice(i + 1, 0, l.splice(i, 1)[0]); draw(); }; });
      $$('#ecL [data-rm]', d).forEach(function (x) { x.onclick = function () { l.splice(+x.dataset.rm, 1); draw(); }; });
    };
    draw();
    $('#ecA', d).onclick = function () { var v = $('#ecN', d).value.replace(/,/g, ' ').trim(); if (!v) return; if (l.concat(['Others']).some(function (c) { return c.toLowerCase() === v.toLowerCase(); })) return toast('Already in the list', true); l.push(v); $('#ecN', d).value = ''; draw(); };
    $('#ecX', d).onclick = function () { d.remove(); };
    $('#ecS', d).onclick = function () {
      var list = l.map(function (c) { return String(c).replace(/,/g, ' ').trim(); }).filter(Boolean);
      if (!list.length) return toast('Keep at least one choice', true);
      d.remove();
      askPin('Save expense choices', 'Changes the category buttons in Expenses.').then(function (ap) {
        if (!ap) return;
        call('saveExpCats', { list: list, pin: ap.pin }).then(function (r) { toast('Expense choices saved'); done(r.categories); }).catch(fail);
      });
    };
  }

  /* ================================================================ DASHBOARD CARD (admin) */
  /* Summary → Total income: tap Today / This week / This month. Net income of HappyHearts is highlighted. */
  var DASHP = 'day', DASHD = null, DASHC = null, SHOWNET = false;
  function dash() {
    var el = document.getElementById('czDash'); if (!el) return;
    SHOWNET = false;   /* each time Summary opens, the income is hidden until tapped */
    custInit();
    call('dash').then(function (d) { DASHD = d; drawDash(); }).catch(function () { el.innerHTML = ''; });
    boot().then(function () {   /* Expenses breakdown: Admin only, loads when "Show" is tapped */
      var bx = document.getElementById('pieBox'); if (!bx) return;
      bx.hidden = !B.perms.full; if (bx.hidden) return;
      if (!bx._wired) { bx._wired = true; bx.addEventListener('toggle', function () { if (bx.open) expPie(); }); }
      if (bx.open) expPie();
    }).catch(function () { });
  }
  /* ================================================================ EXPENSES BREAKDOWN (Summary, admin): donut + ranked list */
  var PIE = { p: 'month', from: '', to: '', sel: '' };
  var PIE_COL = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'], PIE_OTHER = '#9ca3af';
  function expPie() {
    var el = document.getElementById('czPie'); if (!el || !B || !B.perms.full) return;
    var t = B.today, dd = new Date(t + 'T00:00:00Z'), mon = new Date(dd.getTime() - ((dd.getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10);
    if (PIE.p === 'day') { PIE.from = t; PIE.to = t; } else if (PIE.p === 'week') { PIE.from = mon; PIE.to = t; } else if (PIE.p === 'month') { PIE.from = t.slice(0, 7) + '-01'; PIE.to = lastDay(t.slice(0, 7)); }
    else { PIE.from = PIE.from || t.slice(0, 7) + '-01'; PIE.to = PIE.to || t; }
    var MN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    var title = PIE.p === 'month' ? MN[+t.slice(5, 7) - 1] + ' ' + t.slice(0, 4) : PIE.p === 'day' ? 'Today' : PIE.p === 'week' ? 'This week' : nd(PIE.from) + ' – ' + nd(PIE.to);
    el.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><h2 style="margin:0;font-size:17px">' + esc(title) + '</h2>' +
      '<div class="pseg" id="pieSeg">' + [['day', 'Today'], ['week', 'This week'], ['month', 'This month'], ['cust', 'Custom']].map(function (o) { return '<button type="button" data-p="' + o[0] + '"' + (PIE.p === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>'; }).join('') + '</div></div>' +
      (PIE.p === 'cust' ? '<div class="row" style="gap:8px;align-items:end;margin-top:8px"><div style="flex:0 1 170px"><label>From</label><input type="date" id="pieF" value="' + PIE.from + '"></div><div style="flex:0 1 170px"><label>To</label><input type="date" id="pieT" value="' + PIE.to + '"></div><button type="button" class="btn" id="pieGo" style="width:auto;padding:0 18px">Show</button></div>' : '') +
      '<div id="pieBody" style="margin-top:12px"><p class="hint">Loading…</p></div>';
    $$('#pieSeg [data-p]', el).forEach(function (b) { b.onclick = function () { PIE.p = b.dataset.p; PIE.sel = ''; expPie(); }; });
    if ($('#pieGo', el)) $('#pieGo', el).onclick = function () { PIE.from = $('#pieF', el).value; PIE.to = $('#pieT', el).value; if (!PIE.from || !PIE.to || PIE.from > PIE.to) return toast('Check the dates', true); PIE.sel = ''; expPie(); };
    var my = PIE.seq = (PIE.seq || 0) + 1;
    call('listExp', { from: PIE.from, to: PIE.to }).then(function (r) { if (my === PIE.seq) pieDraw(r); }).catch(function (e) { $('#pieBody', el).innerHTML = '<p class="hint">' + esc(e.message || e) + '</p>'; });
  }
  function pieDraw(r) {
    var box = document.getElementById('pieBody'); if (!box) return;
    var live = r.list.filter(function (o) { return o.status !== 'Void'; });
    var tot = 0, by = {}, sum = { HH: 0, USXR: 0, None: 0 };
    live.forEach(function (o) { tot += o.amount; by[o.category] = (by[o.category] || 0) + o.amount; sum[o.from === 'HH' || o.from === 'USXR' ? o.from : 'None'] += o.amount; });
    var kp = function (v, l) { return '<div class="stat" style="padding:10px 14px"><b style="font-size:22px">' + peso(v) + '</b><span>' + l + '</span></div>'; };
    var head = '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:14px">' + kp(tot, 'Total expenses') + kp(sum.HH, 'From HappyHearts') + kp(sum.USXR, 'From US / X-ray') + kp(sum.None, 'Out of pocket') + '</div>';
    if (!live.length) { box.innerHTML = head + '<p class="hint">No expenses in this period.</p>'; return; }
    /* colour follows the category (its place in the choices list), never its rank */
    var order = (r.categories || []), used = {}, colOf = {};
    var cats = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; });
    var top = cats.length > 6 ? cats.slice(0, 5) : cats, rest = cats.slice(top.length);
    top.forEach(function (c) { var i = order.indexOf(c); var k = i < 0 ? 0 : i % PIE_COL.length; for (var n = 0; n < PIE_COL.length && used[k]; n++) k = (k + 1) % PIE_COL.length; used[k] = 1; colOf[c] = PIE_COL[k]; });
    var slices = top.map(function (c) { return { key: c, name: c, v: by[c], col: colOf[c] }; });
    if (rest.length) slices.push({ key: '__other', name: 'Other (' + rest.slice(0, 3).join(', ') + (rest.length > 3 ? '…' : '') + ')', v: rest.reduce(function (a, c) { return a + by[c]; }, 0), col: PIE_OTHER, cats: rest });
    var cx = 130, R = 118, r0 = 74, a = -Math.PI / 2, gap = slices.length > 1 ? 0.012 : 0, svg = '';
    var pt = function (ang, rad) { return (cx + rad * Math.cos(ang)).toFixed(1) + ',' + (cx + rad * Math.sin(ang)).toFixed(1); };
    slices.forEach(function (sl) {
      var f = sl.v / tot, a2 = a + f * 2 * Math.PI, s0 = a + gap, e0 = a2 - gap, lg = e0 - s0 > Math.PI ? 1 : 0, pc = Math.round(f * 100);
      var d = f >= 0.9999 ? 'M' + pt(-Math.PI / 2, R) + ' A' + R + ',' + R + ' 0 1 1 ' + pt(Math.PI * 1.4999, R) + ' L' + pt(Math.PI * 1.4999, r0) + ' A' + r0 + ',' + r0 + ' 0 1 0 ' + pt(-Math.PI / 2, r0) + ' Z'
        : 'M' + pt(s0, R) + ' A' + R + ',' + R + ' 0 ' + lg + ' 1 ' + pt(e0, R) + ' L' + pt(e0, r0) + ' A' + r0 + ',' + r0 + ' 0 ' + lg + ' 0 ' + pt(s0, r0) + ' Z';
      svg += '<path d="' + d + '" fill="' + sl.col + '" data-k="' + esc(sl.key) + '" data-tip="' + esc(sl.name + ' · ' + peso(sl.v) + ' · ' + pc + '%') + '" style="cursor:pointer' + (PIE.sel && PIE.sel !== sl.key ? ';opacity:.35' : '') + '"><title>' + esc(sl.name + ' · ' + peso(sl.v) + ' · ' + pc + '%') + '</title></path>';
      a = a2;
    });
    var max = slices.reduce(function (m, x) { return Math.max(m, x.v); }, 0);
    var list = slices.map(function (sl) {
      return '<div class="pierow" data-k="' + esc(sl.key) + '" style="align-items:center;padding:9px 8px;border-bottom:1px solid var(--line);cursor:pointer;border-radius:8px' + (PIE.sel === sl.key ? ';background:#f1f5f9' : '') + '">' +
        '<span style="width:12px;height:12px;border-radius:3px;background:' + sl.col + '"></span><span>' + esc(sl.name) + '</span>' +
        '<span style="height:10px;background:#eef2f7;border-radius:99px;overflow:hidden"><i style="display:block;height:100%;width:' + (sl.v / max * 100).toFixed(0) + '%;background:' + sl.col + ';border-radius:99px"></i></span>' +
        '<b style="text-align:right;font-variant-numeric:tabular-nums">' + peso(sl.v) + '</b><span class="hint" style="margin:0;text-align:right">' + Math.round(sl.v / tot * 100) + '%</span></div>'; }).join('');
    var det = '';
    if (PIE.sel) {
      var sl0 = slices.filter(function (x) { return x.key === PIE.sel; })[0];
      if (sl0) {
        var items = live.filter(function (o) { return sl0.cats ? sl0.cats.indexOf(o.category) >= 0 : o.category === sl0.key; }).sort(function (x, y) { return x.date < y.date ? 1 : -1; });
        det = '<div style="margin-top:14px;border-top:1px solid var(--line);padding-top:10px"><b>' + esc(sl0.cats ? 'Other' : sl0.name) + ' · ' + items.length + ' expense' + (items.length === 1 ? '' : 's') + '</b><div class="scroll"><table class="t"><tbody>' +
          items.map(function (o) { return '<tr><td style="white-space:nowrap">' + esc(nd(o.date)) + '</td><td>' + (sl0.cats ? '<b>' + esc(o.category) + '</b> · ' : '') + esc(o.description || '') + '</td><td class="n">' + peso(o.amount) + '</td></tr>'; }).join('') + '</tbody></table></div></div>';
      }
    }
    box.innerHTML = head + '<div style="display:flex;gap:28px;align-items:center;flex-wrap:wrap"><div style="position:relative;width:260px;flex:none;margin:0 auto"><svg width="260" height="260" viewBox="0 0 260 260" role="img" aria-label="Expenses by category">' + svg +
      '<text x="130" y="126" text-anchor="middle" font-size="24" font-weight="800" fill="currentColor">' + esc(peso(tot)) + '</text><text x="130" y="148" text-anchor="middle" font-size="13" fill="#64748b">total</text></svg><div id="pieTip" hidden style="position:absolute;left:50%;top:-6px;transform:translateX(-50%);background:#1f2937;color:#fff;border-radius:8px;padding:6px 10px;font-size:13px;white-space:nowrap;pointer-events:none"></div></div>' +
      '<div style="flex:1 1 340px;min-width:0">' + list + '<p class="hint" style="margin:8px 0 0">Tap a slice or a row to see its expenses.' + (rest.length ? ' Smaller categories are grouped as Other.' : '') + '</p></div></div>' + det;
    var tip = $('#pieTip', box);
    $$('path[data-k], .pierow', box).forEach(function (n) {
      n.onclick = function () { var k = n.getAttribute('data-k'); PIE.sel = PIE.sel === k ? '' : k; pieDraw(r); };
      if (n.tagName.toLowerCase() === 'path') { n.onmouseenter = function () { tip.textContent = n.getAttribute('data-tip'); tip.hidden = false; }; n.onmouseleave = function () { tip.hidden = true; }; }
    });
  }
  /* Custom period: From / To dates → the same census report (Census) for that range */
  function custInit() {
    var f = document.getElementById('dcF'), t = document.getElementById('dcT'), go = document.getElementById('dcGo');
    if (!f || f.dataset.ok) return; f.dataset.ok = '1';
    var nw = new Date(), td = (B && B.today) || (nw.getFullYear() + '-' + ('0' + (nw.getMonth() + 1)).slice(-2) + '-' + ('0' + nw.getDate()).slice(-2));
    f.value = td.slice(0, 8) + '01'; t.value = td; mdDate(f); mdDate(t);
    go.onclick = function () {
      var a = f.value, z = t.value, msg = document.getElementById('dcMsg');
      if (!a || !z) { msg.textContent = 'Type both dates (MM/DD/YYYY).'; return; }
      if (a > z) { var x = a; a = z; z = x; f.value = a; t.value = z; }
      msg.innerHTML = '<span class="spin"></span> Loading…'; go.disabled = true;
      call('report', { from: a, to: z }).then(function (c) { DASHC = { from: a, to: z, X: c.totals || {}, pts: c.patients || 0 }; msg.textContent = ''; drawDash(); })
        .catch(function (e) { msg.textContent = (e && e.message) || 'Could not load.'; }).then(function () { go.disabled = false; });
    };
  }
  /* Summary: the boxes (patients, net income) follow Today / Week / Month / Custom; the income details open when tapped.
     Amounts stay hidden (₱ ••••••) until the Net income box is tapped */
  function drawDash() {
    var d = DASHD; if (!d) return;
    var cust = DASHP === 'custom', C = DASHC;
    var X = cust ? (C ? C.X : null) : d[DASHP] || {}, pts = cust ? (C ? C.pts : null) : { day: d.dayPatients, week: d.weekPatients, month: d.monthPatients }[DASHP];
    var sub = cust ? (C ? nd(C.from) + ' – ' + nd(C.to) : 'Choose the dates, then tap Show') : { day: nd(d.today), week: nd(d.weekFrom) + ' – ' + nd(d.today), month: nd(d.monthFrom) + ' – ' + nd(d.monthTo) }[DASHP];
    var when = cust ? (C ? nd(C.from).slice(0, 5) + ' – ' + nd(C.to).slice(0, 5) : '') : { day: 'today', week: 'this week', month: 'this month' }[DASHP];
    var M = function (v) { return SHOWNET ? peso(v) : '₱ ••••••'; };
    var set = function (id, h) { var x = document.getElementById(id); if (x) x.innerHTML = h; };
    var dc = document.getElementById('dCust'); if (dc) dc.hidden = !cust;
    set('kPt', pts == null ? '–' : String(pts)); set('kPtS', esc(sub));
    var ku = document.getElementById('kUs');
    if (ku) { ku.innerHTML = X ? M(X.USXRNet || 0) : '–'; ku.classList.toggle('masked', !SHOWNET && !!X); }
    set('kUsS', !X ? 'after RDT fees' : SHOWNET ? 'after RDT fees' + (when ? ' · ' + esc(when) : '') + ' · <span class="eye">🙈 Hide</span>' : '<span class="eye">👁 Tap to view</span>');
    var ub = ku && ku.closest('.kp');
    if (ub) { ub.setAttribute('role', 'button'); ub.tabIndex = 0; ub.title = SHOWNET ? 'Hide the amounts' : 'Show the amounts';
      ub.onclick = function () { SHOWNET = !SHOWNET; drawDash(); }; ub.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ub.onclick(); } }; }
    var kn = document.getElementById('kNet');
    if (kn) { kn.innerHTML = X ? M(X.NetIncome) : '–'; kn.classList.toggle('masked', !SHOWNET && !!X); }
    set('kNetS', !X ? 'after expenses' : SHOWNET ? 'after expenses' + (when ? ' · ' + esc(when) : '') + ' · <span class="eye">🙈 Hide</span>' : '<span class="eye">👁 Tap to view</span>');
    var box = kn && kn.closest('.kp');
    if (box) { box.setAttribute('role', 'button'); box.tabIndex = 0; box.title = SHOWNET ? 'Hide the amounts' : 'Show the amounts';
      box.onclick = function () { SHOWNET = !SHOWNET; drawDash(); }; box.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); box.onclick(); } }; }
    $$('#v-dash [data-dp]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-dp') === DASHP); b.onclick = function () { DASHP = b.getAttribute('data-dp'); drawDash(); }; });
    var el = document.getElementById('czDash'); if (!el) return;
    if (!X) { el.innerHTML = '<p class="hint" style="margin:0">Choose the dates above, then tap <b>Show</b>.</p>'; return; }
    el.innerHTML = '<div class="cz"><p class="hint" style="margin:0 0 10px">' + esc(sub) + ' · ' + pts + ' patient' + (pts === 1 ? '' : 's') +
      (SHOWNET ? '' : ' · <b style="color:#1d4ed8">amounts hidden: tap the Net income box to view</b>') + '</p>' +
      row('HappyHearts income (patients)', M(X.HHIncome)) + row('Misc income', M(X.OtherIncome)) + row('Total income', M(X.TotalIncome), 'tot') +
      row('Less expenses deducted', M(-X.ExpDeducted)) + row('Net income', M(X.NetIncome), 'tot') +
      row('Out-of-pocket expenses (not deducted)', M(X.ExpOutOfPocket)) +
      usxrSection(X, M) +
      '<div style="display:flex;justify-content:space-between;gap:10px;margin-top:10px;align-items:center"><span class="hint" style="margin:0">Counted from ' + esc(nd(d.start)) + '.</span>' +
      '<button class="btn ghost noprint" id="czOpen" style="width:auto;min-height:36px;padding:6px 14px">Open census</button></div></div>';
    document.getElementById('czOpen').onclick = function () { CENT = 'cen'; window.HHC.show('cen'); };
  }

  /* ================================================================ public */
  window.CZ = {
    show: function (v) {
      var el = $(v === 'setpl' ? '#setPl' : '#v-' + v); if (!el) return; spin(el);
      boot().then(function () { drPeek(); ({ entry: viewEntry, rec: viewRec, cen: viewCen, oth: viewOth, pl: function () { viewPl('#v-pl'); }, exp: viewExp, setpl: function () { viewPl('#setPl'); } })[v](); }).catch(function (e) { el.innerHTML = '<div class="card"><p class="msg err">' + esc(e.message) + '</p></div>'; });
    },
    dash: dash,
    reset: function () { B = null; E = null; REC = null; REP = null; OI = null; EX = null; RC = {}; }
  };

  /* ---------- date boxes: always MM/DD/YYYY ----------
     A browser shows <input type="date"> in the computer's own format (dd/mm on some computers).
     Each date box becomes a text box typed as MM/DD/YYYY plus a calendar button. The original box stays (hidden)
     with the same id and keeps the value as YYYY-MM-DD, so the rest of the app works as before. */
  var DPROTO = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  function isoOf(t) {
    var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(t || '').trim()); if (!m) return '';
    var mo = +m[1], d = +m[2], y = +m[3], dt = new Date(Date.UTC(y, mo - 1, d));
    if (y < 1900 || mo < 1 || mo > 12 || dt.getUTCDate() !== d) return '';
    return y + '-' + (mo < 10 ? '0' : '') + mo + '-' + (d < 10 ? '0' : '') + d;
  }
  function mdDate(el) {
    if (el.dataset.md) return; el.dataset.md = '1';
    var wrap = document.createElement('span'), tx = document.createElement('input'), cal = document.createElement('button');
    wrap.className = 'mdwrap'; tx.type = 'text'; tx.className = el.className; tx.setAttribute('style', el.getAttribute('style') || '');
    tx.placeholder = 'MM/DD/YYYY'; tx.inputMode = 'numeric'; tx.maxLength = 10; tx.autocomplete = 'off'; tx.disabled = el.disabled;
    if (el.id) { tx.id = el.id + '__md'; var lb = document.querySelector('label[for="' + el.id + '"]'); if (lb) lb.htmlFor = tx.id; }
    cal.type = 'button'; cal.className = 'mdcal'; cal.tabIndex = -1; cal.setAttribute('aria-label', 'Open calendar');
    cal.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
    el.parentNode.insertBefore(wrap, el); wrap.appendChild(tx); wrap.appendChild(cal); wrap.appendChild(el);
    el.classList.add('mdhid'); el.tabIndex = -1; el.setAttribute('aria-hidden', 'true');
    var show = function () { tx.value = nd(DPROTO.get.call(el)); tx.classList.remove('mdbad'); };
    Object.defineProperty(el, 'value', { configurable: true, get: function () { return DPROTO.get.call(el); }, set: function (v) { DPROTO.set.call(el, v); show(); } });
    el.focus = function () { tx.focus(); };
    var fire = function () { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
    tx.addEventListener('input', function () {
      var g = tx.value.replace(/\D/g, '').slice(0, 8), o = g.slice(0, 2);
      if (g.length > 2) o += '/' + g.slice(2, 4); if (g.length > 4) o += '/' + g.slice(4);
      if (tx.value !== o) tx.value = o;
      var iso = isoOf(o);
      if (iso && iso !== DPROTO.get.call(el)) { DPROTO.set.call(el, iso); fire(); }
      else if (!o && DPROTO.get.call(el)) { DPROTO.set.call(el, ''); fire(); }
      tx.classList.toggle('mdbad', o.length === 10 && !iso);
    });
    tx.addEventListener('blur', function () { if (tx.value && !isoOf(tx.value)) tx.classList.add('mdbad'); else show(); });
    tx.addEventListener('keydown', function (e) { if (e.key === 'Enter') el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    el.addEventListener('change', show);
    cal.addEventListener('click', function () { try { el.showPicker(); } catch (x) { tx.focus(); } });
    new MutationObserver(function () { tx.disabled = el.disabled; }).observe(el, { attributes: true, attributeFilter: ['disabled'] });
    show();
  }
  function mdAll(root) { $$('input[type="date"]', root || document).forEach(mdDate); }
  (function () {
    var st = document.createElement('style');
    st.textContent = '.mdwrap{position:relative;display:flex;align-items:center;width:100%}.mdwrap>input[type=text]{flex:1;min-width:0;width:100%;padding-right:34px}' +
      '.mdcal{position:absolute;right:4px;top:50%;transform:translateY(-50%);border:0;background:none;color:#6b6670;padding:6px;cursor:pointer;line-height:0}.mdcal:hover{color:#7b1e30}' +
      '.mdhid{position:absolute!important;right:0;bottom:0;width:1px!important;height:1px!important;opacity:0;pointer-events:none;border:0!important;padding:0!important}' +
      '.mdbad{border-color:#c62828!important;background:#fff5f5!important}';
    (document.head || document.documentElement).appendChild(st);
    var go = function () { mdAll(); new MutationObserver(function (ms) { ms.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeType !== 1) return; if (n.matches && n.matches('input[type="date"]')) mdDate(n); else if (n.querySelectorAll) mdAll(n); }); }); }).observe(document.body, { childList: true, subtree: true }); };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
  })();
})();
