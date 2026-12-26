import UIKit

@main
final class App: UIResponder, UIApplicationDelegate {
    func application(_ a: UIApplication, configurationForConnecting s: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let c = UISceneConfiguration(name: nil, sessionRole: s.role)
        c.delegateClass = Scene.self
        return c
    }
}

final class Scene: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private let page = Page()
    private var leftAt: Date?

    func scene(_ scene: UIScene, willConnectTo s: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        Inbox.clear(before: Date())
        let w = UIWindow(windowScene: scene)
        w.overrideUserInterfaceStyle = .dark
        w.rootViewController = page
        w.makeKeyAndVisible()
        window = w
        receive(options.urlContexts)
    }

    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
        leftAt = nil // the shared photos start their own session, so there is nothing to resume
        receive(contexts)
    }

    func sceneDidEnterBackground(_ scene: UIScene) { leftAt = Date() }

    func sceneDidBecomeActive(_ scene: UIScene) {
        guard let left = leftAt else { return }
        leftAt = nil
        page.resume(left)
    }

    private func receive(_ contexts: Set<UIOpenURLContext>) {
        let files = contexts.map(\.url).filter(\.isFileURL).compactMap { url -> URL? in
            let scoped = url.startAccessingSecurityScopedResource()
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            return try? Inbox.keep(url, name: url.deletingPathExtension().lastPathComponent)
        }
        if !files.isEmpty { page.share(files) }
    }
}

/// Private copies of picked photos and finished exports. They last for one session.
enum Inbox {
    private static let root = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("photos")

    static func file(_ name: String) throws -> URL {
        let dir = root.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent(name.replacingOccurrences(of: "/", with: "-"))
    }

    static func keep(_ url: URL, name: String) throws -> URL {
        let to = try file(name + "." + url.pathExtension)
        try FileManager.default.copyItem(at: url, to: to)
        return to
    }

    static func clear(before date: Date) {
        let dirs = (try? FileManager.default.contentsOfDirectory(at: root, includingPropertiesForKeys: [.creationDateKey])) ?? []
        for d in dirs where ((try? d.resourceValues(forKeys: [.creationDateKey]))?.creationDate ?? .distantPast) < date {
            try? FileManager.default.removeItem(at: d)
        }
    }
}
