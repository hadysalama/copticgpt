import Capacitor
import Foundation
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

    private struct Archive {
        let id = UUID().uuidString
        let name: String
        let size: Int
        let file: FileHandle
    }

    private let io = DispatchQueue(label: "com.hadysalama.copticgpt.library", qos: .userInitiated)
    private var archive: Archive?

    // Only SceneDelegate can offer an archive. Scopes never cross the bridge.
    func receive(_ url: URL) {
        guard url.isFileURL, (url.host ?? "").isEmpty || url.host == "localhost",
              url.pathExtension.lowercased() == "e5pack" else { return }
        let scoped = url.startAccessingSecurityScopedResource()
        io.async {
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            guard self.archive == nil else {
                self.announce("Finish or cancel the pending library import first.")
                return
            }
            let inbox = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)
                .first?.appendingPathComponent("Inbox").resolvingSymlinksInPath()
            guard scoped || url.resolvingSymlinksInPath().deletingLastPathComponent().path == inbox?.path else {
                self.announce("Select this library with Import library from Files.")
                return
            }
            var error: NSError?
            let coordinator = NSFileCoordinator(filePresenter: nil)
            coordinator.coordinate(readingItemAt: url, options: .withoutChanges, error: &error) { source in
                self.archive = try? Self.snapshot(source, name: url.lastPathComponent)
            }
            if self.archive == nil {
                self.announce("Choose a downloaded Epignosis .e5pack file up to 1 GiB and check available storage.")
            } else {
                self.announce()
            }
        }
    }

    private func announce(_ error: String? = nil) {
        DispatchQueue.main.async {
            self.notifyListeners("available", data: error.map { ["error": $0] } ?? [:], retainUntilConsumed: true)
        }
    }

    // Open a private, unlinked snapshot. iOS releases it on close or process death.
    // The shared library worker checks the record layout and checksum before installing.
    private static func snapshot(_ url: URL, name: String) throws -> Archive {
        let values = try url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey])
        guard values.isRegularFile == true, values.isSymbolicLink != true,
              let size = values.fileSize, (1024...1_073_741_824).contains(size) else {
            throw CocoaError(.fileReadCorruptFile)
        }
        let manager = FileManager.default
        let temporary = manager.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? manager.removeItem(at: temporary) }
        try manager.copyItem(at: url, to: temporary)
        try manager.setAttributes([.protectionKey: FileProtectionType.complete], ofItemAtPath: temporary.path)
        let handle = try FileHandle(forReadingFrom: temporary)
        guard try handle.seekToEnd() == UInt64(size) else { throw CocoaError(.fileReadCorruptFile) }
        return Archive(name: name, size: size, file: handle)
    }

    @objc func pending(_ call: CAPPluginCall) {
        withLocalApp(call) {
            self.io.async {
                guard let book = self.archive else {
                    call.resolve([:])
                    return
                }
                call.resolve(["id": book.id, "name": book.name, "size": book.size])
            }
        }
    }

    @objc func read(_ call: CAPPluginCall) {
        withLocalApp(call) {
            self.io.async {
                guard let book = self.archive, book.id == call.getString("id"),
                      let offset = call.getInt("offset"), offset >= 0, offset < book.size,
                      let length = call.getInt("length"), (1...524_288).contains(length) else {
                    call.reject("Invalid library selection or byte range.")
                    return
                }
                let count = min(length, book.size - offset)
                do {
                    try book.file.seek(toOffset: UInt64(offset))
                    guard let data = try book.file.read(upToCount: count), data.count == count else {
                        throw CocoaError(.fileReadCorruptFile)
                    }
                    call.resolve(["base64": data.base64EncodedString()])
                } catch {
                    call.reject("Could not read this library. Open it again from Files.")
                }
            }
        }
    }

    @objc func finish(_ call: CAPPluginCall) {
        withLocalApp(call) {
            self.io.async {
                guard let book = self.archive, book.id == call.getString("id") else {
                    call.reject("This library selection is no longer available.")
                    return
                }
                self.archive = nil
                try? book.file.close()
                call.resolve()
            }
        }
    }
}
