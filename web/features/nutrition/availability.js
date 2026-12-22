// An unreadable day has no totals. A successfully loaded empty day still does.
export function diaryNotice(diary, escape) {
  if (diary.error) {
    return `<div class="errorbox" role="alert">Diario non disponibile. ${escape(diary.error)}
      <button type="button" data-fd-retry>Riprova</button></div>`;
  }
  if (diary.entries === null && diary.loading) {
    return '<p class="n98-hint" role="status">Caricamento del diario…</p>';
  }
  return '';
}
