import Foundation

/// Foundation-only adapter for the versioned Finance catalog. It never writes
/// transactions, redirects historical records, or performs its own networking.
enum FinanceCatalogKind: String, Codable, Hashable {
    case expense, income
}

struct FinanceCatalogDocument: Codable, Equatable {
    struct Group: Codable, Equatable {
        let id: String
        let kind: FinanceCatalogKind
        let label: String
    }
    struct Category: Codable, Equatable {
        let id: String
        let kind: FinanceCatalogKind
        let groupId: String
        let label: String
        let legacy: String
        let active: Bool
        let role: String?
        let redirectTo: String?
    }
    struct Rule: Codable, Equatable {
        let id: String
        let phrase: String
        let categoryId: String
    }
    let schema: Int
    let groups: [Group]
    let categories: [Category]
    let rules: [Rule]
}

struct FinanceCatalogSnapshot: Codable, Equatable {
    let revision: Int64
    let doc: FinanceCatalogDocument
    let canUndo: Bool
}

private struct FinanceCatalogReadEnvelope: Decodable {
    let data: FinanceCatalogSnapshot
}

struct FinanceLegacyGroup {
    let id: String
    let label: String
    let values: [String]
}

struct FinanceCategoryChoice: Identifiable, Equatable {
    enum Identity: Hashable {
        case category(String)
        case original(FinanceCatalogKind, Data)
        case fallback(FinanceCatalogKind, Data)
    }
    enum Status: Equatable { case active, archived, unknown, fallback }
    let id: Identity
    let label: String
    /// The exact wire value. Labels are never substituted here.
    let storedValue: String
    let status: Status
}

struct FinanceCategoryPicker {
    struct Group: Identifiable {
        let id: String
        let label: String
        let choices: [FinanceCategoryChoice]
    }
    let groups: [Group]
    let retainedOriginal: FinanceCategoryChoice?
    let selection: FinanceCategoryChoice.Identity?

    func storedValue(for id: FinanceCategoryChoice.Identity) -> String? {
        if let retainedOriginal, retainedOriginal.id == id { return retainedOriginal.storedValue }
        return groups.lazy.flatMap(\.choices).first(where: { $0.id == id })?.storedValue
    }
}

struct FinanceCatalogPresentation: Equatable {
    let storedValue: String
    let label: String
    let status: FinanceCategoryChoice.Status
}

struct FinanceCatalogReadAdapter {
    enum Rejection: Equatable, Error { case malformed, identityChanged, revisionMismatch }
    enum Ingest: Equatable {
        case accepted(Int64), confirmed(Int64), stale(Int64), rejected(Rejection)
    }
    enum SourceFailure: Equatable { case offline, unauthorized, unsupported, server, rejected(Rejection), expired }
    enum ReadStatus: Equatable {
        case fresh(Int64), cached(Int64, SourceFailure?), fallback(SourceFailure?)
    }
    private struct Cached: Codable {
        let format: Int
        let accountScope: String
        let snapshot: FinanceCatalogSnapshot
        let confirmedAt: Date
    }

    private static let maxBytes = 128 * 1024
    private static let maxRevision: Int64 = 9_007_199_254_740_991
    private let accountScope: String
    private(set) var snapshot: FinanceCatalogSnapshot?
    private var confirmedAt: Date?
    private var validatedThisSession = false
    private var failure: SourceFailure?

    /// Scope must identify the local account and deployment namespace together.
    /// No persistence for an empty scope; unrelated scopes never read this cache.
    init(accountScope: String, cachedData: Data? = nil, now: Date = Date()) {
        self.accountScope = accountScope
        guard !accountScope.isEmpty, let cachedData, cachedData.count <= Self.maxBytes,
              let cache = try? JSONDecoder().decode(Cached.self, from: cachedData),
              cache.format == 1, cache.accountScope == accountScope,
              cache.confirmedAt.timeIntervalSinceReferenceDate.isFinite, cache.confirmedAt <= now,
              Self.valid(cache.snapshot) else { return }
        snapshot = cache.snapshot
        confirmedAt = cache.confirmedAt
    }

