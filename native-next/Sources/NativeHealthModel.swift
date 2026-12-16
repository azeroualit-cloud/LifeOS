import Foundation

struct HealthDay: Identifiable, Equatable {
    let date: Date
    var weight: Double?
    var calories: Double?
    var id: Date { date }
}
struct HealthPoint: Identifiable {
    let date: Date
    let value: Double
    var id: Date { date }
}
struct HealthEstimate {
    let tdee: Double
    /// Recent recorded intake for the default future scenario, not the calibration mean.
    let averageIntake: Double
    let startWeight: Double
    let lastDate: Date
    let days: Int
    var firstDate: Date? = nil
    var weighIns: Int = 0
    var loggedDays: Int = 0
    var imputedDays: Int = 0
    var scenarioUsesCalibrationIntake: Bool = false
    var calibrationIntake: Double = 0
    /// Sensitivity to filling missing days 500 kcal higher/lower; not a confidence interval.
    var missingDaySensitivity: Double = 0
    /// Criteria actually used (TDEE screen explanation).
    var energyPerKG: Double = NativeHealthMath.energyPerKG
    /// Measured change between the first and last weigh-in of the window.
    var weightChange: Double = 0
}

/// User-adjustable TDEE criteria (TDEE screen, build 93). The defaults are the
/// calibration used since TDEE-LAST-WEIGH-IN-2026-11-12: 14 days back from the
/// last weigh-in, 7,700 kcal/kg, at most 10% of days without calories, median slope.
struct NativeTDEECriteria: Codable, Equatable {
    enum Slope: String, Codable, CaseIterable { case median, regression }
    var days = 14
    var energyPerKG = 7700.0
    var maxMissingPercent = 10
    var slope: Slope = .median

    static let standard = NativeTDEECriteria()
    static let dayRange = 7...28, dayStep = 7
    static let energyRange = 7000.0...8500.0, energyStep = 100.0
    static let missingRange = 0...30, missingStep = 5

    /// Values outside the ranges (an old or edited store) fall back to the nearest valid one.
    var clamped: NativeTDEECriteria {
        var copy = self
        copy.days = min(max(days, Self.dayRange.lowerBound), Self.dayRange.upperBound)
        copy.energyPerKG = energyPerKG.isFinite ? min(max(energyPerKG, Self.energyRange.lowerBound), Self.energyRange.upperBound) : 7700
        copy.maxMissingPercent = min(max(maxMissingPercent, Self.missingRange.lowerBound), Self.missingRange.upperBound)
        return copy
    }
}

/// Energy-balance calibration from matched cumulative intake and raw weigh-ins.
/// Robust median of long-interval slopes (Theil–Sen style), not the NIH model.
/// Energy balance: intake - change in stored energy; 7,700 kcal/kg is an
/// approximation. Forecast expenditure changes by 22 kcal/day per kg changed,
/// following the population-level relationship described by Hall et al. (2011).
/// Historical average, not measured current metabolism. Neither parameter identifies
/// individual body composition or water changes; extending history cannot prove their separation.
enum NativeHealthMath {
    static let energyPerKG = 7700.0
    static let expenditurePerKG = 22.0
    static let calibrationDays = 14

    static func recentIntake(_ days: [HealthDay], now: Date = .now, calendar: Calendar = .current) -> Double? {
        let today = calendar.startOfDay(for: now)
        guard let start = calendar.date(byAdding: .day, value: -7, to: today) else { return nil }
        return mean(days.filter { $0.date >= start && $0.date < today }.compactMap(\.calories))
    }

