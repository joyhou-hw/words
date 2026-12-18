/* ============================================================
   错词本页（M4 · F6）
   - 关卡 tab（入门/简单/中等/困难，进度按关卡隔离）
   - 排序：错误最多 / 正确率最低 / 字母序
   - 点词 → 详情弹层（同背诵页）
   - 一键导出 CSV（UTF-8 BOM，Excel 中文不乱码）
   ============================================================ */

var Wrong = (function () {
  'use strict';

  var els = {};
  var state = { version: 'jr', sort: 'errs' };
  var getWords = null;    // 词库获取器（app.js 注入，处理高中库懒加载）
  var cache = {};         // 版本 → 词库（点词详情 / CSV 导出复用）

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- 收集 + 排序 ---------- */

  function collect(list) {
    var p = Store.loadProgress(state.version);
    var byWord = {};
    list.forEach(function (w) { byWord[w.w] = w; });

    var rows = [];
    for (var w in p.words) {
      var rec = p.words[w];
      if (!Exporter.isWrong(rec)) continue;
      var obj = byWord[w];
      if (!obj) continue;                                  // 词库查不到（异常数据）跳过
      rows.push({
        w: w, obj: obj, rec: rec,
        errs: rec.s - rec.c,
        acc: Math.round(rec.c / rec.s * 100)
      });
    }

    if (state.sort === 'errs') {
      rows.sort(function (a, b) { return b.errs - a.errs || (a.w < b.w ? -1 : 1); });
    } else if (state.sort === 'acc') {
      rows.sort(function (a, b) { return a.acc - b.acc || b.errs - a.errs; });
    } else {
      rows.sort(function (a, b) { return a.w < b.w ? -1 : a.w > b.w ? 1 : 0; });
    }
    return rows;
  }

  /* ---------- 渲染 ---------- */

  function render() {
    if (!getWords || !els.list) return;
    getWords(state.version, function (list) {
      cache[state.version] = list;
      var rows = collect(list);

      els.list.innerHTML = rows.map(function (r) {
        return '<li class="wrow" data-w="' + esc(r.w) + '">' +
          '<div class="wrow-head">' +
            '<b class="wrow-w">' + esc(r.w) + '</b>' +
            (r.obj.p ? '<span class="wrow-p">' + esc(r.obj.p) + '</span>' : '') +
            '<span class="wrow-badge">错 ' + r.errs + ' 次 · ' + r.acc + '%</span>' +
          '</div>' +
          '<div class="wrow-d">' + esc(r.obj.d) + '</div>' +
        '</li>';
      }).join('');
      els.empty.classList.toggle('hidden', rows.length > 0);
    });
  }

  /* ---------- 事件（bind 一次） ---------- */

  return {
    bind: function (domRefs, wordsGetter) {
      els = domRefs;
      getWords = wordsGetter;

      /* 关卡 tab：切换词库（进度按关卡隔离） */
      els.tabs.forEach(function (t) {
        t.addEventListener('click', function () {
          state.version = t.dataset.v;
          els.tabs.forEach(function (x) { x.classList.toggle('selected', x === t); });
          render();
        });
      });

      els.sortSel.addEventListener('change', function () {
        state.sort = els.sortSel.value;
        render();
      });

      /* 点词 → 详情弹层（事件委托） */
      els.list.addEventListener('click', function (e) {
        var li = e.target.closest ? e.target.closest('.wrow') : null;
        if (!li) return;
        var list = cache[state.version] || [];
        var obj = null;
        for (var i = 0; i < list.length; i++) {
          if (list[i].w === li.dataset.w) { obj = list[i]; break; }
        }
        if (obj) Detail.show(obj, Store.loadProgress(state.version).words[obj.w]);
      });

      /* CSV 导出 */
      els.csv.addEventListener('click', function () {
        var list = cache[state.version];
        if (!list) { getWords(state.version, function (l) {
          cache[state.version] = l;
          Exporter.exportCSV(state.version, l);
        }); return; }
        Exporter.exportCSV(state.version, list);
      });
    },

    /* 路由进入时刷新（数据可能已被背诵页更新） */
    render: render
  };
})();
