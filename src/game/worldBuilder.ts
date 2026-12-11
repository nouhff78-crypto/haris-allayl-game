import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  id?: string;
}

export interface TrashBinRig {
  id: string;
  group: THREE.Group;
  lid: THREE.Mesh;
  eyesGroup: THREE.Group;
  eyesLight: THREE.PointLight;
  position: THREE.Vector3;
}

export interface AptDoorRig {
  id: string;
  labelAr: string;
  group: THREE.Group;
  doorMesh: THREE.Mesh;
  position: THREE.Vector3;
}

export interface StreetLampRig {
  bulb: THREE.Mesh;
  light: THREE.PointLight;
  baseIntensity: number;
  phase: number;
}

export interface WorldRefs {
  root: THREE.Group;
  colliders: BoxCollider[];
  interactables: THREE.Object3D[];
  guardDoorPivot: THREE.Group;
  guardDoorCollider: BoxCollider;
  guardDoorBolt: THREE.Mesh;
  guardRoomLight: THREE.PointLight;
  lobbyLight: THREE.PointLight;
  hallwayLight: THREE.PointLight;
  streetLamps: StreetLampRig[];
  breakerBox: {
    group: THREE.Group;
    led: THREE.Mesh;
    ledLight: THREE.PointLight;
    lever: THREE.Mesh;
    position: THREE.Vector3;
  };
  trashBins: TrashBinRig[];
  aptDoors: AptDoorRig[];
  bouchkara: {
    group: THREE.Group;
    leftArm: THREE.Mesh;
    rightArm: THREE.Mesh;
    head: THREE.Group;
  };
  groundHeightAt: (x: number, z: number, currentY: number) => number;
}

