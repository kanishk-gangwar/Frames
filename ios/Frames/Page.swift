import CoreLocation
import ImageIO
import OSLog
import Photos
import PhotosUI
import UniformTypeIdentifiers
import WebKit

private let log = Logger(subsystem: "Frames", category: "page")

struct Failure: LocalizedError {
    let errorDescription: String?
    init(_ text: String) { errorDescription = text }
}

/// Serves the bundled page and photos under one origin, so the canvas stays exportable.
final class Files: NSObject, WKURLSchemeHandler {
    private var live = Set<ObjectIdentifier>()
    private let types = ["html": "text/html", "js": "text/javascript", "css": "text/css", "ttf": "font/ttf", "otf": "font/otf", "woff2": "font/woff2"]

    func webView(_ w: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return task.didFailWithError(URLError(.badURL)) }
        let id = ObjectIdentifier(task)
        live.insert(id)
        DispatchQueue.global(qos: .userInitiated).async {
            var data: Data?, mime = "image/jpeg"
            if url.path == "/img" {
                let q = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
                let path = q.first { $0.name == "p" }?.value ?? "", size = Int(q.first { $0.name == "max" }?.value ?? "") ?? 0
                data = autoreleasepool { PhotoInfo.jpeg(URL(fileURLWithPath: path), max: size) }
            } else {
                data = Bundle.main.resourceURL.flatMap { try? Data(contentsOf: $0.appendingPathComponent("web" + url.path)) }
                mime = self.types[url.pathExtension] ?? "application/octet-stream"
            }
            DispatchQueue.main.async {
                guard self.live.remove(id) != nil else { return }
                guard let data, let head = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: ["Content-Type": mime + "; charset=utf-8", "Content-Length": "\(data.count)", "Cache-Control": "no-store"]) else {
                    log.error("Could not serve \(url.path)")
                    return task.didFailWithError(URLError(.cannotDecodeContentData))
                }
                task.didReceive(head)
                task.didReceive(data)
                task.didFinish()
            }
        }
    }

    func webView(_ w: WKWebView, stop task: WKURLSchemeTask) { live.remove(ObjectIdentifier(task)) }
}

