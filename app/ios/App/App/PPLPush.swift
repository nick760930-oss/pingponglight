import Foundation
import Capacitor
import UserNotifications
import UIKit

// Offline friend-invite notifications (spec: docs/design/push-invite-spec.md).
// The page asks for permission (request), gets the APNs device token (token) and sends it to the server itself (/fr/push/reg); a tap on a
// notification is kept here until the page takes it (takeOpened), so a cold start, the background and the foreground all end the same way.
// Registered in PPLViewController (AppDelegate.swift) with the other local plugins.
// The notification centre's delegate is set in AppDelegate.didFinishLaunching, because a tap that launches the app is delivered right after it.

// Shared between AppDelegate, the notification centre delegate and the plugin (which may not exist yet when a tap arrives).
final class PPLPushStore: NSObject, UNUserNotificationCenterDelegate {
    static let shared = PPLPushStore()
    weak var plugin: PPLPushPlugin?
    private(set) var opened: [String: Any]?          // the last tapped notification that the page has not taken yet
    private(set) var tokenHex: String?               // the device token of this launch
    private var waiting: [(id: Int, done: (Result<String, Error>) -> Void)] = []   // each caller has its own 15 s timer (a later caller is not failed by an earlier timer)
    private var nextWait = 0
    private var seen: [String] = []                  // identifiers of notifications already handled (a tap can arrive through the notification centre and through the scene's connection options)

    #if DEBUG
    static let env = "dev"
    #else
    static let env = "prod"
    #endif

    func install() { UNUserNotificationCenter.current().delegate = self }

    // ---- tokens ----
    func wantToken(_ done: @escaping (Result<String, Error>) -> Void) {
        DispatchQueue.main.async {
            if let t = self.tokenHex { done(.success(t)); return }
            self.nextWait += 1
            let me = self.nextWait
            self.waiting.append((id: me, done: done))
            UIApplication.shared.registerForRemoteNotifications()
            DispatchQueue.main.asyncAfter(deadline: .now() + 15) { [weak self] in   // no answer from APNs (no network, no entitlement): give up, this caller only
                guard let self = self, let k = self.waiting.firstIndex(where: { $0.id == me }) else { return }
                let w = self.waiting.remove(at: k)
                w.done(.failure(NSError(domain: "PPLPush", code: 2, userInfo: [NSLocalizedDescriptionKey: "no token"])))
            }
        }
    }
    func didRegister(_ data: Data) {
        let t = data.map { String(format: "%02x", $0) }.joined()
        tokenHex = t
        let w = waiting; waiting = []
        for f in w { f.done(.success(t)) }
        plugin?.notifyListeners("token", data: ["token": t, "env": PPLPushStore.env])
    }
    func didFail(_ error: Error) {
        let w = waiting; waiting = []
        for f in w { f.done(.failure(error)) }
    }
    func forget() { tokenHex = nil }

    // ---- taps ----
    func take() -> [String: Any]? { let o = opened; opened = nil; return o }

    // Only these five fields (and the notification's own identifier, for de-duplication) are read; the page checks them again (a notification is not trusted).
    private func pick(_ info: [AnyHashable: Any], _ id: String) -> [String: Any]? {
        var o: [String: Any] = [:]
        if id.count <= 100 { o["id"] = id }
        if let r = info["room"] as? String, r.count == 4 { o["room"] = r }
        if let n = info["from"] as? NSNumber { o["from"] = n.int64Value }
        if let s = info["song"] as? String, s.count <= 24 { o["song"] = s }
        if let n = info["d"] as? NSNumber { o["d"] = n.intValue }
        if let n = info["ts"] as? NSNumber { o["ts"] = n.int64Value }
        return o["room"] == nil ? nil : o
    }

