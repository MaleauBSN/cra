// Ajouté seulement à la copie d'essai : ouvre « Ce site » et le recopie dans le titre de la page.
new MutationObserver(async () => {
  const text = "site:" + $("#site").innerText.replace(/\s+/g, "_");
  if (!text.includes("Protections")) return;
  const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  chrome.scripting.executeScript({target: {tabId: tab.id}, args: [text], func: t => { document.title = t; }});
}).observe($("#site"), {childList: true});
if (window.innerWidth < 600) document.querySelector('[data-partie="site"]').click();
