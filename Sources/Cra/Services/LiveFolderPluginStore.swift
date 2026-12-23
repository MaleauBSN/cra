import AppKit
import CraEngine
import CryptoKit
import Observation

@MainActor
@Observable
final class LiveFolderPluginStore {
    private(set) var entries: [String: Entry] = [:]

    private(set) var packages: [LiveFolderPluginPackage] = []

    private(set) var failures: [String] = []

    private(set) var loaded = false

    private(set) var reloading = false

    private(set) var disabled: Set<String>

    @ObservationIgnored private let disabledFile = JSONStore<[String]>("disabled-live-folder-plugins.json")

    /// Installed plugins that don't run until the user allows them: changed on disk since they were agreed to, or put in
    /// the plugins folder by hand.
    private(set) var held: [String: LiveFolderPluginApprovals.Standing] = [:]

    private(set) var activity: LiveFolderPluginActivity

    /// Nil until the first load of a data folder from before approvals: the plugins there were each agreed to when added.
    @ObservationIgnored private var approvals: LiveFolderPluginApprovals?

    @ObservationIgnored private let approvalsFile = JSONStore<LiveFolderPluginApprovals>("live-folder-plugin-approvals.json")

    @ObservationIgnored private let activityFile = JSONStore<LiveFolderPluginActivity>("live-folder-plugin-activity.json")

    private init() {
        disabled = Set(disabledFile.load(or: { [] }))
        activity = activityFile.load(or: { LiveFolderPluginActivity() })
        // A file that can't be read agrees to nothing: every installed plugin asks again.
        approvals = FileManager.default.fileExists(atPath: approvalsFile.url.path) ? approvalsFile.load(or: { LiveFolderPluginApprovals() }) : nil
    }

    @ObservationIgnored private var reloadTask: Task<Void, Never>?

    @ObservationIgnored private var reloadAgain = false
}

extension LiveFolderPluginStore {
    struct Entry {
        let package: LiveFolderPluginPackage
        let presentation: LiveFolderPluginPresentation
        let icon: NSImage
    }

    static let shared = LiveFolderPluginStore()

    func isEnabled(_ id: String) -> Bool { !disabled.contains(id) }

    func isBundled(_ package: LiveFolderPluginPackage) -> Bool {
        package.isInside(Bundle.main.resourceURL!)
    }

    /// The sites `configuration`'s folder may be read from with the user's session.
    func origins(_ configuration: LiveFolderPluginConfiguration, _ package: LiveFolderPluginPackage) throws -> [LiveFolderSessionOrigin] {
        try configuration.allowedOrigins(package.manifest, bundled: isBundled(package)).map { try LiveFolderSessionOrigin($0) }
    }

    func setEnabled(_ enabled: Bool, id: String) async {
        if enabled { disabled.remove(id) } else { disabled.insert(id) }
        disabledFile.saveNow(disabled.sorted())
        await reload()
        await LiveFolderManager.shared.migrateFolders()
        LiveFolderManager.shared.refreshStale()
    }

    /// The installed plugin a package would replace. A bundled one can't be.
    func installed(_ id: String) throws -> LiveFolderPluginPackage? {
        let package = packages.first { $0.manifest.id == id }
        if let package, isBundled(package) {
            throw LiveFolderPluginError.invalidManifest("A plugin with this ID is already installed")
        }
        return package
    }

    /// How `package` differs from what the user last agreed to; nil for a plugin they never agreed to.
    func accessChange(to package: LiveFolderPluginPackage) -> LiveFolderPluginAccessChange? {
        approvals?.plugins[package.manifest.id].map { LiveFolderPluginAccessChange(from: $0, to: package.manifest) }
    }

    /// The installed plugins that are on but wait for the user, by name.
    var waiting: [String] {
        packages.filter { held[$0.manifest.id] != nil && isEnabled($0.manifest.id) }.map(\.manifest.name).sorted()
    }

    /// The user agreed to this very package: it runs from now on, and its folders may ask the sites it lists.
    func allow(_ package: LiveFolderPluginPackage) async {
        let before = approvals?.plugins[package.manifest.id]?.sessionOrigins ?? []
        agree(to: package)
        await reload()
        followed(package.manifest, before: before)
    }

