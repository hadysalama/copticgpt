import Capacitor
import LiteRTLM
import UIKit
import UniformTypeIdentifiers

private enum ModelFailure: String, Error {
    case file = "Choose a local .litertlm model under 4 GiB from Files."
    case storage = "Download the file to this device and leave room for a private copy."
    case incompatible = "Choose a CPU LiteRT-LM chat model, such as gemma-4-E4B-it.litertlm."
    case missing = "Choose a LiteRT-LM model in Files first."
    case inference = "Try a shorter question or a smaller on-device model."
}

private typealias LocalModel = LiteModelStore.Selection

// File work and model initialization stay off the UI thread. The only persisted
// locator is an app-generated UUID. Neither paths nor model bytes enter JavaScript.
private actor NativeModels {
    private let manager = FileManager.default
    private var store = LiteModelStore(root: FileManager.default
        .urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("CopticLiteRT", isDirectory: true))
    private var engine: Engine?
    private let contextSize = ProcessInfo.processInfo.physicalMemory >= 4 * 1024 * 1024 * 1024 ? 4096 : 2048

    func status() -> LocalModel? { store.status() }

    // Keep the last working model until the replacement has loaded successfully.
    func install(_ source: URL) async throws -> LocalModel {
        guard source.isFileURL, (source.host ?? "").isEmpty || source.host == "localhost",
              source.pathExtension.lowercased() == "litertlm" else { throw ModelFailure.file }
        store.prepareInstallation()
        let id = UUID()
        var folder = store.directory(id)
        var committed = false
        defer { if !committed { try? manager.removeItem(at: folder) } }
        try manager.createDirectory(at: folder, withIntermediateDirectories: true,
                                    attributes: [.protectionKey: FileProtectionType.complete])
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        var container = store.root
        try container.setResourceValues(values)
        try folder.setResourceValues(values)
        let size = try await copySelection(source, to: store.weights(id))
        try Task.checkCancellation()
        engine = nil
        let model = LocalModel(id: id, name: source.lastPathComponent, size: size)
        let candidate = try await load(model)
        try Task.checkCancellation()
        let check = try await candidate.createConversation()
        check.close()
        try Task.checkCancellation()
        try store.commit(model, protection: .completeFileProtection)
        committed = true
        engine = candidate
        return model
    }

    private func copySelection(_ source: URL, to destination: URL) async throws -> Int {
        try Task.checkCancellation()
        guard source.startAccessingSecurityScopedResource() else { throw ModelFailure.storage }
        defer { source.stopAccessingSecurityScopedResource() }
        let metadata = try source.resourceValues(forKeys: [.ubiquitousItemDownloadingStatusKey])
        guard metadata.ubiquitousItemDownloadingStatus != .notDownloaded else { throw ModelFailure.storage }
        let coordinator = CancellableFileRead()
        return try await withTaskCancellationHandler(operation: {
            try Task.checkCancellation()
            return try coordinator.read(source) { url in
                try Task.checkCancellation()
                let values = try url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey])
                guard values.isRegularFile == true, values.isSymbolicLink != true,
                      let size = values.fileSize, size > 32, size < 4_294_967_296 else { throw ModelFailure.file }
                let file = try FileHandle(forReadingFrom: url)
                defer { try? file.close() }
                guard try file.read(upToCount: 8) == Data("LITERTLM".utf8) else { throw ModelFailure.file }
                try Task.checkCancellation()
                guard self.manager.createFile(atPath: destination.path, contents: nil,
                                              attributes: [.protectionKey: FileProtectionType.complete]) else {
                    throw ModelFailure.storage
                }
                let output = try FileHandle(forWritingTo: destination)
                defer { try? output.close() }
                try LiteModelStore.copy(file, to: output, size: size)
                let copy = try destination.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey, .isSymbolicLinkKey])
                guard copy.isRegularFile == true, copy.isSymbolicLink != true, copy.fileSize == size else {
                    throw ModelFailure.file
                }
                return size
            }
        }, onCancel: { coordinator.cancel() })
    }

    private func load(_ model: LocalModel) async throws -> Engine {
        let path = store.weights(model.id).path
        let info = try ModelInfo(throwingModelPath: path)
        let backends = info.supportedBackends(for: .text)
        guard info.isLlmModel(), backends.isEmpty || backends.contains(.cpu) else {
            throw ModelFailure.incompatible
        }
        let maximum = info.maxContextTokens()
        let context = maximum > 0 ? min(maximum, contextSize) : contextSize
        do {
            return try await initialize(model, context: context)
        } catch {
            try Task.checkCancellation()
            guard context > 2048 else { throw error }
            return try await initialize(model, context: 2048)
        }
    }

    private func initialize(_ model: LocalModel, context: Int) async throws -> Engine {
        let config = try EngineConfig(
            modelPath: store.weights(model.id).path, backend: .cpu(threadCount: 2),
            maxNumTokens: context,
            cacheDir: store.directory(model.id).path
        )
        let candidate = Engine(engineConfig: config)
        try await candidate.initialize()
        try Task.checkCancellation()
        return candidate
    }

    func generate(system: String, prompt: String) async throws -> String {
        guard let model = status() else { throw ModelFailure.missing }
        if engine == nil { engine = try await load(model) }
        guard let engine else { throw ModelFailure.inference }
        let config = ConversationConfig(
            systemMessage: Message(system, role: .system),
            thinkingConfig: ThinkingConfig(enableThinking: false), automaticToolCalling: false
        )
        let conversation = try await engine.createConversation(with: config)
        defer { conversation.close() }
        try Task.checkCancellation()
        // LiteRT's cancel() interrupts streaming generation only.
        let stream = conversation.sendMessageStream(Message(prompt))
        return try await withTaskCancellationHandler(operation: {
            var answer = ""
            for try await part in stream {
                try Task.checkCancellation()
                answer += part.toString
            }
            try Task.checkCancellation()
            let text = answer.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !text.isEmpty else { throw ModelFailure.inference }
            return text
        }, onCancel: { try? conversation.cancel() })
    }

    func unload() { engine = nil }

    func remove() throws {
        unload()
        if manager.fileExists(atPath: store.root.path) { try manager.removeItem(at: store.root) }
    }
}

