import SwiftUI
import Charts

struct FinanceScreen: View {
    @EnvironmentObject var store: NativeStore
    @EnvironmentObject var router: NativeRouter
    @Environment(\.dismiss) private var dismiss
    @ScaledMetric(relativeTo: .largeTitle) private var budgetAmountSize = NativeDesign.Layout.budgetAmount
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var search = ""
    @State private var movementType = "Tutti"
    @State private var movementCategory = "Tutte"
    @AppStorage("native-hide-money") private var hidden = false
    /// TRADE-REPUBLIC-HIDDEN-97: Trade Republic starts hidden, with its own Mostra/Nascondi.
    @AppStorage("native-hide-trade-republic") private var hideTradeRepublic = true
    var body: some View {
        VStack(spacing: NativeDesign.Space.none) {
            HStack {
                if router.tab != .finance { Button { dismiss() } label: { Image(systemName: "chevron.left").frame(minWidth: NativeDesign.Layout.touchTarget, minHeight: NativeDesign.Layout.touchTarget) }.accessibilityLabel("Torna alla Dashboard").accessibilityIdentifier("other-back") }
                Text("Finanza").font(.title.bold()).lineLimit(1).minimumScaleFactor(0.75).accessibilityAddTraits(.isHeader).accessibilityIdentifier("finance-heading")
                Spacer()
                NativeFinanceMonthChip()
                NativeToolbarButton(symbol: hidden ? "eye.slash" : "eye", label: hidden ? "Mostra importi" : "Nascondi importi") { hidden.toggle() }
                    .accessibilityIdentifier("finance-hide-amounts")
                NativeToolbarButton(symbol: "gearshape", label: "Impostazioni") { router.sheet = .settings }
                    .contextMenu { Button("Sincronizza", systemImage: "arrow.triangle.2.circlepath") { Task { await store.sync() } }.disabled(store.busy || store.syncing) }
            }.padding(.horizontal, NativeDesign.Layout.screenInset).padding(.bottom, NativeDesign.Space.large) // TITLES-MIXED-97: first row at the same height as the other screens
        ScrollView {
            VStack(alignment: .leading, spacing: NativeDesign.Space.section) {
                NativeBudgetHero93(summary: store.summary, categories: monthCategories, month: store.financeMonth, hidden: hidden)
                if store.showingLocalFinance {
                    Label("Copia sul dispositivo. Aggiornamento in corso", systemImage: "arrow.triangle.2.circlepath")
                        .font(.footnote).foregroundStyle(NativeDesign.secondary)
                }
                accountCard
                actions
                if !hidden {
                    Button("Budget, rate, cronologia ed esportazione") { tools110 = true }
                        .accessibilityIdentifier("finance-tools-110")
                        .sheet(isPresented: $tools110) { NativeFinanceTools110() }
                }
                recentMovements
                NativeSalaryMapCard(summary: store.summary, categories: monthCategories, plans: store.finance.record("plansV2").records("plans"), hidden: hidden)
                if !store.financialPending.isEmpty {
                    VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
                        Label("\(store.financialPending.count) movimenti salvati sul dispositivo", systemImage: "icloud.and.arrow.up").font(.subheadline)
                        Text("In attesa di sincronizzazione. Il saldo mostra l’ultimo dato del server.").font(.footnote).foregroundStyle(NativeDesign.secondary)
                    }
                }
                NativeConnectionBadge()
            }.padding(.horizontal, NativeDesign.Layout.screenInset)
                .padding(.top, NativeDesign.Space.small).padding(.bottom, NativeDesign.Layout.scrollClearance)
        }.background(NativeDesign.canvas).scrollBounceBehavior(.basedOnSize).accessibilityIdentifier("finance-scroll")
        // UX-REACH-01: the action used many times a day stays within thumb reach,
        // in Liquid Glass with no band behind it (UI-LOOK-92).
        .loBottomActions {
            Button { router.sheet = .movement([:]) } label: {
                LOActionLabel(title: "Aggiungi spesa", systemImage: "plus", section: .finance)
            }
            .buttonStyle(LOGlassButtonStyle(fillsWidth: true))
            .accessibilityIdentifier("primary-add")
        }
        }.background(NativeDesign.canvas)
        .toolbar(.hidden, for: .navigationBar)
        .onAppear { router.financeSection = "Panoramica" }
    }
    /// Spending by category in the selected month (server snapshot, else the month's movements).
    private var monthCategories: [Record] {
        if case .array(let rows)? = store.finance["categories"], !rows.isEmpty { return rows.map(\.object) }
        var totals: [String: Double] = [:]
        for row in store.transactions where row.amount("amount") < 0 && row.text("type") != "Entrata" {
            totals[row.text("displayCategory", fallback: row.text("category", fallback: "Altro")), default: 0] += -row.amount("amount")
        }
        return totals.map { ["name": .string($0.key), "amount": .number($0.value)] }
    }
    /// MOVEMENT-FILTERS-100: the type filter as Grafite pills (one account only, so no «Conto» filter).
    private var typePills: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: NativeDesign.Space.small) {
                ForEach([("Tutti", "Tutti"), ("Spesa", "Spese"), ("Entrata", "Entrate"), ("Rimborso", "Rimborsi"), ("Trasferimento", "Trasferimenti")], id: \.0) { value, title in
                    let on = movementType == value
                    Button { movementType = value } label: {
                        Text(title).font(.subheadline.weight(on ? .semibold : .regular))
                            .foregroundStyle(on ? Color(uiColor: .systemBackground) : Color.primary)
                            .padding(.horizontal, NativeDesign.Space.medium)
                            .frame(minHeight: NativeDesign.Layout.compactControl)
                            .background(Capsule().fill(on ? Color.primary : NativeDesign.barTrack))
                            .contentShape(Capsule())
                    }
                    .buttonStyle(NativePressStyle())
                    .accessibilityAddTraits(on ? .isSelected : [])
                    .accessibilityIdentifier("movements-type-" + value)
                }
            }
        }
    }
    private var accountCard: some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
            LOSectionLabel(title: "Conto principale", prominent: true)
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .firstTextBaseline) { accountName; Spacer(minLength: NativeDesign.Space.small); accountBalance; accountToggle }
                VStack(alignment: .leading, spacing: NativeDesign.Space.small) { accountName; HStack { accountBalance; accountToggle } }
            }
            .padding(.horizontal, NativeDesign.Layout.compactCardInset).padding(.vertical, NativeDesign.Layout.cardInsetVertical)
            .loCardSurface()
            if store.financeMonth != CivilDate.month() {
                Text("Saldo dell’ultima sincronizzazione").font(.footnote).foregroundStyle(NativeDesign.secondary)
            }
        }
    }
    private var accountName: some View { Text(store.summary.text("account", fallback: "Trade Republic")).font(.headline) }
    private var isTradeRepublic: Bool { store.summary.text("account", fallback: "Trade Republic") == "Trade Republic" }
    @ViewBuilder private var accountToggle: some View {
        if isTradeRepublic && !hidden {
            Button(hideTradeRepublic ? "Mostra" : "Nascondi", systemImage: hideTradeRepublic ? "eye" : "eye.slash") { hideTradeRepublic.toggle() }
                .labelStyle(.iconOnly).font(.subheadline).foregroundStyle(NativeDesign.financeGroups[0])
                // 44 pt touch area without 44 pt of layout: the card keeps its height (user 28/11).
                .padding(.horizontal, NativeDesign.Space.xs)
                .contentShape(Rectangle().inset(by: -NativeDesign.Space.medium))
                .accessibilityLabel(hideTradeRepublic ? "Mostra Trade Republic" : "Nascondi Trade Republic")
                .accessibilityIdentifier("finance-trade-republic-toggle")
        }
    }
    private var accountBalance: some View {
        Text(hidden || (isTradeRepublic && hideTradeRepublic) ? "•••• €" : presentation.balance.map(\.euro) ?? "Da aggiornare")
            .font(.headline).monospacedDigit().accessibilityIdentifier("finance-current-balance")
    }
    private var presentation: NativeFinanceOverview { NativeFinanceOverview(summary: store.summary, month: store.financeMonth) }
    // FINANCE-SCREEN-REDESIGN-2026-11-16: four visible actions of equal weight, no overflow menu.
    @State private var tools110 = false
    private var actions: some View {
        // Four fixed tiles in plain stacks: a lazy grid did not push «Movimenti» from its
        // second row with accessibility text (gate 91 run 43999971306).
        let spacing = NativeDesign.Space.small
        let budget = NavigationLink { NativePlansScreen().toolbar(.visible, for: .navigationBar) } label: { financeTile("Budget", symbol: "wallet.bifold") }.accessibilityIdentifier("finance-budget")
        let analysis = NavigationLink { FinanceAnalysisScreen() } label: { financeTile("Analisi", symbol: "chart.xyaxis.line") }.accessibilityIdentifier("finance-analysis")
        // PLANS-SCREEN-97: «Piani» opens the plans map; a new plan is added from there.
        let plan = NavigationLink { NativePlansMapScreen() } label: { financeTile("Piani", symbol: "square.grid.2x2") }.accessibilityIdentifier("finance-new-plan")
        let all = NavigationLink {
            List { movements }.modifier(NativeListAppearance()).navigationTitle("Movimenti").navigationBarTitleDisplayMode(.inline).toolbar(.visible, for: .navigationBar)
        } label: { financeTile("Movimenti", symbol: "list.bullet") }
            .accessibilityLabel("Mostra tutti i movimenti").accessibilityIdentifier("all-movements")
        // One compact row in a single card (mockup build 92): four equal shortcuts.
        return Group {
            if typeSize.isAccessibilitySize {
                VStack(spacing: spacing) {
                    HStack(alignment: .top, spacing: spacing) { budget; analysis }
                    HStack(alignment: .top, spacing: spacing) { plan; all }
                }
            } else {
                HStack(alignment: .top, spacing: NativeDesign.Space.none) { budget; analysis; plan; all }
            }
        }.buttonStyle(NativePressStyle()).foregroundStyle(Color.primary)
    }
    /// One action: a 55 pt glass circle with the icon, the name below (preview 93, all four aligned).
    private func financeTile(_ title: String, symbol: String) -> some View {
        VStack(spacing: NativeDesign.Space.small) {
            Image(systemName: symbol).font(.headline.weight(.regular)).foregroundStyle(NativeDesign.financeTitle)
                .frame(width: NativeDesign.Layout.actionCircle, height: NativeDesign.Layout.actionCircle)
                .modifier(NativeGlass())
            Text(title).font(.footnote.weight(.medium)).lineLimit(1).minimumScaleFactor(0.75)
        }
        .frame(maxWidth: .infinity, alignment: .top)
        .contentShape(Rectangle())
    }
    private var recentMovements: some View {
        let rows = Array(store.transactions.prefix(3))
        return VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
            Text("Ultimi movimenti").font(LOReadingStyle.section.bold()).accessibilityAddTraits(.isHeader)
            if rows.isEmpty {
                Text("Nessun movimento nel mese").font(.subheadline).foregroundStyle(NativeDesign.secondary)
            } else {
                LOListCard {
                    ForEach(Array(rows.enumerated()), id: \.offset) { index, record in
                        Button { router.sheet = .movement(record) } label: {
                            LOListRow(isLast: index == rows.count - 1) {
                                ViewThatFits(in: .horizontal) {
                                    HStack(spacing: NativeDesign.Space.medium) {
                                        movementDescription(record)
                                        Spacer(minLength: NativeDesign.Space.small)
                                        movementAmount(record).fixedSize()
                                    }
                                    VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
                                        movementDescription(record)
                                        movementAmount(record)
                                    }
                                }
                                .multilineTextAlignment(.leading)
                            }
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(NativePressStyle())
                    }
                }
            }
        }
    }
    private func movementDescription(_ record: Record) -> some View {
        HStack(spacing: NativeDesign.Space.medium) {
            Image(systemName: NativeCategoryCatalog.symbol(for: record.text("displayCategory", fallback: record.text("category"))))
                .font(.subheadline.weight(.semibold)).foregroundStyle(NativeDesign.financeTitle)
                .frame(width: NativeDesign.Layout.iconTile, height: NativeDesign.Layout.iconTile)
                .loTileSurface(NativeDesign.financeTitle.opacity(NativeDesign.tintedTile))
            NativeRowText(title: record.text("name"), subtitle: CivilDate.label(record.text("date")), titleLineLimit: 2)
        }
    }
    private func movementAmount(_ record: Record) -> some View {
        Text(hidden ? "••••" : record.amount("amount").euro).font(NativeDesign.body).monospacedDigit()
            .foregroundStyle(record.amount("amount") > 0 ? NativeDesign.financialGreen : Color.primary)
    }
    @ViewBuilder private var movements: some View {
        // Build 93 Movimenti: search, category and account drop-downs, total of the filter.
        // REVIEW-95: search and filters in one compact block (no card margins around them).
        Section {
            VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
            HStack(spacing: NativeDesign.Space.small) {
                Image(systemName: "magnifyingglass").foregroundStyle(NativeDesign.secondary).accessibilityHidden(true)
                TextField("Cerca movimento", text: $search).accessibilityIdentifier("movements-search")
            }
            .font(.subheadline)
            .padding(.horizontal, NativeDesign.Space.medium)
            .frame(height: NativeDesign.Layout.toolbarVisual)
            .background(Capsule().fill(Color(uiColor: .secondarySystemGroupedBackground)))
            HStack(spacing: NativeDesign.Space.small) {
                LOFilterPill(title: "Categoria", value: movementCategory == "Tutte" ? "Tutte le categorie" : NativeCategoryTree.label(movementCategory), isActive: true, identifier: "movements-category") {
                    ForEach(["Tutte"] + NativeExpenseGroups.grouped(movementCategories).flatMap(\.items), id: \.self) { name in
                        Button { movementCategory = name } label: {
                            if movementCategory == name { Label(name == "Tutte" ? "Tutte le categorie" : NativeCategoryTree.label(name), systemImage: "checkmark") } else { Text(name == "Tutte" ? "Tutte le categorie" : NativeCategoryTree.label(name)) }
                        }
                    }
                }
                Spacer(minLength: 0)
            }
            typePills
            }
            .listRowBackground(Color.clear)
            .listRowInsets(EdgeInsets(top: NativeDesign.Space.none, leading: 0, bottom: NativeDesign.Space.none, trailing: 0))
        }.listRowBackground(NativeDesign.surface)
        if !store.financialPending.isEmpty {
            Section("Sul dispositivo") {
                Button("Riprova invio") { Task { await store.sync(scope: .finance) } }.disabled(store.busy || store.syncing)
                ForEach(store.financialPending) { pending in
                    VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
                        HStack { VStack(alignment: .leading) { Text(pending.payload.text("name")); Text(pending.accepted ? "Inviato · aggiornamento da completare" : "Conferma del server in attesa").font(.footnote).foregroundStyle(NativeDesign.secondary) }; Spacer(); MoneyText(amount: pending.payload.amount("amount")) }
                        if !pending.accepted && pending.payload.integer("expenseRoutingVersion") == 1 {
                            Button("Correggi destinazione") {
                                Task { do { try await store.cancelPendingExpense(pending.id); router.sheet = .movement(pending.payload) } catch { store.error = NativeFailure.message(error) } }
                            }.disabled(store.busy || store.syncing)
                            Text("La correzione conserva i campi e si apre solo se il server non ha ancora iniziato il pagamento.").font(NativeDesign.metadata).foregroundStyle(NativeDesign.secondary)
                        }
                    }
                }
            }.listRowBackground(NativeDesign.surface)
        }
        let rows = store.transactions.filter {
            (movementType == "Tutti" || $0.text("movement_type", fallback: $0.text("type")) == movementType) &&
            (movementCategory == "Tutte" || $0.text("displayCategory", fallback: $0.text("category")) == movementCategory) &&
            (search.isEmpty || ($0.text("name") + $0.text("category")).localizedCaseInsensitiveContains(search))
        }
        Section(CivilDate.monthTitle(store.financeMonth) + (movementCategory == "Tutte" ? "" : " · " + NativeCategoryTree.label(movementCategory))) {
            if rows.isEmpty { Text("Nessun movimento").foregroundStyle(NativeDesign.secondary) }
            ForEach(rows.map { DisplayRecord($0, key: "row") }) { item in
                Button { router.sheet = .movement(item.value) } label: {
                    HStack(alignment: .center, spacing: NativeDesign.Space.medium) {
                        NativeIcon(name: NativeCategoryCatalog.symbol(for: item.value.text("displayCategory", fallback: item.value.text("category"))), color: NativeDesign.accent)
                        NativeRowText(title: item.value.text("name"), subtitle: NativeCategoryTree.label(item.value.text("displayCategory", fallback: item.value.text("category"))) + " · " + CivilDate.label(item.value.text("date")))
                        Spacer(); MoneyText(amount: item.value.amount("amount")).foregroundStyle(Color.primary)
                    }
                }
            }
            if movementCategory != "Tutte" && !rows.isEmpty {
                HStack {
                    Text("Totale " + movementCategory).font(.headline)
                    Spacer()
                    MoneyText(amount: rows.reduce(0) { $0 + $1.amount("amount") }).font(.headline).foregroundStyle(Color.primary)
                }
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("movements-total")
            }
        }.listRowBackground(NativeDesign.surface)
    }
    private var movementCategories: [String] {
        Array(Set(store.transactions.map { $0.text("displayCategory", fallback: $0.text("category")) }.filter { !$0.isEmpty })).sorted()
    }

}
struct IndexedRecord: Identifiable { let index: Int; let value: Record; var id: Int { index } }
// Compatibility route: every Budget entry opens the same plan management screen.
struct BudgetDetail: View { var body: some View { NativePlansScreen() } }

