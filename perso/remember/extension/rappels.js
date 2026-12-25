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
