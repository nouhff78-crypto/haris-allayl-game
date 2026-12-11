import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AlertTriangle, RotateCcw, ShieldCheck, Volume2, VolumeX } from 'lucide-react';
import { soundEngine } from './audio/soundEngine';
import { JumpscareOverlay } from './components/JumpscareOverlay';
import { MobileControls } from './components/MobileControls';
import { createProceduralTextures } from './game/textures';
import { buildNeighborhoodWorld, type BoxCollider, type WorldRefs } from './game/worldBuilder';
import type { AnomalyKind, GameState, HudSnapshot, InteractPrompt, ZoneId } from './types/game';

const HOUR_DURATION_MS = 20_000;
const TARGET_HOURS = 6;
const JUMPSCARE_MS = 950;
const PLAYER_EYE_HEIGHT = 1.66;
const PLAYER_RADIUS = 0.38;

const HOUR_LABELS_AR = [
  '12:00 ص',
  '01:00 ص',
  '02:00 ص',
  '03:00 ص',
  '04:00 ص',
  '05:00 ص',
  '06:00 ص',
];

const ZONE_LABELS_AR: Record<ZoneId, string> = {
  GUARD_ROOM: 'غرفة الحراسة',
  COURTYARD: 'ساحة الحي',
  STAIRWELL: 'الدرج',
  FIRST_FLOOR: 'الطابق الأول',
};

// Module-scope reusable math vectors (Zero GC allocations in render loop)
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _toEntity = new THREE.Vector3();
const _centerNdc = new THREE.Vector2(0, 0);

interface InternalSimState {
  state: GameState;
  shiftStartMs: number;
  yaw: number;
  pitch: number;
  pos: THREE.Vector3;
  stamina: number;
  battery: number;
  flashlightOn: boolean;
  sprinting: boolean;
  doorLocked: boolean;
  doorAngle: number;
  stepDistAcc: number;
  headBobPhase: number;
  cameraShake: number;

  // Anomaly & AI state
  activeAnomaly: AnomalyKind | null;
  anomalySpawnMs: number;
  anomalyDeadlineMs: number;
  nextAnomalyAtMs: number;
  anomalyIndex: number;
  survivedAnomalies: number;

  // Specific anomaly targets
  bouchkaraActive: boolean;
  bouchkaraChasing: boolean;
  bouchkaraStareSec: number;
  bouchkaraBanging: boolean;
  bouchkaraLeaveAtMs: number;
  knockDoorIdx: number;
  lastKnockAtMs: number;
  trashBinIdx: number;
  lastHeartbeatMs: number;
  failReason: string;
}

function createInitialSim(): InternalSimState {
  return {
    state: 'TITLE_MENU',
    shiftStartMs: 0,
    yaw: 0, // Facing North (-Z) out of Guard Room toward courtyard
    pitch: -0.04,
    pos: new THREE.Vector3(-8.0, 0, 7.0),
    stamina: 100,
    battery: 100,
    flashlightOn: true,
    sprinting: false,
    doorLocked: false,
    doorAngle: -Math.PI * 0.52,
    stepDistAcc: 0,
    headBobPhase: 0,
    cameraShake: 0,

    activeAnomaly: null,
    anomalySpawnMs: 0,
    anomalyDeadlineMs: 0,
    nextAnomalyAtMs: 0,
    anomalyIndex: 0,
    survivedAnomalies: 0,

    bouchkaraActive: false,
    bouchkaraChasing: false,
    bouchkaraStareSec: 0,
    bouchkaraBanging: false,
    bouchkaraLeaveAtMs: 0,
    knockDoorIdx: 0,
    lastKnockAtMs: 0,
    trashBinIdx: 0,
    lastHeartbeatMs: 0,
    failReason: 'أمسك بك بوشكارة في الظلام!',
  };
}

function detectZone(pos: THREE.Vector3): ZoneId {
  if (pos.x >= -10.6 && pos.x <= -5.4 && pos.z >= 4.4 && pos.z <= 9.6 && pos.y < 1.5) {
    return 'GUARD_ROOM';
  }
  if (pos.y > 2.4) {
    return 'FIRST_FLOOR';
  }
  if (pos.x >= 2.1 && pos.x <= 5.5 && pos.z <= -3.3 && pos.z >= -9.8 && pos.y >= 0.15) {
    return 'STAIRWELL';
  }
  return 'COURTYARD';
}

function isInsideGuardRoom(pos: THREE.Vector3): boolean {
  return pos.x >= -10.35 && pos.x <= -5.65 && pos.z >= 4.65 && pos.z <= 9.35 && pos.y < 1.5;
}

