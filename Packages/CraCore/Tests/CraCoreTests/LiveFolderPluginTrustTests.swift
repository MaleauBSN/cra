import CraCore
import Foundation
import Testing

/// What the user agreed to when they added a plugin, what has changed since, and what it asked for.
struct LiveFolderPluginTrustTests {
    private let now = Date(timeIntervalSince1970: 1_798_000_000)

    private func manifest(_ version: String = "1", origins: [String] = [], setting: String? = nil) throws -> LiveFolderPluginManifest {
        let asks = setting.map { #","sessionSetting":"\#($0)""# } ?? ""
        let sites = origins.map { "\"\($0)\"" }.joined(separator: ",")
        return try JSONDecoder().decode(LiveFolderPluginManifest.self, from: Data(
            #"{"id":"test.plugin","name":"Test","version":"\#(version)","apiVersion":1,"entry":"main.js","sessionOrigins":[\#(sites)]\#(asks)}"#.utf8))
    }

    @Test func aPluginRunsOnlyAsItWasWhenTheUserAgreed() throws {
        var approvals = LiveFolderPluginApprovals()
        #expect(approvals.standing("test.plugin", fingerprint: "a") == .unknown)
        approvals.approve(try manifest(), fingerprint: "a", at: now)
        #expect(approvals.standing("test.plugin", fingerprint: "a") == .approved)
        #expect(approvals.standing("test.plugin", fingerprint: "b") == .changed)
        #expect(approvals.standing("other.plugin", fingerprint: "a") == .unknown)
        approvals.approve(try manifest("2"), fingerprint: "b", at: now)
        #expect(approvals.standing("test.plugin", fingerprint: "b") == .approved)
        #expect(approvals.standing("test.plugin", fingerprint: "a") == .changed)
        approvals.forget("test.plugin")
        #expect(approvals.standing("test.plugin", fingerprint: "b") == .unknown)
    }

    @Test func approvalsAreReadBack() throws {
        var approvals = LiveFolderPluginApprovals()
        approvals.approve(try manifest("1.2", origins: ["https://a.test"], setting: "server"), fingerprint: "a", at: now)
        #expect(try JSONDecoder().decode(LiveFolderPluginApprovals.self, from: JSONEncoder().encode(approvals)) == approvals)
        #expect(approvals.plugins["test.plugin"]?.version == "1.2")
    }

    /// The content the user agrees to is what Cra runs: the manifest and the script. Moving a byte from one to the
    /// other is a change too.
    @Test func aPackagesContentCoversItsManifestAndItsScript() throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: root) }
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        let text = #"{"id":"test.plugin","name":"Test","version":"1","apiVersion":1,"entry":"main.js","sessionOrigins":[]}"#
        func content(_ manifest: String, _ script: String) throws -> Data {
            try Data(manifest.utf8).write(to: root.appendingPathComponent("manifest.json"))
            try Data(script.utf8).write(to: root.appendingPathComponent("main.js"))
            return try LiveFolderPluginPackage(directory: root).reviewedContent
        }
        let first = try content(text, "return {};")
        #expect(try content(text, "return {};") == first)
        #expect(try content(text, "return { };") != first)
        #expect(try content(text.replacingOccurrences(of: #""version":"1""#, with: #""version":"2""#), "return {};") != first)
        #expect(try content(text + " ", "return {};") != content(text, " return {};"))
    }

    @Test func anUpdateSaysWhichSitesItAdds() throws {
        let old = LiveFolderPluginApproval(try manifest("1", origins: ["https://a.test", "https://b.test"]), fingerprint: "a", at: now)
        let change = LiveFolderPluginAccessChange(from: old, to: try manifest("2", origins: ["https://A.test:443/", "https://c.test"], setting: "server"))
        #expect(change.added == ["https://c.test"])
        #expect(change.removed == ["https://b.test"])
        #expect(change.nowAsksAddress)
        #expect(change.widens)
        let same = LiveFolderPluginAccessChange(from: old, to: try manifest("2", origins: ["https://a.test"]))
        #expect(same.added.isEmpty && same.removed == ["https://b.test"] && !same.nowAsksAddress && !same.widens)
    }

