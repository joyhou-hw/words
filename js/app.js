/* ============================================================
   路由与页面装配（M1 版）
   hash 路由：#home 首页 · #quiz?v=jr|all 背诵页
   词库加载策略：默认只载初中版，选全量时动态注入 words-all.js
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
      wordsOf(version, function (list) { Quiz.start(list); });
    } else {
      viewQuiz.classList.add('hidden');
      viewHome.classList.remove('hidden');
    }
  }

  /* ---------- 事件绑定 ---------- */

  /* 首页版本卡片 → 进入对应词库的背诵页 */
  document.querySelectorAll('.ver-card').forEach(function (btn) {
    btn.addEventListener('click', function () {
      location.hash = '#quiz?v=' + btn.dataset.v;
    });
  });

  /* 退出按钮 → 回首页 */
  document.getElementById('btn-exit').addEventListener('click', function () {
    location.hash = '#home';
  });

  window.addEventListener('hashchange', route);

  /* 绑定背诵引擎的 DOM（固定节点，只绑一次） */
  Quiz.bind({
    stem: document.getElementById('stem-card'),
    opts: [document.getElementById('opt-0'), document.getElementById('opt-1')],
    count: document.getElementById('q-count'),
    acc: document.getElementById('q-acc')
  });

  route();
})();
