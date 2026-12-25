import Foundation

// STATS-100 (Nas, 5/12): Statistiche generiche, come sul sito (web/app.html, strato lifeos-stats95).
// Nessun tipo di evento scritto nel codice: tipi e campi arrivano da «event-types», i valori da «private-log».
// Mostra cosa va insieme sugli stessi giorni, mai il perché. Qui solo logica pura (testabile); la vista è in NativeStats100Screen.swift.

enum NativeStats100 {
    // MARK: Periodo

    struct Period: Equatable {
        var from: String
        var to: String
        var count: Int { max(1, NativeStats100.diff(from, to) + 1) }
        /// The same length, right before this one.
        var previous: Period { Period(from: CivilDate.adding(-count, to: from), to: CivilDate.adding(-1, to: from)) }
        var days: [String] { (0..<count).map { CivilDate.adding($0, to: from) } }
    }

    static let presets: [(id: String, title: String)] = [("30g", "30 giorni"), ("3m", "3 mesi"), ("12m", "12 mesi"), ("all", "Tutto"), ("custom", "Date")]

    static func diff(_ a: String, _ b: String) -> Int {
        CivilDate.calendar.dateComponents([.day], from: CivilDate.date(a), to: CivilDate.date(b)).day ?? 0
    }

    static func period(preset: String, from: String, to: String, today: String, firstDay: String?) -> Period {
        func monthStart(back months: Int) -> String { CivilDate.adding(-months, to: String(today.prefix(7)) + "-01", component: .month) }
        switch preset {
        case "30g": return Period(from: CivilDate.adding(-29, to: today), to: today)
        case "12m": return Period(from: monthStart(back: 11), to: today)
        case "all":
            var start = (firstDay.map { $0 < today ? $0 : nil } ?? nil) ?? CivilDate.adding(-364, to: today)
            let cap = CivilDate.adding(-365 * 3, to: today)
            if start < cap { start = cap }
            return Period(from: start, to: today)
        case "custom" where from.count == 10 && to.count == 10 && from <= to: return Period(from: from, to: to)
        default: return Period(from: monthStart(back: 2), to: today)
        }
    }

    // MARK: Tipi e voci

    static func people(_ entry: Record) -> [String] {
        let list = (entry["people"]?.array ?? []).map(\.string).filter { !$0.isEmpty }
        if !list.isEmpty { return list }
        return entry.text("person").isEmpty ? [] : [entry.text("person")]
    }
    static func typeID(_ entry: Record) -> String { entry.text("type", fallback: "incontro") }

    /// The types of the document, plus a plain one for every type id that only appears in the entries (a future type).
    static func types(doc: NativeEventTypesDoc, entries: [Record]) -> [NativeEventType] {
        var seen = Set<String>(), out: [NativeEventType] = []
        for t in doc.types { seen.insert(t.id); out.append(t) }
        for e in entries {
            let id = typeID(e)
            if seen.insert(id).inserted { out.append(NativeEventType(id: id, name: id, icon: "sparkles", color: "grey")) }
        }
        return out
    }

    static func entries(_ all: [Record], type: String, period: Period, who: String = "") -> [Record] {
        all.filter { typeID($0) == type && $0.text("day") >= period.from && $0.text("day") <= period.to && (who.isEmpty || people($0).contains(who)) }
            .sorted { ($0.text("day") + $0.text("time")) > ($1.text("day") + $1.text("time")) }
    }

