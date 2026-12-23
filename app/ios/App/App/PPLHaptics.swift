import Foundation
import Capacitor
import CoreHaptics
import UIKit

// Taps you can feel on every hit (1.1.6): an iPhone page has no vibration API, so the page asks for them here (game.js: vib).
// Registered in PPLViewController (AppDelegate.swift) with the other local plugins.
//   PPLHaptics.info()      -> { ok: Bool }   (false on an iPhone without the Taptic Engine: the page then hides the switch)
//   PPLHaptics.play({ k }) -> nothing        (k: 0 perfect, 1 great, 2 good, 3 miss, 4 shield, 5 out of life, 6 star arc, 7 first place, 8 bump)
// The iPhone's own setting (Sounds & Haptics > System Haptics) still decides whether anything is felt.

@MainActor
private final class PPLHapticBox {
    static let shared = PPLHapticBox()
    private let rigid = UIImpactFeedbackGenerator(style: .rigid)
    private let light = UIImpactFeedbackGenerator(style: .light)
    private let soft = UIImpactFeedbackGenerator(style: .soft)
    private let medium = UIImpactFeedbackGenerator(style: .medium)
    private let note = UINotificationFeedbackGenerator()

    func play(_ k: Int) {
        switch k {
        case 0: rigid.impactOccurred(intensity: 1.0)
        case 1: light.impactOccurred(intensity: 0.8)
        case 2: soft.impactOccurred(intensity: 0.6)
        case 3: medium.impactOccurred(intensity: 0.5)
        case 4: light.impactOccurred(intensity: 0.6)
        case 5: note.notificationOccurred(.error)
        case 6: rigid.impactOccurred(intensity: 0.7)
        case 7: note.notificationOccurred(.success)
        case 8: medium.impactOccurred(intensity: 0.9)
        default: return
        }
        // keeps the engine awake for the next hit, so it is felt on the beat
        rigid.prepare()
        light.prepare()
    }
}

@objc(PPLHapticsPlugin)
public class PPLHapticsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PPLHapticsPlugin"
    public let jsName = "PPLHaptics"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "info", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnPromise)
    ]

    @objc func info(_ call: CAPPluginCall) {
        call.resolve(["ok": CHHapticEngine.capabilitiesForHardware().supportsHaptics])
    }

    @objc func play(_ call: CAPPluginCall) {
        let k = call.getInt("k") ?? -1
        Task { @MainActor in
            PPLHapticBox.shared.play(k)
            call.resolve()
        }
    }
}
