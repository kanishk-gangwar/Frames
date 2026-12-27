import AppKit
import CoreLocation
import UniformTypeIdentifiers
import WebKit

let imageTypes: [UTType] = [.image, .rawImage]

/// Serves the bundled page and photos under one origin, so the canvas stays exportable.
final class Files: NSObject, WKURLSchemeHandler {
    private var live = Set<ObjectIdentifier>()
    func webView(_ w: WKWebView, start task: WKURLSchemeTask) {
        let id = ObjectIdentifier(task), url = task.request.url!
        live.insert(id)
        DispatchQueue.global(qos: .userInitiated).async {
            var data: Data?, mime = "image/jpeg"
            if url.path == "/img" {
                let q = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
                let path = q.first { $0.name == "p" }?.value ?? "", size = Int(q.first { $0.name == "max" }?.value ?? "") ?? 0
                data = PhotoInfo.jpeg(URL(fileURLWithPath: path), max: size)
            } else {
                let name = String(url.path.dropFirst())
                data = Bundle.main.resourceURL.flatMap { try? Data(contentsOf: $0.appendingPathComponent("web/" + name)) }
                mime = ["html": "text/html", "js": "text/javascript", "css": "text/css", "ttf": "font/ttf", "otf": "font/otf", "woff2": "font/woff2"][url.pathExtension] ?? "application/octet-stream"
            }
            DispatchQueue.main.async {
                guard self.live.remove(id) != nil else { return }
                guard let data else { task.didFailWithError(URLError(.cannotDecodeContentData)); return }
                task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: ["Content-Type": mime + "; charset=utf-8", "Content-Length": "\(data.count)", "Cache-Control": "no-store"])!)
                task.didReceive(data)
                task.didFinish()
            }
        }
    }
    func webView(_ w: WKWebView, stop task: WKURLSchemeTask) { live.remove(ObjectIdentifier(task)) }
}

