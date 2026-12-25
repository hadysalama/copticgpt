import Capacitor
import Foundation
import UIKit
import WebKit

// The native plugins only serve the packaged app. No bridge argument can name a path to read.
extension CAPPlugin {
    func withLocalApp(_ call: CAPPluginCall, _ work: @escaping () -> Void) {
        DispatchQueue.main.async {
            guard let url = self.bridge?.webView?.url,
                  url.scheme == "capacitor", url.host == "localhost", url.port == nil else {
                call.reject("Open CopticGPT on this device.")
                return
            }
            work()
        }
    }
}

@objc(OfflineLibraryPlugin)
final class OfflineLibraryPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "OfflineLibraryPlugin"
    let jsName = "OfflineLibrary"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pending", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finish", returnType: CAPPluginReturnPromise)
    ]

    private final class Offer {
        let id = UUID().uuidString
        let url: URL
        let scoped: Bool
        var info: LibraryTransfer?
        var next = 0
        var reading: (coordinator: CancellableFileRead, call: CAPPluginCall)?
        var expiry: DispatchWorkItem?
        var started: Bool { reading != nil || next > 0 }

        init(_ url: URL) {
            self.url = url
            scoped = url.startAccessingSecurityScopedResource()
        }

        deinit {
            expiry?.cancel()
            reading?.coordinator.cancel()
            if scoped { url.stopAccessingSecurityScopedResource() }
        }
    }

    // All state and bridge callbacks belong to the main queue. A slow provider
    // must never block pending(), finish() or the next opening from Files.
    private var current: Offer?

    override func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(disconnected(_:)),
                                               name: UIScene.didDisconnectNotification, object: nil)
    }

    @objc private func disconnected(_ notification: Notification) {
        retire()
    }

    private func retire() {
        let call = current?.reading?.call
        current = nil
        call?.reject("Library reading stopped. Open the file again.")
    }

    private func expire(_ offer: Offer, after seconds: Int) {
        offer.expiry?.cancel()
        let timeout = DispatchWorkItem { [weak self, weak offer] in
            guard let self, let offer, self.current === offer else { return }
            self.retire()
            self.announce("expired")
        }
        offer.expiry = timeout
        DispatchQueue.main.asyncAfter(deadline: .now() + .seconds(seconds), execute: timeout)
    }

    // Only SceneDelegate supplies URLs. Refresh an abandoned offer, but never
    // replace the source of an approved import while bytes are being read.
    func receive(_ urls: [URL]) {
        guard urls.count == 1, let url = urls.first else { return announce("multiple") }
        guard url.isFileURL, (url.host ?? "").isEmpty || url.host == "localhost",
              url.pathExtension.lowercased() == "e5pack" else { return announce("invalid") }
        guard current?.started != true else { return announce("busy") }
        let offer = Offer(url)
        let scoped = offer.scoped
        if current != nil {
            retire()
            announce()
        }
        current = offer
        expire(offer, after: 30)
        DispatchQueue.global(qos: .userInitiated).async { [weak self, weak offer] in
            let info = scoped || Self.inInbox(url) ? (try? LibraryTransfer(url)) : nil
            DispatchQueue.main.async { [weak self, weak offer] in
                guard let self, let offer, self.current === offer else { return }
                guard let info else {
                    self.retire()
                    self.announce("invalid")
                    return
                }
                offer.info = info
                self.expire(offer, after: 300)
                self.announce()
            }
        }
    }

    private static func inInbox(_ url: URL) -> Bool {
        guard let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else {
            return false
        }
        let inbox = documents.appendingPathComponent("Inbox").resolvingSymlinksInPath()
        return url.resolvingSymlinksInPath().deletingLastPathComponent().path == inbox.path
    }

    private func announce(_ error: String? = nil) {
        notifyListeners("available", data: error.map { ["error": $0] } ?? [:], retainUntilConsumed: true)
    }

    @objc func pending(_ call: CAPPluginCall) {
        withLocalApp(call) {
            guard let offer = self.current, !offer.started, let info = offer.info else {
                call.resolve([:])
                return
            }
            call.resolve(["id": offer.id, "name": offer.url.lastPathComponent, "size": info.size])
        }
    }

    @objc func read(_ call: CAPPluginCall) {
        withLocalApp(call) {
            guard let offer = self.current, let info = offer.info, offer.id == call.getString("id"),
                  offer.reading == nil, let offset = call.getInt("offset"), offset == offer.next,
                  let length = call.getInt("length"), info.valid(offset: offset, length: length) else {
                call.reject("Invalid library selection or byte range.")
                return
            }
            let url = offer.url
            let coordinator = CancellableFileRead()
            offer.reading = (coordinator, call)
            self.expire(offer, after: 60)
            DispatchQueue.global(qos: .userInitiated).async { [weak self, weak offer] in
                let encoded = try? coordinator.read(url) { source in
                    try info.read(source, offset: offset, length: length).base64EncodedString()
                }
                DispatchQueue.main.async { [weak self, weak offer] in
                    guard let self, let offer, self.current === offer,
                          let request = offer.reading, request.coordinator === coordinator else { return }
                    guard let encoded else {
                        self.retire()
                        return
                    }
                    offer.reading = nil
                    offer.next += length
                    self.expire(offer, after: 60)
                    request.call.resolve(["base64": encoded])
                }
            }
        }
    }

    @objc func finish(_ call: CAPPluginCall) {
        withLocalApp(call) {
            // Late or repeated cleanup is harmless and cannot cancel a later selection.
            if self.current?.id == call.getString("id") { self.retire() }
            call.resolve()
        }
    }
}
