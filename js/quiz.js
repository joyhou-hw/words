/* ============================================================
   链式二选一背诵引擎（M2 版：接入调度与存储）
   核心规则：
   - 题 = 题干(某词的一种语言形式) + 两个选项(另一语言形式)
   - 【干扰项固定变成下一题的题干】，语言方向随之交替（英→中→英→…）
     · 选对：干扰项 = 未选中的选项，滑上去变新题干（公路逃亡感）
     · 选错：干扰项 = 被误选的选项，下一题立即换方向考这个被认错的词；
       原题干词不再原地换方向重考（杜绝同词视觉循环），交由插队重现
   - 判定：选中的选项与题干是同一个词 → 对；否则错

   M2 新增：
   - 队列供给：干扰项优先注入今日计划词（到期词+新词），
     出场即消耗，保证每日计划被背到、新词按序供给
   - 错词插队：答错的词（题干词 + 被误选的选项词）在 3~5 题后
     作为干扰项重现（下一题必作为题干重考），连错越多重现越近
   - 断点续背：每次推进后把队列与当前题现场写入 localStorage，
     重开页面恢复到原现场

   M3 新增（海景联动，docs/04-M3 §5）：
   - 答对 surge 冲刺 + 小船 pitch + --along 前进；答错 bumpDive 上涌 + shake
   - 错词插队词作题干时 q.deep=true → 整体下潜答题，答对浮回
   - 当日计划完成 → 靠岸 + 灯塔巡航庆祝 + 完成卡
   ============================================================ */

