import SwiftUI
import UIKit

struct NativeOperationReceipt: Equatable, Sendable {
    enum Result: Equatable, Sendable {
        case local, queued, offline, updated, refreshRequired
    }
    let id = UUID()
    let result: Result
    init(_ result: Result) { self.result = result }

    var symbol: String {
        switch result {
        case .local, .updated: "checkmark.circle.fill"
        case .queued: "clock"
        case .offline: "wifi.slash"
        case .refreshRequired: "exclamationmark.triangle"
        }
    }

    var title: String {
        switch result {
        case .local: "Modifica salvata sul dispositivo"
        case .updated: "Modifica completata"
        case .queued: "Salvato sul dispositivo · Invio in attesa"
        case .offline: "Offline · Invio al ritorno della rete"
        case .refreshRequired: "Operazione inviata. Sincronizza prima di riprovare."
        }
    }
}

/// The receipt only follows a real write. A disappearing spinner is not an acknowledgement.
struct NativeOperationFeedback: View {
    @EnvironmentObject private var store: NativeStore
    @Environment(\.nativeReduceMotion) private var reduceMotion
    @State private var visible: NativeOperationReceipt?
    @State private var progress: String?

    private var activity: String? {
        if store.busy { return "Operazione in corso" }
        if store.plansBusy { return "Aggiornamento piani" }
        if store.syncing && store.syncStatus == "Sincronizzazione…" {
            return store.state.refreshedAt == nil ? "Caricamento dati" : "Sincronizzazione"
        }
        return nil
    }

    var body: some View {
        ZStack {
            if let visible {
                Label(visible.title, systemImage: visible.symbol)
                    .id(visible.id)
                    .transition(reduceMotion ? .identity : .opacity.combined(with: .scale(scale: 0.96)))
            } else if let progress {
                HStack { ProgressView().controlSize(.small); Text(progress) }
            }
        }
        .font(.subheadline.weight(.medium))
        .multilineTextAlignment(.center)
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background {
            if visible != nil || progress != nil {
                RoundedRectangle(cornerRadius: 18).fill(.regularMaterial)
            }
        }
        .padding(.horizontal)
        .animation(reduceMotion ? nil : .easeOut(duration: 0.18), value: visible)
        .animation(reduceMotion ? nil : .easeOut(duration: 0.18), value: progress)
        .task(id: activity) {
            progress = nil
            guard let activity else { return }
            // Delay only the indicator, never the action.
            try? await Task.sleep(nanoseconds: 300_000_000)
            guard !Task.isCancelled else { return }
            progress = activity
        }
        .onChange(of: store.operationReceipt) { _, receipt in
            visible = receipt
        }
        .onChange(of: store.error) { _, error in
            if error != nil { visible = nil }
        }
        .onChange(of: store.state.pending.count) { _, count in
            if count == 0 && (visible?.result == .queued || visible?.result == .offline) { visible = nil }
        }
        .task(id: visible?.id) {
            guard let visible else { return }
            UIAccessibility.post(notification: .announcement, argument: visible.title)
            try? await Task.sleep(nanoseconds: visible.result == .refreshRequired ? 5_000_000_000 : 2_000_000_000)
            if !Task.isCancelled && self.visible?.id == visible.id { self.visible = nil }
        }
    }
}
