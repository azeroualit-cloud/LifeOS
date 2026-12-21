"""Apply to an integration copy after including design-motion.js and its stylesheet."""
from pathlib import Path
import re
import sys

def patch(html):
    click = 'document.addEventListener("click", (e) => {'
    for marker in ('Eliminare questa voce e le sue spunte?', 'Eliminare definitivamente «', 'Eliminare questo avviso?'):
        end = html.index(marker)
        if 'lifeConfirm(' in html[end-100:end]:
            continue
        start = html.rindex(click, 0, end)
        html = html[:start] + html[start:].replace(click, click.replace(', (e)', ', async (e)'), 1)
    html = html.replace("[data-settings-demo]').onclick=()=>", "[data-settings-demo]').onclick=async ()=>")
    html = re.sub(r'(?<![.\w])confirm\((?!\))', 'await window.lifeConfirm(', html)
    for key in ('kcal', 'protein', 'carbs', 'fat'):
        token = '<b>${fdNum(sum("' + key + '"))}'
        html = html.replace(token, '<b data-odometer="food-' + key + '">' + token[3:])
    return html.replace('<strong>${state.assetsVisible ? exactMoney(finance.monthlyRemaining)', '<strong data-odometer="month-remaining">${state.assetsVisible ? exactMoney(finance.monthlyRemaining)')

if __name__ == '__main__':
    target = Path(sys.argv[1])
    target.write_bytes(patch(target.read_text(encoding='utf-8')).encode('utf-8'))
