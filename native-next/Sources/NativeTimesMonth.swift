import SwiftUI
import CoreLocation

// MARK: - TIMES-MONTH-6: month of times, one row per day: day on the left, six times (6x1). Computed on the device
// from the user's position (approximate, asked once), Empoli when the position is not allowed. No data file.

enum NativeTimesGrid {
    static let labels = ["Prima dell'alba", "Alba", "Mezzogiorno", "Pomeriggio", "Tramonto", "Notte"]
    /// Header icons (no text: the column does not fit it).
    static let symbols = ["moon.haze.fill", "sunrise.fill", "sun.max.fill", "sun.haze.fill", "sunset.fill", "moon.fill"]
    static let fallback = (lat: 43.72, lon: 10.95)

    /// «HH:mm» for the six times of a day, in the local time of the device. Solar formulas (NOAA), indicative.
    static func times(day: String, lat: Double, lon: Double, timeZone: TimeZone = .current) -> [String] {
        let parts = day.split(separator: "-").compactMap { Int($0) }
        var utc = Calendar(identifier: .gregorian); utc.timeZone = TimeZone(identifier: "UTC")!
        guard parts.count == 3,
              let noon = utc.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 12)),
              let doy = utc.ordinality(of: .day, in: .year, for: noon) else { return [String](repeating: "--:--", count: 6) }
        let rad = Double.pi / 180
        let g = 2 * Double.pi / 365 * (Double(doy) - 1)
        let eq = 229.18 * (0.000075 + 0.001868 * cos(g) - 0.032077 * sin(g) - 0.014615 * cos(2 * g) - 0.040849 * sin(2 * g))
        let dec = 0.006918 - 0.399912 * cos(g) + 0.070257 * sin(g) - 0.006758 * cos(2 * g) + 0.000907 * sin(2 * g) - 0.002697 * cos(3 * g) + 0.00148 * sin(3 * g)
        let solarNoon = 720 - 4 * lon - eq // minutes UTC
        let offset = Double(timeZone.secondsFromGMT(for: noon)) / 60
        func hourAngle(_ altitude: Double) -> Double? {
            let c = (sin(altitude * rad) - sin(lat * rad) * sin(dec)) / (cos(lat * rad) * cos(dec))
            return abs(c) <= 1 ? acos(c) / rad * 4 : nil
        }
        func text(_ minutes: Double?) -> String {
            guard let minutes else { return "--:--" }
            let total = Int((minutes + offset).rounded()) , wrapped = ((total % 1440) + 1440) % 1440
            return String(format: "%02d:%02d", wrapped / 60, wrapped % 60)
        }
        let asrAltitude = atan(1 / (1 + tan(abs(lat * rad - dec)))) / rad
        return [text(hourAngle(-15).map { solarNoon - $0 }),
                text(hourAngle(-0.833).map { solarNoon - $0 }),
                text(solarNoon),
                text(hourAngle(asrAltitude).map { solarNoon + $0 }),
                text(hourAngle(-0.833).map { solarNoon + $0 }),
                text(hourAngle(-15).map { solarNoon + $0 })]
    }

    /// The next time after `now` (today, else the first of tomorrow), same calculation as the month screen.
    static func next(now: Date, lat: Double, lon: Double) -> (label: String, time: String, day: String)? {
        let today = CivilDate.day(now), nowText = String(format: "%02d:%02d", CivilDate.calendar.component(.hour, from: now), CivilDate.calendar.component(.minute, from: now))
        for (index, time) in times(day: today, lat: lat, lon: lon).enumerated() where time != "--:--" && time > nowText { return (labels[index], time, today) }
        let tomorrow = CivilDate.adding(1, to: today)
        let list = times(day: tomorrow, lat: lat, lon: lon)
        return list.first.map { (labels[0], $0, tomorrow) }
    }
}