    mutating func receive(_ data: Data, now: Date = Date()) -> Ingest {
        guard data.count <= Self.maxBytes, now.timeIntervalSinceReferenceDate.isFinite,
              let incoming = try? JSONDecoder().decode(FinanceCatalogReadEnvelope.self, from: data).data,
              Self.valid(incoming) else { return rejected(.malformed) }
        let result: Ingest
        if let snapshot {
            if incoming.revision < snapshot.revision { return .stale(incoming.revision) }
            if incoming.revision == snapshot.revision {
                // Equality alone accepts canonically equivalent Unicode spellings;
                // storage keys are a wire contract and must also match bytes.
                guard incoming == snapshot else { return rejected(.revisionMismatch) }
                guard Self.retainsIdentity(snapshot.doc, incoming.doc) else { return rejected(.identityChanged) }
                result = .confirmed(incoming.revision)
            } else {
                guard Self.retainsIdentity(snapshot.doc, incoming.doc) else { return rejected(.identityChanged) }
                result = .accepted(incoming.revision)
            }
        } else {
            result = .accepted(incoming.revision)
        }
        snapshot = incoming
        confirmedAt = now
        validatedThisSession = true
        failure = nil
        return result
    }

    mutating func noteFailure(_ reason: SourceFailure) { failure = reason }
    mutating func reset() {
        snapshot = nil
        confirmedAt = nil
        validatedThisSession = false
        failure = nil
    }
    func readStatus(now: Date = Date(), maxAge: TimeInterval = 86_400) -> ReadStatus {
        guard let snapshot else { return .fallback(failure) }
        if let failure { return .cached(snapshot.revision, failure) }
        guard validatedThisSession, let confirmedAt else { return .cached(snapshot.revision, nil) }
        let age = now.timeIntervalSince(confirmedAt)
        return age >= 0 && age <= max(0, maxAge) ? .fresh(snapshot.revision) : .cached(snapshot.revision, .expired)
    }
    func cacheData() -> Data? {
        guard !accountScope.isEmpty, let snapshot, let confirmedAt,
              let data = try? JSONEncoder().encode(Cached(format: 1, accountScope: accountScope, snapshot: snapshot, confirmedAt: confirmedAt)),
              data.count <= Self.maxBytes else { return nil }
        return data
    }

    func historical(_ rawValue: String, kind: FinanceCatalogKind) -> FinanceCatalogPresentation {
        let category = snapshot?.doc.categories.first { $0.kind == kind && Self.key($0.legacy) == Self.key(rawValue) }
        return FinanceCatalogPresentation(
            storedValue: rawValue, label: category?.label ?? rawValue,
            status: category.map { $0.active ? .active : .archived } ?? .unknown
        )
    }

    func picker(kind: FinanceCatalogKind, current rawValue: String?, fallback: [FinanceLegacyGroup] = []) -> FinanceCategoryPicker {
        let groups: [FinanceCategoryPicker.Group]
        if let doc = snapshot?.doc {
            groups = doc.groups.filter { $0.kind == kind }.compactMap { group in
                let choices = doc.categories.filter { $0.groupId == group.id && $0.active }.map {
                    FinanceCategoryChoice(id: .category($0.id), label: $0.label, storedValue: $0.legacy, status: .active)
                }
                return choices.isEmpty ? nil : .init(id: group.id, label: group.label, choices: choices)
            }
        } else {
            var emitted = Set<Data>()
            groups = fallback.compactMap { group in
                let choices = group.values.compactMap { value -> FinanceCategoryChoice? in
                    let bytes = Data(value.utf8)
                    guard !Self.key(value).isEmpty, emitted.insert(bytes).inserted else { return nil }
                    return .init(id: .fallback(kind, bytes), label: value, storedValue: value, status: .fallback)
                }
                return choices.isEmpty ? nil : .init(id: group.id, label: group.label, choices: choices)
            }
        }
        guard let rawValue else { return .init(groups: groups, retainedOriginal: nil, selection: nil) }
        if let selected = groups.lazy.flatMap(\.choices).first(where: { Self.sameBytes($0.storedValue, rawValue) }) {
            return .init(groups: groups, retainedOriginal: nil, selection: selected.id)
        }
        let record = historical(rawValue, kind: kind)
        let original = FinanceCategoryChoice(id: .original(kind, Data(rawValue.utf8)),
                                             label: record.label, storedValue: rawValue, status: record.status)
        return .init(groups: groups, retainedOriginal: original, selection: original.id)
    }

