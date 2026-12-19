import * as THREE from 'three';
import { createFighter, pose, setState } from './fighters.js';
import { emit, onEvent, tierFor, GIFT_CATALOG, teamForGift } from './events.js';
import { ensureAudio, setVolume, setMuted, sfx } from './audio.js';

const $ = id => document.getElementById(id);
const isRegie = new URLSearchParams(location.search).has('regie');
if (isRegie) { location.replace('regie.html'); throw new Error('regie'); }
const store = { get(k, d) { const v = localStorage.getItem('zba-' + k); return v === null ? d : JSON.parse(v); },
  set(k, v) { try { localStorage.setItem('zba-' + k, JSON.stringify(v)); } catch {} } };
const qs = new URLSearchParams(location.search);
// Mode live réel : ?live=1 (ou ?auto=0) coupe tous les spectateurs/cadeaux simulés.
// Sans paramètre, le pilote automatique reste actif (réglable dans la régie, persisté).
const autoSetting = store.get('auto', null);
const OPT = {
  mult: +store.get('mult', 1),
  auto: !(qs.get('live') === '1' || qs.get('auto') === '0' || autoSetting === false),
  roundSec: +store.get('roundSec', 90), volMaster: +store.get('vol-master', 0.8), volMusic: +store.get('vol-music', 0.45),
};
// La régie peut activer/couper les simulations à distance, sans recharger la diffusion.
addEventListener('storage', e => {
  if (e.key !== 'zba-auto') return;
  try { OPT.auto = JSON.parse(e.newValue) !== false; bleedHint(); } catch {}
});
initGame();

