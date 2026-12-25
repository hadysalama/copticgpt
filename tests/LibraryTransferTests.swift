import Foundation

@main
struct LibraryTransferTests {
    static func rejected(_ operation: () throws -> Void) {
        do {
            try operation()
            preconditionFailure("Expected an invalid library or byte range to be rejected")
        } catch {}
    }

    static func main() throws {
        let manager = FileManager.default
        let folder = manager.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try manager.createDirectory(at: folder, withIntermediateDirectories: false)
        defer { try? manager.removeItem(at: folder) }
        let original = folder.appendingPathComponent("Study notes.e5pack")
        let block = LibraryTransfer.blockSize
        let bytes = Data(repeating: 0x85, count: block) + Data([1, 2, 3])
        try bytes.write(to: original)
        let offer = try LibraryTransfer(original)
        precondition(offer.size == bytes.count)
        let names = try manager.contentsOfDirectory(atPath: folder.path)
        precondition(names == [original.lastPathComponent])

        let first = try offer.read(original, offset: 0, length: block)
        let last = try offer.read(original, offset: block, length: 3)
        precondition(first + last == bytes)
        for (offset, length) in [(-1, 1), (0, 0), (0, block + 1), (block, 4), (Int.max, 1)] {
            rejected { _ = try offer.read(original, offset: offset, length: length) }
        }
        let untouched = try Data(contentsOf: original)
        precondition(untouched == bytes)
        let link = folder.appendingPathComponent("Link.e5pack")
        try manager.createSymbolicLink(at: link, withDestinationURL: original)
        rejected { _ = try LibraryTransfer(link) }
        rejected { _ = try LibraryTransfer(folder) }
        rejected { _ = try LibraryTransfer(URL(string: "https://example.invalid/item.e5pack")!) }

        // A provider can swap in a new file with the same name and byte count.
        let replacement = Data(repeating: 0xe1, count: bytes.count)
        try replacement.write(to: original, options: .atomic)
        rejected { _ = try offer.read(original, offset: block, length: 3) }
        let fresh = try LibraryTransfer(original)
        let result = try fresh.read(original, offset: block, length: 3)
        precondition(result == replacement.suffix(3))
        try Data([0]).write(to: original)
        rejected { _ = try fresh.read(original, offset: 0, length: 1) }
        rejected { _ = try LibraryTransfer(original) }
        print("Library transfer bounds, source preservation and replacement detection passed")
    }
}
