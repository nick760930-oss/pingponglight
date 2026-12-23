import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = PPLViewController()   // not CAPBridgeViewController: PPLViewController registers the local plugins (PPLSafe, PPLIAP)
        window?.makeKeyAndVisible()

        // a notification tapped while the app was not running: the scene gets it here (the notification centre's delegate may get it too: PPLPushStore handles each identifier once)
        if let r = connectionOptions.notificationResponse { PPLPushStore.shared.tapped(r) }
        // a shared link that launched the app (Universal Links, PPLLink.swift)
        for a in connectionOptions.userActivities { PPLLinkStore.shared.got(a) }

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        PPLLinkStore.shared.got(userActivity)
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