    private func agree(to package: LiveFolderPluginPackage) {
        var agreed = approvals ?? LiveFolderPluginApprovals()
        agreed.approve(package.manifest, fingerprint: package.fingerprint, at: Date())
        approvals = agreed
        approvalsFile.saveNow(agreed)
    }

    /// `package` may have changed on disk again since the user read about it: its folders only follow what now runs.
    private func followed(_ manifest: LiveFolderPluginManifest, before: [String]) {
        guard held[manifest.id] == nil, entries[manifest.id]?.package.manifest == manifest else { return }
        LiveFolderManager.shared.adoptOrigins(of: manifest, replacing: before)
    }

    /// Adds a package the user agreed to, or puts it in place of the installed one with its ID.
    func install(_ directory: URL) async throws {
        let package = try LiveFolderPluginPackage(directory: directory)
        let replaced = try installed(package.manifest.id)
        guard !package.manifest.needsBundledPackage else {
            throw LiveFolderPluginError.invalidManifest("Legacy migration metadata and POST requests are reserved for bundled plugins")
        }
        let data = try await invoke(package, method: "describe", input: Data("{}".utf8), origins: [], profile: nil)
        let presentation = try JSONDecoder().decode(LiveFolderPluginPresentation.self, from: data)
        try presentation.validate()
        guard NSImage(contentsOf: try package.resource(presentation.icon)) != nil else {
            throw LiveFolderPluginError.invalidManifest("Invalid plugin icon")
        }
        try FileManager.default.createDirectory(at: Self.directory, withIntermediateDirectories: true)
        let staging = Self.directory.appendingPathComponent(".install-" + UUID().uuidString, isDirectory: true)
        defer { try? FileManager.default.removeItem(at: staging) }
        try FileManager.default.copyItem(at: directory, to: staging)
        let place = replaced?.directory ?? Self.directory.appendingPathComponent(package.manifest.id, isDirectory: true)
        if FileManager.default.fileExists(atPath: place.path) {
            _ = try FileManager.default.replaceItemAt(place, withItemAt: staging)
        } else {
            try FileManager.default.moveItem(at: staging, to: place)
        }
        await allow(package)
    }

    func remove(_ package: LiveFolderPluginPackage) async throws {
        guard !isBundled(package), package.directory.deletingLastPathComponent() == Self.directory.resolvingSymlinksInPath().standardizedFileURL else {
            throw LiveFolderPluginError.invalidManifest("Only installed user plugins can be removed")
        }
        try FileManager.default.trashItem(at: package.directory, resultingItemURL: nil)
        if var agreed = approvals {
            agreed.forget(package.manifest.id)
            approvals = agreed
            approvalsFile.saveNow(agreed)
        }
        activity.forget(package.manifest.id)
        activityFile.saveNow(activity)
        await reload()
    }

    static var directory: URL { AppPaths.supportDir.appendingPathComponent("LiveFolderPlugins", isDirectory: true) }

    func entry(for live: LiveFolderData) -> Entry? {
        if let id = live.plugin?.id { return entries[id] }
        return entries.values.first { $0.package.manifest.legacySource == live.source.rawValue }
    }

    func entry(forCommand id: String) -> Entry? {
        entries.values.first { isEnabled($0.package.manifest.id) && Self.commandID($0) == id }
    }

    static func commandID(_ entry: Entry) -> String {
        entry.package.manifest.legacyCommand ?? "liveFolderPlugin:" + entry.package.manifest.id
    }

    private static var executable: URL {
        Bundle.main.executableURL!.deletingLastPathComponent().appendingPathComponent("CraPluginHost")
    }

    /// Reads both plugin folders again. A call while one runs waits for a second pass that starts
    /// after it, so an install or a toggle never returns before its plugin is (or isn't) loaded.
    func reload() async {
        if let running = reloadTask {
            reloadAgain = true
            await running.value
            return
        }
        let task = Task { @MainActor in
            reloading = true
            repeat {
                reloadAgain = false
                await loadPackages()
            } while reloadAgain
            reloading = false
        }
        reloadTask = task
        await task.value
        reloadTask = nil
    }

