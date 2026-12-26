// Draws the app icon for iPhone and Mac: swift tools/icon.swift (from the repo root).
// The Android icon in android/app/src/main/res/drawable uses the same shapes.
import AppKit

func rgb(_ h: Int) -> CGColor { CGColor(srgbRed: CGFloat(h >> 16) / 255, green: CGFloat(h >> 8 & 255) / 255, blue: CGFloat(h & 255) / 255, alpha: 1) }
let space = CGColorSpace(name: CGColorSpace.sRGB)!

/// The 1024-unit artwork, y down: an F made of a picture frame's corner, with a sun where the photo would be.
func art(_ c: CGContext) {
    c.drawLinearGradient(CGGradient(colorsSpace: space, colors: [rgb(0x26221e), rgb(0x0b0a09)] as CFArray, locations: nil)!, start: .zero, end: CGPoint(x: 0, y: 1024), options: [])
    c.setFillColor(rgb(0xf6f0e4))
    for r in [CGRect(x: 268, y: 262, width: 92, height: 500), CGRect(x: 268, y: 262, width: 488, height: 92), CGRect(x: 268, y: 470, width: 300, height: 92)] { c.fill(r) }
    let sun = CGRect(x: 568, y: 574, width: 188, height: 188)
    c.saveGState(); c.addEllipse(in: sun); c.clip()
    c.drawLinearGradient(CGGradient(colorsSpace: space, colors: [rgb(0xffc56e), rgb(0xe4572e)] as CFArray, locations: nil)!, start: CGPoint(x: 662, y: 574), end: CGPoint(x: 662, y: 762), options: [])
    c.restoreGState()
}

func draw(_ size: Int, mac: Bool) -> Data {
    let c = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: (mac ? CGImageAlphaInfo.premultipliedLast : .noneSkipLast).rawValue)!
    let s = CGFloat(size) / 1024
    c.translateBy(x: 0, y: CGFloat(size)); c.scaleBy(x: s, y: -s)
    if mac { // Mac icons bring their own rounded tile, margin and shadow.
        let tile = CGPath(roundedRect: CGRect(x: 100, y: 100, width: 824, height: 824), cornerWidth: 186, cornerHeight: 186, transform: nil)
        c.saveGState(); c.setShadow(offset: CGSize(width: 0, height: -12 * s), blur: 26 * s, color: CGColor(gray: 0, alpha: 0.4)); c.addPath(tile); c.setFillColor(rgb(0x0b0a09)); c.fillPath(); c.restoreGState()
        c.addPath(tile); c.clip(); c.translateBy(x: 100, y: 100); c.scaleBy(x: 824.0 / 1024, y: 824.0 / 1024)
    }
    art(c)
    return NSBitmapImageRep(cgImage: c.makeImage()!).representation(using: .png, properties: [:])!
}

try draw(1024, mac: false).write(to: URL(fileURLWithPath: "ios/Frames/Assets.xcassets/AppIcon.appiconset/icon.png"))
let set = FileManager.default.temporaryDirectory.appendingPathComponent("Frames.iconset")
try? FileManager.default.createDirectory(at: set, withIntermediateDirectories: true)
for n in [16, 32, 128, 256, 512] {
    try draw(n, mac: true).write(to: set.appendingPathComponent("icon_\(n)x\(n).png"))
    try draw(n * 2, mac: true).write(to: set.appendingPathComponent("icon_\(n)x\(n)@2x.png"))
}
let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil"); p.arguments = ["-c", "icns", set.path, "-o", "app/icon.icns"]
try p.run(); p.waitUntilExit()