function collidesAny(
  x: number,
  y: number,
  z: number,
  radius: number,
  colliders: BoxCollider[]
): boolean {
  const playerTop = y + 1.75;
  const playerBottom = y + 0.35;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (playerTop <= c.minY || playerBottom >= c.maxY) continue;
    if (
      x + radius > c.minX &&
      x - radius < c.maxX &&
      z + radius > c.minZ &&
      z - radius < c.maxZ
    ) {
      return true;
    }
  }
  return false;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<InternalSimState>(createInitialSim());
  const worldRef = useRef<WorldRefs | null>(null);
  const moveVecRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const keysRef = useRef<Record<string, boolean>>({});
  const interactTargetRef = useRef<InteractPrompt | null>(null);
  const contextLostRef = useRef<boolean>(false);

  const [muted, setMuted] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [webglLost, setWebglLost] = useState(false);
  const [failReasonUi, setFailReasonUi] = useState<string>('أمسك بك بوشكارة في الظلام!');
  const [hud, setHud] = useState<HudSnapshot>({
    hour: 0,
    hourProgress: 0,
    zone: 'GUARD_ROOM',
    stamina: 100,
    battery: 100,
    flashlightOn: true,
    sprinting: false,
    doorLocked: false,
    powerOut: false,
    chased: false,
    activeAnomalyKind: null,
    anomalyLabelAr: null,
    dangerSecondsLeft: null,
    interactPrompt: null,
    survivedAnomalies: 0,
  });
  const [uiGameState, setUiGameState] = useState<GameState>('TITLE_MENU');

  const toastTimerRef = useRef<number | null>(null);
  const jumpscareTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string, ms = 2200) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), ms);
  }, []);

  const clearAnomalyVisuals = useCallback((world: WorldRefs) => {
    world.bouchkara.group.visible = false;
    world.trashBins.forEach((bin) => {
      bin.lid.rotation.x = 0;
      bin.eyesGroup.visible = false;
      bin.eyesLight.intensity = 0;
    });
    world.aptDoors.forEach((d) => {
      d.doorMesh.rotation.y = 0;
    });
    // Restore breaker LED to green
    (world.breakerBox.led.material as THREE.MeshStandardMaterial).color.setHex(0x10b981);
    (world.breakerBox.led.material as THREE.MeshStandardMaterial).emissive.setHex(0x10b981);
    world.breakerBox.ledLight.color.setHex(0x10b981);
    world.breakerBox.lever.position.y = -0.05;
  }, []);

  const triggerJumpscare = useCallback((reason: string) => {
    const sim = simRef.current;
    if (sim.state === 'JUMPSCARE' || sim.state === 'GAME_OVER') return;
    sim.state = 'JUMPSCARE';
    sim.failReason = reason;
    setFailReasonUi(reason);
    setUiGameState('JUMPSCARE');
    soundEngine.stopNightWind();
    soundEngine.playJumpscare();

    if (jumpscareTimerRef.current) window.clearTimeout(jumpscareTimerRef.current);
    jumpscareTimerRef.current = window.setTimeout(() => {
      simRef.current.state = 'GAME_OVER';
      setUiGameState('GAME_OVER');
    }, JUMPSCARE_MS);
  }, []);

  const startNewShift = useCallback(() => {
    if (jumpscareTimerRef.current) window.clearTimeout(jumpscareTimerRef.current);
    soundEngine.init();
    soundEngine.playFlashlightClick();
    soundEngine.startNightWind();

    const now = performance.now();
    const fresh = createInitialSim();
    fresh.state = 'PLAYING';
    fresh.shiftStartMs = now;
    fresh.nextAnomalyAtMs = now + 6_500;
    simRef.current = fresh;

    if (worldRef.current) {
      clearAnomalyVisuals(worldRef.current);
      worldRef.current.guardDoorCollider.maxY = -1;
      worldRef.current.guardDoorPivot.rotation.y = -Math.PI * 0.52;
    }

    setUiGameState('PLAYING');
    showToast('ابدأ الدورية وتفقد الساحة والعمارة!', 2600);
  }, [clearAnomalyVisuals, showToast]);

  const handleToggleSprint = useCallback(() => {
    const sim = simRef.current;
    if (sim.state !== 'PLAYING') return;
    if (!sim.sprinting && sim.stamina < 10) return;
    sim.sprinting = !sim.sprinting;
  }, []);

  const handleToggleFlashlight = useCallback(() => {
    const sim = simRef.current;
    if (sim.state !== 'PLAYING') return;
    if (!sim.flashlightOn && sim.battery <= 1) {
      showToast('البطارية فارغة! عُد لغرفة الحراسة للشحن', 1800);
      return;
    }
    sim.flashlightOn = !sim.flashlightOn;
    soundEngine.playFlashlightClick();
  }, [showToast]);

  const handleInteract = useCallback(() => {
    const sim = simRef.current;
    const world = worldRef.current;
    const target = interactTargetRef.current;
    if (sim.state !== 'PLAYING' || !world || !target) return;

    if (target.kind === 'GUARD_DOOR') {
      sim.doorLocked = !sim.doorLocked;
      soundEngine.playDoorClank(sim.doorLocked);

      if (sim.doorLocked) {
        world.guardDoorCollider.maxY = 3.2;
        if (sim.bouchkaraChasing && isInsideGuardRoom(sim.pos)) {
          sim.bouchkaraBanging = true;
          sim.bouchkaraLeaveAtMs = performance.now() + 3_200;
          showToast('تم إغلاق الباب الحديدي! انتظر حتى يرحل بوشكارة', 2600);
        } else {
          showToast('تم قفل باب غرفة الحراسة', 1500);
        }
      } else {
        world.guardDoorCollider.maxY = -1;
        showToast('تم فتح باب غرفة الحراسة', 1400);
      }
      return;
    }

    if (target.kind === 'BREAKER') {
      if (sim.activeAnomaly === 'POWER_OUTAGE') {
        sim.activeAnomaly = null;
        sim.survivedAnomalies += 1;
        sim.nextAnomalyAtMs = performance.now() + 9_500 + Math.random() * 4_500;
        clearAnomalyVisuals(world);
        soundEngine.playPowerRestore();
        showToast('تمت إعادة الكهرباء للحي!', 2200);
      } else {
        soundEngine.playDoorClank(false);
        showToast('قاطع الكهرباء يعمل بشكل طبيعي', 1400);
      }
      return;
    }

    if (target.kind === 'APT_DOOR') {
      if (sim.activeAnomaly === 'DOOR_KNOCKING' && world.aptDoors[sim.knockDoorIdx]?.id === target.id) {
        sim.activeAnomaly = null;
        sim.survivedAnomalies += 1;
        sim.nextAnomalyAtMs = performance.now() + 9_500 + Math.random() * 4_500;
        clearAnomalyVisuals(world);
        soundEngine.playDoorClank(true);
        showToast('توقف الطرق الغريب خلف الباب!', 2200);
      } else {
        soundEngine.playDoorKnock(0.22);
        showToast('لا توجد حركة مريبة خلف هذا الباب', 1400);
      }
      return;
    }

    if (target.kind === 'TRASH_BIN') {
      if (sim.activeAnomaly === 'TRASH_EYES' && world.trashBins[sim.trashBinIdx]?.id === target.id) {
        sim.activeAnomaly = null;
        sim.survivedAnomalies += 1;
        sim.nextAnomalyAtMs = performance.now() + 9_500 + Math.random() * 4_500;
        clearAnomalyVisuals(world);
        soundEngine.playDoorClank(true);
        showToast('أغلقت غطاء الحاوية وأبعدت الكائن!', 2200);
      } else {
        soundEngine.playDoorClank(false);
        showToast('مجرد حاوية قمامة فارغة', 1300);
      }
    }
  }, [clearAnomalyVisuals, showToast]);

  const handleLookDelta = useCallback((dx: number, dy: number) => {
    const sim = simRef.current;
    if (sim.state !== 'PLAYING') return;
    const sensitivity = 0.0042;
    sim.yaw -= dx * sensitivity;
    sim.pitch = THREE.MathUtils.clamp(sim.pitch - dy * sensitivity, -1.15, 1.15);
  }, []);

  const handleToggleMute = useCallback(() => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  }, [muted]);

  // Keyboard support for Desktop play & testing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      keysRef.current[e.code] = true;
      if (simRef.current.state === 'PLAYING') {
        if (e.code === 'KeyF') handleToggleFlashlight();
        if (e.code === 'KeyE' || e.code === 'Space') handleInteract();
        if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
          if (simRef.current.stamina > 10) simRef.current.sprinting = true;
        }
      } else if (
        (simRef.current.state === 'TITLE_MENU' ||
          simRef.current.state === 'GAME_OVER' ||
          simRef.current.state === 'VICTORY') &&
        e.key === 'Enter'
      ) {
        startNewShift();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        simRef.current.sprinting = false;
      }
    };
    const onBlur = () => {
      keysRef.current = {};
      moveVecRef.current.x = 0;
      moveVecRef.current.y = 0;
      simRef.current.sprinting = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [handleInteract, handleToggleFlashlight, startNewShift]);

  // Isolated Three.js Scene & 60 FPS Simulation Loop
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    // Software-WebGL Guard per Three.js Skill Directive
    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLostRef.current = true;
      setWebglLost(true);
    };
    const onContextRestored = () => {
      contextLostRef.current = false;
      setWebglLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05070e);
    scene.fog = new THREE.FogExp2(0x05070e, 0.044);

    // Mandatory Studio/Ambient Environment Map (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.28;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      72,
      Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight),
      0.1,
      85
    );

    // Warm/Cool Lighting Balance
    const hemiLight = new THREE.HemisphereLight(0x283655, 0x181512, 0.45);
    scene.add(hemiLight);

    const moonLight = new THREE.DirectionalLight(0x6c8cc7, 0.45);
    moonLight.position.set(-14, 24, 16);
    scene.add(moonLight);

    // Player Flashlight (SpotLight attached via scene target)
    const flashlight = new THREE.SpotLight(0xfff3d1, 14, 24, Math.PI / 5.4, 0.58, 1.45);
    flashlight.castShadow = !isSoftwareGl;
    flashlight.shadow.mapSize.set(512, 512);
    flashlight.shadow.bias = -0.0005;
    scene.add(flashlight);
    scene.add(flashlight.target);

    // Procedural Textures & Multi-Floor Neighborhood
    const textures = createProceduralTextures(renderer.capabilities.getMaxAnisotropy());
    const world = buildNeighborhoodWorld(scene, textures, !isSoftwareGl);
    worldRef.current = world;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const raycaster = new THREE.Raycaster();
    raycaster.far = 3.4;

    const clock = new THREE.Clock();
    let frameId = 0;
    let lastHudSync = 0;
    let disposed = false;

    const spawnNextAnomaly = (now: number, hour: number) => {
      const sim = simRef.current;
      const rotationOrder: AnomalyKind[] = [
        'TRASH_EYES',
        'BOUCHKARA_STALKER',
        'POWER_OUTAGE',
        'DOOR_KNOCKING',
      ];
      // Deterministic variety first, then randomized
      const kind =
        sim.anomalyIndex < 4
          ? rotationOrder[sim.anomalyIndex]
          : rotationOrder[Math.floor(Math.random() * rotationOrder.length)];
      sim.anomalyIndex += 1;
      sim.activeAnomaly = kind;
      sim.anomalySpawnMs = now;

      if (kind === 'BOUCHKARA_STALKER') {
        sim.bouchkaraActive = true;
        sim.bouchkaraChasing = false;
        sim.bouchkaraStareSec = 0;
        sim.bouchkaraBanging = false;
        sim.anomalyDeadlineMs = now + 28_000;

        const spots: Array<[number, number, number]> = [
          [3.8, 3.6, -10.3], // 1st floor stairwell landing
          [3.8, 1.8, -6.5], // Mid stairwell
          [6.2, 0, -4.8], // Courtyard side corner
        ];
        const [bx, by, bz] = spots[Math.floor(Math.random() * spots.length)];
        world.bouchkara.group.position.set(bx, by, bz);
        world.bouchkara.group.visible = true;
        soundEngine.playBouchkaraAlert();
        showToast('ظل بوشكارة يتسلل في الحي! لا تحدق فيه طويلاً!', 2600);
      } else if (kind === 'POWER_OUTAGE') {
        sim.anomalyDeadlineMs = now + 30_000;
        soundEngine.playPowerOutage();
        (world.breakerBox.led.material as THREE.MeshStandardMaterial).color.setHex(0xef4444);
        (world.breakerBox.led.material as THREE.MeshStandardMaterial).emissive.setHex(0xef4444);
        world.breakerBox.ledLight.color.setHex(0xef4444);
        world.breakerBox.lever.position.y = -0.18;
        showToast('انقطعت الكهرباء! ابحث عن قاطع الكهرباء في مدخل العمارة', 2800);
      } else if (kind === 'DOOR_KNOCKING') {
        sim.knockDoorIdx = Math.floor(Math.random() * world.aptDoors.length);
        sim.lastKnockAtMs = 0;
        sim.anomalyDeadlineMs = now + 28_000;
        showToast('صوت طرق غريب في الطابق الأول! تفقد أبواب الشقق', 2600);
      } else if (kind === 'TRASH_EYES') {
        sim.trashBinIdx = Math.floor(Math.random() * world.trashBins.length);
        const bin = world.trashBins[sim.trashBinIdx];
        bin.lid.rotation.x = -0.38;
        bin.eyesGroup.visible = true;
        bin.eyesLight.intensity = 2.6;
        sim.anomalyDeadlineMs = now + 24_000;
        soundEngine.playBouchkaraAlert();
        showToast('عيون تلمع داخل إحدى حاويات القمامة في الساحة!', 2600);
      }
      void hour;
    };

    const getAnomalyLabel = (kind: AnomalyKind | null, chasing: boolean): string | null => {
      if (!kind) return null;
      if (kind === 'BOUCHKARA_STALKER') {
        return chasing
          ? 'بوشكارة يطاردك! اهرب لغرفة الحراسة وأغلق الباب!'
          : 'بوشكارة يراقبك من الظلام!';
      }
      if (kind === 'POWER_OUTAGE') return 'انقطاع الكهرباء · شغّل القاطع في مدخل العمارة!';
      if (kind === 'DOOR_KNOCKING') return 'طرق غريب في الطابق الأول · تفقد الشقق!';
      if (kind === 'TRASH_EYES') return 'عيون داخل حاوية القمامة · أغلق الغطاء!';
      return null;
    };

    const updateInteractPrompt = (sim: InternalSimState): InteractPrompt | null => {
      raycaster.setFromCamera(_centerNdc, camera);
      const hits = raycaster.intersectObjects(world.interactables, false);
      if (hits.length === 0) return null;
      const obj = hits[0].object;
      const kind = obj.userData.interactKind as InteractPrompt['kind'] | undefined;
      const id = obj.userData.id as string | undefined;
      if (!kind || !id) return null;

      if (kind === 'GUARD_DOOR') {
        return {
          id,
          kind,
          labelAr: sim.doorLocked ? 'فتح باب الحراسة' : 'إغلاق وقفل الباب',
          highlighted: true,
        };
      }
      if (kind === 'BREAKER') {
        return {
          id,
          kind,
          labelAr: sim.activeAnomaly === 'POWER_OUTAGE' ? 'تشغيل الكهرباء' : 'قاطع الكهرباء',
          highlighted: true,
        };
      }
      if (kind === 'APT_DOOR') {
        return {
          id,
          kind,
          labelAr: 'فحص الباب',
          highlighted: true,
        };
      }
      if (kind === 'TRASH_BIN') {
        return {
          id,
          kind,
          labelAr: 'إغلاق الحاوية',
          highlighted: true,
        };
      }
      return null;
    };

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsedSec = clock.elapsedTime;
      const now = performance.now();
      const sim = simRef.current;

      // Update Night Lighting & Street Lamp Flicker
      const powerOut = sim.activeAnomaly === 'POWER_OUTAGE';
      const isVictory = sim.state === 'VICTORY';

      if (isVictory) {
        scene.background = new THREE.Color(0x4c3a4c);
        (scene.fog as THREE.FogExp2).color.setHex(0x4c3a4c);
        hemiLight.intensity = 1.1;
        moonLight.intensity = 1.2;
      } else {
        scene.background = new THREE.Color(powerOut ? 0x020205 : 0x05070e);
        (scene.fog as THREE.FogExp2).color.setHex(powerOut ? 0x020205 : 0x05070e);
        hemiLight.intensity = powerOut ? 0.08 : 0.45;
        moonLight.intensity = powerOut ? 0.14 : 0.45;
      }

      world.guardRoomLight.intensity = powerOut ? 0 : 3.2;
      world.lobbyLight.intensity = powerOut ? 0 : 2.6;
      world.hallwayLight.intensity = powerOut ? 0 : 2.8;

      world.streetLamps.forEach((lamp, i) => {
        if (powerOut || isVictory) {
          lamp.light.intensity = 0;
          (lamp.bulb.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.05;
        } else {
          // Subtle realistic sodium streetlamp flicker
          const wave = Math.sin(elapsedSec * 7.5 + lamp.phase) * Math.sin(elapsedSec * 23 + i);
          const flick = wave > 0.86 ? 0.35 : 1.0;
          lamp.light.intensity = lamp.baseIntensity * flick;
          (lamp.bulb.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.8 * flick;
        }
      });

      // Smooth Guard Door Swing Animation
      const targetDoorAngle = sim.doorLocked ? 0 : -Math.PI * 0.52;
      sim.doorAngle = THREE.MathUtils.damp(sim.doorAngle, targetDoorAngle, 14, dt);
      world.guardDoorPivot.rotation.y = sim.doorAngle;

      if (sim.state === 'TITLE_MENU' || sim.state === 'VICTORY') {
        // Atmospheric Courtyard Orbit Camera
        const orbitAngle = elapsedSec * 0.14;
        camera.position.set(
          Math.cos(orbitAngle) * 8.5,
          3.4 + Math.sin(elapsedSec * 0.3) * 0.35,
          Math.sin(orbitAngle) * 8.5 - 1.0
        );
        camera.lookAt(0, 1.8, -3.5);
        flashlight.intensity = 0;
      } else if (sim.state === 'PLAYING') {
        // 1. Shift Clock Progression (1 hour every 20 seconds -> 06:00 AM Victory)
        const shiftElapsed = now - sim.shiftStartMs;
        const hour = Math.min(TARGET_HOURS, Math.floor(shiftElapsed / HOUR_DURATION_MS));
        const hourProgress = Math.min(1, (shiftElapsed % HOUR_DURATION_MS) / HOUR_DURATION_MS);

        if (hour >= TARGET_HOURS) {
          sim.state = 'VICTORY';
          sim.activeAnomaly = null;
          clearAnomalyVisuals(world);
          soundEngine.stopNightWind();
          soundEngine.playVictoryChime();
          setUiGameState('VICTORY');
        }

        // 2. Player Movement (Virtual Joystick + Keyboard WASD)
        let inX = moveVecRef.current.x;
        let inY = moveVecRef.current.y;
        const k = keysRef.current;
        if (k['KeyA'] || k['ArrowLeft']) inX -= 1;
        if (k['KeyD'] || k['ArrowRight']) inX += 1;
        if (k['KeyW'] || k['ArrowUp']) inY -= 1;
        if (k['KeyS'] || k['ArrowDown']) inY += 1;

        const inputLen = Math.hypot(inX, inY);
        if (inputLen > 1) {
          inX /= inputLen;
          inY /= inputLen;
        }

        const isMoving = inputLen > 0.08;
        if (sim.sprinting && isMoving) {
          sim.stamina = Math.max(0, sim.stamina - 24 * dt);
          if (sim.stamina <= 0.5) sim.sprinting = false;
        } else {
          sim.stamina = Math.min(100, sim.stamina + 15 * dt);
        }

        const speed = sim.sprinting && sim.stamina > 1 ? 6.0 : 3.55;

        _forward.set(-Math.sin(sim.yaw), 0, -Math.cos(sim.yaw));
        _right.set(Math.cos(sim.yaw), 0, -Math.sin(sim.yaw));
        _moveDir.set(0, 0, 0);
        _moveDir.addScaledVector(_forward, -inY);
        _moveDir.addScaledVector(_right, inX);

        if (_moveDir.lengthSq() > 0.0001) {
          _moveDir.normalize();
          const stepX = _moveDir.x * speed * dt;
          const stepZ = _moveDir.z * speed * dt;

          const nextX = THREE.MathUtils.clamp(sim.pos.x + stepX, -11.4, 10.6);
          if (!collidesAny(nextX, sim.pos.y, sim.pos.z, PLAYER_RADIUS, world.colliders)) {
            sim.pos.x = nextX;
          }

          const nextZ = THREE.MathUtils.clamp(sim.pos.z + stepZ, -11.6, 10.8);
          if (!collidesAny(sim.pos.x, sim.pos.y, nextZ, PLAYER_RADIUS, world.colliders)) {
            sim.pos.z = nextZ;
          }

          // Smooth stairs / floor elevation transition
          const targetY = world.groundHeightAt(sim.pos.x, sim.pos.z, sim.pos.y);
          sim.pos.y = THREE.MathUtils.damp(sim.pos.y, targetY, 16, dt);

          // Distance-synced Footsteps & Head Bob
          const movedDist = Math.hypot(stepX, stepZ);
          sim.stepDistAcc += movedDist;
          sim.headBobPhase += movedDist * (sim.sprinting ? 4.4 : 3.4);

          const stepThreshold = sim.sprinting ? 1.28 : 1.55;
          if (sim.stepDistAcc >= stepThreshold) {
            sim.stepDistAcc = 0;
            const zone = detectZone(sim.pos);
            soundEngine.playFootstep(sim.sprinting, zone !== 'COURTYARD');
          }
        } else {
          sim.headBobPhase = 0;
        }

        // 3. Flashlight Battery & SpotLight Sync
        if (sim.flashlightOn) {
          sim.battery = Math.max(0, sim.battery - 1.9 * dt);
          if (sim.battery <= 0) {
            sim.flashlightOn = false;
            soundEngine.playFlashlightClick();
            showToast('نفدت بطارية المصباح!', 1800);
          }
        } else {
          const rechargeRate = isInsideGuardRoom(sim.pos) ? 5.5 : 1.4;
          sim.battery = Math.min(100, sim.battery + rechargeRate * dt);
        }

        // Camera position + subtle head bob + door impact shake
        const bobY = isMoving ? Math.sin(sim.headBobPhase) * (sim.sprinting ? 0.055 : 0.032) : 0;
        let shakeX = 0;
        let shakeY = 0;
        if (sim.cameraShake > 0.001) {
          shakeX = (Math.random() - 0.5) * sim.cameraShake;
          shakeY = (Math.random() - 0.5) * sim.cameraShake;
          sim.cameraShake = THREE.MathUtils.damp(sim.cameraShake, 0, 10, dt);
        }

        camera.position.set(sim.pos.x + shakeX, sim.pos.y + PLAYER_EYE_HEIGHT + bobY + shakeY, sim.pos.z);

        const cosP = Math.cos(sim.pitch);
        _camLookTarget.set(
          camera.position.x - Math.sin(sim.yaw) * cosP * 5,
          camera.position.y + Math.sin(sim.pitch) * 5,
          camera.position.z - Math.cos(sim.yaw) * cosP * 5
        );
        camera.lookAt(_camLookTarget);

        flashlight.position.copy(camera.position);
        flashlight.target.position.copy(_camLookTarget);
        flashlight.intensity = sim.flashlightOn ? (sim.battery < 15 && Math.random() < 0.08 ? 2.5 : 15.5) : 0;

        // 4. Raycast Interactive Objects
        interactTargetRef.current = updateInteractPrompt(sim);

        // 5. Anomaly Scheduler & AI Updates
        if (!sim.activeAnomaly) {
          const remainingShiftMs = TARGET_HOURS * HOUR_DURATION_MS - shiftElapsed;
          if (now >= sim.nextAnomalyAtMs && remainingShiftMs > 6_000) {
            spawnNextAnomaly(now, hour);
          }
        } else {
          // Handle each active anomaly
          if (sim.activeAnomaly === 'BOUCHKARA_STALKER' && sim.bouchkaraActive) {
            const bGroup = world.bouchkara.group;
            // Face player
            _toEntity.subVectors(sim.pos, bGroup.position);
            const dist = _toEntity.length();
            bGroup.rotation.y = Math.atan2(_toEntity.x, _toEntity.z);

            if (sim.bouchkaraBanging) {
              // Player locked inside Guard Room -> Bouchkara bangs on door then leaves
              world.bouchkara.leftArm.rotation.x = -0.7 + Math.sin(elapsedSec * 18) * 0.4;
              world.bouchkara.rightArm.rotation.x = -0.7 - Math.sin(elapsedSec * 18) * 0.4;

              if (Math.floor(elapsedSec * 2.5) !== Math.floor((elapsedSec - dt) * 2.5)) {
                soundEngine.playDoorBang();
                sim.cameraShake = 0.14;
              }
              if (now >= sim.bouchkaraLeaveAtMs) {
                sim.bouchkaraActive = false;
                sim.bouchkaraChasing = false;
                sim.bouchkaraBanging = false;
                sim.activeAnomaly = null;
                sim.survivedAnomalies += 1;
                sim.nextAnomalyAtMs = now + 9_500 + Math.random() * 4_500;
                clearAnomalyVisuals(world);
                showToast('رحل بوشكارة بعيداً عن الحراسة!', 2200);
              }
            } else if (!sim.bouchkaraChasing) {
              // Idle twitching peek
              world.bouchkara.head.rotation.z = Math.sin(elapsedSec * 4.5) * 0.14;
              // Check if player is staring directly at Bouchkara
              _forward.subVectors(_camLookTarget, camera.position).normalize();
              _toEntity.copy(bGroup.position).add(new THREE.Vector3(0, 1.4, 0)).sub(camera.position).normalize();
              const lookDot = _forward.dot(_toEntity);

              if ((lookDot > 0.83 && dist < 16) || dist < 4.2) {
                sim.bouchkaraStareSec += dt;
                if (sim.bouchkaraStareSec >= 0.95 || dist < 3.6) {
                  sim.bouchkaraChasing = true;
                  sim.anomalyDeadlineMs = now + 18_000;
                  soundEngine.playBouchkaraAlert();
                  showToast('بوشكارة يركض نحوك! اهرب لغرفة الحراسة وأغلق الباب!', 2800);
                }
              } else {
                sim.bouchkaraStareSec = Math.max(0, sim.bouchkaraStareSec - dt * 0.4);
              }

              // If player ignores Bouchkara until deadline -> Chase!
              if (now >= sim.anomalyDeadlineMs) {
                sim.bouchkaraChasing = true;
                sim.anomalyDeadlineMs = now + 16_000;
                soundEngine.playBouchkaraAlert();
              }
            } else {
              // CHASE MODE: Bouchkara sprints toward player or Guard Room door
              const targetDest =
                isInsideGuardRoom(sim.pos) && sim.doorLocked
                  ? new THREE.Vector3(-8.0, 0, 3.8)
                  : sim.pos;

              _toEntity.subVectors(targetDest, bGroup.position);
              const chaseDist = Math.hypot(_toEntity.x, _toEntity.z);
              if (chaseDist > 0.05) {
                const chaseSpeed = 4.65;
                bGroup.position.x += (_toEntity.x / chaseDist) * chaseSpeed * dt;
                bGroup.position.z += (_toEntity.z / chaseDist) * chaseSpeed * dt;
                const groundY = world.groundHeightAt(bGroup.position.x, bGroup.position.z, bGroup.position.y);
                bGroup.position.y = THREE.MathUtils.damp(bGroup.position.y, groundY, 12, dt);
              }

              // Aggressive arm lunge animation
              world.bouchkara.leftArm.rotation.x = -0.9 + Math.sin(elapsedSec * 14) * 0.35;
              world.bouchkara.rightArm.rotation.x = -0.9 - Math.sin(elapsedSec * 14) * 0.35;

              // Heartbeat scaling with proximity
              const beatInterval = dist < 6 ? 480 : 820;
              if (now - sim.lastHeartbeatMs >= beatInterval) {
                soundEngine.playHeartbeat(Math.max(0.2, 1 - dist / 14));
                sim.lastHeartbeatMs = now;
              }

              // Caught player outside or with unlocked door -> Jumpscare!
              if (dist < 1.35 && !(isInsideGuardRoom(sim.pos) && sim.doorLocked)) {
                triggerJumpscare('أمسك بك بوشكارة قبل أن تغلق باب غرفة الحراسة!');
              } else if (isInsideGuardRoom(sim.pos) && sim.doorLocked && chaseDist < 1.3) {
                sim.bouchkaraBanging = true;
                sim.bouchkaraLeaveAtMs = now + 3_200;
              }
            }
          } else if (sim.activeAnomaly === 'DOOR_KNOCKING') {
            const doorRig = world.aptDoors[sim.knockDoorIdx];
            if (doorRig) {
              // Spatial knocking every 2.2 seconds
              if (now - sim.lastKnockAtMs >= 2_200) {
                sim.lastKnockAtMs = now;
                const dDist = sim.pos.distanceTo(doorRig.position);
                const vol = Math.max(0.08, 0.55 - dDist * 0.028);
                soundEngine.playDoorKnock(vol);
              }
              doorRig.doorMesh.rotation.y = Math.sin(elapsedSec * 28) * 0.025;
            }
            if (now >= sim.anomalyDeadlineMs) {
              triggerJumpscare('خرج الكيان من باب الشقة في الطابق الأول!');
            }
          } else if (sim.activeAnomaly === 'POWER_OUTAGE') {
            if (now - sim.lastHeartbeatMs >= 950) {
              soundEngine.playHeartbeat(0.45);
              sim.lastHeartbeatMs = now;
            }
            if (now >= sim.anomalyDeadlineMs) {
              triggerJumpscare('تأخرت في إعادة الكهرباء وتسلل بوشكارة في العتمة!');
            }
          } else if (sim.activeAnomaly === 'TRASH_EYES') {
            const bin = world.trashBins[sim.trashBinIdx];
            if (bin) {
              bin.lid.rotation.x = -0.36 + Math.sin(elapsedSec * 9) * 0.05;
            }
            if (now >= sim.anomalyDeadlineMs) {
              triggerJumpscare('قفز الكائن من حاوية القمامة نحوك!');
            }
          }
        }

        // 6. Throttled HUD State Sync (~12 Hz so React never bogs down 60fps loop)
        if (now - lastHudSync >= 85) {
          lastHudSync = now;
          const timeLeftSec =
            sim.activeAnomaly && !sim.bouchkaraBanging
              ? Math.max(0, (sim.anomalyDeadlineMs - now) / 1000)
              : null;

          setHud({
            hour,
            hourProgress,
            zone: detectZone(sim.pos),
            stamina: sim.stamina,
            battery: sim.battery,
            flashlightOn: sim.flashlightOn,
            sprinting: sim.sprinting,
            doorLocked: sim.doorLocked,
            powerOut,
            chased: sim.bouchkaraChasing && !sim.bouchkaraBanging,
            activeAnomalyKind: sim.activeAnomaly,
            anomalyLabelAr: getAnomalyLabel(sim.activeAnomaly, sim.bouchkaraChasing),
            dangerSecondsLeft: timeLeftSec,
            interactPrompt: interactTargetRef.current,
            survivedAnomalies: sim.survivedAnomalies,
          });
        }
      }

      if (!contextLostRef.current) {
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    const onResize = () => {
      if (!mount) return;
      const w = Math.max(1, mount.clientWidth);
      const h = Math.max(1, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      soundEngine.stopNightWind();
      textures.disposeAll();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [clearAnomalyVisuals, showToast, triggerJumpscare]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (jumpscareTimerRef.current) window.clearTimeout(jumpscareTimerRef.current);
    };
  }, []);

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-zinc-950 text-zinc-100 select-none">
      {/* Isolated WebGL Canvas Container */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* WebGL Context Lost Fallback */}
      {webglLost && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-zinc-950 p-6 text-center">
          <p className="text-lg font-bold text-amber-400">جاري استعادة عرض الرسوميات الثلاثية الأبعاد...</p>
        </div>
      )}

      {/* ACTIVE PLAY HUD */}
      {uiGameState === 'PLAYING' && (
        <>
          {/* Center Crosshair */}
          <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center">
            <div
              className={`rounded-full transition-all duration-150 ${
                hud.interactPrompt?.highlighted
                  ? 'h-3 w-3 border-2 border-amber-400 bg-amber-300/60 shadow-[0_0_10px_#fbbf24]'
                  : 'h-1.5 w-1.5 bg-white/75'
              }`}
            />
          </div>

          {/* Chase Red Vignette */}
          {hud.chased && (
            <div className="animate-danger-vignette pointer-events-none fixed inset-0 z-10 border-4 border-red-600/50 shadow-[inset_0_0_90px_rgba(220,38,38,0.55)]" />
          )}

          {/* Minimal Unobstructed Top HUD Bar */}
          <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start justify-between px-4 pt-3">
            {/* Clock, Zone, and Door Status (Unboxed clean typography, tabular numerals) */}
            <div className="flex flex-col gap-1 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
              <div className="flex items-center gap-2 text-base font-extrabold text-amber-300 tabular-nums sm:text-lg">
                <span>{HOUR_LABELS_AR[hud.hour]}</span>
                <span className="text-zinc-500" aria-hidden="true">
                  ·
                </span>
                <span className="text-sm font-bold text-zinc-100">{ZONE_LABELS_AR[hud.zone]}</span>
                {hud.doorLocked && (
                  <>
                    <span className="text-zinc-500" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-xs font-bold text-emerald-400">باب الحراسة مقفل</span>
                  </>
                )}
              </div>
              <svg className="h-1 w-36 overflow-hidden rounded-sm bg-zinc-800/90" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true">
                <rect x="0" y="0" width={Math.round(hud.hourProgress * 100)} height="4" fill="#fbbf24" />
              </svg>
            </div>

            {/* Active Anomaly Warning Banner (Top-Center only when active) */}
            {hud.anomalyLabelAr && (
              <div className="mx-2 flex items-center gap-2 rounded-md border border-red-700/80 bg-zinc-950/90 px-3 py-1.5 text-xs font-bold text-red-400 shadow-lg">
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-500" />
                <span className="max-w-[210px] truncate sm:max-w-xs">{hud.anomalyLabelAr}</span>
                {hud.dangerSecondsLeft !== null && (
                  <span className="tabular-nums text-white">{hud.dangerSecondsLeft.toFixed(0)}ث</span>
                )}
              </div>
            )}

            {/* Sound Mute Toggle */}
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
              className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950/85 text-zinc-200 transition-colors hover:border-zinc-700 active:scale-95"
            >
              {muted ? <VolumeX className="h-5 w-5 text-red-400" /> : <Volume2 className="h-5 w-5" />}
            </button>
          </header>

          {/* Non-intrusive Action Toast */}
          {toastMsg && (
            <div className="pointer-events-none fixed inset-x-0 top-16 z-30 flex justify-center px-4">
              <div className="rounded-md border border-zinc-700/80 bg-zinc-950/90 px-3.5 py-1.5 text-xs font-semibold text-amber-200 shadow-md">
                {toastMsg}
              </div>
            </div>
          )}

          {/* Mobile Landscape Touch Controls (Joystick + Sprint + Look + Flashlight + Interact) */}
          <MobileControls
            moveVecRef={moveVecRef}
            onLookDelta={handleLookDelta}
            sprinting={hud.sprinting}
            stamina={hud.stamina}
            flashlightOn={hud.flashlightOn}
            battery={hud.battery}
            interactPrompt={hud.interactPrompt}
            onToggleSprint={handleToggleSprint}
            onToggleFlashlight={handleToggleFlashlight}
            onInteract={handleInteract}
          />
        </>
      )}

      {/* TITLE SCREEN OVERLAY */}
      {uiGameState === 'TITLE_MENU' && (
        <div className="fixed inset-0 z-30 flex flex-col justify-between bg-gradient-to-l from-black/85 via-black/60 to-black/35 p-5 sm:p-8">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-400">
              وضع الاستكشاف الليلي الثلاثي الأبعاد · من 12:00 ص حتى 06:00 ص
            </span>
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
              className="flex h-11 w-11 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950/85 text-zinc-200"
            >
              {muted ? <VolumeX className="h-5 w-5 text-red-400" /> : <Volume2 className="h-5 w-5" />}
            </button>
          </div>

          <div className="my-auto max-w-lg space-y-4">
            <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
              حارس الليل في الحي
            </h1>
            <p className="text-sm leading-relaxed text-zinc-300">
              تجوّل بحرية في ساحة العمارة، الدرج، والطابق الأول. راقب حاويات القمامة، أبواب الشقق، وقاطع الكهرباء، واهرب لغرفة الحراسة لقفل الباب الحديدي إذا طاردك <strong className="text-red-400">بوشكارة</strong>!
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-amber-300/90">
              <span>اليسار: عصا الحركة والركض</span>
              <span className="text-zinc-600" aria-hidden="true">·</span>
              <span>اليمين: تدوير الكاميرا · المصباح · التفاعل</span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={startNewShift}
              className="flex min-h-[52px] min-w-[200px] items-center justify-center rounded-xl bg-amber-500 px-8 text-base font-extrabold text-zinc-950 shadow-lg transition-transform hover:bg-amber-400 active:scale-95"
            >
              ابدأ المناوبة
            </button>
            <span className="hidden text-xs text-zinc-400 sm:inline">
              لوحة المفاتيح: WASD للحركة · Shift للركض · F للمصباح · E للتفاعل
            </span>
          </div>
        </div>
      )}

      {/* JUMPSCARE */}
      {uiGameState === 'JUMPSCARE' && <JumpscareOverlay />}

      {/* GAME OVER MODAL */}
      {uiGameState === 'GAME_OVER' && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-black/90 p-6 text-center">
          <AlertTriangle className="mb-3 h-12 w-12 text-red-500" />
          <h2 className="text-3xl font-extrabold text-red-500">انتهت المناوبة!</h2>
          <p className="mt-2 max-w-md text-sm text-zinc-300">{failReasonUi}</p>
          <div className="mt-4 flex items-center gap-3 text-xs text-zinc-400 tabular-nums">
            <span>الساعة: {HOUR_LABELS_AR[hud.hour]}</span>
            <span aria-hidden="true">·</span>
            <span>ظواهر تم تجاوزها: {hud.survivedAnomalies}</span>
          </div>
          <button
            type="button"
            onClick={startNewShift}
            className="mt-6 flex min-h-[52px] min-w-[240px] items-center justify-center gap-2 rounded-xl bg-red-600 px-6 text-base font-extrabold text-white shadow-lg transition-transform hover:bg-red-500 active:scale-95"
          >
            <RotateCcw className="h-5 w-5" />
            <span>Game Over - حاول مجدداً</span>
          </button>
        </div>
      )}

      {/* VICTORY MODAL (06:00 AM) */}
      {uiGameState === 'VICTORY' && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-black/70 p-6 text-center">
          <ShieldCheck className="mb-3 h-12 w-12 text-emerald-400" />
          <h2 className="text-3xl font-extrabold text-amber-200">أشرق الفجر · 06:00 ص</h2>
          <p className="mt-2 max-w-md text-sm text-zinc-100">
            نجحت في حراسة الحي طوال الليل وتصديت لجميع الظواهر الغريبة حتى الصباح!
          </p>
          <div className="mt-4 text-xs text-zinc-300 tabular-nums">
            ظواهر تم تجاوزها: {hud.survivedAnomalies}
          </div>
          <button
            type="button"
            onClick={startNewShift}
            className="mt-6 flex min-h-[52px] min-w-[220px] items-center justify-center rounded-xl bg-amber-400 px-6 text-base font-extrabold text-zinc-950 shadow-lg transition-transform hover:bg-amber-300 active:scale-95"
          >
            مناوبة جديدة
          </button>
        </div>
      )}
    </div>
  );
}
