import Foundation
import ImageIO
import UniformTypeIdentifiers

/// Reads camera info out of image files, and writes the edited info back into exported JPEGs.
enum PhotoInfo {
    static func brand(_ make: String) -> String {
        let known = ["sony": "SONY", "leica": "Leica", "nikon": "Nikon", "canon": "Canon", "fuji": "FUJIFILM", "hasselblad": "Hasselblad",
                     "panasonic": "Panasonic", "dji": "DJI", "apple": "Apple", "google": "Google", "samsung": "Samsung", "xiaomi": "Xiaomi",
                     "oneplus": "OnePlus", "olympus": "Olympus", "ricoh": "RICOH", "motorola": "Motorola"]
        let m = make.lowercased()
        return known.first { m.contains($0.key) }?.value ?? make
    }

    /// "ILCE-7M3" -> "α7 III", "NIKON D3200" -> "D3200"; the user can retype it either way.
    static func model(_ raw: String, brand: String) -> String {
        var m = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if m.uppercased().hasPrefix("ILCE-") {
            m = "α" + m.dropFirst(5)
            for (code, roman) in [("M2", " II"), ("M3", " III"), ("M4", " IV"), ("M5", " V")] where m.hasSuffix(code) { m = m.dropLast(2) + roman }
            return m
        }
        if !brand.isEmpty, m.lowercased().hasPrefix(brand.lowercased() + " ") { m = String(m.dropFirst(brand.count + 1)) }
        return m
    }

    static func number(_ v: Double) -> String { v == v.rounded() ? String(Int(v)) : String(format: "%.1f", v) }

    static func shutter(_ t: Double) -> String {
        if t <= 0 { return "" }
        return t < 0.3 ? "1/\(Int((1 / t).rounded()))s" : number(t) + "s"
    }

    static func read(_ url: URL) -> [String: Any]? {
        guard let src = CGImageSourceCreateWithURL(url as CFURL, nil),
              let p = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any] else { return nil }
        let exif = p[kCGImagePropertyExifDictionary] as? [CFString: Any] ?? [:]
        let tiff = p[kCGImagePropertyTIFFDictionary] as? [CFString: Any] ?? [:]
        let iptc = p[kCGImagePropertyIPTCDictionary] as? [CFString: Any] ?? [:]
        let gps = p[kCGImagePropertyGPSDictionary] as? [CFString: Any] ?? [:]
        let aux = p[kCGImagePropertyExifAuxDictionary] as? [CFString: Any] ?? [:]
        func s(_ v: Any?) -> String { (v as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines.union(.controlCharacters)) }
        func d(_ v: Any?) -> Double { (v as? NSNumber)?.doubleValue ?? 0 }

        let make = brand(s(tiff[kCGImagePropertyTIFFMake]))
        var info: [String: String] = ["brand": make, "model": model(s(tiff[kCGImagePropertyTIFFModel]), brand: make)]
        info["lens"] = [s(exif[kCGImagePropertyExifLensModel]), s(aux[kCGImagePropertyExifAuxLensModel])].first { !$0.isEmpty && !$0.hasPrefix("---") } ?? ""
        let f = d(exif[kCGImagePropertyExifFocalLength]), a = d(exif[kCGImagePropertyExifFNumber])
        if f > 0 { info["focal"] = number(f) + "mm" }
        if a > 0 { info["aperture"] = "f/" + number(a) }
        info["shutter"] = shutter(d(exif[kCGImagePropertyExifExposureTime]))
        if let iso = (exif[kCGImagePropertyExifISOSpeedRatings] as? [NSNumber])?.first { info["iso"] = iso.stringValue }
        let taken = s(exif[kCGImagePropertyExifDateTimeOriginal]).split(separator: " ")
        if taken.count == 2, taken[0].count == 10, !taken[0].hasPrefix("0000") {
            info["date"] = taken[0].replacingOccurrences(of: ":", with: "-")
            info["time"] = String(taken[1].prefix(5))
        }
        info["location"] = [kCGImagePropertyIPTCSubLocation, kCGImagePropertyIPTCCity, kCGImagePropertyIPTCCountryPrimaryLocationName]
            .map { s(iptc[$0]) }.filter { !$0.isEmpty }.joined(separator: ", ")
        info["author"] = (iptc[kCGImagePropertyIPTCByline] as? [String])?.first ?? s(tiff[kCGImagePropertyTIFFArtist])
        info["title"] = s(iptc[kCGImagePropertyIPTCObjectName])
        info["caption"] = s(iptc[kCGImagePropertyIPTCCaptionAbstract])