    static func value(_ field: NativeEventField, _ entry: Record) -> JSONValue? {
        guard let v = entry["values"]?.object[field.id], v != .null else { return nil }
        if case .string(let s) = v, s.isEmpty { return nil }
        if case .array(let a) = v, a.isEmpty { return nil }
        return v
    }
    static func isNumeric(_ f: NativeEventField) -> Bool { f.kind == "number" || f.kind == "duration" }
    static func numbers(_ f: NativeEventField, _ list: [Record]) -> [Double] {
        list.compactMap { e -> Double? in
            guard let v = value(f, e) else { return nil }
            let n: Double
            if case .string(let s) = v { guard let parsed = Double(s.replacingOccurrences(of: ",", with: ".")) else { return nil }; n = parsed } else { n = v.number }
            guard n.isFinite, f.kind != "rating" || (1...5).contains(n) else { return nil }
            return n
        }
    }
    static func bools(_ f: NativeEventField, _ list: [Record]) -> [Bool] { list.compactMap { value(f, $0)?.bool } }
    static func counts(_ f: NativeEventField, _ list: [Record]) -> [(label: String, count: Int)] {
        var m: [String: Int] = [:]
        for e in list {
            guard let v = value(f, e) else { continue }
            for o in (f.kind == "multi" ? (v.array.isEmpty ? [v] : v.array) : [v]) where !o.string.isEmpty { m[o.string, default: 0] += 1 }
        }
        return m.sorted { $0.value != $1.value ? $0.value > $1.value : $0.key < $1.key }.map { ($0.key, $0.value) }
    }
    static func sum(_ a: [Double]) -> Double { a.reduce(0, +) }
    static func mean(_ a: [Double]) -> Double { a.isEmpty ? 0 : sum(a) / Double(a.count) }

    /// Fields measured as an average by default (weight, mood…), the rest as a sum.
    static func defaultsToAverage(_ f: NativeEventField) -> Bool {
        f.kind == "number" && f.name.range(of: "peso|temp|press|glic|batt|livello|ritmo|media|umore|energia|sonno", options: [.regularExpression, .caseInsensitive]) != nil
    }

    // MARK: Colonne nel tempo

    struct Buckets { let keys: [String]; let weekly: Bool; let of: (String) -> String; let label: (String) -> String }
    static func monday(_ day: String) -> String {
        let weekday = CivilDate.calendar.component(.weekday, from: CivilDate.date(day)) // 1 = domenica
        return CivilDate.adding(-((weekday + 5) % 7), to: day)
    }
    /// 0 = lunedì … 6 = domenica.
    static func weekdayIndex(_ day: String) -> Int { (CivilDate.calendar.component(.weekday, from: CivilDate.date(day)) + 5) % 7 }
    static let weekdayNames = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"]
    static let weekdayLong = ["lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"]
    static func shortMonth(_ key: String) -> String { NativeLifeStats.shortMonth(String(key.prefix(7))) }
    static func shortDate(_ day: String) -> String { String(Int(day.suffix(2)) ?? 0) + " " + shortMonth(day) }

    static func buckets(_ p: Period) -> Buckets {
        if p.count <= 45 {
            var keys: [String] = [], k = monday(p.from)
            while k <= p.to { keys.append(k); k = CivilDate.adding(7, to: k) }
            return Buckets(keys: keys, weekly: true, of: monday, label: shortDate)
        }
        var keys: [String] = [], m = String(p.from.prefix(7))
        while m <= String(p.to.prefix(7)) { keys.append(m); m = String(CivilDate.adding(1, to: m + "-01", component: .month).prefix(7)) }
        return Buckets(keys: keys, weekly: false, of: { String($0.prefix(7)) }, label: shortMonth)
    }

    /// Sum or mean of a numeric field for every column.
    static func series(_ f: NativeEventField, _ list: [Record], _ b: Buckets, average: Bool) -> [Double] {
        var per = [[Double]](repeating: [], count: b.keys.count)
        for e in list {
            guard let i = b.keys.firstIndex(of: b.of(e.text("day"))), let n = numbers(f, [e]).first else { continue }
            per[i].append(n)
        }
        return per.map { $0.isEmpty ? 0 : (average ? mean($0) : sum($0)) }
    }
    static func eventSeries(_ list: [Record], _ b: Buckets) -> [Double] {
        var out = [Double](repeating: 0, count: b.keys.count)
        for e in list { if let i = b.keys.firstIndex(of: b.of(e.text("day"))) { out[i] += 1 } }
        return out
    }

