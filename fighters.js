import * as THREE from 'three';

// Personnages chibi boxe construits procéduralement d'après les références visuelles
// (tête expressive, gants démesurés, tenue de ring). Aucun GLB externe : les modèles
// sont entièrement générés en code, donc libres de droits et légers.
function mat(color, rough = 0.55) { return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.04 }); }
function mesh(geo, color, x = 0, y = 0, z = 0, rough) {
  const m = new THREE.Mesh(geo, mat(color, rough)); m.position.set(x, y, z); m.castShadow = true; return m;
}
const box = (w, h, d, c, x, y, z, r) => mesh(new THREE.BoxGeometry(w, h, d), c, x, y, z, r);
const sph = (r, c, x, y, z, sx = 1, sy = 1, sz = 1, rough) => {
  const m = mesh(new THREE.SphereGeometry(r, 28, 22), c, x, y, z, rough); m.scale.set(sx, sy, sz); return m;
};
const cyl = (rt, rb, h, c, x, y, z, rough) => mesh(new THREE.CylinderGeometry(rt, rb, h, 20), c, x, y, z, rough);
const cone = (r, h, c, x, y, z, rough) => mesh(new THREE.ConeGeometry(r, h, 20), c, x, y, z, rough);
const caps = (r, h, c, x, y, z, rough) => mesh(new THREE.CapsuleGeometry(r, h, 6, 14), c, x, y, z, rough);

function textSprite(text, color) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const x = c.getContext('2d');
  x.font = '1000 72px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 16; x.strokeStyle = 'rgba(0,0,0,0.85)'; x.strokeText(text, 256, 66);
  x.fillStyle = color; x.fillText(text, 256, 66);
  const tex = new THREE.CanvasTexture(c);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(1.9, 0.48, 1); s.position.y = 2.85; return s;
}

function createArm(skin, gloveCol, cuffCol) {
  const shoulder = new THREE.Group();
  shoulder.add(caps(0.115, 0.22, skin, 0, -0.15, 0));                 // haut de bras musclé
  const elbow = new THREE.Group(); elbow.position.y = -0.32; shoulder.add(elbow);
  elbow.add(caps(0.095, 0.2, skin, 0, -0.13, 0));                     // avant-bras
  const hand = new THREE.Group(); hand.position.y = -0.28; elbow.add(hand);
  const cuff = cyl(0.13, 0.145, 0.16, cuffCol, 0, -0.02, 0); hand.add(cuff);
  const glove = sph(0.23, gloveCol, 0, -0.2, 0.03, 1, 1.18, 1.05, 0.35); hand.add(glove);
  hand.add(sph(0.1, gloveCol, 0.13, -0.14, 0.1, 1, 1.3, 1, 0.35));    // pouce
  hand.add(sph(0.16, 0xffffff, 0, -0.34, 0.05, 1, 0.55, 1, 0.4));      // liseré bas du gant
  return { shoulder, elbow, hand };
}

function createLeg(skin, shortCol, shoeCol, sockCol, isGirls) {
  const hip = new THREE.Group();
  hip.add(caps(0.13, 0.2, isGirls ? skin : shortCol, 0, -0.16, 0));
  if (!isGirls) hip.add(cyl(0.17, 0.2, 0.3, shortCol, 0, -0.2, 0));   // short large jaune
  else hip.add(cyl(0.15, 0.17, 0.24, shortCol, 0, -0.17, 0));         // short rose
  const knee = new THREE.Group(); knee.position.y = -0.36; hip.add(knee);
  knee.add(caps(0.095, 0.18, skin, 0, -0.13, 0));
  if (sockCol !== null) knee.add(cyl(0.105, 0.11, 0.16, sockCol, 0, -0.3, 0)); // chaussette
  const shoe = new THREE.Group(); shoe.position.set(0, -0.42, 0.04); knee.add(shoe);
  shoe.add(sph(0.13, shoeCol, 0, 0, 0.06, 1.05, 0.72, 1.7, 0.4));
  shoe.add(box(0.24, 0.06, 0.42, shoeCol, 0, -0.08, 0.06));
  shoe.add(box(0.25, 0.035, 0.44, 0xffffff, 0, -0.12, 0.06));
  for (let i = 0; i < 3; i++) shoe.add(box(0.15, 0.025, 0.045, 0x222233, 0, 0.1 - i * 0.012, 0.17 - i * 0.07));
  return { hip, knee };
}

