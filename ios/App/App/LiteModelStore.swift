import Foundation

// Owned by the native model actor. The manifest is the commit point for a
// replacement, so a process restart can discard every other staging directory.
struct LiteModelStore {
    struct Selection: Codable {
        let id: UUID
        let name: String
        let size: Int

        var status: [String: Any] {
            ["installed": true, "name": name, "size": size]
        }
    }

    let root: URL
    private var recovered = false
    private var manifest: URL { root.appendingPathComponent("active.json") }

    init(root: URL) { self.root = root }

    func directory(_ id: UUID) -> URL {
        root.appendingPathComponent(id.uuidString, isDirectory: true)
    }

    func weights(_ id: UUID) -> URL {
        directory(id).appendingPathComponent("model.litertlm")
    }

    private func selectedModel() -> Selection? {
        guard let data = try? Data(contentsOf: manifest),
              let model = try? JSONDecoder().decode(Selection.self, from: data),
              model.size > 32, model.size < 4_294_967_296,
              let info = try? weights(model.id).resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey]),
              info.isRegularFile == true, info.fileSize == model.size else { return nil }
        return model
    }

    mutating func status() -> Selection? {
        let active = selectedModel()
        if !recovered {
            recovered = true
            pruneUnused(keeping: active?.id)
        }
        return active
    }

    mutating func prepareInstallation() {
        // Set before the actor first suspends. A concurrent status call during
        // initialization must leave the candidate alone, even on first install.
        recovered = true
        pruneUnused(keeping: selectedModel()?.id)
    }

    func commit(_ model: Selection, protection: Data.WritingOptions = []) throws {
        try JSONEncoder().encode(model).write(to: manifest, options: protection.union(.atomic))
        pruneUnused(keeping: model.id)
    }

    private func pruneUnused(keeping active: UUID?) {
        let manager = FileManager.default
        guard let names = try? manager.contentsOfDirectory(atPath: root.path) else { return }
        // A file protected while locked, or damaged metadata, cannot identify
        // a safe deletion target. Leave all candidates intact in either case.
        if active == nil && names.contains(manifest.lastPathComponent) { return }
        for name in names {
            guard let old = UUID(uuidString: name), old != active else { continue }
            let candidate = root.appendingPathComponent(name, isDirectory: true)
            guard let info = try? candidate.resourceValues(forKeys: [.isDirectoryKey, .isSymbolicLinkKey]),
                  info.isDirectory == true, info.isSymbolicLink != true else { continue }
            try? manager.removeItem(at: candidate)
        }
    }

    private static func copyBlock(_ operation: () throws -> Void) rethrows {
        #if canImport(ObjectiveC)
        try autoreleasepool(invoking: operation)
        #else
        try operation()
        #endif
    }

    // A single multi-GB copyItem cannot observe a stop request.
    static func copy(_ file: FileHandle, to output: FileHandle, size: Int,
                     checkCancellation: () throws -> Void = { try Task.checkCancellation() }) throws {
        try file.seek(toOffset: 0)
        var remaining = size
        while remaining > 0 {
            try checkCancellation()
            try copyBlock {
                guard let data = try file.read(upToCount: min(1_048_576, remaining)), !data.isEmpty else {
                    throw CocoaError(.fileReadCorruptFile)
                }
                try checkCancellation()
                try output.write(contentsOf: data)
                remaining -= data.count
            }
        }
        try checkCancellation()
        try output.synchronize()
    }
}