var Quiz = (function () {
  'use strict';

  var RECENT_MAX = 10;    // 随机干扰项去重窗口（近 10 题不重复）
  var FEEDBACK_MS = 800;  // 对/错反馈动画时长

  var words = [];         // 当前词库数组
  var byWord = {};        // w → 词对象（恢复现场/插队注入时查回）
  var byLetter = {};      // 首字母 → { 学段: [词] }（随机干扰项同段抽取）
  var recent = [];        // 近期出现过的词条对象（随机干扰去重）
  var version = 'jr';     // 当前词库版本（存储隔离键）
  var progress = null;    // 当前版本进度（Store 加载）
  var q = null;           // 当前题 { stem:{word,lang}, options:[{word,lang} × 2] }
  var stats = { answered: 0, correct: 0 }; // 本次会话统计（渲染用）
  var locked = false;
  var els = {};
  var deepNext = false;   // 下一题题干将来自错词插队重现（→ q.deep）
  var doneShown = false;  // 当日完成卡只弹一次

  /* ---------- 基础工具 ---------- */

  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  function otherLang(lang) { return lang === 'en' ? 'zh' : 'en'; }

  function text(node) { return node.lang === 'en' ? node.word.w : node.word.d; }

  /* HTML 转义：题干 innerHTML 渲染（音标/拆解）安全前置 */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function buildIndex(list) {
    byWord = {};
    byLetter = {};
    list.forEach(function (w) {
      byWord[w.w] = w;
      var c = (w.w.trim().charAt(0) || '?').toLowerCase();
      if (!byLetter[c]) byLetter[c] = {};
      if (!byLetter[c][w.s]) byLetter[c][w.s] = [];
      byLetter[c][w.s].push(w);
    });
  }

  function markRecent(word) {
    recent.push(word);
    if (recent.length > RECENT_MAX) recent.shift();
  }

  /* ---------- 随机干扰项（兜底：今日计划耗尽后继续游走用） ---------- */

  function randomDistractor(core) {
    var letter = (core.w.trim().charAt(0) || '?').toLowerCase();
    var pool = (byLetter[letter] && byLetter[letter][core.s]) || [];
    if (!pool.length) pool = words;
    var cands = pool.filter(function (w) {
      return w !== core && recent.indexOf(w) === -1;
    });
    if (!cands.length) cands = pool.filter(function (w) { return w !== core; });
    return pick(cands);
  }

  /* ---------- 错词插队（会话内调度） ---------- */

  /* 重现距离：连错越多越靠前（e=1 → 4 题，e≥2 → 3 题） */
  function wrongOffset(errStreak) { return Math.max(3, 5 - errStreak); }

  function enqueueWrong(w) {
    var list = progress.pool.wrong;
    for (var i = 0; i < list.length; i++) {
      if (list[i].w === w) return; // 已在插队队列，等它到期，不重复堆积
    }
    var e = (progress.words[w] && progress.words[w].e) || 1;
    list.push({ w: w, due: progress.pool.tick + wrongOffset(e) });
  }

  function removeFromWrong(w) {
    var list = progress.pool.wrong;
    for (var i = 0; i < list.length; i++) {
      if (list[i].w === w) { list.splice(i, 1); return; }
    }
  }

  /* ---------- 干扰项选取：插队错词 > 今日计划 > 随机兜底 ---------- */

  function pickWrongWord(core) {
    var pool = progress.pool;

    /* 1. 到期的插队错词：作为干扰项注入，下一题必然作为题干重考
          （该重考题标记 q.deep → 海景下潜进“错词深渊”） */
    for (var i = 0; i < pool.wrong.length; i++) {
      if (pool.wrong[i].due <= pool.tick + 1) {
        var item = pool.wrong.splice(i, 1)[0];
        var wrongObj = byWord[item.w];
        if (wrongObj) { deepNext = true; return wrongObj; }
      }
    }

    /* 2. 今日计划队列头：出场即消耗（新词按序供给 / 到期词浮现） */
    while (pool.queue.length) {
      var nextW = pool.queue.shift();
      progress.today.consumed++;
      var planObj = byWord[nextW];
      if (planObj && planObj !== core) return planObj;
    }

    /* 3. 计划耗尽：随机同首字母同学段，支持自由加练 */
    return randomDistractor(core);
  }

  /* ---------- 出题 ---------- */

  function buildQuestion(stemNode) {
    markRecent(stemNode.word);
    var lang = otherLang(stemNode.lang);
    var right = { word: stemNode.word, lang: lang };
    var wrongWord = pickWrongWord(stemNode.word);
    markRecent(wrongWord);
    var wrong = { word: wrongWord, lang: lang };
    /* 本题题干若来自上一次的错词插队重现 → 深渊重考 */
    var deep = deepNext;
    deepNext = false;
    return {
      stem: stemNode,
      options: Math.random() < 0.5 ? [right, wrong] : [wrong, right],
      deep: deep
    };
  }

  /* 断点续背：按持久化的现场重建当前题 */
  function restoreQuestion(head) {
    return {
      stem: { word: byWord[head.stem.w], lang: head.stem.lang },
      options: head.opts.map(function (o) {
        return { word: byWord[o.w], lang: o.lang };
      })
    };
  }

  /* ---------- 持久化 ---------- */

  function saveState() {
    progress.pool.head = q ? {
      stem: { w: q.stem.word.w, lang: q.stem.lang },
      opts: q.options.map(function (o) { return { w: o.word.w, lang: o.lang }; })
    } : null;
    Store.saveProgress(version, progress);
  }

  /* ---------- 渲染（DOM 节点复用，长会话不涨内存） ---------- */

  /* 题干渲染：英文题干 = 词 + 音标 + 三色拆解同卡展示（背诵时即时可读）；
     中文题干保持释义大字（保持原有视觉节奏） */
  function renderStem() {
    if (q.stem.lang !== 'en') {
      els.stem.classList.remove('stem-en');
      els.stem.textContent = text(q.stem);
      return;
    }
    var w = q.stem.word;
    els.stem.classList.add('stem-en');
    var html = '<div class="stem-word">' + esc(w.w) + '</div>';
    if (w.p) html += '<div class="stem-phon">' + esc(w.p) + '</div>';
    if (w.f) {
      html += '<div class="stem-mor">' + Detail.parse(w.f).map(function (p) {
        return '<span class="mor mor-' + p.kind + '">' + esc(p.morph) +
          (p.mean ? '<i class="mor-mean">' + esc(p.mean) + '</i>' : '') +
          '</span>';
      }).join('<span class="mor-plus">+</span>') + '</div>';
    }
    els.stem.innerHTML = html;
  }

  function render() {
    renderStem();
    for (var i = 0; i < 2; i++) {
      els.opts[i].textContent = text(q.options[i]);
      els.opts[i].classList.remove('right', 'wrong', 'slide-in-opt');
    }
    els.stem.classList.remove('slide-in-stem');

    els.count.textContent = '第 ' + (stats.answered + 1) + ' 题';
    els.acc.textContent = stats.answered
      ? '正确率 ' + Math.round(stats.correct / stats.answered * 100) + '%'
      : '';

    /* 今日计划进度：i/j + 进度条填充 */
    var t = progress.today;
    var shown = Math.min(t.consumed, t.planTotal || t.consumed);
    els.day.textContent = '今日 ' + shown + '/' + (t.planTotal || shown);
    els.dayFill.style.width =
      (t.planTotal ? Math.min(100, shown / t.planTotal * 100) : 100) + '%';

    void els.stem.offsetWidth;
    els.stem.classList.add('slide-in-stem');
    els.opts.forEach(function (el) { el.classList.add('slide-in-opt'); });

    /* ---- 海景联动（docs/04-M3 §5）---- */
    var ratio = t.planTotal ? Math.min(1, shown / t.planTotal) : 0;
    Sea.along(ratio);                    // 小船前进到今日进度
    Sea.set({ x: .3 + .3 * ratio });     // 镜头随之缓慢外海推进

    if (q.deep) {
      /* 深渊重考：整体下潜 + 水下滤镜（角标由 CSS 跟随 body.deep 显示） */
      Sea.set({ dive: .85, dim: .25 });
      document.body.classList.add('deep');
    } else if (document.body.classList.contains('deep')) {
      /* 防御：非深渊题渲染时确保浮回（正常路径已在答对时上浮） */
      Sea.set({ dive: 0, dim: 0 });
      document.body.classList.remove('deep');
    }

    /* 当日计划完成：靠岸 + 灯塔巡航庆祝 3s + 完成卡 emerge */
    if (t.planTotal > 0 && shown >= t.planTotal && !doneShown) {
      doneShown = true;
      Sea.set({ x: .6, zoom: 1.4, beam: 1, time: .1, sweep: true });
      setTimeout(function () { Sea.set({ sweep: false }); }, 3000);
      if (els.doneWrap) els.doneWrap.classList.remove('hidden');
    }
  }

  /* ---------- 判定与推进 ---------- */

  function choose(index) {
    if (locked || !q) return;
    locked = true;

    var chosen = q.options[index];
    var other = q.options[1 - index];
    var ok = chosen.word.w === q.stem.word.w;

    stats.answered++;
    if (ok) stats.correct++;
    progress.pool.tick++;

    /* 按天统计（M4 统计页/打卡数据源）：以“题”为口径 */
    var dStr = Store.nowDateStr();
    var h = progress.history[dStr] || (progress.history[dStr] = { a: 0, c: 0 });
    h.a++;
    if (ok) h.c++;

    /* 判定回调 → 调度器更新进度（间隔重复） */
    Scheduler.applyResult(progress, q.stem.word, ok);
    if (ok) {
      removeFromWrong(q.stem.word.w);       // 答对即验证过，出插队队列
    } else {
      /* 被误选的选项词：用户认错了它，同样记一次错误并插队重现 */
      Scheduler.applyResult(progress, chosen.word, false);
      enqueueWrong(q.stem.word.w);
      enqueueWrong(chosen.word.w);
    }

    /* 反馈：答对绿闪；答错红闪 + 正确项绿闪 */
    els.opts[index].classList.add(ok ? 'right' : 'wrong');
    if (!ok) els.opts[1 - index].classList.add('right');

    /* 答错且该词有拆解/彩蛋数据：反馈闪完后自动弹详情层（F4），
       帮助当场记住；弹层只盖在已推进的新题之上，关闭即继续，不打断流 */
    if (!ok) {
      var wrongStem = q.stem.word;
      setTimeout(function () {
        if (wrongStem.f || wrongStem.g || wrongStem.h) {
          Detail.show(wrongStem, progress.words[wrongStem.w]);
        }
      }, FEEDBACK_MS + 60);
    }

    /* 海景动效（docs/04-M3 §5-3/4/6）：答对冲刺前进；答错水线上涌颠簸；
       深渊题答对 → 浮回海面 + 冲刺出水 */
    if (ok) {
      if (q.deep) {
        Sea.set({ dive: 0, dim: 0 });
        Sea.surge(0.7);
        document.body.classList.remove('deep');
      } else {
        Sea.surge(0.55);
        Sea.boatFx('pitch');
      }
    } else {
      Sea.bumpDive(0.22);
      Sea.set({ dim: 0.15 });
      setTimeout(function () { Sea.set({ dim: 0 }); }, 260);
      Sea.boatFx('shake');
    }

    /* 0.8s 后链式推进：干扰项（与题干不同的词）固定成为下一题题干
       - 选对：干扰项 = 未选中的选项（与原规则一致）
       - 选错：干扰项 = 被误选的选项，下一题立即换方向重考被认错的词
       干扰项与题干定义上就是不同的词，链条每题必前进一个新词，
       同词连续出现（视觉循环）在结构上不可能发生；
       推进后保存现场（断点续背） */
    setTimeout(function () {
      q = buildQuestion(ok ? other : chosen);
      render();
      locked = false;
      saveState();
    }, FEEDBACK_MS);
  }

  /* ---------- 计划 ---------- */

  /* 排一轮新计划（新的一天 / 再来一轮共用）：
     到期词在前 + 新词在后，生成第一题；词库耗尽时随机抽词纯复习 */
  function planFresh(dailyNew) {
    var plan = Scheduler.planToday(progress, words, dailyNew);
    if (!plan.length) {
      plan = words.slice().sort(function () { return Math.random() - 0.5; })
        .slice(0, dailyNew).map(function (o) { return o.w; });
    }
    progress.pool.queue = plan;
    progress.pool.wrong = [];  // 插队是会话内的，跨天/跨轮由 due 体系接管
    progress.pool.tick = 0;
    progress.today = { date: Store.nowDateStr(), planTotal: plan.length, consumed: 0 };

    var firstW = plan.shift();
    progress.today.consumed++;
    var firstWord = byWord[firstW] || pick(words);
    q = buildQuestion({ word: firstWord, lang: 'en' });
  }

  /* ---------- 对外接口 ---------- */

  return {
    bind: function (domRefs) {
      els = domRefs;
      els.opts.forEach(function (el, i) {
        el.addEventListener('click', function () { choose(i); });
      });
      /* 点题干卡查看当前词详情（F4 主动入口） */
      els.stem.addEventListener('click', function () {
        if (q) Detail.show(q.stem.word, progress.words[q.stem.word.w]);
      });
    },

    /* 开始会话：list=词库数组，ver='p13'|'p46'|'jr'|'sn'（进度按关卡隔离）
       - 新的一天或无现场：生成今日计划（到期词+新词），从计划头开始
       - 当天已有现场：直接恢复到上次中断的那道题 */
    start: function (list, ver) {
      words = list;
      version = ver;
      recent = [];
      stats = { answered: 0, correct: 0 };
      deepNext = false;
      doneShown = false;
      buildIndex(list);
      progress = Store.loadProgress(ver);
      if (els.doneWrap) els.doneWrap.classList.add('hidden');

      var today = Store.nowDateStr();
      var needPlan = progress.today.date !== today || !progress.pool.head;
      if (!needPlan) {
        /* 断点续背：恢复队列与当前题现场 */
        q = restoreQuestion(progress.pool.head);
        /* 现场完整性检查：词查不回（异常数据）时回退重新规划 */
        if (!q.stem.word || !q.options[0].word || !q.options[1].word) needPlan = true;
      }

      if (needPlan) {
        planFresh(Store.loadSettings().dailyNew);
      }
      /* 今日已完成过计划：正常弹完成卡（提供「再来一轮」入口） */
      render();
      saveState();
    },

    /* 再来一轮：按当前难度（每日词量）重排一轮计划，小船归零重新出航
       - 仍到期的错词 + 后续新词，与「新的一天」同一套规划逻辑 */
    restart: function () {
      if (!words.length) return;
      recent = [];
      stats = { answered: 0, correct: 0 };
      deepNext = false;
      doneShown = false;
      document.body.classList.remove('deep');
      Sea.set({ dive: 0, dim: 0 });
      progress = Store.loadProgress(version);
      planFresh(Store.loadSettings().dailyNew);
      if (els.doneWrap) els.doneWrap.classList.add('hidden');
      render();
      saveState();
    }
  };
})();
