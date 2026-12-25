import Foundation

/// Read-only bridge to the LightCraft library. Works on a throwaway copy of the catalog,
/// so it is safe while LightCraft is open and can never change the real one.
enum LightCraftLibrary {
    static let cli = "/Applications/LightCraft.app/Contents/MacOS/lightcraft-cli"
    static let source = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Pictures/LightCraft Library")
    static let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("LightCraft Frames")
    private static let lock = NSLock()

    struct Failure: LocalizedError { let errorDescription: String? }

    private static func run(_ args: [String]) throws -> [[String: Any]] {
        let copy = cache.appendingPathComponent("catalog-\(UUID().uuidString)")
        let fm = FileManager.default
        try fm.createDirectory(at: copy, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: copy) }
        for f in ["catalog.snap", "catalog.log", "prefs.json"] where fm.fileExists(atPath: source.appendingPathComponent(f).path) {
            try fm.copyItem(at: source.appendingPathComponent(f), to: copy.appendingPathComponent(f))
        }
        let p = Process(), pipe = Pipe()
        p.executableURL = URL(fileURLWithPath: cli)
        p.arguments = ["run", "--library", copy.path, "--keep-going"] + args
        p.standardOutput = pipe
        p.standardError = FileHandle.nullDevice
        try p.run()
        let data = pipe.fileHandleForReading.readDataToEndOfFile()
        p.waitUntilExit()
        return data.split(separator: 10).compactMap { try? JSONSerialization.jsonObject(with: Data($0)) as? [String: Any] }
    }

    static func list() throws -> [[String: Any]] {
        lock.lock(); defer { lock.unlock() }
        guard FileManager.default.isExecutableFile(atPath: cli) else { throw Failure(errorDescription: "LightCraft isn't in the Applications folder.") }
        guard FileManager.default.fileExists(atPath: source.path) else { throw Failure(errorDescription: "No LightCraft library in Pictures yet.") }
        let total = ((try run(["library.info"]).first?["result"] as? [String: Any])?["photos"] as? Int) ?? 0
        var found: [[String: Any]] = [], seen = 0, next = 1
        while seen < total && next < total * 3 + 500 {
            let ids = next..<(next + 200)
            for line in try run(ids.flatMap { ["photo.inspect", "id=\($0)"] }) {
                guard let r = line["result"] as? [String: Any], let id = r["id"] as? Int else { continue }
                seen += 1
                guard r["deleted"] as? Bool != true, let src = r["source"] as? [String: Any], src["type"] as? String == "file", let path = src["path"] as? String,
                      FileManager.default.fileExists(atPath: path) else { continue }
                found.append(entry(id, path, r))
            }
            next += 200
        }
        let missing = found.filter { !FileManager.default.fileExists(atPath: $0["thumb"] as! String) }
        if !missing.isEmpty {
            _ = try run(missing.flatMap { ["app.export", "ids=[\($0["id"]!)]", "path=\($0["thumb"]!)", "longEdge=360", "conflict=overwrite"] })
        }
        return found.reversed()
    }

    private static func entry(_ id: Int, _ path: String, _ r: [String: Any]) -> [String: Any] {
        let stamp = ((r["edited"] as? String) ?? "original").filter { $0.isLetter || $0.isNumber }
        let hash = (r["content_hash"] as? String ?? "x").prefix(12)
        return ["id": id, "path": path, "name": r["file_name"] ?? "", "meta": r["meta"] ?? [:], "key": "\(id)-\(hash)-\(stamp)",
                "thumb": cache.appendingPathComponent("thumb-\(id)-\(hash)-\(stamp).jpg").path]
    }

    /// Renders one photo at full size with its LightCraft edits and merges catalog info over the file's own.
    static func open(_ item: [String: Any]) throws -> [String: Any] {
        lock.lock(); defer { lock.unlock() }
        guard let id = item["id"] as? Int, let path = item["path"] as? String, let key = item["key"] as? String else { throw Failure(errorDescription: "Bad library item") }
        let out = cache.appendingPathComponent("full-\(key).jpg")
        if !FileManager.default.fileExists(atPath: out.path) {
            let r = try run(["app.export", "ids=[\(id)]", "path=\(out.path)", "longEdge=0", "quality=98", "conflict=overwrite"]).first
            if r?["ok"] as? Bool != true { throw Failure(errorDescription: "LightCraft couldn't render this photo: \(r?["error"] ?? "unknown error")") }
        }
        guard var photo = PhotoInfo.read(out) else { throw Failure(errorDescription: "Rendered photo can't be read") }
        let original = PhotoInfo.read(URL(fileURLWithPath: path))
        var info = original?["info"] as? [String: String] ?? [:]
        let m = item["meta"] as? [String: Any] ?? [:]
        for k in ["title", "caption"] { if let v = m[k] as? String, !v.isEmpty { info[k] = v } }
        if let v = m["creator"] as? String, !v.isEmpty { info["author"] = v }
        let place = ["location", "city", "country"].compactMap { m[$0] as? String }.filter { !$0.isEmpty }
        if !place.isEmpty { info["location"] = place.joined(separator: ", ") }
        photo["info"] = info
        photo["gps"] = original?["gps"]
        photo["name"] = URL(fileURLWithPath: path).deletingPathExtension().lastPathComponent
        return photo
    }
}
