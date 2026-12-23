import Foundation
import Capacitor

// Universal Links: a shared link of the website (https://pingponglight.vercel.app/?room= ?fc= ?inv= ?ch=) opens the app when it is installed.
// Which addresses do so is decided by the website's /.well-known/apple-app-site-association and the Associated Domains entitlement.
// The address is kept here until the page takes it (takeOpened), so a cold start, the background and the foreground all end the same way (as in PPLPush.swift).
// Registered in PPLViewController (AppDelegate.swift) with the other local plugins. The page checks the address again (game.js: lkRead).

// Shared between SceneDelegate and the plugin (which does not exist yet when a link launches the app).
final class PPLLinkStore {
    static let shared = PPLLinkStore()
    weak var plugin: PPLLinkPlugin?
    private var opened: String?   // the last opened link that the page has not taken yet

    func got(_ activity: NSUserActivity) {
        guard activity.activityType == NSUserActivityTypeBrowsingWeb, let url = activity.webpageURL,
              url.scheme == "https", url.host == "pingponglight.vercel.app", url.absoluteString.count <= 1000 else { return }
        DispatchQueue.main.async {
            self.opened = url.absoluteString
            self.plugin?.notifyListeners("open", data: [:])   // only a signal: the page takes the address with takeOpened()
        }
    }

    func take() -> String? { let o = opened; opened = nil; return o }
}

@objc(PPLLinkPlugin)
public class PPLLinkPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PPLLinkPlugin"
    public let jsName = "PPLLink"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "takeOpened", returnType: CAPPluginReturnPromise)
    ]

    override public func load() { PPLLinkStore.shared.plugin = self }

    // takeOpened() -> { url } or {}. The opened link is returned once and forgotten.
    @objc func takeOpened(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let u = PPLLinkStore.shared.take() { call.resolve(["url": u]) } else { call.resolve([:]) }
        }
    }
}
