/* ============================================================
   海景引擎（M3）—— WebGL 着色器海面 + 全局小船进度
   技术蓝本：ai-vesper（个人网站，授权直接复用其 GLSL 与场景图）
   ──────────────────────────────────────────────────────────
   画面四层（详见 docs/04-M3-海景动效设计.md §3）：
     L0 CSS 静态 harbor.webp（canvas 未就绪 / WebGL 失效时兜底）
     L1 WebGL canvas（本文件）海面 / 水下 / 星空 / 灯塔光束
     L2 全局小船 #boat（CSS 定位，进度写 --along）
     L3 页面内容（路由视图）
   ──────────────────────────────────────────────────────────
   移植自原站并核对的工程参数：
   - 状态机：目标 Ns + 当前 ct，每帧指数平滑
       ct += (Ns-ct)*(1-exp(-dt*k))，帧率无关
       k：speed=1.5 / dive=2.6 / 其余=2.1
   - 冲刺：ct.speed=min(1.6, ct.speed+amount)，目标不动→自然衰减
   - 性能：DPR 钳制 1.5 × v；连续 24 帧超 31ms → v*=0.72（下限 0.3）
   - dt 钳制 80ms（后台回来不跳帧）；visibilitychange 暂停/唤醒
   - 纹理就绪位 p：&1 海面图就绪才绘制；&2 深海图就绪才启用下潜
   ============================================================ */

