import SwiftUI

/// The stable screen owns the selection. Row gestures only ask for confirmation.
extension View {
    func loConfirmDeletion<Item>(_ selection: Binding<Item?>, title: String, action: String = "Elimina",
                                 detail: @escaping (Item) -> String, perform: @escaping (Item) -> Void) -> some View {
        alert(title, isPresented: Binding(
            get: { selection.wrappedValue != nil },
            set: { if !$0 { selection.wrappedValue = nil } }
        ), presenting: selection.wrappedValue) { item in
            Button("Annulla", role: .cancel) {}
            Button(action, role: .destructive) { perform(item) }
        } message: { item in
            Text(detail(item))
        }
    }

    func loDeleteMeal(_ selection: Binding<UUID?>, entries: [NativeNutritionEntry],
                      perform: @escaping (UUID) -> Void) -> some View {
        loConfirmDeletion(selection, title: "Eliminare la registrazione?", action: "Elimina da LifeOS e Apple Salute", detail: { id in
            let name = entries.first { $0.id == id }?.foodName ?? "Questa registrazione"
            return "Eliminerai «" + name + "» dal diario e i relativi campioni LifeOS da Apple Salute."
        }, perform: perform)
    }
}
