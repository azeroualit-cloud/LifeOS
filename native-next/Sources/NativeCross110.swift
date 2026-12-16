import SwiftUI

struct NativeCross110: View {
    let days: [String]
    let data: NativeStats100.DayData
    let weights: [String: Double]
    let covered: Set<String>
    let hidden: Bool

    static func average(_ dates: [String], _ values: [String: Double]) -> Double? {
        let samples = dates.compactMap { values[$0] }.filter(\.isFinite)
        return samples.isEmpty ? nil : samples.reduce(0, +) / Double(samples.count)
    }

    private func line(_ title: String, _ dates: [String]) -> some View {
        let moneyDays = dates.filter { covered.contains(String($0.prefix(7))) }
        let paired = dates.filter { weights[$0] != nil && data.kcal[$0] != nil }
        return VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
            Text(title + " · \(dates.count) gg").font(.subheadline.bold())
            if let kcal = Self.average(dates, data.kcal) { Text(NativeStats100.number(kcal, 0) + " kcal · \(dates.filter { data.kcal[$0] != nil }.count) gg") }
            if let steps = Self.average(dates, data.steps) { Text(NativeStats100.number(steps, 0) + " passi · \(dates.filter { data.steps[$0] != nil }.count) gg") }
            if !hidden && !moneyDays.isEmpty {
                Text((moneyDays.reduce(0.0) { $0 + (data.spend[$1] ?? 0) } / Double(moneyDays.count)).euro + " · \(moneyDays.count) gg")
            }
            if let kg = Self.average(paired, weights), let energy = Self.average(paired, data.kcal) {
                Text(NativeStats100.number(kg) + " kg con " + NativeStats100.number(energy, 0) + " kcal · \(paired.count) gg")
            }
        }.font(.footnote)
    }

    var body: some View {
        DisclosureGroup("Confronta turni, attività e mesi") {
            VStack(alignment: .leading, spacing: NativeDesign.Space.medium) {
                Text("Medie giornaliere sui dati disponibili. Peso e calorie sono abbinati nello stesso giorno. Per le spese includo gli zeri solo nei mesi caricati. Lo storico può risalire a un’ora fa o alla copia offline.").font(.footnote)
                ForEach(ShiftKind.allCases.filter { $0 != .erase }) { kind in
                    let group = days.filter { data.shifts[$0] == kind.rawValue }
                    if !group.isEmpty { line(kind.title, group) }
                }
                line("Al lavoro", days.filter { ["morning","afternoon","night"].contains(data.shifts[$0] ?? "") })
                line("Liberi", days.filter { ["rest","holiday"].contains(data.shifts[$0] ?? "") })
                Divider()
                line("Con allenamento", days.filter { (data.trainCount[$0] ?? 0) > 0 })
                line("Passi rilevati, nessun allenamento registrato", days.filter { data.steps[$0] != nil && (data.trainCount[$0] ?? 0) == 0 })
                Divider()
                let groups = Dictionary(grouping: days) { String($0.prefix(7)) }
                ForEach(groups.keys.sorted(), id: \.self) { month in
                    line(CivilDate.monthTitle(month), groups[month] ?? [])
                }
            }.frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}