struct NativeSavingsSection: View {
    @EnvironmentObject var store: NativeStore
    @EnvironmentObject var router: NativeRouter
    @AppStorage("native-hide-money") private var hidden = false
    /// SAVINGS-GOALS-97: the months to count are chosen here (end month and months to skip); kept on this iPhone.
    @AppStorage("native-savings-end") private var endMonth = ""
    @AppStorage("native-savings-skip") private var skipped = ""
    private var end: String { endMonth.isEmpty ? String(CivilDate.month().prefix(4)) + "-12" : endMonth }
    private var skipSet: Set<String> { Set(skipped.split(separator: ",").map(String.init)) }
    private var counted: [String] {
        let start = CivilDate.month()
        guard end >= start, let months = try? NativePlanRules.months(start, end) else { return [start] }
        let kept = months.filter { !skipSet.contains($0) }
        return kept.isEmpty ? [start] : kept
    }
    var body: some View {
        Section("Obiettivo di risparmio") {
            summaryCard(NativeSavingsProgress(summary: store.summary, planning: store.finance.record("planning")))
            NativeMonthPicker(title: "Fino a", selection: Binding(get: { end }, set: { endMonth = $0 }))
            skipMenu
            Text(emergencyText(NativeSavingsProgress(summary: store.summary, planning: store.finance.record("planning"))))
                .font(.footnote).foregroundStyle(NativeDesign.secondary)
            Button("Obiettivo e fondo emergenza") { router.sheet = .planning }
        }.listRowBackground(NativeDesign.surface)
    }
    private func goalText(_ progress: NativeSavingsProgress) -> String {
        if hidden { return "Importi nascosti" }
        if progress.missing <= 0 { return "Obiettivo raggiunto." }
        let count = counted.count
        let monthly: Double = progress.missing / Double(count)
        let span: String = count == 1 ? "1 mese" : String(count) + " mesi"
        return "Mancano " + progress.missing.euro + " in " + span + ": " + monthly.euro + " al mese."
    }
    private func emergencyText(_ progress: NativeSavingsProgress) -> String {
        let value: String = hidden ? "••••" : progress.reserved.euro + " di " + progress.emergency.euro
        return "Di cui fondo emergenza " + value + "."
    }
    private func summaryCard(_ progress: NativeSavingsProgress) -> some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
            HStack(alignment: .firstTextBaseline) {
                Text(hidden ? "••••" : progress.assets.euro).font(.title.bold()).monospacedDigit()
                Text(hidden ? "" : "di " + progress.target.euro).font(.subheadline).foregroundStyle(NativeDesign.secondary).monospacedDigit()
            }
            LOProgressBar(value: progress.assets, total: progress.target, color: NativeDesign.financialGreen, warnAbove: 10)
            Text(goalText(progress)).font(.subheadline).accessibilityIdentifier("savings-monthly")
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("finance-total-assets")
    }
    private var skipLabel: String {
        skipSet.isEmpty ? "nessuno" : skipSet.sorted().map { CivilDate.monthAbbreviation($0) }.joined(separator: ", ")
    }
    private var selectableMonths: [String] {
        (try? NativePlanRules.months(CivilDate.month(), max(CivilDate.month(), end))) ?? []
    }
    private var skipMenu: some View {
        Menu {
            ForEach(selectableMonths, id: \.self) { month in
                Button { toggle(month) } label: {
                    Label(CivilDate.monthTitle(month), systemImage: skipSet.contains(month) ? "xmark.circle" : "checkmark.circle")
                }
            }
        } label: {
            LabeledContent("Mesi esclusi", value: skipLabel)
        }
        .accessibilityIdentifier("savings-skip-months")
    }
    private func toggle(_ month: String) {
        var set = skipSet
        if set.contains(month) { set.remove(month) } else { set.insert(month) }
        skipped = set.sorted().joined(separator: ",")
    }
}

