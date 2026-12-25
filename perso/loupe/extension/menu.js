// Clic droit sur un lien : la fenêtre de Loupe s'ouvre avec son adresse, sans l'ouvrir.
chrome.runtime.onInstalled.addListener(() => chrome.contextMenus.removeAll(() => chrome.contextMenus.create({id: "lien", title: "Examiner ce lien avec Loupe", contexts: ["link"]})));
chrome.contextMenus.onClicked.addListener(async ({linkUrl}) => {
  // Gardé en mémoire le temps que la fenêtre le lise ; jamais écrit sur le disque.
  await chrome.storage.session.set({lien: linkUrl});
  try { await chrome.action.openPopup(); } catch { chrome.tabs.create({url: "popup.html"}); }
});
