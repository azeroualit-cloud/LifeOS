import SwiftUI
import XCTest
@testable import LifeOSProbe

@MainActor
final class NativeControlLayoutTests: XCTestCase {
    private func size<V: View>(_ view: V, width: CGFloat = 320) -> CGSize {
        UIHostingController(rootView: view).sizeThatFits(in: CGSize(width: width, height: 600))
    }

    func testIconButtonsKeepFullTouchTarget() {
        let button = Button(action: {}) { Image(systemName: "plus") }
        for measured in [
            size(button.buttonStyle(NativeGlassButtonStyle())),
            size(button.buttonStyle(NativeCompactPrimaryButtonStyle()))
        ] {
            XCTAssertGreaterThanOrEqual(measured.width, 44)
            XCTAssertGreaterThanOrEqual(measured.height, 44)
        }
    }

    func testBadgeAdaptsToNarrowWidthAndLargeText() {
        let badge = NativeStatusBadge(title: "In attesa")
        XCTAssertLessThan(size(badge.environment(\.horizontalSizeClass, .compact)).width,
                          size(badge.environment(\.horizontalSizeClass, .regular)).width)
        let long = NativeStatusBadge(title: "In attesa di sincronizzazione", showsIndicator: true)
        XCTAssertGreaterThan(size(long.dynamicTypeSize(.accessibility2), width: 160).height,
                             size(long.dynamicTypeSize(.large), width: 160).height)
    }

    func testDigitChangesKeepWidthWithAndWithoutMotion() {
        for reduced in [true, false] {
            func measure(_ n: Int) -> CGFloat {
                size(Text(String(n)).modifier(NativeNumericFeedback(value: Double(n)))
                    .environment(\.nativeForceReduceMotion, reduced)).width
            }
            XCTAssertEqual(measure(111), measure(888), accuracy: 0.5)
        }
    }
}
