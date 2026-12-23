import Foundation

/// What the user agreed to when they added, updated or allowed an installed plugin.
public struct LiveFolderPluginApproval: Codable, Equatable, Sendable {
    /// The digest of the package's `reviewedContent`, made by the app.
    public var fingerprint: String
    public var version: String
    public var sessionOrigins: [String]
    public var sessionSetting: String?
    public var date: Date

    public init(_ manifest: LiveFolderPluginManifest, fingerprint: String, at date: Date) {
        self.fingerprint = fingerprint
        version = manifest.version
        sessionOrigins = manifest.sessionOrigins
        sessionSetting = manifest.sessionSetting
        self.date = date
    }
}

/// Installed plugins run only as they were when the user last agreed to them: one whose files changed on disk since,
/// or that was put in the plugins folder by hand, waits until the user allows it. It notices a change, it doesn't stop
/// a program that can write to Cra's data folder, which could write here as well.
public struct LiveFolderPluginApprovals: Codable, Equatable, Sendable {
    public enum Standing: String, Equatable, Sendable {
        case approved, changed, unknown
    }

    public private(set) var plugins: [String: LiveFolderPluginApproval] = [:]

    public init() {}

    public func standing(_ id: String, fingerprint: String) -> Standing {
        guard let approval = plugins[id] else { return .unknown }
        return approval.fingerprint == fingerprint ? .approved : .changed
    }

    public mutating func approve(_ manifest: LiveFolderPluginManifest, fingerprint: String, at date: Date) {
        plugins[manifest.id] = LiveFolderPluginApproval(manifest, fingerprint: fingerprint, at: date)
    }

    public mutating func forget(_ id: String) { plugins[id] = nil }
}

/// How a plugin's new version differs, in the sites it may read signed in as the user.
public struct LiveFolderPluginAccessChange: Equatable, Sendable {
    public let added: [String]
    public let removed: [String]
    /// It asks for an address when a folder is added, and didn't before.
    public let nowAsksAddress: Bool

    public init(from old: LiveFolderPluginApproval, to new: LiveFolderPluginManifest) {
        let before = old.sessionOrigins.map(LiveFolderSessionOrigin.site), after = new.sessionOrigins.map(LiveFolderSessionOrigin.site)
        added = after.filter { !before.contains($0) }
        removed = before.filter { !after.contains($0) }
        nowAsksAddress = new.sessionSetting != nil && old.sessionSetting == nil
    }

    public var widens: Bool { !added.isEmpty || nowAsksAddress }
}

extension LiveFolderSessionOrigin {
    /// "https://example.test", or with its port when that isn't the scheme's own.
    public var site: String { "\(scheme)://\(host)" + (port == (scheme == "https" ? 443 : 80) ? "" : ":\(port)") }

    /// The site of an origin as a manifest or a folder writes it, one spelling each; an unreadable one as it is.
    static func site(_ origin: String) -> String { (try? LiveFolderSessionOrigin(origin))?.site ?? origin }

    /// The site of any page's address.
    static func site(ofPage address: String) -> String? {
        guard var url = URLComponents(string: address) else { return nil }
        url.percentEncodedPath = ""
        url.percentEncodedQuery = nil
        url.percentEncodedFragment = nil
        return url.string.flatMap { try? LiveFolderSessionOrigin($0) }?.site
    }
}

extension LiveFolderPluginConfiguration {
    /// Follows a version the user just agreed to: its sites in place of the ones they had agreed to before. What the
    /// folder has besides, the address it was made with, stays, even when the plugin had listed that site too.
    public mutating func adoptOrigins(of manifest: LiveFolderPluginManifest, replacing old: [String]) {
        let dropped = Set(old.map(LiveFolderSessionOrigin.site)), next = Set(manifest.sessionOrigins.map(LiveFolderSessionOrigin.site))
        let address = manifest.sessionSetting.flatMap { settings[$0] }.flatMap(LiveFolderSessionOrigin.site(ofPage:))
        sessionOrigins = manifest.sessionOrigins + sessionOrigins.filter {
            let site = LiveFolderSessionOrigin.site($0)
            return !next.contains(site) && (!dropped.contains(site) || site == address)
        }
    }
}

/// How often each plugin asked each site, for Settings ▸ Extensions ▸ Plugin Access. Only the site is kept, never the
/// page's address, and counts go after a week.
public struct LiveFolderPluginActivity: Codable, Equatable, Sendable {
    struct Site: Codable, Equatable, Sendable {
        var last: Date
        /// Requests by day since 1970 (UTC).
        var days: [Int: Int]
    }

    private var plugins: [String: [String: Site]] = [:]

    public init() {}

    private static let kept = 7

    private static func day(_ date: Date) -> Int { Int((date.timeIntervalSince1970 / 86_400).rounded(.down)) }

    public mutating func record(_ plugin: String, url: String, at date: Date) {
        guard let name = LiveFolderSessionOrigin.site(ofPage: url) else { return }
        let today = Self.day(date)
        var site = plugins[plugin]?[name] ?? Site(last: date, days: [:])
        site.last = max(site.last, date)
        site.days = site.days.filter { $0.key > today - Self.kept }
        site.days[today, default: 0] += 1
        plugins[plugin, default: [:]][name] = site
    }

    public func requests(_ plugin: String, site: String, now: Date) -> Int {
        let today = Self.day(now)
        return plugins[plugin]?[site]?.days.reduce(0) { $1.key > today - Self.kept ? $0 + $1.value : $0 } ?? 0
    }

    public func lastRequest(_ plugin: String, site: String) -> Date? { plugins[plugin]?[site]?.last }

    public func sites(_ plugin: String) -> [String] { plugins[plugin].map { Array($0.keys) } ?? [] }

    public mutating func forget(_ plugin: String) { plugins[plugin] = nil }
}

/// A plugin's lines in Settings ▸ Extensions ▸ Plugin Access.
public enum LiveFolderPluginAccess {
    public struct Row: Equatable, Sendable {
        public let site: String
        /// False for a site it asked before and may not any more.
        public let allowed: Bool
        public let last: Date?
        /// In the last seven days.
        public let requests: Int
    }

    /// Every site the plugin lists, one of its folders was given or it asked before; the latest asked first, then by name.
    public static func rows(_ manifest: LiveFolderPluginManifest, bundled: Bool, folders: [LiveFolderPluginConfiguration],
                            activity: LiveFolderPluginActivity, now: Date) -> [Row] {
        let granted = folders.filter { $0.id == manifest.id }.flatMap { $0.allowedOrigins(manifest, bundled: bundled) }
        let allowed = Set((manifest.sessionOrigins + granted).map(LiveFolderSessionOrigin.site))
        return allowed.union(activity.sites(manifest.id)).map { site in
            Row(site: site, allowed: allowed.contains(site), last: activity.lastRequest(manifest.id, site: site),
                requests: activity.requests(manifest.id, site: site, now: now))
        }.sorted { a, b in
            let first = a.last ?? .distantPast, second = b.last ?? .distantPast
            return first == second ? a.site < b.site : first > second
        }
    }
}
