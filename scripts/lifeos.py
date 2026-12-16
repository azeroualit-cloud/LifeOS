#!/usr/bin/env python3
"""LifeOS workspace. No third-party Python packages or production credentials."""
import argparse, json, os, re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
REPO = "azeroualit-cloud/LifeOS"
GROUPS = {"ios": "native-next/", "web": "web/", "server": "backend/",
          "ci": ".github/", "docs": "docs/", "tools": "scripts/"}

def run(*cmd):
    p = subprocess.run(cmd, capture_output=True, text=True, errors="replace")
    if p.returncode:
        raise SystemExit(f"{cmd[0]} {cmd[1]} failed ({p.returncode}). Check tools and access.")
    return p.stdout

def brief():
    print(run("git","status","-sb").strip()[:500])
    print(run("git","log","-1","--format=%h %s").strip()[:160])
    print(Path("docs/CLOUD.md").read_text(encoding="utf8").split("## Uso")[0][:1000])
    print(Path("docs/STATUS.md").read_text(encoding="utf8")[:520])

def find(term, group, limit):
    pattern = re.compile(re.escape(term), re.I)
    paths = run("git","ls-files","-z","--",*([GROUPS[group]] if group else GROUPS.values())).split("\0")
    hits = []
    for name in paths:
        path = Path(name)
        if path.suffix not in {".swift",".md",".js",".mjs",".py",".html",".yml",".json",".css",".ts"} or not path.is_file() or path.is_symlink():
            continue
        if any(s in name for s in ("package-lock.json","node_modules/","vendor/")):
            continue
        if pattern.search(name):
            hits.append((0,name))
        if path.stat().st_size > 6000000:
            continue
        with path.open(encoding="utf8",errors="replace") as f:
            for n,line in enumerate(f,1):
                m = pattern.search(line)
                if m:
                    snippet = line[max(0,m.start()-45):m.end()+90].strip()[:170]
                    score = 1 if "USER-DECISIONS" in name else 2
                    hits.append((score,f"{name}:{n} {snippet}"))
    for _,line in sorted(hits,key=lambda h:h[0])[:limit]:
        print(line)
    print(f"{len(hits)} matches, showing {min(limit,len(hits))}.")

def report(jobs):
    counts = {}
    for job in jobs:
        state = job.get("conclusion") or job["status"]
        counts[state] = counts.get(state,0)+1
        if state not in ("success","skipped"):
            step = next((s["name"] for s in job.get("steps") or [] if s.get("conclusion")=="failure" or s["status"]=="in_progress"),"")
            print(job["name"][:80],state,step[:100],job["id"])
    print(json.dumps(counts,sort_keys=True))
    return bool(set(counts)-{"success","skipped"}) or not jobs

def ci(ids):
    incomplete = False
    for rid in ids:
        pages = run("gh","api","--paginate","--slurp",f"repos/{REPO}/actions/runs/{rid}/jobs?per_page=100")
        print("Run",rid)
        incomplete |= report([j for page in json.loads(pages) for j in page["jobs"]])
    return int(incomplete)

def check():
    commands = [["git","diff","--check","HEAD"],[sys.executable,"scripts/check-design-system.py"]]
    failed = False
    for cmd in commands:
        p = subprocess.run(cmd, capture_output=True, text=True, errors="replace")
        print(" ".join(cmd[1:]),"FAIL" if p.returncode else "OK")
        if p.returncode:
            failed = True
            print((p.stdout+p.stderr)[-1500:])
    return int(failed)

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="action",required=True)
    sub.add_parser("brief")
    sub.add_parser("check")
    f = sub.add_parser("find")
    f.add_argument("term")
    f.add_argument("--area",choices=GROUPS)
    f.add_argument("--limit",type=int,default=10)
    c = sub.add_parser("ci")
    c.add_argument("runs",type=int,nargs="+")
    a = parser.parse_args()
    if a.action=="brief": brief()
    if a.action=="find": find(a.term,a.area,min(50,max(1,a.limit)))
    if a.action=="check": sys.exit(check())
    if a.action=="ci": sys.exit(ci(a.runs))