    // MARK: Metti a confronto

    struct DayData: Equatable {
        var shifts: [String: String] = [:]
        var spend: [String: Double] = [:]
        var kcal: [String: Double] = [:]
        var canonicalCalories = false
        /// STATS-HEALTH-108: passi del giorno, minuti di allenamento e numero di allenamenti (da Salute).
        var steps: [String: Double] = [:]
        var trainMin: [String: Double] = [:]
        var trainCount: [String: Int] = [:]
    }
    /// Connected statistics render the server's recorded-period DTO, not device estimates or HealthKit mirrors.
    /// A failed/incomplete range is unavailable; a recorded zero is valid.
    static func withNutrition(_ base: DayData, canonical snapshot: NativeNutritionPeriodSnapshot?, useCanonical: Bool, period: Period) -> DayData {
        guard useCanonical else { return base }
        var result = base
        result.canonicalCalories = true
        result.kcal = [:]
        guard let snapshot, period.days.allSatisfy({ snapshot.rows[$0] != nil }) else { return result }
        for row in snapshot.rows.values where row.day >= period.from && row.day <= period.to && row.entries > 0 {
            if let amount = row.macros.calories.amount { result.kcal[row.day] = amount }
        }
        return result
    }

    private static func recordedCalories(_ day: String, data: DayData) -> Double? {
        guard let value = data.kcal[day], value.isFinite, (data.canonicalCalories ? value >= 0 : value > 0) else { return nil }
        return value
    }

    static func averageCalories(_ days: [String], data: DayData) -> Double? {
        let values = days.compactMap { recordedCalories($0, data: data) }
        return values.isEmpty ? nil : mean(values)
    }

    enum MetricKind: Equatable { case count, number, rating, bool, spend, kcal }
    struct Metric: Identifiable, Equatable {
        let id: String
        let name: String
        let kind: MetricKind
        var field: NativeEventField? = nil
        var unit: String { field.map { $0.kind == "duration" ? "min" : "" } ?? "" }
    }
    static func metrics(_ t: NativeEventType) -> [Metric] {
        var out = [Metric(id: "__count", name: "Eventi ogni 10 giorni", kind: .count)]
        for f in t.fields {
            if isNumeric(f) { out.append(Metric(id: f.id, name: f.name, kind: .number, field: f)) }
            else if f.kind == "rating" { out.append(Metric(id: f.id, name: f.name, kind: .rating, field: f)) }
            else if f.kind == "bool" { out.append(Metric(id: f.id, name: f.name + " (% sì)", kind: .bool, field: f)) }
        }
        out.append(Metric(id: "__spend", name: "Spese al giorno", kind: .spend))
        out.append(Metric(id: "__kcal", name: "Calorie al giorno", kind: .kcal))
        return out
    }
    static let groupings: [(id: String, title: String)] = [("turno", "Turno"), ("sett", "Giorno"), ("pers", "Persona"), ("mese", "Mese")]
    static let shiftKinds = ["morning", "afternoon", "night", "rest", "holiday", "none"]

    struct Row: Identifiable, Equatable {
        let key: String
        let label: String
        let value: Double
        let n: Int
        let text: String
        let dim: Bool
        var id: String { key }
    }

    static func groupKey(_ g: String, day: String, data: DayData) -> String {
        switch g {
        case "turno": let k = data.shifts[day] ?? "none"; return shiftKinds.contains(k) ? k : "none"
        case "sett": return String(weekdayIndex(day))
        default: return String(day.prefix(7))
        }
    }
    static func groupLabel(_ g: String, _ key: String) -> String {
        switch g {
        case "turno": return NativeLifeStats.title(key)
        case "sett": return weekdayNames[Int(key) ?? 0]
        case "mese": return shortMonth(key)
        default: return key
        }
    }
    static func number(_ v: Double, _ digits: Int = 1) -> String {
        let r = (v * pow(10, Double(digits))).rounded() / pow(10, Double(digits))
        return r.formatted(.number.precision(.fractionLength(0...digits)).locale(Locale(identifier: "it_IT")))
    }

