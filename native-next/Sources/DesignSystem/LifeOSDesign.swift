import SwiftUI

// LifeOS design system (UI-FRAMEWORK-92, UI-LOOK-92).
// Reference: https://claude.ai/artifact/6CtaaD5n3hffmLWL1KSsXs
// Screens compose these components; colours, shapes and bar spacing live here
// and in NativeDesign. scripts/check-design-system.py keeps new screen code
// from drawing its own.

/// Section colours used only for a card's title, icon and its own bars, in the
/// style of Apple Health. Values are the production ones.
enum LOSection {
    case calendar, finance, nutrition, weight, tasks, bloom, neutral

    /// Card titles are white on every page; the section colour lives on the icon only (Nas 5/12).
    var titleColor: Color { .primary }
    var color: Color {
        switch self {
        case .calendar: return NativeDesign.calendarTitle
        case .finance: return NativeDesign.financeTitle
        case .nutrition: return NativeDesign.nutritionTitle
        case .weight: return NativeDesign.healthWeight
        case .tasks: return NativeDesign.tasksTitle
        case .bloom: return NativeDesign.bloomTitle
        case .neutral: return .primary
        }
    }
}

/// TITLES-A-97 (user choice 28/11): the top of every main screen is one row — a round button, a capsule of
/// fixed width in the middle (date, month or day with ‹ ›, or a switch), a round button. No second row.
struct LOTopBar<Leading: View, Center: View, Trailing: View>: View {
    @ViewBuilder let leading: () -> Leading
    @ViewBuilder let center: () -> Center
    @ViewBuilder let trailing: () -> Trailing
    var body: some View {
        HStack(spacing: NativeDesign.Space.none) {
            leading().frame(width: NativeDesign.Layout.touchTarget, height: NativeDesign.Layout.touchTarget)
            Spacer(minLength: NativeDesign.Space.small)
            center()
            Spacer(minLength: NativeDesign.Space.small)
            trailing().frame(width: NativeDesign.Layout.touchTarget, height: NativeDesign.Layout.touchTarget)
        }
        .frame(minHeight: NativeDesign.Layout.touchTarget)
    }
}
/// The middle capsule: same width and height everywhere, glass like the round buttons.
struct LOTopCapsule<Content: View>: View {
    /// Optional fill inside the capsule, under the text (the Dashboard shift progress, SHIFT-IN-CAPSULE-97).
    var fill: AnyView? = nil
    @ViewBuilder let content: () -> Content
    var body: some View {
        content()
            .font(.subheadline.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.75)
            .frame(width: NativeDesign.Layout.topCapsule, height: NativeDesign.Layout.toolbarVisual)
            .background { if let fill { fill.clipShape(Capsule()) } }
            .modifier(NativeGlass())
            .frame(height: NativeDesign.Layout.touchTarget)
    }
}
/// ‹ title › inside the capsule; the title can do something (back to today, choose a month).
struct LOTopStepper: View {
    let title: String
    var titleIdentifier = ""
    var titleLabel: String? = nil
    var previousLabel = "Precedente"
    var nextLabel = "Successivo"
    var previousIdentifier = "top-previous"
    var nextIdentifier = "top-next"
    var nextDisabled = false
    let previous: () -> Void
    let next: () -> Void
    var onTitle: (() -> Void)? = nil
    var body: some View {
        LOTopCapsule {
            HStack(spacing: NativeDesign.Space.none) {
                arrow("chevron.left", previousLabel, previousIdentifier, action: previous)
                Group {
                    if let onTitle {
                        Button(action: onTitle) { Text(title).frame(maxWidth: .infinity, minHeight: NativeDesign.Layout.touchTarget).contentShape(Rectangle()) }
                            .buttonStyle(NativePressStyle())
                    } else {
                        Text(title).frame(maxWidth: .infinity)
                    }
                }
                .foregroundStyle(Color.primary)
                .accessibilityLabel(titleLabel ?? title)
                .accessibilityAddTraits(.isHeader)
                .accessibilityIdentifier(titleIdentifier)
                arrow("chevron.right", nextLabel, nextIdentifier, action: next).disabled(nextDisabled)
            }
        }
    }
    private func arrow(_ symbol: String, _ label: String, _ identifier: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).font(.footnote.weight(.semibold)).foregroundStyle(NativeDesign.secondary)
                .frame(width: NativeDesign.Layout.touchTarget * 0.8, height: NativeDesign.Layout.touchTarget)
                .contentShape(Rectangle())
        }
        .buttonStyle(NativePressStyle())
        .accessibilityLabel(label)
        .accessibilityIdentifier(identifier)
    }
}

