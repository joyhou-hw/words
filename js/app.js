/* ============================================================
   路由与页面装配（M6 版：四关卡 + 题干富展示）
   hash 路由：#home · #quiz?v=p13|p46|jr|sn · #stats · #wrong · #settings
   - 关卡：入门（小学1-3）/ 简单（小学4-6）/ 中等（初中）/ 困难（高中）
   - 词库加载：小学两库 + 初中随首屏载入；高中进入时动态注入 words-all.js 过滤
   - 设置页：四档每日词量 + JSON 备份导出/导入 + 清除数据
   - M3 海景状态随路由切换（详见 docs/04-M3 §5 映射表）
   ============================================================ */

(function () {
  'use strict';

  var viewHome = document.getElementById('view-home');
  var viewQuiz = document.getElementById('view-quiz');
  var viewStats = document.getElementById('view-stats');
  var viewWrong = document.getElementById('view-wrong');
  var viewSettings = document.getElementById('view-settings');

  /* ---------- 轻提示 toast（导入/清除等操作的反馈） ---------- */

  var toastTimer = null;

  function toast(msg) {
    var el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  /* ---------- 词库关卡（四档：入门/简单/中等/困难） ---------- */

  var VERSIONS = ['p13', 'p46', 'jr', 'sn'];

  /* 困难（高中）：从全量库过滤高中词（与初中零重复） */
  function seniorList() {
    return window.WORDS_A
      ? window.WORDS_A.filter(function (w) { return w.s === '高中'; })
      : [];
  }

  function wordsOf(version, callback) {
    if (version === 'p13') { callback(window.WORDS_P13.slice()); return; }
    if (version === 'p46') { callback(window.WORDS_P46.slice()); return; }
    if (version === 'jr') { callback(window.WORDS_J.slice()); return; }
    /* 困难（高中）：首次进入时动态注入全量词库后过滤，之后复用缓存 */
    if (window.WORDS_A) {
      callback(seniorList());
      return;
    }
    var s = document.createElement('script');
    s.src = 'data/words-all.js';
    s.onload = function () { callback(seniorList()); };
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
    VERSIONS.forEach(updateOverview);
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

  var VIEWS = {
    home: viewHome, quiz: viewQuiz, stats: viewStats,
    wrong: viewWrong, settings: viewSettings
  };

  function route() {
    var r = currentRoute();
    var target = VIEWS[r.name] || viewHome;
    for (var k in VIEWS) {
      VIEWS[k].classList.toggle('hidden', VIEWS[k] !== target);
    }

    if (r.name === 'quiz') {
      var version = VERSIONS.indexOf(r.params.v) > -1 ? r.params.v : 'jr';
      seaToQuiz(version);
      wordsOf(version, function (list) { Quiz.start(list, version); });
      return;
    }

    /* 非背诵页 = 回港停泊（镜头与小船归位） */
    seaToHome();
    if (r.name === 'stats') Stats.render();
    else if (r.name === 'wrong') Wrong.render();
    else if (r.name === 'settings') refreshSetChips();
    else refreshOverviews(); // 从背诵页返回时刷新概览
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

  /* 返回首页/港口页：归航 1.6s 回港停泊 */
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

  /* 各页返回按钮统一回首页 */
  ['btn-exit', 'btn-stats-exit', 'btn-wrong-exit', 'btn-set-exit'].forEach(function (id) {
    document.getElementById(id).addEventListener('click', function () {
      location.hash = '#home';
    });
  });

  window.addEventListener('hashchange', route);

  /* ---------- 模块装配 ---------- */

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

  /* 单词详情弹层（背诵页 + 错词本共用） */
  Detail.bind({
    wrap: document.getElementById('detail-wrap'),
    word: document.getElementById('dt-word'),
    phon: document.getElementById('dt-phon'),
    badge: document.getElementById('dt-badge'),
    f: document.getElementById('dt-f'),
    fSec: document.getElementById('dt-f-sec'),
    legend: document.getElementById('dt-legend'),
    g: document.getElementById('dt-g'),
    gSec: document.getElementById('dt-g-sec'),
    h: document.getElementById('dt-h'),
    hSec: document.getElementById('dt-h-sec'),
    close: document.getElementById('detail-close'),
    cont: document.getElementById('dt-continue')
  });

  /* 统计页 */
  Stats.bind({
    kpiLearned: document.getElementById('kpi-learned'),
    kpiAnswered: document.getElementById('kpi-answered'),
    kpiAcc: document.getElementById('kpi-acc'),
    kpiStreak: document.getElementById('kpi-streak'),
    rankName: document.getElementById('rank-name'),
    rankDesc: document.getElementById('rank-desc'),
    rankNext: document.getElementById('rank-next'),
    rankFill: document.getElementById('rank-fill'),
    line: document.getElementById('stats-line')
  });

  /* 错词本（注入词库获取器，处理高中库懒加载） */
  Wrong.bind({
    tabs: document.querySelectorAll('.wtab'),
    sortSel: document.getElementById('wrong-sort'),
    csv: document.getElementById('btn-wrong-csv'),
    list: document.getElementById('wrong-list'),
    empty: document.getElementById('wrong-empty')
  }, wordsOf);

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

  /* ---------- 每日词量：首页快捷四档 ---------- */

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

  /* ---------- 设置页 ---------- */

  var setChips = document.querySelectorAll('#daily-chips .set-chip');

  function refreshSetChips() {
    var n = Store.loadSettings().dailyNew;
    setChips.forEach(function (c) {
      c.classList.toggle('selected', parseInt(c.dataset.n, 10) === n);
    });
  }

  setChips.forEach(function (c) {
    c.addEventListener('click', function () {
      var s = Store.loadSettings();
      s.dailyNew = parseInt(c.dataset.n, 10);
      Store.saveSettings(s);
      refreshSetChips();
      refreshDiff(); // 首页快捷档同步点亮
    });
  });

  /* JSON 导出：全量进度 + 设置打包下载 */
  document.getElementById('btn-export-json').addEventListener('click', function () {
    Exporter.exportJSON();
    toast('备份文件已开始下载');
  });

  /* JSON 导入：选文件 → 校验写回 → 刷新生效 */
  var importFile = document.getElementById('import-file');

  document.getElementById('btn-import-json').addEventListener('click', function () {
    importFile.value = ''; // 允许连续导入同一文件
    importFile.click();
  });

  importFile.addEventListener('change', function () {
    var file = importFile.files && importFile.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var n = Exporter.importJSON(reader.result);
        if (n <= 0) { toast('这不是有效的单词跑酷备份文件'); return; }
        toast('已恢复 ' + n + ' 项数据，正在刷新…');
        setTimeout(function () { location.reload(); }, 900);
      } catch (e) {
        toast('导入失败：' + (e && e.message ? e.message : '文件格式不正确'));
      }
    };
    reader.readAsText(file, 'utf-8');
  });

  /* 清除数据：二次确认后清空本机全部数据 */
  document.getElementById('btn-clear-data').addEventListener('click', function () {
    if (!window.confirm('确定清除全部学习数据？\n各关卡进度与设置都会被删除，且不可恢复。')) return;
    Exporter.clearAll();
    toast('数据已清除，正在刷新…');
    setTimeout(function () { location.reload(); }, 900);
  });

  /* ---------- 启动 ---------- */

  refreshDiff(); // 打开时按已存设置点亮对应档位
  refreshOverviews();
  route();
})();