        var w = d(p[kCGImagePropertyPixelWidth]), h = d(p[kCGImagePropertyPixelHeight])
        if d(p[kCGImagePropertyOrientation]) >= 5 { swap(&w, &h) }
        var out: [String: Any] = ["path": url.path, "name": url.deletingPathExtension().lastPathComponent, "info": info, "w": w, "h": h]
        if let lat = gps[kCGImagePropertyGPSLatitude], let lon = gps[kCGImagePropertyGPSLongitude], d(lat) != 0 || d(lon) != 0 {
            out["gps"] = [d(lat) * (s(gps[kCGImagePropertyGPSLatitudeRef]) == "S" ? -1 : 1), d(lon) * (s(gps[kCGImagePropertyGPSLongitudeRef]) == "W" ? -1 : 1)]
        }
        return out
    }

    /// Decodes any format macOS reads (RAW and HEIC too), upright, as sRGB JPEG. At full size a JPEG is passed through untouched.
    static func jpeg(_ url: URL, max: Int) -> Data? {
        guard let src = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
        if max == 0, let type = CGImageSourceGetType(src) as String?, type == UTType.jpeg.identifier { return try? Data(contentsOf: url) }
        var opts: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true]
        if max > 0 { opts[kCGImageSourceThumbnailMaxPixelSize] = max }
        guard let img = CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary),
              let ctx = CGContext(data: nil, width: img.width, height: img.height, bitsPerComponent: 8, bytesPerRow: 0,
                                  space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
        ctx.draw(img, in: CGRect(x: 0, y: 0, width: img.width, height: img.height))
        let out = NSMutableData()
        guard let flat = ctx.makeImage(), let dst = CGImageDestinationCreateWithData(out, UTType.jpeg.identifier as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImage(dst, flat, [kCGImageDestinationLossyCompressionQuality: max == 0 ? 1 : max > 1600 ? 0.98 : 0.9] as CFDictionary)
        return CGImageDestinationFinalize(dst) ? out as Data : nil
    }

    /// Adds the visible info to the JPEG without re-encoding its pixels. GPS is never written.
    static func tag(_ data: Data, info: [String: String]) -> Data {
        let meta = CGImageMetadataCreateMutable()
        func set(_ dict: CFString, _ key: CFString, _ value: Any?) {
            guard let value else { return }
            CGImageMetadataSetValueMatchingImageProperty(meta, dict, key, value as CFTypeRef)
        }
        func text(_ k: String) -> String? { info[k].flatMap { $0.isEmpty ? nil : $0 } }
        func num(_ k: String) -> Double? {
            guard let t = text(k)?.replacingOccurrences(of: "f/", with: "").trimmingCharacters(in: .letters.union(.whitespaces)) else { return nil }
            let q = t.split(separator: "/").compactMap { Double($0) }
            return q.count == 2 && q[1] != 0 ? q[0] / q[1] : q.count == 1 ? q[0] : nil
        }
        // Image I/O keeps fractions only when they arrive as "n/d" text.
        func ratio(_ k: String) -> String? {
            num(k).flatMap { $0 <= 0 ? nil : $0 < 0.3 ? "1/\(Int((1 / $0).rounded()))" : "\(Int(($0 * 100).rounded()))/100" }
        }
        // EXIF text is ASCII, so the α goes back to the camera's own code.
        func code(_ m: String) -> String {
            guard m.hasPrefix("α") else { return m }
            let mark = [" II": "M2", " III": "M3", " IV": "M4", " V": "M5"].first { m.hasSuffix($0.key) }
            return "ILCE-" + (mark.map { m.dropFirst().dropLast($0.key.count) + $0.value } ?? String(m.dropFirst()))
        }
        set(kCGImagePropertyTIFFDictionary, kCGImagePropertyTIFFMake, text("brand"))
        set(kCGImagePropertyTIFFDictionary, kCGImagePropertyTIFFModel, text("model").map(code))
        set(kCGImagePropertyTIFFDictionary, kCGImagePropertyTIFFArtist, text("author"))
        set(kCGImagePropertyExifDictionary, kCGImagePropertyExifLensModel, text("lens"))
        set(kCGImagePropertyExifDictionary, kCGImagePropertyExifFocalLength, ratio("focal"))
        set(kCGImagePropertyExifDictionary, kCGImagePropertyExifFNumber, ratio("aperture"))
        set(kCGImagePropertyExifDictionary, kCGImagePropertyExifExposureTime, ratio("shutter"))
        if let iso = num("iso") { set(kCGImagePropertyExifDictionary, kCGImagePropertyExifISOSpeedRatings, ["\(Int(iso))"]) }
        if let d = text("date"), d.count == 10 {
            set(kCGImagePropertyExifDictionary, kCGImagePropertyExifDateTimeOriginal, d.replacingOccurrences(of: "-", with: ":") + " " + (text("time") ?? "00:00") + ":00")
        }
        let out = NSMutableData()
        guard let src = CGImageSourceCreateWithData(data as CFData, nil),
              let dst = CGImageDestinationCreateWithData(out, UTType.jpeg.identifier as CFString, 1, nil),
              CGImageDestinationCopyImageSource(dst, src, [kCGImageDestinationMetadata: meta] as CFDictionary, nil) else { return data }
        return out as Data
    }
}