/// SECTION-COLORS-97: the page title in the section colour (inline navigation bars).
struct LOSectionTitle: ViewModifier {
    let title: String
    let section: LOSection
    func body(content: Content) -> some View {
        content.toolbar {
            ToolbarItem(placement: .principal) {
                Text(title).font(.headline).foregroundStyle(section.color).accessibilityAddTraits(.isHeader)
            }
        }
    }
}

/// Card header, the same on every card (DESIGN-PASS-94): coloured icon and title on the left,
/// an optional value and chevron on the right. No forced 44 pt height: the whole card is the tap.
struct LOCardHeader: View {
    let title: String
    let systemImage: String
    var section: LOSection = .neutral
    var showsChevron = false
    var trailing: String? = nil
    /// SPACING-SYSTEM-98: false when the header shares a row with other controls (that row takes the gap).
    var contentGap = true

    var body: some View {
        HStack(spacing: NativeDesign.Space.small) {
            Label { Text(title).foregroundStyle(section.titleColor) } icon: { LOSymbol(name: systemImage).foregroundStyle(section.color) }
                .font(.headline)
                .lineLimit(1)
            Spacer(minLength: NativeDesign.Space.small)
            if let trailing {
                Text(trailing).font(.footnote).foregroundStyle(NativeDesign.secondary).monospacedDigit()
                    .lineLimit(1).minimumScaleFactor(0.8)
            }
            if showsChevron {
                Image(systemName: "chevron.right")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(.tertiary)
                    .accessibilityHidden(true)
            }
        }
        // SPACING-SYSTEM-98: 13 pt from the header to the card content (8 from the card stack + 5 here).
        .padding(.bottom, contentGap ? NativeDesign.Space.xs : NativeDesign.Space.none)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }
}

/// Label for Liquid Glass buttons: neutral text, icon in the section colour.
struct LOActionLabel: View {
    let title: String
    let systemImage: String
    var section: LOSection = .neutral

    var body: some View {
        HStack(spacing: NativeDesign.Space.small) {
            LOSymbol(name: systemImage)
                .foregroundStyle(section == .neutral ? Color.primary : section.color)
                .accessibilityHidden(true)
            Text(title).foregroundStyle(.primary).lineLimit(1).minimumScaleFactor(0.8)
        }
        .font(.subheadline.weight(.semibold))
    }
}

/// The only button look of the app: Liquid Glass, capsule, neutral label.
/// `prominent` widens the button to fill its container (bottom actions).
struct LOGlassButtonStyle: ButtonStyle {
    var fillsWidth = false
    /// Inside a card: full width but touch-target height, not the taller bottom-action height.
    var compact = false
    @Environment(\.nativeReduceMotion) private var reduceMotion
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        // Drawn at 44 pt as a bottom action, 34 pt elsewhere; the touch area is always 44 pt.
        configuration.label
            .padding(.horizontal, NativeDesign.Space.large)
            .frame(maxWidth: fillsWidth ? .infinity : nil, minHeight: fillsWidth ? NativeDesign.Layout.bottomAction : NativeDesign.Layout.compactControl)
            .modifier(NativeGlass())
            .frame(minHeight: NativeDesign.Layout.touchTarget)
            .contentShape(Rectangle())
            .opacity(isEnabled ? (configuration.isPressed ? NativeDesign.Motion.pressedOpacity : 1) : 0.45)
            .scaleEffect(configuration.isPressed && !reduceMotion ? NativeDesign.Motion.pressedScale : 1)
            .animation(reduceMotion ? nil : .easeOut(duration: NativeDesign.Motion.selectionDuration), value: configuration.isPressed)
    }
}

extension View {
    /// Pinned actions above the tab bar. On iOS 26 the system bar area keeps the
    /// scroll-edge effect and no background is drawn (no black band behind it).
    @ViewBuilder func loBottomActions<Actions: View>(@ViewBuilder _ actions: () -> Actions) -> some View {
        // Same side inset as the floating tab bar (21 pt), so both edges line up.
        let bar = HStack(spacing: NativeDesign.Space.small) { actions() }
            .padding(.horizontal, NativeDesign.Layout.tabBarInset)
            .padding(.vertical, NativeDesign.Space.small)
        if #available(iOS 26.0, *) {
            self.safeAreaBar(edge: .bottom, spacing: NativeDesign.Space.none) { bar }
        } else {
            self.safeAreaInset(edge: .bottom, spacing: NativeDesign.Space.none) { bar.background(.bar) }
        }
    }
}

/// One value of a statistics grid.
struct LOStat: Identifiable {
    let id: String
    let title: String
    let value: String
    let unit: String
    var accessibilityHint: String? = nil
    /// Extra spoken context (e.g. the date of the value), not shown on screen.
    var accessibilityContext: String? = nil
}

