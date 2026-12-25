import Foundation

// Run with LiteModelStore.swift using swiftc -parse-as-library. No Apple
// frameworks beyond Foundation, native model or device storage are required.
@main
struct LiteModelStoreTests {
    static func main() throws {
        let manager = FileManager.default
        let root = manager.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try manager.createDirectory(at: root, withIntermediateDirectories: false)
        defer { try? manager.removeItem(at: root) }

        func stage() throws -> LiteModelStore.Selection {
            let model = LiteModelStore.Selection(id: UUID(), name: "test.litertlm", size: 64)
            let store = LiteModelStore(root: root)
            try manager.createDirectory(at: store.directory(model.id), withIntermediateDirectories: false)
            try Data(repeating: 1, count: model.size).write(to: store.weights(model.id))
            return model
        }
        func exists(_ model: LiteModelStore.Selection) -> Bool {
            manager.fileExists(atPath: LiteModelStore(root: root).weights(model.id).path)
        }

        // A cold launch reclaims an interrupted first import, leaving unrelated files alone.
        let unrelated = root.appendingPathComponent(UUID().uuidString)
        try Data([1]).write(to: unrelated)
        let abandoned = try stage()
        var initial = LiteModelStore(root: root)
        precondition(initial.status() == nil && !exists(abandoned))
        precondition(manager.fileExists(atPath: unrelated.path))

        // A bridge status request can arrive while the actor is suspended in
        // native initialization, including before its first status call.
        var installing = LiteModelStore(root: root)
        installing.prepareInstallation()
        let first = try stage()
        precondition(installing.status() == nil && exists(first))
        try installing.commit(first)
        installing.prepareInstallation()
        let interrupted = try stage()
        precondition(installing.status()?.id == first.id && exists(interrupted))
        var restarted = LiteModelStore(root: root)
        precondition(restarted.status()?.id == first.id && !exists(interrupted))
        let replacement = try stage()
        try restarted.commit(replacement)
        precondition(!exists(first) && exists(replacement))

        // Neither unreadable JSON nor a missing active file permits pruning.
        let other = try stage()
        let manifest = root.appendingPathComponent("active.json")
        try Data("corrupt".utf8).write(to: manifest)
        var corrupt = LiteModelStore(root: root)
        precondition(corrupt.status() == nil && exists(replacement) && exists(other))
        corrupt.prepareInstallation()
        precondition(exists(replacement) && exists(other))
        try JSONEncoder().encode(first).write(to: manifest)
        var missing = LiteModelStore(root: root)
        precondition(missing.status() == nil && exists(replacement) && exists(other))

        let source = root.appendingPathComponent("source")
        let destination = root.appendingPathComponent("destination")
        let bytes = Data(repeating: 5, count: 1_048_576 + 9)
        try bytes.write(to: source)
        try Data().write(to: destination)
        let input = try FileHandle(forReadingFrom: source)
        let output = try FileHandle(forWritingTo: destination)
        defer { try? input.close(); try? output.close() }
        do {
            try LiteModelStore.copy(input, to: output, size: bytes.count) {
                if try output.offset() > 0 { throw CancellationError() }
            }
            preconditionFailure("Copy ignored cancellation")
        } catch is CancellationError {
            let written = try output.offset()
            precondition(written == 1_048_576)
        }
        try output.truncate(atOffset: 0)
        try output.seek(toOffset: 0)
        try LiteModelStore.copy(input, to: output, size: bytes.count)
        let copy = try Data(contentsOf: destination)
        precondition(copy == bytes)
        print("LiteRT model recovery, replacement and cancellation passed")
    }
}
