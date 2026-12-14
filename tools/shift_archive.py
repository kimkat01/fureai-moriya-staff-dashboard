#!/usr/bin/env python3
"""過去の月度のシフトを保管する（2026-12-14）

シフト集計（jiko-shinkoku/encho.html）で、前の月度より前の月度も見られるようにするため。
職員ダッシュボード本体（index.html）には「今の月度（DATA）」と「前の月度（DATA_PREV）」の
2つしか入っていない。shift_sync が月度を入れ替えると、いちばん古い月度が消えてしまうので、
消える前に月度ごとのファイルへ写しておく。

GitHub Actions（.github/workflows/shift-base.yml）から動く。WindowsPC の shift_sync は変更しない。
- index.html が更新されるたび（push）と、毎日 0:05（日本時間）に動く
- index.html の DATA・DATA_PREV を月度ごとに jiko-shinkoku/shift-archive/<開始日>.json へ保存
  （中身が変わったときだけ書き直す。index.html から消えた月度のファイルはそのまま残る）
- jiko-shinkoku/shift-archive/index.json に、保管している月度の一覧を作る
使い方：
  python3 tools/shift_archive.py            … 今の index.html から保存
  python3 tools/shift_archive.py --history  … git の履歴をさかのぼって、過去の月度もまとめて保存（初回用）
"""
import json, os, subprocess, sys

SRC = "index.html"
OUT = "jiko-shinkoku/shift-archive"
KEYS = ("const DATA = ", "const DATA_PREV = ")
DROP = ("today",)  # 毎回変わるだけの項目は保存しない（無駄な更新を出さないため）


def parse(text):
    out = []
    for k in KEYS:
        if k in text:
            i = text.index(k) + len(k)
            try:
                out.append(json.JSONDecoder().raw_decode(text[i:])[0])
            except ValueError:
                pass
    return out


def usable(data):
    """中身のある月度か（日付があって、だれかにシフトが入っている）"""
    if not data or not data.get("dates"):
        return False
    return any(st.get("shifts") for st in data.get("staff") or [])


def save(data):
    pid = data["dates"][0]["iso"]
    keep = {k: v for k, v in data.items() if k not in DROP}
    text = json.dumps(keep, ensure_ascii=False, separators=(",", ":")) + "\n"
    path = os.path.join(OUT, pid + ".json")
    old = open(path, encoding="utf-8").read() if os.path.exists(path) else None
    if old == text:
        return None
    os.makedirs(OUT, exist_ok=True)
    open(path, "w", encoding="utf-8").write(text)
    return pid


def write_index():
    months = []
    for fn in sorted(os.listdir(OUT)):
        if not fn.endswith(".json") or fn == "index.json":
            continue
        d = json.load(open(os.path.join(OUT, fn), encoding="utf-8"))
        ds = d.get("dates") or []
        months.append({
            "pid": ds[0]["iso"],
            "label": (d.get("period") or {}).get("label", ""),
            "start": ds[0].get("md", ""),
            "end": ds[-1].get("md", ""),
            "file": fn,
        })
    body = {
        "note": "過去の月度のシフト（GitHub Actions が自動で作る。手で直さないでください）",
        "months": months,
    }
    text = json.dumps(body, ensure_ascii=False, indent=1) + "\n"
    path = os.path.join(OUT, "index.json")
    old = open(path, encoding="utf-8").read() if os.path.exists(path) else None
    if old != text:
        open(path, "w", encoding="utf-8").write(text)


def from_text(text, saved):
    for data in parse(text):
        if usable(data):
            pid = save(data)
            if pid:
                saved.add(pid)


def main():
    saved = set()
    if "--history" in sys.argv:
        # 古い版から順に保存 → 同じ月度は、いちばん新しい版の中身が残る
        revs = subprocess.run(["git", "log", "--reverse", "--format=%H", "--", SRC],
                              capture_output=True, text=True, check=True).stdout.split()
        for rev in revs:
            r = subprocess.run(["git", "show", f"{rev}:{SRC}"], capture_output=True, text=True, encoding="utf-8")
            if r.returncode == 0:
                from_text(r.stdout, saved)
    # 最後に今の index.html（いちばん新しい内容）
    from_text(open(SRC, encoding="utf-8").read(), saved)
    if os.path.isdir(OUT):
        write_index()
    print("保存した月度:", sorted(saved) if saved else "なし")


if __name__ == "__main__":
    main()
