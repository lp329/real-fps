import * as THREE from 'three';
import type { MaterialLibrary } from './textures';

export interface PistolRig {
  root: THREE.Group;
  gunPivot: THREE.Group;
  slide: THREE.Group;
  magazine: THREE.Group;
  muzzleFlash: THREE.Group;
  muzzleLight: THREE.PointLight;
  muzzleWorldAnchor: THREE.Object3D;
  ejectionAnchor: THREE.Object3D;
  barrelMat: THREE.MeshStandardMaterial;
  hipPos: THREE.Vector3;
  adsPos: THREE.Vector3;
  dispose: () => void;
}

export interface KnifeRig {
  root: THREE.Group;
  bladePivot: THREE.Group;
  hipPos: THREE.Vector3;
  dispose: () => void;
}

export function buildSuppressedPistol(mats: MaterialLibrary): PistolRig {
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

  const metal = mats.gunMetal;
  const polymer = mats.gunPolymer;
  const boltMat = mats.gunBolt;

  const barrelMat = trackMat(metal.clone());
  barrelMat.emissive = new THREE.Color(0xff3808);
  barrelMat.emissiveIntensity = 0;

  // Polymer frame & dust cover rail
  const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.026, 0.175)), polymer);
  frame.position.set(0, -0.008, -0.025);
  gunPivot.add(frame);

  // Under-barrel tactical flashlight / laser module
  const lightBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.022, 0.056)), mats.steelDark);
  lightBox.position.set(0, -0.028, -0.072);
  const lightLens = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.007, 10)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xe6f2ff }))
  );
  lightLens.position.set(0, -0.028, -0.101);
  lightLens.rotation.y = Math.PI;
  gunPivot.add(lightBox, lightLens);

  // Trigger guard & trigger
  const guardBottom = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.016, 0.006, 0.054)), polymer);
  guardBottom.position.set(0, -0.044, -0.005);
  const guardFront = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.016, 0.028, 0.007)), polymer);
  guardFront.position.set(0, -0.03, -0.03);
  const trigger = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.02, 0.008)), boltMat);
  trigger.position.set(0, -0.028, 0.002);
  trigger.rotation.x = 0.25;
  gunPivot.add(guardBottom, guardFront, trigger);

  // Angled stippled pistol grip
  const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.11, 0.046)), polymer);
  grip.position.set(0, -0.068, 0.042);
  grip.rotation.x = 0.26;
  gunPivot.add(grip);

  // Removable magazine
  const magazine = new THREE.Group();
  magazine.position.set(0, -0.068, 0.044);
  const magBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.102, 0.038)), mats.steelDark);
  magBody.rotation.x = 0.26;
  const magPlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.031, 0.014, 0.044)), mats.gunCamo);
  magPlate.position.set(0, -0.054, 0.014);
  magPlate.rotation.x = 0.26;
  magazine.add(magBody, magPlate);
  gunPivot.add(magazine);

  // Reciprocating CNC slide
  const slide = new THREE.Group();
  const slideBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.032, 0.188)), metal);
  slideBody.position.set(0, 0.018, -0.02);
  slide.add(slideBody);

  // Slide serrations
  for (let i = 0; i < 4; i++) {
    const serL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.004, 0.024, 0.005)), polymer);
    serL.position.set(-0.0175, 0.018, 0.038 + i * 0.011);
    const serR = serL.clone();
    serR.position.x = 0.0175;
    slide.add(serL, serR);
  }

  // Tritium night sights (green glowing micro dots)
  const tritiumMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x3ef08a }));
  const rearL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.011, 0.01)), metal);
  rearL.position.set(-0.01, 0.038, 0.058);
  const rearR = rearL.clone();
  rearR.position.x = 0.01;
  const rearDotL = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0022, 8)), tritiumMat);
  rearDotL.position.set(-0.01, 0.039, 0.064);
  const rearDotR = rearDotL.clone();
  rearDotR.position.x = 0.01;
  const frontPost = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0055, 0.014, 0.012)), metal);
  frontPost.position.set(0, 0.04, -0.104);
  const frontDot = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0022, 8)), trackMat(new THREE.MeshBasicMaterial({ color: 0xffb347 })));
  frontDot.position.set(0, 0.041, -0.097);
  slide.add(rearL, rearR, rearDotL, rearDotR, frontPost, frontDot);

  // Micro ejection port cover
  const port = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.016, 0.048)), boltMat);
  port.position.set(0.017, 0.022, -0.02);
  slide.add(port);
  gunPivot.add(slide);

  // Extended cylindrical suppressor (USP-S Tactical)
  const suppressor = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.017, 0.017, 0.19, 16)), barrelMat);
  suppressor.rotation.x = Math.PI / 2;
  suppressor.position.set(0, 0.016, -0.212);
  gunPivot.add(suppressor);

  // Subtle knurling rings on suppressor
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0172, 0.0018, 6, 16)), polymer);
    ring.position.set(0, 0.016, -0.135 - i * 0.012);
    gunPivot.add(ring);
  }

  const muzzleWorldAnchor = new THREE.Object3D();
  muzzleWorldAnchor.position.set(0, 0.016, -0.32);
  gunPivot.add(muzzleWorldAnchor);

  const ejectionAnchor = new THREE.Object3D();
  ejectionAnchor.position.set(0.032, 0.026, -0.015);
  gunPivot.add(ejectionAnchor);

  // Compact suppressed muzzle gas puff/spark
  const muzzleFlash = new THREE.Group();
  muzzleFlash.position.set(0, 0.016, -0.34);
  muzzleFlash.visible = false;
  const flashMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: mats.muzzleFlashTex,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const flashA = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.11, 0.11)), flashMat);
  const flashB = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.11, 0.11)), flashMat);
  flashB.rotation.y = Math.PI / 2;
  muzzleFlash.add(flashA, flashB);
  gunPivot.add(muzzleFlash);

  const muzzleLight = new THREE.PointLight(0xffbe66, 0, 4.5, 2);
  muzzleLight.position.set(0, 0.02, -0.38);
  gunPivot.add(muzzleLight);

  const hipPos = new THREE.Vector3(0.145, -0.125, -0.34);
  const adsPos = new THREE.Vector3(0, -0.04, -0.24);
  root.rotation.order = 'YXZ';
  root.position.copy(hipPos);

  return {
    root,
    gunPivot,
    slide,
    magazine,
    muzzleFlash,
    muzzleLight,
    muzzleWorldAnchor,
    ejectionAnchor,
    barrelMat,
    hipPos,
    adsPos,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      extraMats.forEach((m) => m.dispose());
    },
  };
}

