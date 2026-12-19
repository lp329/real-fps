import * as THREE from 'three';
import type { MaterialLibrary } from './textures';

export interface SoldierRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  spineLeanPivot: THREE.Group;
  torsoPivot: THREE.Group;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightLeg: THREE.Group;
  rightKnee: THREE.Group;
  rightArm: THREE.Group;
  rightElbow: THREE.Group;
  leftArm: THREE.Group;
  leftElbow: THREE.Group;
  carbineMag: THREE.Mesh;
  muzzleFlash: THREE.Mesh;
  armorMeshes: THREE.Mesh[];
  baseColor: THREE.Color;
  hpBarGroup: THREE.Group;
  hpBarFill: THREE.Mesh;
  telegraphLight: THREE.Mesh;
  baseBodyY: number;
  dispose: () => void;
}

export type SoldierFaction = 'ally' | 'enemy' | 'enemy_heavy';

export function buildSoldierRig(
  faction: SoldierFaction,
  mats: MaterialLibrary,
  showHpBar: boolean
): SoldierRig {
  const geometries: THREE.BufferGeometry[] = [];
  const extraMats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    extraMats.push(m);
    return m;
  };

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  const baseBodyY = -0.075;
  bodyPivot.position.y = baseBodyY;
  root.add(bodyPivot);

  const isHeavy = faction === 'enemy_heavy';
  const s = isHeavy ? 1.08 : 1.0;

  // Grounded military material palette (zero toy-plastic sheen)
  const baseColor =
    faction === 'ally'
      ? new THREE.Color(0x324238) // matte ranger green
      : faction === 'enemy_heavy'
        ? new THREE.Color(0x382825) // dark oxide ballistic armor
        : new THREE.Color(0x2a2d30); // matte slate charcoal

  const gearMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: baseColor.clone(),
      roughness: 0.78,
      metalness: isHeavy ? 0.36 : 0.14,
    })
  );

  const bduMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: faction === 'ally' ? 0x3b3e33 : faction === 'enemy_heavy' ? 0x262422 : 0x232628,
      roughness: 0.92,
      metalness: 0.03,
    })
  );

  const rigFabricMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: faction === 'ally' ? 0x4c4839 : faction === 'enemy_heavy' ? 0x3a322c : 0x34312c,
      roughness: 0.89,
      metalness: 0.05,
    })
  );

  const gloveMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b1c1e,
      roughness: 0.72,
      metalness: 0.12,
    })
  );

  const skinMaskMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262422, // tactical balaclava
      roughness: 0.94,
      metalness: 0.02,
    })
  );

  // Subtle muted metallic NVG optical coating (replaces harsh glowing red bar)
  const nvgLensMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: faction === 'ally' ? 0x123228 : faction === 'enemy_heavy' ? 0x332010 : 0x2b1718,
      emissive: faction === 'ally' ? 0x1b7a58 : faction === 'enemy_heavy' ? 0x8a4b12 : 0x611c1c,
      emissiveIntensity: 0.34,
      roughness: 0.12,
      metalness: 0.88,
    })
  );

  const accentColor = faction === 'ally' ? 0x38bdf8 : faction === 'enemy_heavy' ? 0xd97706 : 0xc0392b;
  const iffPatchMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 0.18,
      roughness: 0.7,
      metalness: 0.1,
    })
  );

  // Soft grounded contact shadow beneath boots
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: mats.contactShadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const shadowPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.24, 1.24)), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.015;
  root.add(shadowPlane);

  // --- Articulated Legs (Hip -> Thigh -> Knee Pad -> Shin -> Boot) ---
  const buildLeg = (xOff: number, hipPitch: number, kneePitch: number): { hip: THREE.Group; knee: THREE.Group } => {
    const hip = new THREE.Group();
    hip.position.set(xOff, 0.92, 0);
    hip.rotation.x = hipPitch;

    const hipJoint = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.092 * s, 10, 8)), bduMat);
    hip.add(hipJoint);

    const thigh = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.086 * s, 0.28, 6, 10)), bduMat);
    thigh.position.set(0, -0.21, 0);
    thigh.castShadow = true;
    hip.add(thigh);

    // Thigh rig straps
    const strapTop = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.091 * s, 0.089 * s, 0.024, 10)), mats.gunPolymer);
    strapTop.position.set(0, -0.14, 0);
    const strapLow = strapTop.clone();
    strapLow.position.set(0, -0.28, 0);
    hip.add(strapTop, strapLow);

    if (xOff > 0) {
      // Drop-leg Kydex sidearm holster + visible pistol grip
      const holster = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.14, 0.078)), mats.gunPolymer);
      holster.position.set(0.098 * s, -0.21, 0.008);
      const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.068, 0.036)), mats.steelDark);
      grip.position.set(0.098 * s, -0.125, -0.012);
      grip.rotation.x = -0.28;
      hip.add(holster, grip);
    } else {
      // Left leg med/tourniquet cargo pouch
      const cargo = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042, 0.13, 0.105)), rigFabricMat);
      cargo.position.set(-0.095 * s, -0.21, 0.005);
      hip.add(cargo);
    }

    const knee = new THREE.Group();
    knee.position.set(0, -0.43, 0);
    knee.rotation.x = kneePitch;
    hip.add(knee);

    // Molded hard-shell knee pad
    const kneePad = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.068 * s, 10, 8)), mats.gunPolymer);
    kneePad.scale.set(0.95, 1.15, 0.62);
    kneePad.position.set(0, 0.012, 0.072);
    knee.add(kneePad);

    const shin = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.07 * s, 0.25, 6, 10)), bduMat);
    shin.position.set(0, -0.205, 0);
    shin.castShadow = true;
    knee.add(shin);

    // Lace-up combat boot with lug sole
    const ankle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.066, 0.074, 0.12, 10)), gloveMat);
    ankle.position.set(0, -0.365, 0);
    ankle.castShadow = true;
    const foot = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.056, 0.135, 5, 8)), gloveMat);
    foot.rotation.x = Math.PI / 2;
    foot.scale.set(1.06, 1.0, 0.8);
    foot.position.set(0, -0.415, 0.065);
    foot.castShadow = true;
    const sole = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.115, 0.022, 0.22)), mats.gunPolymer);
    sole.position.set(0, -0.445, 0.055);
    knee.add(ankle, foot, sole);

    return { hip, knee };
  };

  const lLeg = buildLeg(-0.145 * s, -0.26, 0.4);
  const rLeg = buildLeg(0.145 * s, 0.14, 0.26);
  bodyPivot.add(lLeg.hip, rLeg.hip);

  // --- Pelvis, War Belt & Dump Pouch ---
  const pelvis = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.138 * s, 0.135 * s, 6, 12)), bduMat);
  pelvis.rotation.z = Math.PI / 2;
  pelvis.scale.set(1.0, 1.0, 0.82);
  pelvis.position.set(0, 0.94, 0);
  pelvis.castShadow = true;
  bodyPivot.add(pelvis);

  const belt = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.19 * s, 0.185 * s, 0.074, 14)), mats.gunPolymer);
  belt.scale.set(1.12, 1, 0.82);
  belt.position.y = 0.99;
  const buckle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.058, 0.052, 0.022)), mats.steelDark);
  buckle.position.set(0, 0.99, 0.155);
  const dumpPouch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.125, 0.052)), rigFabricMat);
  dumpPouch.position.set(-0.14 * s, 0.92, -0.155);
  bodyPivot.add(belt, buckle, dumpPouch);

  // --- Spine Lean Pivot (handles left/right cover peek leaning!) ---
  const spineLeanPivot = new THREE.Group();
  spineLeanPivot.position.set(0, 1.01, 0);
  bodyPivot.add(spineLeanPivot);

  // --- Torso Pivot (bladed forward combat stance) ---
  const torsoPivot = new THREE.Group();
  torsoPivot.rotation.set(0.12, -0.16, 0);
  spineLeanPivot.add(torsoPivot);

  const chestCore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22 * s, 0.172 * s, 0.46, 14)), bduMat);
  chestCore.scale.set(1.08, 1.0, 0.72);
  chestCore.position.y = 0.25;
  chestCore.castShadow = true;
  chestCore.receiveShadow = true;
  torsoPivot.add(chestCore);

  // Contoured Ballistic Plate Carrier + Cummerbund
  const carrier = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.215 * s, 0.188 * s, 0.36, 12)), gearMat);
  carrier.scale.set(1.09, 1.0, 0.82);
  carrier.position.set(0, 0.27, 0.01);
  carrier.castShadow = true;
  torsoPivot.add(carrier);

  // Front armored ballistic plate + MOLLE triple mag pouches + admin pouch
  const frontPlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.25 * s, 0.27, 0.048)), mats.steelDark);
  frontPlate.position.set(0, 0.29, 0.158);
  const backPlate = frontPlate.clone();
  backPlate.position.set(0, 0.29, -0.155);
  torsoPivot.add(frontPlate, backPlate);

  for (const px of [-0.088, 0, 0.088]) {
    const pouch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.064, 0.132, 0.052)), rigFabricMat);
    pouch.position.set(px * s, 0.175, 0.19);
    const magTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046, 0.036, 0.026)), mats.gunPolymer);
    magTop.position.set(px * s, 0.245, 0.19);
    torsoPivot.add(pouch, magTop);
  }

  // Chest admin pouch & PTT comms radio on left shoulder
  const adminPouch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.145, 0.072, 0.036)), rigFabricMat);
  adminPouch.position.set(0, 0.34, 0.182);
  const radio = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.11, 0.036)), mats.gunPolymer);
  radio.position.set(-0.155 * s, 0.35, 0.155);
  const antenna = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.005, 0.008, 0.44, 6)), mats.steelDark);
  antenna.position.set(0.115 * s, 0.56, -0.22);
  torsoPivot.add(adminPouch, radio, antenna);

  // Heavy operators get throat guard + layered shoulder pauldrons
  const shoulderGeo = trackGeo(new THREE.SphereGeometry(0.098 * s, 12, 10));
  const shL = new THREE.Mesh(shoulderGeo, gearMat);
  shL.position.set(-0.242 * s, 0.43, 0.01);
  shL.castShadow = true;
  const shR = shL.clone();
  shR.position.x = 0.242 * s;
  torsoPivot.add(shL, shR);

  if (isHeavy) {
    const pauldronGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.13, 0.16));
    const pL = new THREE.Mesh(pauldronGeo, gearMat);
    pL.position.set(-0.285 * s, 0.38, 0.01);
    pL.rotation.z = 0.22;
    const pR = pL.clone();
    pR.position.x = 0.285 * s;
    pR.rotation.z = -0.22;
    const throatGuard = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.145, 0.175, 0.085, 12)), gearMat);
    throatGuard.position.set(0, 0.48, 0.03);
    torsoPivot.add(pL, pR, throatGuard);
  }

  // Hydration pack & rolled tarp on back
  const pack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24 * s, 0.33, 0.12)), rigFabricMat);
  pack.position.set(0, 0.295, -0.2);
  pack.castShadow = true;
  const bedroll = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.052, 0.052, 0.28, 10)), mats.gunCamo);
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 0.115, -0.225);
  torsoPivot.add(pack, bedroll);

  // Subtle muted shoulder IFF patches (tactical readability without glowing neon)
  const patchGeo = trackGeo(new THREE.BoxGeometry(0.016, 0.044, 0.068));
  const patchL = new THREE.Mesh(patchGeo, iffPatchMat);
  patchL.position.set(-0.32 * s, 0.42, 0.01);
  const patchR = patchL.clone();
  patchR.position.x = 0.32 * s;
  torsoPivot.add(patchL, patchR);

  // --- Neck Gaiter, Balaclava Head, Ops-Core Helmet & Multi-Tube NVGs ---
  const neckCollar = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.11, 0.038, 8, 14)), rigFabricMat);
  neckCollar.rotation.x = Math.PI / 2;
  neckCollar.position.set(0, 0.5, 0.01);
  torsoPivot.add(neckCollar);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.635, 0.02);
  headGroup.rotation.set(-0.1, 0.16, 0);
  torsoPivot.add(headGroup);

  const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.136, 16, 14)), skinMaskMat);
  head.scale.set(0.92, 1.07, 1.0);
  head.castShadow = true;
  headGroup.add(head);

  // Ops-Core FAST ballistic helmet shell
  const helmet = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.162, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.58)),
    gearMat
  );
  helmet.scale.set(1.01, 1.02, 1.09);
  helmet.position.set(0, 0.028, -0.014);
  helmet.rotation.x = -0.16;
  helmet.castShadow = true;
  headGroup.add(helmet);

  // Helmet rear battery counterweight pack & side ARC rails
  const counterweight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.068, 0.052)), rigFabricMat);
  counterweight.position.set(0, 0.045, -0.17);
  const railGeo = trackGeo(new THREE.BoxGeometry(0.016, 0.028, 0.14));
  const railL = new THREE.Mesh(railGeo, mats.gunPolymer);
  railL.position.set(-0.155, 0.055, -0.01);
  const railR = railL.clone();
  railR.position.x = 0.155;
  headGroup.add(counterweight, railL, railR);

  // Tactical comms ear-pro headset + boom mic
  const cupGeo = trackGeo(new THREE.CapsuleGeometry(0.04, 0.026, 4, 8));
  const cupL = new THREE.Mesh(cupGeo, mats.gunPolymer);
  cupL.rotation.z = Math.PI / 2;
  cupL.position.set(-0.146, 0.005, 0);
  const cupR = cupL.clone();
  cupR.position.x = 0.146;
  const micBoom = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.004, 0.004, 0.125, 6)), mats.steelDark);
  micBoom.rotation.z = Math.PI / 2 - 0.35;
  micBoom.rotation.y = 0.65;
  micBoom.position.set(-0.105, -0.032, 0.088);
  headGroup.add(cupL, cupR, micBoom);

  // Wilcox NVG Mount + Flip-Down Tactical Night Vision Goggles!
  const nvgShroud = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.058, 0.048, 0.03)), mats.steelDark);
  nvgShroud.position.set(0, 0.098, 0.148);
  const nvgArm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.058, 0.068)), mats.gunMetal);
  nvgArm.position.set(0, 0.072, 0.175);
  nvgArm.rotation.x = 0.42;
  const nvgBridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(isHeavy ? 0.145 : 0.095, 0.024, 0.042)), mats.gunMetal);
  nvgBridge.position.set(0, 0.032, 0.19);
  headGroup.add(nvgShroud, nvgArm, nvgBridge);

  // Heavy operators get quad-tube panoramic GPNVG-18; regular soldiers get dual-tube PVS-31
  const tubeOffsets = isHeavy ? [-0.064, -0.024, 0.024, 0.064] : [-0.034, 0.034];
  const tubeGeo = trackGeo(new THREE.CylinderGeometry(0.017, 0.019, 0.092, 10));
  const lensGeo = trackGeo(new THREE.CircleGeometry(0.0145, 10));
  for (const tx of tubeOffsets) {
    const tube = new THREE.Mesh(tubeGeo, mats.gunPolymer);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(tx, 0.018, 0.195);
    const lens = new THREE.Mesh(lensGeo, nvgLensMat);
    lens.position.set(tx, 0.018, 0.242);
    headGroup.add(tube, lens);
  }

  // Lower ballistic dust goggles / visor strap contour
  const eyeMask = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.165, 0.046, 0.028)), mats.gunPolymer);
  eyeMask.position.set(0, 0.016, 0.125);
  headGroup.add(eyeMask);

  // --- Articulated Right Firing Arm (Shoulder -> Elbow -> Forearm -> Gloved Hand -> Carbine) ---
  const rightArm = new THREE.Group();
  rightArm.position.set(0.22 * s, 0.42, 0.02);
  rightArm.rotation.set(0.06, 0.16, 0);
  torsoPivot.add(rightArm);

  const rUpper = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.062 * s, 0.19, 5, 8)), bduMat);
  rUpper.rotation.x = Math.PI / 2 - 0.36;
  rUpper.position.set(-0.02, -0.068, 0.125);
  rUpper.castShadow = true;
  rightArm.add(rUpper);

  const rightElbow = new THREE.Group();
  rightElbow.position.set(-0.04, -0.128, 0.235);
  rightArm.add(rightElbow);

  const rElbowPad = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.056, 8, 8)), mats.gunPolymer);
  const rForearm = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.05 * s, 0.17, 5, 8)), bduMat);
  rForearm.rotation.x = Math.PI / 2 + 0.12;
  rForearm.position.set(-0.03, 0.025, 0.105);
  rForearm.castShadow = true;
  const rHand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.054, 0.056, 0.068)), gloveMat);
  rHand.position.set(-0.048, 0.055, 0.175);
  rightElbow.add(rElbowPad, rForearm, rHand);

  // Soldier Carbine with removable mag mesh (animated on reload!)
  const carbine = new THREE.Group();
  carbine.position.set(-0.05, 0.075, 0.18);
  const receiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.084, 0.42)), mats.gunMetal);
  const handguard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046, 0.058, 0.22)), mats.gunCamo);
  handguard.position.set(0, 0.008, 0.26);
  const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.013, 0.016, 0.34, 10)), mats.steelDark);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.014, 0.38);
  const suppressor = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.019, 0.019, 0.12, 10)), mats.gunPolymer);
  suppressor.rotation.x = Math.PI / 2;
  suppressor.position.set(0, 0.014, 0.56);
  const stock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042, 0.092, 0.19)), mats.gunPolymer);
  stock.position.set(0, -0.01, -0.28);
  const optic = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.046, 0.074)), mats.gunPolymer);
  optic.position.set(0, 0.064, -0.02);
  const carbineMag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.165, 0.056)), mats.gunPolymer);
  carbineMag.rotation.x = -0.18;
  carbineMag.position.set(0, -0.11, 0.065);

  const flashMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: mats.muzzleFlashTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const muzzleFlash = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.38, 0.38)), flashMat);
  muzzleFlash.position.set(0, 0.014, isHeavy ? 0.65 : 0.62);
  muzzleFlash.visible = false;

  const telegraphLight = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.055, 8, 8)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xffa620, transparent: true, opacity: 0 }))
  );
  telegraphLight.position.set(0, 0.014, 0.59);

  carbine.add(receiver, handguard, barrel, stock, optic, carbineMag, muzzleFlash, telegraphLight);
  if (isHeavy) carbine.add(suppressor);
  rightElbow.add(carbine);

  // --- Articulated Left Support Arm (Shoulder -> Elbow -> Forearm -> Gloved Hand) ---
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.22 * s, 0.42, 0.03);
  leftArm.rotation.set(0.06, 0.16, 0);
  torsoPivot.add(leftArm);

  const lUpper = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.06 * s, 0.21, 5, 8)), bduMat);
  lUpper.rotation.set(1.18, 0, -0.56);
  lUpper.position.set(0.088, -0.105, 0.155);
  lUpper.castShadow = true;
  leftArm.add(lUpper);

  const leftElbow = new THREE.Group();
  leftElbow.position.set(0.155, -0.145, 0.285);
  leftArm.add(leftElbow);

  const lElbowPad = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.052, 8, 8)), mats.gunPolymer);
  const lForearm = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.049 * s, 0.2, 5, 8)), bduMat);
  lForearm.rotation.set(1.42, 0, -0.82);
  lForearm.position.set(0.095, 0.045, 0.125);
  lForearm.castShadow = true;
  const lHand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.052, 0.052, 0.066)), gloveMat);
  lHand.position.set(0.18, 0.095, 0.21);
  leftElbow.add(lElbowPad, lForearm, lHand);

  // Compact overhead IFF / HP bar (allies / squad mode)
  const hpBarGroup = new THREE.Group();
  hpBarGroup.position.set(0, 2.02, 0);
  const barBg = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.62, 0.06)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0x090c10, transparent: true, opacity: 0.72, side: THREE.DoubleSide }))
  );
  const fillGeo = trackGeo(new THREE.PlaneGeometry(0.58, 0.036));
  fillGeo.translate(0.29, 0, 0);
  const hpBarFill = new THREE.Mesh(
    fillGeo,
    trackMat(new THREE.MeshBasicMaterial({ color: accentColor, side: THREE.DoubleSide }))
  );
  hpBarFill.position.set(-0.29, 0, 0.004);
  hpBarGroup.add(barBg, hpBarFill);
  hpBarGroup.visible = showHpBar;
  root.add(hpBarGroup);

  return {
    root,
    bodyPivot,
    spineLeanPivot,
    torsoPivot,
    headGroup,
    leftLeg: lLeg.hip,
    leftKnee: lLeg.knee,
    rightLeg: rLeg.hip,
    rightKnee: rLeg.knee,
    rightArm,
    rightElbow,
    leftArm,
    leftElbow,
    carbineMag,
    muzzleFlash,
    armorMeshes: [carrier, helmet],
    baseColor,
    hpBarGroup,
    hpBarFill,
    telegraphLight,
    baseBodyY,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      extraMats.forEach((m) => m.dispose());
    },
  };
}
