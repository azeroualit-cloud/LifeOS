import SwiftUI

enum NativeDesign {
    // No accent colour (UI-LOOK-92): interaction and selection are neutral, as
    // the iOS 26 glass. Colour belongs to section titles and to data (shifts).
    // GRAFITE-100 (Nas 5/12): the meaningful accent colours (sections, states, finance) stay as they are.
    static let accent = Color(uiColor: UIColor { trait in
        trait.userInterfaceStyle == .dark ? UIColor(red: 0.949, green: 0.949, blue: 0.969, alpha: 1) : UIColor(red: 0.110, green: 0.110, blue: 0.118, alpha: 1)
    })
    static let onAccent = Color(uiColor: .systemBackground)
    /// Contrast audit 24/11: switches «on» in a neutral grey. With the near-white accent the white knob vanished on
    /// the track in dark mode; grey keeps UI-LOOK-92 (no accent colour) and the knob stays visible.
    static let switchTint = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(white: 0.52, alpha: 1) : UIColor(red: 0.110, green: 0.110, blue: 0.118, alpha: 1) })
    // System grouped colours: they follow Increase Contrast and dark mode by themselves.
    /// GRAFITE-100: pure black canvas in dark. IPA-102 (Nas 7/12, «Apple non consiglia i bordi»): cards are a fill only,
    /// no outline, like the site; the fill is Apple's dark grouped grey (#1C1C1E) so a card still reads on black.
    static let canvas = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? .black : .systemGroupedBackground })
    static let surface = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.110, green: 0.110, blue: 0.118, alpha: 1) : .secondarySystemGroupedBackground })
    static let hairline = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(white: 0.17, alpha: 1) : UIColor.separator })
    static let hairlineWidth: CGFloat = 1
    /// The Dashboard keeps its hybrid look (rounder cards, soft shadow, no outline).
    static let hybridSurface = Color(uiColor: .secondarySystemGroupedBackground)
    static let hybridRadius: CGFloat = 21
    static let secondary = Color(uiColor: UIColor { traits in
        UIColor(white: traits.userInterfaceStyle == .dark ? 0.68 : 0.37, alpha: 1)
    })
    // Compensate the text base so the requested 80% opacity remains readable.
    static let pastCalendarSecondary = Color(uiColor: UIColor { traits in
        UIColor(white: traits.userInterfaceStyle == .dark ? 0.72 : 0.27, alpha: 1)
    })
    static let actionSurface = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(white: 0.17, alpha: 1) : .tertiarySystemFill })
    static let financeTitle = Color(uiColor: UIColor { trait in
        trait.userInterfaceStyle == .dark ? UIColor(red: 0.66, green: 0.78, blue: 1, alpha: 1) : UIColor(red: 0.09, green: 0.30, blue: 0.67, alpha: 1)
    })
    /// FITIA-GREEN-97 (user 28/11), confirmed 5/12: icons and buttons of Nutrizione/Salute in Fitia's green.
    /// Card titles of Salute are white (LOCardHeader); the colour lives on the icon only.
    static let nutritionTitle = Color(uiColor: UIColor { trait in
        trait.userInterfaceStyle == .dark ? UIColor(red: 0.20, green: 0.80, blue: 0.42, alpha: 1) : UIColor(red: 0.05, green: 0.45, blue: 0.20, alpha: 1)
    })
    static let foodGreen = Color(uiColor: UIColor { trait in
        trait.userInterfaceStyle == .dark ? UIColor(red: 0.20, green: 0.80, blue: 0.42, alpha: 1) : UIColor(red: 0.05, green: 0.45, blue: 0.20, alpha: 1)
    })
    /// SECTION-COLORS-97 (user choice B, 28/11): Attività yellow like a highlighter, Bloom indigo like ink.
    /// Light mode uses darker tints readable on white.
    static let tasksTitle = Color(uiColor: UIColor { trait in
        trait.userInterfaceStyle == .dark ? UIColor(red: 0.953, green: 0.784, blue: 0.294, alpha: 1) : UIColor(red: 0.50, green: 0.37, blue: 0.0, alpha: 1)
    })
    static let bloomTitle = Color(uiColor: UIColor { trait in
        trait.userInterfaceStyle == .dark ? UIColor(red: 0.561, green: 0.584, blue: 1.0, alpha: 1) : UIColor(red: 0.29, green: 0.31, blue: 0.78, alpha: 1)
    })
    static let nutritionCanvas = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark ? UIColor.black : .systemGroupedBackground
    })
    static let nutritionInput = Color(uiColor: UIColor { traits in
        guard traits.userInterfaceStyle == .dark else { return .secondarySystemGroupedBackground }
        return UIColor(white: traits.accessibilityContrast == .high ? 0.23 : 0.09, alpha: 1)
    })
    static let calendarCanvas = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark ? UIColor.black : .systemGroupedBackground
    })
    static let calendarTitle = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark ? UIColor(red: 0.95, green: 0.73, blue: 0.53, alpha: 1) : UIColor(red: 0.45, green: 0.31, blue: 0.14, alpha: 1)
    })
    // Contrast audit 24/11: system blue is 3.6:1 on the light canvas; the high-contrast blues read on every surface.
    static let calendarAccent = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.25, green: 0.61, blue: 1, alpha: 1) : UIColor(red: 0.0, green: 0.25, blue: 0.87, alpha: 1) })
    static func calendarNumber(size: CGFloat) -> Font { .system(size: size, weight: .medium, design: .default) }
    // GRAFITE-100: Salute uses the same canvas and card surface as every page.
    static let healthCanvas = canvas
    static let healthSurface = surface
    // Measured from the populated Apple Health dark reference; adapt in light mode.
    static let healthWeight = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark ? UIColor(red: 0.90, green: 0.45, blue: 0.98, alpha: 1) : UIColor(red: 0.50, green: 0.20, blue: 0.68, alpha: 1)
    })
    // Contrast audit 24/11: system orange is 2:1 on white; the light theme uses a darker orange (≥ 4.5:1).
    static let healthAccent = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? .systemOrange : UIColor(red: 0.72, green: 0.33, blue: 0.0, alpha: 1) })
    // IPA-102: macro colours as on the site (Nas 7/12): protein blue, carbohydrates amber, fat pink, fibre violet.
    // Dark #338ced #d28e05 #e24d8b #9887ef, light #1f6fd1 #a86a00 #c42a6d #6d58d6.
    static let macroProtein = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.200, green: 0.549, blue: 0.929, alpha: 1) : UIColor(red: 0.122, green: 0.435, blue: 0.820, alpha: 1) })
    static let macroCarbohydrate = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.824, green: 0.557, blue: 0.020, alpha: 1) : UIColor(red: 0.659, green: 0.416, blue: 0.000, alpha: 1) })
    static let macroFat = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.886, green: 0.302, blue: 0.545, alpha: 1) : UIColor(red: 0.769, green: 0.165, blue: 0.427, alpha: 1) })
    static let macroFibre = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.596, green: 0.529, blue: 0.937, alpha: 1) : UIColor(red: 0.427, green: 0.345, blue: 0.839, alpha: 1) })
    /// Track behind progress bars (#3a3a3c in dark).
    static let barTrack = Color(uiColor: .tertiarySystemFill)
    /// Over a goal: orange like the preview, never red (red is for outflows).
    static let overGoal = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? .systemOrange : UIColor(red: 0.62, green: 0.29, blue: 0.0, alpha: 1) })
    /// Goal reached / inside the recommended range; readable on white (4.5:1) and on black.
    /// CALORIE-CARD-FITIA-97: food fills in Fitia's green, what is not yet completed in Fitia's yellow, empty track in
    /// Fitia's grey. Text titles keep `nutritionTitle` (darker, readable on white).
    static let nutritionFill = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.20, green: 0.80, blue: 0.42, alpha: 1) : UIColor(red: 0.13, green: 0.72, blue: 0.38, alpha: 1) })
    static let nutritionUnder = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 1.0, green: 0.76, blue: 0.10, alpha: 1) : UIColor(red: 0.96, green: 0.70, blue: 0.0, alpha: 1) })
    static let nutritionTrack = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(white: 0.26, alpha: 1) : UIColor(white: 0.91, alpha: 1) })
    static let goalMet = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.20, green: 0.80, blue: 0.42, alpha: 1) : UIColor(red: 0.10, green: 0.47, blue: 0.22, alpha: 1) })
    /// Dots and tracks with nothing logged: at least 3:1 on the card.
    static let emptyMark = Color(uiColor: UIColor { UIColor(white: $0.userInterfaceStyle == .dark ? 0.47 : 0.50, alpha: 1) })
    /// Estimates and forecasts (FINANCE-PALETTE-2026-11-21 cyan, also used by the weight forecast).
    static let estimate = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark ? UIColor(red: 0.36, green: 0.77, blue: 0.88, alpha: 1) : UIColor(red: 0.0, green: 0.45, blue: 0.56, alpha: 1)
    })
    /// Finance "Monocromo" palette (FINANCE-PALETTE-2026-11-21): four salary groups and four budget shades.
    /// In light mode the same hues are darkened so they stay readable on white.
    static let financeGroups: [Color] = [(0x6f8bc4, 0x4e6da7), (0x93aee6, 0x6c8bc5), (0xb9d0ff, 0x8aa9e3), (0xe3ecff, 0xc4d4f2)].map { dark, light in
        Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? hex(dark) : hex(light) })
    }
    /// Salary map only (SALARY-MAP-COLORS-2026-11-23): Impegni, Messo da parte, Speso, Libero as four distinct hues.
    /// Light mode: deep fills with white text (≥ 4.5:1); dark mode: light fills with near-black text.
    /// IPA-102: Libero is the site green (#4cc38a); 6-15 the life areas and 16-18 «Per natura», same hues as the site.
    static let salaryGroups: [Color] = [(0xb9a0f2, 0x6d4bbf), (0xf2b65c, 0x9a5d0c), (0xf08c82, 0xb03a32), (0x4cc38a, 0x2b7a4f), (0x7fc8e8, 0x1f6f8f), (0xe79ad0, 0xa03a86),
                                        (0x338ced, 0x1f6fd1), (0xe76624, 0xb34a12), (0xd28e05, 0xa86a00), (0x9887ef, 0x6d58d6), (0x22b8cf, 0x137f90),
                                        (0xe24d8b, 0xc42a6d), (0xff9f6b, 0xc0612a), (0xc9ced8, 0x6b7079), (0xeb6263, 0xb33a3b), (0x8a8f98, 0x5c6068),
                                        (0x7c8db0, 0x4e5f82), (0xd28e05, 0xa86a00), (0xc9ced8, 0x6b7079)].map { dark, light in
        Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? hex(dark) : hex(light) })
    }
    static let salaryGroupText: [Color] = Array(repeating: Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(white: 0.07, alpha: 1) : .white }), count: 19)
    static let financeBudget: [Color] = [(0xa8c7ff, 0x6c8bc5), (0x8aa9e3, 0x4e6da7), (0x6c8bc5, 0x3b5a94), (0x4e6da7, 0x2a4880)].map { dark, light in
        Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? hex(dark) : hex(light) })
    }
    /// Text on the lighter finance tiles.
    static let financeTileText = Color(uiColor: UIColor(white: 0.06, alpha: 1))
    /// REVIEW-95C: the part of the month gone by, a soft band under the spending in the budget bar.
    static let financePace = financeBudget[0].opacity(0.38)
    private static func hex(_ value: Int) -> UIColor {
        UIColor(red: CGFloat((value >> 16) & 0xff) / 255, green: CGFloat((value >> 8) & 0xff) / 255, blue: CGFloat(value & 0xff) / 255, alpha: 1)
    }
    static let healthGray = Color(uiColor: .systemGray)
    static let healthHistoricalBar = healthGray.opacity(0.28)
    static let healthTrend = Color(uiColor: .label)
    static let inset = Color.primary.opacity(0.045)
    // Financial direction only: red = outflow/decline, green = available/inflow/growth.
    static let financialRed = Color(uiColor: UIColor { trait in
        trait.userInterfaceStyle == .dark ? UIColor(red: 0.83, green: 0.57, blue: 0.56, alpha: 1) : UIColor(red: 0.63, green: 0.29, blue: 0.28, alpha: 1)
    })
    static let financialGreen = Color(uiColor: UIColor { trait in
        trait.userInterfaceStyle == .dark ? UIColor(red: 0.55, green: 0.73, blue: 0.63, alpha: 1) : UIColor(red: 0.22, green: 0.45, blue: 0.33, alpha: 1)
    })
    /// Golden-ratio scale (GOLDEN-01-IOS-2026-11-21): 2, 5, 8, 13, 21, 34 with the
    /// 16 pt iOS screen gutter; rows 55 pt (34 x 1.618). Build 93 preview values.
    enum Space {
        static let none: CGFloat = 0
        static let hairline: CGFloat = 1
        static let xxs: CGFloat = 2
        static let xs: CGFloat = 5
        static let small: CGFloat = 8
        static let medium: CGFloat = 13
        static let large: CGFloat = 16
        static let xLarge: CGFloat = 21
        static let section: CGFloat = 21 // was 34: user asked for less padding (22/11/2026)
        static let bottom: CGFloat = 34
    }
    enum Layout {
        static let bloomPagerHeight: CGFloat = 400
        static let bloomGridMinimum: CGFloat = 150
        static let bloomThumbnailHeight: CGFloat = 128
        static let bloomMarkdownFirstColumn: CGFloat = 140
        static let bloomMarkdownColumn: CGFloat = 220
        static let bloomMapFitTop: CGFloat = 72
        static let bloomMapFitSide: CGFloat = 48
        static let bloomMapFitBottom: CGFloat = 88
        // Finance amount remains prominent without dominating the screen.
        static let budgetAmount: CGFloat = 40
        static let screenInset = Space.large
        static let listInset = Space.large
        static let cardInset = Space.large // was xLarge: less padding (22/11/2026)
        static let compactCardInset = Space.large
        /// Top and bottom inset of every card: 16 on every side (SPACING-SYSTEM-2026-11-23).
        static let cardInsetVertical = Space.large
        static let groupedInset = Space.large
        static let nutritionInputLine: CGFloat = 32
        static let nutritionFieldHeight: CGFloat = 72
        static let financeTile: CGFloat = 72
        /// Bottom glass actions, drawn and touched at 44 pt (DESIGN-PASS-94).
        static let bottomAction: CGFloat = 44
        /// Drawn height of buttons inside cards, pills and chips; the touch area stays touchTarget.
        static let compactControl: CGFloat = 34 // fixed: never derived from section spacing (it became 21 by mistake)
        /// Side inset of the floating tab bar; bottom actions use the same, so their edges align.
        static let tabBarInset: CGFloat = Space.xLarge
        /// Glass circle of the Finanza actions (preview 93).
        static let actionCircle: CGFloat = 55
        static let quickRow: CGFloat = 55
        static let nutritionKcalColumn: CGFloat = 64
        /// Segment height; with its 2 pt glass rim the switch is drawn at compactControl (34 pt).
        static let segmentHeight: CGFloat = 34
        static let bloomSectionSwitch: CGFloat = 200
        static let bloomRowThumbnail: CGFloat = 60
        /// Fixed room for the floating system tab bar where a screen must not
        /// depend on the bottom safe area (Calendar month).
        static let tabBarClearance: CGFloat = 88
        static let bloomRowHeight: CGFloat = 76
        static let bloomListDivider: CGFloat = 88
        static let touchTarget: CGFloat = 44
        static let toolbarVisual: CGFloat = 36
        /// TITLES-A-97: the capsule in the middle of every top bar has one fixed width.
        static let topCapsule: CGFloat = 220
        static let nutritionGlyphWidth: CGFloat = 18
        static let nutritionGlyphHeight: CGFloat = 20
        static let nutritionGlyphStroke: CGFloat = 1.6
        static let healthSummaryRow: CGFloat = 132
        static let healthSummaryGap: CGFloat = 10
        static let healthSummaryChartWidth: CGFloat = 80
        static let healthSummaryChartHeight: CGFloat = 50
        static let healthOverviewChart: CGFloat = 88
        static let healthSelectionCaptionHeight: CGFloat = 28
        static let swipeAction: CGFloat = 74 // FOOD-DIARY-SWIPE-98: one revealed swipe button
        static let rowHeight: CGFloat = 44 // DESIGN-PASS-94: tappable rows 44 pt (was 55)
        static let iconTile: CGFloat = 34
        static let tabHeight: CGFloat = 52
        static let primaryAction: CGFloat = 55
        static let healthChartHeight: CGFloat = 200
        static let categoryWidth: CGFloat = 88
        static let navigationInset = Space.large
        static let pastDayOpacity = 0.80
        static let activityDescriptionHeight: CGFloat = 90
        static let shiftBrushWidth: CGFloat = 44
        static let shiftProgressWidth: CGFloat = 144
        static let shiftProgressHeight: CGFloat = 8
        static let healthBarRadius: CGFloat = 2
        static let calendarDayNumber: CGFloat = 26
        // NUTRITION-STATS-103: Statistiche rows and detail.
        static let statsValueColumn: CGFloat = 120
        static let statsSparkHeight: CGFloat = 44
        static let statsChartHeight: CGFloat = 220
        static let statsDayCell: CGFloat = 40
        static let statsPillWidth: CGFloat = 112
        static let selectionLine: CGFloat = 2
        static let datePickerSheetHeight: CGFloat = 480
        static let allDayChipWidth: CGFloat = 200
        static let agendaIndent: CGFloat = 12
        static let calendarDateNumber: CGFloat = 20
        static let calendarDateLine: CGFloat = 28
        static let calendarMonthDayHeight: CGFloat = 72
        static let calendarDayHeight: CGFloat = 60
        static let calendarMarker: CGFloat = 3
        static let statusDot: CGFloat = 6
        static let scrollClearance = Space.bottom + Space.large
        /// Height of the floating tab bar plus a gap: where the floating action pill sits (ICONS-100).
        static let floatingActionsLift: CGFloat = 12
        /// APPLE-POLISH-109: square box of every glyph in the floating pill.
        static let floatingGlyph: CGFloat = 22
    }
    enum Motion {
        static let introDuration = 0.65
        static let introTickNanoseconds: UInt64 = 20_000_000
        static let pressDuration = 0.18
        static let selectionDuration = 0.16
        static let chartSelectionHoldDuration = 0.25
        static let layoutDuration = 0.26
        static let calendarDebounce: UInt64 = 180_000_000
        static let navigationResponse = 0.30
        static let navigationDamping = 0.82
        static let navigationPressResponse = 0.20
        static let navigationPressScale: CGFloat = 0.94
        static let navigationSelectionOpacity = 0.12
        static let pressedScale: CGFloat = 0.97 // APPLE-POLISH-109: was 0.985, too faint to feel
        /// APPLE-POLISH-109: Apple springs without bounce (Nas: niente rimbalzi) for layout and press.
        static let layout = Animation.smooth(duration: layoutDuration)
        static let press = Animation.spring(response: 0.28, dampingFraction: 1)
        static let pressedOpacity = 0.75
    }
    static let warning = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark ? UIColor(red: 0.95, green: 0.68, blue: 0.25, alpha: 1) : UIColor(red: 0.52, green: 0.28, blue: 0.02, alpha: 1)
    })
    // Contrast audit 24/11: system red is 3.2:1 on the light canvas; high-contrast reds as text.
    /// EVENT-TYPES-CUSTOM-97: colours of the user's event types, the same hex values as the site.
    static func eventColor(_ name: String) -> Color {
        let rgb: (Double, Double, Double)
        switch name {
        case "pink": rgb = (0.898, 0.498, 0.651)
        case "blue": rgb = (0.310, 0.608, 0.902)
        case "green": rgb = (0.400, 0.800, 0.439)
        case "orange": rgb = (0.961, 0.627, 0.235)
        case "yellow": rgb = (0.953, 0.784, 0.294)
        case "teal": rgb = (0.298, 0.765, 0.765)
        case "grey": rgb = (0.541, 0.553, 0.588)
        default: rgb = (0.663, 0.482, 0.878)
        }
        return Color(red: rgb.0, green: rgb.1, blue: rgb.2)
    }
    /// TASKS-SWIPE-97: swipe «Elimina» in the system red, so it reads in dark mode too (the app tint made it grey).
    static let swipeDelete = Color(uiColor: .systemRed)
    static let swipeEdit = Color(uiColor: .systemGray)
    static let danger = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 1, green: 0.41, blue: 0.38, alpha: 1) : UIColor(red: 0.80, green: 0.0, blue: 0.07, alpha: 1) })
    static let success = financialGreen
    static let gap = Space.large
    static let cardRadius: CGFloat = 13 // GRAFITE-100: was 21 (golden scale)
    /// Soft card shadow (Fitia-like, 23/11/2026): visible on light backgrounds, a deeper hint in dark mode.
    static let cardShadow = Color.clear // APPLE-POLISH-109: iOS grouped cards are flat in light mode too
    static let cardShadowRadius: CGFloat = 13
    static let cardShadowOffset: CGFloat = 5
    static let controlRadius: CGFloat = 13
    /// APPLE-POLISH-109: icon tiles tinted with their own colour (Settings, Wallet), not grey.
    static let tintedTile = 0.16
    static let dayRadius: CGFloat = 13
    static let badgeRadius: CGFloat = 5 // golden scale
    static let progressRadius: CGFloat = 3
    static let heading = Font.system(.headline, weight: .semibold)
    static let value = Font.system(.title, weight: .semibold)
    static func budgetValue(size: CGFloat) -> Font { Font.system(size: size, weight: .semibold) }
    static let body = Font.system(.body, weight: .regular)
    static let metadata = Font.system(.footnote, weight: .regular)
    static let symbol = Font.system(.body, weight: .semibold)
    /// ICONE (Nas 10/12): simboli spessi stile Apple, non più sottili — il peso light rendeva
    /// pill, chip e icone della Home troppo fini rispetto a riferimenti come FitBee.
    static let symbolWeight = Font.Weight.semibold
    static let iconBox: CGFloat = 28
}

/// Every Toggle of the app: system switch with the neutral switch tint (set once at the root).
struct NativeSwitchStyle: ToggleStyle {
    func makeBody(configuration: Configuration) -> some View {
        Toggle(configuration).toggleStyle(.switch).tint(NativeDesign.switchTint)
    }
}

extension NativeDesign {
    /// Colori di Passi e Allenamenti (mockup 13/12: teal e viola, come i colori dei dati del sito).
    static let statsSteps = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.176, green: 0.831, blue: 0.749, alpha: 1) : UIColor(red: 0.039, green: 0.510, blue: 0.455, alpha: 1) })
    static let statsTraining = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.902, green: 0.451, blue: 0.980, alpha: 1) : UIColor(red: 0.608, green: 0.176, blue: 0.690, alpha: 1) })
}
