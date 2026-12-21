import Foundation

// Keep atomic writes and library reads ordered away from the main actor. The
// list decoder skips photo data, notes and shape arrays when opening a library.
actor BoardStorage {
  struct Entry: Decodable, Sendable {
    let id: String
    let title: String?
    let modified: Double?
  }

  func entries(in folder: URL) throws -> [Entry] {
    let files = try FileManager.default.contentsOfDirectory(
      at: folder, includingPropertiesForKeys: nil)
    return files.compactMap { file -> Entry? in
      let stem = file.deletingPathExtension().lastPathComponent
      guard file.pathExtension == "json", UUID(uuidString: stem) != nil,
        let data = try? Data(contentsOf: file, options: .mappedIfSafe),
        let entry = try? JSONDecoder().decode(Entry.self, from: data),
        entry.id == stem
      else { return nil }
      return entry
    }.sorted { ($0.modified ?? 0) > ($1.modified ?? 0) }
  }

  func read(_ file: URL, fallback: String? = nil) throws -> String {
    do {
      return try String(contentsOf: file, encoding: .utf8)
    } catch CocoaError.fileReadNoSuchFile where fallback != nil {
      return fallback ?? ""
    }
  }

  func write(_ contents: String, to file: URL) throws {
    try contents.write(to: file, atomically: true, encoding: .utf8)
  }

  func remove(_ file: URL, versions: URL) throws {
    if FileManager.default.fileExists(atPath: versions.path) {
      try FileManager.default.removeItem(at: versions)
    }
    try FileManager.default.removeItem(at: file)
  }
}