/// Up to six values in one card, three per row, separated by hairlines.
/// With accessibility text sizes the grid becomes a single column.
struct LOStatGrid: View {
    let stats: [LOStat]
    var onSelect: ((LOStat) -> Void)? = nil
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let columns = typeSize.isAccessibilitySize ? 1 : 3
        let rows = stride(from: 0, to: stats.count, by: columns).map { Array(stats[$0..<min($0 + columns, stats.count)]) }
        VStack(spacing: NativeDesign.Space.none) {
            ForEach(Array(rows.enumerated()), id: \.offset) { index, row in
                if index > 0 { Divider().padding(.horizontal, NativeDesign.Space.medium) }
                HStack(alignment: .top, spacing: NativeDesign.Space.none) {
                    ForEach(Array(row.enumerated()), id: \.element.id) { column, stat in
                        if column > 0 { Divider().padding(.vertical, NativeDesign.Space.medium) }
                        cell(stat)
                    }
                    if row.count < columns { ForEach(row.count..<columns, id: \.self) { _ in Color.clear.frame(maxWidth: .infinity) } }
                }
            }
        }
        .padding(.vertical, NativeDesign.Layout.cardInsetVertical)
        .modifier(NativeSurface())
    }

    private func spokenLabel(_ stat: LOStat) -> String {
        var parts: [String] = [stat.title]
        parts.append(stat.unit.isEmpty ? stat.value : stat.value + " " + stat.unit)
        if let context = stat.accessibilityContext { parts.append(context) }
        return parts.joined(separator: ", ")
    }

    @ViewBuilder private func cell(_ stat: LOStat) -> some View {
        let content = VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
            Text(stat.title).font(.footnote.weight(.medium)).foregroundStyle(NativeDesign.secondary)
                .lineLimit(1).minimumScaleFactor(0.8)
            HStack(alignment: .firstTextBaseline, spacing: NativeDesign.Space.xs) {
                Text(stat.value).font(.headline.weight(.semibold)).monospacedDigit().foregroundStyle(.primary)
                    .lineLimit(1).minimumScaleFactor(0.7)
                if !stat.unit.isEmpty { Text(stat.unit).font(.footnote).foregroundStyle(NativeDesign.secondary).lineLimit(1) }
            }
        }
        .frame(maxWidth: .infinity, minHeight: NativeDesign.Layout.touchTarget, alignment: .leading)
        .padding(.horizontal, NativeDesign.Space.medium)
        .padding(.vertical, NativeDesign.Space.small)
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spokenLabel(stat))
        // The caller's id is used as-is (e.g. "health-summary-tdee") so existing
        // identifiers survive the move to the grid.
        if let onSelect {
            Button { onSelect(stat) } label: { content }
                .buttonStyle(NativePressStyle())
                .accessibilityHint(stat.accessibilityHint ?? "Apre il dettaglio")
                .accessibilityIdentifier(stat.id)
        } else {
            content.accessibilityIdentifier(stat.id)
        }
    }
}

/// A row of up to four equal shortcuts (icon over label) in one card.
struct LOQuickItem: Identifiable {
    let id: String
    let title: String
    let systemImage: String
    let action: () -> Void
}

struct LOQuickRow: View {
    let items: [LOQuickItem]
    var section: LOSection = .neutral
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(spacing: NativeDesign.Space.none))
            : AnyLayout(HStackLayout(spacing: NativeDesign.Space.none))
        layout {
            ForEach(items) { item in
                Button(action: item.action) {
                    VStack(spacing: NativeDesign.Space.xs) {
                        Image(systemName: item.systemImage).font(.headline)
                            .foregroundStyle(section == .neutral ? Color.primary : section.color)
                            .accessibilityHidden(true)
                        Text(item.title).font(.footnote.weight(.medium)).foregroundStyle(.primary)
                            .lineLimit(1).minimumScaleFactor(0.8)
                    }
                    .frame(maxWidth: .infinity, minHeight: NativeDesign.Layout.quickRow)
                    .contentShape(Rectangle())
                }
                .buttonStyle(NativePressStyle())
                .accessibilityIdentifier(item.id)
            }
        }
        .padding(NativeDesign.Space.xs)
        .background(NativeDesign.surface, in: RoundedRectangle(cornerRadius: NativeDesign.cardRadius, style: .continuous))
    }
}

/// Glass pill that shows the active filter and opens a native menu.
struct LOFilterPill<Options: View>: View {
    let title: String
    let value: String
    let isActive: Bool
    let identifier: String
    @ViewBuilder let menu: () -> Options