    /// One row per group: the value, how many days or events stand behind it, and whether it is too thin to trust.
    static func compare(metric m: Metric, group g: String, period p: Period, data: DayData, list: [Record], hideMoney: Bool = false) -> [Row] {
        struct Acc { var values: [Double] = [], days = 0, events = 0, spend = 0.0, kcal: [Double] = [] }
        var acc: [String: Acc] = [:]
        if [.spend, .kcal, .count].contains(m.kind) {
            if g == "pers" { return [] }
            for day in p.days {
                let k = groupKey(g, day: day, data: data)
                acc[k, default: Acc()].days += 1
                acc[k, default: Acc()].spend += data.spend[day] ?? 0
                if let kc = recordedCalories(day, data: data) { acc[k, default: Acc()].kcal.append(kc) }
            }
            if m.kind == .count { for e in list { let k = groupKey(g, day: e.text("day"), data: data); if acc[k] != nil { acc[k]!.events += 1 } } }
        } else if let f = m.field {
            for e in list {
                let v: Double
                if m.kind == .bool { guard let b = bools(f, [e]).first else { continue }; v = b ? 1 : 0 }
                else { guard let n = numbers(f, [e]).first else { continue }; v = n }
                let keys = g == "pers" ? (people(e).isEmpty ? ["Senza nome"] : people(e)) : [groupKey(g, day: e.text("day"), data: data)]
                for k in keys { acc[k, default: Acc()].values.append(v) }
            }
        }
        var rows: [Row] = acc.map { key, a in
            var v = 0.0, n = 0, text = ""
            switch m.kind {
            case .spend: v = a.days > 0 ? a.spend / Double(a.days) : 0; n = a.days; text = hideMoney ? "••••" : v.euro
            case .kcal: v = mean(a.kcal); n = a.kcal.count; text = n > 0 ? String(format: "%.0f", v.rounded()) + " kcal" : "—"
            case .count: v = a.days > 0 ? Double(a.events) / Double(a.days) * 10 : 0; n = a.days; text = number(v)
            case .bool: v = mean(a.values) * 100; n = a.values.count; text = String(Int(v.rounded())) + "%"
            default: v = mean(a.values); n = a.values.count; text = number(v) + (m.unit.isEmpty ? "" : " " + m.unit)
            }
            let thin = [.count, .spend, .kcal].contains(m.kind) ? 4 : 3
            return Row(key: key, label: groupLabel(g, key), value: v, n: n, text: text, dim: n < thin)
        }.filter { $0.n > 0 }
        switch g {
        case "turno": rows.sort { shiftKinds.firstIndex(of: $0.key) ?? 9 < shiftKinds.firstIndex(of: $1.key) ?? 9 }
        case "sett": rows.sort { (Int($0.key) ?? 0) < (Int($1.key) ?? 0) }
        case "mese": rows.sort { $0.key < $1.key }
        default: rows.sort { $0.n > $1.n }
        }
        return rows
    }

    /// Short sentences on clear differences (at least 4 days or events per group, difference of 30% or more).
    static func insights(types: [NativeEventType], entries: [Record], period p: Period, data: DayData) -> [String] {
        var out: [String] = []
        for t in types {
            let list = Self.entries(entries, type: t.id, period: p)
            guard list.count >= 8 else { continue }
            let m = metrics(t).first!
            for g in ["turno", "sett"] {
                let rows = compare(metric: m, group: g, period: p, data: data, list: list).filter { $0.n >= 4 }
                guard rows.count >= 2, let top = rows.max(by: { $0.value < $1.value }), let low = rows.min(by: { $0.value < $1.value }),
                      top.value > 0, top.value >= max(low.value, 0.01) * 1.3 else { continue }
                let where_ = g == "turno" ? "nei giorni di " + top.label : "di " + weekdayLong[Int(top.key) ?? 0]
                out.append(t.name + ": più spesso " + where_ + " (" + number(top.value) + " ogni 10 giorni, in media " + number(Double(list.count) / Double(p.count) * 10) + ").")
                break
            }
            if out.count >= 3 { break }
        }
        return out
    }

