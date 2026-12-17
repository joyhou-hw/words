/* ============================================================
   链式二选一背诵引擎（M1 版）
   核心规则：
   - 题 = 题干(某词的一种语言形式) + 两个选项(另一语言形式)
     英→中：题干显示英文单词，选项显示中文释义
     中→英：题干显示中文释义，选项显示英文单词
   - 用户点击选项后，【未被选中的那个选项】变成下一题的题干，
     语言方向随之交替（英→中→英→…），形成连续不断的链条
   - 判定：选中的选项与题干是同一个词 → 对；否则错
   - 干扰项：与核心词同首字母、同学段，且近期 10 题未出现过
   ============================================================ */

var Quiz = (function () {
  'use strict';

  var RECENT_MAX = 10;    // 干扰项去重窗口（近 10 题内不重复出现）
  var FEEDBACK_MS = 800;  // 对/错反馈动画时长

  var words = [];         // 当前词库（已按版本选择）
  var byLetter = {};      // 索引：首字母 → { 初中:[], 高中:[] }
  var recent = [];        // 近期出现过的词条对象（题干词 + 干扰词）
  var q = null;           // 当前题 { stem:{word,lang}, options:[{word,lang} × 2] }
  var stats = { answered: 0, correct: 0 };
  var locked = false;     // 反馈动画期间锁定，防止连点跳题
  var els = {};           // DOM 引用（由 app.js 注入）

  /* ---------- 工具 ---------- */

  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  function otherLang(lang) { return lang === 'en' ? 'zh' : 'en'; }

  /* 节点显示文本：en 显示单词，zh 显示释义 */
  function text(node) { return node.lang === 'en' ? node.word.w : node.word.d; }

  /* 构建 首字母 → 学段 → 词数组 的索引，加速干扰项筛选 */
  function buildIndex(list) {
    byLetter = {};
    list.forEach(function (w) {
      var c = (w.w.trim().charAt(0) || '?').toLowerCase();
      if (!byLetter[c]) byLetter[c] = { '初中': [], '高中': [] };
      byLetter[c][w.s].push(w);
    });
  }

  function markRecent(word) {
    recent.push(word);
    if (recent.length > RECENT_MAX) recent.shift();
  }

  /* ---------- 干扰项生成：同首字母 + 同学段 + 近期去重 ---------- */

  function distractorFor(core) {
    var letter = (core.w.trim().charAt(0) || '?').toLowerCase();
    var pool = (byLetter[letter] && byLetter[letter][core.s]) || [];
    if (!pool.length) pool = words;                 // 兜底 1：该首字母无池 → 全词库
    var cands = pool.filter(function (w) {
      return w !== core && recent.indexOf(w) === -1;
    });
    if (!cands.length) {                             // 兜底 2：池子被近期用尽 → 放宽去重
      cands = pool.filter(function (w) { return w !== core; });
    }
    return pick(cands);
  }

  /* ---------- 出题 ---------- */

  /* 由题干节点生成一对选项（正确项 + 干扰项，位置随机） */
  function buildQuestion(stemNode) {
    markRecent(stemNode.word);
    var lang = otherLang(stemNode.lang);
    var right = { word: stemNode.word, lang: lang };
    var wrongWord = distractorFor(stemNode.word);
    markRecent(wrongWord);
    var wrong = { word: wrongWord, lang: lang };
    return {
      stem: stemNode,
      options: Math.random() < 0.5 ? [right, wrong] : [wrong, right]
    };
  }

  /* ---------- 渲染（DOM 节点复用，长会话不涨内存） ---------- */

  function render() {
    els.stem.textContent = text(q.stem);
    for (var i = 0; i < 2; i++) {
      els.opts[i].textContent = text(q.options[i]);
      els.opts[i].classList.remove('right', 'wrong', 'slide-in-opt');
    }
    els.stem.classList.remove('slide-in-stem');
    els.count.textContent = '第 ' + (stats.answered + 1) + ' 题';
    els.acc.textContent = stats.answered
      ? '正确率 ' + Math.round(stats.correct / stats.answered * 100) + '%'
      : '';

    /* 通过强制回流重触发 CSS 入场动画（上一题选项滑上来变新题干） */
    void els.stem.offsetWidth;
    els.stem.classList.add('slide-in-stem');
    els.opts.forEach(function (el) { el.classList.add('slide-in-opt'); });
  }

  /* ---------- 判定与推进 ---------- */

  function choose(index) {
    if (locked || !q) return;
    locked = true;

    var chosen = q.options[index];
    var other = q.options[1 - index];       /* 未被选中的选项 → 下一题题干 */
    var ok = chosen.word.w === q.stem.word.w;

    stats.answered++;
    if (ok) stats.correct++;

    /* 反馈：答对绿闪；答错红闪 + 正确项绿闪 */
    els.opts[index].classList.add(ok ? 'right' : 'wrong');
    if (!ok) els.opts[1 - index].classList.add('right');

    /* 0.8s 后链式推进，流程不中断 */
    setTimeout(function () {
      q = buildQuestion(other);
      render();
      locked = false;
    }, FEEDBACK_MS);
  }

  /* ---------- 对外接口 ---------- */

  return {
    /* 绑定 DOM（app.js 启动时调用一次） */
    bind: function (domRefs) {
      els = domRefs;
      els.opts.forEach(function (el, i) {
        el.addEventListener('click', function () { choose(i); });
      });
    },

    /* 开始一轮新会话：传入词库数组（已按版本过滤） */
    start: function (list) {
      words = list;
      recent = [];
      stats = { answered: 0, correct: 0 };
      buildIndex(list);
      /* 首题从词库随机取词，从英→中方向开始 */
      q = buildQuestion({ word: pick(words), lang: 'en' });
      render();
      locked = false;
    }
  };
})();
