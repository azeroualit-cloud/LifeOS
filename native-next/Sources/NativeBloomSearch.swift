import Foundation
import UIKit
import Vision

/// BLOOM-SEARCH-109: the search of the Libreria also reads the text inside photos (on-device Vision) and the
/// title of saved links. Words are matched without caring for case or accents; every word must be found.
enum NativeBloomSearch {
    static func fold(_ text: String) -> String {
        text.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "it_IT"))
    }
    static func words(_ query: String) -> [String] {
        fold(query).split { !$0.isLetter && !$0.isNumber }.map(String.init)
    }
    /// `indexed` is the text already folded by the index (photos, link titles).
    static func matches(_ item: Record, indexed: String, query: String) -> Bool {
        let needles = words(query)
        guard !needles.isEmpty else { return true }
        let links = (item["noteLinks"]?.array.map(\.string) ?? []).joined(separator: " ")
        let haystack = fold([item.text("title"), item.text("text"), item.text("notes"), item.text("urlString"), item.text("fileName"), links].joined(separator: " ")) + " " + indexed
        return needles.allSatisfy { haystack.contains($0) }
    }
    static func isHash(_ value: String) -> Bool { value.count == 64 && value.allSatisfy { $0.isHexDigit } }
    /// Content hashes of the images of a note (the stored file names).
    static func imageHashes(_ item: Record) -> [String] {
        var hashes: [String] = []
        if item.text("kind") == "image" { hashes.append(item.text("lifeosFileSHA256")) }
        for file in item.records("noteFiles") where file.text("type").hasPrefix("public.image") || ["public.jpeg", "public.png", "public.heic"].contains(file.text("type")) {
            hashes.append(file.text("lifeosFileSHA256"))
        }
        return hashes.filter(isHash)
    }
    static func linkURLs(_ item: Record) -> [String] {
        var urls: [String] = []
        if item.text("kind") == "link" { urls.append(item.text("urlString")) }
        urls += item["noteLinks"]?.array.map(\.string) ?? []
        return urls.filter { raw in URL(string: raw).map { ["http", "https"].contains($0.scheme?.lowercased() ?? "") && $0.host != nil } ?? false }
    }
}

/// Disposable index in Caches (never part of the archive or the sync): rebuilt in the background when missing.
@MainActor final class NativeBloomSearchIndex: ObservableObject {
    static let shared = NativeBloomSearchIndex()
    struct Entry: Codable { var text: String; var ok: Bool; var at: Date }
    /// Bumps while the index grows so the list searches again.
    @Published private(set) var revision = 0
    private var entries: [String: Entry] = [:]
    private var running = false
    private let file: URL

    init(directory: URL? = nil) {
        let base = directory ?? FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        file = base.appendingPathComponent("BloomSearchIndex.json")
        if let data = try? Data(contentsOf: file), let saved = try? JSONDecoder().decode([String: Entry].self, from: data) { entries = saved }
    }
    /// Folded text of the photos and links of one note; empty until they are indexed.
    func text(for item: Record) -> String {
        let keys = NativeBloomSearch.imageHashes(item).map { "img:" + $0 } + NativeBloomSearch.linkURLs(item).map { "url:" + $0 }
        return keys.compactMap { entries[$0]?.text }.joined(separator: " ")
    }
    func record(_ key: String, text: String, ok: Bool) {
        entries[key] = Entry(text: NativeBloomSearch.fold(text), ok: ok, at: Date())
    }
    func needs(_ key: String, now: Date = Date()) -> Bool {
        guard let entry = entries[key] else { return true }
        return !entry.ok && now.timeIntervalSince(entry.at) >= 7 * 86400 // a failed link is retried after a week
    }
    private func persist() {
        guard let data = try? JSONEncoder().encode(entries) else { return }
        try? data.write(to: file, options: .atomic)
    }
    /// Reads the photos and links that are not indexed yet, one at a time, at low priority.
    func refresh(store: NativeBloomStore) async {
        guard !running else { return }
        running = true; defer { running = false }
        var live = Set<String>(), changed = 0
        for item in store.archive.items {
            live.formUnion(NativeBloomSearch.imageHashes(item).map { "img:" + $0 })
            live.formUnion(NativeBloomSearch.linkURLs(item).map { "url:" + $0 })
        }
        for item in store.archive.items where !item.flag("archived") {
            for hash in NativeBloomSearch.imageHashes(item) where needs("img:" + hash) {
                if Task.isCancelled { break }
                guard let url = store.fileURL(hash: hash) else { continue }
                record("img:" + hash, text: await Self.recognize(url), ok: true)
                changed += 1
                if changed % 10 == 0 { persist(); revision += 1 }
            }
            for raw in NativeBloomSearch.linkURLs(item) where needs("url:" + raw) {
                if Task.isCancelled { break }
                guard let url = URL(string: raw) else { continue }
                let title = await NativeBloomLinkPreviews.shared.load(url)?.title ?? ""
                record("url:" + raw, text: title + " " + (url.host ?? ""), ok: !title.isEmpty)
                changed += 1
                if changed % 10 == 0 { persist(); revision += 1 }
            }
            if Task.isCancelled { break }
        }
        if !Task.isCancelled { entries = entries.filter { live.contains($0.key) } }
        if changed > 0 || entries.count != live.count { persist(); revision += 1 }
    }
    nonisolated static func recognize(_ url: URL) async -> String {
        await Task.detached(priority: .utility) { () -> String in
            guard let data = try? Data(contentsOf: url) else { return "" }
            let request = VNRecognizeTextRequest()
            request.recognitionLevel = .accurate
            request.recognitionLanguages = ["it-IT", "en-US"]
            request.usesLanguageCorrection = true
            do { try VNImageRequestHandler(data: data, options: [:]).perform([request]) } catch { return "" }
            let lines = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
            return String(lines.joined(separator: " ").prefix(4000))
        }.value
    }
}