struct MovementEditor: View {
    @EnvironmentObject var store: NativeStore
    @Environment(\.dismiss) private var dismiss
    let record: Record
    @State private var detail: Record = [:]
    @State private var destination = ""
    @State private var routeReady = false
    @State private var bill = NativeUtilityPeriodDraft()
    @State private var quotedAvailable = 0
    @State private var changingDestination = false
    private enum InputField { case amount, name, note, recovery }
    @FocusState private var editingInput: InputField?
    @State private var name = ""
    @State private var amount = ""
    @State private var type = "Spesa"
    @State private var account = "Trade Republic"
    @State private var category = "Altro"
    /// IPA-102: the shop name suggests the item (as on the site) until you pick a category yourself.
    @State private var categoryTouched = false
    @State private var autoSuggested = false
    @State private var date = Date()
    @State private var note = ""
    @State private var counterpart = "Trade Republic"
    @State private var months = 1
    @State private var treatment = "ordinary"
    @State private var refundDestination = "ordinary"
    private var isRefund: Bool {
        type == "Rimborso" || (type == "Entrata" && ["rimborso", "rimborsi"].contains(category.lowercased()))
    }
    @State private var split = NativeExpenseSplit()
    @ScaledMetric(relativeTo: .largeTitle) private var amountHeroSize = NativeDesign.Layout.budgetAmount
    @State private var recovery = ""
    @State private var recoveryAmount = ""
    /// RECOVERY-EDIT-100: first month and number of months of the recovery plan, always editable from the movement.
    @State private var recStart = ""
    @State private var recCount = 1
    @State private var recOriginal: [String] = []
    @State private var included = false
    @State private var saving = false
    @State private var loaded = false
    @State private var error: String?
    @AppStorage("native-hide-money") private var hideMoney110 = false
    @State private var confirmDelete = false
    @State private var requestID = UUID().uuidString
    private var linkedPayment: Bool { !detail.text("financePlanPaymentId").isEmpty }
    private var transferEditing: Bool { editing && detail.text("movement_type",fallback:record.text("movement_type")) == "Trasferimento" }
    private var restrictedEdit: Bool { editing && !store.isDemo && detail["editable"]?.bool == false }
    private var movementTypes: [String] {
        if transferEditing { return ["Trasferimento"] }
        if editing { return ["Spesa","Entrata","Rimborso","Investimento","Da verificare"] }
        return ["Spesa","Entrata","Rimborso","Trasferimento"]
    }
    private var editing: Bool { record.integer("row") > 0 }
    private var options: [String] {
        NativeCategoryCatalog.choices(type: type, current: category)
    }
    private var snapshotChoice: Bool { NativeValidation.canIncludeInSnapshot(store.summary, account: account, type: type, day: CivilDate.day(date), editing: editing) }
    /// RECOVERY-EDIT-100: a partial refund lowers «Da recuperare»; nothing to link, never above the expense.
    private var recoverySection: some View {
        let spent = Input.cents(amount) ?? 0
        let over = spent > 0 && (Input.cents(recoveryAmount) ?? 0) > spent
        return Section {
            LabeledContent("Da recuperare") {
                TextField("0 €", text: $recoveryAmount).multilineTextAlignment(.trailing).keyboardType(.decimalPad).focused($editingInput, equals: .recovery).accessibilityIdentifier("recovery-amount")
            }
            Stepper("Mesi: \(recCount)", value: $recCount, in: 1...60).accessibilityIdentifier("recovery-months")
            NativeMonthPicker(title: "Primo mese", selection: $recStart)
            Button("Togli il piano", role: .destructive) { treatment = "ordinary"; recovery = ""; recoveryAmount = "" }.accessibilityIdentifier("recovery-off")
        } header: { Text("Piano di recupero") } footer: {
            // The cap applies when saving, never while typing (typing 97 passes through 9).
            Text(over ? "L'importo da recuperare supera la spesa: al salvataggio diventa " + (Double(spent) / 100).euro + "." : "Per un rimborso parziale abbassa l'importo da recuperare: non serve collegare movimenti. Non può superare la spesa.").font(.footnote)
        }
    }
    private static func monthList(from start: String, count: Int) -> [String] {
        var year = Int(start.prefix(4)) ?? 2026, month = Int(start.suffix(2)) ?? 1
        return (0..<max(1, count)).map { _ in
            defer { month += 1; if month > 12 { month = 1; year += 1 } }
            return String(format: "%04d-%02d", year, month)
        }
    }
    private var editorForm: some View {
        LOForm {
            if linkedPayment {
                Section {
                    Text("Questo movimento appartiene a un piano.")
                    NavigationLink("Gestisci pagamento collegato") {
                        NativePlanPaymentDetail(planID: detail.text("financePlanId"), paymentID: detail.text("financePlanPaymentId"), onFinished: { dismiss() })
                    }.accessibilityIdentifier("movement-manage-plan-payment")
                }.listRowBackground(NativeDesign.surface)
            }
            // Cowork preview 93 «Nuova spesa»: the amount large and centred at the top, the description under it.
            Section {
                VStack(spacing: NativeDesign.Space.xs) {
                    TextField("0,00 €", text: $amount)
                        .font(NativeDesign.budgetValue(size: amountHeroSize)).monospacedDigit().multilineTextAlignment(.center)
                        .minimumScaleFactor(0.5).lineLimit(1)
                        .keyboardType(.decimalPad).focused($editingInput, equals: .amount).accessibilityIdentifier("movement-amount")
                        .accessibilityLabel("Importo")
                    TextField("es. Esselunga", text: $name).font(.subheadline).foregroundStyle(NativeDesign.secondary).multilineTextAlignment(.center)
                        .focused($editingInput, equals: .name).accessibilityIdentifier("movement-name")
                        .accessibilityLabel("Descrizione")
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, NativeDesign.Space.small)
                .listRowBackground(Color.clear)
            }.listRowBackground(NativeDesign.surface).disabled(linkedPayment)
            Section {
                Picker("Tipo", selection: Binding(get: { type }, set: { value in
                    type = value
                    bill = NativeUtilityPeriodDraft()
                    let choices = NativeCategoryCatalog.choices(type:value,current:"")
                    if !editing { categoryTouched = false; autoSuggested = false }
                    if value == "Trasferimento", let doc = NativeFinanceCategories.current, doc.catalogVersion == 2 {
                        let transfers = (doc.categories ?? []).filter { $0.kind=="transfer" && !$0.archived }
                        category = transfers.count==1 ? transfers[0].name : ""
                    } else if !choices.contains(category) { category = NativeFinanceCategories.current?.catalogVersion == 2 ? "" : "Altro" }
                })) {
                    ForEach(movementTypes, id: \.self) { Text($0) }
                }.accessibilityIdentifier("movement-type")
                DatePicker("Data", selection: $date, in: ...Date(), displayedComponents: .date)
                // SINGLE-ACCOUNT-100: only Trade Republic is used, so no «Conto» row; the stored account stays in the data.
                // ACCOUNT-ROW-2026-11-23: a new movement always uses the one account, so no «Conto» row.
                if type == "Trasferimento" {
                    if transferEditing {
                        LabeledContent("Destinazione",value:detail.text("counterparty_account",fallback:"Non registrata"))
                        if detail.flag("pairedTransfer") {Text("Importo e data verranno aggiornati su entrambe le registrazioni.").font(NativeDesign.metadata)}
                        if restrictedEdit {Text("Trasferimento incompleto o collegato: non è possibile modificarlo senza riconciliare il collegamento.").font(NativeDesign.metadata)}
                    } else {Picker("Destinazione",selection:$counterpart){Text("Trade Republic").tag("Trade Republic")}}
                }
                else {
                    // REFERENCE-GAPS-95: two rows like the reference, Categoria (the group) and Voce (the item stored).
                    // Incomes have no groups: each income category is its own «Categoria».
                    let groups = type == "Entrata" ? options.map { (group: $0, items: [$0]) } : NativeExpenseGroups.grouped(options)
                    let currentGroup = type == "Entrata" ? category : NativeExpenseGroups.group(of: category)
                    Menu {
                        ForEach(groups, id: \.group) { entry in
                            Button {
                                categoryTouched = true
                                if entry.group != currentGroup { category = entry.items.first ?? entry.group; bill = NativeUtilityPeriodDraft() }
                            } label: {
                                if entry.group == currentGroup { Label(entry.group, systemImage: "checkmark") } else { Text(entry.group) }
                            }
                        }
                    } label: {
                        LabeledContent("Categoria") {
                            HStack(spacing: NativeDesign.Space.xs) {
                                Text(currentGroup).foregroundStyle(Color.primary)
                                Image(systemName: "chevron.up.chevron.down").font(.caption2.weight(.semibold)).foregroundStyle(NativeDesign.secondary)
                            }
                        }
                    }
                    .accessibilityLabel("Categoria, " + currentGroup)
                    .accessibilityIdentifier("movement-category")
                    if let items = groups.first(where: { $0.group == currentGroup })?.items, items.count > 1 {
                        Menu {
                            ForEach(items, id: \.self) { item in
                                Button { categoryTouched = true; category = item; bill = NativeUtilityPeriodDraft() } label: {
                                    if item == category { Label(NativeCategoryTree.label(item), systemImage: "checkmark") } else { Text(NativeCategoryTree.label(item)) }
                                }
                            }
                        } label: {
                            LabeledContent("Voce") {
                                HStack(spacing: NativeDesign.Space.xs) {
                                    Text(type == "Entrata" ? category : NativeCategoryTree.label(category)).foregroundStyle(Color.primary)
                                    Image(systemName: "chevron.up.chevron.down").font(.caption2.weight(.semibold)).foregroundStyle(NativeDesign.secondary)
                                }
                            }
                        }
                        .accessibilityLabel("Voce, " + NativeCategoryTree.label(category))
                        .accessibilityIdentifier("movement-item")
                    }
                }
            }.listRowBackground(NativeDesign.surface).disabled(linkedPayment)
            if isRefund {
                Section {
                    Picker("Destinazione rimborso", selection: $refundDestination) {
                        Text("Budget mensile").tag("ordinary")
                        Text("Risparmi").tag("savings")
                    }.pickerStyle(.segmented).accessibilityIdentifier("refund-destination")
                } header: {
                    Text("Dove va il rimborso?")
                } footer: {
                    Text(refundDestination == "savings" ? "Il saldo aumenta. Il budget mensile resta invariato." : "Il rimborso aumenta il budget del mese di accredito.")
                }
            }
            if !editing && type == "Spesa" {
                NativeExpenseRouteSection(category: category, day: CivilDate.day(date), amount: Input.cents(amount) ?? 0, selected: $destination, competenceMonths: $months, ready: $routeReady, quotedAvailable: $quotedAvailable, bill: $bill, split: $split, restore110: record["restoreID110"] == nil ? nil : MovementReview110.restoredSplit(record))
                if routeReady, !destination.isEmpty, !hideMoney110, let cents = Input.cents(amount), store.summary["monthlyRemaining"] != nil {
                    let day = CivilDate.day(date)
                    let impact = MovementReview110.impact(cents: cents, available: quotedAvailable, destination: destination, bill: bill.enabled, split: split, day: day, month: store.financeMonth)
                    LabeledContent("Simulazione " + CivilDate.monthTitle(store.financeMonth), value: (store.summary.amount("monthlyRemaining") - Double(impact) / 100).euro)
                }
            }
            if editing && type == "Spesa" && account == "Trade Republic" {
                Section("Destinazione") {
                    Text(detail.text("financePlanId").isEmpty ? "Budget mensile" : "Pagamento collegato a un piano").font(NativeDesign.body)
                    let period = NativeUtilityPeriodDraft(record: detail)
                    if period.enabled, period.months != nil { LabeledContent("Competenza", value: CivilDate.monthTitle(period.start) + " – " + CivilDate.monthTitle(period.end)) }
                    Button(NativeUtilityPeriodDraft.categories.contains(category) || !detail.text("utilityCompetenceStartMonth").isEmpty ? "Modifica periodo o destinazione" : "Cambia destinazione della spesa") { changingDestination = true }.accessibilityIdentifier("movement-change-destination")
                        .disabled(!destinationUnchanged)
                    if !destinationUnchanged { Text("Salva le modifiche al movimento prima di cambiare destinazione.").font(NativeDesign.metadata) }
                }.listRowBackground(NativeDesign.surface)
            }
            if editing && type == "Spesa" && treatment == "recovery" { recoverySection }
            if snapshotChoice {
                Section {
                    Toggle("Già inclusa nel saldo rilevato", isOn: $included)
                    Text("Usa questa opzione solo se la banca aveva già contabilizzato il movimento nella rilevazione. Il server verifica la data.").font(.footnote).foregroundStyle(NativeDesign.secondary)
                }.listRowBackground(NativeDesign.surface)
            }
            Section("Note") { TextField("Note", text: $note, axis: .vertical).focused($editingInput, equals: .note).disabled(linkedPayment) }.listRowBackground(NativeDesign.surface)
            if let error { NativeInlineMessage(text: error) }
            if editing && !linkedPayment && !restrictedEdit && record["expected110"] == nil { Section { Button("Elimina movimento", role: .destructive) { confirmDelete = true }.disabled(saving || store.busy || !loaded) }.listRowBackground(NativeDesign.surface) }
        }
    }
    var body: some View {
        // REVIEW-95C (choice 1): no floating «hide keyboard» key, it covered the form; scrolling the form closes the keyboard.
        editorForm.modifier(NativeListAppearance()).scrollDismissesKeyboard(.immediately)
        .task(id: name + "|" + type) {
            guard !editing, !categoryTouched, type == "Spesa" else { return }
            let value=name
            if store.isDemo || NativeFinanceCategories.current?.catalogVersion != 2 {
                if let hit=NativeCategoryTree.guess(value) {category=hit;bill=NativeUtilityPeriodDraft()}
                return
            }
            try? await Task.sleep(for:.milliseconds(220))
            guard !Task.isCancelled,!categoryTouched,name==value,value.trimmingCharacters(in:.whitespacesAndNewlines).count>=2 else {return}
            guard let result=try? await store.readDetailed("getFinanceCategorySuggestion",args:[.string(value)],useCache:false).value.object,
                  !Task.isCancelled,!categoryTouched,name==value,type=="Spesa",result.integer("revision")==NativeFinanceCategories.current?.catalogRevision else{return}
            let hit=result.record("suggestion")
            if let identity=NativeFinanceCategories.current?.resolve(hit.text("name"),kind:["expense"]),identity.id==hit.text("id"),!identity.archived {
                category=identity.name;autoSuggested=true;bill=NativeUtilityPeriodDraft()
            } else if autoSuggested {category="";autoSuggested=false;bill=NativeUtilityPeriodDraft()}
        }
        .navigationTitle(editing ? "Modifica movimento" : "Nuovo movimento").navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { NativeSheetCancel { dismiss() }.disabled(saving) }
            ToolbarItem(placement: .confirmationAction) { NativeSheetConfirm(saving: saving) { Task { await save() } }.disabled(linkedPayment || restrictedEdit || saving || store.busy || !loaded || (!editing && type == "Spesa" && (!routeReady || destination.isEmpty)) || (!store.isDemo && NativeFinanceCategories.current?.catalogVersion == 2 && category.isEmpty) || Input.cents(amount) == nil || name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty) }
        }
        .confirmationDialog(detail.flag("pairedTransfer") ? "Eliminare entrambe le registrazioni del trasferimento?" : "Eliminare il movimento? Eventuali collegamenti finanziari saranno aggiornati dal server.", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Elimina", role: .destructive) { Task { do {
                guard !saving else { return }
                saving = true; defer { saving = false }
                if !store.isDemo, !NativeNetworkMonitor.shared.offline {
                    let current = try await store.readDetailed("getMovement", args: [.int(record.integer("row"))], useCache: false).value.object
                    guard current == detail else { throw Message(text: "Movimento cambiato. Ricaricalo prima di eliminarlo.") }
                }
                let proof = NativeLedgerProof.command(detail, requestID: requestID)
                if !store.isDemo && proof == nil { throw Message(text: "Riapri il movimento dopo aver sincronizzato: manca la revisione del server.") }
                let args: [JSONValue] = [.int(record.integer("row"))] + (proof.map { [.object($0)] } ?? [])
                try await store.perform("deleteMovement", ["expected110": .object(detail)], args: args)
                track110([:]); dismiss() } catch { self.error = NativeFailure.message(error, writing: true) } } }
        }
        .sheet(isPresented: $changingDestination) {
            NavigationStack { NativeExpenseDestinationEditor(record: detail) {
                Task { do { if store.isDemo { if let row = store.transactions.first(where: { $0.integer("row") == record.integer("row") }) { populate(row) } } else { let result = try await store.read("getMovement", args: [.int(record.integer("row"))]); populate(result.object) } } catch { self.error = NativeFailure.message(error) } }
            } }
        }
        .onChange(of: snapshotChoice) { _, visible in if !visible { included = false } }
        .task {
            if editing && !store.isDemo {
                do {
                    let r = try await store.readDetailed("getMovement", args: [.int(record.integer("row"))], useCache: record["expected110"] == nil).value.object
                    if let expected = record["expected110"]?.object {
                        guard MovementReview110.matches(r, expected), r.text("financePlanPaymentId").isEmpty else {
                            throw Message(text: "Il movimento risulta cambiato. Controlla il registro prima di procedere.")
                        }
                        populate(record); detail = r
                    } else { populate(r) }
                    loaded = true
                }
                catch { self.error = NativeFailure.message(error) }
            } else {
                if !record.text("restoreID110").isEmpty { requestID = record.text("restoreID110") }
                populate(record); loaded = true
            }
            #if DEBUG
            // Large-text UI test: the long grouped category menu is not what it checks, the bill month controls are.
            if !editing, ProcessInfo.processInfo.arguments.contains("--prefill-water-bill") { category = "Acqua"; bill = NativeUtilityPeriodDraft() }
            #endif
        }
    }
    private var destinationUnchanged: Bool {
        name == detail.text("description", fallback: detail.text("name")) && Input.cents(amount) == Int((abs(detail.amount("amount")) * 100).rounded()) && category == detail.text("category") && CivilDate.day(date) == String(detail.text("actual_date", fallback: detail.text("date")).prefix(10)) && note == detail.text("notes", fallback: detail.text("note"))
    }
    private func track110(_ after: Record) {
        do { try store.logMovement(before: editing ? detail : [:], after: after, replacing: record.text("historyID110")) }
        catch { store.error = "Operazione eseguita, cronologia locale non salvata." }
    }
    private func populate(_ value: Record) {
        var r = value
        if store.isDemo { r = NativeUtilityDemo.enriched(r, state: store.state) }
        if store.isDemo, let payment = store.finance.record("plansV2").records("payments").first(where: { $0.integer("movementId") == r.integer("row") }) {
            r["financePlanId"] = payment["planId"]; r["financePlanPaymentId"] = payment["id"]; r["financePlanCompetenceMonths"] = payment["competenceMonths"]
        }
        included = !editing && r.flag("includedInSnapshot")
        detail = r; bill = NativeUtilityPeriodDraft(record: r); name = r.text("description", fallback: r.text("name")); amount = r.isEmpty ? "" : String(format: "%.2f", abs(r.amount("amount"))).replacingOccurrences(of: ".", with: ",")
        type = r.text("movement_type", fallback: r.text("type", fallback: "Spesa"))
        if r.text("notes").hasPrefix("Rimborso / restituzione:") || (type == "Spesa" && r.amount("amount") > 0) { type = "Rimborso" }
        account = r.text("account", fallback: "Trade Republic"); category = r.text("category", fallback: !editing && NativeFinanceCategories.current?.catalogVersion == 2 ? "" : "Altro")
        date = CivilDate.date(r.text("actual_date", fallback: r.text("date", fallback: CivilDate.day())))
        note = r.text("notes", fallback: r.text("note")); months = NativeExpenseRouting.coveredMonths(r)
        if !r.text("planPreset").isEmpty { destination = r.text("planPreset") } // FINANCE-ENTRY-SIMPLIFY: from «Paga con Nuova spesa»
        let mode = r.text("budgetTreatment", fallback: "auto")
        let legacySavings = type == "Rimborso" && mode == "auto" &&
            ["Assicurazione", "Bollo", "Manutenzione auto", "Dentista", "Straordinarie"].contains(category)
        refundDestination = mode == "savings" || legacySavings ? "savings" : "ordinary"
        treatment = editing ? r.text("budgetTreatment", fallback: "auto") : "ordinary"; recovery = r.text("recoveryMonths")
        recOriginal = recovery.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }.sorted()
        recStart = recOriginal.first ?? String(CivilDate.day(CivilDate.date(r.text("actual_date", fallback: r.text("date", fallback: CivilDate.day())))).prefix(7)); recCount = max(1, recOriginal.count)
        let recoverable = r.amount("recoveryAmount"); recoveryAmount = recoverable > 0 ? String(format: "%.2f", recoverable) : String(format: "%.2f", abs(r.amount("amount"))); counterpart = r.text("counterparty_account", fallback: r.text("counterpart", fallback: "Trade Republic"))
    }
    private func save() async {
        guard let cents = Input.cents(amount) else { return }
        if editing && type == "Spesa" && treatment == "recovery" {
            let spendMonth = String(CivilDate.day(date).prefix(7))
            if recStart < spendMonth { error = "Il primo mese non può precedere la spesa."; return }
        }
        if NativeFinanceCategories.current?.catalogVersion == 2 && !(editing && category == detail.text("category") && !detail.text("categoryId").isEmpty) && NativeFinanceCategories.current?.resolve(category,kind:NativeFinanceCategoryDoc.kinds(type)) == nil {
            error = "Scegli una categoria valida dal catalogo.";return
        }
        saving = true; defer { saving = false }
        var payload: Record = ["requestId": .string(requestID), "row": .int(record.integer("row")), "name": .string(name), "amount": .number(Double(cents) / 100), "type": .string(type),
            "account": .string(editing ? account : type == "Trasferimento" ? "Revolut" : "Trade Republic"), "category": .string(category), "date": .string(CivilDate.day(date)), "months": .int(months), "note": .string(note),
            "counterpart": .string(counterpart), "includedInSnapshot": .bool(included), "budgetTreatment": .string(isRefund ? refundDestination : (type == "Spesa" ? treatment : "auto"))]
        if !editing, let catalog=NativeFinanceCategories.current, let revision=catalog.catalogRevision, let identity=catalog.resolve(category,kind:NativeFinanceCategoryDoc.kinds(type)) {
            payload["categoryId"] = .string(identity.id)
            payload["expectedRevision"] = .int(revision)
        }
        if !editing && type == "Spesa" {
            guard routeReady && !destination.isEmpty else { error = "Verifica la destinazione prima di salvare."; return }
            payload.merge(NativeExpenseRouting.destination(destination)) { _, new in new }
            payload["competenceMonths"] = .int(months)
            payload["expectedAvailableCents"] = .int(quotedAvailable)
            payload.merge(bill.payload) { _, value in value }
            // REVIEW-95: savings and budget months chosen by the user (server 'recovery' policy).
            if bill.enabled {
                // BILL-PAST-MONTHS-2026-11-24: the plan pays what it set aside; of the rest, the savings part
                // and the budget months chosen from the current month on. Past months never change.
                let limit = destination == NativeExpenseRouting.ordinary ? cents : max(0, cents - quotedAvailable)
                let part = min(max(0, split.savings), max(0, limit))
                if part > 0 { payload["utilitySavingsCents"] = .int(part) }
                if limit - part > 0 { payload["billBudgetMonths"] = .array(split.chosenMonths(day: NativeExpenseSplit.billDay(CivilDate.day(date))).map { JSONValue.string($0) }) }
            } else if destination == NativeExpenseRouting.ordinary {
                var chosen = split; chosen.change(0, amount: cents)
                if let extra = chosen.payload(amount: cents, day: CivilDate.day(date)) { payload.merge(extra) { _, value in value } }
            } else if destination != NativeExpenseRouting.ordinary && destination != NativeExpenseRouting.savings {
                // Plan payment: the part not covered by the fund (amount − available) may go partly to budget months.
                if let extra = split.planPayload(uncovered: max(0, cents - quotedAvailable), day: CivilDate.day(date)) { payload.merge(extra) { _, value in value } }
            }
        }
        if treatment == "recovery" && type == "Spesa" {
            let unchanged = !recOriginal.isEmpty && recStart == recOriginal.first && recCount == recOriginal.count
            payload["recoveryMonths"] = .string(unchanged ? recOriginal.joined(separator: ", ") : Self.monthList(from: recStart, count: recCount).joined(separator: ", "))
            // The cap applies only now, never while typing.
            if let recover = Input.cents(recoveryAmount), recover > cents { recoveryAmount = String(format: "%.2f", Double(cents) / 100) }
            if !recoveryAmount.isEmpty { guard let recoverCents = Input.cents(recoveryAmount) else { error = "Importo di recupero non valido."; return }; payload["recoveryAmount"] = .number(Double(recoverCents) / 100) }
        }
        do {
            if !store.isDemo, !record.text("restoreID110").isEmpty {
                try await store.checkRestoration110(record, id: requestID)
                if let original = MovementReview110.restoredSplit(record),
                   destination != NativeExpenseRouting.ordinary || original != split {
                    throw Message(text: "Ripristina prima le quote originali. Potrai cambiarle dopo il recupero.")
                }
                if record.text("budgetTreatment") == "savings", (isRefund ? refundDestination != "savings" : destination != NativeExpenseRouting.savings) {
                    throw Message(text: "Seleziona Risparmi per ripristinare questa spesa.")
                }
            }
            if editing, !store.isDemo {
                guard let proof=NativeLedgerProof.command(detail,requestID:requestID),
                      let categoryId=(category == detail.text("category") ? detail.text("categoryId") : NativeFinanceCategories.current?.resolve(category,kind:NativeFinanceCategoryDoc.kinds(type))?.id),
                      !categoryId.isEmpty else { throw Message(text: "Sincronizza il catalogo e riapri il movimento prima di salvare.") }
                payload.merge(proof){_,value in value}
                payload["categoryId"] = .string(categoryId)
                let current = try await store.readDetailed("getMovement", args: [.int(record.integer("row"))], useCache: false).value.object
                guard current == detail else { throw Message(text: "Il movimento risulta modificato. Riaprilo prima di salvare.") }
            }
            try await store.perform(editing ? "editMovement" : type == "Spesa" && bill.enabled ? "saveUtilityBill" : "saveTransaction", payload); track110(payload); dismiss() }
        catch { self.error = NativeFailure.message(error, writing: true) }
    }
}


