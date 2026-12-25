// Ajouté seulement à la copie d'essai : ouvre « Ce site », sauf si un lien attend, et recopie le résultat dans le titre de la page.
const report = async text => {
  const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  chrome.scripting.executeScript({target: {tabId: tab.id}, args: [text.replace(/\s+/g, "_")], func: t => { document.title = t; }});
};
new MutationObserver(() => $("#site").innerText.includes("Protections") && report("site:" + $("#site").innerText)).observe($("#site"), {childList: true});
if (window.innerWidth < 600) setTimeout(() => $("#adresse").value || openPart("site"), 500);
