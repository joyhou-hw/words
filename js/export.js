/* ============================================================
   导入导出模块（M4 · F6/F8/F10）
   - CSV：错词本导出（UTF-8 BOM 头，Excel 打开中文不乱码）
   - JSON：全量进度备份（四关卡进度 + 旧版全量 + 设置）/ 恢复导入
   - 清除：本机全部学习数据（含设置）
   ============================================================ */

var Exporter = (function () {
  'use strict';

  /* 四关卡进度 + 旧版全量进度（兼容旧备份）+ 设置 */
  var KEYS = ['wr.p13.progress', 'wr.p46.progress', 'wr.jr.progress', 'wr.sn.progress',
    'wr.all.progress', 'wr.settings'];

  /* ---------- 通用下载（Blob + a[download]，零依赖） ---------- */

  function download(filename, text, mime) {
    var blob = new Blob([text], { type: mime });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(a.href);
      a.parentNode.removeChild(a);
    }, 0);
  }

  /* ---------- 错词判定：错过至少一次（正确率 < 100%） ---------- */

  function isWrong(rec) {
    return rec.e > 0 || (rec.s > 0 && rec.c < rec.s);
  }

  /* CSV 单元格转义：含逗号/引号/换行 → 双引号包裹并翻倍内部引号 */
  function csvCell(s) {
    s = String(s == null ? '' : s);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  /* ---------- CSV 导出：字段 = 单词/音标/释义/错误次数/正确率/最近错误日期 ---------- */

  function exportCSV(version, wordList) {
    var p = Store.loadProgress(version);
    var byWord = {};
    (wordList || []).forEach(function (w) { byWord[w.w] = w; });

    var rows = [];
    for (var w in p.words) {
      var rec = p.words[w];
      if (!isWrong(rec)) continue;
      var obj = byWord[w] || {};
      rows.push({
        w: w, p: obj.p || '', d: obj.d || '',
        errs: rec.s - rec.c,                       // 错误次数 = 出现 - 答对
        acc: Math.round(rec.c / rec.s * 100),      // 正确率 %
        le: rec.le || ''                           // 最近错误日期（M4 起记录）
      });
    }
    rows.sort(function (a, b) { return b.errs - a.errs || (a.w < b.w ? -1 : 1); });

    var head = '单词,音标,释义,错误次数,正确率(%),最近错误日期';
    var lines = rows.map(function (r) {
      return [csvCell(r.w), csvCell(r.p), csvCell(r.d), r.errs, r.acc, r.le].join(',');
    });
    /* \ufeff = UTF-8 BOM：Excel 识别编码；\r\n 行尾：Excel 兼容 */
    var csv = '\ufeff' + head + '\r\n' + lines.join('\r\n');
    download('wordrunner-错词本-' + version + '-' + Store.nowDateStr() + '.csv',
      csv, 'text/csv;charset=utf-8');
    return rows.length;
  }

  /* ---------- JSON 导出：进度两版本 + 设置 全量打包 ---------- */

  function exportJSON() {
    var data = { app: 'wordrunner', v: 1, date: Store.nowDateStr() };
    KEYS.forEach(function (k) {
      var raw = localStorage.getItem(k);
      data[k] = raw ? JSON.parse(raw) : null;
    });
    download('wordrunner-备份-' + Store.nowDateStr() + '.json',
      JSON.stringify(data, null, 2), 'application/json');
  }

  /* ---------- JSON 导入：校验结构后写回，成功返回写入的键数 ---------- */

  function importJSON(text) {
    var data = JSON.parse(text);                    // 解析失败直接抛给调用方
    if (!data || data.app !== 'wordrunner') return -1; // 非本应用备份
    var n = 0;
    KEYS.forEach(function (k) {
      var v = data[k];
      if (v === null || v === undefined) return;    // 备份里没有的键跳过（保留本机现值）
      if (typeof v !== 'object') throw new Error('键 ' + k + ' 结构不合法');
      if (k.indexOf('progress') > 0 && (!v.words || typeof v.words !== 'object')) {
        throw new Error('键 ' + k + ' 缺少 words，不是有效进度');
      }
      localStorage.setItem(k, JSON.stringify(v));
      n++;
    });
    return n;
  }

  /* ---------- 清除数据：进度 + 设置全清（不可恢复） ---------- */

  function clearAll() {
    KEYS.forEach(function (k) { localStorage.removeItem(k); });
  }

  return {
    isWrong: isWrong,
    exportCSV: exportCSV,
    exportJSON: exportJSON,
    importJSON: importJSON,
    clearAll: clearAll
  };
})();