/// Approximate position (about 1 km), asked once when the screen opens. Kept for the next time.
@MainActor final class NativeTimesLocation: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published private(set) var lat: Double
    @Published private(set) var lon: Double
    @Published private(set) var usesDevicePosition: Bool
    static let shared = NativeTimesLocation()
    private let manager = CLLocationManager()
    private let defaults = UserDefaults.standard

    private override init() {
        if let saved = UserDefaults.standard.array(forKey: "times.position") as? [Double], saved.count == 2 {
            lat = saved[0]; lon = saved[1]; usesDevicePosition = true
        } else { lat = NativeTimesGrid.fallback.lat; lon = NativeTimesGrid.fallback.lon; usesDevicePosition = false }
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyKilometer
    }
    func refresh() {
        switch manager.authorizationStatus {
        case .notDetermined: manager.requestWhenInUseAuthorization()
        case .authorizedWhenInUse, .authorizedAlways: manager.requestLocation()
        default: break
        }
    }
    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        Task { @MainActor in self.refresh() }
    }
    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let place = locations.last else { return }
        Task { @MainActor in
            self.lat = place.coordinate.latitude; self.lon = place.coordinate.longitude; self.usesDevicePosition = true
            self.defaults.set([self.lat, self.lon], forKey: "times.position")
        }
    }
    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
}

struct NativeTimesMonthScreen: View {
    @State private var month = CivilDate.month()
    @ObservedObject private var position = NativeTimesLocation.shared

    var body: some View {
        let days = Self.days(of: month), today = CivilDate.day()
        List {
            Section {
                ForEach(days, id: \.self) { day in row(day, today: today) }
            } header: {
                header
            } footer: {
                Text((position.usesDevicePosition ? "Calcolati sulla tua posizione (approssimata)" : "Calcolati su Empoli: consenti la posizione per usare la tua") + " · orari indicativi.")
            }
        }
        .modifier(NativeListAppearance())
        .navigationTitle(CivilDate.monthTitle(month))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                Button { month = Self.shift(month, -1) } label: { Image(systemName: "chevron.left") }.accessibilityLabel("Mese precedente")
                Button { month = Self.shift(month, 1) } label: { Image(systemName: "chevron.right") }.accessibilityLabel("Mese successivo")
            }
        }
        .task { position.refresh() }
        .accessibilityIdentifier("times-month")
    }

    private var header: some View {
        HStack(spacing: NativeDesign.Space.xs) {
            Color.clear.frame(width: 38, height: 1)
            ForEach(Array(NativeTimesGrid.symbols.enumerated()), id: \.offset) { index, symbol in
                Image(systemName: symbol).font(.footnote).foregroundStyle(NativeDesign.secondary)
                    .frame(maxWidth: .infinity).accessibilityLabel(NativeTimesGrid.labels[index])
            }
        }.textCase(nil)
    }

    private func row(_ day: String, today: String) -> some View {
        let times = NativeTimesGrid.times(day: day, lat: position.lat, lon: position.lon)
        let weekday = CivilDate.calendar.component(.weekday, from: CivilDate.date(day))
        return HStack(spacing: NativeDesign.Space.xs) {
            VStack(spacing: NativeDesign.Space.none) {
                Text(["D", "L", "M", "M", "G", "V", "S"][weekday - 1]).font(.caption2).foregroundStyle(NativeDesign.secondary)
                Text(String(CivilDate.calendar.component(.day, from: CivilDate.date(day)))).font(.subheadline.weight(.semibold))
                    .foregroundStyle(day == today ? NativeDesign.calendarTitle : .primary)
            }.frame(width: 38)
            ForEach(Array(times.enumerated()), id: \.offset) { _, time in
                Text(time).font(.footnote.weight(.medium)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.8).frame(maxWidth: .infinity)
            }
        }
        .listRowInsets(EdgeInsets(top: NativeDesign.Space.xs, leading: NativeDesign.Space.small, bottom: NativeDesign.Space.xs, trailing: NativeDesign.Space.small))
        .accessibilityElement(children: .combine)
        .accessibilityLabel(CivilDate.agendaTitle(day) + ", " + zip(NativeTimesGrid.labels, times).map { $0 + " " + $1 }.joined(separator: ", "))
        .accessibilityIdentifier("times-month-" + day)
    }

    static func days(of month: String) -> [String] {
        let first = month + "-01"
        return (0..<31).map { CivilDate.adding($0, to: first) }.filter { $0.hasPrefix(month) }
    }
    static func shift(_ month: String, _ count: Int) -> String {
        String(CivilDate.adding(count, to: month + "-01", component: .month).prefix(7))
    }
}
