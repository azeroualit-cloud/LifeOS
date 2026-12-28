import Foundation

/// PERF-109: JSONValue's Codable conformance tries Bool, Double and String before an object, and every failed try
/// builds a DecodingError. On the archive and on the big server answers that dominated decoding time.
/// JSONSerialization parses once, in C, and the tree is converted without throwing.
/// The bytes stay plain JSON: files written by older builds are read here, files written here are read by them.
enum NativeFastJSON {
    static func parse(_ data: Data) throws -> JSONValue {
        value(try JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed]))
    }
    static func data(_ value: JSONValue) throws -> Data {
        let object = foundation(value)
        // NaN and infinity would raise an Objective-C exception here: JSONEncoder reports them as an error instead.
        guard JSONSerialization.isValidJSONObject(object) || isFragment(value) else { return try JSONEncoder().encode(value) }
        return try JSONSerialization.data(withJSONObject: object, options: [.fragmentsAllowed])
    }
    private static func isFragment(_ value: JSONValue) -> Bool {
        switch value {
        case .object, .array: return false
        case .number(let n): return n.isFinite
        default: return true
        }
    }
    static func value(_ any: Any) -> JSONValue {
        switch any {
        case let s as String: return .string(s)
        case let n as NSNumber:
            // __NSCFBoolean is an NSNumber too: only the CFBoolean singletons are booleans.
            return CFGetTypeID(n) == CFBooleanGetTypeID() ? .bool(n.boolValue) : .number(n.doubleValue)
        case let d as [String: Any]:
            var out = Record(minimumCapacity: d.count)
            for (k, v) in d { out[k] = value(v) }
            return .object(out)
        case let a as [Any]: return .array(a.map(value))
        default: return .null
        }
    }
    static func foundation(_ value: JSONValue) -> Any {
        switch value {
        case .object(let o):
            var out = [String: Any](minimumCapacity: o.count)
            for (k, v) in o { out[k] = foundation(v) }
            return out
        case .array(let a): return a.map(foundation)
        case .string(let s): return s
        case .number(let n): return NSNumber(value: n)
        case .bool(let b): return NSNumber(value: b)
        case .null: return NSNull()
        }
    }
}

extension NativeArchive {
    /// Same keys and Date encoding (seconds since 2001) as the synthesized JSONEncoder output, so either path reads the other.
    func fastData() throws -> Data {
        var root: [String: Any] = [
            "life": NativeFastJSON.foundation(.object(life)), "finance": NativeFastJSON.foundation(.object(finance)),
            "plan": NativeFastJSON.foundation(.object(plan)), "demo": demo, "imported": imported, "routineDay": routineDay,
            "financeMonth": financeMonth, "calendarMonth": calendarMonth,
            "changes110": NativeFastJSON.foundation(.array(changes110.map { .object($0) })),
            "pending": pending.map { write -> [String: Any] in
                var row: [String: Any] = ["id": write.id, "method": write.method, "payload": NativeFastJSON.foundation(.object(write.payload)), "accepted": write.accepted]
                if let flag = write.awaitingVerification { row["awaitingVerification"] = flag }
                if let args = write.args { row["args"] = NativeFastJSON.foundation(.array(args)) }
                return row
            }
        ]
        if let planPaymentIntent { root["planPaymentIntent"] = try JSONSerialization.jsonObject(with: JSONEncoder().encode(planPaymentIntent)) }
        if let refreshedAt { root["refreshedAt"] = refreshedAt.timeIntervalSinceReferenceDate }
        if let endpoint { root["endpoint"] = endpoint }
        if let financeRefreshedAt { root["financeRefreshedAt"] = financeRefreshedAt.timeIntervalSinceReferenceDate }
        if let lifeRefreshedAt { root["lifeRefreshedAt"] = lifeRefreshedAt.timeIntervalSinceReferenceDate }
        guard JSONSerialization.isValidJSONObject(root) else { return try JSONEncoder().encode(self) }
        return try JSONSerialization.data(withJSONObject: root)
    }
    /// Mirrors init(from:): the same required keys, the same fallbacks. Anything unexpected falls back to JSONDecoder.
    static func fast(_ data: Data) throws -> NativeArchive {
        guard let root = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              case .object(let life)? = root["life"].map(NativeFastJSON.value),
              case .object(let finance)? = root["finance"].map(NativeFastJSON.value),
              case .object(let plan)? = root["plan"].map(NativeFastJSON.value),
              let rows = root["pending"] as? [[String: Any]],
              let demo = root["demo"] as? Bool, let imported = root["imported"] as? Bool,
              let routineDay = root["routineDay"] as? String else {
            return try JSONDecoder().decode(NativeArchive.self, from: data)
        }
        var pending: [PendingWrite] = []
        for row in rows {
            guard let id = row["id"] as? String, let method = row["method"] as? String,
                  case .object(let payload)? = row["payload"].map(NativeFastJSON.value) else {
                return try JSONDecoder().decode(NativeArchive.self, from: data)
            }
            let args = (row["args"] as? [Any]).map { $0.map(NativeFastJSON.value) }
            pending.append(PendingWrite(id: id, method: method, payload: payload, accepted: row["accepted"] as? Bool ?? false, awaitingVerification: row["awaitingVerification"] as? Bool, args: args))
        }
        func date(_ key: String) -> Date? { (root[key] as? NSNumber).map { Date(timeIntervalSinceReferenceDate: $0.doubleValue) } }
        var archive = NativeArchive(life: life, finance: finance, plan: plan, pending: pending, demo: demo, imported: imported)
        if let intent = root["planPaymentIntent"], !(intent is NSNull) {
            archive.planPaymentIntent = try JSONDecoder().decode(NativePlanPaymentIntent.self, from: JSONSerialization.data(withJSONObject: intent))
        }
        if let changes = root["changes110"] { archive.changes110 = NativeFastJSON.value(changes).array.map(\.object) }
        archive.refreshedAt = date("refreshedAt")
        archive.endpoint = root["endpoint"] as? String
        archive.routineDay = routineDay
        archive.financeMonth = root["financeMonth"] as? String ?? CivilDate.month()
        archive.calendarMonth = root["calendarMonth"] as? String ?? CivilDate.month()
        archive.financeRefreshedAt = date("financeRefreshedAt") ?? archive.refreshedAt
        archive.lifeRefreshedAt = date("lifeRefreshedAt") ?? archive.refreshedAt
        return archive
    }
}

/// PERF-109: the archive is written off the main thread. Saves that arrive while a write is waiting replace it:
/// only the newest copy reaches the disk. `flush()` waits for it (relaunch in tests, app going to background).
final class NativeArchiveWriter: @unchecked Sendable {
    static let shared = NativeArchiveWriter()
    private let queue = DispatchQueue(label: "lifeos.archive-writer", qos: .utility)
    private let lock = NSLock()
    private var waiting: [URL: NativeArchive] = [:]
    func write(_ archive: NativeArchive, to file: URL, failed: @escaping @Sendable (String) -> Void) {
        lock.lock(); let scheduled = waiting[file] != nil; waiting[file] = archive; lock.unlock()
        guard !scheduled else { return }
        queue.async { [self] in
            lock.lock(); let next = waiting.removeValue(forKey: file); lock.unlock()
            guard let next else { return }
            do { try Self.store(next, to: file) } catch { failed(error.localizedDescription) }
        }
    }
    static func store(_ archive: NativeArchive, to file: URL) throws {
        try archive.fastData().write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
    func flush() { queue.sync {} }
}