    static func mean(_ values: [Double]) -> Double? {
        let valid = values.filter { $0.isFinite && $0 >= 0 }
        return valid.isEmpty ? nil : valid.reduce(0, +) / Double(valid.count)
    }
    /// TREND-109: weight without the day-to-day swings (water, salt, meals). Exponential smoothing of the weigh-ins,
    /// 10 % of the distance to each new weight per day (the Hacker's Diet trend): one heavy morning moves the line by
    /// a tenth of the jump, a real change shows up within a couple of weeks. After a gap of g days the new weight
    /// counts 1 - 0.9^g, so a long break does not freeze the line. Same site formula: web/health-api.js trendWeight.
    static let trendSmoothing = 0.1
    static func trend(_ days: [HealthDay], calendar: Calendar = .current) -> [HealthPoint] {
        let weights = days.filter { ($0.weight ?? 0) > 0 && ($0.weight?.isFinite ?? false) }.sorted { $0.date < $1.date }
        var points: [HealthPoint] = []
        var value = 0.0
        var previous: Date?
        for day in weights {
            guard let weight = day.weight else { continue }
            if let previous {
                let gap = max(1, calendar.dateComponents([.day], from: calendar.startOfDay(for: previous), to: calendar.startOfDay(for: day.date)).day ?? 1)
                value += (weight - value) * (1 - pow(1 - trendSmoothing, Double(gap)))
            } else { value = weight }
            previous = day.date
            points.append(HealthPoint(date: day.date, value: value))
        }
        return points
    }
    static func estimate(_ days: [HealthDay], now: Date = Date(), calendar: Calendar = .current, criteria: NativeTDEECriteria = .standard) -> HealthEstimate? {
        let criteria = criteria.clamped
        let energyPerKG = criteria.energyPerKG
        let today = calendar.startOfDay(for: now)
        guard let lastWeightDate = days.filter({ $0.date <= today && ($0.weight ?? 0) > 0 && ($0.weight?.isFinite ?? false) }).map(\.date).max() else { return nil }
        let cutoff = calendar.date(byAdding: .day, value: -criteria.days, to: lastWeightDate)!
        let history = days.filter { $0.date >= cutoff && $0.date <= lastWeightDate }.sorted { $0.date < $1.date }
        // Work with aligned daily records, not a lagged moving median.
        guard Set(history.map(\.date)).count == history.count else { return nil }
        let weights = history.filter { ($0.weight ?? 0) > 0 && ($0.weight?.isFinite ?? false) }
        guard let first = weights.first, let last = weights.last else { return nil }
        let span = calendar.dateComponents([.day], from: first.date, to: last.date).day ?? 0
        guard span > 0 else { return nil }
        let food = history.filter { $0.date >= first.date && $0.date < last.date }
        let logged = food.compactMap(\.calories).filter { $0.isFinite && $0 > 0 }
        let missing = span - logged.count
        // Small gaps can be estimated only with >=90% coverage and are always disclosed.
        guard missing >= 0, Double(missing) / Double(span) <= Double(criteria.maxMissingPercent) / 100 + 1e-9, !logged.isEmpty else { return nil }
        let calibrationIntake = logged.reduce(0, +) / Double(logged.count)
        var intakeByDay: [Int: Double] = [:]
        for day in food {
            if let value = day.calories, value.isFinite, value > 0 {
                let offset = calendar.dateComponents([.day], from: first.date, to: day.date).day!
                intakeByDay[offset] = value
            }
        }
        var cumulative = [0.0], missingPrefix = [0]
        for offset in 0..<span {
            cumulative.append(cumulative.last! + (intakeByDay[offset] ?? calibrationIntake))
            missingPrefix.append(missingPrefix.last! + (intakeByDay[offset] == nil ? 1 : 0))
        }
        let offsets = weights.map { calendar.dateComponents([.day], from: first.date, to: $0.date).day! }
        // C(t) - rho * [W(t)-W(0)] = cumulative expenditure. Its long-interval
        // slope estimates average expenditure even when calorie intake changes.
        let adjusted = weights.enumerated().map { index, day in
            cumulative[offsets[index]] - energyPerKG * (day.weight! - first.weight!)
        }
        var slopes: [Double] = [], lowerSlopes: [Double] = [], upperSlopes: [Double] = []
        for j in 1..<weights.count {
            for i in 0..<j {
                let interval = offsets[j] - offsets[i]
                guard interval > 0 else { continue }
                let value = (adjusted[j] - adjusted[i]) / Double(interval)
                let gapImpact = 500.0 * Double(missingPrefix[offsets[j]] - missingPrefix[offsets[i]]) / Double(interval)
                slopes.append(value); lowerSlopes.append(value - gapImpact); upperSlopes.append(value + gapImpact)
            }
        }
        guard !slopes.isEmpty else { return nil }
        let tdee: Double
        switch criteria.slope {
        case .median: tdee = median(slopes)
        case .regression:
            // Least-squares slope of the same adjusted cumulative series.
            guard let value = leastSquaresSlope(x: offsets.map(Double.init), y: adjusted) else { return nil }
            tdee = value
        }
        guard tdee.isFinite, (800...6000).contains(tdee) else { return nil }
        let recentScenarioIntake = recentIntake(days, now: now, calendar: calendar)
        let scenarioIntake = recentScenarioIntake ?? calibrationIntake
        var result = HealthEstimate(tdee: tdee, averageIntake: scenarioIntake,
            startWeight: trend(weights, calendar: calendar).last!.value, lastDate: last.date, days: span)
        result.scenarioUsesCalibrationIntake = recentScenarioIntake == nil
        result.firstDate = first.date; result.weighIns = weights.count
        result.loggedDays = logged.count; result.imputedDays = missing; result.calibrationIntake = calibrationIntake
        result.missingDaySensitivity = criteria.slope == .median
            ? max(tdee - median(lowerSlopes), median(upperSlopes) - tdee)
            : 500 * Double(missing) / Double(span)
        result.energyPerKG = energyPerKG
        result.weightChange = last.weight! - first.weight!
        return result
    }
    static func leastSquaresSlope(x: [Double], y: [Double]) -> Double? {
        guard x.count == y.count, x.count >= 2 else { return nil }
        let mx = x.reduce(0, +) / Double(x.count), my = y.reduce(0, +) / Double(y.count)
        var numerator = 0.0, denominator = 0.0
        for (xi, yi) in zip(x, y) { numerator += (xi - mx) * (yi - my); denominator += (xi - mx) * (xi - mx) }
        guard denominator > 0 else { return nil }
        let slope = numerator / denominator
        return slope.isFinite ? slope : nil
    }
    private static func median(_ values: [Double]) -> Double {
        let sorted = values.sorted(), middle = values.count / 2
        return values.count % 2 == 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle]
    }
    static func forecast(_ estimate: HealthEstimate, intake: Double, weeks: Int = 8, calendar: Calendar = .current) -> [HealthPoint] {
        guard intake.isFinite, (800...6000).contains(intake), (1...26).contains(weeks) else { return [] }
        // Analytic solution of dW/dt = (intake - TDEE0 - k * (W-W0)) / rho.
        return (0...(weeks * 7)).compactMap { day in
            let change = (intake - estimate.tdee) / expenditurePerKG * (1 - exp(-expenditurePerKG * Double(day) / estimate.energyPerKG))
            let value = estimate.startWeight + change
            guard value > 0 else { return nil }
            guard let date = calendar.date(byAdding: .day, value: day, to: estimate.lastDate) else { return nil }
            return HealthPoint(date: date, value: value)
        }
    }
    static func demo(now: Date = Date(), calendar: Calendar = .current) -> [HealthDay] {
        let today = calendar.startOfDay(for: now)
        return (-42...0).map { offset in
            let date = calendar.date(byAdding: .day, value: offset, to: today)!
            return HealthDay(date: date, weight: 80 - Double(offset) * 0.035 + sin(Double(offset)) * 0.25,
                             calories: offset == 0 ? nil : 2250 + sin(Double(offset)) * 180)
        }
    }
}

