"""Patch only the embedded site's expense destination defaults; no database writes.

The live page has its own history. Never replace it with this checkout's older app.html.
Fail closed on unexpected context; applying the complete patch twice is harmless.
"""
import json
import re

MARKER = 'EXPENSE-SPLIT-DEFAULTS-109'
OLD_CHOICE = 'choice = f.elements.routingChoice.value, isPlan = !["__ordinary", "__savings"].includes(choice);'
NEW_CHOICE = 'choice = f.elements.routingChoice.value, isPlan = !!choice && !["__ordinary", "__savings"].includes(choice);'
OLD_DEFAULT = 'if (isPlan && f.elements.splitSavings && b.dataset.planFor !== choice) { f.elements.splitSavings.value = rt.isBill ? "0" : String(uncovered / 100); b.dataset.planFor = choice; }'
NEW_DEFAULT = 'if (f.elements.splitSavings && b.dataset.planFor !== choice) { f.elements.splitSavings.value = isPlan && !rt.isBill ? String(uncovered / 100) : "0"; b.dataset.planFor = choice; } /* ' + MARKER + ' */'


def patch_page(page):
    if MARKER in page:
        if page.count(NEW_CHOICE) != 1 or page.count(NEW_DEFAULT) != 1:
            raise RuntimeError('Incomplete expense split patch; no writes.')
        return page
    for old in (OLD_CHOICE, OLD_DEFAULT):
        if page.count(old) != 1:
            raise RuntimeError('Unexpected expense split context; no writes.')
    return page.replace(OLD_CHOICE, NEW_CHOICE, 1).replace(OLD_DEFAULT, NEW_DEFAULT, 1)


def transform(source):
    matches = list(re.finditer(r'\b(?:var|const|let)\s+APP_HTML\s*=\s*', source))
    if len(matches) != 1:
        raise RuntimeError('Expected exactly one embedded site page; no writes.')
    start = matches[0].end()
    if source[start:start + 1] != '"':
        raise RuntimeError('Expected a JSON string for APP_HTML; no writes.')
    page, end = json.JSONDecoder().raw_decode(source[start:])
    changed = patch_page(page)
    if changed == page:
        return source
    return source[:start] + json.dumps(changed, ensure_ascii=True) + source[start + end:]


if __name__ == '__main__':
    import argparse
    from pathlib import Path
    p = argparse.ArgumentParser()
    p.add_argument('--page', action='store_true')
    p.add_argument('input')
    p.add_argument('output')
    args = p.parse_args()
    source = Path(args.input).read_text(encoding='utf-8')
    changed = patch_page(source) if args.page else transform(source)
    Path(args.output).write_text(changed, encoding='utf-8')
