// La pastille sur l'icône : combien de rappels sont arrivés à leur date.
importScripts("notes.js");
async function count() {
  const due = notes.list(await chrome.storage.local.get(null)).filter(note => notes.isDue(note)).length;
  await chrome.action.setBadgeBackgroundColor({color: "#a1330f"});
  await chrome.action.setBadgeText({text: due ? String(due) : ""});
}
chrome.runtime.onInstalled.addListener(count);
chrome.runtime.onStartup.addListener(count);
chrome.storage.onChanged.addListener(count);
chrome.alarms.onAlarm.addListener(count);
// Une date peut arriver pendant que Cra reste ouvert.
chrome.alarms.get("jour").then(alarm => alarm || chrome.alarms.create("jour", {periodInMinutes: 30}));

// Une autre extension (la page d'accueil) peut lire les rappels du jour, après accord donné dans la fenêtre de Remember.
chrome.runtime.onMessageExternal.addListener((message, sender, reply) => {
  (async () => {
    const {acces = {}} = await chrome.storage.local.get("acces");
    if (message === "relier" && acces[sender.id] !== true) await chrome.storage.local.set({acces: {...acces, [sender.id]: Date.now()}});
    if (acces[sender.id] !== true) return reply({accord: false});
    const due = notes.list(await chrome.storage.local.get(null)).filter(note => notes.isDue(note));
    reply({accord: true, rappels: due.map(({title, url, text, tag, due}) => ({title, url, text, tag, quand: notes.when(due)}))});
  })();
  return true;
});
