#!/usr/bin/env python3
"""16日時点のシフト（月度はじめのシフト）を保存する（2026-12-02）

GitHub Actions（.github/workflows/shift-base.yml）から動く。WindowsPC の shift_sync は変更しない。
- 毎日 0:05（日本時間）と、シフトデータが更新されたとき（push）に動く
- 月度（16日〜翌月15日）の16日を過ぎていて、まだ保存していない月度があれば、
  「その時点のシフト」を保存する。push で動いたときは、その更新が入る直前のシフトを保存する
  （＝16日以降、最初に変更が入る前のシフト）
- 保存先：共通版 data/base/園キー.js ／ ふれあい専用版 base/shift_base.js
  中身は window.SHIFT_BASE = { "2026-12": { "label": "12/16時点", "cells": { 名前: { 日付: "state|code|time" } } } }
- 古い月度は 3つ前より前を消す
使い方：
  python3 shift_base.py staff  [--before SHA]   … kimkat01/staff-dashboard
  python3 shift_base.py fureai [--before SHA]   … kimkat01/fureai-moriya-staff-dashboard
"""
import json, os, re, subprocess, sys
from datetime import datetime, timedelta, timezone

JST = timezone(timedelta(hours=9))

def getsudo_of(iso):
    y, m, d = int(iso[:4]), int(iso[5:7]), int(iso[8:10])
    if d < 16:
        m -= 1
        if m == 0:
            y, m = y - 1, 12
    return f"{y}-{m:02d}"

def getsudo_start(g):
    return datetime(int(g[:4]), int(g[5:7]), 16, tzinfo=JST)

def getsudo_end(g):
    y, m = int(g[:4]), int(g[5:7]) + 1
    if m == 13:
        y, m = y + 1, 1
    return datetime(y, m, 16, tzinfo=JST)

def cell(sh):
    return "|".join([sh.get("state") or "", sh.get("code") or "", sh.get("time") or ""])

def parse_js_data(text):
    i = text.index("{")
    return json.JSONDecoder().raw_decode(text[i:])[0]

def parse_fureai(text):
    out = []
    for k in ("const DATA = ", "const DATA_PREV = "):
        if k in text:
            i = text.index(k) + len(k)
            out.append(json.JSONDecoder().raw_decode(text[i:])[0])
    return out

def snapshot(datas, g):
    """datas（シフトデータのリスト）から月度 g の分だけ取り出す。無ければ None"""
    cells, isos = {}, set()
    for data in datas:
        for d in data.get("dates") or []:
            if getsudo_of(d["iso"]) == g:
                isos.add(d["iso"])
        for st in data.get("staff") or []:
            for sh in st.get("shifts") or []:
                if getsudo_of(sh["iso"]) == g:
                    cells.setdefault(st["name"], {})[sh["iso"]] = cell(sh)
            if st.get("name") and any(getsudo_of(x) == g for x in isos):
                cells.setdefault(st["name"], {})
    if not isos or not any(cells.values()):
        return None
    return cells

def getsudos(datas):
    return {getsudo_of(d["iso"]) for data in datas for d in (data.get("dates") or [])}

def git_show(rev, path):
    r = subprocess.run(["git", "show", f"{rev}:{path}"], capture_output=True, text=True, encoding="utf-8")
    return r.stdout if r.returncode == 0 else None

def read_base(path):
    if not os.path.exists(path):
        return {}
    return parse_js_data(open(path, encoding="utf-8").read())

def write_base(path, base, facility):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    body = json.dumps(base, ensure_ascii=False, indent=1, sort_keys=True)
    text = ("/* 16日時点のシフト（月度はじめのシフト）。変わったところの比較に使う\n"
            f"   {facility}\n"
            "   GitHub Actions（shift-base.yml）が自動で作る。手で直さないでください */\n"
            f"window.SHIFT_BASE = {body};\n")
    old = open(path, encoding="utf-8").read() if os.path.exists(path) else None
    if old != text:
        open(path, "w", encoding="utf-8").write(text)
        return True
    return False

def process(src_path, base_path, loader, before, now):
    cur_text = open(src_path, encoding="utf-8").read()
    cur = loader(cur_text)
    prev_text = git_show(before, src_path) if before else None
    prev = loader(prev_text) if prev_text else None
    base = read_base(base_path)
    facility = (cur[0] if cur else {}).get("facility", "")
    changed = []
    for g in sorted(getsudos(cur) | (getsudos(prev) if prev else set())):
        # 保存するのは「始まっていて、まだ終わっていない月度」だけ
        if g in base or getsudo_start(g) > now or now >= getsudo_end(g):
            continue
        # 更新が入る直前のシフトを優先（＝16日以降、最初の変更が入る前の状態）
        for datas in ([prev] if prev else []) + [cur]:
            cells = snapshot(datas, g)
            if cells:
                base[g] = {"label": f"{now.month}/{now.day}時点", "savedAt": now.strftime("%Y-%m-%d %H:%M"), "cells": cells}
                changed.append(g)
                break
    # 古い月度を消す（3つ前より前）
    keep = sorted(base)[-3:]
    for g in list(base):
        if g not in keep:
            del base[g]
    if (changed or base) and write_base(base_path, base, facility):
        print(f"保存: {base_path} {changed}")

def main():
    mode = sys.argv[1]
    before = None
    if "--before" in sys.argv:
        before = sys.argv[sys.argv.index("--before") + 1]
        if not before or set(before) == {"0"}:
            before = None
    now = datetime.now(JST)
    if mode == "staff":
        for fn in sorted(os.listdir("data")):
            if fn.endswith(".js"):
                process(f"data/{fn}", f"data/base/{fn}", lambda t: [parse_js_data(t)], before, now)
    elif mode == "fureai":
        process("index.html", "base/shift_base.js", parse_fureai, before, now)

if __name__ == "__main__":
    main()
