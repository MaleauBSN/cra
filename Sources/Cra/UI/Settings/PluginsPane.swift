import AppKit
import SwiftUI
import UniformTypeIdentifiers

struct PluginsPane: View {
    @State private var registry = LiveFolderPluginStore.shared
    @State private var error: String?
    @State private var preparing = false
    @State private var showsAccess = false

    var body: some View {
        SettingsCardPane {
            SettingsHeader("Live folder plugins")
            SettingsCard {
                if registry.packages.isEmpty {
                    SettingsCardRow {
                        Text(L10n.tr("No plugins installed.")).font(.system(size: 13)).foregroundStyle(.secondary)
                    } trailing: { EmptyView() }
                }
                ForEach(Array(registry.packages.sorted { $0.manifest.name < $1.manifest.name }.enumerated()), id: \.element.manifest.id) { index, package in
                    if index > 0 { SettingsCardDivider() }
                    SettingsCardRow {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("\(package.manifest.name) \(package.manifest.version)").font(.system(size: 13))
                            Text(status(package)).font(.system(size: 11))
                                .foregroundStyle(registry.held[package.manifest.id] == nil ? AnyShapeStyle(.secondary) : AnyShapeStyle(.orange))
                        }
                    } trailing: {
                        HStack(spacing: 12) {
                            if !registry.isBundled(package) {
                                if registry.held[package.manifest.id] == nil {
                                    Button(L10n.tr("Update…")) { add(updating: package.manifest.id) }
                                } else {
                                    Button(L10n.tr("Review…")) { review(package) }
                                }
                                Button(L10n.tr("Remove…")) { remove(package) }
                            }
                            Toggle(L10n.tr("Enable \(package.manifest.name)"), isOn: Binding(
                                get: { registry.isEnabled(package.manifest.id) },
                                set: { enabled in Task { await registry.setEnabled(enabled, id: package.manifest.id) } }
                            )).labelsHidden().settingsSwitch()
                        }
                    }
                }
            }
            HStack {
                Button(L10n.tr("Add Plugin…")) { add() }
                Button(L10n.tr("Plugin Access…")) { showsAccess = true }
                Spacer()
                if registry.reloading { ProgressView().controlSize(.small) }
                Button(L10n.tr("Reload Plugins")) {
                    Task {
                        await registry.reload()
                        await LiveFolderManager.shared.migrateFolders()
                        LiveFolderManager.shared.refreshStale()
                    }
                }
            }.padding(.top, 7.5)
            SettingsFootnote("Create folders from the sidebar’s Live Folders menu. Disabling or removing a plugin keeps its existing folders and tabs.")
            if let error { SettingsFootnote(error).foregroundStyle(.red) }
            ForEach(Array(registry.failures.enumerated()), id: \.offset) { _, message in
                SettingsFootnote(message).foregroundStyle(.red)
            }
        }
        .disabled(registry.reloading || preparing)
        .sheet(isPresented: $showsAccess) { PluginAccessView() }
        .onReceive(NotificationCenter.default.publisher(for: PluginAccessView.show)) { note in
            if let id = note.object as? String { registry.packages.first { $0.manifest.id == id }.map(review) } else { showsAccess = true }
        }
    }

    private func status(_ package: LiveFolderPluginPackage) -> String {
        switch registry.held[package.manifest.id] {
        case .changed: return L10n.tr("Changed on this Mac. Paused until you allow it.")
        case .unknown: return L10n.tr("Not added through Cra. Paused until you allow it.")
        case .approved, nil: return registry.isBundled(package) ? L10n.tr("Built-in") : L10n.tr("Installed plugin")
        }
    }

    /// Picks a ZIP: a new plugin, or a new version of an installed one (`updating`: only of that one).
    private func add(updating id: String? = nil) {
        guard let window = AppDialog.parentWindow else { return }
        let panel = NSOpenPanel()
        panel.canChooseDirectories = false
        panel.canChooseFiles = true
        panel.allowedContentTypes = [.zip]
        panel.allowsMultipleSelection = false
        panel.prompt = L10n.tr("Choose Plugin")
        panel.message = L10n.tr("Choose a ZIP archive containing a live folder plugin.")
        panel.beginSheetModal(for: window) { response in
            guard response == .OK, let url = panel.url else { return }
            preparing = true
            Task {
                defer { preparing = false }
                do {
                    let archive = try await Task.detached { try LiveFolderPluginArchive(url: url) }.value
                    let package = archive.package
                    if let id, package.manifest.id != id {
                        error = L10n.tr("That archive holds another plugin, “\(package.manifest.name)”.")
                        return
                    }
                    let installed = try registry.installed(package.manifest.id)
                    if let installed, registry.held[package.manifest.id] == nil, installed.reviewedContent == package.reviewedContent {
                        error = L10n.tr("“\(package.manifest.name)” \(package.manifest.version) is already installed.")
                        return
                    }
                    let title = installed.map { L10n.tr("Update “\($0.manifest.name)” from \($0.manifest.version) to \(package.manifest.version)?") }
                        ?? L10n.tr("Add “\(package.manifest.name)”?")
                    AppDialog(title: title, message: permissions(package),
                        actions: [DialogAction(installed == nil ? L10n.tr("Add Plugin") : L10n.tr("Update Plugin")), .cancel]).present(over: window) { result in
                        guard result == .alertFirstButtonReturn else { return }
                        Task {
                            do { try await registry.install(archive.package.directory); error = nil }
                            catch { self.error = error.localizedDescription }
                        }
                    }
                } catch { self.error = error.localizedDescription }
            }
        }
    }

    /// What the user agrees to: what changed since they last did, then every site the plugin may read.
    private func permissions(_ package: LiveFolderPluginPackage) -> String {
        var parts: [String] = []
        if let change = registry.accessChange(to: package) {
            if !change.added.isEmpty { parts.append(L10n.tr("New sites:\n\n\(Self.list(change.added))")) }
            if change.nowAsksAddress { parts.append(L10n.tr("It now also reads the address you enter when you add its folder.")) }
            if !change.removed.isEmpty { parts.append(L10n.tr("Sites it no longer reads:\n\n\(Self.list(change.removed))")) }
            if parts.isEmpty { parts.append(L10n.tr("It asks for no new site.")) }
        }
        var sites = package.manifest.sessionOrigins.map { "• " + $0 }
        if package.manifest.sessionSetting != nil { sites.append(L10n.tr("• The address you enter when you add its folder")) }
        // A plugin reads these sites signed in as you, and can pass what it read from one to
        // another in an address: say so, since that is what the user is trusting it with.
        parts.append(sites.isEmpty
            ? L10n.tr("This plugin doesn’t use your browser session. It can’t read files or reach the network.")
            : L10n.tr("This plugin can load pages from these sites signed in as you, with the profile of the Space its folder is in, and can send what it reads to any of them:\n\n\(sites.joined(separator: "\n"))\n\nOnly add plugins from people you trust."))
        return parts.joined(separator: "\n\n")
    }

    private static func list(_ sites: [String]) -> String { sites.map { "• " + $0 }.joined(separator: "\n") }

    private func review(_ package: LiveFolderPluginPackage) {
        guard let window = AppDialog.parentWindow else { return }
        let intro = registry.held[package.manifest.id] == .changed
            ? L10n.tr("Its files changed on this Mac since you agreed to it, without going through Cra. If you didn’t change them, remove it.")
            : L10n.tr("It was put in Cra’s plugins folder without going through Cra. If you didn’t do that, remove it.")
        AppDialog(title: L10n.tr("Allow “\(package.manifest.name)” \(package.manifest.version)?"), message: intro + "\n\n" + permissions(package),
            actions: [DialogAction(L10n.tr("Allow Plugin")), .cancel], needsClick: true).present(over: window) { response in
            guard response == .alertFirstButtonReturn else { return }
            Task { await registry.allow(package) }
        }
    }

    private func remove(_ package: LiveFolderPluginPackage) {
        guard let window = AppDialog.parentWindow else { return }
        AppDialog(title: L10n.tr("Remove “\(package.manifest.name)”?"),
            message: L10n.tr("The plugin will move to the Trash. Its existing folders and tabs will stay in the sidebar."),
            actions: [DialogAction(L10n.tr("Remove Plugin"), role: .destructive), .cancel]).present(over: window) { response in
            guard response == .alertFirstButtonReturn else { return }
            Task {
                do { try await registry.remove(package); error = nil }
                catch { self.error = error.localizedDescription }
            }
        }
    }
}
