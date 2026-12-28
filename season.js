/* HappyHearts seasonal look (same file for Main, Lab app and Clinic EMR).
   January:  confetti     + party hat on the logo        February: falling hearts + red bow on the logo
   October:  autumn leaves + pumpkin on the logo          December: snowflakes     + Santa hat on the logo
   Other months: nothing. Falling pieces only in the header area. tiny "Effects" switch (top-right corner)
   turns it off on that device. No pictures to download; 8 small see-through pieces; not on printouts;
   not on patient pages; phones set to "reduce motion" get no falling pieces. */
(function () {
  var d = new Date(), m = d.getMonth() + 1, Y = d.getFullYear();
  var NY = m === 12 ? Y + 1 : Y;
  var SEASONS = {
    newyear: { month: 1, name: 'New Year', on: '#d4a017', fall: 'confetti', msg: '🎉 Happy New Year ' + NY + '!', big: '🎉 Happy New Year ' + NY + ' from HappyHearts!',
      chip: 'background:#fffbeb;color:#92400e;border:1px dashed #fcd34d',
      hat: '<svg viewBox="0 0 60 80"><path d="M10 72 L30 4 L50 72Z" fill="#f5b400"/><path d="M16 52 L44 52 M21 34 L39 34 M26 18 L34 18" stroke="#c8102e" stroke-width="5"/><circle cx="30" cy="5" r="6" fill="#1e3a8a"/><rect x="6" y="68" width="48" height="9" rx="4.5" fill="#fde68a"/></svg>',
      at: { w: .13, x: .085, y: .72, rot: -10 },
      mascot: '<g class="s-mhat"><path d="M84 46 L100 2 L116 46Z" fill="#f5b400"/><path d="M89 32 L111 32 M93 20 L107 20" stroke="#c8102e" stroke-width="4"/><circle cx="100" cy="3" r="6" fill="#1e3a8a"/><rect x="80" y="42" width="40" height="8" rx="4" fill="#fde68a"/></g>' },
    heart: { month: 2, name: 'Heart Month', on: '#e11d48', fall: 'hearts', msg: '❤️ Happy Heart Month!', big: '❤️ Happy Heart Month from HappyHearts!',
      chip: 'background:#fff1f2;color:#be123c;border:1px dashed #fda4af',
      hat: '<svg viewBox="0 0 90 56"><path d="M45 28 C30 8 6 6 6 22 C6 36 26 38 45 28Z" fill="#e11d48"/><path d="M45 28 C60 8 84 6 84 22 C84 36 64 38 45 28Z" fill="#e11d48"/><path d="M45 28 C34 16 16 14 14 22" stroke="#9f1239" stroke-width="2.5" fill="none" opacity=".5"/><path d="M45 28 C56 16 74 14 76 22" stroke="#9f1239" stroke-width="2.5" fill="none" opacity=".5"/><path d="M41 30 L30 54 L38 50 L42 56 L45 32Z M49 30 L60 54 L52 50 L48 56 L45 32Z" fill="#be123c"/><circle cx="45" cy="28" r="7" fill="#be123c"/></svg>',
      at: { w: .16, x: .065, y: .30, rot: 0 },
      mascot: '<g class="s-mhat"><path d="M100 40 C88 24 70 22 70 34 C70 46 86 46 100 40Z M100 40 C112 24 130 22 130 34 C130 46 114 46 100 40Z" fill="#e11d48"/><circle cx="100" cy="40" r="6" fill="#be123c"/></g>' },
    autumn: { month: 10, name: 'October', on: '#ea580c', fall: 'leaves', msg: '🎃 Hello, October!', big: '🎃 Hello, October from HappyHearts!',
      chip: 'background:#fff7ed;color:#9a3412;border:1px dashed #fdba74',
      hat: '<svg viewBox="0 0 80 70"><path d="M40 16 C38 8 42 3 47 2" stroke="#4d7c0f" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M45 9 C54 3 62 8 60 14 C54 11 49 12 45 9Z" fill="#65a30d"/><ellipse cx="22" cy="42" rx="16" ry="24" fill="#ea580c"/><ellipse cx="58" cy="42" rx="16" ry="24" fill="#ea580c"/><ellipse cx="40" cy="42" rx="17" ry="26" fill="#f97316"/><path d="M40 17 C34 30 34 54 40 67 M40 17 C46 30 46 54 40 67" stroke="#c2410c" stroke-width="2" fill="none" opacity=".6"/><path d="M22 20 C14 32 14 52 22 64 M58 20 C66 32 66 52 58 64" stroke="#c2410c" stroke-width="2" fill="none" opacity=".45"/></svg>',
      at: { w: .15, x: .085, y: .40, rot: 4 },
      mascot: '<g class="s-mhat"><path d="M100 14 C99 8 102 4 106 3" stroke="#4d7c0f" stroke-width="4" stroke-linecap="round" fill="none"/><ellipse cx="86" cy="34" rx="12" ry="18" fill="#ea580c"/><ellipse cx="114" cy="34" rx="12" ry="18" fill="#ea580c"/><ellipse cx="100" cy="34" rx="13" ry="20" fill="#f97316"/></g>' },
    xmas: { month: 12, name: 'Christmas', on: '#16a34a', fall: 'snow', msg: '🎄 Merry Christmas!', big: '🎄 Merry Christmas from HappyHearts!',
      chip: 'background:#fef2f2;color:#9f1239;border:1px dashed #fda4af',
      hat: '<svg viewBox="0 0 100 70"><path d="M8 52 C10 22 40 2 72 6 C88 8 94 20 90 32 C82 22 70 24 70 52 Z" fill="#d6203b"/><path d="M8 52 C10 22 40 2 72 6 C54 12 40 30 38 52Z" fill="#a50f27" opacity=".28"/><rect x="2" y="46" width="76" height="16" rx="8" fill="#fff" stroke="#e5e7eb"/><circle cx="91" cy="34" r="8" fill="#fff" stroke="#e5e7eb"/></svg>',
      at: { w: .17, x: .135, y: .30, rot: 14 },
      mascot: '<g class="s-mhat"><path d="M66 46 C66 10 104 -8 140 0 C160 4 164 22 154 36 C144 22 130 26 132 46 Z" fill="#d6203b"/><rect x="58" y="36" width="84" height="18" rx="9" fill="#fff"/><circle cx="155" cy="38" r="10" fill="#fff"/></g>' }
  };
  var season = window.__SEASON || Object.keys(SEASONS).filter(function (k) { return SEASONS[k].month === m; })[0];
  var S = SEASONS[season];
  if (!S || window.__seasonOn) return; window.__seasonOn = 1;
  var KEY = season + (m === 12 ? Y + 1 : Y), OFF = false;
  try { OFF = localStorage.getItem('hh-season-off') === KEY; } catch (e) { }
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  var css =
    /* falling pieces only in the top band (header), fading out at its bottom */
    '.s-fall{position:absolute;left:0;right:0;top:0;height:var(--fh,120px);pointer-events:none;z-index:59;overflow:hidden;-webkit-mask-image:linear-gradient(#000 70%,transparent);mask-image:linear-gradient(#000 70%,transparent)}' +
    '.s-fall i{position:absolute;top:-26px;font-style:normal;line-height:1;animation:s-drop linear infinite}' +
    '@keyframes s-drop{to{transform:translate3d(var(--sx),calc(var(--fh,120px) + 34px),0) rotate(var(--sr))}}' +
    '.s-fall .fl{color:#9cc3f5;text-shadow:0 0 3px #fff,0 0 1px #5b8fd6}' +
    '.s-fall .cf{width:7px;height:11px;border-radius:2px}.s-fall .cf.r{border-radius:50%;width:8px;height:8px}' +
    '.s-fall .ht{text-shadow:0 1px 1px rgba(0,0,0,.08)}' +
    '.s-fall .lf{filter:saturate(1.1)}' +
    /* Effects switch */
    /* Effects switch: tiny and faded, in the very top-right corner (clearer on hover) */
    '.s-tog{position:absolute;top:2px;right:2px;z-index:62;display:flex;align-items:center;border:0;background:transparent;padding:3px;cursor:pointer;opacity:.45;transition:opacity .2s}' +
    '.s-tog:hover,.s-tog:focus-visible{opacity:1}' +
    '.s-tog .sw{position:relative;width:20px;height:11px;border-radius:99px;background:#cbd5e1;transition:background .2s}' +
    '.s-tog .sw::after{content:"";position:absolute;top:1.5px;left:1.5px;width:8px;height:8px;border-radius:50%;background:#fff;box-shadow:0 1px 1px rgba(0,0,0,.25);transition:transform .2s}' +
    '.s-tog[aria-checked=true] .sw{background:' + S.on + '}.s-tog[aria-checked=true] .sw::after{transform:translateX(9px)}' +
    /* decoration on the HappyHearts logo */
    '.s-hat{position:absolute;z-index:57;pointer-events:none;transform-origin:50% 90%}.s-hat svg{display:block;width:100%;height:auto}' +
    /* greeting chips */
    '.s-greet{display:inline-block;margin:2px 0 10px;padding:6px 14px;border-radius:99px;font-weight:800;font-size:15px;' + S.chip + '}' +
    '.s-greet.sm{font-size:13px;padding:3px 10px;margin:0 0 0 6px;vertical-align:middle;white-space:nowrap}' +
    'html.s-off .s-fall,html.s-off .s-hat,html.s-off .s-greet{display:none!important}' +
    '@media print{.s-fall,.s-hat,.s-tog{display:none!important}}' +
    '@media (prefers-reduced-motion: reduce){.s-fall{display:none}}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  if (OFF) document.documentElement.classList.add('s-off');

  /* the falling pieces start only on staff screens (where the HappyHearts logo is shown), never on patient pages */
  var fallEl = null;
  function makeFall() {
    if (fallEl || still) return;
    var fall = document.createElement('div'); fall.className = 's-fall'; fall.setAttribute('aria-hidden', 'true');
    var conf = ['#c8102e', '#f5b400', '#1e3a8a', '#d4a017', '#9f1239', '#f8e7c9'], hearts = ['#e11d48', '#f43f5e', '#fb7185', '#be123c', '#fda4af'];
    for (var i = 0; i < 8; i++) {   /* only a few pieces, so they never cover the text */
      var f = document.createElement('i'), slow = 1;
      if (S.fall === 'snow') { f.className = 'fl'; f.textContent = ['❄', '❅', '❆'][i % 3]; f.style.fontSize = (10 + Math.random() * 8) + 'px'; f.style.setProperty('--sr', '180deg'); }
      else if (S.fall === 'confetti') { f.className = 'cf' + (i % 4 === 0 ? ' r' : ''); f.style.background = conf[i % conf.length]; f.style.setProperty('--sr', (540 + Math.random() * 360) + 'deg'); slow = .75; }
      else if (S.fall === 'hearts') { f.className = 'ht'; f.textContent = '♥'; f.style.color = hearts[i % hearts.length]; f.style.fontSize = (10 + Math.random() * 7) + 'px'; f.style.setProperty('--sr', (Math.random() * 60 - 30) + 'deg'); }
      else { f.className = 'lf'; f.textContent = ['🍁', '🍂', '🍁'][i % 3]; f.style.fontSize = (11 + Math.random() * 7) + 'px'; f.style.setProperty('--sr', (Math.random() > .5 ? 1 : -1) * (200 + Math.random() * 300) + 'deg'); slow = 1.15; }
      f.style.left = ((i + Math.random()) * 100 / 8) + 'vw'; f.style.opacity = (.4 + Math.random() * .3).toFixed(2);   /* spread out, see-through */
      f.style.setProperty('--sx', (Math.random() * (S.fall === 'leaves' ? 140 : 80) - (S.fall === 'leaves' ? 70 : 40)) + 'px');
      f.style.animationDuration = ((6 + Math.random() * 4) * slow) + 's'; f.style.animationDelay = (-Math.random() * 10) + 's';
      fall.appendChild(f);
    }
    document.body.appendChild(fall); fallEl = fall;
  }

  /* the HappyHearts logo in each app: Main header, Lab app menu, Clinic EMR top bar */
  function logo() {
    var c = ['header .top > img.hlogo', 'aside.side a.logo img', 'header.top > .logo img'];
    for (var k = 0; k < c.length; k++) { var el = document.querySelector(c[k]); if (el && el.getBoundingClientRect().width > 20) return el; }
    return null;
  }
  var hat = null, tog = null;
  function band(lg) {   /* the header the logo is in: the falling area covers it */
    var h = lg.closest('header, aside, .top') || lg.parentElement, r = h.getBoundingClientRect();
    var hh = Math.min(Math.max(r.height, 80), 170);
    if (h.tagName === 'ASIDE' && innerWidth >= 900) hh = 120;
    if (fallEl) fallEl.style.setProperty('--fh', hh + 'px');
    return hh;
  }
  function placeHat() {
    var lg = logo();
    if (!lg) { if (hat) hat.style.display = 'none'; return; }
    makeFall(); band(lg);
    if (!tog) {
      tog = document.createElement('button'); tog.type = 'button'; tog.className = 's-tog'; tog.setAttribute('role', 'switch');
      tog.title = 'Turn the ' + S.name + ' effects on or off on this device';
      tog.innerHTML = '<span class="sw"></span>'; tog.setAttribute('aria-label', S.name + ' effects');
      var show = function () { tog.setAttribute('aria-checked', String(!OFF)); };
      tog.onclick = function () { OFF = !OFF; document.documentElement.classList.toggle('s-off', OFF); try { if (OFF) localStorage.setItem('hh-season-off', KEY); else localStorage.removeItem('hh-season-off'); } catch (e) { } show(); };
      show(); document.body.appendChild(tog);
    }
    /* upper right; if a button or link is under it there (e.g. Log out), it moves just below the header */
    if (!tog.dataset.at) {
      tog.style.top = '2px'; tog.style.visibility = 'hidden'; var tr = tog.getBoundingClientRect(), hit = false;
      [[tr.left + 2, tr.top + 2], [tr.right - 2, tr.top + 2], [tr.left + 2, tr.bottom - 2], [tr.right - 2, tr.bottom - 2], [(tr.left + tr.right) / 2, (tr.top + tr.bottom) / 2]].forEach(function (p) {
        var e = document.elementFromPoint(p[0], p[1]); if (e && e !== tog && e.closest && e.closest('button, a, input, select, label, [data-act]') && !e.closest('.s-tog')) hit = true; });
      if (hit) { var hb = (lg.closest('header, aside, .top') || lg.parentElement).getBoundingClientRect(); tog.style.top = (hb.bottom + scrollY + 4) + 'px'; }
      tog.style.visibility = ''; tog.dataset.at = '1';
    }
    if (!hat) { hat = document.createElement('div'); hat.className = 's-hat'; hat.setAttribute('aria-hidden', 'true'); hat.innerHTML = S.hat; document.body.appendChild(hat); }
    var r = lg.getBoundingClientRect(), w = r.width, h = r.height, A = S.at;
    var room = r.top + scrollY - h * A.y;   /* keep the whole decoration on screen: move the logo down a little if needed */
    if (room < 2 && !lg.dataset.sPad) { lg.dataset.sPad = '1'; lg.style.marginTop = (parseFloat(getComputedStyle(lg).marginTop) || 0) + Math.ceil(2 - room) + 'px'; r = lg.getBoundingClientRect(); }
    /* the heart is the left part of the logo picture (about 30% of its width) */
    hat.style.display = ''; hat.style.width = (w * A.w) + 'px';
    hat.style.left = (r.left + scrollX + w * A.x) + 'px';
    hat.style.top = (r.top + scrollY - h * A.y) + 'px';
    hat.style.transform = 'rotate(' + A.rot + 'deg)';
  }
  function dress() {
    placeHat();
    document.querySelectorAll('svg.hh').forEach(function (s) {   /* Main mascot: seasonal hat instead of the nurse cap */
      if (s.querySelector('.s-mhat')) return;
      var cap = s.querySelector('rect[x="80"][y="30"]'); if (cap) { cap.style.display = 'none'; if (cap.nextElementSibling) cap.nextElementSibling.style.display = 'none'; }
      var g = s.querySelector('g.all'); if (g) g.insertAdjacentHTML('beforeend', S.mascot);
    });
    document.querySelectorAll('h1').forEach(function (h) {   /* Lab app and EMR: next to "Good morning, …" */
      if (/^Good (morning|afternoon|evening)/.test(h.textContent) && !h.querySelector('.s-greet')) h.insertAdjacentHTML('beforeend', ' <span class="s-greet sm">' + S.msg + '</span>');
    });
    var lg = document.querySelector('#v-login h2');   /* Main login screen */
    if (lg && !document.querySelector('#v-login .s-greet')) lg.insertAdjacentHTML('beforebegin', '<div class="s-greet">' + S.big + '</div>');
  }
  dress(); setInterval(dress, 1500); addEventListener('resize', placeHat); addEventListener('scroll', placeHat, { passive: true });
})();
