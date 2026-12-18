/* ============================================================
   存储层（M2）：localStorage 读写封装
   - 进度按关卡隔离：wr.p13 / wr.p46 / wr.jr / wr.sn（+ 旧版 wr.all）
   - 设置共用：wr.settings（M4 设置页使用，M2 读默认值）
   - 进度结构 v1 见 docs/02-架构设计.md §3.3
   ============================================================ */

var Store = (function () {
  'use strict';

  /* 进度按关卡隔离；all 为旧版全量进度（UI 已无入口，导出兼容保留） */
  var KEY_PROGRESS = {
    p13: 'wr.p13.progress',
    p46: 'wr.p46.progress',
    jr: 'wr.jr.progress',
    sn: 'wr.sn.progress',
    all: 'wr.all.progress'
  };
  var KEY_SETTINGS = 'wr.settings';
  var STRUCT_VER = 1;   // 进度结构版本号（用于将来迁移）

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* 本地日期字符串 YYYY-MM-DD（跨天判定与到期日比较的基准） */
  function nowDateStr() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  /* 空进度结构（首次使用 / 数据损坏时兜底） */
  function emptyProgress() {
    return {
      v: STRUCT_VER,
      words: {},                                   // 稀疏：仅学过的词
      /* words[w] = { s:出现次数, c:正确次数, iv:间隔序号0..4,
                     due:'YYYY-MM-DD', e:连错计数 } */
      pool: { queue: [], wrong: [], head: null, tick: 0 },
      /* queue: 今日计划剩余词；wrong: 会话内插队错词 [{w,due}];
         head: 当前题现场（断点续背）；tick: 今日已答题号（插队计量） */
      today: { date: nowDateStr(), planTotal: 0, consumed: 0 },
      history: {}   // 按天统计（M4）：{ 'YYYY-MM-DD': { a:答题数, c:正确数 } }
    };
  }

  return {
    nowDateStr: nowDateStr,

    loadProgress: function (version) {
      try {
        var raw = localStorage.getItem(KEY_PROGRESS[version]);
        if (!raw) return emptyProgress();
        var data = JSON.parse(raw);
        if (!data || data.v !== STRUCT_VER) return emptyProgress(); // 版本不符 → 重置
        // 结构字段兜底（旧数据升级预留）
        if (!data.pool) data.pool = emptyProgress().pool;
        if (!data.today) data.today = emptyProgress().today;
        if (!data.history) data.history = {};  // M4 前的旧进度无按天统计
        return data;
      } catch (e) {
        return emptyProgress(); // 解析失败（脏数据）→ 从头开始，不中断背诵
      }
    },

    saveProgress: function (version, data) {
      try {
        localStorage.setItem(KEY_PROGRESS[version], JSON.stringify(data));
      } catch (e) {
        /* 隐私模式 / 空间不足等写入失败时静默降级：背诵流程不中断 */
      }
    },

    loadSettings: function () {
      try {
        var s = JSON.parse(localStorage.getItem(KEY_SETTINGS));
        return s && s.dailyNew ? s : { dailyNew: 20 }; // 默认每日 20 新词
      } catch (e) {
        return { dailyNew: 20 };
      }
    },

    saveSettings: function (settings) {
      try {
        localStorage.setItem(KEY_SETTINGS, JSON.stringify(settings));
      } catch (e) { /* 同上，静默 */ }
    }
  };
})();
