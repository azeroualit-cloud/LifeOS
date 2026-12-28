import SwiftUI
import UserNotifications

/// ALERTS-UNIFIED-2026-12-14 (Nas: «tutti gli avvisi devono essere modificabili sia dal sito sia dall'app e gestisco io il resto»).
/// One list of rules in the shared «alerts» document, version 2: the three Finance alerts and the prayer times became ordinary
/// rules; the weekly summary is a window on Monday, not a notification; the Worker writes system checks into doc.system.
/// The same migration runs in the Worker (saMigrate) and on the site (loAlertsMigrate): keep the three identical.
enum NativeAlertsDoc {
    static let prayers: [(key: String, name: String)] = [("fajr", "Fajr"), ("sunrise", "Shuruq"), ("dhuhr", "Dhuhr"), ("asr", "Asr"), ("maghrib", "Maghrib"), ("isha", "Isha")]

    static func isV2(_ doc: Record) -> Bool { doc.amount("version") >= 2 }

    /// Pure, tested. Legacy fields stay in the document for older apps; version 2 readers ignore them.
    static func migrate(_ input: Record) -> Record {
        var doc = input
        guard !isV2(doc) else { return doc }
        let old = doc.records("rules")
        let finance = doc.record("finance"), prayer = doc.record("prayer")
        func flag(_ key: String, _ fallback: Bool) -> Bool { finance[key] == nil ? fallback : finance.flag(key) }
        func number(_ key: String, _ fallback: Double) -> Double { finance[key]?.number ?? fallback }
        let frequency = number("frequency", 1)
        var rules = old.filter { $0.text("type") != "weeklySummary" }
        func add(_ rule: Record) { if !rules.contains(where: { $0.text("id") == rule.text("id") }) { rules.append(rule) } }
        add(["id": .string("fin-rhythm"), "name": .string("Ritmo sopra la norma"), "type": .string("paceAbove"), "enabled": .bool(flag("rhythmOn", true)), "delivery": .string("sound"),
             "params": .object(["percent": .number(number("rhythmThreshold", 10) == 0 ? 10 : number("rhythmThreshold", 10)), "frequency": .number(frequency)])])
        add(["id": .string("fin-recurring"), "name": .string("Spese ricorrenti fuori norma"), "type": .string("recurringOver"), "enabled": .bool(flag("recurringOn", true)), "delivery": .string("sound"),
             "params": .object(["percent": .number(number("recurringPercent", 25) == 0 ? 25 : number("recurringPercent", 25)), "euro": .number(number("recurringEuro", 15) == 0 ? 15 : number("recurringEuro", 15)), "frequency": .number(frequency)])])
        let defaults = ["fajr": true, "sunrise": false, "dhuhr": true, "asr": true, "maghrib": true, "isha": true]
        let chosen = prayers.map(\.key).filter { prayer.record("prayers")[$0] == nil ? defaults[$0] ?? false : prayer.record("prayers").flag($0) }
        add(["id": .string("prayer"), "name": .string("Orari della preghiera"), "type": .string("prayerTimes"), "enabled": .bool(prayer.flag("enabled")), "delivery": .string(prayer.text("delivery", fallback: "sound")),
             "params": .object(["before": .number(prayer["before"]?.number ?? 10), "prayers": .array(chosen.map { .string($0) })])])
        add(["id": .string("system"), "name": .string("Problemi del sito e dei dati"), "type": .string("systemHealth"), "enabled": .bool(true), "delivery": .string("quiet"), "params": .object([:])])
        doc["rules"] = .array(rules.map { .object($0) })
        let weeklyOn = doc["finance"] == nil ? true : flag("weeklyOn", true) || old.contains { $0.text("type") == "weeklySummary" && $0["enabled"]?.bool != false }
        doc["weekly"] = .object(["enabled": .bool(weeklyOn)])
        doc["version"] = .number(2)
        return doc
    }

    /// «HH:MM» in Rome time, independent of the phone's locale.
    static func clock(_ date: Date) -> String {
        let parts = CivilDate.calendar.dateComponents([.hour, .minute], from: date)
        return String(format: "%02d:%02d", parts.hour ?? 0, parts.minute ?? 0)
    }
    /// «2026-W51»: ISO week, Monday first (same as the site).
    static func isoWeek(_ date: Date) -> String {
        var calendar = Calendar(identifier: .iso8601); calendar.timeZone = CivilDate.calendar.timeZone
        let parts = calendar.dateComponents([.yearForWeekOfYear, .weekOfYear], from: date)
        return String(parts.yearForWeekOfYear ?? 0) + "-W" + String(format: "%02d", parts.weekOfYear ?? 0)
    }
    /// The weekly window opens once a week, at the first opening from Monday on, if switched on.
    static func weeklyDue(_ doc: Record, seen: String?, now: Date) -> Bool {
        isV2(doc) && doc.record("weekly")["enabled"]?.bool != false && seen != isoWeek(now)
    }