    var body: some View {
        Menu(content: menu) {
            HStack(spacing: NativeDesign.Space.xs) {
                Text(isActive ? value : title + ": " + value).lineLimit(1)
                Image(systemName: "chevron.down").font(.footnote.weight(.semibold)).foregroundStyle(.secondary)
            }
            .font(.subheadline.weight(.medium))
            .foregroundStyle(.primary)
            .padding(.horizontal, NativeDesign.Space.medium)
            .frame(minHeight: NativeDesign.Layout.compactControl)
            // Flat capsule: a glass shadow inside list rows rendered as a grey band under the pills.
            .background(Capsule().fill(Color(uiColor: .secondarySystemGroupedBackground)))
            .overlay(Capsule().strokeBorder(Color(uiColor: .separator).opacity(0.5), lineWidth: 0.5))
            .frame(minHeight: NativeDesign.Layout.touchTarget)
            .contentShape(Rectangle())
        }
        .accessibilityLabel(title + ", " + value)
        .accessibilityIdentifier(identifier)
    }
}

/// SF Symbol or one of the app's own glyphs ("lifeos." prefix, drawn by NativeSymbol).
struct LOSymbol: View {
    let name: String
    @ScaledMetric(relativeTo: .body) private var box = NativeDesign.iconBox
    var body: some View {
        Group {
            if name.hasPrefix("lifeos.") { NativeSymbol(symbol: name) } else { Image(systemName: name).fontWeight(NativeDesign.symbolWeight) }
        }
        .frame(width: box, height: box)
    }
}

/// Two or three exclusive choices in a glass capsule (native segmented look).
/// Each segment keeps its own accessibility identifier for UI tests.
struct LOSegmented: View {
    let options: [(title: String, id: String)]
    @Binding var selection: String
    var identifierPrefix = "segment-"

    var body: some View {
        HStack(spacing: NativeDesign.Space.none) {
            ForEach(Array(options.enumerated()), id: \.offset) { _, option in
                let selected = selection == option.title
                Button { selection = option.title } label: {
                    Text(option.title).font(.subheadline.weight(selected ? .semibold : .regular))
                        .foregroundStyle(Color.primary)
                        .lineLimit(1).minimumScaleFactor(0.8)
                        .frame(maxWidth: .infinity, minHeight: NativeDesign.Layout.segmentHeight)
                        .background { if selected { Capsule().fill(NativeDesign.surface).overlay(Capsule().strokeBorder(NativeDesign.hairline, lineWidth: NativeDesign.hairlineWidth)) } }
                        // The capsule is 36 pt; the touch target stays 44 pt (HIG).
                        .frame(minHeight: NativeDesign.Layout.touchTarget)
                        .contentShape(Rectangle())
                }
                .buttonStyle(NativePressStyle())
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(option.title)
                .accessibilityIdentifier(identifierPrefix + option.id)
                .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
                .accessibilityAction { selection = option.title }
            }
        }
        .padding(.horizontal, NativeDesign.Space.xxs)
        .background { Capsule().fill(.clear).modifier(NativeGlass(interactive: false)).frame(height: NativeDesign.Layout.segmentHeight + NativeDesign.Space.xxs * 2) }
    }
}

/// Glass container with rounded corners for floating control groups (map tools).
struct LOGlassPanel: ViewModifier {
    @ViewBuilder func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: NativeDesign.Layout.touchTarget / 2, style: .continuous)
        if #available(iOS 26.0, *) { content.glassEffect(.regular.interactive(), in: shape) }
        else { content.background(.regularMaterial, in: shape) }
    }
}

// GRAFITE-SHEETS-100 (Nas 5/12): every popup is Grafite like the pages: pure black canvas, near-black rows,
// grabber visible, same corner radius. Apple HIG: sheets keep system behaviour (detents, grabber, dismiss).
struct LOSheetStyle: ViewModifier {
    func body(content: Content) -> some View {
        content
            .presentationBackground(NativeDesign.canvas)
            .presentationCornerRadius(NativeDesign.cardRadius + NativeDesign.Space.small)
            .presentationDragIndicator(.visible)
            .toolbarBackground(NativeDesign.canvas, for: .navigationBar)
    }
}
extension View {
    /// Grafite look for any sheet: put it on the sheet's root view (inside the NavigationStack if there is one).
    func loSheet() -> some View { modifier(LOSheetStyle()) }
}

/// Form with Grafite rows (near-black fill on the black canvas). Use instead of `Form`.
struct LOForm<Content: View>: View {
    @ViewBuilder var content: () -> Content
    var body: some View {
        Form {
            Group { content() }.listRowBackground(NativeDesign.surface)
        }
        .scrollContentBackground(.hidden)
        .background(NativeDesign.canvas)
        .loSheet()
    }
}
