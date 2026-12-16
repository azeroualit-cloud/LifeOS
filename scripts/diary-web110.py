"""Re-enable forward navigation only in the site diary. Default to read-only."""
import json
import os
import re
import runpy
import sys
from pathlib import Path

MARK = '/* DIARY-WEB-110 */'
LIMITS = (
    ('data-fd-goto="${d}"', 'future', 2),
    ('data-fd-goto="${d}"', 'd > today', 1),
    ('data-fd-day="7" aria-label="Settimana successiva"', 'fdShift(from, 7) > today', 1),
    ('data-fd-day="1" aria-label="Giorno successivo"', 'fd.day >= today', 1),
    ('data-fd-goto="${fdShift(d, 1)}" aria-label="Giorno successivo"', 'd >= today', 1),
)


def patch_page(page):
    edits = [(prefix + ' ${' + condition + ' ? "disabled" : ""}', prefix, count)
             for prefix, condition, count in LIMITS]
    edits += [('max="${today}" data-fd-pick', 'data-fd-pick', 1),
              ('function n98Top() {', MARK + '\nfunction n98Top() {', 1)]
    if MARK in page:
        if page.count(MARK) != 1 or any(old in page for old, _, _ in edits[:-1]):
            raise RuntimeError('Partial diary patch')
        return page
    for old, new, count in edits:
        if page.count(old) != count:
            raise RuntimeError('Unexpected diary context: ' + old)
        page = page.replace(old, new)
    return page


def embedded(source):
    match, = re.finditer(r'\b(?:var|const|let)\s+APP_HTML\s*=\s*', source)
    start = match.end()
    page, size = json.JSONDecoder().raw_decode(source[start:])
    return source[:start], page, source[start + size:]


def transform(source):
    before, page, after = embedded(source)
    updated = patch_page(page)
    return source if page == updated else before + json.dumps(updated) + after


if __name__ == '__main__':
    common = runpy.run_path(str(Path(__file__).with_name('deploy-expense-split109.py')))
    deploy = common['load']('diary_deployment', 'deploy-unified-activities.py')
    deploy.helpers.WORKERS = ['lifeos']
    deploy.active_module = common['page_module']
    deploy.transform = transform
    if sys.argv[1:] != ['--publish']:
        os.environ['LIFEOS_BACKEND_AUDIT_ONLY'] = '1'
    os.environ.pop('LIFEOS_ALLOW_LATEST_UPLOAD', None)
    deploy.main(label='DIARY_WEB_110_VERIFIED')