    private func loadPackages() async {
        let builtin = Bundle.main.resourceURL!.appendingPathComponent("live-folder-plugins", isDirectory: true)
        let userDir = Self.directory
        let scanned: (packages: [LiveFolderPluginPackage], errors: [String]) = await Task.detached(priority: .utility) {
            var directories: [URL] = []
            var errors: [String] = []
            for root in [builtin, userDir] {
                do {
                    guard FileManager.default.fileExists(atPath: root.path) else { continue }
                    directories += try FileManager.default.contentsOfDirectory(at: root,
                        includingPropertiesForKeys: [.isDirectoryKey], options: [.skipsHiddenFiles])
                        .filter { try $0.resourceValues(forKeys: [.isDirectoryKey]).isDirectory == true }
                        .sorted { $0.lastPathComponent < $1.lastPathComponent }
                } catch { errors.append(error.localizedDescription) }
            }
            let catalog = LiveFolderPluginCatalog(directories: directories)
            errors += catalog.failures.map { "\($0.directory.lastPathComponent): \($0.message)" }
            return (catalog.packages, errors)
        }.value
        packages = scanned.packages
        let installed = scanned.packages.filter { !$0.isInside(builtin) }
        if approvals == nil {
            var agreed = LiveFolderPluginApprovals()
            for package in installed { agreed.approve(package.manifest, fingerprint: package.fingerprint, at: Date()) }
            approvals = agreed
            approvalsFile.saveNow(agreed)
        }
        var waits: [String: LiveFolderPluginApprovals.Standing] = [:]
        for package in installed {
            let standing = approvals?.standing(package.manifest.id, fingerprint: package.fingerprint) ?? .unknown
            if standing != .approved { waits[package.manifest.id] = standing }
        }
        held = waits
        var errors = scanned.errors
        var loadedEntries: [String: Entry] = [:]
        for package in scanned.packages {
            do {
                if !package.isInside(builtin), package.manifest.needsBundledPackage {
                    throw LiveFolderPluginError.invalidManifest("Legacy migration metadata and POST requests are reserved for bundled plugins")
                }
                guard isEnabled(package.manifest.id), waits[package.manifest.id] == nil else { continue }
                let data = try await invoke(package, method: "describe", input: Data("{}".utf8), origins: [], profile: nil)
                let presentation = try JSONDecoder().decode(LiveFolderPluginPresentation.self, from: data)
                try presentation.validate()
                let iconURL = try package.resource(presentation.icon)
                guard let icon = NSImage(contentsOf: iconURL) else {
                    throw LiveFolderPluginError.invalidManifest("Invalid plugin icon")
                }
                icon.isTemplate = true
                loadedEntries[package.manifest.id] = Entry(package: package, presentation: presentation, icon: icon)
            } catch { errors.append("\(package.manifest.id): \(error.localizedDescription)") }
        }
        entries = loadedEntries
        KeyBindingRegistry.shared.setPluginActions(loadedEntries.values.sorted { $0.package.manifest.name < $1.package.manifest.name }.map { entry in
            let manifest = entry.package.manifest
            return KeyAction(id: Self.commandID(entry), name: manifest.command?.title ?? L10n.tr("Add \(manifest.name) Live Folder"),
                             section: .file, shortcuts: [], triggers: manifest.command?.triggers ?? [manifest.name])
        })
        failures = errors
        loaded = true
    }

    func invoke(_ package: LiveFolderPluginPackage, method: String, input: Data,
                origins: [LiveFolderSessionOrigin], profile: String?,
                isCurrent: @escaping @MainActor @Sendable () -> Bool = { true }) async throws -> Data {
        let executable = Self.executable
        let id = package.manifest.id
        let posts = isBundled(package) ? package.manifest.sessionPosts ?? [] : []
        // The helper's pipe and each session request block their thread until the answer comes (up
        // to the 30 s deadline): a queue of their own, not Swift's cooperative pool, which has a
        // thread per core and stalls every other task in Cra while they are all waiting.
        return try await withCheckedThrowingContinuation { continuation in
            Self.queue.async {
                continuation.resume(with: Result {
                    try LiveFolderPluginProcess.invoke(executable: executable, script: package.script, method: method,
                        input: input, origins: origins, posts: posts) { request in
                            try Self.fetch(request, origins: origins, profile: profile, pluginID: id, isCurrent: isCurrent)
                        }
                })
            }
        }
    }