// ============================================================
// Création du renderer — robuste Safari iOS / mobiles / desktop.
// Le message d'erreur affiche la cause technique exacte (utile au diagnostic).
// Stratégies essayées dans l'ordre, les plus compatibles en dernier :
//   1) antialias + WebGL2 forcé, powerPreference adaptée
//   2) sans antialias (mode "failIfMajorPerformanceCaveat" retiré)
//   3) contexte WebGL1 explicite (vieux Safari iOS < 15)
//   4) capture de l'erreur exacte pour affichage
// Sur mobile : pixelRatio plafonné à 1.5, ombres douces mais résolution limitée.
// ============================================================
function showFatal(msg) {
  const fb = $('fallback'); if (!fb) return;
  fb.hidden = false;
  const p = fb.querySelector('p');
  if (p) p.textContent = msg;
  console.error('[ZBA] ' + msg);
}
function webglProbe() {
  // Retourne { ok2, ok1, err } : disponibilité réelle des contextes sur cet appareil.
  const probe = document.createElement('canvas');
  let ok2 = false, ok1 = false, err = '';
  try { ok2 = !!probe.getContext('webgl2', { antialias: true, failIfMajorPerformanceCaveat: false }); }
  catch (e) { err = String(e && e.message || e); }
  if (!ok2) {
    try { ok1 = !!(probe.getContext('webgl') || probe.getContext('experimental-webgl')); }
    catch (e) { err = String(e && e.message || e); }
  }
  return { ok2, ok1, err: ok2 || ok1 ? '' : (err || 'Aucun contexte WebGL (ni WebGL2, ni WebGL1) n’a pu être créé par ce navigateur.') };
}
function createRenderer(canvas, isMobile) {
  const attempts = [
    { antialias: !isMobile, powerPreference: isMobile ? 'low-power' : 'high-performance', stencil: false, depth: true },
    { antialias: false, powerPreference: 'default', stencil: false, depth: true },
    { antialias: false, powerPreference: 'low-power', stencil: false, depth: true, failIfMajorPerformanceCaveat: false },
  ];
  let lastErr = null;
  for (const opts of attempts) {
    try {
      const r = new THREE.WebGLRenderer({ canvas, ...opts });
      if (r && r.getContext()) return r;
    } catch (e) { lastErr = e; }
  }
  // Dernier recours : demander explicitement WebGL1 (Safari iOS ancien).
  try {
    const gl1 = canvas.getContext('webgl', { antialias: false, stencil: false, alpha: false })
      || canvas.getContext('experimental-webgl', { antialias: false });
    if (gl1) {
      const r = new THREE.WebGLRenderer({ canvas, antialias: false });
      if (r && r.getContext()) return r;
    }
  } catch (e) { lastErr = e; }
  const probe = webglProbe();
  const detail = lastErr ? `${lastErr.name || 'Erreur'} : ${lastErr.message || lastErr}` : probe.err;
  throw new Error(`WebGL indisponible. WebGL2=${probe.ok2 ? 'oui' : 'non'}, WebGL1=${probe.ok1 ? 'oui' : 'non'}. Détail : ${detail}`);
}
function initGame() {
  const canvas = $('scene');
  let renderer;
  const isMobile = matchMedia('(pointer: coarse)').matches || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
  try {
    renderer = createRenderer(canvas, isMobile);
  } catch (e) { showFatal(e.message); return; }
  // Plafond pixelRatio mobile : net mais sans saturer le GPU (Safari iOS).
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = isMobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b0a33);
  scene.fog = new THREE.Fog(0x1b0a33, 18, 42);
  // Caméra 100 % portrait 9:16 (1080×1920 cible) : on calcule la distance pour que
  // les deux combattants (x ∈ [-3,2 ; +3,2], reculs inclus) tiennent ENTIÈREMENT
  // dans le cadre horizontal, puis on verrouille la vue — aucun débordement.
  const camera = new THREE.PerspectiveCamera(60, 9 / 16, 0.1, 100);
  const CAM = { z: 13.5, y: 3.6, lookY: 1.15, halfW: 3.55 };
  function fitCamera() {
    // FOV horizontal effectif en portrait → distance minimale pour couvrir ±halfW.
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    CAM.z = Math.max(11, CAM.halfW / Math.tan(hFov / 2) + 1.2);
    camera.position.set(0, CAM.y, CAM.z);
    camera.lookAt(0, CAM.lookY, 0);
  }
  fitCamera();

  // --- Lumières
  scene.add(new THREE.AmbientLight(0x9988ff, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(4, 9, 6); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); scene.add(key);
  const pinkGlow = new THREE.PointLight(0xff2e88, 18, 20); pinkGlow.position.set(-5, 3, 2); scene.add(pinkGlow);
  const blueGlow = new THREE.PointLight(0x2e7bff, 18, 20); blueGlow.position.set(5, 3, 2); scene.add(blueGlow);

  // --- Arène : sol divisé rose/bleu, anneau central, gradins
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x241243, roughness: 0.9 });
  const ground = new THREE.Mesh(new THREE.BoxGeometry(30, 0.4, 20), groundMat);
  ground.position.y = -0.2; ground.receiveShadow = true; scene.add(ground);

  const canvasGrp = new THREE.Group(); scene.add(canvasGrp);
  const ringG = new THREE.Mesh(new THREE.BoxGeometry(12, 0.12, 5.6),
    new THREE.MeshStandardMaterial({ color: 0xff2e88, roughness: 0.55 }));
  ringG.position.set(-3, 0.06, 0); ringG.receiveShadow = true; canvasGrp.add(ringG);
  const ringB = ringG.clone(); ringB.material = new THREE.MeshStandardMaterial({ color: 0x1e6bff, roughness: 0.55 });
  ringB.position.x = 3; canvasGrp.add(ringB);
  const ringEdge = new THREE.Mesh(new THREE.BoxGeometry(12.5, 0.14, 6.1),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
  ringEdge.position.y = 0.02; canvasGrp.add(ringEdge);

  // Lignes du tapis
  for (let i = -5; i <= 5; i++) {
    if (i === 0) continue;
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 5.6),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25 }));
    l.position.set(i, 0.13, 0); canvasGrp.add(l);
  }
  // Anneaux lumineux au sol (repères de spawn)
  [-4.2, 4.2].forEach(x => {
    const r = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.68, 40),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
    r.rotation.x = -Math.PI / 2; r.position.set(x, 0.14, 0); canvasGrp.add(r);
  });
  // Cordes de l'anneau
  const postGeo = new THREE.CylinderGeometry(0.07, 0.07, 1.7, 10);
  [[-6.1, -2.85], [6.1, -2.85], [-6.1, 2.85], [6.1, 2.85]].forEach(([x, z], i) => {
    const post = new THREE.Mesh(postGeo, new THREE.MeshStandardMaterial({ color: i % 2 ? 0x2e7bff : 0xff2e88 }));
    post.position.set(x, 0.85, z); post.castShadow = true; canvasGrp.add(post);
  });
  [0.75, 1.35].forEach(y => {
    const rope = (w, d, x, z, col) => {
      const r = new THREE.Mesh(new THREE.BoxGeometry(w, 0.045, 0.045),
        new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.35 }));
      r.position.set(x, y, z); canvasGrp.add(r);
    };
    rope(12.3, 0, 0, -2.85, 0xff2e88); rope(12.3, 0, 0, 2.85, 0x2e7bff);
    rope(0, 0, -6.1, 0, 0xff2e88); rope(0, 0, 6.1, 0, 0x2e7bff);
    canvasGrp.children.slice(-4).forEach(r => { if (r.geometry.parameters.width === 0) { r.rotation.y = Math.PI / 2; } });
  });
  // Gradins + foule stylisée derrière
  for (let s = -1; s <= 1; s += 2) {
    for (let i = 0; i < 3; i++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(18, 0.5, 1.1),
        new THREE.MeshStandardMaterial({ color: 0x2b1850, roughness: 0.9 }));
      step.position.set(0, 0.5 + i * 0.55, s * (4.6 + i * 1.15)); step.receiveShadow = true; scene.add(step);
    }
  }
  const crowd = [];
  const crowdGeo = new THREE.SphereGeometry(0.11, 8, 6);
  const crowdCols = [0xff2e88, 0x2e9bff, 0xffd94d, 0xffffff, 0x6bff8f];
  for (let i = 0; i < 130; i++) {
    const row = i % 3, s = i % 2 ? 1 : -1;
    const m = new THREE.Mesh(crowdGeo, new THREE.MeshBasicMaterial({ color: crowdCols[i % 5] }));
    m.position.set(-8.5 + (i * 1.37) % 17, 1.05 + row * 0.55, s * (4.6 + row * 1.15));
    m.userData.ph = Math.random() * Math.PI * 2; scene.add(m); crowd.push(m);
  }
  // Projecteurs
  [-6, 6].forEach(x => {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10),
      new THREE.MeshBasicMaterial({ color: x < 0 ? 0xff7ab8 : 0x6db9ff }));
    lamp.position.set(x, 4.6, -3.4); scene.add(lamp);
  });

  // --- Frontière électrique verticale (arcs de plasma animés)
  const frontier = new THREE.Group(); scene.add(frontier);
  const wallMat = new THREE.MeshBasicMaterial({ color: 0xbfd8ff, transparent: true, opacity: 0.10, side: THREE.DoubleSide, depthWrite: false });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(5.7, 3.6), wallMat);
  wall.rotation.y = Math.PI / 2; wall.position.y = 1.8; frontier.add(wall);
  const arcs = [];
  const arcGeo = new THREE.BufferGeometry();
  for (let i = 0; i < 9; i++) {
    const pts = []; for (let j = 0; j <= 12; j++) pts.push(new THREE.Vector3(0, j / 12 * 3.6, (Math.random() - 0.5) * 1.1));
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: i % 2 ? 0x7df9ff : 0xffffff, transparent: true, opacity: 0.9 }));
    line.position.z = -2.8 + (i / 8) * 5.6;
    frontier.add(line); arcs.push(line);
  }
  // Sol électrique sous la frontière
  const eGround = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 5.8),
    new THREE.MeshBasicMaterial({ color: 0x9adcff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
  eGround.rotation.x = -Math.PI / 2; eGround.position.y = 0.16; frontier.add(eGround);

  // --- Explosion de particules (pool)
  const MAXP = 900;
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(MAXP * 3), pVel = [], pLife = new Float32Array(MAXP);
  for (let i = 0; i < MAXP; i++) { pPos[i * 3 + 1] = -50; pVel.push(new THREE.Vector3()); }
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.09, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, vertexColors: false });
  const points = new THREE.Points(pGeo, pMat); points.frustumCulled = false; scene.add(points);
  let pCursor = 0;
  function burst(pos, color, n = 40, speed = 3, life = 0.7, up = 1.5) {
    pMat.color.set(color);
    for (let k = 0; k < n; k++) {
      const i = pCursor; pCursor = (pCursor + 1) % MAXP;
      pPos[i * 3] = pos.x; pPos[i * 3 + 1] = pos.y; pPos[i * 3 + 2] = pos.z;
      const a = Math.random() * Math.PI * 2, r = Math.random() * speed;
      pVel[i].set(Math.cos(a) * r, Math.random() * up + 0.5, Math.sin(a) * r * 0.6);
      pLife[i] = life * (0.5 + Math.random() * 0.8);
    }
  }
  // Anneau de choc
  const shock = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.5, 40),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
  shock.rotation.x = -Math.PI / 2; shock.position.y = 0.2; scene.add(shock);
  let shockT = 1e9;
  function shockwave(x, color) { shock.position.x = x; shock.material.color.set(color); shockT = 0; }

  // --- Combattants (agrandis : ils occupent davantage l'écran vertical)
  const girls = createFighter('girls'); const boys = createFighter('boys');
  girls.root.scale.setScalar(1.38); boys.root.scale.setScalar(1.38);
  girls.root.position.set(-2.15, 0.12, 0.4); girls.root.rotation.y = Math.PI / 2 - 0.5;
  boys.root.position.set(2.15, 0.12, 0.4); boys.root.rotation.y = -Math.PI / 2 + 0.5;
  scene.add(girls.root, boys.root);
  const F = { girls, boys };
  const enemy = f => f.team === 'girls' ? boys : girls;
  // Portée de frappe : distance entre les deux combattants au moment de l'impact.
  const STRIKE_RANGE = 2.55;

  // --- État du match
  const G = {
    score: { girls: 0, boys: 0 }, territory: 0, // -100..100 (négatif = avance girls)
    round: 1, timeLeft: OPT.roundSec, phase: 'fight', phaseT: 0,
    supporters: {}, feedCount: 0,
  };
  const spawnX = { girls: -2.15, boys: 2.15 };
  let slowmo = 0; // ralenti sur les super-pouvoirs (échelle de temps globale)
  $('timer').textContent = fmtTime(OPT.roundSec);

  function fmtTime(s) { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
  function announce(text, cls = '', ms = 1600) {
    const a = $('announce'); a.textContent = text; a.className = 'show ' + cls;
    clearTimeout(a._t); a._t = setTimeout(() => a.classList.remove('show'), ms);
  }
  function addFeed(html, team) {
    const f = $('feed'); const d = document.createElement('div');
    d.className = 'feed-item' + (team === 'boys' ? ' boys' : ''); d.innerHTML = html;
    f.prepend(d); while (f.children.length > 5) f.lastChild.remove();
  }
  function addScore(team, pts, user) {
    G.score[team] += pts;
    G.territory = THREE.MathUtils.clamp(G.territory + (team === 'girls' ? -pts : pts) * 0.35, -100, 100);
    $('score-g').textContent = G.score.girls; $('score-b').textContent = G.score.boys;
    const pct = 50 + G.territory / 2;
    $('bar-g').style.width = pct + '%'; $('bar-b').style.width = (100 - pct) + '%';
    if (user) {
      const key = user.toLowerCase();
      G.supporters[key] = (G.supporters[key] || 0) + pts;
      renderBoard();
    }
  }
  function renderBoard() {
    const top = Object.entries(G.supporters).sort((a, b) => b[1] - a[1]).slice(0, 5);
    $('leaders').innerHTML = top.length
      ? top.map(([n, s]) => `<li><b>@${escapeHtml(n)}</b> · ${s} pts</li>`).join('')
      : '<li>En attente de supporters…</li>';
  }
  function paintHp() {
    const hg = $('hp-g'), hb = $('hp-b');
    if (!hg || !hb) return;
    hg.style.width = F.girls.hp + '%'; hb.style.width = F.boys.hp + '%';
    hg.style.background = F.girls.hp < 30 ? '#ff3b3b' : '';
    hb.style.background = F.boys.hp < 30 ? '#ff3b3b' : '';
  }
  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  // --- Combat synchronisé : l'attaquant AVANCE jusqu'à portée, frappe,
  // l'impact a lieu au contact réel (gant/foot sur le corps), puis la victime
  // recule/vacille ou bloque. Esquives et blocages visibles selon le hasard.
  let camShake = 0;
  function doAttack(team, kind) {
    if (G.phase !== 'fight') return;
    const atk = F[team], def = enemy(atk);
    const t = tierFor(kind.diamonds || 1);
    const dir = team === 'girls' ? 1 : -1;
    const isKick = kind.state === 'kick';
    // 1) Approche : l'attaquant marche jusqu'à portée de frappe.
    setState(atk, 'approach');
    const targetX = THREE.MathUtils.clamp(def.root.position.x - dir * STRIKE_RANGE, -3.2, 3.2);
    moveToward(atk, targetX, 0.34);
    let outcome = 'hit';
    if (kind.dodge) {
      const r = Math.random();
      if (r < 0.28) outcome = 'dodge'; else if (r < 0.45) outcome = 'block';
    }
    if (outcome === 'dodge') setState(def, 'dodge');
    else if (outcome === 'block') setState(def, 'block');
    // 2) Frappe à l'arrivée (synchro approche → coup).
    setTimeout(() => {
      if (G.phase !== 'fight') return;
      setState(atk, kind.state || 'punch');
      ensureAudio(); if (outcome === 'hit') sfx.whoosh(); else sfx.whoosh();
      const reach = isKick ? 0.42 : 0.3;
      // Point de contact réel : devant l'adversaire, à hauteur du coup.
      const contact = new THREE.Vector3(
        def.root.position.x - dir * 0.55, isKick ? 1.85 : 2.15, def.root.position.z + 0.25);
      // 3) Impact au pic du coup (~170 ms).
      setTimeout(() => {
        if (G.phase !== 'fight') return;
        const fx = kind.fx || t.fx;
        if (outcome === 'dodge') {
          announce('ESQUIVE ! 💨', team === 'girls' ? 'pink' : 'blue', 800);
          burst(contact, 0xffffff, 12, 1.2, 0.35);
          def.hp = Math.max(0, def.hp - 1); paintHp();
        } else if (outcome === 'block') {
          sfx.punch(); burst(contact, 0xffd94d, 26, 2.4);
          announce('BLOQUÉ ! 🛡️', team === 'girls' ? 'pink' : 'blue', 800);
          camShake = Math.max(camShake, 0.12);
          setState(def, 'block'); def.flash = 0.7;
          def.root.position.x = THREE.MathUtils.clamp(def.root.position.x + dir * 0.22, -3.2, 3.2);
          def.hp = Math.max(0, def.hp - Math.max(1, Math.round((kind.dmg || 8) * 0.25)));
          paintHp();
        } else {
          // Impact plein : étincelles + onde + vibration caméra + son selon palier.
          if (fx === 'light') { sfx.punch(); burst(contact, team === 'girls' ? 0xff7ab8 : 0x6db9ff, 26, 2.4); camShake = Math.max(camShake, 0.1); }
          else if (fx === 'heavy') { sfx.kick(); burst(contact, 0xffc98a, 55, 3.4); shockwave(def.root.position.x, 0xffc98a); camShake = Math.max(camShake, 0.22); }
          else if (fx === 'double') { sfx.punch(); setTimeout(() => sfx.kick(), 150); burst(contact, 0x6bff8f, 75, 3.8); shockwave(def.root.position.x, 0x6bff8f); camShake = Math.max(camShake, 0.3); }
          else if (fx === 'combo') { sfx.punch(); setTimeout(() => sfx.kick(), 130); setTimeout(() => sfx.punch(), 280); burst(contact, 0xff9a3d, 100, 4.4); camShake = Math.max(camShake, 0.35); }
          else if (fx === 'electric') { sfx.zap(); burst(contact, 0x35f5ff, 130, 4.8); shockwave(def.root.position.x, 0x35f5ff); slowmo = Math.max(slowmo, 0.45); camShake = Math.max(camShake, 0.45); }
          else if (fx === 'elemental') { sfx.zap(); sfx.boom(); burst(contact, 0xb06bff, 185, 5.6); shockwave(def.root.position.x, 0xb06bff); slowmo = Math.max(slowmo, 0.7); camShake = Math.max(camShake, 0.6); }
          else { sfx.special(); sfx.boom(); burst(contact, 0xffd700, 270, 6.8, 1.1, 2.6); shockwave(def.root.position.x, 0xffd700); slowmo = Math.max(slowmo, 0.9); camShake = Math.max(camShake, 0.8); }
          sfx.pop();
          setState(def, 'hit'); def.flash = 1;
          def.root.position.x = THREE.MathUtils.clamp(def.root.position.x + dir * (kind.knock || 0.45), -3.2, 3.2);
          def.hp = Math.max(0, def.hp - (kind.dmg || 8) * 1.4 - t.mult);
          paintHp();
          if (def.hp <= 0) { knockOut(team); return; }
        }
      }, 175);
      setTimeout(() => { if (atk.state !== 'hit' && atk.state !== 'ko') setState(atk, 'idle'); }, isKick ? 460 : 380);
      setTimeout(() => { if (def.state === 'hit' || def.state === 'block' || def.state === 'dodge') setState(def, 'idle'); }, 500);
    }, 330);
    addScore(team, (kind.dmg || 8) + t.mult * 2, kind.user);
  }
  // Déplacement fluide (amorti) d'un combattant vers une cible x.
  const movers = new Map();
  function moveToward(f, x, speed) { movers.set(f, { x, speed }); }

  function knockOut(winner) {
    if (G.phase !== 'fight') return;
    G.phase = 'ko'; G.phaseT = 0;
    setState(enemy(F[winner]), 'ko'); setState(F[winner], 'dance');
    sfx.boom(); sfx.win();
    const loser = enemy(F[winner]);
    burst(new THREE.Vector3(loser.root.position.x, 1.8, 0), winner === 'girls' ? 0xff2e88 : 0x2e9bff, 120, 5, 1, 2.5);
    addScore(winner, 50);
    endRound(winner);
  }
  function endRound(winner) {
    G.phase = 'celebrate'; G.phaseT = 0;
    const girlsWin = winner === 'girls';
    $('banner').innerHTML = '';
    const b = $('banner');
    b.innerHTML = girlsWin ? '💗 GIRLS VICTOIRE !' : '💙 BOYS VICTOIRE !';
    b.classList.remove('bounceIn'); void b.offsetWidth; b.classList.add('bounceIn');
    announce(girlsWin ? 'LES GIRLS GAGNENT !' : 'LES BOYS GAGNENT !', girlsWin ? 'pink' : 'blue', 2600);
    setState(F[winner], 'dance'); setState(enemy(F[winner]), 'ko');
    launchConfetti(winner); sfx.cheer();
    setTimeout(() => {
      $('banner').innerHTML = '';
      G.round++; G.timeLeft = OPT.roundSec;
      G.score = { girls: 0, boys: 0 }; G.territory = 0;
      $('score-g').textContent = 0; $('score-b').textContent = 0;
      $('bar-g').style.width = '50%'; $('bar-b').style.width = '50%';
      $('round').childNodes[0].textContent = `MANCHE ${G.round} · `;
      girls.hp = boys.hp = 100; paintHp();
      girls.root.position.x = spawnX.girls; boys.root.position.x = spawnX.boys;
      setState(girls, 'idle'); setState(boys, 'idle');
      G.phase = 'fight';
      announce(`MANCHE ${G.round}`, 'gold', 1200);
    }, 4200);
  }

  // --- Événements TikTok entrants
  const COMBOS = ['punch', 'kick', 'punch'];
  onEvent(evt => {
    const user = evt.user || 'un supporter';
    if (evt.type === 'gift') {
      const diamonds = Math.max(1, evt.diamonds || 1);
      const t = tierFor(diamonds);
      // Le cadeau choisit son équipe (catalogue fixe) : Rose → Girls, Donut → Boys…
      const team = teamForGift(evt.gift, diamonds, evt.team);
      toAttack(team, diamonds, user, evt);
      showSupporter(user, evt.gift || t.label, t.mult, team, evt.avatar);
      addFeed(`🎁 <b>@${escapeHtml(user)}</b> ${escapeHtml(evt.gift || 'cadeau')} → ${escapeHtml(t.label)} ×${t.mult * OPT.mult}`, team);
      sfx.special();
    } else if (evt.type === 'comment') {
      const txt = (evt.text || '').trim().toUpperCase();
      if (txt === 'G' || txt === 'B') {
        const team = txt === 'G' ? 'girls' : 'boys';
        toAttack(team, 1, user, evt, true);
        addScore(team, 1, user);
        addFeed(`💬 <b>@${escapeHtml(user)}</b> : ${txt === 'G' ? '💗 Girls' : '💙 Boys'} +1`, team);
      }
    } else if (evt.type === 'like') {
      const team = evt.team === 'boys' ? 'boys' : 'girls';
      const n = Math.min(50, Math.max(1, evt.count || 1));
      addScore(team, n, user);
      if (Math.random() < 0.4) toAttack(team, 1, user, evt, true);
      addFeed(`❤️ <b>@${escapeHtml(user)}</b> +${n} likes`, team);
      sfx.pop();
    } else if (evt.type === 'follow') {
      addFeed(`✨ <b>@${escapeHtml(user)}</b> suit le live !`, evt.team === 'boys' ? 'boys' : 'girls');
      sfx.pop();
    }
  });
  function toAttack(team, diamonds, user, evt, free = false) {
    const t = tierFor(diamonds);
    const m = t.mult * OPT.mult;
    const kind = {
      state: t.fx === 'light' ? 'punch' : t.fx === 'heavy' ? 'kick' : 'punch',
      fx: t.fx, label: t.label, user, diamonds,
      dmg: Math.round((free ? 2 : 4 + t.mult) * (diamonds >= 500 ? 3 : diamonds >= 200 ? 2 : 1) * OPT.mult),
      knock: 0.25 + t.mult * 0.07, dodge: !free,
    };
    if (t.fx === 'double') kind.state = 'kick';
    if (t.fx === 'electric' || t.fx === 'elemental' || t.fx === 'legendary') kind.state = t.fx;
    doAttack(team, kind);
  }
  function showSupporter(user, gift, mult, team, avatar) {
    const card = $('supporter-card');
    const av = $('sc-avatar');
    av.textContent = (user[0] || 'S').toUpperCase();
    if (avatar) {
      const img = document.createElement('img');
      img.alt = ''; img.style.cssText = 'width:100%;height:100%;border-radius:50%;object-fit:cover';
      img.onerror = () => img.remove();
      img.src = avatar; av.appendChild(img);
    }
    av.style.background = team === 'girls' ? 'linear-gradient(140deg,#ff2e88,#ff9a3d)' : 'linear-gradient(140deg,#1e7bff,#6a3dff)';
    $('sc-user').textContent = '@' + user;
    $('sc-gift').textContent = gift;
    $('sc-mult').textContent = '×' + mult * OPT.mult;
    card.hidden = false;
    clearTimeout(card._t); card._t = setTimeout(() => card.hidden = true, 2400); // 2–3 s, sans masquer les combattants
  }

  // --- Confettis 2D
  const cCanvas = $('confetti'), cCtx = cCanvas.getContext('2d');
  const confetti = [];
  function fitConfetti() { cCanvas.width = canvas.clientWidth; cCanvas.height = canvas.clientHeight; }
  function launchConfetti(winner) {
    fitConfetti();
    const cols = winner === 'girls' ? ['#ff2e88', '#ff9ecb', '#ffd94d', '#fff'] : ['#1e7bff', '#6db9ff', '#ffd94d', '#fff'];
    for (let i = 0; i < 160; i++) confetti.push({
      x: Math.random() * cCanvas.width, y: -20 - Math.random() * cCanvas.height * 0.4,
      vx: (Math.random() - 0.5) * 60, vy: 90 + Math.random() * 140,
      r: 3 + Math.random() * 5, c: cols[i % cols.length], rot: Math.random() * 6.3, vr: (Math.random() - 0.5) * 8,
    });
  }
  function drawConfetti(dt) {
    if (!confetti.length) return;
    cCtx.clearRect(0, 0, cCanvas.width, cCanvas.height);
    for (let i = confetti.length - 1; i >= 0; i--) {
      const p = confetti[i];
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 40 * dt; p.rot += p.vr * dt;
      if (p.y > cCanvas.height + 30) { confetti.splice(i, 1); continue; }
      cCtx.save(); cCtx.translate(p.x, p.y); cCtx.rotate(p.rot); cCtx.fillStyle = p.c;
      cCtx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); cCtx.restore();
    }
  }

  // --- Pilote automatique PERMANENT : le jeu tourne tout seul, aucun clic requis.
  // Bots qui commentent G/B, likent et offrent des cadeaux du catalogue
  // (chaque cadeau pousse son équipe, avec son multiplicateur de palier).
  const BOT_NAMES = ['lea_92', 'marwa.fan', 'sofia.max', 'nora_live', 'team.boys99', 'alex_gaming', 'yassine_fr', 'badrovic', 'emma.crea', 'karim59'];
  // Pondération : les petits cadeaux sont fréquents, les légendaires rares mais spectaculaires.
  const GIFT_BAG = [];
  GIFT_CATALOG.forEach((g, i) => {
    const w = g.diamonds >= 500 ? 1 : g.diamonds >= 200 ? 2 : g.diamonds >= 100 ? 3 : g.diamonds >= 50 ? 4 : g.diamonds >= 20 ? 5 : 8;
    for (let k = 0; k < w; k++) GIFT_BAG.push(g);
  });
  let autoTimer = 0.35;
  function autoEvent() {
    if (G.phase !== 'fight') return;
    const r = Math.random(), user = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
    if (r < 0.40) {
      emit({ type: 'comment', user, text: Math.random() < 0.5 ? 'G' : 'B' });
    } else if (r < 0.60) {
      emit({ type: 'like', user, team: Math.random() < 0.5 ? 'girls' : 'boys', count: 1 + Math.floor(Math.random() * 25) });
    } else if (r < 0.66) {
      emit({ type: 'follow', user });
    } else {
      const g = GIFT_BAG[Math.floor(Math.random() * GIFT_BAG.length)];
      // Aucune équipe à choisir : le catalogue du cadeau décide (Rose → Girls, Donut → Boys…).
      emit({ type: 'gift', user, gift: g.gift, diamonds: g.diamonds });
    }
  }

  // --- Clavier : G/B/likes + clic = son
  addEventListener('keydown', e => {
    const k = e.key.toUpperCase();
    ensureAudio();
    if (k === 'G') emit({ type: 'comment', user: 'vous', text: 'G' });
    if (k === 'B') emit({ type: 'comment', user: 'vous', text: 'B' });
    if (k === 'L') emit({ type: 'like', user: 'vous', team: Math.random() < 0.5 ? 'girls' : 'boys', count: 5 });
    if (k === 'R') location.search = isRegie ? '' : '?regie';
    // Touches 1–7 : cadeaux du catalogue — leur équipe est déjà fixée (Rose → Girls, Donut → Boys…)
    const gi = parseInt(k, 10) - 1;
    if (gi >= 0 && gi < GIFT_CATALOG.length) {
      const g = GIFT_CATALOG[gi];
      emit({ type: 'gift', user: 'vous', gift: g.gift, diamonds: g.diamonds });
    }
  });
  addEventListener('pointerdown', () => ensureAudio(), { once: false });
  // Plein écran total (sans bordures ni scroll) : bouton unique, invisible en diffusion propre.
  const fsBtn = $('fs-toggle');
  if (fsBtn) fsBtn.addEventListener('click', async e => {
    e.stopPropagation(); ensureAudio();
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => document.documentElement.requestFullscreen());
      setTimeout(resize, 60); // recadre après le changement d'écran
    } catch (err) { console.warn('[ZBA] plein écran :', err); resize(); }
  });

  // --- Boucle principale
  paintHp();
  // Petit badge discret quand les simulations sont coupées (mode live réel).
  window.bleedHint = function bleedHint() {
    let b = document.getElementById('live-badge');
    if (!OPT.auto) {
      if (!b) {
        b = document.createElement('div'); b.id = 'live-badge';
        b.style.cssText = 'position:absolute;top:64px;right:10px;z-index:12;background:#e81e5c;border:2px solid #fff;border-radius:999px;padding:4px 12px;font-weight:900;font-size:12px;letter-spacing:.08em';
        b.textContent = '🔴 LIVE RÉEL — SIMULATIONS COUPÉES';
        document.getElementById('stage').appendChild(b);
      }
      b.style.display = '';
    } else if (b) b.style.display = 'none';
  };
  bleedHint();
  // Pose initiale explicite + rendu immédiat : les deux combattants sont
  // visibles dès la première frame (même avant la boucle), puis on anime.
  pose(girls, 0, 0.016); pose(boys, 1.3, 0.016);
  try { renderer.render(scene, camera); }
  catch (e) { showFatal(`Échec du premier rendu 3D : ${e.message || e}`); return; }
  const clock = new THREE.Clock();
  let elapsed = 0;
  function resize() {
    // iOS Safari : clientWidth/Height peuvent valoir 0 au tout premier layout.
    const w = canvas.clientWidth || $('stage').clientWidth || innerWidth;
    const h = canvas.clientHeight || $('stage').clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    // Format cible 1080×1920 : si l'écran n'est pas exactement en 9:16, on garde
    // le ratio vertical de la scène (jamais de paysage, jamais de bordures noires).
    camera.aspect = 9 / 16; camera.updateProjectionMatrix();
    fitCamera();
    fitConfetti();
  }
  addEventListener('resize', resize); resize();

  function tick() {
    requestAnimationFrame(tick);
    let rawDt = Math.min(clock.getDelta(), 0.05);
    if (slowmo > 0) { slowmo -= rawDt; rawDt *= 0.3; }
    const dt = rawDt; elapsed += dt;
    // Chrono de manche
    if (G.phase === 'fight') {
      G.timeLeft -= dt;
      $('timer').textContent = fmtTime(G.timeLeft);
      if (G.timeLeft <= 0) {
        endRound(G.score.girls >= G.score.boys ? 'girls' : 'boys');
      }
      // Pilote automatique (désactivable : ?live=1 ou régie) : un événement toutes les ~0,4 à 1,6 s.
      if (OPT.auto) {
        autoTimer -= dt;
        if (autoTimer <= 0) { autoTimer = 0.4 + Math.random() * 1.2; autoEvent(); }
      }
    }
    // Positions : approches volontaires (movers) sinon retour doux vers le camp.
    [girls, boys].forEach(f => {
      const mv = movers.get(f);
      if (mv && Math.abs(mv.x - f.root.position.x) > 0.04) {
        const step = mv.speed * dt * 3.2;
        f.root.position.x += THREE.MathUtils.clamp(mv.x - f.root.position.x, -step, step);
      } else {
        if (mv) movers.delete(f);
        const home = spawnX[f.team];
        const pull = 0.3 * dt * (f.state === 'idle' || f.state === 'walk' ? 1 : 0.12);
        f.root.position.x += (home - f.root.position.x) * pull;
      }
      f.root.position.x = THREE.MathUtils.clamp(f.root.position.x, -3.2, 3.2); // cadre portrait verrouillé
      pose(f, elapsed + (f.team === 'boys' ? 1.3 : 0), dt);
      f.aura.material.opacity = 0.28 + Math.sin(elapsed * 4 + (f.team === 'boys' ? 2 : 0)) * 0.1;
      f.aura.scale.setScalar(1 + Math.sin(elapsed * 3) * 0.05);
    });
    // Frontière électrique : suit la domination (±4,2) mais reste derrière les
    // combattants (qui se battent à ±3,2) pour ne jamais les séparer.
    const fx = (G.territory / 100) * 4.2;
    const flicker = Math.sin(elapsed * 23) * 0.06 + Math.sin(elapsed * 57) * 0.04;
    frontier.position.x += (fx + flicker - frontier.position.x) * 0.08;
    wallMat.opacity = 0.08 + Math.abs(Math.sin(elapsed * 9)) * 0.06;
    arcs.forEach((a, i) => {
      const pts = a.geometry.attributes.position;
      for (let j = 1; j < pts.count; j++) pts.setX(j, (Math.random() - 0.5) * 0.35 * (j / pts.count));
      pts.needsUpdate = true;
      a.material.opacity = 0.55 + Math.sin(elapsed * 14 + i) * 0.35;
    });
    eGround.material.opacity = 0.35 + Math.sin(elapsed * 11) * 0.18;
    // Particules
    for (let i = 0; i < MAXP; i++) {
      if (pLife[i] <= 0) continue;
      pLife[i] -= dt;
      if (pLife[i] <= 0) { pPos[i * 3 + 1] = -50; continue; }
      pVel[i].y -= 5.5 * dt;
      pPos[i * 3] += pVel[i].x * dt; pPos[i * 3 + 1] += pVel[i].y * dt; pPos[i * 3 + 2] += pVel[i].z * dt;
      if (pPos[i * 3 + 1] < 0.14) { pPos[i * 3 + 1] = 0.14; pVel[i].y *= -0.35; }
    }
    pGeo.attributes.position.needsUpdate = true;
    if (shockT < 0.6) {
      shockT += dt;
      shock.scale.setScalar(1 + shockT * 14);
      shock.material.opacity = Math.max(0, 0.85 * (1 - shockT / 0.6));
    } else shock.material.opacity = 0;
    // Foule qui danse doucement
    crowd.forEach(m => { m.position.y += Math.sin(elapsed * 3 + m.userData.ph) * 0.0012; });
    // Lumières d'ambiance pulsées selon le camp qui mène
    pinkGlow.intensity = 14 + Math.max(0, -G.territory) * 0.12 + Math.sin(elapsed * 5) * 2;
    blueGlow.intensity = 14 + Math.max(0, G.territory) * 0.12 + Math.sin(elapsed * 5 + 2) * 2;
    // Caméra portrait verrouillée + micro-vibration d'impact (camShake, décroissante).
    if (camShake > 0.002) {
      camera.position.set(
        (Math.random() - 0.5) * camShake,
        CAM.y + Math.sin(elapsed * 0.5) * 0.1 + (Math.random() - 0.5) * camShake,
        CAM.z);
      camShake *= Math.pow(0.02, dt);
    } else {
      camera.position.set(0, CAM.y + Math.sin(elapsed * 0.5) * 0.1, CAM.z);
    }
    camera.lookAt(frontier.position.x * 0.12, CAM.lookY, 0);
    drawConfetti(dt);
    renderer.render(scene, camera);
  }
  tick();
  announce('PRÊTES ? 🥊', 'gold', 1400);
  if (OPT.auto) {
    setTimeout(() => announce('LES GIRLS ET LES BOYS COMBATTENT !', 'pink', 1600), 1500);
    addFeed('🎮 Bienvenue dans l’arène ! Envoyez <b>G</b> ou <b>B</b> pour combattre.', 'girls');
  } else {
    setTimeout(() => announce('🔴 LIVE RÉEL — EN ATTENTE DES VRAIS SPECTATEURS', 'gold', 2200), 1500);
    addFeed('🔴 Mode live réel : aucune simulation. En attente des événements TikTok.', 'girls');
  }
  // API publique (régie + relais externes)
  window.__zba = { G, F, emit, OPT, setState };
}
