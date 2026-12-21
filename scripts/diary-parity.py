"""Local, guarded transform for the n98 diary page. No network or publishing."""
from pathlib import Path
import sys

def patch_page(page):
    mark = '/* PARITY-1221 */'
    if mark in page:
        return page
    def change(old, new, count=1):
        nonlocal page
        if page.count(old) != count:
            raise ValueError('Unexpected diary version: ' + old)
        page = page.replace(old, new)
    change('function fdMicroValue(e, k) {', mark + """
function fdScaleMicros(app, factor) {
  const values = app.nutrientValues || {};
  for (const [key, value] of Object.entries(values)) {
    const n = typeof value === "number" ? value : value?.amount;
    if (Number.isFinite(n)) values[key] = {
      ...(typeof value === "object" ? value : {}), amount: Math.round(n * factor * 10000) / 10000
    };
  }
}
function fdMicroValue(e, k) {""")
    change('for (const v of Object.values(app.nutrientValues || {})) if (v && typeof v.amount === "number") v.amount = Math.round(v.amount * k * 1000) / 1000;', 'fdScaleMicros(app, k);', 2)
    # Dashboard can preload calories alone. Fetch micro goals once as well.
    change('if (fdServerTargets !== undefined || fd.targetsLoading', 'if ((fdServerTargets !== undefined && fd.microGoals !== undefined) || fd.targetsLoading')
    change('fd.fibreGoal = Number(goals?.doc?.fibre)', 'fd.microGoals = goals?.doc?.micro || {};\n    fd.fibreGoal = Number(goals?.doc?.fibre)')
    change('const goals = (typeof hub !== "undefined" && hub.goals?.doc?.micro) || {};','const goals = (typeof hub !== "undefined" && hub.goals?.doc?.micro) || fd.microGoals || {};',2)
    if 'const goals = () => (typeof hub' in page:
        change('const goals = () => (typeof hub !== "undefined" && hub.goals?.doc?.micro) || {};',
               'const goals = () => (typeof hub !== "undefined" && hub.goals?.doc?.micro) || fd.microGoals || {};')
    if 'return Number(hub?.goals?.doc?.micro?.[id])' in page:
        change('return Number(hub?.goals?.doc?.micro?.[id]) || FD_MICRO_REF[id]',
               'return Number(hub?.goals?.doc?.micro?.[id] ?? fd.microGoals?.[id]) || FD_MICRO_REF[id]')
    return page

if __name__ == '__main__':
    source = Path(sys.argv[1])
    target = Path(sys.argv[2])
    if source.resolve() == target.resolve():
        raise ValueError('Use a separate output')
    target.write_text(patch_page(source.read_text(encoding='utf8')),encoding='utf8')
