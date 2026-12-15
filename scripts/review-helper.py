#!/usr/bin/env python3
"""
CodeFloat Review Helper CLI (for Feishu / agent-autoloop conversational review)
Commands:
  stats
  query <keyword_or_number>
  quiz [--filter all|starred|solved|unsolved] [--category <name>] [--count 3] [--with-answer]
"""

import argparse
import json
import os
import random
import sys
import sqlite3
from pathlib import Path
from contextlib import closing
from collections import Counter

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOT100_PATH = os.path.join(PROJECT_ROOT, "data", "hot100.json")
SOLUTIONS_PATH = os.path.join(PROJECT_ROOT, "data", "solutions_hot100.json")
USER_DATA_DIR = os.environ.get("CODEFLOAT_DATA_DIR") or os.path.expanduser("~/Library/Application Support/codefloat")
WORKSPACE_PATH = os.path.join(USER_DATA_DIR, "workspace.json")


def load_all():
    with open(HOT100_PATH, "r", encoding="utf-8") as f:
        problems = json.load(f)["problems"]
    solutions = {}
    if os.path.exists(SOLUTIONS_PATH):
        with open(SOLUTIONS_PATH, "r", encoding="utf-8") as f:
            solutions = json.load(f)
    ws = {}
    db = Path(USER_DATA_DIR) / 'learning.sqlite'
    if db.exists():
        with closing(sqlite3.connect(db.resolve().as_uri() + '?mode=ro', uri=True)) as conn:
            conn.execute("BEGIN")
            row = conn.execute("SELECT value FROM meta WHERE name='settings'").fetchone()
            if row:
                ws = json.loads(row[0])
                for area, key, value in conn.execute("SELECT area,id,value FROM records WHERE area IN ('reviewNotes','acCodes','mySolutions')"):
                    ws.setdefault(area, {})[key] = json.loads(value)
                # This helper feeds external review tools. Skip retired local IDs.
                for key in ('solvedIds', 'starredIds'):
                    ws[key] = [pid for pid in ws.get(key, []) if not pid.startswith('local-')]
                return problems, solutions, ws
    if os.path.exists(WORKSPACE_PATH):
        with open(WORKSPACE_PATH, "r", encoding="utf-8") as f:
            ws = json.load(f)
    return problems, solutions, ws


def cmd_stats():
    problems, _, ws = load_all()
    solved = set(ws.get("solvedIds") or [])
    starred = set(ws.get("starredIds") or [])
    notes = ws.get("reviewNotes") or {}
    my_sols = ws.get("mySolutions") or {}
    rnd = ws.get("solveRound") or 1

    print(
        f"CodeFloat 进度（第 {rnd} 轮）：已刷 {len(solved)}/{len(problems)} | ⭐ 标星 {len(starred)} | 口诀 {sum(1 for v in notes.values() if str(v).strip())} | 力扣同步 {len(my_sols)}"
    )
    by_cat_total = Counter(p["category"] for p in problems)
    by_cat_solved = Counter(p["category"] for p in problems if p["id"] in solved)
    for cat, total in by_cat_total.items():
        print(f"- {cat}: {by_cat_solved[cat]}/{total}")


def format_problem_detail(p, solutions, ws, with_answer=True):
    solved = set(ws.get("solvedIds") or [])
    starred = set(ws.get("starredIds") or [])
    notes = ws.get("reviewNotes") or {}
    my_sols = ws.get("mySolutions") or {}
    ac_codes = ws.get("acCodes") or {}

    tags = []
    if p["id"] in solved:
        tags.append("✅")
    if p["id"] in starred:
        tags.append("⭐")
    prefix = (" ".join(tags) + " ") if tags else ""

    out = [
        f"### {prefix}#{p['number']} {p['title']}（{p['difficulty']} · {p['category']}）",
        f"题意：{p['description']}",
    ]
    if p.get("examples"):
        ex = p["examples"][0]
        out.append(f"示例：输入 {ex['input']} -> 输出 {ex['output']}")

    if with_answer:
        note = (notes.get(p["id"]) or "").strip()
        builtin = solutions.get(p["id"]) or {}
        if note:
            out.append(f"💡 我的易记口诀：{note}")
        elif builtin.get("approach"):
            out.append(f"💡 核心思路：{builtin['approach']}")
        if builtin:
            out.append(
                f"复杂度：时间 {builtin.get('timeComplexity', '-')} / 空间 {builtin.get('spaceComplexity', '-')}"
            )
        mine = my_sols.get(p["id"]) or ac_codes.get(p["id"])
        code = mine or builtin.get("code") or ""
        if code:
            label = "我的题解代码" if mine else "标准参考代码"
            out.append(f"{label}：\n```python\n{code.strip()}\n```")
    return "\n".join(out)


def cmd_query(keyword: str):
    problems, solutions, ws = load_all()
    notes = ws.get("reviewNotes") or {}
    q = keyword.strip().lower()
    matches = []
    for p in problems:
        hay = f"{p['number']} {p['title']} {p['category']} {notes.get(p['id'], '')}".lower()
        if q == str(p["number"]) or q in hay:
            matches.append(p)
    if not matches:
        print(f"未找到与「{keyword}」匹配的 Hot 100 题目。")
        return
    for p in matches[:3]:
        print(format_problem_detail(p, solutions, ws, with_answer=True))
        print()


def cmd_quiz(filt: str, category: str, count: int, with_answer: bool):
    problems, solutions, ws = load_all()
    solved = set(ws.get("solvedIds") or [])
    starred = set(ws.get("starredIds") or [])

    pool = list(problems)
    if category:
        pool = [p for p in pool if category in p["category"]]
    if filt == "starred":
        pool = [p for p in pool if p["id"] in starred]
    elif filt == "solved":
        pool = [p for p in pool if p["id"] in solved]
    elif filt == "unsolved":
        pool = [p for p in pool if p["id"] not in solved]

    if not pool:
        print(f"当前筛选条件（filter={filt}, category={category or '全部'}）下没有题目。")
        return

    picked = random.sample(pool, min(count, len(pool)))
    for p in picked:
        print(format_problem_detail(p, solutions, ws, with_answer=with_answer))
        print()


def main():
    parser = argparse.ArgumentParser(description="CodeFloat Review Helper CLI")
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("stats")
    q_p = sub.add_parser("query")
    q_p.add_argument("keyword")
    qz_p = sub.add_parser("quiz")
    qz_p.add_argument("--filter", default="all", choices=["all", "starred", "solved", "unsolved"])
    qz_p.add_argument("--category", default="")
    qz_p.add_argument("--count", type=int, default=3)
    qz_p.add_argument("--with-answer", action="store_true")

    args = parser.parse_args()
    if args.cmd == "stats":
        cmd_stats()
    elif args.cmd == "query":
        cmd_query(args.keyword)
    elif args.cmd == "quiz":
        cmd_quiz(args.filter, args.category, args.count, args.with_answer)


if __name__ == "__main__":
    main()