export function createFighter(team) {
  const isG = team === 'girls';
  const skin = isG ? 0xf2c49b : 0xd99b6c;
  const gloveCol = isG ? 0xe81e5c : 0x1c4fd8;
  const accent = isG ? 0xff2e88 : 0xffd21f;

  const root = new THREE.Group();
  const body = new THREE.Group(); body.position.y = 1.02; root.add(body);

  // Bassin / short de ring
  body.add(cyl(0.3, 0.33, 0.26, isG ? 0xff2e88 : 0xffd21f, 0, -0.02, 0));
  body.add(cyl(0.335, 0.345, 0.13, isG ? 0xe81e5c : 0x1c4fd8, 0, 0.13, 0)); // ceinture
  if (!isG) body.add(box(0.2, 0.1, 0.03, 0xffffff, 0, 0.13, 0.33));          // écusson ceinture

  // Torse : Girls = haut crème à fines bretelles ; Boys = torse nu musclé + bretelles bleues
  const torso = new THREE.Group(); torso.position.y = 0.14; body.add(torso);
  if (isG) {
    torso.add(cyl(0.27, 0.24, 0.42, 0xfff3e2, 0, 0.22, 0, 0.7));
    torso.add(box(0.09, 0.3, 0.05, 0xfff3e2, -0.17, 0.36, 0.16));
    torso.add(box(0.09, 0.3, 0.05, 0xfff3e2, 0.17, 0.36, 0.16));
    torso.add(sph(0.2, skin, 0, 0.34, 0.1, 1.25, 0.55, 0.7));               // clavicule/peau
  } else {
    torso.add(sph(0.3, skin, 0, 0.26, 0, 1.15, 0.95, 0.78, 0.5));           // pecs
    torso.add(sph(0.16, skin, -0.15, 0.12, 0.16, 1, 0.8, 0.6, 0.5));
    torso.add(sph(0.16, skin, 0.15, 0.12, 0.16, 1, 0.8, 0.6, 0.5));
    torso.add(cyl(0.2, 0.23, 0.2, skin, 0, 0.42, 0, 0.5));                  // cou épais
    torso.add(box(0.09, 0.34, 0.05, 0x1c4fd8, -0.22, 0.3, 0.17));            // bretelle
    torso.add(box(0.09, 0.34, 0.05, 0x1c4fd8, 0.22, 0.3, 0.17));
  }

  // Tête expressive (grosse tête chibi)
  const headG = new THREE.Group(); headG.position.y = 0.52; torso.add(headG);
  headG.add(sph(0.34, skin, 0, 0.22, 0, 1, 1.08, 0.95, 0.5));               // crâne
  headG.add(sph(0.1, skin, -0.33, 0.18, 0)); headG.add(sph(0.1, skin, 0.33, 0.18, 0)); // oreilles
  // Yeux : blanc + iris + pupille + reflet
  [-0.13, 0.13].forEach(x => {
    headG.add(sph(0.105, 0xffffff, x, 0.24, 0.27, 1, 1.25, 0.45, 0.25));
    headG.add(sph(0.062, isG ? 0x2e7d4f : 0x5a3312, x, 0.22, 0.32, 1, 1.25, 0.4, 0.3));
    headG.add(sph(0.032, 0x141018, x, 0.22, 0.345, 1, 1.25, 0.4, 0.3));
    headG.add(sph(0.018, 0xffffff, x + 0.025, 0.28, 0.355, 1, 1, 0.5, 0.2));
    const brow = box(0.17, 0.045, 0.04, 0x3a2a20, x, 0.4, 0.3);             // sourcil déterminé
    brow.rotation.z = x < 0 ? -0.42 : 0.42; headG.add(brow);
  });
  headG.add(sph(0.055, skin, 0, 0.1, 0.33, 1, 0.8, 0.7, 0.5));              // nez
  if (isG) {
    headG.add(sph(0.07, 0xff9ecb, -0.21, 0.08, 0.24, 1, 0.6, 0.5, 0.6));    // joues rosées
    headG.add(sph(0.07, 0xff9ecb, 0.21, 0.08, 0.24, 1, 0.6, 0.5, 0.6));
    const smirk = mesh(new THREE.TorusGeometry(0.09, 0.02, 8, 20, 1.9), 0xa84a5e, 0.02, 0.02, 0.31);
    smirk.rotation.z = 2.45; headG.add(smirk);                              // sourire malicieux
  } else {
    const grin = box(0.24, 0.1, 0.03, 0xffffff, 0, 0.0, 0.3, 0.3);          // grand sourire dents serrées
    grin.rotation.x = 0.15; headG.add(grin);
    headG.add(box(0.26, 0.03, 0.03, 0x6e3a26, 0, 0.055, 0.3));
  }
  // Cheveux
  if (isG) {
    const hairCol = 0xf7dd8a;
    headG.add(sph(0.355, hairCol, 0, 0.3, -0.05, 1, 0.85, 1, 0.38));       // masse blonde
    headG.add(sph(0.3, hairCol, 0, 0.34, 0.08, 1, 0.7, 0.8, 0.38));         // frange
    [-0.3, 0.3].forEach(x => { const s = cone(0.09, 0.42, hairCol, x, 0.12, 0.12, 0.38); s.rotation.x = Math.PI; s.rotation.z = x < 0 ? 0.25 : -0.25; headG.add(s); });
    const tail = new THREE.Group(); tail.position.set(-0.08, 0.42, -0.26); headG.add(tail);
    tail.add(sph(0.1, 0xff2e88, 0, -0.02, 0));                             // chouchou rose
    const pt = caps(0.1, 0.42, hairCol, 0, -0.32, -0.1, 0.38); tail.add(pt);
    const tip = cone(0.09, 0.3, hairCol, 0, -0.66, -0.16, 0.38); tip.rotation.x = Math.PI - 0.4; tail.add(tip);
    headG.add(sph(0.13, hairCol, -0.28, -0.08, -0.1, 1, 1.5, 1, 0.38));    // longue mèche latérale
    headG.userData.tail = tail;
  } else {
    const hairCol = 0x4a2c1a;
    headG.add(sph(0.35, 0x2e1c12, 0, 0.28, -0.04, 1, 0.88, 1, 0.42));       // dégradé côtés
    headG.add(sph(0.28, hairCol, 0, 0.38, 0.06, 1.05, 0.8, 0.9, 0.38));     // dessus
    const quiff = sph(0.17, hairCol, 0.05, 0.56, 0.16, 1.15, 0.75, 1.1, 0.38); quiff.rotation.x = -0.4; headG.add(quiff);
    const spike = cone(0.1, 0.3, hairCol, -0.08, 0.62, 0.1, 0.38); spike.rotation.z = 0.5; spike.rotation.x = -0.3; headG.add(spike);
    const spike2 = cone(0.09, 0.26, hairCol, 0.16, 0.6, 0.14, 0.38); spike2.rotation.z = -0.35; spike2.rotation.x = -0.35; headG.add(spike2);
  }

  // Bras avec gros gants
  const armL = createArm(skin, gloveCol, isG ? 0x33334a : 0xffd21f);
  const armR = createArm(skin, gloveCol, isG ? 0x33334a : 0xffd21f);
  armL.shoulder.position.set(-0.34, 0.4, 0); armR.shoulder.position.set(0.34, 0.4, 0);
  torso.add(armL.shoulder, armR.shoulder);

  // Jambes
  const legL = createLeg(skin, isG ? 0xff2e88 : 0xffd21f, isG ? 0xff2e88 : 0xffd21f, isG ? null : 0x1c4fd8, isG);
  const legR = createLeg(skin, isG ? 0xff2e88 : 0xffd21f, isG ? 0xff2e88 : 0xffd21f, isG ? null : 0x1c4fd8, isG);
  legL.hip.position.set(-0.15, -0.12, 0); legR.hip.position.set(0.15, -0.12, 0);
  body.add(legL.hip, legR.hip);

  // Aura au sol + nom d'équipe flottant
  const aura = new THREE.Mesh(new THREE.CircleGeometry(0.8, 36),
    new THREE.MeshBasicMaterial({ color: isG ? 0xff2e88 : 0x2e7bff, transparent: true, opacity: 0.35 }));
  aura.rotation.x = -Math.PI / 2; aura.position.y = 0.02; root.add(aura);
  root.add(textSprite(isG ? '🌸 GIRLS' : '⚡ BOYS', isG ? '#ff7ab8' : '#6db9ff'));

  return { team, root, body, torso, headG, armL, armR, legL, legR, aura,
    state: 'idle', stateT: 0, hp: 100, flash: 0 };
}

