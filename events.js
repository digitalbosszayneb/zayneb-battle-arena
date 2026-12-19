// ============================================================
// ZAYNEB BATTLE ARENA — passerelle d'événements TikTok
// ------------------------------------------------------------
// Architecture prête à brancher Euler Stream / TikFinity plus tard.
// Le jeu fonctionne SANS connexion : la régie simule les événements.
//
// Branchement futur (exemple Euler Stream, côté serveur recommandé) :
//   relayer chaque événement vers cette page via WebSocket / SSE, puis appeler :
//     window.dispatchEvent(new CustomEvent('zba:gift', { detail: {...} }))
//   ou laisser le relais poster sur  window.__zbaReceive(evt)  (voir plus bas).
//
// Format d'événement normalisé :
//   { type: 'gift'|'comment'|'like'|'follow',
//     user: 'pseudo', avatar: 'url-optionnelle',
//     gift: 'Nom du cadeau', diamonds: 99,          // gift uniquement
//     text: 'G' | 'B' | '...',                       // comment uniquement
//     count: 12 }                                    // like uniquement
// ============================================================

export const GIFT_TIERS = [
  { min: 500, label: 'Attaque légendaire', mult: 20, color: '#ffd700', fx: 'legendary' },
  { min: 200, label: 'Attaque élémentaire', mult: 10, color: '#b06bff', fx: 'elemental' },
  { min: 100, label: 'Attaque électrique', mult: 5, color: '#35f5ff', fx: 'electric' },
  { min: 50, label: 'Combo', mult: 3, color: '#ff9a3d', fx: 'combo' },
  { min: 20, label: 'Double attaque', mult: 2, color: '#6bff8f', fx: 'double' },
  { min: 10, label: 'Attaque puissante', mult: 1, color: '#ff7ab8', fx: 'heavy' },
  { min: 1, label: 'Attaque simple', mult: 1, color: '#ffffff', fx: 'light' },
];

export function tierFor(diamonds) {
  return GIFT_TIERS.find(t => diamonds >= t.min) || GIFT_TIERS[GIFT_TIERS.length - 1];
}

// ============================================================
// CATALOGUE FIXE : le cadeau lui-même choisit son équipe.
// Rose = Girls, Donut = Boys, etc. — le spectateur n'a rien à choisir.
// Plus le cadeau coûte cher, plus son équipe marque de points
// (multiplicateur = celui du palier : ×1, ×2, ×3, ×5, ×10, ×20).
// Pour brancher TikFinity/Euler Stream plus tard, il suffit d'ajouter
// ici le nom exact du cadeau TikTok face à son équipe.
// ============================================================
export const GIFT_CATALOG = [
  { gift: 'Rose 🌹', diamonds: 1, team: 'girls' },
  { gift: 'Cœur ❤️', diamonds: 5, team: 'girls' },
  { gift: 'Donut 🍩', diamonds: 10, team: 'boys' },
  { gift: 'Gant 🧤', diamonds: 19, team: 'boys' },
  { gift: 'Diamant 💎', diamonds: 20, team: 'girls' },
  { gift: 'Chapeau 🎩', diamonds: 49, team: 'boys' },
  { gift: 'Galaxy 💎', diamonds: 99, team: 'girls' },
  { gift: 'Micro 🎤', diamonds: 199, team: 'boys' },
  { gift: 'Lion 🦁', diamonds: 299, team: 'boys' },
  { gift: 'Couronne 👑', diamonds: 299, team: 'girls' },
  { gift: 'Univers ✨', diamonds: 599, team: 'girls' },
  { gift: 'Dragon 🐉', diamonds: 699, team: 'boys' },
];

function giftKey(name) {
  return String(name || '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').trim();
}
// Retrouve l'équipe d'un cadeau par son nom (insensible aux emojis/accents courants).
export function catalogEntry(giftName, diamonds) {
  const k = giftKey(giftName);
  return GIFT_CATALOG.find(g => giftKey(g.gift) === k)
    || GIFT_CATALOG.find(g => (g.diamonds || 0) === (diamonds || 0) && giftKey(g.gift).split(' ')[0] === k.split(' ')[0])
    || null;
}
// Équipe déduite du cadeau : catalogue d'abord, sinon repli selon le prix (pair = Girls, impair = Boys).
export function teamForGift(giftName, diamonds, fallback) {
  const e = catalogEntry(giftName, diamonds);
  if (e) return e.team;
  if (fallback === 'girls' || fallback === 'boys') return fallback;
  return ((diamonds || 1) % 2 === 0) ? 'girls' : 'boys';
}

// --- Récepteur générique : un relais externe peut appeler window.__zbaReceive(evt)
const handlers = [];
export function onEvent(fn) { handlers.push(fn); }
export function emit(evt) {
  evt = { ts: Date.now(), ...evt };
  handlers.forEach(h => { try { h(evt); } catch (e) { console.warn(e); } });
  try { localStorage.setItem('zba-last-event', JSON.stringify(evt)); } catch {}
}
window.__zbaReceive = emit;

// --- Pont inter-onglets : la régie (autre onglet, même origine) écrit dans localStorage,
// l'événement 'storage' est reçu par la diffusion. Le garde circule pour éviter les boucles.
let fromStorage = false;
window.addEventListener('storage', e => {
  if (e.key === 'zba-last-event' && e.newValue && !fromStorage) {
    try { const ev = JSON.parse(e.newValue); fromStorage = true;
      handlers.forEach(h => { try { h(ev); } catch (err) { console.warn(err); } });
      fromStorage = false;
    } catch {}
  }
});

// --- Ponts navigateur : tout relais peut poster ces CustomEvent
window.addEventListener('zba:gift', e => emit({ type: 'gift', ...e.detail }));
window.addEventListener('zba:comment', e => emit({ type: 'comment', ...e.detail }));
window.addEventListener('zba:like', e => emit({ type: 'like', ...e.detail }));
window.addEventListener('zba:follow', e => emit({ type: 'follow', ...e.detail }));

// --- Exemple commenté : relais WebSocket Euler Stream / TikFinity (à activer plus tard)
// Le relais doit transformer les événements bruts des fournisseurs en format ci-dessus.
// Exemple de relais minimal acceptant du JSON sur ws://localhost:8765 :
//
//   const ws = new WebSocket('ws://localhost:8765');
//   ws.onmessage = m => window.__zbaReceive(JSON.parse(m.data));
//
// À décommenter uniquement si vous hébergez un tel relais — le jeu n'en dépend pas.
export function connectRelay(url) {
  try {
    const ws = new WebSocket(url);
    ws.onmessage = m => { try { emit(JSON.parse(m.data)); } catch {} };
    return ws;
  } catch (e) { console.warn('Relais indisponible', e); return null; }
}
