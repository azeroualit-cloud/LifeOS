import Foundation

/// The API keeps `done` for compatibility; section membership is independent.
enum NativeTaskList {
    static func section(_ row: Record) -> String {
        if row.text("status") == "waiting" { return "waiting" }
        return row.text("status") == "done" && row.text("section_status") == "waiting" ? "waiting" : "todo"
    }
    static func rows(_ tasks: [Record], category: String, section: String, today: String = CivilDate.day()) -> [Record] {
        tasks.filter {
            guard $0.text("list_kind") == category else { return false }
            if section == "done" { return $0.text("status") == "done" }
            return $0.text("status") != "done" && self.section($0) == section && ($0.text("scheduled_date").isEmpty || $0.text("scheduled_date") <= today)
        }.sorted(by: ordered)
    }

    /// The lists screen includes scheduled tasks regardless of date.
    struct Snapshot {
        var counts: [String: Int] = [:]
        var open: [Record] = [], waiting: [Record] = [], done: [Record] = []

        init(_ tasks: [Record], category: String) {
            for task in tasks {
                let key = task.text("list_kind")
                let status = task.text("status")
                if status == "done" {
                    if key == category { done.append(task) }
                } else if task.text("scheduled_date") > "9999-12-31" {
                    continue
                } else if status == "waiting" {
                    if key == category { waiting.append(task) }
                } else {
                    counts[key, default: 0] += 1
                    if key == category { open.append(task) }
                }
            }
            open.sort(by: ordered)
            waiting.sort(by: ordered)
            done.sort(by: ordered)
        }
    }

    private static func ordered(_ lhs: Record, _ rhs: Record) -> Bool {
        let a = lhs.amount("sort_order"), b = rhs.amount("sort_order")
        return a == b ? lhs.integer("id") < rhs.integer("id") : a < b
    }
    static func completionStatus(_ row: Record) -> String {
        row.text("status") == "done" ? section(row) : "done"
    }
    static func reorderIDs(tasks: [Record], category: String, visibleIDs: [Int]) -> [Int] {
        let all = tasks.filter { $0.text("list_kind") == category && $0.text("status") == "todo" }.sorted {
            ($0.amount("sort_order"), $0.integer("id")) < ($1.amount("sort_order"), $1.integer("id"))
        }.map { $0.integer("id") }
        let visible = Set(visibleIDs), allowed = Set(all)
        return visibleIDs.filter { allowed.contains($0) } + all.filter { !visible.contains($0) }
    }
}