export function buildNeighborhoodWorld(
  scene: THREE.Scene,
  textures: ProceduralTextureSet,
  enableShadows: boolean
): WorldRefs {
  const root = new THREE.Group();
  const colliders: BoxCollider[] = [];
  const interactables: THREE.Object3D[] = [];

  const addCollider = (
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    minY = 0,
    maxY = 7,
    id?: string
  ): BoxCollider => {
    const col: BoxCollider = { minX, maxX, minZ, maxZ, minY, maxY, id };
    colliders.push(col);
    return col;
  };

  // Shared PBR Materials
  const plasterMat = new THREE.MeshStandardMaterial({
    map: textures.plasterWall,
    roughness: 0.9,
    metalness: 0.04,
  });
  const graffitiMat = new THREE.MeshStandardMaterial({
    map: textures.graffitiWall,
    roughness: 0.88,
    metalness: 0.04,
  });
  const tiledFloorMat = new THREE.MeshStandardMaterial({
    map: textures.tiledFloor,
    roughness: 0.72,
    metalness: 0.08,
  });
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: textures.asphalt,
    roughness: 0.92,
    metalness: 0.02,
  });
  const darkConcreteMat = new THREE.MeshStandardMaterial({
    color: 0x25282c,
    roughness: 0.88,
    metalness: 0.08,
  });
  const darkIronMat = new THREE.MeshStandardMaterial({
    color: 0x1c2024,
    roughness: 0.45,
    metalness: 0.78,
  });

  const makeBox = (
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    castShadow = false,
    receiveShadow = true
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = enableShadows && castShadow;
    mesh.receiveShadow = enableShadows && receiveShadow;
    root.add(mesh);
    return mesh;
  };

  // 1. EXTENDED NEIGHBORHOOD ASPHALT & HORIZON SURROUNDINGS
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), asphaltMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = enableShadows;
  root.add(ground);

  // Courtyard Concrete Sidewalk Apron
  makeBox(11.5, 0.08, 3.0, darkConcreteMat, 0.5, 0.04, -1.0, false, true);

  // Natural Perimeter: Low Stone Walls + Wrought-Iron Fence around Courtyard
  const buildFenceSegment = (x: number, z: number, lenX: number, lenZ: number) => {
    makeBox(lenX, 0.85, lenZ, darkConcreteMat, x, 0.425, z, true, true);
    makeBox(lenX + 0.06, 0.12, lenZ + 0.06, darkIronMat, x, 1.5, z, false, false);
    addCollider(x - lenX / 2, x + lenX / 2, z - lenZ / 2, z + lenZ / 2, 0, 3);
  };
  buildFenceSegment(-12.0, -1.5, 0.4, 23.5); // West perimeter
  buildFenceSegment(11.2, -1.5, 0.4, 23.5); // East perimeter
  buildFenceSegment(-0.4, 11.4, 23.2, 0.4); // South street perimeter
  buildFenceSegment(-8.2, -12.2, 7.8, 0.4); // North-west perimeter
  buildFenceSegment(8.3, -12.2, 6.2, 0.4); // North-east perimeter

  // Distant Neighborhood Apartment Silhouettes (beyond perimeter, into fog)
  const blockMat = new THREE.MeshStandardMaterial({ color: 0x12151d, roughness: 0.9, metalness: 0.05 });
  const litWindowMat = new THREE.MeshStandardMaterial({
    color: 0x3b2a14,
    emissive: 0xd97706,
    emissiveIntensity: 0.35,
    roughness: 0.4,
  });
  const distantCoords: Array<[number, number, number, number, number]> = [
    [-20, -16, 10, 14, 9],
    [18, -14, 10, 16, 10],
    [-19, 12, 9, 12, 9],
    [19, 10, 10, 13, 8],
    [0, 22, 16, 11, 8],
  ];
  distantCoords.forEach(([bx, bz, bw, bh, bd]) => {
    const bGroup = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), blockMat);
    body.position.y = bh / 2;
    bGroup.add(body);
    // Scattered dim apartment window glow
    for (let wy = 3; wy < bh - 2; wy += 3.2) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.3, 0.2), litWindowMat);
      win.position.set((Math.random() - 0.5) * (bw * 0.5), wy, bd / 2 + 0.05);
      bGroup.add(win);
    }
    bGroup.position.set(bx, 0, bz);
    root.add(bGroup);
  });

  // 2. GUARD ROOM (غرفة الحراسة): x: -10.5 to -5.5, z: 4.5 to 9.5
  const guardFloor = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), tiledFloorMat);
  guardFloor.rotation.x = -Math.PI / 2;
  guardFloor.position.set(-8.0, 0.02, 7.0);
  guardFloor.receiveShadow = enableShadows;
  root.add(guardFloor);

  // Guard Room Ceiling & Walls
  makeBox(5.2, 0.25, 5.2, darkConcreteMat, -8.0, 3.2, 7.0, false, true);
  // West wall
  makeBox(0.3, 3.2, 5.2, plasterMat, -10.5, 1.6, 7.0, true, true);
  addCollider(-10.7, -10.3, 4.4, 9.6);
  // South wall
  makeBox(5.2, 3.2, 0.3, graffitiMat, -8.0, 1.6, 9.5, true, true);
  addCollider(-10.6, -5.4, 9.3, 9.7);
  // East wall with barred security window overlooking courtyard
  makeBox(0.3, 1.1, 5.2, plasterMat, -5.5, 0.55, 7.0, true, true);
  makeBox(0.3, 0.9, 5.2, plasterMat, -5.5, 2.75, 7.0, true, true);
  makeBox(0.3, 1.2, 1.6, plasterMat, -5.5, 1.7, 5.3, true, true);
  makeBox(0.3, 1.2, 1.6, plasterMat, -5.5, 1.7, 8.7, true, true);
  for (let bz = 6.25; bz <= 7.75; bz += 0.38) {
    makeBox(0.06, 1.2, 0.06, darkIronMat, -5.5, 1.7, bz, true, false);
  }
  addCollider(-5.7, -5.3, 4.4, 9.6);
  // North wall (with 1.6m Doorway at x: -8.8 to -7.2)
  makeBox(1.8, 3.2, 0.3, plasterMat, -9.65, 1.6, 4.5, true, true);
  addCollider(-10.6, -8.8, 4.3, 4.7);
  makeBox(1.8, 3.2, 0.3, plasterMat, -6.35, 1.6, 4.5, true, true);
  addCollider(-7.2, -5.4, 4.3, 4.7);
  makeBox(1.8, 0.8, 0.3, plasterMat, -8.0, 2.8, 4.5, true, true);

  // Heavy Rusty Metal Door (Composite 5-part Group)
  const guardDoorPivot = new THREE.Group();
  guardDoorPivot.position.set(-8.8, 0, 4.5);
  const rustyDoorMat = new THREE.MeshStandardMaterial({
    map: textures.rustyDoor,
    roughness: 0.62,
    metalness: 0.55,
  });
  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(1.56, 2.38, 0.1), rustyDoorMat);
  doorPanel.position.set(0.78, 1.19, 0);
  doorPanel.castShadow = enableShadows;
  doorPanel.receiveShadow = enableShadows;
  doorPanel.userData = { interactKind: 'GUARD_DOOR', id: 'guard_door' };

  const doorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.18), darkIronMat);
  doorHandle.position.set(1.38, 1.08, 0);
  doorHandle.userData = { interactKind: 'GUARD_DOOR', id: 'guard_door' };

  const guardDoorBolt = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.09, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.3, metalness: 0.85 })
  );
  guardDoorBolt.position.set(1.36, 1.24, 0.02);
  guardDoorBolt.userData = { interactKind: 'GUARD_DOOR', id: 'guard_door' };

  guardDoorPivot.add(doorPanel, doorHandle, guardDoorBolt);
  // Start open inward
  guardDoorPivot.rotation.y = -Math.PI * 0.52;
  root.add(guardDoorPivot);
  interactables.push(doorPanel, doorHandle, guardDoorBolt);

  // Guard Door dynamic collider (disabled when open, active when locked)
  const guardDoorCollider = addCollider(-8.9, -7.1, 4.3, 4.7, 0, 3, 'guard_door');
  guardDoorCollider.maxY = -1; // Disabled initially while open

  // Guard Desk & Algerian Mint Tea Glass (Composite 5-part Group)
  const deskGroup = new THREE.Group();
  const deskWoodMat = new THREE.MeshStandardMaterial({ color: 0x3b2416, roughness: 0.78, metalness: 0.05 });
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.85), deskWoodMat);
  deskTop.position.set(0, 0.78, 0);
  deskGroup.add(deskTop);
  [-0.8, 0.8].forEach((lx) => {
    [-0.35, 0.35].forEach((lz) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.78, 0.08), deskWoodMat);
      leg.position.set(lx, 0.39, lz);
      deskGroup.add(leg);
    });
  });
  // Mint tea glass
  const teaGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.038, 0.14, 10),
    new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85 })
  );
  teaGlass.position.set(-0.45, 0.89, 0.1);
  deskGroup.add(teaGlass);
  // Security Monitor
  const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.34, 0.28), darkIronMat);
  monitor.position.set(0.35, 0.99, -0.1);
  deskGroup.add(monitor);
  deskGroup.position.set(-8.8, 0, 8.6);
  root.add(deskGroup);
  addCollider(-9.8, -7.8, 8.0, 9.2);

  const guardRoomLight = new THREE.PointLight(0xffcb77, 3.2, 8.5, 1.8);
  guardRoomLight.position.set(-8.0, 2.85, 7.0);
  root.add(guardRoomLight);

  // 3. MULTI-FLOOR APARTMENT BUILDING (العمارة): x: -4.5 to +5.5, z: -12.0 to -2.5
  // Ground Lobby Floor
  const lobbyFloor = new THREE.Mesh(new THREE.PlaneGeometry(10, 9.5), tiledFloorMat);
  lobbyFloor.rotation.x = -Math.PI / 2;
  lobbyFloor.position.set(0.5, 0.02, -7.25);
  lobbyFloor.receiveShadow = enableShadows;
  root.add(lobbyFloor);

  // Exterior South Facade (z = -2.5) with 2.4m Wide Entrance (x: -1.2 to +1.2)
  makeBox(3.4, 7.0, 0.35, graffitiMat, -2.85, 3.5, -2.5, true, true);
  addCollider(-4.6, -1.2, -2.75, -2.25);
  makeBox(4.4, 7.0, 0.35, plasterMat, 3.35, 3.5, -2.5, true, true);
  addCollider(1.2, 5.7, -2.75, -2.25);
  makeBox(2.6, 4.3, 0.35, plasterMat, 0.0, 4.85, -2.5, true, true);

  // West Building Wall (x = -4.5)
  makeBox(0.35, 7.0, 9.6, graffitiMat, -4.5, 3.5, -7.25, true, true);
  addCollider(-4.75, -4.25, -12.2, -2.3);
  // East Building Wall (x = +5.5)
  makeBox(0.35, 7.0, 9.6, plasterMat, 5.5, 3.5, -7.25, true, true);
  addCollider(5.25, 5.75, -12.2, -2.3);
  // North Back Wall (z = -12.0)
  makeBox(10.2, 7.0, 0.35, plasterMat, 0.5, 3.5, -12.0, true, true);
  addCollider(-4.6, 5.7, -12.2, -11.75);
  // Building Roof (y = 7.0)
  makeBox(10.4, 0.3, 9.8, darkConcreteMat, 0.5, 7.0, -7.25, false, true);

  // Stairwell Divider Wall (x = 2.2, z: -9.5 to -3.6) separating Lobby and Stairs
  makeBox(0.25, 3.6, 5.9, graffitiMat, 2.2, 1.8, -6.55, true, true);
  addCollider(2.0, 2.4, -9.55, -3.55, 0, 3.6);

  // Block walking *under* the stairs at ground floor (x: 2.3..5.4, z: -9.5..-4.6, y < 1.8)
  addCollider(2.2, 5.5, -11.8, -4.6, 0, 1.2);

  // Stairwell Steps (16 terrazzo risers from z = -3.5, y = 0 up to z = -9.5, y = 3.6)
  const stepCount = 16;
  for (let i = 0; i < stepCount; i++) {
    const t = (i + 0.5) / stepCount;
    const sy = t * 3.6;
    const sz = -3.5 - t * 6.0;
    makeBox(2.9, 0.25, 0.42, darkConcreteMat, 3.85, sy - 0.1, sz, false, true);
  }

  // Diagonal Steel Handrail (الدرابزين)
  const railGeo = new THREE.CylinderGeometry(0.035, 0.035, 7.1, 8);
  const handrail = new THREE.Mesh(railGeo, darkIronMat);
  handrail.position.set(2.42, 2.65, -6.5);
  handrail.rotation.x = Math.atan2(3.6, 6.0) + Math.PI / 2;
  root.add(handrail);

  // 1st-Floor Hallway Slab (y = 3.6, x: -4.5..+5.5, z: -12.0..-8.0, leaving stairwell x: 2.3..5.5, z: -9.5..-3.5 open)
  // Main North-West Slab (x: -4.5 to +2.3, z: -12.0 to -7.8)
  makeBox(6.8, 0.25, 4.2, tiledFloorMat, -1.1, 3.48, -9.9, false, true);
  // Top Stair Landing (x: +2.3 to +5.5, z: -12.0 to -9.5)
  makeBox(3.2, 0.25, 2.5, tiledFloorMat, 3.9, 3.48, -10.75, false, true);

  // 1st-Floor Safety Railing along z = -7.8 (preventing fall into ground lobby!)
  makeBox(6.8, 0.08, 0.08, darkIronMat, -1.1, 4.55, -7.85);
  for (let rx = -4.2; rx <= 2.1; rx += 0.9) {
    makeBox(0.06, 1.0, 0.06, darkIronMat, rx, 4.1, -7.85);
  }
  addCollider(-4.6, 2.25, -8.1, -7.6, 3.0, 7.0);

  // Lobby & 1st-Floor Ceiling Lights
  const lobbyLight = new THREE.PointLight(0xfbbf24, 2.6, 9.5, 1.7);
  lobbyLight.position.set(-0.5, 3.1, -5.5);
  root.add(lobbyLight);

  const hallwayLight = new THREE.PointLight(0xfde68a, 2.8, 10.5, 1.7);
  hallwayLight.position.set(-0.5, 6.4, -10.0);
  root.add(hallwayLight);

  // 4. ELECTRICAL BREAKER BOX (علبة الكهرباء) on Ground Lobby West Wall
  const breakerGroup = new THREE.Group();
  breakerGroup.position.set(-4.26, 1.45, -5.6);
  const brkBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.72, 0.56),
    new THREE.MeshStandardMaterial({ map: textures.breakerPanel, roughness: 0.45, metalness: 0.7 })
  );
  brkBody.userData = { interactKind: 'BREAKER', id: 'breaker_box' };
  const brkLever = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.06), darkIronMat);
  brkLever.position.set(0.08, -0.05, 0.3);
  brkLever.userData = { interactKind: 'BREAKER', id: 'breaker_box' };
  const brkLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.04, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 1.5 })
  );
  brkLed.position.set(0.1, 0.25, 0.18);
  const brkLight = new THREE.PointLight(0x10b981, 0.7, 2.8);
  brkLight.position.set(0.25, 0.25, 0.18);
  breakerGroup.add(brkBody, brkLever, brkLed, brkLight);
  root.add(breakerGroup);
  interactables.push(brkBody, brkLever);

  // 5. FOUR WOODEN APARTMENT DOORS ON 1ST FLOOR (أبواب الشقق 101 - 104)
  const aptConfigs: Array<{ id: string; labelAr: string; x: number; z: number; rotY: number; texIdx: number }> = [
    { id: 'apt_101', labelAr: 'شقة 101', x: 3.8, z: -11.78, rotY: 0, texIdx: 0 },
    { id: 'apt_102', labelAr: 'شقة 102', x: 0.6, z: -11.78, rotY: 0, texIdx: 1 },
    { id: 'apt_103', labelAr: 'شقة 103', x: -2.4, z: -11.78, rotY: 0, texIdx: 2 },
    { id: 'apt_104', labelAr: 'شقة 104', x: -4.28, z: -9.8, rotY: Math.PI / 2, texIdx: 3 },
  ];

  const aptDoors: AptDoorRig[] = aptConfigs.map((cfg) => {
    const dGroup = new THREE.Group();
    dGroup.position.set(cfg.x, 3.6, cfg.z);
    dGroup.rotation.y = cfg.rotY;

    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.36, 2.3, 0.14), darkConcreteMat);
    frame.position.y = 1.15;
    const doorMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, 2.2, 0.1),
      new THREE.MeshStandardMaterial({
        map: textures.woodDoors[cfg.texIdx],
        roughness: 0.78,
        metalness: 0.08,
      })
    );
    doorMesh.position.set(0, 1.1, 0.04);
    doorMesh.userData = { interactKind: 'APT_DOOR', id: cfg.id };

    const knob = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.25, metalness: 0.85 })
    );
    knob.position.set(0.45, 1.02, 0.11);
    knob.userData = { interactKind: 'APT_DOOR', id: cfg.id };

    dGroup.add(frame, doorMesh, knob);
    root.add(dGroup);
    interactables.push(doorMesh, knob);

    return {
      id: cfg.id,
      labelAr: cfg.labelAr,
      group: dGroup,
      doorMesh,
      position: new THREE.Vector3(cfg.x, 3.6, cfg.z),
    };
  });

  // 6. COURTYARD PROPS: 3 GREEN METAL TRASH BINS (Composite 6-Part Models)
  const binMat = new THREE.MeshStandardMaterial({
    map: textures.greenBin,
    roughness: 0.58,
    metalness: 0.45,
  });
  const binPositions: Array<[string, number, number, number]> = [
    ['bin_1', 6.8, -1.0, -0.3],
    ['bin_2', 7.4, 2.2, -0.1],
    ['bin_3', -2.6, 2.8, 0.4],
  ];

  const trashBins: TrashBinRig[] = binPositions.map(([id, bx, bz, rotY]) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(bx, 0, bz);
    bGroup.rotation.y = rotY;

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.02, 0.82), binMat);
    body.position.y = 0.62;
    body.castShadow = enableShadows;
    body.receiveShadow = enableShadows;
    body.userData = { interactKind: 'TRASH_BIN', id };

    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.1, 0.88), darkIronMat);
    lid.position.set(0, 1.17, 0);
    lid.userData = { interactKind: 'TRASH_BIN', id };

    // 4 caster wheels
    [-0.4, 0.4].forEach((wx) => {
      [-0.3, 0.3].forEach((wz) => {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 8), darkIronMat);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(wx, 0.08, wz);
        bGroup.add(wheel);
      });
    });

    // Hidden Glowing Eyes inside Trash Bin
    const eyesGroup = new THREE.Group();
    eyesGroup.position.set(0, 1.14, 0.32);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
    eyeL.position.x = -0.11;
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
    eyeR.position.x = 0.11;
    const eyesLight = new THREE.PointLight(0xff2222, 0, 3.6);
    eyesLight.position.set(0, 0.05, 0.15);
    eyesGroup.add(eyeL, eyeR, eyesLight);
    eyesGroup.visible = false;

    bGroup.add(body, lid, eyesGroup);
    root.add(bGroup);
    interactables.push(body, lid);
    addCollider(bx - 0.62, bx + 0.62, bz - 0.55, bz + 0.55, 0, 2.0);

    return {
      id,
      group: bGroup,
      lid,
      eyesGroup,
      eyesLight,
      position: new THREE.Vector3(bx, 0, bz),
    };
  });

  // 7. 3 FLICKERING ORANGE STREET LAMPS (Composite 5-Part Models)
  const lampLocations: Array<[number, number, number]> = [
    [-4.0, 2.8, 0.2],
    [6.5, -4.5, -Math.PI * 0.5],
    [3.8, 8.8, Math.PI],
  ];
  const streetLamps: StreetLampRig[] = lampLocations.map(([lx, lz, rotY], idx) => {
    const lGroup = new THREE.Group();
    lGroup.position.set(lx, 0, lz);
    lGroup.rotation.y = rotY;

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.5, 8), darkConcreteMat);
    plinth.position.y = 0.25;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 4.6, 8), darkIronMat);
    pole.position.y = 2.55;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.1), darkIronMat);
    arm.position.set(0, 4.82, 0.5);
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.2, 8), darkIronMat);
    hood.position.set(0, 4.74, 1.0);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xffb347,
      emissive: 0xff7b00,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), bulbMat);
    bulb.position.set(0, 4.64, 1.0);

    const light = new THREE.PointLight(0xff8c2b, 7.5, 16, 1.5);
    light.position.set(0, 4.45, 1.0);
    if (enableShadows && idx === 0) {
      light.castShadow = true;
      light.shadow.mapSize.set(512, 512);
      light.shadow.bias = -0.002;
    }

    lGroup.add(plinth, pole, arm, hood, bulb, light);
    root.add(lGroup);
    addCollider(lx - 0.35, lx + 0.35, lz - 0.35, lz + 0.35, 0, 5.0);

    return {
      bulb,
      light,
      baseIntensity: 7.5,
      phase: idx * 2.1,
    };
  });

  // 8. 2 PARKED ALGERIAN NEIGHBORHOOD CARS (Composite 9-Part Models)
  const buildVintageCar = (cx: number, cz: number, rotY: number, bodyHex: number) => {
    const car = new THREE.Group();
    car.position.set(cx, 0, cz);
    car.rotation.y = rotY;

    const paintMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.35, metalness: 0.55 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x0b111a, roughness: 0.15, metalness: 0.8 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.9, metalness: 0.05 });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.62, 3.85), paintMat);
    chassis.position.y = 0.56;
    chassis.castShadow = enableShadows;
    chassis.receiveShadow = enableShadows;

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.58, 1.95), paintMat);
    cabin.position.set(0, 1.15, -0.15);
    cabin.castShadow = enableShadows;

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.44, 2.0), glassMat);
    windshield.position.set(0, 1.15, -0.15);

    const bumperF = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.14, 0.14), darkIronMat);
    bumperF.position.set(0, 0.38, 1.96);
    const bumperB = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.14, 0.14), darkIronMat);
    bumperB.position.set(0, 0.38, -1.96);

    car.add(chassis, cabin, windshield, bumperF, bumperB);

    // 4 wheels
    [-0.86, 0.86].forEach((wx) => {
      [-1.18, 1.18].forEach((wz) => {
        const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12), tireMat);
        tire.rotation.z = Math.PI / 2;
        tire.position.set(wx, 0.32, wz);
        car.add(tire);
      });
    });

    root.add(car);
    const halfX = Math.abs(Math.cos(rotY)) * 0.95 + Math.abs(Math.sin(rotY)) * 2.0;
    const halfZ = Math.abs(Math.sin(rotY)) * 0.95 + Math.abs(Math.cos(rotY)) * 2.0;
    addCollider(cx - halfX, cx + halfX, cz - halfZ, cz + halfZ, 0, 2.0);
  };
  buildVintageCar(8.4, 7.6, 0.08, 0x3b4856);
  buildVintageCar(-1.2, 8.6, Math.PI * 0.48, 0x5c3a2e);

  // 9. "بوشكارة" (BOUCHKARA) 3D STALKER FIGURE (Composite 8-Part Group)
  const bouchkaraGroup = new THREE.Group();
  const cloakMat = new THREE.MeshStandardMaterial({ color: 0x070709, roughness: 0.95, metalness: 0.05 });

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.44, 1.55, 10), cloakMat);
  torso.position.y = 0.85;
  torso.castShadow = enableShadows;

  const shoulders = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.24, 0.34), cloakMat);
  shoulders.position.y = 1.58;

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.88, 0.04);
  const hood = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.54, 10), cloakMat);
  hood.position.y = 0.1;
  const faceVoid = new THREE.Mesh(
    new THREE.SphereGeometry(0.17, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0x020203 })
  );
  faceVoid.position.set(0, 0.02, 0.06);

  const bEyeMat = new THREE.MeshBasicMaterial({ color: 0xff3b3b });
  const bEyeL = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), bEyeMat);
  bEyeL.position.set(-0.06, 0.04, 0.21);
  const bEyeR = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), bEyeMat);
  bEyeR.position.set(0.06, 0.04, 0.21);
  const bGlow = new THREE.PointLight(0xff2222, 1.1, 3.2);
  bGlow.position.set(0, 0.05, 0.3);
  headGroup.add(hood, faceVoid, bEyeL, bEyeR, bGlow);

  const armGeo = new THREE.CylinderGeometry(0.06, 0.04, 0.95, 8);
  const leftArm = new THREE.Mesh(armGeo, cloakMat);
  leftArm.position.set(-0.42, 1.2, 0.14);
  leftArm.rotation.x = -0.35;
  const rightArm = new THREE.Mesh(armGeo, cloakMat);
  rightArm.position.set(0.42, 1.2, 0.14);
  rightArm.rotation.x = -0.35;

  bouchkaraGroup.add(torso, shoulders, headGroup, leftArm, rightArm);
  bouchkaraGroup.visible = false;
  root.add(bouchkaraGroup);

  scene.add(root);

  // Smooth multi-floor ground elevation function
  const groundHeightAt = (x: number, z: number, currentY: number): number => {
    // Stairwell ramp: x in [2.15, 5.45], z in [-9.65, -3.35]
    if (x >= 2.15 && x <= 5.45 && z <= -3.35 && z >= -9.65) {
      // Only climb if approaching from the entrance or already above ground
      if (currentY > 0.4 || z >= -4.8) {
        const t = THREE.MathUtils.clamp((-3.5 - z) / 6.0, 0, 1);
        return t * 3.6;
      }
    }
    // 1st-floor hallway slab
    if (currentY > 2.2 && x >= -4.6 && x <= 5.5 && z >= -12.1 && z <= -7.7) {
      return 3.6;
    }
    return 0;
  };

  return {
    root,
    colliders,
    interactables,
    guardDoorPivot,
    guardDoorCollider,
    guardDoorBolt,
    guardRoomLight,
    lobbyLight,
    hallwayLight,
    streetLamps,
    breakerBox: {
      group: breakerGroup,
      led: brkLed,
      ledLight: brkLight,
      lever: brkLever,
      position: new THREE.Vector3(-4.26, 1.45, -5.6),
    },
    trashBins,
    aptDoors,
    bouchkara: {
      group: bouchkaraGroup,
      leftArm,
      rightArm,
      head: headGroup,
    },
    groundHeightAt,
  };
}