@objc(CopticLiteRTPlugin)
final class CopticLiteRTPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate {
    let identifier = "CopticLiteRTPlugin"
    let jsName = "CopticLiteRT"
    let pluginMethods: [CAPPluginMethod] = ["pick", "status", "generate", "cancel", "unload", "remove"].map {
        CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise)
    }
    private let models = NativeModels()
    private var selection: (picker: UIDocumentPickerViewController, call: CAPPluginCall)?
    private var work: Task<Void, Never>?
    private var releasing = false

    override func load() {
        for event in [UIApplication.didEnterBackgroundNotification, UIApplication.didReceiveMemoryWarningNotification] {
            NotificationCenter.default.addObserver(self, selector: #selector(releaseMemory(_:)), name: event, object: nil)
        }
    }

    @objc func status(_ call: CAPPluginCall) {
        withLocalApp(call) {
            Task {
                let stored = await self.models.status()
                call.resolve(stored?.status ?? ["installed": false])
            }
        }
    }

    @objc func pick(_ call: CAPPluginCall) {
        withLocalApp(call) {
            guard self.work == nil, self.selection == nil, !self.releasing,
                  let presenter = self.bridge?.viewController, presenter.viewIfLoaded?.window != nil,
                  presenter.presentedViewController == nil else {
                call.reject("Finish the current operation first.")
                return
            }
            // Unknown file extensions from third-party providers often report public.data.
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.data], asCopy: false)
            picker.delegate = self
            picker.presentationController?.delegate = self
            self.selection = (picker, call)
            presenter.present(picker, animated: true)
        }
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        documentPicker(controller, didPickDocumentsAt: [])
    }

    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        if let picker = presentationController.presentedViewController as? UIDocumentPickerViewController {
            documentPickerWasCancelled(picker)
        }
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let pending = selection, controller === pending.picker else { return }
        selection = nil
        guard let file = urls.first else {
            pending.call.resolve(["installed": false])
            return
        }
        work = Task { @MainActor in
            defer { self.work = nil }
            do {
                let model = try await self.models.install(file)
                pending.call.resolve(model.status)
            } catch {
                let failure = (error as? ModelFailure) ?? (error is CocoaError ? .storage : .incompatible)
                pending.call.reject(Task.isCancelled ? "Installation canceled." : failure.rawValue)
            }
        }
    }

    @objc func generate(_ call: CAPPluginCall) {
        guard let system = call.getString("system"), let prompt = call.getString("prompt"),
              !prompt.isEmpty, system.utf8.count + prompt.utf8.count <= 16_384 else {
            call.reject("Enter a short question.")
            return
        }
        withLocalApp(call) {
            guard self.work == nil, self.selection == nil, !self.releasing else {
                call.reject("Finish the current operation first.")
                return
            }
            self.work = Task { @MainActor in
                defer { self.work = nil }
                do {
                    let text = try await self.models.generate(system: system, prompt: prompt)
                    try Task.checkCancellation()
                    call.resolve(["text": text])
                } catch {
                    let failure = (error as? ModelFailure) ?? .inference
                    call.reject(Task.isCancelled ? "Generation canceled." : failure.rawValue)
                }
            }
        }
    }

    @objc func cancel(_ call: CAPPluginCall) {
        withLocalApp(call) {
            if let selection = self.selection {
                selection.picker.dismiss(animated: true)
                self.documentPickerWasCancelled(selection.picker)
            }
            self.work?.cancel()
            call.resolve()
        }
    }

    @objc func unload(_ call: CAPPluginCall) {
        withLocalApp(call) { self.releaseModel(call, removing: false) }
    }

    @objc func remove(_ call: CAPPluginCall) {
        withLocalApp(call) { self.releaseModel(call, removing: true) }
    }

    @objc private func releaseMemory(_ notification: Notification) {
        releaseModel(nil, removing: false)
    }

    private func releaseModel(_ call: CAPPluginCall?, removing: Bool) {
        guard !releasing, !removing || selection == nil else {
            call?.reject("Finish the current operation first.")
            return
        }
        releasing = true
        let previous = work
        previous?.cancel()
        Task { @MainActor in
            defer { self.releasing = false }
            await previous?.value
            do {
                if removing { try await self.models.remove() }
                else { await self.models.unload() }
                call?.resolve()
            } catch {
                call?.reject("Could not remove the on-device model.")
            }
        }
    }
}
