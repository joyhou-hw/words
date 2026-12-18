/* ============================================================
   统计页（M4 · F7）
   - KPI：累计已学词数 / 累计答题 / 总正确率 / 连续打卡
   - 30 天正确率折线：canvas 2D 手绘（零库），无数据天留空档
   - 航行等级：已学词数驱动的称号进阶（适配海景主题，
     替代需求文档的街景主题解锁进度）
   - 数据合并四关卡（入门/简单/中等/困难，已学词按词去重）
   ============================================================ */

var Stats = (function () {
  'use strict';

  var LINE_DAYS = 30;    // 折线观察窗口
  var LINE_H = 190;      // 折线画布高（px，宽随容器）

  /* 航行等级：已学词数 → 称号 */
  var RANKS = [
    { n: 0, name: '港湾学徒', desc: '从码头启程' },
    { n: 100, name: '近海水手', desc: '熟悉了这片海' },
    { n: 500, name: '远洋舵手', desc: '敢往深处去了' },
    { n: 1500, name: '跨洋船长', desc: '风暴里也不眨眼' },
    { n: 3000, name: '七海传说', desc: '单词的大海已被你走遍' }
  ];

  var els = {};

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function dateStr(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  /* ---------- 数据聚合（合并四关卡 + 旧版全量，已学词按词去重） ---------- */

  function collect() {
    var hist = {};   // 按天 { a, c }
    var recs = {};   // 词 → 合并记录（同词多关卡只计一次，出现/答对累加）
    ['p13', 'p46', 'jr', 'sn', 'all'].forEach(function (v) {
      var p = Store.loadProgress(v);
      for (var w in p.words) {
        var r = p.words[w];
        if (!recs[w]) recs[w] = { s: 0, c: 0, e: 0 };
        recs[w].s += r.s || 0;
        recs[w].c += r.c || 0;
        if (r.e > recs[w].e) recs[w].e = r.e;
      }
      var h = p.history || {};
      for (var d in h) {
        if (!hist[d]) hist[d] = { a: 0, c: 0 };
        hist[d].a += h[d].a || 0;
        hist[d].c += h[d].c || 0;
      }
    });
    var learned = 0, wrongCount = 0;
    for (var w in recs) {
      learned++;
      if (Exporter.isWrong(recs[w])) wrongCount++;
    }
    return { hist: hist, learned: learned, wrongCount: wrongCount };
  }

  /* 连续打卡：今天没背不打断（从昨天起算），否则从今天往前数连续天 */
  function streakDays(hist) {
    var days = 0;
    var d = new Date();
    if (!hist[dateStr(d)]) d.setDate(d.getDate() - 1);
    while (hist[dateStr(d)]) { days++; d.setDate(d.getDate() - 1); }
    return days;
  }

  /* ---------- 30 天正确率折线（canvas 2D 手绘） ---------- */

  function drawLine(canvas, hist) {
    var dpr = window.devicePixelRatio || 1;
    var w = canvas.clientWidth || 320;
    var h = LINE_H;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    var ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    /* 日期序列（近 30 天，含今天） */
    var days = [];
    var d = new Date();
    d.setDate(d.getDate() - (LINE_DAYS - 1));
    for (var i = 0; i < LINE_DAYS; i++) { days.push(dateStr(d)); d.setDate(d.getDate() + 1); }

    var padL = 30, padR = 8, padT = 12, padB = 20;   // 留出坐标标签空间
    var iw = w - padL - padR, ih = h - padT - padB;
    var x = function (i) { return padL + iw * i / (LINE_DAYS - 1); };
    var y = function (rate) { return padT + ih * (1 - rate); };  // rate 0~1

    /* 网格横线：0/50/100%（含刻度） */
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.fillStyle = 'rgba(232,236,244,0.45)';
    ctx.font = '10px sans-serif';
    ctx.lineWidth = 1;
    [0, 0.25, 0.5, 0.75, 1].forEach(function (r) {
      var yy = Math.round(y(r)) + 0.5;
      ctx.beginPath(); ctx.moveTo(padL, yy); ctx.lineTo(w - padR, yy); ctx.stroke();
      ctx.fillText(Math.round(r * 100) + '%', 2, yy + 3);
    });

    /* x 轴日期标签：首/中/尾三个 */
    ctx.textAlign = 'center';
    [0, Math.floor(LINE_DAYS / 2), LINE_DAYS - 1].forEach(function (i) {
      ctx.fillText(days[i].slice(5), x(i), h - 5);
    });
    ctx.textAlign = 'left';

    /* 有数据的天 → 数据点；连续段连线（无数据天断开留空） */
    var pts = days.map(function (ds, i) {
      var h1 = hist[ds];
      return h1 && h1.a > 0 ? { i: i, rate: Math.max(0, Math.min(1, h1.c / h1.a)) } : null;
    });

    ctx.strokeStyle = '#5ba8ff';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    var seg = [];
    function strokeSeg() {
      if (seg.length < 2) { seg = []; return; }  // 孤立点不连线，仅画点
      ctx.beginPath();
      seg.forEach(function (p, k) {
        if (k) ctx.lineTo(x(p.i), y(p.rate)); else ctx.moveTo(x(p.i), y(p.rate));
      });
      ctx.stroke();
      seg = [];
    }
    for (var k = 0; k < pts.length; k++) {
      if (pts[k]) seg.push(pts[k]);
      else strokeSeg();
    }
    strokeSeg();

    ctx.fillStyle = '#5ba8ff';
    pts.forEach(function (p) {
      if (!p) return;
      ctx.beginPath();
      ctx.arc(x(p.i), y(p.rate), 2.5, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  /* ---------- 渲染整页（路由进入时调用；此页无持久状态） ---------- */

  function render() {
    if (!els.kpiLearned || !els.line) return;
    var data = collect();
    var hist = data.hist;

    /* KPI */
    var a = 0, c = 0;
    for (var d in hist) { a += hist[d].a; c += hist[d].c; }
    els.kpiLearned.textContent = data.learned;
    els.kpiAnswered.textContent = a;
    els.kpiAcc.textContent = a ? Math.round(c / a * 100) + '%' : '—';
    els.kpiStreak.textContent = streakDays(hist) + ' 天';

    /* 航行等级（已学词数） */
    var rank = RANKS[0], next = null;
    for (var i = 0; i < RANKS.length; i++) {
      if (data.learned >= RANKS[i].n) rank = RANKS[i];
      else { next = RANKS[i]; break; }
    }
    els.rankName.textContent = rank.name;
    els.rankDesc.textContent = rank.desc;
    if (next) {
      var span = next.n - rank.n;
      var cur = data.learned - rank.n;
      els.rankNext.textContent = '距离「' + next.name + '」还差 ' + (next.n - data.learned) + ' 词';
      els.rankFill.style.width = Math.min(100, Math.round(cur / span * 100)) + '%';
    } else {
      els.rankNext.textContent = '已到最高等级';
      els.rankFill.style.width = '100%';
    }

    /* 30 天折线（view 可见后再画，canvas 才有宽度） */
    requestAnimationFrame(function () { drawLine(els.line, hist); });
  }

  return {
    bind: function (domRefs) { els = domRefs; },
    render: render,
    RANKS: RANKS
  };
})();
