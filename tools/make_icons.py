#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成 PWA 应用图标（icon-192.png / icon-512.png）。

零第三方依赖：zlib + struct 手写 PNG 编码。
图案与站内 assets/icon.svg 一致：黄昏海面上的小帆船。
每个像素做 2×2 超采样抗锯齿后落点。
"""

import struct
import zlib

# ---------- 画布参数 ----------

SIZE = 512          # 先渲染 512，192 用同一套解析函数独立渲染（矢量定义，无损）
SS = 2              # 超采样倍数（每像素 2×2 子采样）


def lerp(a, b, t):
    return a + (b - a) * t


def mix(c1, c2, t):
    return tuple(int(round(lerp(c1[i], c2[i], t))) for i in range(3))


def in_triangle(u, v, ax, ay, bx, by, cx, cy):
    """点是否在三角形内（叉积同号法）"""
    def cross(x1, y1, x2, y2):
        return (x1 - u) * (y2 - v) - (y1 - v) * (x2 - u)
    d1 = cross(ax, ay, bx, by)
    d2 = cross(bx, by, cx, cy)
    d3 = cross(cx, cy, ax, ay)
    has_neg = d1 < 0 or d2 < 0 or d3 < 0
    has_pos = d1 > 0 or d2 > 0 or d3 > 0
    return not (has_neg and has_pos)


def sample(u, v):
    """归一化坐标 (u,v) → RGB 颜色（解析定义，任意分辨率可重渲）"""

    # 天空：上暗下微亮的深蓝渐变
    sky = mix((11, 22, 34), (18, 44, 74), min(1.0, v / 0.70))

    # 海面：v > 0.70 起为水，基色 + 波浪亮线
    if v > 0.70:
        wave = abs(((u * 6.0 + v * 9.0) % 1.0) - 0.5) * 2.0   # 0~1 周期波
        sea = (23, 61, 94)
        if wave > 0.94:
            sea = mix(sea, (120, 160, 200), (wave - 0.94) / 0.06)
        col = sea
    else:
        col = sky

    # 远处灯塔微光
    du = u - 0.82; dv = v - 0.18
    if du * du + dv * dv < 0.0016:
        col = mix(col, (255, 217, 138), 0.9)

    # 帆船（居中略偏下）
    # 主帆（白）：(0.46,0.20) (0.46,0.62) (0.26,0.62)
    if in_triangle(u, v, 0.46, 0.20, 0.46, 0.62, 0.26, 0.62):
        col = (244, 236, 221)
    # 前帆（暖黄）：(0.54,0.28) (0.54,0.62) (0.72,0.62)
    elif in_triangle(u, v, 0.54, 0.28, 0.54, 0.62, 0.72, 0.62):
        col = (232, 176, 75)
    # 桅杆（棕）：细竖条
    elif 0.489 <= u <= 0.503 and 0.18 <= v <= 0.64:
        col = (90, 70, 52)
    # 船体（深棕）：半椭圆船底
    else:
        dx = (u - 0.5) / 0.25
        if abs(dx) <= 1.0 and 0.62 <= v <= 0.62 + 0.10 * (1 - dx * dx):
            col = (58, 44, 34)
            # 船艏浪花（左上一点白）
            du2 = u - 0.115; dv2 = v - 0.655
            if du2 * du2 / 0.0009 + dv2 * dv2 / 0.0006 < 1.0:
                col = (238, 244, 248)
    return col


def render(size, path):
    """超采样渲染一帧并写 PNG"""
    rows = []
    step = 1.0 / (size * SS)
    for py in range(size):
        row = bytearray()
        for px in range(size):
            # 2×2 子采样平均
            r = g = b = 0
            for sy in range(SS):
                for sx in range(SS):
                    u = (px * SS + sx + 0.5) * step
                    v = (py * SS + sy + 0.5) * step
                    c = sample(u, v)
                    r += c[0]; g += c[1]; b += c[2]
            n = SS * SS
            row += bytes((r // n, g // n, b // n, 255))
        rows.append(bytes(row))

    # PNG 编码：IHDR + IDAT + IEND
    raw = b''.join(b'\x00' + r for r in rows)
    def chunk(tag, data):
        c = tag + data
        return struct.pack('>I', len(data)) + c + struct.pack('>I', zlib.crc32(c) & 0xffffffff)

    png = b'\x89PNG\r\n\x1a\n'
    png += chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(raw, 9))
    png += chunk(b'IEND', b'')

    with open(path, 'wb') as f:
        f.write(png)
    print('written', path, size, 'x', size)


if __name__ == '__main__':
    import os
    out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'assets')
    render(512, os.path.join(out, 'icon-512.png'))
    render(192, os.path.join(out, 'icon-192.png'))
