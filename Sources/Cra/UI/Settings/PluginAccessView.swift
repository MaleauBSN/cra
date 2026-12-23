import SwiftUI

/// Settings ▸ Extensions ▸ Plugin Access…: the sites each live folder plugin may read signed in as the user, when it
/// last asked each and how often this week (LiveFolderPluginActivity). Not in Arc, which has no plugins.
struct PluginAccessView: View {
    /// Posted to put the sheet up, or the Review… dialog of the plugin whose ID it carries (cra://debug?pluginAccessSheet).
    static let show = Notification.Name("CraShowPluginAccess")

    @Environment(SidebarStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    private var registry: LiveFolderPluginStore { .shared }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(L10n.tr("Plugin Access")).font(.system(size: Design.TypeSize.body, weight: .bold))
                    Text(L10n.tr("The sites each plugin may read signed in as you, and when it did."))
                        .font(.system(size: Design.TypeSize.caption)).foregroundStyle(.secondary)
                }
                Spacer(minLength: 8)
                Button { dismiss() } label: {
                    Image(systemName: "xmark").font(.system(size: Design.TypeSize.body, weight: .light)).frame(width: 32, height: 32).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .foregroundStyle(.secondary)
                .help(L10n.tr("Close"))
                .accessibilityLabel(L10n.tr("Close"))
                .keyboardShortcut(.cancelAction)
                .padding(.leading, 24)
            }
            .frame(height: 76)
            .padding(.top, 8)
            Divider()
            ScrollView(.vertical) {
                VStack(alignment: .leading, spacing: 20) {
                    ForEach(packages, id: \.manifest.id) { plugin($0) }
                }
                .padding(.vertical, 20)
                .padding(.horizontal, 8)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .frame(maxHeight: .infinity)
            Divider()
            Text(L10n.tr("Counts cover the last seven days. Cra keeps the site only, never the page, and only on this Mac."))
                .font(.system(size: Design.TypeSize.caption)).foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.vertical, 14)
        }
        .padding(.horizontal, 24)
        .frame(width: 508, height: 440)
    }

    /// The user's own plugins first.
    private var packages: [LiveFolderPluginPackage] {
        registry.packages.sorted {
            let a = registry.isBundled($0), b = registry.isBundled($1)
            return a == b ? $0.manifest.name < $1.manifest.name : !a
        }
    }

    @ViewBuilder private func plugin(_ package: LiveFolderPluginPackage) -> some View {
        let rows = LiveFolderPluginAccess.rows(package.manifest, bundled: registry.isBundled(package),
                                               folders: store.liveFolders.compactMap { $0.liveFolder?.plugin },
                                               activity: registry.activity, now: Date())
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(package.manifest.name).font(.system(size: Design.TypeSize.body, weight: .semibold))
                Spacer(minLength: 8)
                if registry.held[package.manifest.id] != nil {
                    Text(L10n.tr("Paused")).font(.system(size: Design.TypeSize.caption)).foregroundStyle(.orange)
                } else if !registry.isEnabled(package.manifest.id) {
                    Text(L10n.tr("Off")).font(.system(size: Design.TypeSize.caption)).foregroundStyle(.secondary)
                }
            }
            if rows.isEmpty {
                Text(L10n.tr("No site yet: it reads the address you enter when you add its folder."))
                    .font(.system(size: Design.TypeSize.caption)).foregroundStyle(.secondary)
            }
            ForEach(rows, id: \.site) { row in
                HStack(alignment: .firstTextBaseline) {
                    Text(row.site).font(.system(size: Design.TypeSize.tooltip)).lineLimit(1).truncationMode(.middle).textSelection(.enabled)
                    Spacer(minLength: 8)
                    Text(detail(row)).font(.system(size: Design.TypeSize.caption)).foregroundStyle(.secondary).monospacedDigit()
                }
            }
        }
    }

    /// In the language Cra is shown in, which isn't always the Mac's.
    private static let relative: RelativeDateTimeFormatter = {
        let formatter = RelativeDateTimeFormatter()
        formatter.locale = L10n.locale
        return formatter
    }()

    private func detail(_ row: LiveFolderPluginAccess.Row) -> String {
        guard let last = row.last else { return L10n.tr("Never asked") }
        let when = Self.relative.localizedString(for: min(last, Date()), relativeTo: Date())
        let read = L10n.tr("\(row.requests)× this week, last \(when)")
        return row.allowed ? read : L10n.tr("No longer allowed. \(read)")
    }
}
