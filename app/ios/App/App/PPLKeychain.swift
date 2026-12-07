import Foundation
import Capacitor
import Security

// The player's key (the page's localStorage "ppl-pk": the key is the account) kept in the iOS Keychain, so that it survives deleting the app and is not left lying in the page's
// storage as the only copy (security report S-07). The page reads it at start-up, and moves the localStorage value in when the Keychain has none; both are kept in step.
// Items are generic passwords of this app, kSecAttrAccessibleAfterFirstUnlock (readable after the first unlock of the phone, also in the background). No iCloud Keychain sync
// (kSecAttrSynchronizable is not set); "ThisDeviceOnly" is not used on purpose, so an encrypted backup restored to a new phone brings the key along.
// Registered in PPLViewController (AppDelegate.swift) with the other local plugins.
//   PPLKeychain.get({ key })        -> { value: String } or {}  (nothing stored)
//   PPLKeychain.set({ key, value }) -> {}                       (adds or replaces)
//   PPLKeychain.remove({ key })     -> {}                       (also when there was nothing)
// Rejects on a bad argument or when the Keychain says no (the page then simply keeps using localStorage).

@objc(PPLKeychainPlugin)
public class PPLKeychainPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PPLKeychainPlugin"
    public let jsName = "PPLKeychain"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "get", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise)
    ]

    private let service = "com.nocticat.pingponglight.keychain"

    // A key is a short word (letters, digits, dot, dash, underscore); a value is at most 512 characters. Anything else is refused.
    private func keyOf(_ call: CAPPluginCall) -> String? {
        guard let k = call.getString("key"), !k.isEmpty, k.count <= 64,
              k.range(of: "^[A-Za-z0-9._-]+$", options: .regularExpression) != nil else { return nil }
        return k
    }

    private func query(_ key: String) -> [String: Any] {
        return [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key
        ]
    }

    @objc func get(_ call: CAPPluginCall) {
        guard let key = keyOf(call) else { call.reject("bad key"); return }
        var q = query(key)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        let st = SecItemCopyMatching(q as CFDictionary, &out)
        if st == errSecItemNotFound { call.resolve([:]); return }
        guard st == errSecSuccess, let data = out as? Data, let s = String(data: data, encoding: .utf8) else {
            call.reject("keychain " + String(st)); return
        }
        call.resolve(["value": s])
    }

    @objc func set(_ call: CAPPluginCall) {
        guard let key = keyOf(call), let value = call.getString("value"), !value.isEmpty, value.count <= 512,
              let data = value.data(using: .utf8) else { call.reject("bad value"); return }
        let q = query(key)
        let changes: [String: Any] = [kSecValueData as String: data, kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock]
        let upd = SecItemUpdate(q as CFDictionary, changes as CFDictionary)
        if upd == errSecSuccess { call.resolve(); return }
        if upd != errSecItemNotFound { call.reject("keychain " + String(upd)); return }
        var add = q
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        let st = SecItemAdd(add as CFDictionary, nil)
        if st == errSecSuccess { call.resolve() } else { call.reject("keychain " + String(st)) }
    }

    @objc func remove(_ call: CAPPluginCall) {
        guard let key = keyOf(call) else { call.reject("bad key"); return }
        let st = SecItemDelete(query(key) as CFDictionary)
        if st == errSecSuccess || st == errSecItemNotFound { call.resolve() } else { call.reject("keychain " + String(st)) }
    }
}
