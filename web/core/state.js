export function createState(now) {
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    view: "today",
    categoryMonth: now.getMonth() + 1,
    data: null,
    search: "",
    type: "Tutti",
    busy: false,
    assetsVisible: true,
    overviewCardsOpen: false,
    overviewAnalysisOpen: false,
    overviewPlanOpen: false,
    loadedDetail: false,
    loadRevision: 0,
    movementLimit: 100,
    planningDraft: null,
    wealthSeries: "total",
    budgetSettingsOpen: false,
    budgetAnnualOpen: false,
    budgetHistoryOpen: false,
  };
}
