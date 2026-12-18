/* ============================================================
   路由与页面装配（M2 版）
   hash 路由：#home 首页 · #quiz?v=jr|all 背诵页
   - 词库加载策略：默认只载初中版，选全量时动态注入 words-all.js
   - 首页显示各版本学习概览（来自 localStorage 进度）
   ============================================================ */

(function () {
  'use strict';

  var viewHome = document.getElementById('view-home');
  var viewQuiz = document.getElementById('view-quiz');

  /* ---------- 词库版本 ---------- */

  function wordsOf(version, callback) {
    if (version === 'jr') {
      callback(window.WORDS_J.slice());
      return;
    }
    /* 全量版：首次进入时动态注入词库脚本，之后复用缓存 */
    if (window.WORDS_A) {
      callback(window.WORDS_A.slice());
      return;
    }
    var s = document.createElement('script');
    s.src = 'data/words-all.js';
    s.onload = function () { callback(window.WORDS_A ? window.WORDS_A.slice() : []); };
    document.head.appendChild(s);
  }

  /* ---------- 首页概览：已学词数 + 今日到期词数 ---------- */

  /* 概览数字滚动累加（首次/有增长时，~0.5s） */
  function countUp(el, learned, due) {
    var from = parseInt(el.dataset.n, 10) || 0;
    if (from >= learned) { // 无增长（如返回刷新）直接落定，不重播
      el.dataset.n = learned;
      el.textContent = '已学 ' + learned + ' 词 · 今日到期 ' + due + ' 词';
      return;
    }
    var t0 = performance.now();
    (function step(now) {
      var p = Math.min(1, (now - t0) / 500);
      var v = Math.round(from + (learned - from) * (1 - Math.pow(1 - p, 3)));
      el.textContent = '已学 ' + v + ' 词 · 今日到期 ' + due + ' 词';
      if (p < 1) requestAnimationFrame(step);
      else el.dataset.n = learned;
    })(t0);
  }

  function updateOverview(version) {
    var el = document.getElementById('overview-' + version);
    if (!el) return;
    var p = Store.loadProgress(version);
    var today = Store.nowDateStr();
    var learned = 0, due = 0;
    for (var w in p.words) {
      learned++;
      if (p.words[w].due && p.words[w].due <= today) due++;
    }
    if (!learned) { el.textContent = '尚未开始'; el.dataset.n = 0; return; }
    countUp(el, learned, due);
  }

  function refreshOverviews() {
    updateOverview('jr');
    updateOverview('all');
  }

  /* ---------- 路由 ---------- */

  function currentRoute() {
    var h = location.hash.replace(/^#/, '') || 'home';
    var parts = h.split('?');
    return { name: parts[0], params: parseQuery(parts[1] || '') };
  }

  function parseQuery(str) {
    var out = {};
    str.split('&').forEach(function (kv) {
      if (!kv) return;
      var p = kv.split('=');
      out[p[0]] = decodeURIComponent(p[1] || '');
    });
    return out;
  }

  function route() {
    var r = currentRoute();
    if (r.name === 'quiz') {
      var version = r.params.v === 'all' ? 'all' : 'jr';
      viewHome.classList.add('hidden');
      viewQuiz.classList.remove('hidden');
      seaToQuiz(version);
      wordsOf(version, function (list) { Quiz.start(list, version); });
    } else {
      viewQuiz.classList.add('hidden');
      viewHome.classList.remove('hidden');
      seaToHome();
      refreshOverviews(); // 从背诵页返回时刷新概览
    }
  }

  /* ---------- 海景状态（详见 docs/04-M3 §5 映射表） ---------- */

  var firstRoute = true; // 首帧 immediate，防止开场乱动

  /* 进背诵：镜头下压贴近海面 + 冲刺出发；小船按今日进度落位（断点续背不播动画） */
  function seaToQuiz(version) {
    Sea.set({
      x: .3,
      zoom: window.innerWidth < 760 ? 1.12 : 1.1,
      horizon: .2,
      dive: 0, dim: 0, beam: .4,
      time: Sea.dayTime(), sweep: false
    }, firstRoute);
    if (!firstRoute) Sea.surge(1.2);
    firstRoute = false;
    var t = Store.loadProgress(version).today;
    Sea.along(t.planTotal ? Math.min(1, t.consumed / t.planTotal) : 0, true);
    var boat = document.getElementById('boat');
    boat.classList.remove('return');
  }

  /* 返回首页：归航 1.6s 回港停泊 */
  function seaToHome() {
    document.body.classList.remove('deep'); // 兜底：退出时清掉深渊滤镜
    Sea.set({
      x: .22,
      zoom: window.innerWidth < 760 ? 1.12 : 1.26,
      horizon: window.innerHeight < 530 ? .3 : .36,
      dive: 0, dim: 0, beam: .55,
      time: Sea.dayTime(), sweep: false
    }, firstRoute);
    firstRoute = false;
    Sea.along(0);
    var boat = document.getElementById('boat');
    boat.classList.add('return');
    setTimeout(function () { boat.classList.remove('return'); }, 1700);
  }

  /* ---------- 事件绑定 ---------- */

  document.querySelectorAll('.ver-card').forEach(function (btn) {
    btn.addEventListener('click', function () {
      location.hash = '#quiz?v=' + btn.dataset.v;
    });
    /* 卡片悬停：灯塔光束增强致意（离开即还原） */
    btn.addEventListener('pointerenter', function () {
      Sea.set({ beam: .85, sweep: false });
    });
    btn.addEventListener('pointerleave', function () {
      Sea.set({ beam: .55 });
    });
  });

  document.getElementById('btn-exit').addEventListener('click', function () {
    location.hash = '#home';
  });

  window.addEventListener('hashchange', route);

  /* 绑定背诵引擎的 DOM（固定节点，只绑一次） */
  Quiz.bind({
    stem: document.getElementById('stem-card'),
    opts: [document.getElementById('opt-0'), document.getElementById('opt-1')],
    count: document.getElementById('q-count'),
    acc: document.getElementById('q-acc'),
    day: document.getElementById('day-text'),
    dayFill: document.getElementById('day-fill'),
    doneWrap: document.getElementById('done-wrap')
  });

  /* 完成卡「继续加练」：收卡，海面回到航行态（镜头留在外海继续游弋） */
  document.getElementById('btn-done-continue').addEventListener('click', function () {
    document.getElementById('done-wrap').classList.add('hidden');
    Sea.set({ zoom: 1.1, horizon: .2, beam: .4, time: Sea.dayTime() });
  });

  /* 完成卡「再来一轮」：按当前难度重排计划，小船归零重新出航 */
  document.getElementById('btn-done-again').addEventListener('click', function () {
    Quiz.restart();
    Sea.set({
      x: .3,
      zoom: window.innerWidth < 760 ? 1.12 : 1.1,
      horizon: .2, beam: .4,
      time: Sea.dayTime(), sweep: false
    });
    Sea.surge(1.2);
  });

  /* ---------- 每日词量（难度）：简单 20 / 困难 50 ---------- */

  var diffChips = document.querySelectorAll('.diff-chip');

  function refreshDiff() {
    var n = Store.loadSettings().dailyNew;
    diffChips.forEach(function (c) {
      c.classList.toggle('selected', parseInt(c.dataset.n, 10) === n);
    });
  }

  diffChips.forEach(function (c) {
    c.addEventListener('click', function () {
      var s = Store.loadSettings();
      s.dailyNew = parseInt(c.dataset.n, 10);
      Store.saveSettings(s);
      refreshDiff();
    });
  });

  refreshDiff(); // 打开时按已存设置点亮对应档位

  refreshOverviews();
  route();
})();