const P = (o) => Object.assign({
  lean: 0, tz: 0, hx: 0, bob: 0, crouch: 0,
  axL: -0.62, axR: -0.62, azL: 0.3, azR: -0.3, exL: -1.3, exR: -1.3,   // garde de boxe
  lx: 0.18, rx: -0.18, kxL: -0.2, kxR: -0.12,
}, o);

export function pose(f, t, dt = 1 / 60) {
  f.stateT += dt;
  let p;
  const s = f.state;
  switch (s) {
    case 'punch': case 'heavy': case 'electric': case 'elemental': case 'legendary': {
      const a = Math.sin(Math.min(1, f.stateT / 0.24) * Math.PI);
      const big = s !== 'punch';
      p = P({ axR: -1.35 * a - 0.3, exR: -0.08 * a - 0.4, azR: -0.05,
        axL: -0.8, exL: -1.5, lean: a * 0.22, bob: a * 0.04, tz: a * 0.12,
        lx: 0.28, rx: -0.28 });
      if (s === 'electric' || s === 'elemental' || s === 'legendary') {
        p.axL = -0.4 - a * 0.9; p.exL = -0.3; p.azL = 0.25;
        p.lean = a * 0.3; p.crouch = a * 0.08;
      }
      break; }
    case 'kick': {
      const a = Math.sin(Math.min(1, f.stateT / 0.36) * Math.PI);
      p = P({ rx: -1.5 * a - 0.1, kxR: -0.08, lx: 0.12, kxL: -0.1,
        axL: -0.9, axR: -0.2, exL: -1.4, exR: -0.8, lean: -a * 0.18, bob: a * 0.08, crouch: a * 0.06 });
      break; }
    case 'dodge': {
      const a = Math.sin(Math.min(1, f.stateT / 0.32) * Math.PI);
      p = P({ tz: a * 0.5, crouch: a * 0.24, lean: -a * 0.22, hx: a * 0.3,
        axL: -0.4, axR: -0.4, exL: -1.7, exR: -1.7, azL: 0.55, azR: -0.55, lx: 0.3, rx: -0.3 });
      break; }
    case 'hit': {
      const a = Math.max(0, 1 - f.stateT / 0.4);
      p = P({ hx: -a * 0.55, lean: -a * 0.32, tz: a * 0.18, crouch: a * 0.12, bob: -a * 0.06,
        axL: -0.25, axR: -0.25, exL: -0.4, exR: -0.4, azL: 0.85, azR: -0.85 });
      break; }
    case 'block': { // blocage : gants serrés devant le visage, léger recul
      const a = Math.sin(Math.min(1, f.stateT / 0.3) * Math.PI);
      p = P({ axL: -0.85, axR: -0.85, exL: -1.85, exR: -1.85, azL: 0.08, azR: -0.08,
        lean: -a * 0.14, crouch: a * 0.08, hx: a * 0.15 });
      break; }
    case 'approach': { // pas d'approche : avance vers l'adversaire, garde haute
      const w = Math.sin(t * 10);
      p = P({ lx: w * 0.45, rx: -w * 0.45, kxL: -0.15 - Math.max(0, -w) * 0.45, kxR: -0.15 - Math.max(0, w) * 0.45,
        axL: -0.65, axR: -0.65, exL: -1.35, exR: -1.35, lean: 0.12, bob: Math.abs(Math.cos(t * 10)) * 0.05 });
      break; }
    case 'ko': p = P({ lean: -0.9, hx: 0.35, crouch: 0.5, axL: 0.3, axR: 0.3, azL: 1.2, azR: -1.2, exL: -0.3, exR: -0.3, lx: 0.55, rx: -0.45, kxL: -0.5, kxR: -0.3 }); break;
    case 'dance': {
      const b = Math.abs(Math.sin(t * 7));
      p = P({ bob: b * 0.17, tz: Math.sin(t * 7) * 0.2, hx: Math.sin(t * 3.5) * 0.14,
        axL: -2.7 + Math.sin(t * 7) * 0.45, axR: -2.7 + Math.cos(t * 7) * 0.45,
        azL: 0.6, azR: -0.6, exL: -0.35, exR: -0.35,
        lx: Math.sin(t * 7) * 0.4, rx: -Math.sin(t * 7) * 0.4, kxL: -0.25, kxR: -0.25 });
      break; }
    default: { // garde permanente : respiration + jeu de jambes léger
      const b = Math.sin(t * 3.4 + (f.team === 'boys' ? 2.1 : 0));
      const bounce = Math.abs(Math.sin(t * 4.4 + (f.team === 'boys' ? 1 : 0))) * 0.045;
      p = P({ bob: bounce + b * 0.015, lean: 0.08,
        axL: -0.62 + b * 0.07, axR: -0.62 - b * 0.07, exL: -1.3, exR: -1.3,
        hx: Math.sin(t * 1.8) * 0.05, tz: Math.sin(t * 2.3) * 0.04,
        lx: 0.18 + b * 0.05, rx: -0.18 - b * 0.05 });
    }
  }
  const L = (cur, tgt, a = 0.4) => cur + (tgt - cur) * a;
  f.torso.rotation.x = L(f.torso.rotation.x, p.lean);
  f.torso.rotation.z = L(f.torso.rotation.z, p.tz);
  f.body.rotation.z = L(f.body.rotation.z, p.tz * 0.45);
  f.body.position.y = 1.02 - p.crouch + p.bob;
  f.headG.rotation.x = L(f.headG.rotation.x, -p.lean * 0.55 + p.hx);
  f.headG.rotation.z = L(f.headG.rotation.z, -p.tz * 0.45);
  f.armL.shoulder.rotation.x = L(f.armL.shoulder.rotation.x, p.axL);
  f.armR.shoulder.rotation.x = L(f.armR.shoulder.rotation.x, p.axR);
  f.armL.shoulder.rotation.z = L(f.armL.shoulder.rotation.z, p.azL);
  f.armR.shoulder.rotation.z = L(f.armR.shoulder.rotation.z, p.azR);
  f.armL.elbow.rotation.x = L(f.armL.elbow.rotation.x, p.exL);
  f.armR.elbow.rotation.x = L(f.armR.elbow.rotation.x, p.exR);
  f.legL.hip.rotation.x = L(f.legL.hip.rotation.x, p.lx);
  f.legR.hip.rotation.x = L(f.legR.hip.rotation.x, p.rx);
  f.legL.knee.rotation.x = L(f.legL.knee.rotation.x, p.kxL);
  f.legR.knee.rotation.x = L(f.legR.knee.rotation.x, p.kxR);
  if (f.headG.userData.tail) f.headG.userData.tail.rotation.x = 0.3 + Math.sin(t * 4.2) * 0.13 - p.lean;
  if (f.flash > 0) {
    f.flash = Math.max(0, f.flash - dt * 3);
    f.root.traverse(o => { if (o.isMesh && o.material && o.material.emissive) o.material.emissive.setRGB(f.flash * 0.45, f.flash * 0.05, f.flash * 0.05); });
  }
}
export function setState(f, s) { f.state = s; f.stateT = 0; }
