/* ============================================================
   调度层（M2）：每日计划 + 间隔重复
   - 间隔序列：1-2-4-7-15 天（答对进阶，答错归零明日重现）
   - 每日计划 = 到期词（due ≤ today，按 due 升序）+ 新词（随机抽取）
   ============================================================ */

var Scheduler = (function () {
  'use strict';

  var INTERVALS = [1, 2, 4, 7, 15]; // 天

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* 日期字符串加 n 天（本地时区构造，避免 UTC 偏移） */
  function addDays(dateStr, n) {
    var p = dateStr.split('-');
    var d = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
    d.setDate(d.getDate() + n);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  /* Fisher-Yates 洗牌（原地打乱） */
  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  return {
    INTERVALS: INTERVALS,
    addDays: addDays,

    /* 每日计划：返回词数组（到期词在前，新词在后）
       - 到期词：已学且 due ≤ today，按 due 升序（最久未复习的先出）
       - 新词：从未学词中随机抽取 dailyNew 个（洗牌，避免固定从 a 开始） */
    planToday: function (progress, wordList, dailyNew) {
      var today = Store.nowDateStr();
      var learned = progress.words;
      var dueList = [];
      for (var w in learned) {
        var rec = learned[w];
        if (rec.due && rec.due <= today) dueList.push(w);
      }
      dueList.sort(function (a, b) {
        return learned[a].due < learned[b].due ? -1 :
               learned[a].due > learned[b].due ? 1 : 0;
      });

      var newList = [];
      for (var i = 0; i < wordList.length; i++) {
        if (!learned[wordList[i].w]) newList.push(wordList[i].w);
      }
      shuffle(newList);
      if (newList.length > dailyNew) newList.length = dailyNew;
      return dueList.concat(newList);
    },

    /* 判定更新：一次作答后更新该词的进度记录
       - 答对：iv 进阶（封顶 4），due = today + intervals[iv]，连错清零
       - 答错：iv 归零，due = 明天，连错 +1（会话内插队权重），
              le = 最近一次答错的日期（M4 错词本「最近错误日期」用） */
    applyResult: function (progress, wordObj, ok) {
      var w = wordObj.w;
      var rec = progress.words[w] || { s: 0, c: 0, iv: 0, due: null, e: 0 };
      var today = Store.nowDateStr();
      rec.s++;
      if (ok) {
        rec.c++;
        rec.iv = Math.min(rec.iv + 1, INTERVALS.length - 1);
        rec.due = addDays(today, INTERVALS[rec.iv]);
        rec.e = 0;
      } else {
        rec.iv = 0;
        rec.due = addDays(today, 1);
        rec.e++;
        rec.le = today;
      }
      progress.words[w] = rec;
      return rec;
    }
  };
})();
