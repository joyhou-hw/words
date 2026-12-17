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
    el.textContent = learned
      ? '已学 ' + learned + ' 词 · 今日到期 ' + due + ' 词'
      : '尚未开始';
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
      wordsOf(version, function (list) { Quiz.start(list, version); });
    } else {
      viewQuiz.classList.add('hidden');
      viewHome.classList.remove('hidden');
      refreshOverviews(); // 从背诵页返回时刷新概览
    }
  }

  /* ---------- 事件绑定 ---------- */

  document.querySelectorAll('.ver-card').forEach(function (btn) {
    btn.addEventListener('click', function () {
      location.hash = '#quiz?v=' + btn.dataset.v;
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
    dayFill: document.getElementById('day-fill')
  });

  refreshOverviews();
  route();
})();