    private func noteRequest(_ id: String, url: String) {
        activity.record(id, url: url, at: Date())
        activityFile.saveWithin(30, activity)
    }

    func flush() { activityFile.flush() }

    nonisolated private static let queue = DispatchQueue(label: "cra.live-folder-plugins", qos: .utility, attributes: .concurrent)

    /// CRA_LIVE_FOLDER_DEBUG=1 writes every session response a plugin gets to <data dir>/live-folder-debug/.
    nonisolated private static let debug = ProcessInfo.processInfo.environment["CRA_LIVE_FOLDER_DEBUG"] == "1"

    nonisolated private static func dump(_ method: String, _ request: String, _ response: LiveFolderPluginResponse, pluginID: String) {
        let dir = AppPaths.file("live-folder-debug")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let text = "\(method) \(request)\nstatus \(response.status)\nfinal \(response.url)\n\n\(response.body)"
        let file = dir.appendingPathComponent("\(pluginID)-\(Int(Date().timeIntervalSince1970 * 1000)).txt")
        try? text.write(to: file, atomically: true, encoding: .utf8)
        try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
    }

    nonisolated private static func fetch(_ request: LiveFolderPluginRequest,
                                          origins: [LiveFolderSessionOrigin], profile: String?, pluginID: String,
                                          isCurrent: @escaping @MainActor @Sendable () -> Bool) throws -> LiveFolderPluginResponse {
        var address = request.url
        for _ in 0..<10 {
            guard let url = URL(string: address), origins.contains(where: { $0.permits(url) }) else {
                return LiveFolderPluginResponse(status: 401, url: request.url, body: "")
            }
            let pending = PluginSessionResponse()
            let target = address
            DispatchQueue.main.async {
                guard isCurrent(), LiveFolderPluginStore.shared.isEnabled(pluginID), LiveFolderPluginStore.shared.held[pluginID] == nil,
                      LiveFolderPluginStore.shared.packages.contains(where: { $0.manifest.id == pluginID }) else {
                    pending.resolve(LiveFolderPluginResponse(status: 0, url: target, body: ""))
                    return
                }
                LiveFolderPluginStore.shared.noteRequest(pluginID, url: target)
                let answer: (Int, String, String, String) -> Void = { status, finalURL, _, body in
                    pending.resolve(LiveFolderPluginResponse(status: status, url: finalURL, body: body))
                }
                if let json = request.json {
                    CraEngineRuntime.postPluginURL(target, json: json, headers: request.headers, profilePath: profile, completion: answer)
                } else {
                    CraEngineRuntime.fetchPluginURL(target, headers: request.headers, profilePath: profile, completion: answer)
                }
            }
            let response = try pending.wait()
            if debug { dump(request.json == nil ? "GET" : "POST", target, response, pluginID: pluginID) }
            if (300..<400).contains(response.status) {
                // What was posted never follows a redirect to an address the manifest didn't name.
                if request.json != nil { return LiveFolderPluginResponse(status: 401, url: request.url, body: "") }
                address = response.url
                continue
            }
            return response
        }
        throw LiveFolderPluginError.executionFailed("Too many session redirects")
    }
}

extension LiveFolderPluginPackage {
    /// Names exactly this manifest and script.
    var fingerprint: String { WrittenFile.checksum(SHA256.hash(data: reviewedContent)) }
}

private final class PluginSessionResponse: @unchecked Sendable {
    private let lock = NSLock()
    private let ready = DispatchSemaphore(value: 0)
    private var response: LiveFolderPluginResponse?

    func resolve(_ value: LiveFolderPluginResponse) {
        lock.lock()
        response = value
        lock.unlock()
        ready.signal()
    }

    func wait() throws -> LiveFolderPluginResponse {
        guard ready.wait(timeout: .now() + 40) == .success else {
            throw LiveFolderPluginError.executionFailed("Session request timed out")
        }
        lock.lock()
        defer { lock.unlock() }
        guard let response else { throw LiveFolderPluginError.executionFailed("Missing session response") }
        return response
    }
}