    struct Check: Identifiable, Equatable { let id: String; let label: String; let ok: Bool; let detail: String }
    /// System checks written by the Worker; if the hourly check has not written for 8 hours, that is a problem too.
    static func checks(_ doc: Record, now: Date) -> [Check] {
        let system = doc.record("system")
        var out = system.records("checks").map { Check(id: $0.text("key"), label: $0.text("label"), ok: $0.flag("ok"), detail: $0.text("detail")) }
        guard !out.isEmpty, let checked = ISO8601DateFormatter.lenient(system.text("checked")) else { return out }
        let hours = Int(now.timeIntervalSince(checked) / 3600)
        out.insert(Check(id: "cron", label: "Controllo orario", ok: hours < 8, detail: hours < 8 ? checked.formatted(date: .omitted, time: .shortened) : "fermo da " + String(hours) + " ore"), at: min(1, out.count))
        return out
    }
}

extension ISO8601DateFormatter {
    static func lenient(_ text: String) -> Date? {
        let fractional = ISO8601DateFormatter(); fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return fractional.date(from: text) ?? ISO8601DateFormatter().date(from: text)
    }
}

/// What each rule type looks like and asks for. Areas and colours follow the section palette.
struct NativeAlertType {
    enum Area: String, CaseIterable { case finance = "Finanza", nutrition = "Nutrizione", calendar = "Calendario", other = "Altro" }
    enum Kind { case number(unit: String), text, choice([(String, String)]) }
    struct Field { let key: String; let label: String; let kind: Kind; let initial: JSONValue }
    let key: String, label: String, area: Area, symbol: String, timed: Bool, fields: [Field]
    let sample: (Record) -> String
    var color: Color {
        switch key {
        case "prayerTimes": return NativeDesign.bloomTitle
        case "custom": return NativeDesign.tasksTitle
        case "systemHealth": return NativeDesign.overGoal
        default: return area == .finance ? NativeDesign.financeTitle : area == .nutrition ? NativeDesign.nutritionFill : area == .calendar ? NativeDesign.calendarTitle : NativeDesign.tasksTitle
        }
    }
    static let frequencies: [(String, String)] = [("0", "1 a settimana in tutto"), ("1", "1 al mese per voce"), ("2", "1 al mese in tutto")]
    static let nutrients: [(String, String)] = [("protein", "Proteine"), ("kcal", "Calorie"), ("fibre", "Fibre")]
    static let all: [NativeAlertType] = [
        .init(key: "budgetBelow", label: "Budget sotto una soglia", area: .finance, symbol: "creditcard", timed: true, fields: [.init(key: "amount", label: "Soglia", kind: .number(unit: "€"), initial: .number(50))]) { "Ti restano " + String(Int(max(0, $0.amount("amount") - 12))) + " € per 9 giorni." },
        .init(key: "categoryOver", label: "Soglia fissa mensile per categoria", area: .finance, symbol: "tag", timed: true, fields: [.init(key: "category", label: "Categoria", kind: .text, initial: .string("")), .init(key: "amount", label: "Oltre", kind: .number(unit: "€ nel mese"), initial: .number(150))]) { $0.text("category", fallback: "Categoria") + ": " + String(Int($0.amount("amount") + 13)) + " € questo mese, oltre " + String(Int($0.amount("amount"))) + " €." },
        .init(key: "dailyBudget", label: "Quanto spendere oggi", area: .finance, symbol: "eurosign", timed: true, fields: []) { _ in "Oggi puoi spendere 38 €." },
        .init(key: "paceAbove", label: "Tendenza di spesa degli ultimi 3 mesi", area: .finance, symbol: "chart.line.uptrend.xyaxis", timed: false, fields: [.init(key: "percent", label: "Oltre la norma di", kind: .number(unit: "%"), initial: .number(10)), .init(key: "frequency", label: "Al massimo", kind: .choice(frequencies), initial: .number(1))]) { "Negli ultimi 3 mesi stai spendendo il " + String(Int($0.amount("percent") + 2)) + "% sopra la tua norma." },
        .init(key: "recurringOver", label: "Ricorrenti sopra la media storica", area: .finance, symbol: "arrow.triangle.2.circlepath", timed: false, fields: [.init(key: "percent", label: "Oltre la norma di", kind: .number(unit: "%"), initial: .number(25)), .init(key: "euro", label: "E almeno", kind: .number(unit: "€"), initial: .number(15)), .init(key: "frequency", label: "Al massimo", kind: .choice(frequencies), initial: .number(1))]) { _ in NativeRecurringAlertSnapshot.previewMessage(ruleType: "recurringOver") ?? "Anteprima non disponibile." },
        .init(key: "nutritionBelow", label: "Nutrizione sotto l'obiettivo", area: .nutrition, symbol: "leaf", timed: true, fields: [.init(key: "nutrient", label: "Cosa", kind: .choice(nutrients), initial: .string("protein")), .init(key: "percent", label: "Sotto il", kind: .number(unit: "% dell'obiettivo"), initial: .number(70))]) { ["kcal": "Calorie: 1.240 / 2.400 kcal.", "fibre": "Fibre: 12 / 30 g."][$0.text("nutrient")] ?? "Proteine: 92 / 160 g." },
        .init(key: "micronutrientBelow", label: "Micronutrienti bassi", area: .nutrition, symbol: "pills", timed: true, fields: [.init(key: "percent", label: "Sotto il", kind: .number(unit: "% del riferimento"), initial: .number(50)), .init(key: "days", label: "Per giorni di fila", kind: .number(unit: "giorni"), initial: .number(5))]) { "Negli ultimi " + String(Int($0.amount("days") == 0 ? 5 : $0.amount("days"))) + " giorni con diario: Vit. D 31%, Potassio 44% del riferimento." },
        .init(key: "shiftTomorrow", label: "Turno di domani", area: .calendar, symbol: "clock", timed: true, fields: []) { _ in "Domani: Mattina." },
        .init(key: "eventTomorrow", label: "Impegni di domani", area: .calendar, symbol: "calendar", timed: true, fields: []) { _ in "Domani: Dentista, Cena con Luca." },
        .init(key: "prayerTimes", label: "Orari della preghiera", area: .other, symbol: "moon", timed: false, fields: []) { "Maghrib tra " + String(Int($0["before"]?.number ?? 10)) + " minuti, alle 16:52" },
        .init(key: "custom", label: "Promemoria", area: .other, symbol: "bell", timed: true, fields: [.init(key: "title", label: "Titolo", kind: .text, initial: .string("Promemoria")), .init(key: "body", label: "Testo", kind: .text, initial: .string(""))]) { $0.text("body", fallback: "Il testo che scrivi.") },
        .init(key: "systemHealth", label: "Problemi del sito e dei dati", area: .other, symbol: "waveform.path.ecg", timed: false, fields: []) { _ in "Salute dall'iPhone: 3 giorni fa" },
    ]
    static func of(_ key: String) -> NativeAlertType? { all.first { $0.key == key } }

