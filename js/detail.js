/* ============================================================
   单词详情弹层（M4 · F4）
   - 题干点击 / 答错延迟后自动弹出：音标 + 三色拆解 + 彩蛋
   - 三色规则：前缀橙 / 词根蓝 / 后缀灰
     · 后缀：拆解段自带 "-" 前缀标记（如 "-ion(n.行为/结果)"）
     · 前缀：首段且命中常见前缀表（re / un / dis / pre …）
     · 其余视为词根
   - 无拆解数据（f 约 80% 的词）隐藏拆解区；g/h 任一存在才显示
   - 徽章「见过 N 次 · 正确率 X%」需要传入进度记录，未学过则隐藏
   ============================================================ */

var Detail = (function () {
  'use strict';

  /* 常见前缀表（命中且位于首段才判前缀；小写匹配） */
  var PREFIXES = {
    a: 1, ab: 1, abs: 1, ad: 1, ac: 1, af: 1, ag: 1, al: 1, an: 1, ap: 1,
    ar: 1, as: 1, at: 1, ambi: 1, ana: 1, ante: 1, anti: 1, auto: 1,
    bene: 1, bi: 1, by: 1, circum: 1, co: 1, col: 1, com: 1, con: 1,
    cor: 1, contra: 1, counter: 1, de: 1, di: 1, dia: 1, dis: 1, dys: 1,
    en: 1, ex: 1, extra: 1, fore: 1, hyper: 1, il: 1, im: 1, in: 1,
    inter: 1, intra: 1, ir: 1, mal: 1, mis: 1, mono: 1, multi: 1, non: 1,
    ob: 1, omni: 1, off: 1, out: 1, over: 1, pan: 1, para: 1, per: 1,
    poly: 1, post: 1, pre: 1, pro: 1, re: 1, retro: 1, semi: 1, sub: 1,
    super: 1, sur: 1, syn: 1, sym: 1, tele: 1, trans: 1, tri: 1, twi: 1,
    un: 1, uni: 1, ultra: 1, under: 1, up: 1, down: 1, mid: 1, self: 1,
    step: 1, arch: 1, micro: 1, macro: 1, photo: 1, bio: 1, geo: 1,
    neo: 1, pseudo: 1, proto: 1, vice: 1
  };

  var wrap = null;   // #detail-wrap 全屏遮罩
  var els = {};      // 卡内各槽位

  /* ---------- 拆解解析："ab(离开) + out(出外)" → 着色段数组 ---------- */

  function parseF(f) {
    return f.split(' + ').map(function (seg, i) {
      var m = seg.match(/^([^()]+)\(([\s\S]*)\)$/);  // "词素(含义)"
      var morph = m ? m[1].trim() : seg.trim();
      var mean = m ? m[2] : '';
      var kind = 'root';                            // 默认词根（蓝）
      if (morph.charAt(0) === '-') kind = 'suf';    // 带 "-" 前缀 → 后缀（灰）
      else if (i === 0 && PREFIXES[morph.toLowerCase()]) kind = 'pre'; // 前缀（橙）
      return { morph: morph, mean: mean, kind: kind };
    });
  }

  /* ---------- 渲染 ---------- */

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function show(word, rec) {
    if (!wrap || !word) return;
    els.word.textContent = word.w;
    els.phon.textContent = word.p || '';
    els.phon.classList.toggle('hidden', !word.p);

    /* 徽章：见过 s 次 · 正确率 c/s（未学过不显示） */
    if (rec && rec.s > 0) {
      els.badge.textContent = '见过 ' + rec.s + ' 次 · 正确率 ' +
        Math.round(rec.c / rec.s * 100) + '%';
      els.badge.classList.remove('hidden');
    } else {
      els.badge.classList.add('hidden');
    }

    /* 三色拆解（f 为空隐藏整区） */
    if (word.f) {
      els.f.innerHTML = parseF(word.f).map(function (p) {
        return '<span class="mor mor-' + p.kind + '">' + esc(p.morph) +
          (p.mean ? '<i class="mor-mean">' + esc(p.mean) + '</i>' : '') +
          '</span>';
      }).join('<span class="mor-plus">+</span>');
      els.fSec.classList.remove('hidden');
      /* 图例：随本次用到的色种动态显示，帮助建立颜色直觉 */
      els.legend.classList.toggle('hidden', !/\bmor-pre/.test(els.f.innerHTML));
    } else {
      els.fSec.classList.add('hidden');
    }

    els.g.textContent = word.g || '';
    els.gSec.classList.toggle('hidden', !word.g);
    els.h.textContent = word.h || '';
    els.hSec.classList.toggle('hidden', !word.h);

    wrap.classList.remove('hidden');
  }

  function hide() { wrap.classList.add('hidden'); }

  /* ---------- 装配（app.js 启动时调用一次） ---------- */

  function bind(domRefs) {
    wrap = domRefs.wrap;
    els = domRefs;
    els.close.addEventListener('click', hide);
    els.cont.addEventListener('click', hide);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) hide(); });
  }

  return { bind: bind, show: show, hide: hide, parse: parseF };
})();