/// Month of Finanza as a glass chip in the title row; the menu moves one month back or forward.
struct NativeFinanceMonthChip: View {
    @EnvironmentObject var store: NativeStore
    /// FINANCE-MONTH-ONE-TAP-97: ‹ and › change month with one tap; the name opens a menu to pick a precise month.
    private var choices: [String] { (-12...6).map { String(CivilDate.adding($0, to: CivilDate.month() + "-01", component: .month).prefix(7)) } }
    private func distance(to month: String) -> Int {
        let a = Int(store.financeMonth.prefix(4))! * 12 + Int(store.financeMonth.suffix(2))!
        let b = Int(month.prefix(4))! * 12 + Int(month.suffix(2))!
        return b - a
    }
    var body: some View {
        HStack(spacing: NativeDesign.Space.none) {
            arrow("chevron.left", label: "Finanza, mese precedente", identifier: "finance-month-previous") { Task { await store.changeMonth(-1, finance: true) } }
            Menu {
                ForEach(choices.reversed(), id: \.self) { month in
                    Button(CivilDate.monthTitle(month)) { Task { await store.changeMonth(distance(to: month), finance: true) } }
                }
            } label: {
                Text(Self.label(store.financeMonth)).font(.subheadline.weight(.semibold)).lineLimit(1).fixedSize()
                    .foregroundStyle(Color.primary)
                    .frame(minHeight: NativeDesign.Layout.touchTarget)
                    .contentShape(Rectangle())
            }
            .accessibilityLabel("Mese: " + CivilDate.monthTitle(store.financeMonth))
            .accessibilityHint("Scegli un mese preciso")
            .accessibilityIdentifier("finance-month")
            arrow("chevron.right", label: "Finanza, mese successivo", identifier: "finance-month-next") { Task { await store.changeMonth(1, finance: true) } }
        }
        .frame(minHeight: NativeDesign.Layout.compactControl)
        .modifier(NativeGlass())
        .frame(minHeight: NativeDesign.Layout.touchTarget)
        .disabled(store.busy)
    }
    private func arrow(_ symbol: String, label: String, identifier: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).font(.footnote.weight(.semibold)).foregroundStyle(NativeDesign.financeGroups[0])
                .frame(width: NativeDesign.Layout.touchTarget * 0.75, height: NativeDesign.Layout.touchTarget)
                .contentShape(Rectangle())
        }
        .buttonStyle(NativePressStyle())
        .accessibilityLabel(label)
        .accessibilityIdentifier(identifier)
    }
    /// Short month (year only when it is not this year) so the chip never truncates next to the title.
    static func label(_ month: String) -> String {
        let short = CivilDate.monthAbbreviation(month)
        return month.prefix(4) == CivilDate.month().prefix(4) ? short : short + " " + String(month.prefix(4).suffix(2))
    }
}
