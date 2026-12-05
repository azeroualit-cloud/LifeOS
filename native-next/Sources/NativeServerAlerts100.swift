import Foundation
import BackgroundTasks

/// SERVER-ALERTS-100: the Worker evaluates alert rules (for example a micronutrient below its reference for N days) and writes
/// ready messages into the alerts document under «inbox». The app only schedules them as local notifications, so new rule
/// kinds never need a new build. Old documents without «inbox» behave exactly as before.
enum NativeHubInbox {
    struct Message: Equatable {
        let id: String, rule: String, date: Date, title: String, body: String, delivery: String
    }
    /// Messages that are still in the future and not expired. Pure, tested.
    static func messages(doc: [String: JSONValue], now: Date) -> [Message] {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let plain = ISO8601DateFormatter()
        func parse(_ text: String) -> Date? { formatter.date(from: text) ?? plain.date(from: text) }
        var out: [Message] = []
        for item in doc.record("inbox").records("items") {
            let id = item.text("id")
            guard !id.isEmpty, let at = parse(item.text("at")), at > now else { continue }
            if let expires = parse(item.text("expires")), expires <= now { continue }
            let title = item.text("title"), body = item.text("body")
            guard !title.isEmpty || !body.isEmpty else { continue }
            out.append(Message(id: id, rule: item.text("rule", fallback: "server"), date: at, title: title, body: body, delivery: item.text("delivery", fallback: "sound")))
        }
        return out.sorted { $0.date < $1.date }
    }
}

/// Background refresh: iOS decides when (a few times a day for an app that is opened often); each run reads the alerts
/// document again and re-schedules the local notifications. Opening the app does the same thing.
enum NativeServerAlerts {
    static let taskID = "com.nas.lifeos.alerts-refresh"
    static func register() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: taskID, using: nil) { task in
            guard let task = task as? BGAppRefreshTask else { task.setTaskCompleted(success: false); return }
            scheduleNext()
            let work = Task { @MainActor in
                await NativeHub95.shared.refresh(store: NativeServices.store, health: NativeServices.health)
                task.setTaskCompleted(success: !Task.isCancelled)
            }
            task.expirationHandler = { work.cancel() }
        }
    }
    static func scheduleNext() {
        let request = BGAppRefreshTaskRequest(identifier: taskID)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 60 * 60)
        try? BGTaskScheduler.shared.submit(request)
    }
}
