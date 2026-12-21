"""Build an offline preview from a supplied n98 site snapshot, without publishing."""
from pathlib import Path
import runpy
import sys

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'web'

def patch_page(page):
    page = runpy.run_path(str(ROOT / 'scripts/diary-parity.py'))['patch_page'](page)
    if 'id="life-design-1221"' in page:
        return page
    page = runpy.run_path(str(WEB / 'patch-design-motion.py'))['patch'](page)
    css = '\n'.join((WEB / f'design-{name}.css').read_text(encoding='utf8')
                    for name in ['layout', 'motion', 'controls'])
    js = '\n;\n'.join((WEB / f'design-{name}.js').read_text(encoding='utf8')
                      for name in ['layout', 'motion'])
    if page.count('</head>') != 1 or '</body>' not in page:
        raise ValueError('Unexpected page structure')
    before, _, after = page.rpartition('</body>')
    return before + f'<style id="life-design-1221">{css}</style><script id="life-design-js">{js}</script></body>' + after

if __name__ == '__main__':
    source, target = map(Path, sys.argv[1:])
    if source.resolve() == target.resolve():
        raise ValueError('Use a separate output')
    target.write_text(patch_page(source.read_text(encoding='utf8')),encoding='utf8')
