import SwiftUI

/// One button revealed by LOSwipeRow.
struct LOSwipeAction: Identifiable {
    let id: String
    let title: String
    let systemImage: String
    let tint: Color
    let action: () -> Void
}

/// Swipe left on a row outside a List (cards inside a ScrollView) to reveal actions,
/// like the native swipe actions of List (FOOD-DIARY-SWIPE-98). A tap on the open row closes it.
struct LOSwipeRow<Content: View>: View {
    let actions: [LOSwipeAction]
    var enabled = true
    @ViewBuilder let content: () -> Content
    @Environment(\.nativeReduceMotion) private var reduceMotion
    @State private var offset: CGFloat = 0
    @State private var isOpen = false
    @State private var horizontal: Bool?

    private var revealWidth: CGFloat { CGFloat(actions.count) * NativeDesign.Layout.swipeAction }

    var body: some View {
        content()
            .overlay {
                if isOpen { Color.clear.contentShape(Rectangle()).onTapGesture { settle(open: false) } }
            }
            .background(NativeDesign.surface)
            .offset(x: offset)
            .background(alignment: .trailing) {
                HStack(spacing: NativeDesign.Space.none) {
                    ForEach(actions) { item in
                        Button {
                            settle(open: false)
                            item.action()
                        } label: {
                            VStack(spacing: NativeDesign.Space.xxs) {
                                Image(systemName: item.systemImage).font(.subheadline.weight(.semibold))
                                Text(item.title).font(.caption2.weight(.semibold)).lineLimit(1)
                            }
                            .foregroundStyle(Color.white)
                            .frame(width: NativeDesign.Layout.swipeAction)
                            .frame(maxHeight: .infinity)
                            .background(item.tint)
                        }
                        .buttonStyle(NativePressStyle())
                        .accessibilityIdentifier(item.id)
                    }
                }
                .frame(width: max(0, -offset), alignment: .trailing)
                .clipped()
                .accessibilityHidden(!isOpen)
            }
            .clipped()
            .simultaneousGesture(DragGesture(minimumDistance: NativeDesign.Space.large).onChanged { value in
                guard enabled else { return }
                if horizontal == nil { horizontal = abs(value.translation.width) > abs(value.translation.height) }
                guard horizontal == true else { return }
                let base = isOpen ? -revealWidth : 0
                offset = min(0, max(-revealWidth * 1.25, base + value.translation.width))
            }.onEnded { value in
                defer { horizontal = nil }
                guard enabled, horizontal == true else { return }
                let projected = offset + (value.predictedEndTranslation.width - value.translation.width) * 0.3
                settle(open: projected < -revealWidth / 2)
            })
            .accessibilityActions {
                ForEach(actions) { item in
                    Button(item.title) { item.action() }
                }
            }
    }

    private func settle(open: Bool) {
        withAnimation(reduceMotion ? nil : .spring(response: 0.3, dampingFraction: 0.86)) {
            isOpen = open
            offset = open ? -revealWidth : 0
        }
    }
}
