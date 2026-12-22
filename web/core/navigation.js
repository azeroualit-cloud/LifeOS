const titles = new Map(Object.entries({
  today:'Dashboard', tasks:'Attività', calendar:'Calendario', overview:'Finanza',
  movements:'Movimenti', budget:'Budget', analysis:'Analisi', extras:'Piani',
  admin:'Admin', alerts:'Avvisi', guide:'Guida', stats:'Statistiche',
  nutrition:'Nutrizione', bloom:'Bloom'
}));
const details = new Set(['movements','budget','analysis']);
const financeTabs = new Set([...details,'extras']);

// The legacy router installs decorators after startup. Resolve its callbacks
// at navigation time so a cached render function cannot bypass a decorator.
export function navigate(view, state, life, actions) {
  if (!titles.has(view)) return;
  const changed = state.view !== view;
  const finance = view === 'overview' || financeTabs.has(view);
  const el = document.getElementById(view);
  if (changed) {
    if (state.view === 'today') document.dispatchEvent(new Event('lifeos:leave-dashboard'));
    if (state.view === 'nutrition') document.dispatchEvent(new Event('lifeos:leave-nutrition'));
    ++state.loadRevision;
    document.getElementById('loading').classList.add('hidden');
    if (el) {
      el.classList.remove('enter');
      void el.offsetWidth;
      el.classList.add('enter');
      setTimeout(()=>el.classList.remove('enter'),900);
    }
  }
  state.view = view;
  document.body.classList.toggle('dashboard-mode',view==='today');
  document.body.dataset.view = view;
  document.getElementById('page-title').textContent = titles.get(view);
  document.getElementById('finance-tabs').classList.toggle('hidden',!financeTabs.has(view));
  document.querySelector('.top-right').classList.toggle('hidden',!finance);
  for (const section of document.querySelectorAll('.view')) {
    section.classList.toggle('active',section.id===view);
  }
  for (const button of document.querySelectorAll('button[data-view]')) {
    const nav = button.closest('.nav');
    const active = button.dataset.view === view ||
      Boolean(nav && finance && button.dataset.view === 'overview');
    button.classList.toggle('active',active);
    if (nav) button.setAttribute('aria-current',active?'page':'false');
  }
  actions.page();
  if (finance) {
    const stale = state.data?.year !== state.year || state.data?.month !== state.month;
    if (stale || (details.has(view) && !state.loadedDetail)) actions.load();
    else actions.render();
  } else actions.section(view);
  if (view!=='calendar') life.tool=null;
  if (['today','tasks','calendar'].includes(view)) {
    actions.life();
    if (view==='today') actions.homeFinance();
  }
  window.scrollTo({top:0,behavior:'instant'});
}