    /// The folders made before an update get the sites the user just agreed to and lose the ones the plugin gave up.
    /// The address a folder was made with stays its own.
    @Test func foldersFollowAnUpdateTheUserAgreedTo() throws {
        var folder = LiveFolderPluginConfiguration(id: "test.plugin", settings: ["server": "https://mine.test/app"], filters: [],
                                                   sessionOrigins: ["https://a.test", "https://b.test", "https://mine.test"])
        let next = try manifest("2", origins: ["https://a.test", "https://c.test"], setting: "server")
        folder.adoptOrigins(of: next, replacing: ["https://a.test", "https://b.test"])
        #expect(folder.sessionOrigins == ["https://a.test", "https://c.test", "https://mine.test"])

        // The folder's own address was also one of the plugin's sites: it stays when the plugin gives it up.
        var own = LiveFolderPluginConfiguration(id: "test.plugin", settings: ["server": "https://b.test:443/app"], filters: [],
                                                sessionOrigins: ["https://a.test", "https://b.test"])
        own.adoptOrigins(of: next, replacing: ["https://a.test", "https://b.test"])
        #expect(own.sessionOrigins == ["https://a.test", "https://c.test", "https://b.test"])
    }

    @Test func activityCountsAWeekAndKeepsOnlyTheSite() throws {
        let day: TimeInterval = 86_400
        var activity = LiveFolderPluginActivity()
        activity.record("test.plugin", url: "https://a.test/private?token=1", at: now - 8 * day)
        #expect(activity.requests("test.plugin", site: "https://a.test", now: now) == 0)
        #expect(activity.lastRequest("test.plugin", site: "https://a.test") == now - 8 * day)
        activity.record("test.plugin", url: "https://A.test:443/x", at: now - 6 * day)
        activity.record("test.plugin", url: "https://a.test/y", at: now)
        activity.record("test.plugin", url: "http://a.test/y", at: now)
        activity.record("test.plugin", url: "not an address", at: now)
        #expect(activity.requests("test.plugin", site: "https://a.test", now: now) == 2)
        #expect(activity.requests("test.plugin", site: "http://a.test", now: now) == 1)
        #expect(activity.lastRequest("test.plugin", site: "https://a.test") == now)
        #expect(activity.requests("test.plugin", site: "https://a.test", now: now + 7 * day) == 0)
        let saved = try JSONEncoder().encode(activity)
        #expect(!String(decoding: saved, as: UTF8.self).contains("token"))
        #expect(!String(decoding: saved, as: UTF8.self).contains("private"))
        #expect(try JSONDecoder().decode(LiveFolderPluginActivity.self, from: saved) == activity)
        activity.forget("test.plugin")
        #expect(activity == LiveFolderPluginActivity())
    }

    @Test func theAccessListHoldsEverySiteAPluginMayReadOrHasRead() throws {
        var activity = LiveFolderPluginActivity()
        activity.record("test.plugin", url: "https://mine.test/x", at: now)
        activity.record("test.plugin", url: "https://gone.test/x", at: now - 60)
        activity.record("other.plugin", url: "https://other.test/x", at: now)
        let folder = LiveFolderPluginConfiguration(id: "test.plugin", settings: [:], filters: [], sessionOrigins: ["https://a.test/", "https://mine.test"])
        let other = LiveFolderPluginConfiguration(id: "other.plugin", settings: [:], filters: [], sessionOrigins: ["https://other.test"])
        let rows = LiveFolderPluginAccess.rows(try manifest(origins: ["https://b.test", "https://a.test"]), bundled: false,
                                               folders: [folder, other], activity: activity, now: now)
        #expect(rows.map(\.site) == ["https://mine.test", "https://gone.test", "https://a.test", "https://b.test"])
        #expect(rows.map(\.allowed) == [true, false, true, true])
        #expect(rows.map(\.requests) == [1, 1, 0, 0])
        #expect(rows[0].last == now && rows[2].last == nil)
    }
}
