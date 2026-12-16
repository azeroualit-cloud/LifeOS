"""Site-only, guarded patch. No change to saved foods or past diary entries."""
import json
import os
from pathlib import Path
import runpy
import sys

ROOT = Path(__file__).resolve().parents[1]
embedded = runpy.run_path(str(ROOT / 'scripts/diary-web110.py'))['embedded']
MARK = '/* FOOD-PORTIONS-110 */'


def patch_page(page):
    rows = json.loads((ROOT / 'native-next/Resources/portions110.json').read_bytes())
    catalog = json.dumps(rows, ensure_ascii=True, separators=(',', ':')).replace('<', '\\u003c')
    helper = MARK + '\nconst portions110 = ' + catalog + r''';
function pieces110(f) {
  const saved = f?.app?.pieces || [];
  if (!f || f.basis !== "g" || f.brand || n98IsSup(f)) return saved;
  const row = portions110[f.id];
  return row && row.name === f.name ? row.pieces : saved;
}
'''
    if MARK in page:
        if helper not in page or page.count('pieces110(') != 7:
            raise RuntimeError('Unexpected portion version')
        return page
    edits = [
        ('function n98Amount(f, qty, unit) {', helper + 'function n98Amount(f, qty, unit) {', 1),
        ('(f.app?.pieces || [])', 'pieces110(f)', 3),
        ('(f?.app?.pieces || [])', 'pieces110(f)', 1),
        ('(sel.app?.pieces || [])', 'pieces110(sel)', 1),
        ('fdNum(p.grams)} g)', 'fdNum(p.grams, 2)} g)', 1),
        ('const wasPiece = pieces110(f).some', 'const wasPiece = pieces110(f).find', 1),
        ('if (isPiece !== wasPiece) n98.qty = isPiece ? 1 : 100;',
         'if (isPiece && !wasPiece) n98.qty = 1; else if (!isPiece && wasPiece) n98.qty = Math.round(Number(String(n98.qty).replace(",", ".")) * wasPiece.grams * 100) / 100 || "";', 1),
        ('<h5 class="n98-lbl">Ora</h5><div class="n98-qrow">',
         '${!sup && pieces110(sel).some(p => p.name === n98.unit) ? `<p class="n98-hint" aria-live="polite">Parte commestibile stimata: <b>${fdNum(a.base, 2)} g</b> in totale. Scegli g per usare la bilancia.</p>` : ""}\n      <h5 class="n98-lbl">Ora</h5><div class="n98-qrow">', 1),
    ]
    for old, new, count in edits:
        if page.count(old) != count:
            raise RuntimeError('Unexpected page context: ' + old)
        page = page.replace(old, new)
    return page


def transform(source):
    before, page, after = embedded(source)
    changed = patch_page(page)
    return source if changed == page else before + json.dumps(changed) + after


if __name__ == '__main__':
    common = runpy.run_path(str(ROOT / 'scripts/deploy-expense-split109.py'))
    deployment = common['load']('portion_deploy', 'deploy-unified-activities.py')
    deployment.helpers.WORKERS = ['lifeos']
    deployment.active_module = common['page_module']
    deployment.transform = transform
    os.environ.pop('LIFEOS_ALLOW_LATEST_UPLOAD', None)
    if sys.argv[1:] != ['--publish']:
        os.environ['LIFEOS_BACKEND_AUDIT_ONLY'] = '1'
    deployment.main(label='PORTIONS_110_SITE_VERIFIED')