    /// One line under the rule's name (same wording as the site).
    static func detail(_ rule: Record) -> String {
        let params = rule.record("params")
        let frequency = (frequencies.first { $0.0 == String(Int(params["frequency"]?.number ?? 1)) } ?? frequencies[1]).1.lowercased()
        let what: String
        switch rule.text("type") {
        case "budgetBelow": what = "sotto " + String(Int(params.amount("amount"))) + " €"
        case "categoryOver": what = params.text("category", fallback: "?") + " oltre " + String(Int(params.amount("amount"))) + " €"
        case "paceAbove": what = "media 3 mesi oltre +" + String(Int(params.amount("percent"))) + "% · al massimo " + frequency
        case "recurringOver": what = "oltre +" + String(Int(params.amount("percent"))) + "% e +" + String(Int(params.amount("euro"))) + " €"
        case "nutritionBelow": what = "sotto il " + String(Int(params.amount("percent"))) + "% dell'obiettivo"
        case "micronutrientBelow": what = String(Int(params["days"]?.number ?? 5)) + " giorni sotto il " + String(Int(params.amount("percent"))) + "%"
        case "custom": what = params.text("body")
        case "prayerTimes":
            let names = params["prayers"]?.array.map(\.string).compactMap { key in NativeAlertsDoc.prayers.first { $0.key == key }?.name } ?? []
            let before = Int(params["before"]?.number ?? 10)
            what = (names.isEmpty ? "nessuna" : names.joined(separator: ", ")) + " · " + (before > 0 ? String(before) + " minuti prima" : "all'orario")
        case "systemHealth": what = "solo quando cambia qualcosa"
        default: what = ""
        }
        var parts = [what]
        if of(rule.text("type"))?.timed == true { parts.append("alle " + rule.text("time", fallback: "09:00") + " · " + days(rule)) }
        return parts.filter { !$0.isEmpty }.joined(separator: " · ")
    }
    static let dayLetters = ["L", "M", "M", "G", "V", "S", "D"]
    static func days(_ rule: Record) -> String {
        let chosen = (rule["days"]?.array ?? []).map { Int($0.number) }
        guard !chosen.isEmpty, chosen.count < 7 else { return "ogni giorno" }
        return (1...7).filter { chosen.contains($0) }.map { dayLetters[$0 - 1] }.joined(separator: " ")
    }
    static let deliveries: [(String, String)] = [("sound", "Con suono"), ("silent", "Senza suono"), ("quiet", "Discreta")]
}
