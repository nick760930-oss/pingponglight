import UIKit
import Capacitor
import AVFoundation

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // A music game: keep sound on when the ring/silent switch is set to silent (as a music player does).
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
        // Offline friend invites (PPLPush.swift): the notification delegate is set this early so that a tap that launches the app is not lost.
        PPLPushStore.shared.install()
        return true
    }

    // APNs device token (asked for by PPLPush.token())
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        PPLPushStore.shared.didRegister(deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        PPLPushStore.shared.didFail(error)
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}

// The web view reported zero side safe areas (env(safe-area-inset-left/right) = 0) on a Dynamic Island iPhone,
// so the page asks the native side for this phone's real insets: PPLSafe.get() -> { top, right, bottom, left } in points.
@objc(PPLSafePlugin)
public class PPLSafePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PPLSafePlugin"
    public let jsName = "PPLSafe"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "get", returnType: CAPPluginReturnPromise)
    ]

    @objc func get(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let view = self.bridge?.viewController?.view
            let i = view?.window?.safeAreaInsets ?? view?.safeAreaInsets ?? .zero
            call.resolve(["top": Double(i.top), "right": Double(i.right), "bottom": Double(i.bottom), "left": Double(i.left)])
        }
    }
}

// SceneDelegate makes this the root view controller, so the local plugins are registered with the bridge.
class PPLViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(PPLSafePlugin())
        bridge?.registerPluginInstance(PPLIAPPlugin())   // StoreKit 2 purchases (PPLIAPPlugin.swift)
        bridge?.registerPluginInstance(PPLPushPlugin())   // offline friend-invite notifications (PPLPush.swift)
        bridge?.registerPluginInstance(PPLKeychainPlugin())   // the player's key in the Keychain (PPLKeychain.swift)
        bridge?.registerPluginInstance(PPLHapticsPlugin())   // the taps felt on every hit (PPLHaptics.swift)
        bridge?.registerPluginInstance(PPLReviewPlugin())   // Apple's rating sheet (PPLReview.swift)
        bridge?.registerPluginInstance(PPLLinkPlugin())   // shared links that open the app (PPLLink.swift)
    }
}