    // In the foreground: no system banner. The page is told (event "push"); it shows its own invitation card only when its friends WebSocket is not connected
    // (when it is, the live invitation has arrived or will arrive there, and the page drops this one).
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        if let o = pick(notification.request.content.userInfo, notification.request.identifier) {
            DispatchQueue.main.async { self.plugin?.notifyListeners("push", data: o) }
        }
        completionHandler([])
    }

    // A tap: from the notification centre's delegate, or (a cold start) from the scene's connection options. The same notification is handled once.
    func tapped(_ response: UNNotificationResponse) {
        guard response.actionIdentifier == UNNotificationDefaultActionIdentifier else { return }
        let id = response.notification.request.identifier
        guard let o = pick(response.notification.request.content.userInfo, id) else { return }
        let key = id + "|" + String((o["ts"] as? Int64) ?? 0)   // the identifier is the collapse-id, the same for every invitation of one friend: the send time tells them apart
        if seen.contains(key) { return }
        seen.append(key); if seen.count > 20 { seen.removeFirst() }
        DispatchQueue.main.async {
            self.opened = o
            self.plugin?.notifyListeners("open", data: [:])   // only a signal: the page takes the content with takeOpened()
        }
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        tapped(response)
        completionHandler()
    }
}

@objc(PPLPushPlugin)
public class PPLPushPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PPLPushPlugin"
    public let jsName = "PPLPush"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "token", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unregister", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takeOpened", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        PPLPushStore.shared.plugin = self
        PPLPushStore.shared.install()   // Capacitor's own router takes the delegate when the bridge starts (also switched off in capacitor.config.json): take it back
    }

    private func name(_ s: UNAuthorizationStatus) -> String {
        switch s {
        case .authorized: return "authorized"
        case .denied: return "denied"
        case .provisional: return "provisional"
        case .ephemeral: return "ephemeral"
        default: return "notDetermined"
        }
    }

    // status() -> { status: 'notDetermined' | 'denied' | 'authorized' | 'provisional' | 'ephemeral' }
    @objc func status(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().getNotificationSettings { s in
            call.resolve(["status": self.name(s.authorizationStatus)])
        }
    }

    // request() -> { granted, status }. Shows the system dialog only the first time (afterwards the answer is the stored one).
    @objc func request(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { granted, _ in
            UNUserNotificationCenter.current().getNotificationSettings { s in
                call.resolve(["granted": granted, "status": self.name(s.authorizationStatus)])
            }
        }
    }

    // token() -> { token (hex), env: 'prod' | 'dev' }. Rejects when notifications are not allowed or APNs does not answer.
    @objc func token(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().getNotificationSettings { s in
            guard s.authorizationStatus == .authorized || s.authorizationStatus == .provisional || s.authorizationStatus == .ephemeral else {
                call.reject("denied"); return
            }
            PPLPushStore.shared.wantToken { r in
                switch r {
                case .success(let t): call.resolve(["token": t, "env": PPLPushStore.env])
                case .failure(let e): call.reject(e.localizedDescription)
                }
            }
        }
    }

    // unregister(): stop receiving remote notifications on this phone (the page has told the server first, or will when it can)
    @objc func unregister(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            UIApplication.shared.unregisterForRemoteNotifications()
            PPLPushStore.shared.forget()
            call.resolve()
        }
    }

    // takeOpened() -> { open: { room, from, song, d, ts } } or {}. The tapped notification is returned once and forgotten.
    @objc func takeOpened(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let o = PPLPushStore.shared.take() { call.resolve(["open": o]) } else { call.resolve([:]) }
        }
    }

    // openSettings() -> { opened: Bool }. Opens this app's page in the iPhone Settings (where notifications can be allowed again after the system dialog was refused).
    // Only for a tap on a button the player pressed.
    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else {   // (no canOpenURL: the settings URL needs no query scheme, and the call's own answer says whether it opened)
                call.resolve(["opened": false]); return
            }
            UIApplication.shared.open(url, options: [:]) { ok in
                call.resolve(["opened": ok])
            }
        }
    }
}
