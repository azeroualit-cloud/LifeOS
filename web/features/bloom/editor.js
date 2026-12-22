export function bloomEditorForm(note, collections, esc) {
  const x=note||{tags:[],files:[],kind:'note'};
  const tags=Array.isArray(x.tags)?x.tags:[];
  const files=Array.isArray(x.files)?x.files:[];
  return `<form class="os-form nb-form" data-nb-form="item" autocomplete="off"><input type="hidden" name="id" value="${esc(x.id)}">
    <label class="wide">Titolo<input name="title" value="${esc(x.title)}" maxlength="300" placeholder="Facoltativo"></label>
    <label class="wide">Testo<textarea name="body" rows="12" maxlength="40000" aria-describedby="bloom-body-help">${esc(x.body)}</textarea><small id="bloom-body-help">Contenuto principale della nota.</small></label>
    <details class="wide bloom-markdown"><summary>Anteprima Markdown <small>Titoli, grassetto, elenchi e link</small></summary><div class="bloom-markdown-content"></div></details>
    <details class="wide bloom-editor-details"><summary>Dettagli della nota <small>Link, categorie, appunti personali${x.notes?' (presenti)':''}</small></summary>
      <div class="bloom-editor-preview"></div>
      <label class="wide">Link<input type="url" name="url" value="${esc(x.url)}" maxlength="2000" placeholder="https://"></label>
      <label class="wide">Appunti personali<textarea name="notes" rows="4" maxlength="40000" aria-describedby="bloom-notes-help">${esc(x.notes)}</textarea><small id="bloom-notes-help">Campo separato dal testo principale.</small></label>
      <fieldset class="wide nb-tagpick"><legend>Categorie</legend>${collections.length?collections.map(c=>`<label class="nb-chip pick"><input type="checkbox" name="tag" value="${esc(c.id)}" ${tags.includes(c.id)?"checked":""}>${esc(c.name)}</label>`).join(""):"<small>Nessuna categoria: creane una dalla libreria</small>"}</fieldset>
      ${x.place?`<div class="wide hint">Luogo salvato: ${esc(x.place.name||x.place.title||x.place.address||"posizione")}</div>`:""}
      ${files.length?`<div class="wide hint">Allegati nell'app: ${files.map(f=>esc(f.name)).join(", ")}. I file restano sul telefono.</div>`:""}
      <div class="bloom-editor-secondary"></div>
    </details>
    <div class="form-actions"><div class="os-form-error" data-nb-err role="alert"></div><button type="button" data-nb-act="close">Annulla</button><button class="save" type="submit">Salva</button></div></form>`;
}
