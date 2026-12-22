import Foundation
import Capacitor
import StoreKit
import UIKit

// Apple's own rating sheet. The page asks for it on the result card, after the first S or better and after the first finished constellation (game.js: rvMark / rvAsk).
// At most once per app version: the page passes the version it last asked in, and the same version is not asked twice. iOS decides whether the sheet really shows
// (at most three times a year, never in TestFlight), and does not tell the app either way.
// Registered in PPLViewController (AppDelegate.swift) with the other local plugins.
//   PPLReview.ask({ last })  -> { v: String, asked: Bool }   (v: this app's version, for the next call's last)
// Rejects when the app is not in front or another system page is open over it (the page then asks again after a later song).

@objc(PPLReviewPlugin)
public class PPLReviewPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PPLReviewPlugin"
    public let jsName = "PPLReview"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise)
    ]

    @objc func ask(_ call: CAPPluginCall) {
        let v = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
        if v.isEmpty || call.getString("last") == v {
            call.resolve(["v": v, "asked": false])
            return
        }
        Task { @MainActor in
            // not over another system page either (the share sheet, a purchase): the page asks again on a later result card
            guard UIApplication.shared.applicationState == .active,
                  let vc = self.bridge?.viewController, vc.presentedViewController == nil,
                  let scene = vc.view.window?.windowScene else {
                call.reject("not in front")
                return
            }
            if #available(iOS 16.0, *) {
                AppStore.requestReview(in: scene)
            } else {
                SKStoreReviewController.requestReview(in: scene)
            }
            call.resolve(["v": v, "asked": true])
        }
    }
}