    private mutating func rejected(_ reason: Rejection) -> Ingest {
        failure = .rejected(reason)
        return .rejected(reason)
    }
    private static func sameBytes(_ lhs: String, _ rhs: String) -> Bool { lhs.utf8.elementsEqual(rhs.utf8) }
    private static func retainsIdentity(_ old: FinanceCatalogDocument, _ new: FinanceCatalogDocument) -> Bool {
        let byID = Dictionary(uniqueKeysWithValues: new.categories.map { ($0.id, $0) })
        return old.categories.allSatisfy {
            guard let found = byID[$0.id] else { return false }
            return found.kind == $0.kind && found.role == $0.role && sameBytes(found.legacy, $0.legacy)
        }
    }
    private static func valid(_ snapshot: FinanceCatalogSnapshot) -> Bool {
        let doc = snapshot.doc
        guard snapshot.revision >= 0, snapshot.revision <= maxRevision, doc.schema == 1,
              doc.groups.count <= 100, doc.categories.count <= 400, doc.rules.count <= 400 else { return false }
        var ids = Set<String>(), groups = Set<String>(), stored = Set<String>()
        var labels = Set<String>(), roles = Set<String>(), keywords = Set<String>()
        var groupsByID: [String: FinanceCatalogDocument.Group] = [:]
        var categoriesByID: [String: FinanceCatalogDocument.Category] = [:]
        for group in doc.groups {
            guard validID(group.id), ids.insert(group.id).inserted, validLabel(group.label),
                  groups.insert(group.kind.rawValue + "\0" + key(group.label)).inserted else { return false }
            groupsByID[group.id] = group
        }
        for item in doc.categories {
            guard validID(item.id), ids.insert(item.id).inserted, groupsByID[item.groupId]?.kind == item.kind,
                  validLabel(item.label), validLabel(item.legacy),
                  stored.insert(item.kind.rawValue + "\0" + key(item.legacy)).inserted else { return false }
            if item.active && !labels.insert(item.groupId + "\0" + key(item.label)).inserted { return false }
            if let role = item.role, !role.isEmpty {
                guard validID(role), item.active, roles.insert(role).inserted else { return false }
            }
            if let redirect = item.redirectTo, !redirect.isEmpty {
                guard !item.active, redirect != item.id else { return false }
            }
            categoriesByID[item.id] = item
        }
        for item in doc.categories {
            if let redirect = item.redirectTo, !redirect.isEmpty {
                guard let target = categoriesByID[redirect], target.active, target.kind == item.kind else { return false }
            }
        }
        for rule in doc.rules {
            let phrase = phraseKey(rule.phrase)
            guard validID(rule.id), ids.insert(rule.id).inserted, categoriesByID[rule.categoryId]?.kind == .expense,
                  validLabel(rule.phrase), !phrase.isEmpty, keywords.insert(phrase).inserted else { return false }
        }
        return true
    }
    private static func validID(_ value: String) -> Bool {
        let bytes = value.utf8
        guard let head = bytes.first, (97...122).contains(head), bytes.count <= 64 else { return false }
        return bytes.dropFirst().allSatisfy { (97...122).contains($0) || (48...57).contains($0) || [45, 46, 95].contains($0) }
    }
    private static func validLabel(_ value: String) -> Bool {
        value.utf16.count <= 60 && !key(value).isEmpty &&
            !value.unicodeScalars.contains { $0.properties.generalCategory == .control || $0.properties.generalCategory == .format }
    }
    private static func jsWhitespace(_ c: Unicode.Scalar) -> Bool {
        switch c.value {
        case 0x9...0xD, 0x20, 0xA0, 0x1680, 0x2000...0x200A, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF: return true
        default: return false
        }
    }
    private static func key(_ value: String) -> String {
        value.precomposedStringWithCanonicalMapping.unicodeScalars.split(whereSeparator: jsWhitespace)
            .map { String(String.UnicodeScalarView($0)) }.joined(separator: " ").lowercased(with: Locale(identifier: "it_IT"))
    }
    private static func phraseKey(_ value: String) -> String {
        key(value).unicodeScalars.split { c in
            switch c.properties.generalCategory {
            case .uppercaseLetter, .lowercaseLetter, .titlecaseLetter, .modifierLetter, .otherLetter,
                 .decimalNumber, .letterNumber, .otherNumber: return false
            default: return true
            }
        }.map { String(String.UnicodeScalarView($0)) }.joined(separator: " ")
    }
}
