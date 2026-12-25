import Capacitor
import UIKit

@objc(CopticFilesPlugin)
final class CopticFilesPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate {
    let identifier = "CopticFilesPlugin"
    let jsName = "CopticFiles"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "saveFile", returnType: CAPPluginReturnPromise)]

    private static let limit = 8 * 1024 * 1024
    private static let types = [
        "CopticGPT.docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "CopticGPT.pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "CopticGPT.xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "copticgpt.zip": "application/zip",
        "coptic-agent.zip": "application/zip"
    ]
    private var current: (picker: UIDocumentPickerViewController, call: CAPPluginCall, directory: URL)?
    private var preparing = false

    @objc func saveFile(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), let type = Self.types[name],
              type == call.getString("mimeType")?.lowercased(),
              let encoded = call.getString("base64"), encoded.utf8.count <= ((Self.limit + 2) / 3) * 4 else {
            call.reject("Choose an Office document or ZIP file up to 8 MiB.")
            return
        }
        withLocalApp(call) {
            guard !self.preparing, self.current == nil else {
                call.reject("Finish the current export first.")
                return
            }
            self.preparing = true
            DispatchQueue.global(qos: .userInitiated).async {
                let manager = FileManager.default
                let directory = manager.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
                let url = directory.appendingPathComponent(name)
                do {
                    guard let data = Data(base64Encoded: encoded), data.count <= Self.limit,
                          data.starts(with: [0x50, 0x4b, 0x03, 0x04]) else {
                        throw CocoaError(.fileReadCorruptFile)
                    }
                    try manager.createDirectory(at: directory, withIntermediateDirectories: false)
                    try data.write(to: url, options: [.atomic, .completeFileProtection])
                } catch {
                    try? manager.removeItem(at: directory)
                    DispatchQueue.main.async {
                        self.preparing = false
                        call.reject("Could not prepare this Office document or ZIP file for Files.")
                    }
                    return
                }
                DispatchQueue.main.async {
                    self.preparing = false
                    guard let presenter = self.bridge?.viewController, presenter.viewIfLoaded?.window != nil,
                          presenter.presentedViewController == nil else {
                        try? manager.removeItem(at: directory)
                        call.reject("Close the current sheet and try saving again.")
                        return
                    }
                    let picker = UIDocumentPickerViewController(forExporting: [url], asCopy: true)
                    picker.delegate = self
                    picker.presentationController?.delegate = self
                    self.current = (picker, call, directory)
                    presenter.present(picker, animated: true)
                }
            }
        }
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        complete(controller, saved: !urls.isEmpty)
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        complete(controller, saved: false)
    }

    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        if let picker = presentationController.presentedViewController as? UIDocumentPickerViewController {
            complete(picker, saved: false)
        }
    }

    private func complete(_ picker: UIDocumentPickerViewController, saved: Bool) {
        guard let export = current, export.picker === picker else { return }
        current = nil
        try? FileManager.default.removeItem(at: export.directory)
        export.call.resolve(["saved": saved])
    }
}