export function buildTacticalKnife(mats: MaterialLibrary): KnifeRig {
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
  const bladePivot = new THREE.Group();
  root.add(bladePivot);

  const bladeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8f9aa3,
      roughness: 0.22,
      metalness: 0.94,
    })
  );
  const edgeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8e2ec,
      roughness: 0.1,
      metalness: 0.98,
    })
  );
  const handleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262925,
      roughness: 0.88,
      metalness: 0.08,
    })
  );

  // Ribbed olive-slate M9 Bayonet handle
  const handle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.017, 0.019, 0.125, 10)), handleMat);
  handle.position.set(0, -0.05, 0);
  bladePivot.add(handle);

  for (let i = 0; i < 6; i++) {
    const gripRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0182, 0.0022, 6, 12)), mats.gunPolymer);
    gripRing.rotation.x = Math.PI / 2;
    gripRing.position.set(0, -0.095 + i * 0.018, 0);
    bladePivot.add(gripRing);
  }

  // Steel pommel & crossguard
  const pommel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.014, 0.028)), mats.steelDark);
  pommel.position.set(0, -0.118, 0);
  const guard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.01, 0.068)), mats.steelDark);
  guard.position.set(0, 0.014, 0);
  bladePivot.add(pommel, guard);

  // Sculpted clip-point steel blade + bright ground edge
  const blade = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.005, 0.19, 0.036)), bladeMat);
  blade.position.set(0, 0.112, 0.002);
  const tip = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.019, 0.052, 4)), edgeMat);
  tip.scale.set(0.2, 1.0, 1.0);
  tip.position.set(0, 0.23, 0.004);
  const edge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.003, 0.185, 0.007)), edgeMat);
  edge.position.set(0, 0.11, -0.017);
  bladePivot.add(blade, tip, edge);

  // Hold angled across lower-right foreground like modern tactical FPS
  bladePivot.rotation.set(-0.42, -0.58, 0.34);

  const hipPos = new THREE.Vector3(0.21, -0.145, -0.36);
  root.rotation.order = 'YXZ';
  root.position.copy(hipPos);

  return {
    root,
    bladePivot,
    hipPos,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      extraMats.forEach((m) => m.dispose());
    },
  };
}
