// La note posée sur la page. Elle vit dans un cadre fermé : la page ne peut pas en lire le texte.
(() => {
  const host = document.createElement("remember-note"), root = host.attachShadow({mode: "closed"});
  host.style.cssText = "all: initial !important; position: fixed !important; right: 20px !important; bottom: 20px !important; z-index: 2147483647 !important;";
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    :host { color-scheme: light; }
    .pile { display: grid; gap: 10px; justify-items: end; }
    article { box-sizing: border-box; width: 290px; padding: 12px 14px 14px; border-radius: 6px; background: #fbf0d3; color: #26323d; font: 500 15px/1.45 "Avenir Next", Avenir, sans-serif; box-shadow: 0 1px 2px #0003, 0 10px 28px #0000002e; }
    header { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin-bottom: 4px; font-size: 12px; color: #5c5a4c; }
    p { margin: 0; max-height: 40vh; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
    button { border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
    header button { padding: 2px 0; text-decoration: underline; text-underline-offset: 3px; }
    .pli { padding: 7px 13px; border-radius: 6px; background: #fbf0d3; color: #26323d; font: 600 13px/1.3 "Avenir Next", Avenir, sans-serif; box-shadow: 0 1px 2px #0003, 0 4px 14px #0000002e; }
    button:focus-visible { outline: 2px solid #26323d; outline-offset: 2px; }
    @media print { .pile { display: none; } }`);
  root.adoptedStyleSheets = [sheet];
  const make = (tag, props, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
  let turn = 0;
  async function show() {
    // Une extension mise à jour laisse l'ancienne carte sans accès aux notes.
    if (!chrome.runtime?.id) return host.remove();
    const mine = ++turn, keys = notes.keys(location.href);
    if (!keys) return host.remove();
    const saved = await chrome.storage.local.get([keys.page, keys.site]);
    if (mine !== turn) return;
    const cards = [["Note sur cette page", keys.page], ["Note sur ce site", keys.site]].filter(([, key]) => saved[key]?.text).map(([label, key]) => {
      const fold = folded => () => chrome.storage.local.set({[key]: {...saved[key], folded}});
      return saved[key].folded ? make("button", {className: "pli", type: "button", textContent: label, onclick: fold(false)})
        : make("article", {}, make("header", {}, label, make("button", {type: "button", textContent: "Réduire", onclick: fold(true)})), make("p", {textContent: saved[key].text}));
    });
    if (!cards.length) return host.remove();
    root.replaceChildren(make("div", {className: "pile"}, ...cards));
    if (!host.isConnected) document.documentElement.append(host);
  }
  show();
  chrome.storage.onChanged.addListener((_, area) => area === "local" && show());
  // Beaucoup de sites changent d'adresse sans recharger la page.
  globalThis.navigation?.addEventListener("currententrychange", show);
  addEventListener("pageshow", e => e.persisted && show());
})();
