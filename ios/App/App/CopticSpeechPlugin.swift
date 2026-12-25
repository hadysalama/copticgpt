import AVFoundation
import Capacitor
import UIKit
import WebKit

// All mutable state belongs to the main queue. Delegate callbacks may arrive
// elsewhere, including after a later sentence has started.
@objc(CopticSpeechPlugin)
final class CopticSpeechPlugin: CAPPlugin, CAPBridgedPlugin, AVSpeechSynthesizerDelegate, @unchecked Sendable {
    let identifier = "CopticSpeechPlugin"
    let jsName = "CopticSpeech"
    let pluginMethods: [CAPPluginMethod] = ["languages", "speak", "stop"].map {
        CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise)
    }

    private struct Request {
        let id: String
        let synthesizer: AVSpeechSynthesizer
        let call: CAPPluginCall
        let startup: DispatchWorkItem
    }
    private var current: Request?
    private var microphone: NSKeyValueObservation?
    private static let unavailable = "This device voice is unavailable."

    override func load() {
        for event in [UIApplication.didEnterBackgroundNotification, UIScene.didDisconnectNotification,
                      UIApplication.willTerminateNotification] {
            NotificationCenter.default.addObserver(self, selector: #selector(interrupted(_:)), name: event, object: nil)
        }
        microphone = webView?.observe(\.microphoneCaptureState, options: [.new]) { [weak self] _, change in
            guard change.newValue == .active else { return }
            DispatchQueue.main.async { self?.stopCurrent() }
        }
    }

    deinit {
        microphone?.invalidate()
        NotificationCenter.default.removeObserver(self)
        if let request = current {
            DispatchQueue.main.async { Self.cancel(request) }
        }
    }

    private static func validID(_ value: String) -> Bool {
        (1...64).contains(value.utf8.count) && value.utf8.allSatisfy {
            (97...122).contains($0) || (48...57).contains($0) || $0 == 45
        }
    }

    private static func language(_ tag: String) -> String? {
        let code = tag.prefix { $0 != "-" && $0 != "_" }.lowercased()
        guard (2...3).contains(code.utf8.count), code.utf8.allSatisfy({ (97...122).contains($0) }) else {
            return nil
        }
        return code
    }

    // Enumerate installed system voices each time so changes in Settings take
    // effect without a restart. Never hand private text to a third-party provider.
    private static func voices() -> [AVSpeechSynthesisVoice] {
        AVSpeechSynthesisVoice.speechVoices().filter { voice in
            guard voice.identifier.hasPrefix("com.apple.") else { return false }
            if #available(iOS 17.0, *),
               !voice.voiceTraits.isDisjoint(with: [.isPersonalVoice, .isNoveltyVoice]) { return false }
            return true
        }
    }

    @objc func languages(_ call: CAPPluginCall) {
        withLocalApp(call) {
            let codes = Set(Self.voices().compactMap { Self.language($0.language) })
            call.resolve(["languages": codes.sorted()])
        }
    }

    @objc func speak(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), Self.validID(id),
              let tag = call.getString("language"), let language = Self.language(tag),
              let text = call.getString("text"), text.utf16.count < 2_000,
              !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              let speed = call.getDouble("speed"), (0.85...1.3).contains(speed) else {
            call.reject(Self.unavailable)
            return
        }
        withLocalApp(call) {
            guard UIApplication.shared.applicationState == .active,
                  self.webView?.microphoneCaptureState != .active else {
                call.reject(Self.unavailable)
                return
            }
            let voices = Self.voices().filter { Self.language($0.language) == language }
            let locale = Locale.preferredLanguages.first { Self.language($0) == language }
            let preferred = voices.first { $0.language == tag } ?? voices.first { $0.language == locale }
            guard let voice = preferred ?? voices.max(by: { $0.quality.rawValue < $1.quality.rawValue }) else {
                call.reject(Self.unavailable)
                return
            }
            self.stopCurrent()
            let sentence = AVSpeechUtterance(string: text)
            sentence.voice = voice
            sentence.rate = AVSpeechUtteranceDefaultSpeechRate * Float(speed)
            let speaker = AVSpeechSynthesizer()
            speaker.usesApplicationAudioSession = false
            speaker.delegate = self
            let startup = DispatchWorkItem { [weak self, weak speaker] in
                guard let self, let speaker, self.current?.synthesizer === speaker, !speaker.isSpeaking else { return }
                self.current = nil
                speaker.delegate = nil
                speaker.stopSpeaking(at: .immediate)
                call.reject(Self.unavailable)
            }
            self.current = Request(id: id, synthesizer: speaker, call: call, startup: startup)
            DispatchQueue.main.asyncAfter(deadline: .now() + 15, execute: startup)
            speaker.speak(sentence)
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), Self.validID(id) else {
            call.reject(Self.unavailable)
            return
        }
        withLocalApp(call) {
            if self.current?.id == id { self.stopCurrent() }
            call.resolve([:])
        }
    }

    @objc private func interrupted(_ notification: Notification) {
        stopCurrent()
    }

    private static func cancel(_ request: Request) {
        request.startup.cancel()
        request.synthesizer.delegate = nil
        request.synthesizer.stopSpeaking(at: .immediate)
        request.call.resolve(["completed": false])
    }

    private func stopCurrent() {
        guard let request = current else { return }
        current = nil
        Self.cancel(request)
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didStart utterance: AVSpeechUtterance) {
        DispatchQueue.main.async { [weak self] in
            if self?.current?.synthesizer === synthesizer { self?.current?.startup.cancel() }
        }
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        complete(synthesizer, completed: true)
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        complete(synthesizer, completed: false)
    }

    private func complete(_ synthesizer: AVSpeechSynthesizer, completed: Bool) {
        DispatchQueue.main.async { [weak self] in
            guard let self, let request = self.current, request.synthesizer === synthesizer else { return }
            self.current = nil
            request.startup.cancel()
            synthesizer.delegate = nil
            request.call.resolve(["completed": completed])
        }
    }
}
