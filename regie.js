import { emit, tierFor, GIFT_CATALOG, connectRelay } from './events.js';
import { ensureAudio, setVolume, setMuted } from './audio.js';

const $ = id => document.getElementById(id);
const store = { get(k, d) { const v = localStorage.getItem('zba-' + k); return v === null ? d : JSON.parse(v); },
  set(k, v) { try { localStorage.setItem('zba-' + k, JSON.stringify(v)); } catch {} } };

const users = ['lea_92', 'marwa.fan', 'sofia.max', 'nora_live', 'yasmine_x', 'emma.crea', 'team.boys99', 'alex_gaming', 'yassine_fr', 'karim59', 'louna_vibes', 'sana.dance'];
const randUser = () => users[Math.floor(Math.random() * users.length)];

function log(msg) {
  const el = $('regie-log');
  el.textContent += `[${new Date().toLocaleTimeString('fr-FR')}] ${msg}\n`;
  el.scrollTop = el.scrollHeight;
}

// Catalogue fixe : chaque cadeau a déjà son équipe (bouton rose = Girls, bleu = Boys).
$('gift-presets').innerHTML = GIFT_CATALOG.map(g => {
  const t = tierFor(g.diamonds);
  return `<button class="${g.team === 'girls' ? 'pink' : 'blue'}" data-g="${g.gift}" data-d="${g.diamonds}">${g.gift} · ${g.diamonds}💎 · ${g.team === 'girls' ? '💗' : '💙'} ×${t.mult}</button>`;
}).join('');

$('gift-presets').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const entry = GIFT_CATALOG.find(g => g.gift === b.dataset.g);
  emit({ type: 'gift', user: $('gift-user').value || randUser(), gift: b.dataset.g,
    diamonds: +b.dataset.d, avatar: $('gift-avatar').value || undefined });
  log(`🎁 ${b.dataset.g} (${b.dataset.d}💎) → ${entry && entry.team === 'girls' ? 'GIRLS 💗' : 'BOYS 💙'} · ${tierFor(+b.dataset.d).label}`);
});

$('btn-comment-g').onclick = () => { emit({ type: 'comment', user: randUser(), text: 'G' }); log('💬 Commentaire G (Girls)'); };
$('btn-comment-b').onclick = () => { emit({ type: 'comment', user: randUser(), text: 'B' }); log('💬 Commentaire B (Boys)'); };
$('btn-likes').onclick = () => {
  const n = +$('like-count').value || 10;
  const team = $('like-team').value === 'auto' ? (Math.random() < 0.5 ? 'girls' : 'boys') : $('like-team').value;
  emit({ type: 'like', user: randUser(), team, count: n });
  log(`❤️ ${n} likes → ${team === 'girls' ? 'GIRLS' : 'BOYS'}`);
};
$('btn-follow').onclick = () => { emit({ type: 'follow', user: randUser() }); log('✨ Nouveau follower'); };

// Réglages persistés
const mult = $('set-mult'), volM = $('vol-master'), volMu = $('vol-music'), round = $('round-sec');
mult.value = store.get('mult', 1); volM.value = store.get('vol-master', 0.8);
volMu.value = store.get('vol-music', 0.45); round.value = store.get('roundSec', 90);
$('mult-val').textContent = '×' + mult.value;
// Pilote automatique : actif par défaut, coupable ici pour le vrai live (persisté + appliqué à chaud).
function paintAutoBtn(on) {
  const b = $('btn-auto'); if (!b) return;
  b.classList.toggle('on', on);
  b.textContent = on ? '🤖 Simulations automatiques ON' : '🔴 Mode LIVE RÉEL (simulations coupées)';
}
const autoOn = store.get('auto', true) !== false;
paintAutoBtn(autoOn);
$('btn-auto').onclick = () => {
  const next = !(store.get('auto', true) !== false);
  store.set('auto', next);
  paintAutoBtn(next);
  log(next ? '🤖 Simulations automatiques réactivées dans la diffusion' : '🔴 LIVE RÉEL : spectateurs et cadeaux simulés coupés');
};
mult.oninput = () => { store.set('mult', +mult.value); $('mult-val').textContent = '×' + mult.value; log('⚙️ Multiplicateur global : ×' + mult.value + ' (rechargez la diffusion pour appliquer)'); };
volM.oninput = () => { store.set('vol-master', +volM.value); setVolume('master', +volM.value); };
volMu.oninput = () => { store.set('vol-music', +volMu.value); setVolume('music', +volMu.value); };
round.onchange = () => { store.set('roundSec', +round.value); log(`⚙️ Durée de manche : ${round.value}s (appliquée à la prochaine manche)`); };
$('btn-sound').onclick = () => { ensureAudio(); log('🔊 Audio activé'); };
$('btn-mute').onclick = e => {
  const m = e.currentTarget.classList.toggle('on');
  ensureAudio(); setMuted(m);
  log(m ? '🔇 Son coupé' : '🔊 Son réactivé');
};

// Connexion relais (Euler Stream / TikFinity) — optionnelle
$('btn-relay').onclick = () => {
  const url = $('relay-url').value.trim();
  if (!url) { log('⚠️ Entrez l’adresse WebSocket du relais'); return; }
  const ws = connectRelay(url);
  if (ws) { ws.onopen = () => log('🔌 Relais connecté : ' + url); ws.onerror = () => log('❌ Relais injoignable : ' + url); }
};

// Actions rapides : les cadeaux légendaires du catalogue (Univers/Girls, Dragon/Boys)
$('btn-boom-g').onclick = () => { emit({ type: 'gift', user: 'la régie', gift: 'Univers ✨', diamonds: 599 }); log('💥 Univers ✨ → GIRLS 💗 (légendaire ×20)'); };
$('btn-boom-b').onclick = () => { emit({ type: 'gift', user: 'la régie', gift: 'Dragon 🐉', diamonds: 699 }); log('💥 Dragon 🐉 → BOYS 💙 (légendaire ×20)'); };

log('Régie prête. La diffusion (onglet /) joue TOUTE SEULE grâce au pilote automatique — la régie ne sert qu’à déclencher un cadeau en plus ou régler le son.');
log('Raccourcis diffusion : G / B, L, touches 1–7 = cadeaux du catalogue (équipe déjà fixée), R = régie.');
