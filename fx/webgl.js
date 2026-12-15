/* ==========================================================================
   WebGL фон (общ модул за WebGL варианта на сайтовете)
   Меки „течни“ петна с фини топографски линии. Следват мишката/пръста и се
   движат с превъртането. Под показалеца фонът изпъква като леща, а светлината
   идва от него (релеф). Палитрата идва от window.FX.themes (light / dark).
   • Без WebGL, при „Пести данни“ или ако нещо се счупи — остава CSS фонът.
   • prefers-reduced-motion: рисува се само неподвижен кадър.
   • Бутон „Пауза“ спира анимацията (WCAG 2.2.2), изборът се помни.
   ========================================================================== */
(() => {
  "use strict";
  const FX = window.FX || {};
  const themes = FX.themes || {};
  if (!themes.light && !themes.dark) return;
  const conn = navigator.connection;
  if (conn && conn.saveData) return;

  const cv = document.createElement("canvas");
  cv.id = "gl-bg";
  cv.setAttribute("aria-hidden", "true");
  document.body.prepend(cv);

  const gl = cv.getContext("webgl", { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: "low-power" });
  if (!gl) { cv.remove(); return; }
  const deriv = gl.getExtension("OES_standard_derivatives");

  const reduceMQ = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  let reduce = !!(reduceMQ && reduceMQ.matches);

  const vs = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
  const fs = (deriv ? "#extension GL_OES_standard_derivatives : enable\n#define HAS_D 1\n" : "") + `
  precision highp float;
  uniform vec2 uRes; uniform float uTime; uniform vec2 uMouse; uniform float uScroll; uniform float uHover; uniform vec3 uSq;
  uniform vec3 uBg, uA, uA2, uB, uC, uD, uE, uM, uLine;
  uniform vec4 uP;      // x: сила на линиите, y: релеф, z: отблясък, w: зърно
  uniform float uDen;   // гъстота на топографските линии

  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.-2.*f);
    return mix(mix(hash(i), hash(i+vec2(1.,0.)), u.x), mix(hash(i+vec2(0.,1.)), hash(i+vec2(1.,1.)), u.x), u.y);
  }
  float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 3; i++){ v += a*noise(p); p = p*2.03 + 17.1; a *= .5; } return v; }

  // меко петно, повтарящо се вертикално (период P), за да има петна по цялата страница
  float blob(vec2 q, vec2 c, float r, float P){
    vec2 d = q - c; d.y = mod(d.y + .5*P, P) - .5*P;
    return exp(-dot(d,d) / (r*r));
  }

  void main(){
    float s = min(uRes.x, uRes.y);
    vec2 p0 = (gl_FragCoord.xy - .5*uRes) / s;
    vec2 d0 = p0 - uMouse;
    // при движение (наклон на телефона) изпъкването се разтяга по посоката като капка
    float sa = dot(d0, uSq.xy);
    vec2 dq = uSq.xy * (sa / uSq.z) + (d0 - uSq.xy * sa) * sqrt(uSq.z);
    float bump = exp(-dot(dq,dq) / .055) * (.45 + .55*uHover);
    vec2 p = uMouse + d0 * (1. - .38*bump);
    float hw = .5 * uRes.x / s;
    float t = uTime * .055;
    vec2 q = p; q.y -= uScroll;

    vec2 w = vec2(fbm(q*1.25 + t), fbm(q*1.25 - t + 5.2)) - .5;
    q += .32 * w;

    float P = 2.6;
    float side = max(hw, .62);
    float b1 = blob(q, vec2( side*.78 + .08*sin(t*1.3),      .55 + .10*cos(t*1.1)), .46, P);
    float b2 = blob(q, vec2(-side*.86 + .06*cos(t*1.7),     -.35 + .08*sin(t*1.4)), .30, P);
    float b3 = blob(q, vec2( side*.92 + .07*sin(t*.9 + 2.),  -.85 + .12*cos(t*1.2)), .34, P);
    float b4 = blob(q, vec2(-side*.70 + .09*cos(t*1.1 + 1.),  .95 + .07*sin(t*1.6)), .38, P);
    float b5 = blob(q, vec2( side*.10 + .20*sin(t*.7),        .10 + .15*cos(t*.8)), .22, P);

    vec2 dm = (p + .32*w) - uMouse;
    float bm = exp(-dot(dm,dm) / (.075 + .035*uHover)) * (.55 + .45*uHover);

    vec3 col = uBg;
    col = mix(col, uA,  clamp(b1*1.30, 0., 1.));
    col = mix(col, uA2, clamp(b1*b1*.45, 0., 1.));
    col = mix(col, uB,  clamp(b2*1.20, 0., 1.));
    col = mix(col, uC,  clamp(b3*1.10, 0., 1.));
    col = mix(col, uA2, clamp(b4*0.55, 0., 1.));
    col = mix(col, uE,  clamp(b5*0.80, 0., 1.));
    col = mix(col, uM,  clamp(bm*0.85, 0., 1.));

    // топографски линии около петната
    float F = b1 + b2 + b3 + .8*b4 + .6*b5 + bm;
    float k = F * uDen;
    float g = abs(fract(k) - .5);
    #ifdef HAS_D
      float aa = fwidth(k) * 1.2;
    #else
      float aa = .02;
    #endif
    float line = 1. - smoothstep(.0, aa, abs(g - .5));
    line *= smoothstep(.06, .35, F) * (1. - smoothstep(1.4, 2.2, F));
    col = mix(col, uLine, line * uP.x);

    // релеф: петната са възглавнички, куполът под показалеца изпъква
    #ifdef HAS_D
      float Hh = F*.5 + bump*1.4;
      float K = s * .09;
      vec3 n = normalize(vec3(-dFdx(Hh)*K, -dFdy(Hh)*K, 1.));
      vec3 L = normalize(vec3(uMouse - p0, .6));
      col += (dot(n, L) - L.z) * uP.y;
      vec3 hv = normalize(L + vec3(0., 0., 1.));
      col += max(pow(max(dot(n, hv), 0.), 28.) - pow(hv.z, 28.), 0.) * uP.z;
    #endif

    col += (hash(gl_FragCoord.xy + fract(uTime)*91.) - .5) * uP.w;
    gl_FragColor = vec4(clamp(col, 0., 1.), 1.);
  }`;

  function sh(type, src){
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
    return s;
  }
  const v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs);
  if (!v || !f) { cv.remove(); return; }
  const pr = gl.createProgram(); gl.attachShader(pr, v); gl.attachShader(pr, f); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { cv.remove(); return; }
  gl.useProgram(pr);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = {};
  ["uRes","uTime","uMouse","uScroll","uHover","uSq","uBg","uA","uA2","uB","uC","uD","uE","uM","uLine","uP","uDen"]
    .forEach((n) => { U[n] = gl.getUniformLocation(pr, n); });

  /* ---------- палитра ---------- */
  const hex = (h) => { h = String(h).replace("#", ""); if (h.length === 3) h = h.replace(/./g, "$&$&"); const n = parseInt(h, 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  function currentTheme(){
    if (typeof FX.theme === "function") { const t = FX.theme(); if (themes[t]) return t; }
    return themes.light ? "light" : "dark";
  }
  let themeName = "";
  function applyTheme(){
    const name = currentTheme();
    if (name === themeName) return false;
    themeName = name;
    const T = themes[name];
    const c = (k, d) => hex(T[k] || T[d] || T.bg);
    gl.uniform3fv(U.uBg, c("bg")); gl.uniform3fv(U.uA, c("a")); gl.uniform3fv(U.uA2, c("a2", "a"));
    gl.uniform3fv(U.uB, c("b")); gl.uniform3fv(U.uC, c("c")); gl.uniform3fv(U.uD, c("d", "a"));
    gl.uniform3fv(U.uE, c("e", "bg")); gl.uniform3fv(U.uM, c("m", "b")); gl.uniform3fv(U.uLine, c("line"));
    gl.uniform4f(U.uP, T.lineAmt ?? .10, T.relief ?? .22, T.spec ?? .35, T.grain ?? .016);
    gl.uniform1f(U.uDen, T.density ?? 7);
    document.documentElement.dataset.glTheme = name;
    return true;
  }
  applyTheme();
  const onThemeChange = () => { if (applyTheme()) kick(); };
  new MutationObserver(onThemeChange).observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
  if (window.matchMedia) {
    const dm = matchMedia("(prefers-color-scheme: dark)");
    dm.addEventListener && dm.addEventListener("change", onThemeChange);
  }

  document.documentElement.classList.add("webgl");

  let W = 0, H = 0, scale = 1;
  function resize(){
    scale = Math.min(window.devicePixelRatio || 1, 1.5) * 0.6;   // меките градиенти не искат пълна резолюция
    W = Math.max(1, Math.round(cv.clientWidth * scale));
    H = Math.max(1, Math.round(cv.clientHeight * scale));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; gl.viewport(0, 0, W, H); }
  }
  resize(); addEventListener("resize", resize);

  /* ---------- показалец и топче ---------- */
  const target = { x: .35, y: .15 }, cur = { x: .35, y: .15 };
  let hover = 0, hoverTarget = 0, lastMove = 0;
  function toUnits(cx, cy){
    const s = Math.min(cv.clientWidth, cv.clientHeight);
    return { x: (cx - cv.clientWidth / 2) / s, y: -(cy - cv.clientHeight / 2) / s };
  }
  addEventListener("pointermove", (e) => { const u = toUnits(e.clientX, e.clientY); target.x = u.x; target.y = u.y; hoverTarget = 1; lastMove = performance.now(); }, { passive: true });
  const mb = { x: -1, y: -1, vx: 0, vy: 0 };
  let touching = false, lastTouchT = 0, lastStep = 0;
  const marbleOn = () => window.RadoTilt && window.RadoTilt.on;
  const onTouch = (e) => {
    const t = e.touches && e.touches[0]; if (!t) return;
    const now = performance.now(), dt = Math.max(8, now - lastTouchT) / 1000;
    if (touching && e.type === "touchmove") { mb.vx = (t.clientX - mb.x) / dt; mb.vy = (t.clientY - mb.y) / dt; } else { mb.vx = mb.vy = 0; }
    lastTouchT = now; touching = true; mb.x = t.clientX; mb.y = t.clientY;
    const u = toUnits(t.clientX, t.clientY); target.x = u.x; target.y = u.y; hoverTarget = 1; lastMove = now;
  };
  addEventListener("touchstart", onTouch, { passive: true });
  addEventListener("touchmove", onTouch, { passive: true });
  addEventListener("touchend", (e) => { if (!e.touches || !e.touches.length) touching = false; }, { passive: true });
  addEventListener("touchcancel", () => { touching = false; }, { passive: true });
  function stepMarble(now){
    const dt = Math.min(.05, lastStep ? (now - lastStep) / 1000 : .016); lastStep = now;
    if (!marbleOn()) return;
    const T = window.RadoTilt, vw = cv.clientWidth, vh = cv.clientHeight, m = 50;
    if (mb.x < 0) { mb.x = vw * .7; mb.y = vh * .4; }
    if (!touching) {
      mb.vx += T.x * 2400 * dt; mb.vy += T.y * 2400 * dt;
      const fr = Math.exp(-1.7 * dt); mb.vx *= fr; mb.vy *= fr;
      mb.x += mb.vx * dt; mb.y += mb.vy * dt;
      if (mb.x < m) { mb.x = m; mb.vx = Math.abs(mb.vx) * .55; }
      if (mb.x > vw - m) { mb.x = vw - m; mb.vx = -Math.abs(mb.vx) * .55; }
      if (mb.y < m + 60) { mb.y = m + 60; mb.vy = Math.abs(mb.vy) * .55; }
      if (mb.y > vh - m) { mb.y = vh - m; mb.vy = -Math.abs(mb.vy) * .55; }
      const u = toUnits(mb.x, mb.y); target.x = u.x; target.y = u.y;
    }
    hoverTarget = 1; lastMove = now;
  }
  addEventListener("pointerdown", (e) => { const u = toUnits(e.clientX, e.clientY); target.x = u.x; target.y = u.y; hoverTarget = 1; lastMove = performance.now(); }, { passive: true });
  document.addEventListener("pointerleave", () => { hoverTarget = 0; });

  /* ---------- пауза (WCAG 2.2.2) ---------- */
  const PKEY = "fx-bg-paused";
  let paused = false;
  try { paused = localStorage.getItem(PKEY) === "1"; } catch (_) {}
  const still = () => reduce || paused;
  let frozenT = 12;

  let running = !document.hidden, t0 = performance.now(), raf = 0, lastDraw = -1e9, sy = 0;
  const FRAME = 1000 / 30; // 30 кадъра стигат за бавните петна и оставят време за скрола
  function frame(now){
    raf = 0;
    const st = still();
    if (!st && now - lastDraw < FRAME - 2) { if (running) raf = requestAnimationFrame(frame); return; }
    lastDraw = now;
    const t = st ? frozenT : (now - t0) / 1000;
    if (!st && now - lastMove > 2500) {
      hoverTarget = 0;
      target.x = Math.sin(t * .23) * .45; target.y = Math.cos(t * .17) * .25;
    }
    if (!st) stepMarble(now);
    const k = st ? 1 : (marbleOn() ? .35 : .06);
    if (!paused) { cur.x += (target.x - cur.x) * k; cur.y += (target.y - cur.y) * k; hover += (hoverTarget - hover) * (st ? 1 : .05); }
    const syT = window.scrollY / Math.min(cv.clientWidth, cv.clientHeight) * .35;
    sy += (syT - sy) * (st ? 1 : .08);
    gl.uniform2f(U.uRes, W, H);
    gl.uniform1f(U.uTime, t);
    gl.uniform2f(U.uMouse, cur.x, cur.y);
    gl.uniform1f(U.uScroll, sy);
    gl.uniform1f(U.uHover, hover);
    const sp = Math.hypot(mb.vx, mb.vy), stt = marbleOn() && !st ? 1 + Math.min(sp / 1600, .45) : 1;
    gl.uniform3f(U.uSq, sp > 1 ? mb.vx / sp : 1, sp > 1 ? -mb.vy / sp : 0, stt);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (running && !st) raf = requestAnimationFrame(frame);
  }
  function kick(){ if (!raf) raf = requestAnimationFrame(frame); }
  kick();
  const kickIfStill = () => { if (still()) kick(); };
  addEventListener("scroll", kickIfStill, { passive: true });
  addEventListener("resize", kickIfStill);
  addEventListener("pointermove", () => { if (reduce && !paused) kick(); }, { passive: true });
  if (reduceMQ && reduceMQ.addEventListener) reduceMQ.addEventListener("change", (e) => { reduce = e.matches; syncBtn(); kick(); });
  document.addEventListener("visibilitychange", () => {
    running = !document.hidden;
    if (running) kick(); else if (raf) { cancelAnimationFrame(raf); raf = 0; }
  });
  cv.addEventListener("webglcontextlost", (e) => {
    e.preventDefault(); running = false;
    document.documentElement.classList.remove("webgl"); cv.style.display = "none";
    if (btn) btn.remove();
  });

  /* ---------- бутон за пауза ---------- */
  const L = FX.labels || {};
  const lang = () => (document.documentElement.lang || "bg").slice(0, 2);
  const txt = (key, fb) => (L[key] && (L[key][lang()] || L[key].en || L[key].bg)) || fb;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "fx-pause";
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor"><path class="i-pause" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/><path class="i-play" d="M8 5.5v13l11-6.5z"/></svg>';
  function syncBtn(){
    btn.hidden = reduce;                      // при reduced motion фонът и без това стои
    btn.setAttribute("aria-label", paused ? txt("play", "Пусни анимацията на фона") : txt("pause", "Спри анимацията на фона"));
    btn.title = btn.getAttribute("aria-label");
    btn.classList.toggle("is-paused", paused);
  }
  btn.addEventListener("click", () => {
    paused = !paused;
    if (paused) frozenT = (performance.now() - t0) / 1000;
    else t0 = performance.now() - frozenT * 1000;
    try { localStorage.setItem(PKEY, paused ? "1" : "0"); } catch (_) {}
    syncBtn(); kick();
  });
  syncBtn();
  new MutationObserver(syncBtn).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  document.body.appendChild(btn);
})();
