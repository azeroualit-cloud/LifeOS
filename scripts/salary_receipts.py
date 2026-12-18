"""Apply only the reviewed Budget calculation to an existing LifeOS worker."""
from pathlib import Path


def apply_salary(source):
    current = (Path(__file__).resolve().parents[1] / "web/worker.mjs").read_text(encoding="utf8")
    start = "  // Budget only. Month of receipt"
    end = "  const isAutoReserve"
    old = "  const creditedSalary ="
    if source.count(old) != 1 or source.count(end) != 1:
        raise ValueError("Unexpected salary calculation")
    block = source[source.index(old):source.index(end)]
    if "!creditedSalary.has(item.month)" not in block or "salaryWindow =" not in block:
        raise ValueError("Salary calculation has changed")
    new = current[current.index(start):current.index(end)]
    return source.replace(block, new, 1).replace("let salary = number_(budget[1][14]);", "let salary = 0;", 1)