    /// Demo only: a regular rota with typical numbers.
    static func demoData(days: [String]) -> DayData {
        let demo = NativeLifeStats.demo(days: days)
        let health = demoHealth(days: days, shifts: demo.shifts)
        return DayData(shifts: demo.shifts, spend: demo.spend, kcal: demo.kcal, steps: health.steps, trainMin: health.trainMin, trainCount: health.trainCount)
    }
    /// Demo only (tour, screenshots): neutral types «Corsa» and «Peso» with their own fields, plus the private «Incontro».
    static var demoTypes: Record {
        let corsa: Record = ["id": .string("corsa"), "name": .string("Corsa"), "icon": .string("figure.walk"), "color": .string("blue"), "fields": .array([
            .object(["id": .string("f_km"), "name": .string("Distanza"), "kind": .string("number")]),
            .object(["id": .string("f_min"), "name": .string("Durata"), "kind": .string("duration")]),
            .object(["id": .string("f_fat"), "name": .string("Fatica"), "kind": .string("rating")]),
            .object(["id": .string("f_co"), "name": .string("Con compagnia"), "kind": .string("bool")]),
            .object(["id": .string("f_pe"), "name": .string("Percorso"), "kind": .string("choice"), "options": .array(["Lungofiume", "Collina", "Parco"].map(JSONValue.string))]),
            .object(["id": .string("f_se"), "name": .string("Sensazioni"), "kind": .string("multi"), "options": .array(["Leggero", "Caldo", "Crampi"].map(JSONValue.string))])])]
        let peso: Record = ["id": .string("peso"), "name": .string("Peso"), "icon": .string("star.fill"), "color": .string("green"), "fields": .array([
            .object(["id": .string("f_kg"), "name": .string("Peso"), "kind": .string("number")])])]
        let incontro: Record = ["id": .string("incontro"), "name": .string("Incontro"), "icon": .string("sparkles"), "color": .string("violet"), "private": .bool(true), "fields": .array([])]
        return ["types": .array([.object(incontro), .object(corsa), .object(peso)]), "people": .array([.object(["name": .string("Persona A")]), .object(["name": .string("Persona B")])])]
    }
    static func demoEntries(today: String) -> [Record] {
        var out: [Record] = []
        let paths = ["Lungofiume", "Collina", "Parco"]
        for i in 0..<120 {
            let day = CivilDate.adding(-i, to: today), night = i % 4 == 2
            if i % 3 == 0 {
                let km = night ? 4.0 + Double(i % 5) / 5 : 6.0 + Double(i % 7) / 4
                out.append(["id": .string("c\(i)"), "day": .string(day), "type": .string("corsa"), "people": .array([.string(i % 2 == 0 ? "Persona A" : "Persona B")]),
                            "values": .object(["f_km": .number((km * 10).rounded() / 10), "f_min": .number((km * 6).rounded()), "f_fat": .number(night ? 4 : Double(2 + i % 3)),
                                               "f_co": .bool(i % 2 == 0), "f_pe": .string(paths[i % 3]), "f_se": .array([.string(i % 2 == 0 ? "Leggero" : "Crampi")])])])
            }
            if i % 7 == 0 { out.append(["id": .string("p\(i)"), "day": .string(day), "type": .string("peso"), "values": .object(["f_kg": .number(78 - Double(i) * 0.02)])]) }
            if i % 9 == 0 { out.append(["id": .string("i\(i)"), "day": .string(day), "time": .string("20:30"), "type": .string("incontro"), "people": .array([.string("Persona A")]), "values": .object([:])]) }
        }
        return out
    }
}