/// Health access is independent of the financial demo. Only explicit DEBUG UI
/// tests may substitute samples; launch arguments cannot enable this in release.
enum NativeHealthLaunchPolicy {
    static func usesSimulatedData(debugBuild: Bool, arguments: [String]) -> Bool {
        debugBuild && arguments.contains("--visual-test")
    }
    static var simulated: Bool {
        #if DEBUG
        return usesSimulatedData(debugBuild: true, arguments: ProcessInfo.processInfo.arguments)
        #else
        return false
        #endif
    }
}

/// Presentation window only: calendar month before today and calendar month ahead.
/// The visual range is separate from the TDEE calibration window.
struct NativeHealthDashboardData {
    let today: Date
    let start: Date
    let end: Date
    let days: [HealthDay]
    let trend: [HealthPoint]
    let forecast: [HealthPoint]
    /// Visual join only: original measured values and forecast remain unchanged.
    let transition: [HealthPoint]
    let weightDomain: ClosedRange<Double>
    let calorieCeiling: Double

    init(days: [HealthDay], estimate: HealthEstimate?, now: Date = Date(), calendar: Calendar = .current) {
        let today = calendar.startOfDay(for: now)
        let start = calendar.date(byAdding: .month, value: -1, to: today)!
        let end = calendar.date(byAdding: .month, value: 1, to: today)!
        self.today = today; self.start = start; self.end = end
        self.days = days.filter { $0.date >= start && $0.date <= now }.sorted { $0.date < $1.date }
        trend = NativeHealthMath.trend(days.filter { $0.date <= now }, calendar: calendar).filter { $0.date >= start }
        // Six weeks cover a calendar month ahead even if the last complete weigh-in
        // is seven days old. Keep the actual calibration baseline; do not reset it to today.
        if let estimate, estimate.lastDate <= now,
           estimate.lastDate >= calendar.date(byAdding: .day, value: -7, to: today)! {
            forecast = NativeHealthMath.forecast(estimate, intake: estimate.averageIntake, weeks: 6, calendar: calendar)
                .filter { $0.date >= today && $0.date <= end }
        } else { forecast = [] }
        if let last = trend.last, let first = forecast.first {
            // A short solid bridge explains the change from smoothed history to
            // the calibrated scenario; avoid a vertical jump at the same date.
            let joinStart = calendar.date(byAdding: .day, value: -3, to: first.date)!
            let anchor = trend.last { $0.date <= joinStart } ?? last
            transition = [anchor, first]
        } else { transition = [] }
        let weights = self.days.compactMap(\.weight).filter { $0.isFinite && $0 > 0 } + trend.map(\.value) + forecast.map(\.value)
        weightDomain = ((weights.min() ?? 70) - 1)...((weights.max() ?? 80) + 1)
        let highestCalories = self.days.compactMap(\.calories).filter { $0.isFinite && $0 > 0 }.max() ?? 0
        calorieCeiling = max(3000, ceil(highestCalories / 1000) * 1000)
    }
    /// Swift Charts has one numerical Y domain: map kcal linearly onto it while
    /// displaying the original kcal on the independent left axis and accessibility labels.
    func plottedCalories(_ calories: Double) -> Double {
        weightDomain.lowerBound + calories / calorieCeiling * (weightDomain.upperBound - weightDomain.lowerBound)
    }
}
