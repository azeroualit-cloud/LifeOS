"""Patch a preview copy. Include assets("css") and assets("js") in the output."""
from pathlib import Path
import re
import sys

def assets(ext):
    folder = Path(__file__).parent / 'ui' / 'motion'
    return '\n'.join((folder / f'{name}.{ext}').read_text(encoding='utf8')
                     for name in ('confirm', 'odometer'))


def patch(html):
    if 'await window.lifeConfirm(' in html:
        return html
    markers = [
        ('click', 'Eliminare questa voce e le sue spunte?'),
        ('click', 'Eliminare definitivamente «'),
        ('click', 'Eliminare questo avviso?'),
        ('click', 'Eliminare «" + (ui.edit.name'),
        ('click', 'Eliminare ${sel.size}'),
        ('change', 'Spostare ${sel.size}'),
    ]
    handlers = set()
    for event, marker in markers:
        if marker not in html:
            continue
        token = f'document.addEventListener("{event}", (e) => {{'
        start = html.rindex(token, 0, html.index(marker))
        handlers.add((start, token))
    for start, token in sorted(handlers, reverse=True):
        html = html[:start] + token.replace(', (e)', ', async (e)') + html[start+len(token):]
    html = html.replace("[data-settings-demo]').onclick=()=>", "[data-settings-demo]').onclick=async ()=>")
    html = re.sub(r'(?<![.\w])confirm\((?!\))', 'await window.lifeConfirm(', html)
    html = html.replace('</small><b>${known && g > 0 ?', '</small><b data-odometer="micro-${id}">${known && g > 0 ?')
    html = html.replace('<span>${title}</span><strong>${value}</strong></button>', '<span>${title}</span><strong data-odometer="summary-${key}">${value}</strong></button>')
    for key in ('kcal', 'protein', 'carbs', 'fat'):
        token = '<b>${fdNum(sum("' + key + '"))}'
        html = html.replace(token, '<b data-odometer="food-' + key + '">' + token[3:])
    return html.replace('<strong>${state.assetsVisible ? exactMoney(finance.monthlyRemaining)', '<strong data-odometer="month-remaining">${state.assetsVisible ? exactMoney(finance.monthlyRemaining)')

if __name__ == '__main__':
    target = Path(sys.argv[1])
    target.write_bytes(patch(target.read_text(encoding='utf-8')).encode('utf-8'))