final class Page: UIViewController, WKNavigationDelegate, WKScriptMessageHandlerWithReply, PHPickerViewControllerDelegate {
    private var web: WKWebView!
    private let files = Files(), geocoder = CLGeocoder()
    private var ready = false, waiting: [URL] = []
    private var picked: (([PHPickerResult]) -> Void)?
    private let state = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("state.json")
    private let start = URL(string: "lcf://app/index.html")!

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        let cfg = WKWebViewConfiguration()
        cfg.setURLSchemeHandler(files, forURLScheme: "lcf")
        cfg.userContentController.addUserScript(WKUserScript(source: "window.IOSHost = true", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        cfg.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "host")
        web = WKWebView(frame: .zero, configuration: cfg)
        web.navigationDelegate = self
        web.isOpaque = false
        web.backgroundColor = .black
        web.scrollView.isScrollEnabled = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        #if DEBUG
        web.isInspectable = true
        #endif
        view.backgroundColor = .black
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: safe.topAnchor), web.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: safe.trailingAnchor), web.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor),
        ])
        web.load(URLRequest(url: start))
    }

    func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
        web.callAsyncJavaScript("await booted", arguments: [:], in: nil, in: .page) { _ in
            self.ready = true
            let files = self.waiting
            self.waiting = []
            if !files.isEmpty { self.share(files) }
        }
    }

    func webViewWebContentProcessDidTerminate(_ w: WKWebView) {
        log.error("The page ran out of memory and was reloaded")
        ready = false
        web.load(URLRequest(url: start))
    }

    /// Photos sent from another app replace the ones on screen.
    func share(_ urls: [URL]) {
        guard ready else { waiting += urls; return }
        DispatchQueue.global(qos: .userInitiated).async {
            let photos = urls.compactMap(PhotoInfo.read)
            DispatchQueue.main.async { self.web.callAsyncJavaScript("startFresh(); await addPhotos(photos)", arguments: ["photos": photos], in: nil, in: .page) }
        }
    }

    func resume(_ left: Date) {
        guard ready else { return }
        web.callAsyncJavaScript("return resumed(away)", arguments: ["away": Date().timeIntervalSince(left)], in: nil, in: .page) { r in
            if case .success(let fresh) = r, fresh as? Bool == true { Inbox.clear(before: left) }
        }
    }

    private func pick(_ limit: Int, then: @escaping ([PHPickerResult]) -> Void) {
        var c = PHPickerConfiguration()
        c.filter = .images
        c.selectionLimit = limit
        c.selection = limit == 1 ? .default : .ordered
        c.preferredAssetRepresentationMode = .current
        let p = PHPickerViewController(configuration: c)
        p.delegate = self
        p.isModalInPresentation = true // a swipe down would leave the page waiting
        picked = then
        present(p, animated: true)
    }

    func picker(_ p: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        p.dismiss(animated: true)
        picked?(results)
        picked = nil
    }

    private func copy(_ r: PHPickerResult) async throws -> URL {
        let item = r.itemProvider, name = item.suggestedName ?? "photo"
        return try await withCheckedThrowingContinuation { done in
            item.loadFileRepresentation(forTypeIdentifier: UTType.image.identifier) { url, error in
                done.resume(with: Result {
                    guard let url else { throw error ?? Failure("That photo could not be opened") }
                    return try Inbox.keep(url, name: name)
                })
            }
        }
    }

    private func logo(_ url: URL) throws -> String {
        let options = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 800] as CFDictionary
        guard let src = CGImageSourceCreateWithURL(url as CFURL, nil), let img = CGImageSourceCreateThumbnailAtIndex(src, 0, options),
              let png = UIImage(cgImage: img).pngData() else { throw Failure("That image could not be opened") }
        return "data:image/png;base64," + png.base64EncodedString()
    }

    /// Saves to Photos and keeps a copy for the share sheet.
    private func save(_ data: String, name: String, info: [String: String]) async throws -> String {
        guard let jpeg = Data(base64Encoded: data) else { throw Failure("The frame came out empty") }
        guard await PHPhotoLibrary.requestAuthorization(for: .addOnly) == .authorized else {
            throw Failure("Allow Frames to add photos in Settings, then export again")
        }
        let file = try Inbox.file(name)
        try PhotoInfo.tag(jpeg, info: info).write(to: file)
        try await PHPhotoLibrary.shared().performChanges {
            PHAssetCreationRequest.forAsset().addResource(with: .photo, fileURL: file, options: nil)
        }
        return file.path
    }

    func userContentController(_ c: WKUserContentController, didReceive msg: WKScriptMessage, replyHandler reply: @escaping (Any?, String?) -> Void) {
        guard let b = msg.body as? [String: Any], let op = b["op"] as? String else { return reply(nil, "bad message") }
        func answer(_ work: @escaping () async throws -> Any) {
            Task {
                do { let v = try await work(); await MainActor.run { reply(v, nil) } }
                catch { log.error("\(op) failed: \(error)"); await MainActor.run { reply(nil, error.localizedDescription) } }
            }
        }
        switch op {
        case "open":
            pick(30) { results in
                if !results.isEmpty { self.web.evaluateJavaScript("toast('Opening photos')") }
                answer {
                    var photos: [[String: Any]] = []
                    for r in results {
                        do { if let p = PhotoInfo.read(try await self.copy(r)) { photos.append(p) } }
                        catch { log.error("Unreadable photo: \(error)") }
                    }
                    if photos.count < results.count && photos.isEmpty { throw Failure("Those photos could not be opened") }
                    return photos
                }
            }
        case "logo":
            pick(1) { results in
                answer { if let r = results.first { return try self.logo(try await self.copy(r)) } else { return NSNull() } }
            }
        case "place":
            guard let g = b["gps"] as? [Double], g.count == 2 else { return reply(NSNull(), nil) }
            geocoder.reverseGeocodeLocation(CLLocation(latitude: g[0], longitude: g[1])) { m, e in
                guard let m = m?.first else { return reply(nil, e?.localizedDescription ?? "No place found") }
                reply([m.locality ?? m.name, m.country].compactMap { $0 }.joined(separator: ", "), nil)
            }
        case "load":
            reply((try? String(contentsOf: state, encoding: .utf8)) ?? "{}", nil)
        case "store":
            do {
                try FileManager.default.createDirectory(at: state.deletingLastPathComponent(), withIntermediateDirectories: true)
                try (b["json"] as? String ?? "{}").write(to: state, atomically: true, encoding: .utf8)
                reply(true, nil)
            } catch { reply(nil, error.localizedDescription) }
        case "saveTo": reply(b["name"] as? String ?? "frame.jpg", nil)
        case "folder": reply("Photos", nil)
        case "write":
            let data = b["data"] as? String ?? "", info = b["info"] as? [String: String] ?? [:]
            let name = ((b["path"] as? String ?? "frame.jpg") as NSString).lastPathComponent
            answer { try await self.save(data, name: name, info: info) }
        case "reveal":
            let urls = (b["paths"] as? [String] ?? []).map { URL(fileURLWithPath: $0) }
            let sheet = UIActivityViewController(activityItems: urls, applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = view
            present(sheet, animated: true)
            reply(true, nil)
        case "version": reply(Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "", nil)
        case "latest":
            answer {
                let (data, res) = try await URLSession.shared.data(from: URL(string: "https://api.github.com/repos/kanishk-gangwar/Frames/releases/latest")!)
                guard (res as? HTTPURLResponse)?.statusCode == 200, let text = String(data: data, encoding: .utf8) else { throw Failure("GitHub did not answer") }
                return text
            }
        case "link":
            guard let u = b["url"] as? String, u.hasPrefix("https://github.com/kanishk-gangwar/Frames/releases/"), let url = URL(string: u) else { return reply(nil, "That is not a Frames page") }
            UIApplication.shared.open(url); reply(true, nil)
        default: reply(nil, "Unknown call \(op)")
        }
    }
}
