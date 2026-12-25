import Foundation

#if os(iOS)
// One coordination per instance. Only cancel() crosses threads. Foundation
// allows it while a provider is waiting to grant a coordinated read.
final class CancellableFileRead: @unchecked Sendable {
    private let coordinator = NSFileCoordinator(filePresenter: nil)

    func cancel() { coordinator.cancel() }

    func read<T>(_ url: URL, _ body: (URL) throws -> T) throws -> T {
        var error: NSError?
        var result: Result<T, Error>?
        coordinator.coordinate(readingItemAt: url, options: .withoutChanges, error: &error) { source in
            result = Result { try body(source) }
        }
        if let error { throw error }
        guard let result else { throw CocoaError(.fileReadUnknown) }
        return try result.get()
    }
}
#endif

// Inspect metadata only when another app offers a book. An approved import
// reads bounded chunks from the original file, never a second copy on disk.
struct LibraryTransfer: Equatable, Sendable {
    static let blockSize = 512 * 1024
    let size: Int
    private let modified: Date?
    private let fileNumber: UInt64?
    private let volume: UInt64?

    init(_ url: URL) throws {
        guard url.isFileURL else { throw CocoaError(.fileReadNoPermission) }
        #if os(iOS)
        let values = try url.resourceValues(forKeys: [.ubiquitousItemDownloadingStatusKey])
        guard values.ubiquitousItemDownloadingStatus != .notDownloaded else {
            throw CocoaError(.fileReadNoPermission)
        }
        #endif
        let info = try FileManager.default.attributesOfItem(atPath: url.path)
        guard info[.type] as? FileAttributeType == .typeRegular,
              let bytes = info[.size] as? NSNumber,
              (1024...1_073_741_824).contains(bytes.intValue) else {
            throw CocoaError(.fileReadCorruptFile)
        }
        size = bytes.intValue
        modified = info[.modificationDate] as? Date
        fileNumber = (info[.systemFileNumber] as? NSNumber)?.uint64Value
        volume = (info[.systemNumber] as? NSNumber)?.uint64Value
    }

    func valid(offset: Int, length: Int) -> Bool {
        (0..<size).contains(offset) && (1...min(Self.blockSize, size - offset)).contains(length)
    }

    // Called inside the file provider's coordinated read. A rename, replacement
    // or in-place edit invalidates the offer. The worker also checks the digest.
    func read(_ url: URL, offset: Int, length: Int) throws -> Data {
        guard valid(offset: offset, length: length), try Self(url) == self else {
            throw CocoaError(.fileReadCorruptFile)
        }
        let file = try FileHandle(forReadingFrom: url)
        defer { try? file.close() }
        try file.seek(toOffset: UInt64(offset))
        guard let bytes = try file.read(upToCount: length), bytes.count == length else {
            throw CocoaError(.fileReadCorruptFile)
        }
        return bytes
    }
}