var Sea = (function () {
  'use strict';

  /* ---------- 着色器（原样复用 assets/sea/*.txt） ---------- */

  var VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';

  var FRAG = [
    'precision highp float;',
    'uniform vec2 R;',
    'uniform float T;',
    'uniform sampler2D A,B;',
    'uniform vec4 C; // camera x, zoom, horizon, time of day',
    'uniform vec4 G; // dive, speed, dim, textures ready',
    'uniform vec4 L; // beam target x/y, strength, sweep',
    'const float HZ=.309;',
    'const vec2 ART=vec2(1672.,941.);',
    'float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
    'float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);',
    '  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}',
    'float swell(vec2 p){float a=noise(p+vec2(T*.32,T*.2));a+=.5*noise(p*2.1-vec2(T*.42,-T*.25));a+=.25*noise(p*4.3+vec2(T*.6,T*.33));return a/1.75;}',
    'vec3 grade(vec3 c,vec2 uv,float t){',
    '  float night=smoothstep(0.,.5,t)*(1.-smoothstep(.5,1.,t));',
    '  float dawn=smoothstep(.55,1.,t);',
    '  float lamps=smoothstep(.12,.42,c.r-c.b)*(',
    '    step(.058,uv.x)*step(uv.x,.14)*step(.283,uv.y)*step(uv.y,.34)+',
    '    step(.86,uv.x)*step(.19,uv.y)*step(uv.y,.34));',
    '  vec3 dark=mix(vec3(dot(c,vec3(.3,.5,.2))),c,.62)*vec3(.27,.4,.68)+vec3(.004,.014,.04);',
    '  dark+=lamps*c*1.25;',
    '  vec3 light=pow(c,vec3(.82))*vec3(1.06,1.,1.)+exp(-abs(uv.y-HZ)*9.)*vec3(.16,.05,.04);',
    '  light=light/(1.+.16*max(light.r,max(light.g,light.b)))*1.1;',
    '  c=mix(c,dark,night);',
    '  return mix(c,light,dawn);',
    '}',
    'void main(){',
    '  vec2 p=vec2(gl_FragCoord.x/R.x,1.-gl_FragCoord.y/R.y);',
    '  float aspect=R.x/R.y,hy=C.z,t=C.w;',
    '  float s=min(ART.y*HZ/(hy*R.y),ART.x*.985/R.x)/C.y;',
    '  float w=R.x*s/ART.x;',
    '  float cx=clamp(C.x,w*.5,1.-w*.5);',
    '  float night=smoothstep(0.,.5,t)*(1.-smoothstep(.5,1.,t));',
    '  vec3 c;',
    '  // Above the horizon, clouds breathe while the land stays still.',
    '  float u=cx+(p.x-.5)*w;',
    '  if(p.y<hy){',
    '    float v=HZ-(hy-p.y)*R.y*s/ART.y;',
    '    float high=smoothstep(.2,.06,v);',
    '    vec2 drift=vec2(noise(vec2(u*7.+T*.035,v*9.))-.5,noise(vec2(u*8.-T*.03,v*11.+4.))-.5);',
    '    vec2 uv=vec2(u,max(v,.004))+drift*.013*high;',
    '    c=grade(texture2D(A,uv).rgb,uv,t);',
    '    vec2 g=vec2(u*ART.x/ART.y,v)*130.,id=floor(g);',
    '    float r=hash(id);',
    '    float star=step(.955,r)*smoothstep(.17+.2*hash(id+7.),0.,length(fract(g)-.5-(vec2(hash(id+3.),hash(id+5.))-.5)*.6));',
    '    c+=star*night*smoothstep(.27,.08,v)*(.55+.45*sin(T*(1.+2.*r)+r*90.))*vec3(.8,.92,1.);',
    '  }else{',
    '    float d=(p.y-hy)/(1.-hy);',
    '    float z=1./(d+.055);',
    '    vec2 q=vec2((p.x-.5)*aspect*z*1.15+cx*9.,z*2.7+T*(.16+G.y*.9));',
    '    float h=swell(q),hx=swell(q+vec2(.09,0.))-h,hy2=swell(q+vec2(0.,.09))-h;',
    '    float v=HZ+d*(1.-HZ)/mix(1.,C.y,.6);',
    '    vec2 uv=vec2(u+hx*(.012+d*.075),clamp(v+hy2*(.01+d*.1),HZ+.003,.996));',
    '    // Keep the painted shore at the right edge from swimming.',
    '    float shore=smoothstep(.78,.84,u)*smoothstep(.385,.36,v);',
    '    uv=mix(uv,vec2(u,v),shore);',
    '    c=texture2D(A,uv).rgb;',
    '    vec3 sky=texture2D(A,vec2(u+hx*.12,clamp(HZ-.02-d*.2-hy2*.2,.01,HZ-.01))).rgb;',
    '    float crest=smoothstep(.56,.86,h+hy2*1.6);',
    '    c=mix(c,sky,(.13*crest+.07)*(1.-shore));',
    '    c+=crest*crest*.085*(1.-shore);',
    '    c=grade(c,uv,t);',
    '    float path=exp(-pow((u-.655+hx*.09)/(.016+.075*d),2.));',
    '    float spark=smoothstep(.6,.93,noise(q*vec2(3.2,5.4)+vec2(T*.7,-T*.5))*.62+h*.52);',
    '    c+=path*spark*mix(vec3(1.,.64,.3),vec3(.42,.6,.95),night)*(.55+.3*smoothstep(.6,1.,t))*(1.-.55*night);',
    '    c+=G.y*smoothstep(.62,.8,noise(vec2(p.x*9.+T*5.*G.y,z*9.)))*.06*d;',
    '  }',
    '  // The lighthouse answers the visitor.',
    '  vec2 lamp=vec2((.9165-cx)/w+.5,hy-(HZ-.207)*ART.y/(R.y*s));',
    '  vec2 a=vec2(aspect,1.),from=(p-lamp)*a;',
    '  float turn=T*.42;',
    '  vec2 aim=normalize(mix((L.xy-lamp)*a,vec2(-cos(turn),.12+.2*sin(turn)),L.w)+vec2(1e-4));',
    '  float along=dot(from,aim),off=abs(from.x*aim.y-from.y*aim.x);',
    '  float cone=smoothstep(.018+along*.115,.0,off)*step(0.,along)*exp(-along*.62);',
    '  c+=cone*L.z*vec3(1.,.84,.55)*.5;',
    '  c+=exp(-length(from)*(20.-9.*L.z))*(.16+.5*L.z+.35*night)*vec3(1.,.75,.4);',
    '  // Going under wipes a live waterline over the painting.',
    '  if(G.x>.001){',
    '    float line=1.12-G.x*1.3+.018*sin(p.x*9.+T*1.7)+.012*sin(p.x*21.-T*2.3);',
    '    float under=smoothstep(line,line+.004,p.y);',
    '    vec2 cover=aspect>ART.x/ART.y?vec2(1.,ART.x/ART.y/aspect):vec2(aspect*ART.y/ART.x,1.);',
    '    vec2 sway=vec2(sin(p.y*7.+T*.7),cos(p.x*6.+T*.6))*.0035;',
    '    vec2 duv=(p-.5)*cover*.97+.5+sway;',
    '    vec3 b=texture2D(B,duv).rgb;',
    '    float ray=noise(vec2((p.x-.5)/(p.y+.55)*9.+T*.1,T*.16));',
    '    b+=smoothstep(.5,.95,ray)*(1.-p.y)*.2*vec3(.5,.95,1.);',
    '    float net=1.-abs(noise(p*vec2(aspect,1.)*vec2(9.,30.)+T*.35)-.5)*2.;',
    '    b+=pow(net,7.)*smoothstep(.72,1.,p.y)*.14;',
    '    vec2 m=p*vec2(aspect,1.)*18.+vec2(sin(T*.2),T*.16),mi=floor(m);',
    '    b+=step(.86,hash(mi))*smoothstep(.09,0.,length(fract(m)-.5+(hash(mi+2.)-.5)*.6))*.34;',
    '    c=mix(c,b,under*step(.001,G.x));',
    '    c+=exp(-abs(p.y-line)*130.)*.6*step(G.x,.985);',
    '  }',
    '  c*=1.-G.z*.82;',
    '  vec2 k=p-.5;',
    '  c*=1.-dot(k,k)*.5;',
    '  gl_FragColor=vec4(c*G.w,G.w);',
    '}'
  ].join('\n');

  /* ---------- 状态（目标 Ns / 当前 ct，逐帧指数平滑） ---------- */

  var FIELDS = ['x', 'zoom', 'horizon', 'time', 'dive', 'speed', 'dim', 'beam', 'aimX', 'aimY'];

  /* 着色器中 time 语义（由原站 GLSL 核对）：
     0=如画黄昏（harbor.webp 原色） · 0.5=深夜（星空+灯塔灯亮） · 1=白天 */
  function dayTime() {
    var d = new Date();
    var h = d.getHours() + d.getMinutes() / 60;
    if (h >= 7 && h < 16) return 1;            // 白天
    if (h >= 16 && h < 19) return 1 - (h - 16) / 3;   // 白天 → 黄昏
    if (h >= 19 && h < 23) return (h - 19) / 8;       // 黄昏 → 入夜
    if (h >= 23 || h < 3) return 0.5;          // 深夜（星空氛围）
    return 0.5 + (h - 3) / 4 * 0.5;            // 破晓 → 白天
  }

  var Ns = { x: .22, zoom: 1.26, horizon: .36, time: dayTime(), dive: 0,
             speed: 0, dim: 0, beam: .55, aimX: .5, aimY: .4 };
  var ct = {};          // 当前值（渲染用）
  FIELDS.forEach(function (f) { ct[f] = Ns[f]; });

  var sweepOn = false;  // 灯塔自动巡航（目标）
  var sweep = 0;        // 巡航权重（平滑后，送 L.w）

  /* ---------- WebGL 资源 ---------- */

  var canvas = null, gl = null, uni = {};
  var texReady = 0;     // 就绪位：&1 海面图 · &2 深海图
  var vScale = 1;       // 自适应分辨率系数（性能降档用）
  var raf = 0, lastT = 0, seaT = 0, slow = 0;
  var reduced = false, hidden = false, ok = false;

  try { reduced = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  /* ---------- 尺寸与自适应降档 ---------- */

  function resize() {
    if (!gl) return;
    var scale = Math.min(window.devicePixelRatio || 1, 1.5) * vScale;
    var w = Math.max(2, Math.round(canvas.clientWidth * scale));
    var h = Math.max(2, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
  }

  /* ---------- 一帧：平滑 → 上传 uniforms → 绘制 ---------- */

  function tick(now) {
    raf = 0;
    var dt = Math.min(0.08, (now - lastT) / 1000); // 钳 80ms，后台回来不跳帧
    lastT = now;
    seaT += dt;

    var moving = false;
    FIELDS.forEach(function (f) {
      var d = Ns[f] - ct[f];
      if (Math.abs(d) > 1e-4) moving = true;
      var k = f === 'speed' ? 1.5 : f === 'dive' ? 2.6 : 2.1;
      ct[f] += d * (1 - Math.exp(-dt * k));
    });
    sweep += ((sweepOn ? 1 : 0) - sweep) * Math.min(1, dt * 2);

    resize();

    if (texReady & 1) { // 海面纹理就绪才绘制（否则保持 L0 静态兜底）
      gl.uniform2f(uni.R, canvas.width, canvas.height);
      gl.uniform1f(uni.T, seaT);
      gl.uniform1i(uni.A, 0);
      gl.uniform1i(uni.B, 1);
      gl.uniform4f(uni.C, ct.x, ct.zoom, ct.horizon, ct.time);
      gl.uniform4f(uni.G, (texReady & 2) ? ct.dive : 0, ct.speed, ct.dim, 1);
      gl.uniform4f(uni.L, ct.aimX, ct.aimY, ct.beam, sweep);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!canvas.dataset.ready) canvas.dataset.ready = 'true'; // 触发 CSS 淡入
    }

    /* 连续 24 帧超 31ms → 降分辨率 28%（下限 0.3），流畅后不回升（省电） */
    if (!reduced && dt > 0.031) slow++; else slow = Math.max(0, slow - 1);
    if (slow > 24 && vScale > 0.3) { vScale *= 0.72; slow = 0; resize(); }

    /* 循环条件：页面可见；reduced-motion 下收敛即停（省电），任何唤醒再续 */
    if (!hidden && (!reduced || moving)) raf = requestAnimationFrame(tick);
  }

  function wake() {
    if (!ok || raf) return;
    lastT = performance.now();
    raf = requestAnimationFrame(tick);
  }

  /* ---------- 纹理 ---------- */

  function makeTexture(unit, url, bit) {
    var tex = gl.createTexture();
    gl.activeTexture(unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    /* 1×1 占位：未就绪前采样不报警告 */
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE,
                  new Uint8Array([26, 42, 66]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    var img = new Image();
    img.onload = function () {
      gl.activeTexture(unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      texReady |= bit;
      wake();
    };
    img.src = url;
  }

  /* ---------- 初始化 ---------- */

  function init() {
    canvas = document.getElementById('sea-canvas');
    if (!canvas) return;
    try {
      gl = canvas.getContext('webgl', { alpha: false, depth: false, stencil: false });
    } catch (e) { gl = null; }
    if (!gl) { degrade(); return; }

    var vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, VERT);
    gl.compileShader(vs);
    var fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, FRAG);
    gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
      console.error('[Sea] 着色器编译失败：', gl.getShaderInfoLog(fs));
      degrade();
      return;
    }
    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.useProgram(prog);

    /* 全屏大三角形（3 顶点覆盖画布，省掉索引缓冲） */
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    ['R', 'T', 'A', 'B', 'C', 'G', 'L'].forEach(function (n) {
      uni[n] = gl.getUniformLocation(prog, n);
    });

    makeTexture(gl.TEXTURE0, 'assets/sea/harbor.webp', 1);
    makeTexture(gl.TEXTURE1, 'assets/sea/deep.webp', 2);

    /* 事件：窗口缩放 / 页面隐藏 / WebGL 上下文丢失 */
    window.addEventListener('resize', function () { resize(); wake(); });
    document.addEventListener('visibilitychange', function () {
      hidden = document.hidden;
      if (!hidden) wake(); // 唤醒时重置 lastT，dt 不爆发
    });
    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      ok = false;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      delete canvas.dataset.ready; // 撤回淡入 → 露出 L0 静态兜底
    });

    /* 指针 → 灯塔瞄准点（[0,1] 屏幕坐标，y 自顶向下） */
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('pointerdown', onPointer, { passive: true });

    ok = true;
    resize();
    wake();
  }

  function onPointer(e) {
    if (!ok) return;
    Ns.aimX = Math.min(1, Math.max(0, e.clientX / window.innerWidth));
    Ns.aimY = Math.min(1, Math.max(0, e.clientY / window.innerHeight));
    wake();
  }

  /* WebGL 不可用 / 编译失败：保持 L0 静态背景，所有 API 变为安全的空操作 */
  function degrade() {
    ok = false;
    gl = null;
    if (document.body) document.body.classList.add('sea-fail');
  }

  /* DOM 就绪后自启（脚本置于 body 末尾，此时元素已存在） */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  /* ---------- 对外 API ---------- */

  return {

    /** 设目标状态（部分字段即可）：x 相机 · zoom · horizon 水平线 · time 昼夜
        dive 下潜 · speed 海流 · dim 压暗 · beam 灯塔强度 · aimX/aimY 瞄准 · sweep 自动巡航
        immediate=true 时同步置当前值（首帧防开场乱动 / 断点恢复一次到位） */
    set: function (state, immediate) {
      if (!state) return;
      if (state.time === undefined) state.time = Ns.time;
      if ('sweep' in state) { sweepOn = !!state.sweep; delete state.sweep; }
      FIELDS.forEach(function (f) {
        if (state[f] !== undefined) {
          Ns[f] = state[f];
          if (immediate) ct[f] = state[f];
        }
      });
      wake();
    },

    /** 一次性海流冲刺：只抬当前 speed（上限 1.6），目标不动 → 自然衰减 */
    surge: function (amount) {
      if (!ok) return;
      ct.speed = Math.min(1.6, ct.speed + (amount === undefined ? 0.55 : amount));
      wake();
    },

    /** 一次性水线上涌（答错颠簸）：只抬当前 dive，目标不动 → 自动回落 */
    bumpDive: function (amount) {
      if (!ok) return;
      ct.dive = Math.min(0.9, ct.dive + (amount === undefined ? 0.22 : amount));
      wake();
    },

    /** 小船进度 0~1 → CSS 变量 --along（#boat 定位用）
        immediate=true 时跳过 CSS 过渡（断点续背直接落位） */
    along: function (p, immediate) {
      p = Math.min(1, Math.max(0, p || 0));
      var root = document.documentElement;
      if (immediate) root.classList.add('no-anim');
      root.style.setProperty('--along', p);
      if (immediate) {
        void root.offsetWidth;
        requestAnimationFrame(function () { root.classList.remove('no-anim'); });
      }
    },

    /** 外部暂停/恢复（visibilitychange 之外的场景预留） */
    paused: function (b) { hidden = !!b; if (!hidden) wake(); },

    /** 实时昼夜（供路由层组合状态用） */
    dayTime: dayTime,

    /** 船体一次性动效：pitch 船头点水 / shake 颠簸 */
    boatFx: function (name) {
      var b = document.getElementById('boat');
      if (!b) return;
      b.classList.remove(name);
      void b.offsetWidth; // 重置动画
      b.classList.add(name);
    }
  };
})();
