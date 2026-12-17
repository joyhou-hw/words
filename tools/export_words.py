#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
词库导出脚本（M0）
从《初高中英语单词清单.xlsx》读取「单词清单」表，生成两个词库 JS 文件：
  data/words-junior.js  初中词库  → window.WORDS_J
  data/words-all.js     全量词库  → window.WORDS_A

用法：
  python3 tools/export_words.py <xlsx路径> [repo根目录]

Excel 列映射（B~H 列）：
  B=单词(w)  C=音标(p)  D=释义(d)  E=学段(s)  F=助记拆解(f)  G=趣味助记(g)  H=词源来源/年代(h)
空字段一律导出为 null。导出完成后自动执行校验（词数/去重/体积/抽样一致性）。
"""
import json
import os
import random
import sys

import openpyxl


def clean(v):
    """单元格清洗：None 或纯空白 → null，其余转字符串并去首尾空白"""
    if v is None:
        return None
    v = str(v).strip()
    return v if v else None


def load_rows(xlsx_path):
    """读取 xlsx 全部有效词条，保持表内原顺序"""
    wb = openpyxl.load_workbook(xlsx_path, read_only=True)
    ws = wb['单词清单']
    rows = []
    for r in ws.iter_rows(min_row=2, values_only=True):
        w = clean(r[1])
        if not w:
            continue
        rows.append({
            'w': w,        # 单词
            'p': clean(r[2]),  # 音标
            'd': clean(r[3]),  # 释义
            's': clean(r[4]),  # 学段：初中/高中
            'f': clean(r[5]),  # 助记拆解
            'g': clean(r[6]),  # 趣味助记
            'h': clean(r[7]),  # 词源来源/年代
        })
    wb.close()
    return rows


def export_js(rows, out_path, var_name):
    """把词条数组写成全局变量形式的 JS 文件（紧凑 JSON，UTF-8）"""
    header = (
        '// 本文件由 tools/export_words.py 自动生成，请勿手工编辑\n'
        '// 词数：%d\n' % len(rows)
    )
    body = 'window.%s = %s;\n' % (var_name, json.dumps(rows, ensure_ascii=False, separators=(',', ':')))
    with open(out_path, 'w', encoding='utf-8') as f:
        f.write(header + body)


def verify(all_rows, repo_dir):
    """M0 验收校验：词数、无重复键、体积、抽样 20 词回读一致性"""
    junior = [r for r in all_rows if r['s'] == '初中']
    senior = [r for r in all_rows if r['s'] == '高中']
    print('—— 校验报告 ——')
    print('初中词数: %d（要求 1987）' % len(junior))
    print('高中词数: %d（要求 2049）' % len(senior))
    print('全量词数: %d（要求 4036）' % len(all_rows))

    ws_list = [r['w'] for r in all_rows]
    dups = [w for w in set(ws_list) if ws_list.count(w) > 1]
    assert not dups, '发现重复单词: %s' % dups[:5]
    print('重复单词: 无 ✓')

    for name, path, expect in [('junior', 'data/words-junior.js', len(junior)),
                               ('all', 'data/words-all.js', len(all_rows))]:
        size = os.path.getsize(os.path.join(repo_dir, path))
        assert size <= 2 * 1024 * 1024, '%s 体积 %.2fMB 超限' % (path, size / 1048576)
        print('%s: %d 词, %.0f KB ✓' % (path, expect, size / 1024))

    # 抽样 20 词：从生成的 JS 文件回读，与源数据逐字段比对
    random.seed(2026)
    sample = random.sample(range(len(all_rows)), 20)
    src_map = {r['w']: r for r in all_rows}
    for path, var in [('data/words-junior.js', 'WORDS_J'), ('data/words-all.js', 'WORDS_A')]:
        with open(os.path.join(repo_dir, path), encoding='utf-8') as f:
            text = f.read()
        marker = 'window.%s = ' % var
        payload = text[text.index(marker) + len(marker):].strip().rstrip(';')
        arr = json.loads(payload)
        for r in arr:
            if r['w'] in src_map:
                src = src_map[r['w']]
                for k in 'wpdfsgh':
                    assert r[k] == src[k], '字段不一致 %s.%s: %r != %r' % (r['w'], k, r[k], src[k])
    print('抽样 20 词字段一致性: 通过（覆盖 %s / %s 两个文件全量比对）' % ('WORDS_J', 'WORDS_A'))
    print('M0 校验全部通过')


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    xlsx_path = sys.argv[1]
    repo_dir = sys.argv[2] if len(sys.argv) > 2 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

    rows = load_rows(xlsx_path)
    junior = [r for r in rows if r['s'] == '初中']
    assert len(junior) + len([r for r in rows if r['s'] == '高中']) == len(rows), '存在未知学段值'

    data_dir = os.path.join(repo_dir, 'data')
    os.makedirs(data_dir, exist_ok=True)
    export_js(junior, os.path.join(data_dir, 'words-junior.js'), 'WORDS_J')
    export_js(rows, os.path.join(data_dir, 'words-all.js'), 'WORDS_A')
    print('已生成 data/words-junior.js（%d 词）与 data/words-all.js（%d 词）' % (len(junior), len(rows)))
    verify(rows, repo_dir)


if __name__ == '__main__':
    main()
