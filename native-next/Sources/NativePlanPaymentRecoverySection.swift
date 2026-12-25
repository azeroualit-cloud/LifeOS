import SwiftUI

/// A committed-or-unknown direct payment can outlive the editor or even close its goal.
/// Keep a manual recovery entry in Budget and in plan detail; never silently resend on appear.
struct NativePlanPaymentRecoverySection: View {
    @EnvironmentObject var store: NativeStore
    @AppStorage("native-hide-money") private var hidden = false
    @State private var checking = false
    @State private var feedback: String?
    var onResolved: (NativeCanonicalPlanResult) -> Void = { _ in }
    var body: some View {
        if store.state.planPaymentIntent != nil || feedback != nil {
            Section(store.state.planPaymentIntent != nil ? "Pagamento in sospeso" : "Esito pagamento") {
                if let intent = store.state.planPaymentIntent {
                    LabeledContent(CivilDate.label(intent.request.command.date), value: hidden ? "•••• €" : (Double(intent.request.command.amountCents) / 100).euro)
                    Text("Esito da verificare. Non registrare un nuovo pagamento: riprendi esattamente quello conservato.")
                        .font(.footnote).foregroundStyle(NativeDesign.secondary)
                    Button(checking ? "Verifica in corso…" : "Verifica esito") { Task { await retry() } }
                        .disabled(checking || store.busy || store.syncing || store.needsSignIn)
                        .accessibilityIdentifier("plan-payment-recovery")
                }
                if let feedback { NativeInlineMessage(text: feedback) }
            }.listRowBackground(NativeDesign.surface)
        }
    }
    private func retry() async {
        guard !checking else { return }
        checking = true; defer { checking = false }
        do {
            let result = try await store.retryPlanPayment()
            switch result {
            case .applied(let receipt): await store.refreshAfterPlanPayment(receipt); feedback = "Pagamento confermato. Nessun secondo addebito."
            case .stale: feedback = "Il server ha rifiutato la bozza precedente. Riapri il pagamento e verifica i dati aggiornati."
            }
            onResolved(result)
        } catch { feedback = "Esito ancora da verificare. " + NativeFailure.message(error, writing: false) }
    }
}
