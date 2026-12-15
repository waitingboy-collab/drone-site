/* ---------- 3D карти: изпъкват към посетителя (общ модул) ----------
   • С мишка: картата се накланя към показалеца, повдига се, заглавието излиза
     напред, а по нея минава отблясък.
   • На телефон: картите леко се превъртат като барабан, докато минават през екрана,
     и се накланят заедно с телефона (жироскоп, window.RadoTilt).
   • Работи и за карти, които се появяват по-късно (SPA, генерирани резултати).
   • Настройки: window.FX.tilt = { selector, ready, big }
       ready — клас, който показва, че „reveal“ анимацията е свършила (напр. "in");
               дотогава картата не се пипа, за да не се бие с появяването.
               "animations" — чака CSS анимациите на картата да стигнат края
               (за scroll-driven reveal); сайтът добавя animation:none при наклон.
   • При prefers-reduced-motion нищо не се движи. */
(function(){
  'use strict';
  var cfg = (window.FX && window.FX.tilt) || {};
  var SELECTOR = cfg.selector;
  if (!SELECTOR) return;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !('IntersectionObserver' in window)) return;
  var fine = window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches;
  var BIG = cfg.big || 700;
  document.documentElement.classList.add('fx');

  function ready(c){
    if (cfg.ready === 'animations') {
      // CSS анимации на появата (вкл. scroll-driven): чакай да стигнат края си
      if (!c.getAnimations) return true;
      return c.getAnimations().every(function(a){
        if (!a.animationName) return true;      // само CSS анимации — не и hover transition-ите
        var t = a.effect && a.effect.getComputedTiming && a.effect.getComputedTiming();
        return !t || t.progress === null || t.progress >= .999;
      });
    }
    return !cfg.ready || !c.classList.contains('reveal') || c.classList.contains(cfg.ready);
  }

  function set(c, rx, ry, gx, gy){
    c.style.setProperty('--rx', rx.toFixed(2) + 'deg');
    c.style.setProperty('--ry', ry.toFixed(2) + 'deg');
    c.style.setProperty('--gx', gx.toFixed(1) + '%');
    c.style.setProperty('--gy', gy.toFixed(1) + '%');
    c.style.setProperty('--sx', (-ry * 1.4).toFixed(1) + 'px');
    c.style.setProperty('--sy', (rx * 1.4).toFixed(1) + 'px');
  }

  var io = null, vis = [];
  function glare(c){
    var g = document.createElement('span');
    g.className = 'glare'; g.setAttribute('aria-hidden', 'true');
    c.appendChild(g);
  }
  function init(c){
    if (c.__fxTilt) {
      // съдържанието е презаписано (innerHTML) — върни отблясъка
      if (!c.querySelector(':scope > .glare')) glare(c);
      return;
    }
    c.__fxTilt = true;
    c.classList.add('tilt');
    glare(c);
    if (!fine) { c.classList.add('rolling'); io.observe(c); }
  }
  function scan(root){
    var list = (root || document).querySelectorAll(SELECTOR);
    for (var i = 0; i < list.length; i++) init(list[i]);
  }

  if (fine){
    // делегирано: една двойка слушатели за всички карти, и за бъдещите
    var cur = null, raf = 0, ex = 0, ey = 0;
    function leave(){
      if (!cur) return;
      if (raf){ cancelAnimationFrame(raf); raf = 0; }
      cur.classList.remove('tilting'); set(cur, 0, 0, 50, 0); cur = null;
    }
    document.addEventListener('pointerover', function(e){
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      var c = e.target.closest && e.target.closest(SELECTOR);
      if (c === cur) return;
      leave();
      if (!c || !c.__fxTilt || !ready(c)) return;
      cur = c; c.classList.add('tilting');
    });
    document.addEventListener('pointerout', function(e){
      if (cur && (!e.relatedTarget || !cur.contains(e.relatedTarget))) leave();
    });
    document.addEventListener('pointermove', function(e){
      if (!cur) {
        // курсорът е бил върху картата още преди появата ѝ да свърши — включи я сега
        if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
        var c = e.target.closest && e.target.closest(SELECTOR);
        if (!c || !c.__fxTilt || !ready(c)) return;
        cur = c; c.classList.add('tilting');
      }
      ex = e.clientX; ey = e.clientY;
      if (raf) return;
      raf = requestAnimationFrame(function(){
        raf = 0; if (!cur) return;
        var r = cur.getBoundingClientRect();
        var MAX = r.width > BIG ? 5 : 10;      // широките карти се накланят по-малко
        var x = Math.min(1, Math.max(0, (ex - r.left) / r.width));
        var y = Math.min(1, Math.max(0, (ey - r.top) / r.height));
        set(cur, (.5 - y) * MAX, (x - .5) * MAX, x * 100, y * 100);
      });
    }, { passive: true });
  } else {
    // телефон: „барабан“ при скрол — само за видимите карти; първо четем, после пишем
    io = new IntersectionObserver(function(es){
      es.forEach(function(e){
        var i = vis.indexOf(e.target);
        if (e.isIntersecting && i < 0) vis.push(e.target);
        if (!e.isIntersecting && i >= 0) vis.splice(i, 1);
      });
      queue();
    }, { rootMargin: '10% 0px' });
    var pending = false;
    var update = function(){
      pending = false;
      vis = vis.filter(function(c){ return c.isConnected; });
      var vh = window.innerHeight, rects = vis.map(function(c){ return c.getBoundingClientRect(); });
      var T = window.RadoTilt || { x:0, y:0 };
      vis.forEach(function(c, i){
        if (!ready(c)) { c.removeAttribute('data-tilt-on'); return; }
        c.setAttribute('data-tilt-on', '');
        var r = rects[i];
        var k = Math.max(-1, Math.min(1, ((r.top + r.height / 2) - vh / 2) / vh)); // -1 горе … 1 долу
        var m = r.width > BIG ? .5 : 1;
        set(c, (-k * 5 - T.y * 9) * m, T.x * 12 * m, 50 - T.x * 60, 50 + k * 70 - T.y * 60);
      });
    };
    var queue = function(){ if (!pending){ pending = true; requestAnimationFrame(update); } };
    addEventListener('scroll', queue, { passive: true });
    addEventListener('resize', queue);
    addEventListener('radotilt', queue);
    // „reveal“ класът идва с малко закъснение — провери пак след него
    if (cfg.ready) new MutationObserver(queue).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
  }

  scan();
  // карти, които се появяват по-късно
  var sp = false;
  new MutationObserver(function(){
    if (sp) return; sp = true;
    requestAnimationFrame(function(){ sp = false; scan(); });
  }).observe(document.body, { childList: true, subtree: true });
})();
