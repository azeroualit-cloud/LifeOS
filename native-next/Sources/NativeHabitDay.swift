import Foundation

enum NativeHabitDay {
    static func day(_ now: Date, previous: ShiftKind?) -> String {
        let today = CivilDate.day(now)
        let hour = CivilDate.calendar.component(.hour, from: now)
        return hour < (previous == .night ? 7 : 5) ? CivilDate.adding(-1, to: today) : today
    }

    static func day(_ now: Date, shifts: [Record]) -> String {
        let yesterday = CivilDate.adding(-1, to: CivilDate.day(now))
        let previous = shifts.first { $0.text("day") == yesterday }?.text("kind")
        return day(now, previous: previous.flatMap { ShiftKind(rawValue: $0) })
    }

    static func field(_ day: String, snapshot: String) -> String? {
        if day == snapshot { return "checked" }
        if !snapshot.isEmpty && day == CivilDate.adding(-1, to: snapshot) { return "previousChecked" }
        return nil
    }

    static func rows(_ life: Record, day: String) -> [Record] {
        let key = field(day, snapshot: life.text("today"))
        return life.records("routines").map { original in
            var row = original
            row["checked"] = .bool(key.map { original.flag($0) } ?? false)
            row["habitDay"] = .string(day)
            return row
        }
    }
}
