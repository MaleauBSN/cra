// Tests/Scenarios/live-folder-plugin-trust.scenario: asks each of its sites once per refresh.
const sites = ["http://127.0.0.1:47871", "http://localhost:47871"];
return {
    describe() {
        return {folderTitle: "Trust", menuTitle: "Trust", icon: "icon.svg", filters: [],
                statusMessages: {notSignedIn: "Signed out", rateLimited: "Busy", unexpectedPage: "Failed", network: "Failed"}};
    },
    signIn() { return {title: "Open", url: sites[0] + "/", warning: "Signed out"}; },
    refresh() {
        for (const site of sites) cra.session.fetch(site + "/page.html?private=1");
        return {items: [], actions: [], preservedGroups: [], state: {}};
    }
};