final class DropWebView: WKWebView {
    var onDrop: (([URL]) -> Void)?
    private func urls(_ s: NSDraggingInfo) -> [URL] {
        s.draggingPasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL] ?? []
    }
    override func draggingEntered(_ s: NSDraggingInfo) -> NSDragOperation { urls(s).isEmpty ? super.draggingEntered(s) : .copy }
    override func draggingUpdated(_ s: NSDraggingInfo) -> NSDragOperation { urls(s).isEmpty ? super.draggingUpdated(s) : .copy }
    override func performDragOperation(_ s: NSDraggingInfo) -> Bool {
        let u = urls(s); if u.isEmpty { return super.performDragOperation(s) }
        onDrop?(u); return true
    }
}

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply {
    var window: NSWindow!, web: DropWebView!
    let files = Files(), geocoder = CLGeocoder()
    var ready = false, pending: [URL] = []
    /// LCF_STATE points tests at their own settings file.
    let testState = ProcessInfo.processInfo.environment["LCF_STATE"].map { URL(fileURLWithPath: $0) }
    lazy var stateFile = testState ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("LightCraft Frames/state.json")
    let args = Array(CommandLine.arguments.dropFirst())
    var headless: Bool { args.first == "--render" || args.first == "--shot" }

    func applicationDidFinishLaunching(_ n: Notification) {
        let cfg = WKWebViewConfiguration()
        cfg.setURLSchemeHandler(files, forURLScheme: "lcf")
        cfg.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "host")
        let size = (ProcessInfo.processInfo.environment["LCF_SIZE"] ?? "1440x900").split(separator: "x").compactMap { Double($0) }
        web = DropWebView(frame: NSRect(x: 0, y: 0, width: size[0], height: size[1]), configuration: cfg)
        web.navigationDelegate = self; web.uiDelegate = self
        web.onDrop = { [weak self] in self?.send($0) }
        window = NSWindow(contentRect: web.frame, styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "LightCraft Frames"; window.contentView = web; window.minSize = headless ? .zero : NSSize(width: 1040, height: 640)
        window.appearance = NSAppearance(named: .darkAqua); window.isReleasedWhenClosed = false
        if headless { window.setFrameOrigin(NSPoint(x: -4000, y: -4000)); window.orderBack(nil) } else {
            window.center(); window.setFrameAutosaveName("main"); window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true)
        }
        web.load(URLRequest(url: URL(string: "lcf://app/index.html")!))
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }
    func application(_ a: NSApplication, open urls: [URL]) { send(urls) }

    func send(_ urls: [URL]) {
        guard ready else { pending += urls; return }
        let photos = expand(urls).compactMap(PhotoInfo.read)
        web.callAsyncJavaScript("await addPhotos(photos)", arguments: ["photos": photos], in: nil, in: .page)
    }
    func expand(_ urls: [URL]) -> [URL] {
        urls.flatMap { u -> [URL] in
            guard u.hasDirectoryPath else { return [u] }
            return ((try? FileManager.default.contentsOfDirectory(at: u, includingPropertiesForKeys: nil)) ?? [])
                .filter { UTType(filenameExtension: $0.pathExtension)?.conforms(to: .image) == true }.sorted { $0.path < $1.path }
        }
    }

    func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
        web.callAsyncJavaScript("await booted", arguments: [:], in: nil, in: .page) { _ in
            self.ready = true
            if self.headless { self.runHeadless() } else if !self.pending.isEmpty { let p = self.pending; self.pending = []; self.send(p) }
        }
    }

    /// `--render TEMPLATE OUT.jpg [field=value]… PHOTO…` and `--shot OUT.png [template] PHOTO…`
    func runHeadless() {
        func die(_ m: String) -> Never { FileHandle.standardError.write((m + "\n").data(using: .utf8)!); exit(1) }
        let render = args[0] == "--render"
        guard args.count >= (render ? 4 : 2) else { die("usage: --render TEMPLATE OUT.jpg [field=value]... PHOTO...") }
        let rest = args.dropFirst(render ? 3 : 2)
        var set: [String: String] = [:], paths: [URL] = []
        for a in rest {
            if !FileManager.default.fileExists(atPath: a), let i = a.firstIndex(of: "=") { set[String(a[..<i])] = String(a[a.index(after: i)...]) } else { paths.append(URL(fileURLWithPath: a)) }
        }
        let photos = expand(paths).compactMap(PhotoInfo.read)
        if render {
            web.callAsyncJavaScript("return await renderOnce(photos, id, set)", arguments: ["photos": photos, "id": args[1], "set": set], in: nil, in: .page) { r in
                guard case .success(let v) = r, let o = v as? [String: Any], let b = o["data"] as? String, let d = Data(base64Encoded: b) else { die("render failed: \(r)") }
                do { try PhotoInfo.tag(d, info: o["info"] as? [String: String] ?? [:]).write(to: URL(fileURLWithPath: self.args[2])) } catch { die("\(error)") }
                exit(0)
            }
        } else {
            web.callAsyncJavaScript("await addPhotos(photos); if (set.template) pick(set.template); if (set.js) await eval(set.js); await new Promise(r => setTimeout(r, 1500))", arguments: ["photos": photos, "set": set], in: nil, in: .page) { r in
                if case .failure(let e) = r { die("\(e)") }
                self.web.takeSnapshot(with: nil) { img, e in
                    guard let t = img?.tiffRepresentation, let png = NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:]) else { die("\(String(describing: e))") }
                    try? png.write(to: URL(fileURLWithPath: self.args[1])); exit(0)
                }
            }
        }
    }

    func userContentController(_ c: WKUserContentController, didReceive msg: WKScriptMessage, replyHandler reply: @escaping (Any?, String?) -> Void) {
        guard let b = msg.body as? [String: Any], let op = b["op"] as? String else { return reply(nil, "bad message") }
        func background(_ work: @escaping () throws -> Any) {
            DispatchQueue.global(qos: .userInitiated).async {
                let r = Result { try work() }
                DispatchQueue.main.async { switch r { case .success(let v): reply(v, nil); case .failure(let e): reply(nil, e.localizedDescription) } }
            }
        }
        switch op {
        case "open":
            let p = NSOpenPanel(); p.allowsMultipleSelection = true; p.canChooseDirectories = true; p.allowedContentTypes = imageTypes
            p.beginSheetModal(for: window) { r in
                let urls = r == .OK ? self.expand(p.urls) : []
                background { urls.compactMap(PhotoInfo.read) }
            }
        case "logo":
            let p = NSOpenPanel(); p.allowedContentTypes = [.png, .jpeg, .svg, .webP]
            p.beginSheetModal(for: window) { r in
                guard r == .OK, let u = p.url, let d = try? Data(contentsOf: u) else { return reply(NSNull(), nil) }
                reply("data:\(UTType(filenameExtension: u.pathExtension)?.preferredMIMEType ?? "image/png");base64,\(d.base64EncodedString())", nil)
            }
        case "library": background { try LightCraftLibrary.list() }
        case "libraryOpen": let item = b["item"] as? [String: Any] ?? [:]; background { try LightCraftLibrary.open(item) }
        case "place":
            guard let g = b["gps"] as? [Double], g.count == 2 else { return reply(NSNull(), nil) }
            geocoder.reverseGeocodeLocation(CLLocation(latitude: g[0], longitude: g[1])) { m, e in
                guard let m = m?.first else { return reply(nil, e?.localizedDescription ?? "No place found") }
                reply([m.locality ?? m.name, m.country].compactMap { $0 }.joined(separator: ", "), nil)
            }
        case "load":
            reply((try? String(contentsOf: stateFile, encoding: .utf8)) ?? "{}", nil)
        case "store":
            if headless && testState == nil { return reply(true, nil) }
            do {
                try FileManager.default.createDirectory(at: stateFile.deletingLastPathComponent(), withIntermediateDirectories: true)
                try (b["json"] as? String ?? "{}").write(to: stateFile, atomically: true, encoding: .utf8); reply(true, nil)
            } catch { reply(nil, error.localizedDescription) }
        case "saveTo":
            let p = NSSavePanel(); p.allowedContentTypes = [.jpeg]; p.nameFieldStringValue = b["name"] as? String ?? "frame.jpg"
            p.beginSheetModal(for: window) { r in reply(r == .OK ? p.url!.path : NSNull(), nil) }
        case "folder":
            let p = NSOpenPanel(); p.canChooseDirectories = true; p.canChooseFiles = false; p.canCreateDirectories = true; p.prompt = "Export here"
            p.beginSheetModal(for: window) { r in reply(r == .OK ? p.url!.path : NSNull(), nil) }
        case "write":
            guard let d = Data(base64Encoded: b["data"] as? String ?? "") else { return reply(nil, "The frame came out empty") }
            var url = URL(fileURLWithPath: b["path"] as? String ?? "")
            let info = b["info"] as? [String: String] ?? [:], unique = b["unique"] as? Bool == true
            background {
                let base = url.deletingPathExtension()
                var n = 2
                while unique && FileManager.default.fileExists(atPath: url.path) { url = URL(fileURLWithPath: base.path + "-\(n).jpg"); n += 1 }
                try PhotoInfo.tag(d, info: info).write(to: url); return url.path
            }
        case "reveal":
            NSWorkspace.shared.activateFileViewerSelecting((b["paths"] as? [String] ?? []).map { URL(fileURLWithPath: $0) }); reply(true, nil)
        case "version": reply(Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "", nil)
        case "latest":
            if headless { return reply(nil, "offline") }
            URLSession.shared.dataTask(with: URL(string: "https://api.github.com/repos/kanishk-gangwar/Frames/releases/latest")!) { data, res, e in
                let text = (res as? HTTPURLResponse)?.statusCode == 200 ? data.flatMap { String(data: $0, encoding: .utf8) } : nil
                DispatchQueue.main.async { reply(text, text == nil ? e?.localizedDescription ?? "GitHub did not answer" : nil) }
            }.resume()
        case "link":
            guard let u = b["url"] as? String, u.hasPrefix("https://github.com/kanishk-gangwar/Frames/releases/"), let url = URL(string: u) else { return reply(nil, "That is not a Frames page") }
            NSWorkspace.shared.open(url); reply(true, nil)
        default: reply(nil, "unknown op \(op)")
        }
    }
}

let app = NSApplication.shared, delegate = App()
app.delegate = delegate
app.setActivationPolicy(delegate.headless ? .accessory : .regular)
let menu = NSMenu()
func add(_ title: String, _ items: [(String, Selector, String)]) {
    let i = NSMenuItem(), m = NSMenu(title: title); i.submenu = m; menu.addItem(i)
    for (t, s, k) in items { m.addItem(withTitle: t, action: s, keyEquivalent: k) }
}
add("LightCraft Frames", [("Hide", #selector(NSApplication.hide(_:)), "h"), ("Quit LightCraft Frames", #selector(NSApplication.terminate(_:)), "q")])
add("Edit", [("Undo", Selector(("undo:")), "z"), ("Cut", #selector(NSText.cut(_:)), "x"), ("Copy", #selector(NSText.copy(_:)), "c"), ("Paste", #selector(NSText.paste(_:)), "v"), ("Select All", #selector(NSText.selectAll(_:)), "a")])
add("Window", [("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), ("Close", #selector(NSWindow.performClose(_:)), "w")])
app.mainMenu = menu
app.run()
