"""Bloom focus editor prototype. Transform the existing form and its owner rules."""
from pathlib import Path
import re
import sys

def transform(text):
    before='''    <label class="wide">Link<input type="url" name="url" value="${nbE(x.url)}" maxlength="2000" placeholder="https://"></label>
    <label class="wide">Testo<textarea name="body" rows="5" maxlength="40000">${nbE(x.body)}</textarea></label>
    <label class="wide">Appunti<textarea name="notes" rows="3" maxlength="40000">${nbE(x.notes)}</textarea></label>'''
    after='''    <label class="wide">Nota<textarea name="body" rows="10" maxlength="40000">${nbE(x.body)}</textarea></label>
    <details class="wide b100-editor-details"><summary>Dettagli della nota</summary>
      <label>Link<input type="url" name="url" value="${nbE(x.url)}" maxlength="2000" placeholder="https://"></label>
      <label>Appunti separati<textarea name="notes" rows="3" maxlength="40000">${nbE(x.notes)}</textarea></label>'''
    end='''    <div class="os-form-error" data-nb-err role="alert"></div>'''
    start=text.index('function nbItemForm(i, full)')
    finish=text.index('async function nbSaveItem',start)
    form=text[start:finish]
    if form.count(before)!=1 or form.count(end)!=1: raise ValueError("Unexpected Bloom form")
    form=form.replace(before,after).replace(end,'    </details>\n'+end)
    text=text[:start]+form+text[finish:]
    old='''  return html.replace(/(<form[^>]*>)/, `$1<div class="wide lp-slot" data-lp-url="${nbE(url)}">${lpBlock(url)}</div>`);'''
    new='''  return html.replace('<summary>Dettagli della nota</summary>', `$&<div class="wide lp-slot" data-lp-url="${nbE(url)}">${lpBlock(url)}</div>`);'''
    pairs={
      old:new,
      'width:min(560px,100%);padding:16px 26px}':'width:min(52rem,100%);padding:16px 26px}',
      '#nb-dialog form[data-nb-form="item"] textarea[name=notes]{min-height:72px}':'''#nb-dialog form[data-nb-form="item"] textarea[name=notes]{min-height:72px}
#nb-dialog form[data-nb-form="item"] textarea[name=body]{min-block-size:clamp(10rem,38dvh,24rem)}
#nb-dialog .b100-editor-details{min-inline-size:0;border-top:1px solid var(--line);margin:0;padding:0}
#nb-dialog .b100-editor-details>summary{min-block-size:44px;align-content:center;cursor:pointer;color:var(--ink-2)}
#nb-dialog .b100-editor-details>summary:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
#nb-dialog .b100-editor-details[open]>:not(summary){margin-block-end:12px}
#nb-dialog .b100-editor-details .hint{overflow-wrap:anywhere}''',
      'document.addEventListener("submit", (e) => { const f = e.target.closest("form[data-nb-form]"); if (f) { e.preventDefault(); nbSubmit(f); } });':'''document.addEventListener("invalid", (event) => {
  const hiddenDetails = event.target.closest?.("form[data-nb-form=item] .b100-editor-details:not([open])");
  if (hiddenDetails) hiddenDetails.open = true;
}, true);
document.addEventListener("submit", (e) => { const f = e.target.closest("form[data-nb-form]"); if (f) { e.preventDefault(); nbSubmit(f); } });'''
    }
    for old,new in pairs.items():
        if text.count(old)!=1: raise ValueError("Unexpected Bloom rule")
        text=text.replace(old,new,1)
    return text

if __name__ == "__main__":
    src,dst=map(Path,sys.argv[1:])
    dst.write_text(transform(src.read_text()))
