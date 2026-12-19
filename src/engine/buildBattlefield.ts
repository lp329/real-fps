import * as THREE from 'three';
import type { MaterialLibrary } from './textures';

export interface BattlefieldAtmosphere {
  group: THREE.Group;
  update: (dt: number, cameraQuat: THREE.Quaternion) => void;
  spawnExplosion: (pos: { x: number; y: number; z: number }) => void;
  dispose: () => void;
}

interface ExplosionEffect {
  flash: THREE.Mesh;
  flashMat: THREE.MeshBasicMaterial;
  plume: THREE.Mesh;
  plumeMat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

interface DistantSmoke {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  basePos: THREE.Vector3;
  phase: number;
  speed: number;
}

export function buildBattlefieldAtmosphere(mats: MaterialLibrary): BattlefieldAtmosphere {
  const group = new THREE.Group();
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

  // --- 1. Distant Military Utility Helicopter circling over ridges ---
  const heli = new THREE.Group();
  const heliBodyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b4238, roughness: 0.56, metalness: 0.45 }));
  const heliGlassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1a2833, roughness: 0.15, metalness: 0.85 }));

  const fuselage = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 1.8, 6.4)), heliBodyMat);
  const nose = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 1.35, 1.9)), heliGlassMat);
  nose.position.set(0, -0.15, 3.6);
  const tailBoom = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.65, 0.72, 6.5)), heliBodyMat);
  tailBoom.position.set(0, 0.45, -6.2);
  const tailFin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 2.2, 1.3)), heliBodyMat);
  tailFin.position.set(0, 1.3, -9.2);
  const skidsL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 0.18, 5.2)), mats.steelDark);
  skidsL.position.set(-1.35, -1.25, 0.4);
  const skidsR = skidsL.clone();
  skidsR.position.x = 1.35;

  // Spinning main rotor assembly
  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 1.25, 0.2);
  const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.2, 0.25, 0.6, 8)), mats.steelDark);
  const bladeGeo = trackGeo(new THREE.BoxGeometry(11.5, 0.08, 0.36));
  const bladeMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x1c1e20, transparent: true, opacity: 0.78 }));
  const bladeA = new THREE.Mesh(bladeGeo, bladeMat);
  bladeA.position.y = 0.28;
  const bladeB = bladeA.clone();
  bladeB.rotation.y = Math.PI / 2;
  mainRotor.add(mast, bladeA, bladeB);

  // Spinning tail rotor
  const tailRotor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 2.3, 0.22)), bladeMat);
  tailRotor.position.set(0.42, 1.9, -9.3);

  // Anti-collision wingtip strobe
  const navLight = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.22, 6, 6)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xff3b2f }))
  );
  navLight.position.set(0, 2.5, -9.2);

  heli.add(fuselage, nose, tailBoom, tailFin, skidsL, skidsR, mainRotor, tailRotor, navLight);
  heli.scale.setScalar(1.25);
  group.add(heli);

  // --- 2. Persistent Distant Rising Smoke Plumes beyond the perimeter ---
  const smokeGeo = trackGeo(new THREE.PlaneGeometry(14, 14));
  const plumes: DistantSmoke[] = [];
  const smokeBases = [
    new THREE.Vector3(-42, 1, -68),
    new THREE.Vector3(38, 1, -74),
    new THREE.Vector3(0, 1, -86),
  ];

  smokeBases.forEach((base, bIdx) => {
    for (let i = 0; i < 6; i++) {
      const mat = trackMat(
        new THREE.MeshBasicMaterial({
          map: mats.smokeTex,
          color: 0x454340,
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
        })
      );
      const mesh = new THREE.Mesh(smokeGeo, mat);
      mesh.position.copy(base);
      group.add(mesh);
      plumes.push({
        mesh,
        mat,
        basePos: base,
        phase: (i / 6) + bIdx * 0.27,
        speed: 0.085 + (bIdx % 2) * 0.02,
      });
    }
  });

  // --- 3. Triggered Distant Explosion Fireballs ---
  const explosions: ExplosionEffect[] = [];
  const fireballGeo = trackGeo(new THREE.SphereGeometry(4.2, 14, 12));

  const spawnExplosion = (pos: { x: number; y: number; z: number }) => {
    const flashMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff9d3b,
        transparent: true,
        opacity: 0.95,
      })
    );
    const flash = new THREE.Mesh(fireballGeo, flashMat);
    flash.position.set(pos.x, pos.y + 1.5, pos.z);
    group.add(flash);

    const plumeMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: mats.smokeTex,
        color: 0x383430,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      })
    );
    const plume = new THREE.Mesh(smokeGeo, plumeMat);
    plume.position.set(pos.x, pos.y + 4, pos.z);
    group.add(plume);

    explosions.push({ flash, flashMat, plume, plumeMat, life: 3.4, maxLife: 3.4 });
  };

  let heliAngle = 0.6;
  let navBlink = 0;

  const update = (dt: number, cameraQuat: THREE.Quaternion) => {
    // Helicopter smooth circular patrol above the arena ridges
    heliAngle += dt * 0.14;
    const rx = 58;
    const rz = 46;
    const hx = Math.cos(heliAngle) * rx;
    const hz = -16 + Math.sin(heliAngle) * rz;
    const hy = 25 + Math.sin(heliAngle * 2.2) * 1.6;
    heli.position.set(hx, hy, hz);
    const nextX = Math.cos(heliAngle + 0.05) * rx;
    const nextZ = -16 + Math.sin(heliAngle + 0.05) * rz;
    heli.lookAt(nextX, hy - 0.3, nextZ);
    heli.rotateZ(-0.14); // authentic forward-banked cruise roll

    mainRotor.rotation.y += dt * 32;
    tailRotor.rotation.x += dt * 42;
    navBlink += dt;
    navLight.visible = Math.sin(navBlink * 6.5) > 0.35;

    // Update distant rising smoke columns
    for (const s of plumes) {
      s.phase = (s.phase + dt * s.speed) % 1;
      const t = s.phase;
      s.mesh.position.set(
        s.basePos.x + t * 14,
        s.basePos.y + t * 34,
        s.basePos.z + Math.sin(t * 4) * 2.5
      );
      s.mesh.scale.setScalar(0.85 + t * 1.9);
      s.mesh.quaternion.copy(cameraQuat);
      s.mat.opacity = Math.sin(t * Math.PI) * 0.36;
    }

    // Update triggered explosions
    for (let i = explosions.length - 1; i >= 0; i--) {
      const ex = explosions[i];
      ex.life -= dt;
      if (ex.life <= 0) {
        group.remove(ex.flash, ex.plume);
        ex.flashMat.dispose();
        ex.plumeMat.dispose();
        explosions.splice(i, 1);
        continue;
      }
      const prog = 1 - ex.life / ex.maxLife;
      const flashRatio = Math.max(0, 1 - prog * 3.2);
      ex.flash.scale.setScalar(0.8 + prog * 3.2);
      ex.flashMat.opacity = flashRatio;
      ex.flash.visible = flashRatio > 0.02;

      ex.plume.position.y += dt * 8.5;
      ex.plume.scale.setScalar(1.1 + prog * 2.4);
      ex.plume.quaternion.copy(cameraQuat);
      ex.plumeMat.opacity = (1 - prog) * 0.72;
    }
  };

  return {
    group,
    update,
    spawnExplosion,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      extraMats.forEach((m) => m.dispose());
    },
  };
}
