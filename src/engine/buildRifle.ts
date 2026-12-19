import * as THREE from 'three';
import type { OpticType } from '../game';
import type { MaterialLibrary } from './textures';

export interface RifleRig {
  root: THREE.Group;
  gunPivot: THREE.Group;
  magazine: THREE.Group;
  boltCarrier: THREE.Mesh;
  chargingHandle: THREE.Group;
  muzzleFlash: THREE.Group;
  muzzleLight: THREE.PointLight;
  muzzleWorldAnchor: THREE.Object3D;
  ejectionAnchor: THREE.Object3D;
  reticleMat: THREE.MeshBasicMaterial;
  barrelMat: THREE.MeshStandardMaterial;
  hipPos: THREE.Vector3;
  adsPos: THREE.Vector3;
  setOptic: (optic: OpticType) => void;
  setSuppressor: (enabled: boolean) => void;
  dispose: () => void;
}

export function buildAssaultRifle(mats: MaterialLibrary): RifleRig {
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
  const gunPivot = new THREE.Group();
  root.add(gunPivot);

  // Rifle faces -Z in camera space. Optic reticle height sits cleanly at y = +0.095.
  const metal = mats.gunMetal;
  const boltMat = mats.gunBolt;
  const camo = mats.gunCamo;
  const polymer = mats.gunPolymer;

  // --- 1. Upper & Lower Receivers ---
  const upperReceiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.056, 0.24)), metal);
  upperReceiver.position.set(0, 0.012, -0.02);
  gunPivot.add(upperReceiver);

  const lowerReceiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.048, 0.19)), metal);
  lowerReceiver.position.set(0, -0.032, 0.005);
  gunPivot.add(lowerReceiver);

  // Flared magwell
  const magwell = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.048, 0.068)), metal);
  magwell.position.set(0, -0.05, -0.065);
  magwell.rotation.x = 0.08;
  gunPivot.add(magwell);

  // Dust cover / Ejection port frame (right side)
  const portFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.024, 0.082)), polymer);
  portFrame.position.set(0.024, 0.014, -0.032);
  gunPivot.add(portFrame);

  // Recessed silver bolt carrier (slides backward on fire!)
  const boltCarrier = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.008, 0.018, 0.068)), boltMat);
  boltCarrier.position.set(0.0235, 0.014, -0.032);
  gunPivot.add(boltCarrier);

  // Brass deflector wedge behind port
  const deflector = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.012, 0.024, 0.022)), metal);
  deflector.position.set(0.026, 0.014, 0.018);
  deflector.rotation.y = 0.45;
  gunPivot.add(deflector);

  // Forward assist plunger
  const fwdAssist = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.007, 0.008, 0.024, 10)), metal);
  fwdAssist.rotation.x = Math.PI / 2;
  fwdAssist.position.set(0.027, 0.012, 0.055);
  gunPivot.add(fwdAssist);

  // Charging handle (animated backward during reload)
  const chargingHandle = new THREE.Group();
  const chStem = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.016, 0.01, 0.055)), boltMat);
  chStem.position.set(0, 0.036, 0.075);
  const chLatch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.012, 0.018)), metal);
  chLatch.position.set(0, 0.036, 0.105);
  chargingHandle.add(chStem, chLatch);
  gunPivot.add(chargingHandle);

  // Fire selector switch
  const selector = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.01, 0.022)), polymer);
  selector.position.set(0, -0.024, 0.06);
  selector.rotation.x = -0.3;
  gunPivot.add(selector);

  // --- 2. Free-Float M-LOK Handguard & Picatinny Top Rail ---
  const handguard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.052, 0.27)), camo);
  handguard.position.set(0, 0.011, -0.275);
  gunPivot.add(handguard);

  // Chamfered side M-LOK rail strips
  const mlokSlotMat = polymer;
  for (let i = 0; i < 4; i++) {
    const zSlot = -0.18 - i * 0.056;
    const slotL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.005, 0.012, 0.038)), mlokSlotMat);
    slotL.position.set(-0.024, 0.011, zSlot);
    const slotR = slotL.clone();
    slotR.position.x = 0.024;
    gunPivot.add(slotL, slotR);
  }

  // Picatinny rail spine + individual teeth
  const railSpine = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.008, 0.49)), metal);
  railSpine.position.set(0, 0.043, -0.16);
  gunPivot.add(railSpine);

  const toothGeo = trackGeo(new THREE.BoxGeometry(0.031, 0.006, 0.009));
  const toothCount = 22;
  const teethMesh = new THREE.InstancedMesh(toothGeo, metal, toothCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < toothCount; i++) {
    dummy.position.set(0, 0.048, 0.06 - i * 0.022);
    dummy.updateMatrix();
    teethMesh.setMatrixAt(i, dummy.matrix);
  }
  teethMesh.computeBoundingSphere();
  gunPivot.add(teethMesh);

  // --- 3. Barrel, Gas Block & Birdcage Flash Hider (tracked material for heat glow) ---
  const barrelMat = trackMat(metal.clone());
  barrelMat.emissive = new THREE.Color(0xff3808);
  barrelMat.emissiveIntensity = 0;

  const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.011, 0.013, 0.34, 16)), barrelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.012, -0.37);
  gunPivot.add(barrel);

  const gasBlock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.034, 0.036)), polymer);
  gasBlock.position.set(0, 0.018, -0.435);
  gunPivot.add(gasBlock);

  const flashHider = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0155, 0.0145, 0.058, 12)), barrelMat);
  flashHider.rotation.x = Math.PI / 2;
  flashHider.position.set(0, 0.012, -0.555);
  gunPivot.add(flashHider);

  // Muzzle brake vent grooves
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0152, 0.0022, 6, 12)), polymer);
    ring.position.set(0, 0.012, -0.54 - i * 0.014);
    gunPivot.add(ring);
  }

  // Flip-up iron front sight post (folded low)
  const frontSight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.016, 0.032)), metal);
  frontSight.position.set(0, 0.056, -0.39);
  gunPivot.add(frontSight);

  // --- 4. Holographic Red-Dot Optic (centered for ADS) ---
  const opticGroup = new THREE.Group();
  opticGroup.position.set(0, 0.052, -0.025);
  gunPivot.add(opticGroup);

  const opticBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.018, 0.088)), metal);
  opticBase.position.set(0, 0.008, 0);
  opticGroup.add(opticBase);

  // Protective armored hood (left, right, top)
  const hoodL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.046, 0.068)), polymer);
  hoodL.position.set(-0.022, 0.038, 0);
  const hoodR = hoodL.clone();
  hoodR.position.x = 0.022;
  const hoodTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.006, 0.068)), polymer);
  hoodTop.position.set(0, 0.06, 0);
  opticGroup.add(hoodL, hoodR, hoodTop);

  // Side windage/elevation turrets
  const turret = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.01, 10)), boltMat);
  turret.rotation.z = Math.PI / 2;
  turret.position.set(0.028, 0.032, 0.01);
  opticGroup.add(turret);

  // Coated optical glass lens
  const lens = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.038, 0.038)), mats.opticGlass);
  lens.position.set(0, 0.038, -0.018);
  lens.renderOrder = 4;
  opticGroup.add(lens);

  // Crisp glowing red holographic reticle (dot + outer broken ring)
  const reticleMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff3b2f,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
      depthWrite: false,
    })
  );
  const reticleDot = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0014, 12)), reticleMat);
  reticleDot.position.set(0, 0.038, -0.014);
  reticleDot.renderOrder = 10;
  const reticleRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.0062, 0.0072, 24)), reticleMat);
  reticleRing.position.set(0, 0.038, -0.014);
  reticleRing.renderOrder = 10;
  opticGroup.add(reticleDot, reticleRing);

  // --- 4b. 2x Magnified Tactical Scope (swapped in when optic === 'scope_2x') ---
  const scopeGroup = new THREE.Group();
  scopeGroup.position.set(0, 0.052, -0.025);
  scopeGroup.visible = false;
  gunPivot.add(scopeGroup);

  const scopeMount = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.022, 0.115)), metal);
  scopeMount.position.set(0, 0.008, 0);
  const scopeRingF = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.021, 0.0045, 8, 18)), polymer);
  scopeRingF.position.set(0, 0.038, -0.042);
  const scopeRingR = scopeRingF.clone();
  scopeRingR.position.z = 0.042;
  const scopeTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0185, 0.0195, 0.165, 20, 1, true)), metal);
  scopeTube.rotation.x = Math.PI / 2;
  scopeTube.position.set(0, 0.038, 0);
  const scopeBell = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.024, 0.019, 0.052, 20, 1, true)), metal);
  scopeBell.rotation.x = Math.PI / 2;
  scopeBell.position.set(0, 0.038, -0.095);
  const scopeTurretTop = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.016, 12)), boltMat);
  scopeTurretTop.position.set(0, 0.06, -0.005);
  const scopeTurretSide = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.014, 12)), boltMat);
  scopeTurretSide.rotation.z = Math.PI / 2;
  scopeTurretSide.position.set(0.024, 0.038, -0.005);
  const scopeLens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0175, 20)), mats.opticGlass);
  scopeLens.position.set(0, 0.038, -0.015);
  scopeLens.renderOrder = 4;
  const crossMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x22ff99,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
      depthWrite: false,
    })
  );
  const crossH = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.028, 0.0009)), crossMat);
  crossH.position.set(0, 0.038, -0.012);
  crossH.renderOrder = 10;
  const crossV = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.0009, 0.028)), crossMat);
  crossV.position.set(0, 0.038, -0.012);
  crossV.renderOrder = 10;
  const crossDot = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0014, 12)), crossMat);
  crossDot.position.set(0, 0.038, -0.011);
  crossDot.renderOrder = 10;
  scopeGroup.add(scopeMount, scopeRingF, scopeRingR, scopeTube, scopeBell, scopeTurretTop, scopeTurretSide, scopeLens, crossH, crossV, crossDot);

  // --- 5. Tactical PEQ Laser Module & Angled Foregrip ---
  const peqBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.024, 0.068)), camo);
  peqBox.position.set(0.006, 0.061, -0.28);
  const peqLens = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.0045, 10)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xff4020 }))
  );
  peqLens.position.set(0.016, 0.062, -0.315);
  peqLens.rotation.y = Math.PI;
  gunPivot.add(peqBox, peqLens);

  const foregrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.056, 0.034)), polymer);
  foregrip.position.set(0, -0.038, -0.245);
  foregrip.rotation.x = 0.28;
  gunPivot.add(foregrip);

  // --- 6. Curved 30-Round Polymer Magazine (animated on reload) ---
  const magazine = new THREE.Group();
  magazine.position.set(0, -0.066, -0.068);
  const magTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.075, 0.058)), polymer);
  magTop.position.set(0, -0.028, 0);
  magTop.rotation.x = 0.14;
  const magBottom = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.078, 0.058)), polymer);
  magBottom.position.set(0, -0.095, -0.016);
  magBottom.rotation.x = 0.34;
  // Baseplate accent
  const magPlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.012, 0.062)), camo);
  magPlate.position.set(0, -0.132, -0.03);
  magPlate.rotation.x = 0.34;
  magazine.add(magTop, magBottom, magPlate);
  gunPivot.add(magazine);

  // --- 7. Pistol Grip, Trigger Guard & Trigger ---
  const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.105, 0.044)), polymer);
  grip.position.set(0, -0.092, 0.068);
  grip.rotation.x = 0.36;
  gunPivot.add(grip);

  const triggerGuard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.008, 0.052)), metal);
  triggerGuard.position.set(0, -0.072, 0.014);
  const trigger = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.024, 0.01)), boltMat);
  trigger.position.set(0, -0.058, 0.02);
  trigger.rotation.x = 0.25;
  gunPivot.add(triggerGuard, trigger);

  // --- 8. Buffer Tube & Adjustable Crane Stock ---
  const castleNut = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.021, 0.021, 0.02, 12)), metal);
  castleNut.rotation.x = Math.PI / 2;
  castleNut.position.set(0, 0.008, 0.112);
  gunPivot.add(castleNut);

  const bufferTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.18, 12)), metal);
  bufferTube.rotation.x = Math.PI / 2;
  bufferTube.position.set(0, 0.008, 0.205);
  gunPivot.add(bufferTube);

  const stockBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.095, 0.135)), camo);
  stockBody.position.set(0, -0.018, 0.235);
  const stockPad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046, 0.105, 0.018)), polymer);
  stockPad.position.set(0, -0.02, 0.305);
  gunPivot.add(stockBody, stockPad);

  // --- 8b. Removable Tactical Suppressor ---
  const suppressorGroup = new THREE.Group();
  suppressorGroup.position.set(0, 0.012, -0.635);
  suppressorGroup.visible = false;
  const supMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1a1c1f, roughness: 0.56, metalness: 0.72 }));
  const supBody = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0175, 0.0175, 0.165, 18)), supMat);
  supBody.rotation.x = Math.PI / 2;
  const supCollar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.019, 0.019, 0.026, 16)), polymer);
  supCollar.rotation.x = Math.PI / 2;
  supCollar.position.z = 0.072;
  const supCap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.0175, 0.014, 16)), supMat);
  supCap.rotation.x = Math.PI / 2;
  supCap.position.z = -0.086;
  const supBore = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.006, 12)), trackMat(new THREE.MeshBasicMaterial({ color: 0x050506 })));
  supBore.position.z = -0.0935;
  supBore.rotation.y = Math.PI;
  suppressorGroup.add(supBody, supCollar, supCap, supBore);
  gunPivot.add(suppressorGroup);

  // --- 9. Muzzle Flash & Instant PointLight ---
  const muzzleWorldAnchor = new THREE.Object3D();
  muzzleWorldAnchor.position.set(0, 0.012, -0.59);
  gunPivot.add(muzzleWorldAnchor);

  const ejectionAnchor = new THREE.Object3D();
  ejectionAnchor.position.set(0.045, 0.018, -0.032);
  gunPivot.add(ejectionAnchor);

  const muzzleFlash = new THREE.Group();
  muzzleFlash.position.set(0, 0.012, -0.64);
  muzzleFlash.visible = false;

  const flashMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: mats.muzzleFlashTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const flashPlaneA = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.28, 0.28)), flashMat);
  const flashPlaneB = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.28, 0.28)), flashMat);
  flashPlaneB.rotation.y = Math.PI / 2;
  const flashPlaneC = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.22, 0.22)), flashMat);
  flashPlaneC.rotation.z = Math.PI / 4;
  muzzleFlash.add(flashPlaneA, flashPlaneB, flashPlaneC);
  gunPivot.add(muzzleFlash);

  const muzzleLight = new THREE.PointLight(0xffa447, 0, 9, 2);
  muzzleLight.position.set(0, 0.04, -0.68);
  gunPivot.add(muzzleLight);

  // Exact camera-local anchor positions calibrated for the dedicated 50° viewmodel camera
  const hipPos = new THREE.Vector3(0.145, -0.132, -0.44);
  // Optic lens center sits at y = 0.052 + 0.038 = 0.090 in gunPivot space
  const adsPos = new THREE.Vector3(0, -0.090, -0.25);

  root.rotation.order = 'YXZ';
  root.position.copy(hipPos);

  const setOptic = (optic: OpticType) => {
    if (optic === 'scope_2x') {
      opticGroup.visible = false;
      scopeGroup.visible = true;
    } else if (optic === 'holo') {
      opticGroup.visible = true;
      scopeGroup.visible = false;
      reticleRing.visible = true;
      reticleRing.scale.setScalar(1.38);
      reticleDot.scale.setScalar(0.9);
      opticGroup.scale.set(1.18, 1.04, 1.15);
      reticleMat.color.setHex(0xff5a26);
    } else {
      opticGroup.visible = true;
      scopeGroup.visible = false;
      reticleRing.visible = false;
      reticleDot.scale.setScalar(1.25);
      opticGroup.scale.set(0.92, 0.96, 0.88);
      reticleMat.color.setHex(0xff2e2e);
    }
  };
  setOptic('red_dot');

  const setSuppressor = (enabled: boolean) => {
    suppressorGroup.visible = enabled;
    flashHider.visible = !enabled;
    muzzleWorldAnchor.position.set(0, 0.012, enabled ? -0.74 : -0.59);
    muzzleFlash.position.set(0, 0.012, enabled ? -0.77 : -0.64);
    muzzleLight.position.set(0, 0.04, enabled ? -0.8 : -0.68);
  };
  setSuppressor(false);

  return {
    root,
    gunPivot,
    magazine,
    boltCarrier,
    chargingHandle,
    muzzleFlash,
    muzzleLight,
    muzzleWorldAnchor,
    ejectionAnchor,
    reticleMat,
    barrelMat,
    hipPos,
    adsPos,
    setOptic,
    setSuppressor,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      extraMats.forEach((m) => m.dispose());
    },
  };
}
