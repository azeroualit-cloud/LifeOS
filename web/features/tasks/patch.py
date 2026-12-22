"""Move board layout and styles out of the snapshot at their existing cascade positions."""
from pathlib import Path

HERE = Path(__file__).parent

def patch(page):
    def replace(start, end, content):
        nonlocal page
        if page.count(start) != 1:
            raise ValueError('Unknown task board anchor: ' + start)
        first = page.index(start) + len(start)
        last = page.index(end, first)
        page = page[:first] + '\n' + content + '\n' + page[last:]

    replace('<script id="lifeos-tasks99">', 'document.addEventListener("submit"', '''function osTasks() {
  return LifeCore.renderTaskBoard(life.data, life.reorder, {osSafe, osDate, osTaskRow});
}''')
    # The help button is now rendered directly, without a second HTML rewrite.
    replace('<script id="lifeos-attivita100">', 'document.addEventListener("click"', '(() => {')
    for section, css in [('tasks99','board'), ('attivita100','layout')]:
        replace(f'<style id="lifeos-{section}-css">', '</style>',
                (HERE / (css + '.css')).read_text(encoding='utf8').strip())
    return page
