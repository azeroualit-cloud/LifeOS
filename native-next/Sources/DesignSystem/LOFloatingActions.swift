import SwiftUI

/// One action in the floating pill (ICONS-100): bold coloured symbol, 44 pt touch target.
struct LOFloatingAction: Identifiable {
    let id: String
    let symbol: String
    let label: String
    var prominent = false
    var disabled = false
    var identifier: String? = nil
    /// Icon colour (FitBee style, Nas 10/12); nil keeps the default primary/black.
    var color: Color? = nil
    let action: () -> Void
}

/// Floating pill above the tab bar, bottom trailing. Replaces the small isolated icons
/// that used to sit in their own row under the title (Calendario, Bloom Libreria).
struct LOFloatingActions: View {
    let items: [LOFloatingAction]
    var body: some View {
        HStack(spacing: NativeDesign.Space.xs) {
            ForEach(items) { item in
                Button(action: item.action) {
                    Group {
                        if item.symbol.hasPrefix("lifeos.") { NativeSymbol(symbol: item.symbol) } else { Image(systemName: item.symbol) }
                    }
                    .font(.title2.weight(.semibold))
                        .foregroundStyle(item.color ?? (item.prominent ? Color.black : Color.primary))
                        .frame(width: NativeDesign.Layout.touchTarget, height: NativeDesign.Layout.touchTarget)
                        .background { if item.prominent { Capsule().fill(Color.white) } }
                        .contentShape(Rectangle())
                }
                .buttonStyle(NativePressStyle()).disabled(item.disabled)
                .accessibilityLabel(item.label).accessibilityIdentifier(item.identifier ?? "floating-" + item.id)
            }
        }
        .padding(NativeDesign.Space.xs)
        .modifier(NativeGlass())
        .padding(.trailing, NativeDesign.Layout.screenInset)
        .padding(.bottom, NativeDesign.Layout.floatingActionsLift)
        .accessibilityElement(children: .contain).accessibilityIdentifier("floating-actions")
    }
}
