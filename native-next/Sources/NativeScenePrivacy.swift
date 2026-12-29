import UIKit

/// Keep sheets and drafts mounted. A non-key window also covers presented controllers.
@MainActor final class NativeScenePrivacy: NSObject {
    static let shared = NativeScenePrivacy()
    private var covers: [ObjectIdentifier: UIWindow] = [:]
    private var observing = false

    func start(center: NotificationCenter = .default) {
        guard !observing else { return }
        observing = true
        for event in [UIScene.willDeactivateNotification, UIScene.didEnterBackgroundNotification] {
            center.addObserver(self, selector: #selector(conceal(_:)), name: event, object: nil)
        }
        for event in [UIScene.didActivateNotification, UIScene.didDisconnectNotification] {
            center.addObserver(self, selector: #selector(reveal(_:)), name: event, object: nil)
        }
    }

    @objc private func conceal(_ notification: Notification) {
        guard let scene = notification.object as? UIWindowScene else { return }
        let id = ObjectIdentifier(scene)
        guard covers[id] == nil else { return }
        let window = UIWindow(windowScene: scene)
        window.windowLevel = .alert + 1
        window.backgroundColor = .systemBackground
        let controller = UIViewController()
        controller.view.backgroundColor = .systemBackground
        controller.view.accessibilityViewIsModal = true
        controller.view.isAccessibilityElement = true
        controller.view.accessibilityLabel = "LifeOS"
        window.rootViewController = controller
        covers[id] = window
        window.isHidden = false
    }

    @objc private func reveal(_ notification: Notification) {
        guard let scene = notification.object as? UIWindowScene,
              let window = covers.removeValue(forKey: ObjectIdentifier(scene)) else { return }
        window.isHidden = true
        window.windowScene = nil
    }
}
