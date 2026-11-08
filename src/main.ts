/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { TessellateModifier } from "three/examples/jsm/modifiers/TessellateModifier.js";
import { CARS, LEVELS, createTrainingScene, type CarConfig, type LevelConfig, type ObstacleConfig, type SceneId, type SpaceCondition } from "./data";
import { rectangleCorners, footprintsOverlap } from "./spatial";
import { buildTrainingEnvironment } from "./training-environment";
import { instanceParkedCars } from "./parked-car-instances";
import { wheelArchBody } from "./wheel-arch-body";
import { cameraRig, CameraTransition, sideCameraMode } from "./camera-transition";
import { SteeringWheelInput } from "./steering-wheel";
import { disposeSceneResources } from "./scene-resources";
import { RENDER_OPTIONS, renderPixelRatio, type RenderOptions } from "./render-options";
import { FramePacer } from "./frame-pacer";
import { stepDrive, type DriveMode } from "./drive-controls";
import { rearObstacleDistance, rearAlertLevel, type RearAlertLevel } from "./parking-sensors";
import { configureSideMirror, MirrorView } from "./side-mirrors";
import { configureOverview } from "./overview-camera";
import { cabinGeometry, driverEyeLocal, type DriverSide } from "./driver-view";
import { bendRoof, roofHeightAt, pillarGeometry, contourSedanBody, slopeHood } from "./car-shape";
import { directionalSteerAngle } from "./steering-control";
import { advanceVehicle, wheelLayout, wheelSteerAngle, wheelTravelScale } from "./vehicle-kinematics";
import { LESSON_PLAYBACK_SPEED, lessonDistance, nextLessonStep, sceneLesson, sampleLesson, type ParkingLesson } from "./parking-lesson";
import { ParkingLessonUI, lessonSteps } from "./parking-lesson-ui";
import { VehiclePresentation, PHYSICS_STEP } from "./vehicle-presentation";
import { CHECKPOINT_KEY, createCheckpoint, parseCheckpoint, checkpointState, checkpointIsClear, type PracticeCheckpoint } from "./practice-checkpoint";
import { applyStaticI18n, getLang, levelCopy, m, onLangChange, setLang, type Lang } from "./i18n";

type Gear = 1 | -1;
type ControlName = "left" | "right" | "forward" | "reverse" | "handbrake";

interface RunState {
  x: number;
  z: number;
  heading: number;
  speed: number;
  steer: number;
  gear: Gear;
  hold: number;
  parked: boolean;
}

interface SaveData {
  version: 2;
  car: string;
  level: SceneId;
  space: SpaceCondition;
  assists: boolean;
}

const $ = <T extends HTMLElement>(selector: string): T => {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing UI element: ${selector}`);
  return element;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const lerpAngle = (a: number, b: number, t: number) => {
  const delta = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + delta * t;
};
const angleDifference = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const parkingAngleDifference = (a: number, b: number) => Math.min(angleDifference(a, b), angleDifference(a, b + Math.PI));
const defaultSave = (): SaveData => ({ version: 2, car: "sedan", level: "training", space: "normal", assists: true });

class SoundSystem {
  private context?: AudioContext;
  private engine?: OscillatorNode;
  private engineGain?: GainNode;
  private lastSensorBeep = 0;

  ensure() {
    if (this.context) {
      if (this.context.state === "suspended") void this.context.resume();
      return;
    }
    const AudioContextCtor = window.AudioContext;
    this.context = new AudioContextCtor();
    this.engine = this.context.createOscillator();
    this.engine.type = "sawtooth";
    this.engineGain = this.context.createGain();
    this.engineGain.gain.value = 0;
    this.engine.connect(this.engineGain).connect(this.context.destination);
    this.engine.start();
  }

  updateEngine(speed: number, driving: boolean) {
    if (!this.context || !this.engine || !this.engineGain) return;
    const now = this.context.currentTime;
    const intensity = clamp(Math.abs(speed) / 9, 0, 1);
    this.engine.frequency.setTargetAtTime(48 + intensity * 92, now, .08);
    this.engineGain.gain.setTargetAtTime(!driving ? 0 : .018 + intensity * .022, now, .08);
  }

  tone(frequency: number, duration = .09, volume = .055, type: OscillatorType = "sine") {
    if (!this.context) return;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    const now = this.context.currentTime;
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
    oscillator.connect(gain).connect(this.context.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }

  collision() {
    this.tone(92, .18, .11, "square");
    window.setTimeout(() => this.tone(62, .12, .07, "sawtooth"), 35);
  }

  success() {
    [440, 554, 659].forEach((frequency, index) => window.setTimeout(() => this.tone(frequency, .23, .07), index * 115));
  }

  sensor(distance: number, nowMs: number) {
    if (!this.context || distance > 3.1) return;
    const interval = clamp(distance * 240, 100, 680);
    if (nowMs - this.lastSensorBeep > interval) {
      this.tone(distance < .75 ? 950 : 720, .055, .032);
      this.lastSensorBeep = nowMs;
    }
  }
}

class ParkingGame {
  private canvas = $("#game-canvas") as HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, .1, 240);
  private rearMirrorView = new MirrorView();
  private rearCamera = this.rearMirrorView.camera;
  private mirrorViews = {
    left: new MirrorView(),
    right: new MirrorView(),
  };
  private overviewCamera = new THREE.OrthographicCamera(-7, 7, 7, -7, .1, 100);
  private viewSettings = { mirrors: true, overview: false, rearCamera: false, driverSide: "left" as DriverSide };
  private cabinWheel?: THREE.Group;
  private mirrorHousings: THREE.Mesh[] = [];
  private settingsResume = false;
  private lessonUI!: ParkingLessonUI;
  private lessonResume = false;
  private lessonStarting = false;
  private lesson?: ParkingLesson;
  private lessonStep = 0;
  private lessonGroup?: THREE.Group;
  private lessonMarker?: THREE.Group;
  private lessonStatus = "";
  private demo?: { playing: boolean; progress: number; pauseFor: number; snapshot: { inGame: boolean; state: RunState; camera: number; primaryCamera: number; space: SpaceCondition; selectedLevel: number; lesson?: ParkingLesson; lessonStep: number } };
  private insetRects: Map<HTMLElement, DOMRect> = new Map();
  private clock = new THREE.Clock();
  private accumulator = 0;
  private lastFrame = 0;
  private frameRequest = 0;
  private ready = false;
  private framePacer = new FramePacer();
  private carGroup = new THREE.Group();
  private carWheels: THREE.Object3D[] = [];
  private frontWheels: THREE.Object3D[] = [];
  private brakeLights: THREE.MeshStandardMaterial[] = [];
  private targetGroup = new THREE.Group();
  private targetMaterial?: THREE.MeshStandardMaterial;
  private guideLine?: THREE.Line;
  private guideArrow?: THREE.Group;
  private garageRoof?: THREE.Group;
  private obstacles: ObstacleConfig[] = [];
  private obstacleMeshes: THREE.Object3D[] = [];
  private currentCar = CARS[0];
  private currentLevel = LEVELS[0];
  private selectedCar = 0;
  private selectedLevel = 0;
  private spaceCondition: SpaceCondition = "normal";
  private state: RunState = this.freshState();
  private checkpoint: PracticeCheckpoint | null = null;
  private presentation = new VehiclePresentation();
  private visualMotion = { x: 0, z: 0, heading: 0, speed: 0 };
  private controls: Record<ControlName, boolean> = { left: false, right: false, forward: false, reverse: false, handbrake: false };
  private braking = false;
  private driveMode: DriveMode = "direct";
  private activeControlPointers = new Map<number, { name: ControlName; button: HTMLButtonElement }>();
  private gamepadSteer = 0;
  private assists = true;
  private paused = false;
  private pendingSpace: SpaceCondition | null = null;
  private lockEscapeTime = 0;
  private inGame = false;
  private cameraMode = 0;
  private primaryCameraMode = 0;
  private cameraTransition = new CameraTransition();
  private cockpitPresentation = false;
  private collisionCooldown = 0;
  private collisionAlertUntil = 0;
  private rearAlert: RearAlertLevel = "hidden";
  private toastTimeout = 0;
  private rotateNoticeTimeout = 0;
  private previewAngle = -.55;
  private sound = new SoundSystem();
  private save: SaveData;
  private steeringInput: SteeringWheelInput;
  private renderOptions: RenderOptions = RENDER_OPTIONS.balanced;
  private cameraTarget = new THREE.Vector3();
  private cameraPosition = new THREE.Vector3();
  private rearCameraTarget = new THREE.Vector3();
  private tmpVec = new THREE.Vector3();
  private tmpSide = new THREE.Vector3();

  private ui = {
    app: $("#app"),
    garage: $("#garage-screen"),
    game: $("#game-screen"),
    carPicker: $("#car-picker"),
    levelPicker: $("#level-picker"),
    carName: $("#selected-car-name"),
    levelName: $("#selected-level-name"),
    specs: $("#car-specs"),
    start: $("#start-button") as HTMLButtonElement,
    speed: $("#speed"),
    steering: $("#steering-indicator"),
    sensor: $("#sensor-banner"),
    sensorText: $("#sensor-text"),
    rearView: $("#rear-view-monitor"),
    leftMirror: $("#left-mirror"),
    rightMirror: $("#right-mirror"),
    overview: $("#overview-monitor"),
    settings: $<HTMLDialogElement>("#settings-dialog"),
    toast: $("#toast"),
    rain: $("#rain-layer"),
    rotateNotice: $(".rotate-device"),
  };

  constructor() {
    try { this.checkpoint = parseCheckpoint(localStorage.getItem(CHECKPOINT_KEY)); } catch { /* Memory-only checkpoints remain available. */ }
    try {
      const saved = JSON.parse(localStorage.getItem("park-shift-view-settings") || "null");
      if (saved) this.viewSettings = {
        mirrors: saved.mirrors !== false, overview: saved.overview === true, rearCamera: saved.rearCamera === true,
        driverSide: saved.driverSide === "right" ? "right" : "left",
      };
    } catch { /* Storage can be unavailable or contain an older value. */ }
    let quality = "balanced";
    try { quality = localStorage.getItem("park-shift-quality") || quality; } catch { /* Storage can be disabled. */ }
    this.renderOptions = quality === "high" ? RENDER_OPTIONS.high : RENDER_OPTIONS.balanced;
    const qualitySelect = $<HTMLSelectElement>("#render-quality");
    qualitySelect.value = quality === "high" ? "high" : "balanced";
    try { this.driveMode = localStorage.getItem("park-shift-drive-mode") === "pedals" ? "pedals" : "direct"; } catch { /* Storage can be disabled. */ }
    const driveSelect = $<HTMLSelectElement>("#drive-mode");
    driveSelect.value = this.driveMode;
    driveSelect.addEventListener("change", () => {
      this.releaseControls();
      this.driveMode = driveSelect.value === "pedals" ? "pedals" : "direct";
      try { localStorage.setItem("park-shift-drive-mode", this.driveMode); } catch { /* Storage can be disabled. */ }
      this.applyLocale();
      driveSelect.blur();
    });
    const languageSelect = $<HTMLSelectElement>("#language-select");
    languageSelect.value = getLang();
    try {
      const parsed = JSON.parse(localStorage.getItem("park-shift-save") || "null");
      this.save = defaultSave();
      if (parsed?.version === 2 || parsed?.version === 1) {
        const legacyScenes: SceneId[] = ["training", "training", "training", "parallel", "garage", "training"];
        this.save.car = parsed.version === 1 ? (parsed.car === 2 ? "suv" : "sedan") : parsed.car;
        this.save.level = parsed.version === 1 ? legacyScenes[parsed.level] ?? "training" : parsed.level;
        this.save.space = parsed.space === "narrow" || parsed.space === "restricted" ? "restricted" : "normal";
        this.save.assists = parsed.assists !== false;
      }
    } catch {
      this.save = defaultSave();
    }
    this.selectedCar = Math.max(0, CARS.findIndex(car => car.id === this.save.car));
    this.selectedLevel = Math.max(0, LEVELS.findIndex(level => level.id === this.save.level));
    this.spaceCondition = this.save.space;
    this.assists = this.save.assists;

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(renderPixelRatio(devicePixelRatio, innerWidth, innerHeight, this.renderOptions));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = this.renderOptions.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.ui.app.classList.toggle("render-balanced", this.renderOptions === RENDER_OPTIONS.balanced);

    qualitySelect.addEventListener("change", () => {
      this.releaseControls();
      this.renderOptions = qualitySelect.value === "high" ? RENDER_OPTIONS.high : RENDER_OPTIONS.balanced;
      try { localStorage.setItem("park-shift-quality", qualitySelect.value); } catch { /* Storage can be disabled. */ }
      this.renderer.shadowMap.enabled = this.renderOptions.shadows;
      this.ui.app.classList.toggle("render-balanced", this.renderOptions === RENDER_OPTIONS.balanced);
      this.resize();
      this.inGame ? this.buildLevel() : this.buildGarage();
      this.updateGearUI();
      qualitySelect.blur();
    });

    languageSelect.addEventListener("change", () => {
      setLang(languageSelect.value as Lang);
      languageSelect.blur();
    });

    this.steeringInput = new SteeringWheelInput(
      () => this.inGame && !this.paused && !this.demo,
      () => THREE.MathUtils.degToRad(this.currentCar.maxSteer),
      () => this.state.steer,
      () => { this.lockEscapeTime = performance.now(); this.openSettings(); },
    );
    this.lessonUI = new ParkingLessonUI(() => this.startLesson(), () => this.startDemo(), () => this.closeLesson());
    this.bindUI();
    onLangChange(() => this.applyLocale());
    this.applyLocale();
    this.buildGarage();
    this.clock.start();
    this.frameRequest = requestAnimationFrame(this.frame);
  }

  private applyLocale() {
    applyStaticI18n();
    this.renderPickers();
    this.updateAssistUI();
    this.steeringInput.refreshLocale();
    this.updateDriveUI();
    $("#garage-lesson").textContent = getLang() === "zh" ? "停车指南" : "Parking guide";
    $("#game-lesson").textContent = getLang() === "zh" ? "停车指南" : "Parking guide";
    this.renderLessonCoach(true);
  }

  private freshState(): RunState {
    return { x: 0, z: 0, heading: 0, speed: 0, steer: 0, gear: 1, hold: 0, parked: false };
  }

  private updateCheckpointUI() {
    $<HTMLButtonElement>("#checkpoint-save").disabled = !this.inGame || Boolean(this.demo);
    $<HTMLButtonElement>("#checkpoint-load").disabled = !this.checkpoint || Boolean(this.demo);
    const saved = this.checkpoint;
    $("#checkpoint-status").textContent = saved
      ? `${m().carClass[CARS.find(car => car.id === saved.car)!.classKey]} · ${levelCopy(saved.scene).shortName} · ${m().garage[saved.space === "normal" ? "normalSpace" : saved.space === "narrow" ? "narrowSpace" : "restrictedSpace"]}`
      : m().checkpoint.empty;
  }

  private saveCheckpoint() {
    if (!this.inGame || this.demo) return;
    this.checkpoint = createCheckpoint({ car: this.currentCar.id, scene: this.currentLevel.id, space: this.spaceCondition }, this.state);
    let persisted = true;
    try { localStorage.setItem(CHECKPOINT_KEY, JSON.stringify(this.checkpoint)); } catch { persisted = false; }
    this.updateCheckpointUI();
    if (this.ui.settings.open) $("#checkpoint-status").textContent = `${persisted ? m().checkpoint.saved : m().checkpoint.memoryOnly} · ${$("#checkpoint-status").textContent}`;
    this.showToast(persisted ? m().checkpoint.saved : m().checkpoint.memoryOnly);
  }

  private loadCheckpoint() {
    if (this.demo) return;
    const saved = this.checkpoint;
    if (!saved) { this.showToast(m().checkpoint.unavailable); return; }
    if (!checkpointIsClear(saved)) {
      if (this.ui.settings.open) $("#checkpoint-status").textContent = m().checkpoint.obstructed;
      this.showToast(m().checkpoint.obstructed, true);
      return;
    }
    this.settingsResume = false;
    if (this.ui.settings.open) this.ui.settings.close();
    this.releaseControls();
    this.selectedCar = CARS.findIndex(car => car.id === saved.car);
    this.selectedLevel = LEVELS.findIndex(level => level.id === saved.scene);
    this.spaceCondition = saved.space;
    for (const id of ["#space-condition", "#settings-space-condition"]) $<HTMLSelectElement>(id).value = this.spaceCondition;
    this.renderPickers();
    this.startRun();
    this.state = checkpointState(saved);
    this.steeringInput.syncClassic(this.state.steer, true);
    this.resetPresentation();
    this.updateGearUI();
    this.showToast(m().checkpoint.loaded);
  }

  private persist() {
    this.save.car = CARS[this.selectedCar].id;
    this.save.level = LEVELS[this.selectedLevel].id;
    this.save.space = this.spaceCondition;
    this.save.assists = this.assists;
    localStorage.setItem("park-shift-save", JSON.stringify(this.save));
  }

  private bindUI() {
    for (const id of ["#space-condition", "#settings-space-condition"]) {
      const select = $<HTMLSelectElement>(id);
      select.value = this.spaceCondition;
      select.addEventListener("change", () => {
        const next = select.value as SpaceCondition;
        if (next === this.spaceCondition) return;
        if (!this.inGame) { this.applySpaceCondition(next); return; }
        this.pendingSpace = next;
        $("#space-reset-confirm").hidden = false;
        $<HTMLSelectElement>("#settings-space-condition").disabled = true;
      });
    }
    $("#space-reset-cancel").addEventListener("click", () => this.cancelSpaceChange());
    $("#space-reset-apply").addEventListener("click", () => {
      const next = this.pendingSpace;
      if (!next) return;
      this.cancelSpaceChange();
      this.applySpaceCondition(next);
      if (this.inGame) {
        this.startRun();
        this.paused = true;
        this.settingsResume = true;
        this.updateViewPresentation();
      }
    });
    $("#settings-button").addEventListener("click", () => this.openSettings());
    $("#settings-close").addEventListener("click", () => this.ui.settings.close());
    this.ui.settings.addEventListener("close", () => {
      this.cancelSpaceChange();
      $<HTMLButtonElement>("#settings-button").blur();
      if (this.settingsResume) {
        this.paused = false;
        this.clock.getDelta();
        this.resetPresentation();
      }
      this.settingsResume = false;
      this.updateViewPresentation();
    });
    const saveViewSettings = () => {
      try { localStorage.setItem("park-shift-view-settings", JSON.stringify(this.viewSettings)); } catch { /* Storage can be disabled. */ }
      this.insetRects.clear();
      this.updateViewPresentation();
    };
    const driverSide = $<HTMLSelectElement>("#driver-side");
    driverSide.value = this.viewSettings.driverSide;
    driverSide.addEventListener("change", () => {
      this.releaseControls();
      this.viewSettings.driverSide = driverSide.value === "right" ? "right" : "left";
      if (this.cabinWheel) this.cabinWheel.position.x = driverEyeLocal(this.currentCar, this.viewSettings.driverSide).x;
      saveViewSettings();
    });
    document.querySelectorAll<HTMLButtonElement>("[data-gear]").forEach((button) => {
      button.addEventListener("click", () => this.setGear(Number(button.dataset.gear) as Gear));
    });
    this.ui.start.addEventListener("click", () => this.startRun());
    $("#garage-lesson").addEventListener("click", () => this.openLesson());
    $("#game-lesson").addEventListener("click", () => this.openLesson());
    $("#lesson-restart").addEventListener("click", () => this.startLesson());
    $("#lesson-exit").addEventListener("click", () => this.demo ? this.exitDemo() : this.clearLesson());
    $("#demo-play").addEventListener("click", () => {
      if (!this.demo) return;
      if (!this.demo.playing && this.lessonStep === (this.lesson?.segments.length ?? 0) - 1 && this.demo.progress >= 1) {
        this.lessonStep = 0;
        this.demo.progress = 0;
        this.demo.pauseFor = 0;
        this.applyDemoPose(0);
      }
      this.demo.playing = !this.demo.playing;
      this.renderLessonCoach(true);
    });
    $("#demo-prev").addEventListener("click", () => this.seekDemo(-1));
    $("#demo-next").addEventListener("click", () => this.seekDemo(1));
    $("#overview-close").addEventListener("click", () => this.toggleOverview());
    $("#settings-restart").addEventListener("click", () => {
      this.settingsResume = false;
      this.ui.settings.close();
      this.startRun();
    });
    $("#settings-garage").addEventListener("click", () => {
      this.settingsResume = false;
      this.ui.settings.close();
      this.openGarage();
    });
    $("#checkpoint-save").addEventListener("click", () => this.saveCheckpoint());
    $("#checkpoint-load").addEventListener("click", () => this.loadCheckpoint());

    const keyControl: Record<string, ControlName> = {
      KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right",
      KeyW: "forward", ArrowUp: "forward", KeyS: "reverse", ArrowDown: "reverse", Space: "handbrake",
    };
    window.addEventListener("keydown", (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (this.lessonUI.open) {
        if (event.code === "Escape") { event.preventDefault(); this.lessonUI.close(); }
        return;
      }
      if (this.demo && event.code === "Escape") { event.preventDefault(); this.exitDemo(); return; }
      if (event.code === "Escape") {
        event.preventDefault();
        if (event.repeat || performance.now() - this.lockEscapeTime < 250) return;
        this.ui.settings.open ? this.ui.settings.close() : this.openSettings();
        return;
      }
      if (this.ui.settings.open) return;
      if (this.demo && !["Tab", "KeyQ", "KeyE", "Digit1", "Numpad1", "Digit2", "Numpad2", "Digit3", "Numpad3", "KeyH"].includes(event.code)) return;
      if (event.target instanceof Element && event.target.closest("select, input, textarea, [contenteditable=true]")) return;
      if (this.steeringInput.handleKeyDown(event)) return;
      const control = keyControl[event.code];
      if (control) {
        this.controls[control] = true;
        if (control === "left" || control === "right") this.steeringInput.setDirectionalInput(true);
        event.preventDefault();
      }
      if (event.code === "Tab" && !event.shiftKey && this.inGame) event.preventDefault();
      if (event.repeat) return;
      if (event.code === "KeyK" && this.inGame && !this.paused) { event.preventDefault(); this.saveCheckpoint(); }
      if (event.code === "KeyL" && this.inGame && !this.paused) { event.preventDefault(); this.loadCheckpoint(); }
      if (event.code === "KeyR" && this.inGame && !this.paused) this.setGear(this.state.gear === 1 ? -1 : 1);
      if (event.code === "Tab" && !event.shiftKey && this.inGame) { event.preventDefault(); this.switchCamera(); }
      if (event.code === "KeyQ" && this.inGame) this.switchCamera(4, true);
      if (event.code === "KeyE" && this.inGame) this.switchCamera(5, true);
      if (["Digit1", "Numpad1"].includes(event.code) && this.inGame) { event.preventDefault(); this.toggleOverview(); }
      if (["Digit2", "Numpad2"].includes(event.code) && this.inGame) { event.preventDefault(); this.toggleObservation("rearCamera"); }
      if (["Digit3", "Numpad3"].includes(event.code) && this.inGame) { event.preventDefault(); this.toggleObservation("mirrors"); }
      if (event.code === "KeyH" && this.inGame) this.toggleAssists();
    });
    window.addEventListener("keyup", (event) => {
      const control = keyControl[event.code];
      if (control) this.controls[control] = false;
      if (control === "left" || control === "right") this.steeringInput.setDirectionalInput(this.controls.left || this.controls.right || this.gamepadSteer !== 0);
    });
    window.addEventListener("blur", () => this.releaseControls());
    window.addEventListener("pagehide", () => this.releaseControls());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.releaseControls();
        cancelAnimationFrame(this.frameRequest);
        this.frameRequest = 0;
      } else if (!this.frameRequest) {
        this.clock.getDelta();
        this.resetPresentation();
        this.framePacer.reset();
        this.frameRequest = requestAnimationFrame(this.frame);
      }
    });

    const releasePointer = (event: PointerEvent) => this.releaseControlPointer(event.pointerId);
    window.addEventListener("pointerup", releasePointer, true);
    window.addEventListener("pointercancel", releasePointer, true);

    const mobileControls = $("#mobile-controls");
    ["selectstart", "contextmenu", "dragstart"].forEach((eventName) => {
      mobileControls.addEventListener(eventName, (event) => event.preventDefault());
    });

    document.querySelectorAll<HTMLButtonElement>("[data-control]").forEach((button) => {
      const name = button.dataset.control as ControlName;
      const press = (event: PointerEvent) => {
        if (this.demo) return;
        event.preventDefault();
        event.stopPropagation();
        this.sound.ensure();
        this.releaseControlPointer(event.pointerId);
        this.activeControlPointers.set(event.pointerId, { name, button });
        try { button.setPointerCapture(event.pointerId); } catch { /* Safari can reject capture during interrupted gestures. */ }
        this.controls[name] = true;
        button.classList.add("pressed");
        if (navigator.vibrate) navigator.vibrate(8);
      };
      const release = (event: PointerEvent) => {
        event.preventDefault();
        this.releaseControlPointer(event.pointerId);
      };
      const move = (event: PointerEvent) => {
        if (!this.activeControlPointers.has(event.pointerId)) return;
        const rect = button.getBoundingClientRect();
        const tolerance = 28;
        if (
          event.clientX < rect.left - tolerance || event.clientX > rect.right + tolerance
          || event.clientY < rect.top - tolerance || event.clientY > rect.bottom + tolerance
        ) this.releaseControlPointer(event.pointerId);
      };
      button.addEventListener("pointerdown", press);
      button.addEventListener("pointermove", move);
      button.addEventListener("pointerup", release);
      button.addEventListener("pointercancel", release);
      button.addEventListener("lostpointercapture", releasePointer);
    });

    window.addEventListener("resize", this.resize);
    this.canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      this.showToast(m().toast.graphicsLost);
    });
    this.canvas.addEventListener("webglcontextrestored", () => {
      this.inGame ? this.buildLevel() : this.buildGarage();
      this.showToast(m().toast.graphicsRestored);
    });
  }

  private releaseControlPointer(pointerId: number) {
    const active = this.activeControlPointers.get(pointerId);
    if (!active) return;

    this.activeControlPointers.delete(pointerId);
    const sameControlStillPressed = [...this.activeControlPointers.values()].some(({ name }) => name === active.name);
    const sameButtonStillPressed = [...this.activeControlPointers.values()].some(({ button }) => button === active.button);
    this.controls[active.name] = sameControlStillPressed;
    if (!sameButtonStillPressed) active.button.classList.remove("pressed");

    try {
      if (active.button.hasPointerCapture(pointerId)) active.button.releasePointerCapture(pointerId);
    } catch { /* The browser may already have cancelled the pointer. */ }
  }

  private releaseControls() {
    this.gamepadSteer = 0;
    this.braking = false;
    this.steeringInput.stop();
    const activePointers = [...this.activeControlPointers.entries()];
    this.activeControlPointers.clear();
    Object.keys(this.controls).forEach((key) => { this.controls[key as ControlName] = false; });
    document.querySelectorAll(".pressed").forEach((node) => node.classList.remove("pressed"));
    activePointers.forEach(([pointerId, { button }]) => {
      try {
        if (button.hasPointerCapture(pointerId)) button.releasePointerCapture(pointerId);
      } catch { /* Pointer capture is already gone. */ }
    });
  }

  private renderPickers() {
    const copy = m();
    this.currentCar = CARS[this.selectedCar];
    this.currentLevel = createTrainingScene(LEVELS[this.selectedLevel].id, this.spaceCondition);
    const levelText = levelCopy(this.currentLevel.id);
    this.ui.carName.textContent = copy.carClass[this.currentCar.classKey];
    this.ui.levelName.textContent = levelText.name;
    this.ui.carPicker.replaceChildren();
    CARS.forEach((car, index) => {
      const button = document.createElement("button");
      button.className = `car-option${index === this.selectedCar ? " active" : ""}`;
      button.type = "button";
      button.setAttribute("role", "radio");
      button.setAttribute("aria-checked", String(index === this.selectedCar));
      button.innerHTML = `<small>${car.length.toFixed(2)} × ${car.width.toFixed(2)} m</small><strong><i style="background:#${car.color.toString(16).padStart(6, "0")}"></i>${copy.carClass[car.classKey]}</strong>`;
      button.addEventListener("click", () => {
        this.selectedCar = index;
        this.renderPickers();
        this.buildGarage();
        this.persist();
      });
      this.ui.carPicker.append(button);
    });

    this.ui.levelPicker.replaceChildren();
    LEVELS.forEach((level, index) => {
      const text = levelCopy(level.id);
      const button = document.createElement("button");
      button.className = `level-option${index === this.selectedLevel ? " active" : ""}`;
      button.type = "button";
      button.dataset.index = String(index + 1).padStart(2, "0");
      button.setAttribute("role", "radio");
      button.setAttribute("aria-checked", String(index === this.selectedLevel));
      button.innerHTML = `<strong>${text.shortName}</strong><small>${text.condition}</small>`;
      button.addEventListener("click", () => {
        this.selectedLevel = index;
        this.renderPickers();
        this.persist();
      });
      this.ui.levelPicker.append(button);
    });

    const car = this.currentCar, level = this.currentLevel;
    this.ui.specs.innerHTML = `<span>${copy.garage.dimensions} <b>${car.length.toFixed(2)} × ${car.width.toFixed(2)} × ${car.height.toFixed(2)} m</b></span><span>${copy.garage.wheelbase} <b>${car.wheelbase.toFixed(2)} m</b></span>`;
    const bayWidth = (level.zone.width / car.width).toFixed(1), bayLength = (level.zone.length / car.length).toFixed(1), aisle = (level.aisleWidth / car.width).toFixed(1);
    const roadsideCars = level.id === "parallel" ? level.obstacles.filter(o => o.kind === "car") : [];
    const front = roadsideCars.filter(o => o.x > level.zone.x).sort((a, b) => a.x - b.x)[0];
    const rear = roadsideCars.filter(o => o.x < level.zone.x).sort((a, b) => b.x - a.x)[0];
    const bumperGap = front && rear ? ((front.x - front.length / 2 - rear.x - rear.length / 2) / car.length).toFixed(1) : undefined;
    $("#scene-details").textContent = getLang() === "zh"
      ? `${levelText.description} · 车位约 ${bayWidth} 车宽 × ${bayLength} 车长${bumperGap ? ` · 前后车净距约 ${bumperGap} 车长` : ""} · 通道约 ${aisle} 车宽`
      : `${levelText.description} · Bay ≈ ${bayWidth} car widths × ${bayLength} car lengths${bumperGap ? ` · Gap between cars ≈ ${bumperGap} car lengths` : ""} · Aisle ≈ ${aisle} car widths`;

  }

  private updateAssistUI() {
    if (this.guideLine) this.guideLine.visible = this.assists;
    if (this.guideArrow) this.guideArrow.visible = this.assists && !this.lesson;
    if (this.targetMaterial) {
      this.targetMaterial.opacity = this.assists ? .25 : .065;
      this.targetMaterial.emissiveIntensity = this.assists ? .65 : .12;
    }
  }

  private toggleAssists() {
    this.assists = !this.assists;
    this.updateAssistUI();
    this.persist();
    if (this.inGame) {
      this.showToast(this.assists ? m().toast.assistsOn : m().toast.assistsOff);
    }
  }

  private buildGarage() {
    this.inGame = false;
    this.currentCar = CARS[this.selectedCar];
    this.currentLevel = createTrainingScene(LEVELS[this.selectedLevel].id, this.spaceCondition);
    this.resetScene(0x0a1518, 0x0a1518, .018);
    this.addLighting(false, false);

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(15, 64),
      new THREE.MeshStandardMaterial({ color: 0x172124, roughness: .7, metalness: .15 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    for (let radius = 4; radius <= 12; radius += 4) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(radius - .015, radius + .015, 64),
        new THREE.MeshBasicMaterial({ color: 0x536466, transparent: true, opacity: .22, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = .012;
      this.scene.add(ring);
    }

    this.carGroup = this.createCarModel(this.currentCar, this.currentCar.color);
    this.carGroup.position.set(2.8, 0, 0);
    this.carGroup.rotation.y = this.previewAngle;
    this.scene.add(this.carGroup);
    const shadowDisc = new THREE.Mesh(new THREE.CircleGeometry(3.4, 48), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .18, depthWrite: false }));
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.set(2.8, .02, 0);
    this.scene.add(shadowDisc);

    this.camera.position.set(10.8, 5.4, 11.8);
    this.camera.lookAt(2.8, .7, 0);
    this.cameraPosition.copy(this.camera.position);
    this.cameraTarget.set(2.8, .7, 0);
    this.ui.rain.classList.remove("active");
  }

  private startRun(persistSelection = true) {
    this.clearLesson();
    this.sound.ensure();
    this.currentCar = CARS[this.selectedCar];
    this.currentLevel = createTrainingScene(LEVELS[this.selectedLevel].id, this.spaceCondition);
    this.state = this.freshState();
    Object.assign(this.state, this.currentLevel.spawn);
    this.resetPresentation();
    this.cameraMode = this.primaryCameraMode;
    if ([0, 1, 3].includes(this.cameraMode)) this.primaryCameraMode = this.cameraMode;
    this.cameraTransition.reset(cameraRig(this.cameraMode, driverEyeLocal(this.currentCar, this.viewSettings.driverSide), innerHeight > innerWidth, innerWidth / innerHeight));
    this.collisionCooldown = 0;
    this.collisionAlertUntil = 0;
    this.rearAlert = "hidden";
    this.inGame = true;
    this.paused = false;
    this.releaseControls();
    this.steeringInput.reset();
    this.buildLevel();
    this.ui.garage.classList.remove("active");
    this.ui.game.classList.add("active");
    this.ui.app.classList.add("in-game");
    window.clearTimeout(this.rotateNoticeTimeout);
    this.ui.rotateNotice.classList.add("visible");
    this.rotateNoticeTimeout = window.setTimeout(() => this.ui.rotateNotice.classList.remove("visible"), 3200);
    this.ui.speed.textContent = "0";
    this.updateGearUI();
    if (persistSelection) this.persist();
  }

  private buildLevel() {
    const level = this.currentLevel;
    this.resetScene(level.night ? 0x02070c : level.garage ? 0x717975 : 0x8aa7a4, level.night ? 0x040b12 : level.garage ? 0x717975 : 0x879c97, level.garage ? .008 : level.night ? .025 : .011);
    this.addLighting(Boolean(level.night), Boolean(level.garage));

    const groundMaterial = new THREE.MeshStandardMaterial({
      color: level.garage ? 0x252a2a : level.night ? 0x172124 : 0x4e5a57,
      roughness: level.rain ? .33 : .86,
      metalness: level.rain ? .38 : .05,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(level.worldSize, level.worldSize), groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    this.addWorldDetails(level);
    this.obstacles = [...level.obstacles];
    this.obstacleMeshes = [];
    const parked = this.obstacles.filter(obstacle => obstacle.kind === "car");
    if (parked.length) this.scene.add(instanceParkedCars(this.createCarModel(CARS[0], 0xffffff, true), parked, CARS[0]));
    for (const obstacle of this.obstacles) if (obstacle.kind !== "car") this.addObstacle(obstacle);
    this.addParkingZone(level);

    this.carGroup = this.createCarModel(this.currentCar, this.currentCar.color);
    this.carGroup.position.set(this.state.x, 0, this.state.z);
    this.carGroup.rotation.y = this.state.heading;
    this.scene.add(this.carGroup);
    if (level.night) this.addHeadlights();

    this.camera.position.set(this.state.x - 8 * Math.sin(this.state.heading), 4.7, this.state.z - 8 * Math.cos(this.state.heading));
    this.cameraTarget.set(this.state.x, 1, this.state.z);
    this.cameraPosition.copy(this.camera.position);
    this.ui.rain.classList.toggle("active", Boolean(level.rain));
    this.updateAssistUI();
    if (this.lesson) this.addLessonPath();
  }

  private resetScene(background: number, fogColor: number, fogDensity: number) {
    disposeSceneResources(this.scene);
    this.lessonGroup = undefined;
    this.lessonMarker = undefined;
    this.renderer.renderLists.dispose();
    this.scene.background = new THREE.Color(background);
    this.scene.fog = new THREE.FogExp2(fogColor, fogDensity);
    this.carWheels = [];
    this.frontWheels = [];
    this.brakeLights = [];
    this.cabinWheel = undefined;
    this.cockpitPresentation = false;
    this.mirrorHousings = [];
    this.obstacles = [];
    this.obstacleMeshes = [];
    this.targetGroup = new THREE.Group();
    this.targetMaterial = undefined;
    this.guideLine = undefined;
    this.guideArrow = undefined;
    this.garageRoof = undefined;
  }

  private addLighting(night: boolean, garage: boolean) {
    const hemisphere = new THREE.HemisphereLight(night ? 0x385273 : 0xdcebea, night ? 0x09100f : 0x29302d, night ? .65 : garage ? 1.15 : 1.8);
    this.scene.add(hemisphere);
    const sun = new THREE.DirectionalLight(night ? 0x7994ba : 0xfff1d8, night ? .55 : 2.15);
    sun.position.set(-12, 22, -8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -25;
    sun.shadow.camera.right = 25;
    sun.shadow.camera.top = 25;
    sun.shadow.camera.bottom = -25;
    sun.shadow.bias = -.0008;
    this.scene.add(sun);
    if (garage) {
      for (let x = -10; x <= 10; x += 5) {
        const strip = new THREE.RectAreaLight(0xdffbff, 1.7, 3.2, .16);
        strip.position.set(x, 3.5, 2);
        strip.rotation.x = -Math.PI / 2;
        this.scene.add(strip);
      }
    }
  }

  private createCarModel(config: CarConfig, color: number, simplified = false) {
    const group = new THREE.Group();
    group.name = `${config.id}-car-model`;

    const isSuv = config.id === "suv";
    const isSedan = config.id === "sedan";
    const paintColor = new THREE.Color(color);
    const bodyMaterial = new THREE.MeshPhysicalMaterial({ color: paintColor, roughness: isSedan ? .32 : .2, metalness: .48, clearcoat: this.renderOptions.clearcoat, clearcoatRoughness: .16 });
    const bodyShadeMaterial = new THREE.MeshPhysicalMaterial({ color: paintColor.clone().multiplyScalar(.72), roughness: .28, metalness: .42, clearcoat: this.renderOptions.clearcoat > 0 ? .48 : 0, clearcoatRoughness: .24 });
    bodyMaterial.userData.vehiclePaint = bodyShadeMaterial.userData.vehiclePaint = true;
    const trimMaterial = new THREE.MeshStandardMaterial({ color: 0x0d1315, roughness: .38, metalness: .35 });
    const softTrimMaterial = new THREE.MeshStandardMaterial({ color: 0x171e20, roughness: .78, metalness: .05 });
    const glassMaterial = new THREE.MeshPhysicalMaterial({ color: 0x253e49, roughness: .08, metalness: .18, transparent: true, opacity: .72, transmission: this.renderOptions.transmission, thickness: .08 });
    const tireMaterial = new THREE.MeshStandardMaterial({ color: 0x080a0b, roughness: .94, metalness: .02 });
    const rimMaterial = new THREE.MeshStandardMaterial({ color: 0xb9c2c5, roughness: .38, metalness: .35 });
    const brakeMaterial = new THREE.MeshStandardMaterial({ color: 0x30383a, roughness: .26, metalness: .85 });
    const caliperMaterial = new THREE.MeshStandardMaterial({ color: 0xd94338, roughness: .34, metalness: .32 });
    const chromeMaterial = new THREE.MeshStandardMaterial({ color: 0xc8d1d2, roughness: .15, metalness: .95 });
    const interiorMaterial = new THREE.MeshStandardMaterial({ color: 0x111719, roughness: .82, metalness: .04 });
    const headlightMaterial = new THREE.MeshPhysicalMaterial({ color: 0xeefcff, emissive: 0xcff6ff, emissiveIntensity: 1.7, roughness: .08, metalness: .06, transparent: true, opacity: .94 });
    const runningLightMaterial = new THREE.MeshBasicMaterial({ color: 0xe9ffff });
    const amberMaterial = new THREE.MeshStandardMaterial({ color: 0xffb547, emissive: 0xff8a22, emissiveIntensity: 1.25, roughness: .18 });
    const tailMaterialLeft = new THREE.MeshStandardMaterial({ color: 0xe32838, emissive: 0x9b0916, emissiveIntensity: .7, roughness: .2 });
    const tailMaterialRight = tailMaterialLeft.clone();
    const plateMaterial = new THREE.MeshBasicMaterial({ color: 0xe9eee5 });

    const place = <T extends THREE.Object3D>(object: T, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
      object.position.set(x, y, z);
      object.rotation.set(rx, ry, rz);
      group.add(object);
      return object;
    };
    const rounded = (width: number, height: number, depth: number, material: THREE.Material, radius = .05) => {
      const mesh = new THREE.Mesh(new RoundedBoxGeometry(width, height, depth, simplified ? 2 : 4, radius), material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };

    const layout = wheelLayout(config);
    const wheelRadius = layout.radius;
    const wheelWidth = layout.wheelWidth;
    const shoulderHeight = isSuv ? .5 : .44;
    const shoulderY = isSuv ? .76 : .72;
    const cabin = cabinGeometry(config);
    const frameMaterial = new THREE.MeshBasicMaterial({ color: 0x4e5b58 });
    const { roofY, greenhouseBottom, greenhouseHeight, greenhouseWidth, greenhouseLength, greenhouseZ, hoodLength, hoodZ } = cabin;
    // The inner side wall and beltline must pass under both end pillars.
    // Independent length ratios left the C-pillar hanging beyond the door trim.
    const doorFrontZ = cabin.aPillarZ + .08;
    const doorRearZ = cabin.cPillarZ - .12;
    const doorLength = doorFrontZ - doorRearZ;
    const doorCenterZ = (doorFrontZ + doorRearZ) / 2;
    const trunkLength = config.length * (isSedan ? .18 : isSuv ? .16 : .13);
    const trunkZ = -config.length * .5 + trunkLength * .56;

    // Keep the underbody inboard; the visible sides must leave actual openings around the wheels.
    place(rounded(config.width * .66, .28, config.length * .91, bodyShadeMaterial, .08), 0, .52, 0);
    const bodyLength = config.length * (isSedan ? .94 : .84);
    let bodyGeometry: THREE.BufferGeometry = wheelArchBody(config.width, bodyLength,
      shoulderY - shoulderHeight / 2, shoulderY + shoulderHeight / 2, config.wheelbase, wheelRadius);
    if (isSedan) {
      const original = bodyGeometry;
      bodyGeometry = new TessellateModifier(.3, 4).modify(original);
      original.dispose();
      contourSedanBody(bodyGeometry, bodyLength, shoulderY - shoulderHeight / 2, shoulderY + shoulderHeight / 2, cabin);
    }
    const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
    body.castShadow = body.receiveShadow = true;
    group.add(body);
    const hood = place(rounded(config.width * .9, cabin.hoodThickness, hoodLength, bodyMaterial, .065), 0, cabin.hoodTop - cabin.hoodThickness / 2, hoodZ);
    if (isSedan) slopeHood(hood.geometry, hoodLength);
    hood.userData.cockpitVisible = true;
    place(rounded(config.width * .88, isSedan ? .15 : .16, trunkLength, bodyMaterial, .055), 0, isSuv ? 1.08 : .88, trunkZ);

    const greenhouse = rounded(greenhouseWidth, greenhouseHeight, greenhouseLength, glassMaterial, .105);
    const glassPositions = greenhouse.geometry.getAttribute("position");
    for (let i = 0; i < glassPositions.count; i++) {
      const t = clamp(glassPositions.getY(i) / greenhouseHeight + .5, 0, 1);
      glassPositions.setX(i, glassPositions.getX(i) * (1 - .08 * t));
      const localZ = glassPositions.getZ(i);
      const roofZ = cabin.roofZ - greenhouseZ + localZ / greenhouseLength * cabin.roofLength;
      glassPositions.setZ(i, localZ + (roofZ - localZ) * t);
      glassPositions.setY(i, glassPositions.getY(i) + (roofHeightAt(cabin, roofZ + greenhouseZ) - roofY) * t);
    }
    greenhouse.geometry.computeVertexNormals();
    place(greenhouse, 0, greenhouseBottom + greenhouseHeight / 2, greenhouseZ);
    const roof = rounded(greenhouseWidth * .93, .055, cabin.roofLength, bodyMaterial, .025);
    bendRoof(roof.geometry, cabin, cabin.roofZ);
    place(roof, 0, roofY, cabin.roofZ);

    for (const side of [-1, 1]) {
      for (const z of [cabin.aPillarZ, cabin.bPillarZ, cabin.cPillarZ]) {
        const pillar = new THREE.Mesh(pillarGeometry(cabin, side, z), z === cabin.bPillarZ ? trimMaterial : bodyMaterial);
        pillar.userData.cockpitFrame = true;
        pillar.userData.cockpitMaterial = frameMaterial;
        pillar.userData.exteriorMaterial = pillar.material;
        group.add(pillar);
      }
      const sill = place(rounded(.06, .055, doorLength, frameMaterial, .012), side * greenhouseWidth * .505, greenhouseBottom + .0125, doorCenterZ);
      sill.userData.cockpitFrame = true;
    }

    const bumperWidth = config.width * .9;
    place(rounded(bumperWidth, .15, .13, trimMaterial, .035), 0, .47, config.length * .465);
    place(rounded(bumperWidth, .16, .13, trimMaterial, .035), 0, .46, -config.length * .465);
    place(rounded(config.width * .5, .19, .055, trimMaterial, .03), 0, .66, config.length * .473);
    place(rounded(config.width * .52, .12, .055, softTrimMaterial, .025), 0, .57, -config.length * .476);

    if (!simplified) {
      for (let index = -1; index <= 1; index += 1) {
        place(new THREE.Mesh(new THREE.BoxGeometry(config.width * .38, .018, .018), chromeMaterial), 0, .62 + index * .055, config.length * .504);
      }
      place(rounded(config.width * .38, .055, .045, softTrimMaterial, .018), 0, .42, config.length * .493);
    }

    for (const z of [layout.rearZ, layout.frontZ]) {
      for (const side of [-1, 1]) {
        const x = side * layout.track / 2;
        const pivot = new THREE.Group();
        pivot.position.set(x, wheelRadius, z);
        const roll = new THREE.Group();
        roll.userData.lateralOffset = x;
        roll.userData.front = z > 0;
        pivot.add(roll);

        const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, simplified ? 18 : 30, 2), tireMaterial);
        tire.rotation.z = Math.PI / 2;
        tire.castShadow = true;
        roll.add(tire);

        const rim = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius * .62, wheelRadius * .62, wheelWidth + .012, simplified ? 14 : 24), rimMaterial);
        rim.rotation.z = Math.PI / 2;
        roll.add(rim);

        const faceX = side * (wheelWidth * .53);
        const brakeDisc = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius * .44, wheelRadius * .44, .024, 24), brakeMaterial);
        brakeDisc.rotation.z = Math.PI / 2;
        brakeDisc.position.x = faceX;
        roll.add(brakeDisc);

        const hub = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius * .16, wheelRadius * .16, .04, 18), chromeMaterial);
        hub.rotation.z = Math.PI / 2;
        hub.position.x = faceX + side * .018;
        roll.add(hub);

        if (!simplified) {
          for (let spokeIndex = 0; spokeIndex < 5; spokeIndex += 1) {
            const spoke = new THREE.Mesh(new RoundedBoxGeometry(.035, wheelRadius * .11, wheelRadius * .76, 2, .012), rimMaterial);
            spoke.position.x = faceX + side * .025;
            spoke.rotation.x = (spokeIndex / 5) * Math.PI * 2;
            roll.add(spoke);
          }
          for (const ringX of [-wheelWidth * .5, wheelWidth * .5]) {
            const sidewallRing = new THREE.Mesh(new THREE.TorusGeometry(wheelRadius * .89, .018, 6, 28), tireMaterial);
            sidewallRing.rotation.y = Math.PI / 2;
            sidewallRing.position.x = ringX;
            roll.add(sidewallRing);
          }
          const caliper = rounded(.045, wheelRadius * .29, wheelRadius * .14, caliperMaterial, .016);
          caliper.position.set(faceX + side * .035, 0, wheelRadius * .27);
          pivot.add(caliper);
        }

        group.add(pivot);
        if (!simplified) {
          this.carWheels.push(roll);
          if (z > 0) this.frontWheels.push(pivot);
        }
      }
    }

    const lightWidth = config.width * (isSuv ? .22 : .2);
    for (const side of [-1, 1]) {
      const lightX = side * config.width * .31;
      place(rounded(lightWidth, isSuv ? .17 : .145, .055, headlightMaterial, .025), lightX, isSuv ? .88 : .82, config.length * .474);
      if (!simplified) {
        place(rounded(lightWidth * .72, .025, .018, runningLightMaterial, .009), lightX, isSuv ? .91 : .855, config.length * .506);
        place(rounded(.055, .055, .024, amberMaterial, .014), lightX + side * lightWidth * .34, isSuv ? .84 : .79, config.length * .505);
      }

      const tailMaterial = side < 0 ? tailMaterialLeft : tailMaterialRight;
      place(rounded(config.width * .2, isSuv ? .2 : .16, .055, tailMaterial, .025), lightX, isSuv ? .9 : .82, -config.length * .474);
      if (!simplified) place(rounded(config.width * .13, .028, .018, tailMaterial, .009), lightX, isSuv ? .94 : .85, -config.length * .505);
    }
    if (!simplified) this.brakeLights.push(tailMaterialLeft, tailMaterialRight);

    const plateFrame = rounded(.52, .19, .045, trimMaterial, .025);
    place(plateFrame, 0, .61, -config.length * .488);
    place(rounded(.43, .12, .02, plateMaterial, .012), 0, .61, -config.length * .516);
    if (!simplified) place(rounded(.4, .1, .02, plateMaterial, .01), 0, .62, config.length * .507);

    if (!simplified) {
      const interiorDoorMaterial = new THREE.MeshStandardMaterial({ color: 0x465656, roughness: .85 });
      const liningMaterial = new THREE.MeshBasicMaterial({ color: 0x65716e });
      const inside = <T extends THREE.Mesh>(mesh: T) => {
        mesh.userData.cockpitVisible = true;
        mesh.userData.cockpitOnly = true;
        mesh.visible = false;
        return mesh;
      };
      const lining = rounded(greenhouseWidth * .92, .035, cabin.roofLength, liningMaterial, .015);
      bendRoof(lining.geometry, cabin, cabin.roofZ);
      inside(place(lining, 0, roofY - .045, cabin.roofZ));
      inside(place(rounded(greenhouseWidth * .96, .07, greenhouseLength * .95, interiorMaterial, .02), 0, greenhouseBottom - .42, greenhouseZ));
      inside(place(rounded(greenhouseWidth * .95, .42, .05, interiorMaterial, .015), 0, greenhouseBottom - .19, cabin.dashboardZ + .14));
      inside(place(rounded(greenhouseWidth, .43, .06, interiorDoorMaterial, .02), 0, greenhouseBottom - .18, doorRearZ + .025));
      inside(place(rounded(.15, .2, greenhouseLength * .7, interiorDoorMaterial, .025), 0, greenhouseBottom - .26, greenhouseZ));
      const doorZPositions = [(cabin.aPillarZ + cabin.bPillarZ) / 2, (cabin.bPillarZ + cabin.cPillarZ) / 2];
      for (const side of [-1, 1]) {
        const skinX = side * config.width * (isSedan ? .477 : .502);
        for (const z of doorZPositions) {
          if (!isSedan) place(rounded(.024, .12, greenhouseLength * .42, bodyShadeMaterial, .012), skinX, shoulderY + shoulderHeight / 2 - .07, z);
          place(rounded(.035, .045, .2, chromeMaterial, .012), side * config.width * (isSedan ? .48 : .516), greenhouseBottom - .12, z - .15);
        }
        for (const seamZ of isSedan ? [cabin.bPillarZ] : [cabin.aPillarZ, cabin.bPillarZ, cabin.cPillarZ]) {
          place(new THREE.Mesh(new THREE.BoxGeometry(.012, isSedan ? .29 : .1, .01), trimMaterial), skinX, shoulderY + shoulderHeight / 2 - (isSedan ? .17 : .06), seamZ);
        }
        const mirrorY = greenhouseBottom + (isSuv ? .19 : .16);
        this.mirrorHousings.push(place(rounded(config.width * .08, .035, .06, softTrimMaterial, .012), side * config.width * .515, mirrorY - .035, cabin.aPillarZ - .10));
        this.mirrorHousings.push(place(rounded(.055, .12, .25, bodyMaterial, .035), side * config.width * .55, mirrorY, cabin.aPillarZ - .10));
        this.mirrorHousings.push(place(rounded(.018, .075, .16, glassMaterial, .015), side * config.width * .581, mirrorY, cabin.aPillarZ - .16));
        place(rounded(.06, .08, config.wheelbase - 2 * (wheelRadius + .07), softTrimMaterial, .02), side * (config.width / 2 - .035), .43, 0);
        const innerDoor = place(rounded(.06, .43, doorLength, interiorDoorMaterial, .025), side * greenhouseWidth * .505, greenhouseBottom - .18, doorCenterZ);
        innerDoor.userData.cockpitFrame = true;
        innerDoor.userData.cockpitOnly = true;
        innerDoor.visible = false;
        inside(place(rounded(.10, .045, .48, softTrimMaterial, .018), side * greenhouseWidth * .46, greenhouseBottom - .12, cabin.seatBackZ + .28));
        inside(place(rounded(.025, .035, .15, chromeMaterial, .01), side * greenhouseWidth * .47, greenhouseBottom - .025, cabin.seatBackZ + .48));
        const roofEdge = rounded(.035, .035, cabin.roofLength, liningMaterial, .012);
        bendRoof(roofEdge.geometry, cabin, cabin.roofZ);
        place(roofEdge, side * greenhouseWidth * .46, roofY - .025, cabin.roofZ);
        roofEdge.userData.cockpitFrame = true;
        roofEdge.userData.cockpitOnly = true;
        roofEdge.visible = false;
      }

      for (const seatX of [-config.width * .19, config.width * .19]) {
        const cushion = place(rounded(.40, .11, .46, interiorDoorMaterial, .045), seatX, cabin.eyeHeight - .53, cabin.seatBackZ + .18);
        const back = place(rounded(.35, .52, .10, interiorDoorMaterial, .035), seatX, cabin.eyeHeight - .29, cabin.seatBackZ);
        const head = place(rounded(.23, .14, .09, interiorDoorMaterial, .03), seatX, cabin.eyeHeight + .005, cabin.seatBackZ - .055);
        back.rotation.x = head.rotation.x = -.12;
        const seatPositions = back.geometry.getAttribute("position");
        for (let i = 0; i < seatPositions.count; i++) seatPositions.setX(i, seatPositions.getX(i) * (1 - .16 * (seatPositions.getY(i) / .52 + .5)));
        back.geometry.computeVertexNormals();
        for (const part of [cushion, back, head]) part.userData.cockpitVisible = true;
      }
      const dashboard = place(rounded(greenhouseWidth * .95, .14, .32, interiorMaterial, .035), 0, cabin.hoodTop - .055, cabin.dashboardZ);
      dashboard.userData.cockpitVisible = true;
      const dashTrim = place(rounded(greenhouseWidth * .88, .018, .025, chromeMaterial, .008), 0, cabin.hoodTop + .055, cabin.dashboardZ - .12);
      dashTrim.userData.cockpitVisible = true;
      const eye = driverEyeLocal(config, this.viewSettings.driverSide);
      const wheel = new THREE.Group();
      wheel.add(new THREE.Mesh(new THREE.TorusGeometry(.17, .018, 10, 40), softTrimMaterial));
      const hub = new THREE.Mesh(new THREE.SphereGeometry(.052, 16, 10), trimMaterial);
      hub.scale.z = .4;
      wheel.add(hub);
      for (const angle of [0, Math.PI, -Math.PI / 2]) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(.13, .018, .015), rimMaterial);
        spoke.position.set(Math.cos(angle) * .09, Math.sin(angle) * .09, 0);
        spoke.rotation.z = angle;
        wheel.add(spoke);
      }
      wheel.traverse((object) => { if (object instanceof THREE.Mesh) object.userData.cockpitVisible = true; });
      const wheelMount = new THREE.Group();
      wheelMount.rotation.x = -.3;
      wheelMount.add(wheel);
      const columnDirection = new THREE.Vector3(0, cabin.hoodTop - .01 - cabin.wheelY, cabin.dashboardZ - cabin.wheelZ)
        .applyAxisAngle(new THREE.Vector3(1, 0, 0), .3);
      const column = new THREE.Mesh(new THREE.CylinderGeometry(.025, .035, columnDirection.length(), 12), trimMaterial);
      column.position.copy(columnDirection).multiplyScalar(.5);
      column.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), columnDirection.normalize());
      column.userData.cockpitVisible = true;
      wheelMount.add(column);
      place(wheelMount, eye.x, cabin.wheelY, cabin.wheelZ);
      this.cabinWheel = wheelMount;
      wheelMount.userData.rotor = wheel;

      const exhaustCount = isSedan || isSuv ? 2 : 1;
      for (let index = 0; index < exhaustCount; index += 1) {
        const exhaustX = exhaustCount === 1 ? config.width * .3 : (index === 0 ? -1 : 1) * config.width * .31;
        const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(.045, .055, .18, 12), chromeMaterial);
        place(exhaust, exhaustX, .38, -config.length * .49, Math.PI / 2);
      }

      if (isSuv) {
        for (const side of [-1, 1]) place(rounded(.045, .065, greenhouseLength * .82, trimMaterial, .018), side * greenhouseWidth * .34, roofY + .085, greenhouseZ);
        place(rounded(config.width * .92, .13, config.length * .17, softTrimMaterial, .035), 0, .58, -config.length * .37);
      }

      const antenna = new THREE.Mesh(new THREE.ConeGeometry(.045, .12, 4), trimMaterial);
      place(antenna, 0, roofY + .09, greenhouseZ - greenhouseLength * .24);
    }

    return group;
  }

  private addHeadlights() {
    const target = new THREE.Object3D();
    target.position.set(0, .15, 9);
    this.carGroup.add(target);
    for (const x of [-.55, .55]) {
      const light = new THREE.SpotLight(0xd7f4ff, 22, 16, .34, .55, 1.2);
      light.position.set(x, .8, this.currentCar.length * .42);
      light.target = target;
      light.castShadow = false;
      this.carGroup.add(light);
    }
  }

  private addWorldDetails(level: LevelConfig) {
    this.garageRoof = buildTrainingEnvironment(this.scene, level);
    this.updateGarageRoofVisibility();
  }

  private addObstacle(obstacle: ObstacleConfig) {
    let object: THREE.Object3D;
    if (obstacle.kind === "car") {
      const parkedConfig = { ...CARS[0], width: obstacle.width, length: obstacle.length, height: obstacle.height || 1.5 };
      object = this.createCarModel(parkedConfig, obstacle.color ?? 0x667275, true);
    } else {
      const color = obstacle.kind === "pillar" ? 0xb7b7ad : obstacle.kind === "planter" ? 0x445948 : obstacle.kind === "barrier" ? 0xd6a43e : obstacle.kind === "curb" ? 0xb5b5a8 : 0x858982;
      const material = new THREE.MeshStandardMaterial({ color, roughness: .82, metalness: obstacle.kind === "barrier" ? .2 : .02 });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(obstacle.width, obstacle.height ?? 1, obstacle.length), material);
      mesh.position.y = (obstacle.height ?? 1) / 2;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      object = mesh;
      if (obstacle.kind === "pillar") {
        const safety = new THREE.Mesh(new THREE.BoxGeometry(obstacle.width + .025, .25, obstacle.length + .025), new THREE.MeshBasicMaterial({ color: 0xffb547 }));
        safety.position.y = -.25;
        mesh.add(safety);
      }
      if (obstacle.kind === "planter") {
        const plant = new THREE.Mesh(new THREE.ConeGeometry(obstacle.width * .38, 1.6, 7), new THREE.MeshStandardMaterial({ color: 0x47684c, roughness: .9 }));
        plant.position.y = (obstacle.height ?? 1) / 2 + .8;
        mesh.add(plant);
      }
    }
    object.position.x = obstacle.x;
    object.position.z = obstacle.z;
    object.rotation.y = obstacle.rotation ?? 0;
    this.scene.add(object);
    this.obstacleMeshes.push(object);
  }

  private addParkingZone(level: LevelConfig) {
    const zone = level.zone;
    this.targetGroup = new THREE.Group();
    this.targetGroup.position.set(zone.x, .02, zone.z);
    this.targetGroup.rotation.y = zone.rotation;

    this.targetMaterial = new THREE.MeshStandardMaterial({
      color: 0xb9f34a,
      emissive: 0xb9f34a,
      emissiveIntensity: .65,
      transparent: true,
      opacity: .25,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(zone.width, zone.length), this.targetMaterial);
    fill.rotation.x = -Math.PI / 2;
    this.targetGroup.add(fill);
    this.scene.add(this.targetGroup);

    const pathGeometry = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 28 }, () => new THREE.Vector3()));
    this.guideLine = new THREE.Line(pathGeometry, new THREE.LineBasicMaterial({ color: 0x55d8e7, transparent: true, opacity: .82 }));
    this.guideLine.frustumCulled = false;
    this.scene.add(this.guideLine);

    this.guideArrow = new THREE.Group();
    const arrowHead = new THREE.Mesh(new THREE.ConeGeometry(.45, 1.15, 4), new THREE.MeshStandardMaterial({ color: 0xb9f34a, emissive: 0xb9f34a, emissiveIntensity: 1.15 }));
    arrowHead.rotation.x = Math.PI;
    this.guideArrow.add(arrowHead);
    this.guideArrow.position.set(zone.x, 2.25, zone.z);
    this.scene.add(this.guideArrow);
  }

  private updateGuide() {
    if (!this.guideLine || !this.assists) return;
    const positions = this.guideLine.geometry.attributes.position as THREE.BufferAttribute;
    let x = this.visualMotion.x;
    let z = this.visualMotion.z;
    let heading = this.visualMotion.heading;
    const direction = this.state.gear;
    const steer = this.state.steer;
    for (let i = 0; i < positions.count; i++) {
      positions.setXYZ(i, x, .06, z);
      const next = advanceVehicle({ x, z, heading }, direction * .24, steer, this.currentCar.wheelbase);
      x = next.x;
      z = next.z;
      heading = next.heading;
    }
    positions.needsUpdate = true;
  }

  private cancelSpaceChange() {
    this.pendingSpace = null;
    $("#space-reset-confirm").hidden = true;
    const select = $<HTMLSelectElement>("#settings-space-condition");
    select.disabled = false;
    select.value = this.spaceCondition;
  }

  private applySpaceCondition(next: SpaceCondition) {
    this.spaceCondition = next;
    for (const id of ["#space-condition", "#settings-space-condition"]) $<HTMLSelectElement>(id).value = next;
    this.renderPickers();
    this.persist();
  }

  private openLesson() {
    if (this.lessonUI.open) return;
    this.lessonResume = this.inGame;
    this.releaseControls();
    if (this.inGame) this.paused = true;
    if (this.ui.settings.open) { this.settingsResume = false; this.ui.settings.close(); }
    this.updateViewPresentation();
    const available = this.currentCar.id === "sedan";
    this.lessonUI.show(available, this.inGame, this.currentLevel.id, this.spaceCondition);
  }

  private closeLesson() {
    if (this.lessonStarting) { this.lessonStarting = false; this.lessonResume = false; return; }
    if (this.lessonResume && this.inGame) {
      this.paused = false;
      this.clock.getDelta();
      this.resetPresentation();
    }
    this.lessonResume = false;
    this.updateViewPresentation();
  }

  private startLesson() {
    const space = this.lessonUI.open ? this.lessonUI.selectedSpace : this.spaceCondition;
    const variant = this.lessonUI.open ? this.lessonUI.selectedVariant : this.lesson?.variant;
    if (this.lessonUI.open) this.selectedLevel = LEVELS.findIndex(level => level.id === this.lessonUI.scene);
    if (this.lessonUI.open) { this.lessonStarting = true; this.lessonUI.close(); }
    this.lessonResume = false;
    if (space !== this.spaceCondition) this.applySpaceCondition(space);
    this.startRun();
    this.lesson = sceneLesson(this.currentLevel.id, this.spaceCondition, variant);
    this.lessonStep = 0;
    Object.assign(this.state, this.lesson.start, { speed: 0, hold: 0, parked: false });
    this.steeringInput.reset();
    this.resetPresentation();
    this.addLessonPath();
    this.updateGearUI();
    this.renderLessonCoach(true);
  }

  private startDemo() {
    if (!this.lessonUI.open) return;
    const snapshot = { inGame: this.inGame, state: { ...this.state }, camera: this.cameraMode, primaryCamera: this.primaryCameraMode, space: this.spaceCondition, selectedLevel: this.selectedLevel, lesson: this.lesson, lessonStep: this.lessonStep };
    const demoSpace = this.lessonUI.selectedSpace;
    const variant = this.lessonUI.selectedVariant;
    this.selectedLevel = LEVELS.findIndex(level => level.id === this.lessonUI.scene);
    this.lessonStarting = true;
    this.lessonResume = false;
    this.lessonUI.close();
    this.spaceCondition = demoSpace;
    this.startRun(false);
    this.demo = { snapshot, playing: true, progress: 0, pauseFor: 0 };
    this.ui.app.classList.add("is-demo");
    this.lesson = sceneLesson(this.currentLevel.id, this.spaceCondition, variant);
    this.lessonStep = 0;
    this.addLessonPath();
    this.applyDemoPose(0);
    this.updateDriveUI();
    this.renderLessonCoach(true);
  }

  private seekDemo(direction: number) {
    if (!this.demo || !this.lesson) return;
    this.lessonStep = Math.max(0, Math.min(this.lesson.segments.length - 1, this.lessonStep + direction));
    this.demo.progress = 0;
    this.demo.pauseFor = 0;
    this.demo.playing = false;
    this.applyDemoPose(0);
    this.renderLessonCoach(true);
  }

  private applyDemoPose(delta: number) {
    if (!this.demo || !this.lesson) return;
    const demo = this.demo;
    let moving = demo.playing && demo.pauseFor <= 0;
    if (demo.playing && demo.pauseFor > 0) demo.pauseFor = Math.max(0, demo.pauseFor - delta);
    if (moving) demo.progress += delta * LESSON_PLAYBACK_SPEED / this.lesson.segments[this.lessonStep].duration;
    if (demo.progress >= 1) {
      if (this.lessonStep < this.lesson.segments.length - 1) { this.lessonStep++; demo.progress = 0; demo.pauseFor = 1 / LESSON_PLAYBACK_SPEED; }
      else { demo.progress = 1; demo.playing = false; }
      moving = false;
      this.renderLessonCoach(true);
    }
    const before = this.state;
    const point = sampleLesson(this.lesson.segments[this.lessonStep], demo.progress);
    if (!demo.playing && demo.progress >= 1 && this.lessonStep === this.lesson.segments.length - 1) point.steer = 0;
    const speed = delta > 0 && moving ? Math.hypot(point.x - before.x, point.z - before.z) / delta * point.gear : 0;
    const changedGear = before.gear !== point.gear;
    Object.assign(this.state, point, { speed, hold: 0, parked: false });
    this.steeringInput.syncClassic(point.steer, true);
    this.resetPresentation();
    this.updateLessonPath();
    if (changedGear) this.updateGearUI();
  }

  private exitDemo() {
    if (!this.demo) return;
    const snapshot = this.demo.snapshot;
    this.demo = undefined;
    this.ui.app.classList.remove("is-demo");
    this.clearLesson();
    this.releaseControls();
    const rebuild = this.spaceCondition !== snapshot.space || this.selectedLevel !== snapshot.selectedLevel;
    this.selectedLevel = snapshot.selectedLevel;
    this.spaceCondition = snapshot.space;
    if (!snapshot.inGame) {
      this.openGarage();
    } else {
      if (rebuild) this.startRun(false);
      this.state = { ...snapshot.state };
      this.cameraMode = snapshot.camera;
      this.primaryCameraMode = snapshot.primaryCamera;
      this.cameraTransition.reset(cameraRig(this.cameraMode, driverEyeLocal(this.currentCar, this.viewSettings.driverSide), innerHeight > innerWidth, innerWidth / innerHeight));
      this.steeringInput.syncClassic(this.state.steer, true);
      this.resetPresentation();
      this.lesson = snapshot.lesson;
      this.lessonStep = snapshot.lessonStep;
      if (this.lesson) { this.addLessonPath(); this.renderLessonCoach(true); }
      this.paused = false;
      this.clock.getDelta();
      this.updateGearUI();
    }
    this.updateDriveUI();
  }

  private clearLesson() {
    this.lesson = undefined;
    this.lessonStatus = "";
    $("#lesson-coach").hidden = true;
    if (this.lessonGroup) {
      this.scene.remove(this.lessonGroup);
      this.lessonGroup.traverse(object => {
        const item = object as THREE.Mesh;
        item.geometry?.dispose();
        if (item.material) for (const material of Array.isArray(item.material) ? item.material : [item.material]) material.dispose();
      });
    }
    this.lessonGroup = undefined;
    this.lessonMarker = undefined;
    if (this.guideArrow) this.guideArrow.visible = this.assists;
  }

  private addLessonPath() {
    if (!this.lesson) return;
    if (this.guideArrow) this.guideArrow.visible = false;
    this.lessonGroup = new THREE.Group();
    this.lesson.segments.forEach((segment) => {
      const vertices: number[] = [];
      for (let i = 0; i < segment.points.length - 1; i += 10) {
        const a = segment.points[i], b = segment.points[Math.min(i + 6, segment.points.length - 1)];
        const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const x = -(b.z - a.z) / length * .065, z = (b.x - a.x) / length * .065;
        vertices.push(a.x+x,.10,a.z+z, a.x-x,.10,a.z-z, b.x+x,.10,b.z+z,
          b.x+x,.10,b.z+z, a.x-x,.10,a.z-z, b.x-x,.10,b.z-z);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
      const material = new THREE.MeshBasicMaterial({ color: segment.points[0].gear > 0 ? 0xb9f34a : 0x55d8e7, side: THREE.DoubleSide, transparent: true, opacity: .92, depthWrite: false });
      this.lessonGroup!.add(new THREE.Mesh(geometry, material));
    });
    this.lessonMarker = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(.35, .48, 40), new THREE.MeshBasicMaterial({ color: 0xe2ff9c, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = .12;
    const pointer = new THREE.Mesh(new THREE.ConeGeometry(.25, .55, 4), new THREE.MeshBasicMaterial({ color: 0xe2ff9c, transparent: true, opacity: .9 }));
    pointer.rotation.x = Math.PI;
    pointer.position.y = 2.1;
    const halfWidth = this.currentCar.width / 2, halfLength = this.currentCar.length / 2;
    const outline = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-halfWidth, .12, -halfLength), new THREE.Vector3(halfWidth, .12, -halfLength),
      new THREE.Vector3(halfWidth, .12, halfLength), new THREE.Vector3(-halfWidth, .12, halfLength),
    ]), new THREE.LineBasicMaterial({ color: 0xe2ff9c, transparent: true, opacity: .7, depthWrite: false }));
    this.lessonMarker.add(ring, pointer, outline);
    this.lessonGroup.add(this.lessonMarker);
    this.scene.add(this.lessonGroup);
    this.updateLessonPath();
  }

  private updateLessonPath() {
    if (!this.lesson || !this.lessonGroup || !this.lessonMarker) return;
    this.lessonGroup.children.forEach((item, i) => { if (i < this.lesson!.segments.length) item.visible = i === this.lessonStep; });
    this.lessonMarker.visible = this.lessonStep < this.lesson.segments.length;
    if (this.lessonMarker.visible) {
      const points = this.lesson.segments[this.lessonStep].points;
      const end = points[points.length - 1];
      this.lessonMarker.position.set(end.x, 0, end.z);
      this.lessonMarker.rotation.y = end.heading;
    }
  }

  private updateLesson() {
    if (!this.lesson) return;
    this.lessonStep = nextLessonStep(this.lesson, this.lessonStep, this.state, this.state.speed, this.state.parked);
    this.updateLessonPath();
    this.renderLessonCoach();
  }

  private renderLessonCoach(force = false) {
    if (!this.lesson) return;
    const zh = getLang() === "zh";
    const offRoute = !this.demo && this.lessonStep < this.lesson.segments.length && lessonDistance(this.lesson.segments[this.lessonStep], this.state) > 1.15;
    const status = `${this.lessonStep}:${offRoute}:${zh}:${this.demo?.playing}`;
    if (!force && this.lessonStatus === status) return;
    this.lessonStatus = status;
    const steps = lessonSteps(this.currentLevel.id, this.spaceCondition, getLang(), this.lesson.variant);
    const titles: string[] = [...steps.map(step => step.title), zh ? "停稳入位" : "Parked"];
    const details: string[] = [...steps.map(step => `${step.action} ${step.look}`), zh ? "可以继续调整，或退出引导自由练习。" : "Continue adjusting or leave the guide to practice freely."];
    if (!this.demo && this.driveMode === "pedals" && this.lessonStep > 0 && this.lessonStep < this.lesson.segments.length) {
      const gear = this.lesson.segments[this.lessonStep].points[0].gear;
      const previousGear = this.lesson.segments[this.lessonStep - 1].points[0].gear;
      if (gear !== previousGear) details[this.lessonStep] = (zh ? `停稳后按 R 切换${gear < 0 ? "倒挡" : "前进挡"}，再用 W 缓慢行驶。 ` : `Stop, press R for ${gear < 0 ? "reverse" : "drive"}, then use W gently. `) + details[this.lessonStep];
    }
    const panel = $("#lesson-coach");
    panel.hidden = false;
    const count = this.lesson.segments.length;
    panel.querySelector("small")!.textContent = this.demo ? (zh ? `3D 操作演示 · ${this.lessonStep + 1} / ${count}` : `3D DEMONSTRATION · ${this.lessonStep + 1} / ${count}`) : zh ? `引导练习 · ${Math.min(this.lessonStep + 1, count)} / ${count}` : `GUIDED PRACTICE · ${Math.min(this.lessonStep + 1, count)} / ${count}`;
    panel.querySelector("strong")!.textContent = titles[this.lessonStep];
    panel.querySelector("p")!.textContent = offRoute ? (zh ? "已偏离示例路线，停下观察；可以调整回路线，或重新开始。" : "You are away from the example path. Stop and adjust, or restart.") : details[this.lessonStep];
    $("#lesson-restart").hidden = Boolean(this.demo);
    for (const id of ["#demo-prev", "#demo-play", "#demo-next"]) $(id).hidden = !this.demo;
    $("#demo-prev").textContent = zh ? "上一步" : "Previous";
    $("#demo-next").textContent = zh ? "下一步" : "Next";
    $("#demo-play").textContent = this.demo?.playing ? (zh ? "暂停" : "Pause") : (zh ? "播放" : "Play");
    $("#lesson-restart").textContent = zh ? "重新开始" : "Restart";
    $("#lesson-exit").textContent = this.demo ? (zh ? "退出演示" : "Exit demo") : (zh ? "退出引导" : "Exit guide");
  }

  private openSettings() {
    if (this.ui.settings.open) return;
    this.settingsResume = this.inGame && !this.paused;
    if (this.settingsResume) this.paused = true;
    this.releaseControls();
    this.updateViewPresentation();
    this.updateCheckpointUI();
    this.ui.settings.showModal();
  }

  private openGarage() {
    this.clearLesson();
    this.paused = false;
    this.inGame = false;
    this.releaseControls();
    window.clearTimeout(this.rotateNoticeTimeout);
    this.ui.rotateNotice.classList.remove("visible");
    this.ui.game.classList.remove("active");
    this.ui.garage.classList.add("active");
    this.ui.app.classList.remove("in-game");
    this.updateViewPresentation();
    this.renderPickers();
    this.buildGarage();
  }

  private switchCamera(mode?: number, hardCut = false) {
    const modes = [0, 1, 3];
    if (mode === 4 || mode === 5) {
      if (modes.includes(this.cameraMode)) this.primaryCameraMode = this.cameraMode;
      this.cameraMode = sideCameraMode(this.cameraMode, this.primaryCameraMode, mode === 4 ? "left" : "right");
    } else {
      const current = modes.includes(this.cameraMode) ? this.cameraMode : this.primaryCameraMode;
      this.cameraMode = mode ?? modes[(modes.indexOf(current) + 1) % modes.length];
      this.primaryCameraMode = this.cameraMode;
    }
    if (hardCut) this.cameraTransition.reset(cameraRig(this.cameraMode,
      driverEyeLocal(this.currentCar, this.viewSettings.driverSide), innerHeight > innerWidth, innerWidth / innerHeight));
    this.updateGarageRoofVisibility();
    this.updateViewPresentation();
    const labels: Record<number, string> = { 0: m().toast.cameraChase, 1: m().toast.cameraTop, 3: m().toast.cameraCockpit, 4: m().settings.leftView, 5: m().settings.rightView,
      6: getLang() === "zh" ? "车内向左看" : "Look left from driver's seat", 7: getLang() === "zh" ? "车内向右看" : "Look right from driver's seat" };
    this.showToast(labels[this.cameraMode]);
  }

  private updateGarageRoofVisibility() {
    if (!this.garageRoof) return;
    // Exterior and overhead views use a cutaway; the driver stays inside the garage.
    this.garageRoof.visible = [3, 6, 7].includes(this.cameraMode) && this.camera.position.y < 3.1;
  }

  private isRearViewActive() {
    return this.viewSettings.rearCamera && this.inGame && !this.paused && this.state.gear === -1;
  }

  private isOverviewActive() {
    return this.viewSettings.overview && this.cameraMode !== 1 && this.inGame && !this.paused;
  }

  private toggleOverview() {
    if (this.cameraMode === 1) return;
    this.toggleObservation("overview");
  }

  private toggleObservation(key: "overview" | "rearCamera" | "mirrors") {
    this.viewSettings[key] = !this.viewSettings[key];
    try { localStorage.setItem("park-shift-view-settings", JSON.stringify(this.viewSettings)); } catch { /* Storage can be disabled. */ }
    this.insetRects.clear();
    this.updateViewPresentation();
  }

  private updateViewPresentation() {
    const driving = this.inGame && !this.paused;
    const rearViewActive = this.isRearViewActive();
    const cockpitActive = this.cockpitPresentation;
    this.ui.rearView.classList.toggle("visible", rearViewActive);
    this.ui.rearView.setAttribute("aria-hidden", String(!rearViewActive));
    const overviewActive = this.isOverviewActive();
    this.ui.overview.classList.toggle("visible", overviewActive);
    this.ui.overview.setAttribute("aria-hidden", String(!overviewActive));
    for (const mirror of [this.ui.leftMirror, this.ui.rightMirror]) {
      const active = driving && this.viewSettings.mirrors;
      mirror.classList.toggle("visible", active);
      mirror.setAttribute("aria-hidden", String(!active));
    }
    if (!driving || (this.state.gear !== -1 && performance.now() >= this.collisionAlertUntil)) {
      this.ui.sensor.classList.remove("visible");
      this.ui.sensor.setAttribute("aria-hidden", "true");
    }
    this.setCarViewVisibility(cockpitActive);
  }

  private setCarViewVisibility(driver: boolean) {
    // Side looks reveal the physical frame and door, while the closed glass shell stays hidden.
    this.carGroup.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        if (object.userData.cockpitMaterial) object.material = driver ? object.userData.cockpitMaterial : object.userData.exteriorMaterial;
        object.visible = driver ? object.userData.cockpitVisible === true || object.userData.cockpitFrame === true
          : object.userData.cockpitOnly !== true;
      }
    });
  }

  private setGear(gear: Gear) {
    if (this.driveMode !== "pedals") return;
    if (Math.abs(this.state.speed) > .45) {
      this.showToast(m().toast.stopFirst);
      return;
    }
    this.state.gear = gear;
    this.state.speed = 0;
    this.updateGearUI();
    this.showToast(gear === 1 ? m().toast.gearD : m().toast.gearR);
    this.sound.tone(330, .06, .035);
    if (navigator.vibrate) navigator.vibrate(7);
  }

  private updateDriveUI() {
    this.updateCheckpointUI();
    const pedals = this.driveMode === "pedals";
    this.ui.app.classList.toggle("drive-direct", !pedals);
    const copy = m().driving;
    $("#shortcut-strip").textContent = this.demo ? (getLang() === "zh" ? "3D 演示 · Tab 视角 · Q/E 左右视角 · 1 俯视小窗 · 2 倒车影像 · 3 后视镜 · Esc 退出演示" : "3D demo · Tab view · Q/E side views · 1 overhead · 2 rear camera · 3 mirrors · Esc exit") : (pedals ? m().garage.controls : copy.controls) + " · " + m().settings.shortcutExtra;
    for (const [name, label] of [["forward", pedals ? m().mobile.throttle : m().mobile.forward], ["reverse", pedals ? m().mobile.brake : m().mobile.reverse], ["handbrake", copy.emergency]] as const) {
      const button = $<HTMLButtonElement>(`[data-control="${name}"]`);
      button.setAttribute("aria-label", label);
      button.querySelector("small")!.textContent = label;
    }
    document.querySelectorAll<HTMLButtonElement>("[data-gear]").forEach((button) => { button.disabled = !pedals; });
    this.steeringInput.setDriveHint(pedals ? copy.pedalsHint : copy.directHint);
  }

  private updateGearUI() {
    document.querySelectorAll<HTMLButtonElement>("[data-gear]").forEach((button) => {
      const active = Number(button.dataset.gear) === this.state.gear;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    this.updateViewPresentation();
  }

  private showToast(message: string, danger = false) {
    window.clearTimeout(this.toastTimeout);
    this.ui.toast.textContent = message;
    this.ui.toast.classList.toggle("danger", danger);
    this.ui.toast.classList.add("visible");
    this.toastTimeout = window.setTimeout(() => this.ui.toast.classList.remove("visible"), danger ? 2200 : 1800);
  }

  private resetPresentation() {
    this.accumulator = 0;
    this.presentation.capture(this.state);
    this.visualMotion = this.presentation.sample(this.state, 1);
  }

  private frame = (time: number) => {
    this.frameRequest = 0;
    if (document.hidden) return;
    this.frameRequest = requestAnimationFrame(this.frame);
    // Avoid spending GPU time at 120/144 Hz, in idle menus, or behind a paused session.
    const targetFPS = this.paused ? 15 : this.inGame ? 60 : 30;
    if (!this.framePacer.shouldRender(time, targetFPS)) return;
    const frameDelta = Math.max(0, this.clock.getDelta());
    const delta = Math.min(frameDelta, .05);
    if (!this.lastFrame) this.lastFrame = time;

    if (this.inGame && !this.paused) {
      if (this.demo) this.applyDemoPose(delta);
      else {
        this.accumulator += delta;
        while (this.accumulator >= PHYSICS_STEP) {
          this.presentation.capture(this.state);
          this.physicsStep(PHYSICS_STEP);
          this.accumulator -= PHYSICS_STEP;
        }
        this.visualMotion = this.presentation.sample(this.state, this.accumulator / PHYSICS_STEP);
        this.pollGamepad();
      }
      this.updateHUD(time);
      if (!this.demo) this.updateLesson();
    } else if (!this.inGame) {
      this.previewAngle += delta * .12;
      this.carGroup.rotation.y = this.previewAngle;
      this.camera.position.x = 2.8 + Math.sin(time * .00008) * 10.5;
      this.camera.position.z = Math.cos(time * .00008) * 10.5;
      this.camera.position.y = 4.7;
      this.camera.lookAt(2.8, .7, 0);
    } else {
      this.resetPresentation();
    }

    if (this.inGame) {
      this.animateVehicle(delta);
      this.updateCamera(frameDelta);
      this.updateGuide();
      if (this.guideArrow) {
        this.guideArrow.position.y = 2.15 + Math.sin(time * .0035) * .18;
        this.guideArrow.rotation.y += delta * .55;
      }
      const pulse = .58 + Math.sin(time * .004) * .16;
      if (this.targetMaterial && this.assists && this.state.hold === 0) this.targetMaterial.emissiveIntensity = pulse;
    }

    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, innerWidth, innerHeight);
    this.renderer.render(this.scene, this.camera);
    if (this.isRearViewActive()) this.renderRearView();
    if (this.inGame && !this.paused && this.viewSettings.mirrors) this.renderSideMirrors();
    if (this.isOverviewActive()) this.renderOverview();
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, innerWidth, innerHeight);
    this.lastFrame = time;
    if (!this.ready) {
      // Reveal the localized menu together with its first rendered scene.
      this.ready = true;
      this.ui.app.setAttribute("data-ready", "");
      this.ui.app.removeAttribute("inert");
      this.ui.app.removeAttribute("aria-busy");
    }
  };

  private renderRearView() {
    const canvasRect = this.canvas.getBoundingClientRect();
    const monitorRect = this.ui.rearView.getBoundingClientRect();
    const inset = 3;
    const x = Math.round(monitorRect.left - canvasRect.left + inset);
    const y = Math.round(canvasRect.bottom - monitorRect.bottom + inset);
    const width = Math.round(monitorRect.width - inset * 2);
    const height = Math.round(monitorRect.height - inset * 2);
    if (width < 8 || height < 8) return;

    const forward = this.tmpVec.set(Math.sin(this.visualMotion.heading), 0, Math.cos(this.visualMotion.heading));
    const carPosition = this.tmpSide.set(this.visualMotion.x, 0, this.visualMotion.z);
    this.rearCamera.position.copy(carPosition).addScaledVector(forward, -this.currentCar.length * .46).add(new THREE.Vector3(0, 1.18, 0));
    this.rearCameraTarget.copy(carPosition).addScaledVector(forward, -8).add(new THREE.Vector3(0, .1, 0));
    this.rearCamera.lookAt(this.rearCameraTarget);
    this.rearCamera.aspect = width / height;
    this.rearCamera.updateProjectionMatrix();
    this.rearCamera.fov = 62;
    this.rearCamera.updateProjectionMatrix();
    this.rearMirrorView.render(this.renderer, this.scene, x, y, width, height);
    this.renderer.setScissorTest(false);
  }

  private renderSideMirrors() {
    // Main cockpit rendering hides the body; mirrors need that same body as a reference.
    const cockpit = this.cockpitPresentation;
    if (cockpit) this.setCarViewVisibility(false);
    // A mirror must not render its own housing in the reflected field of view.
    const housingVisibility = this.mirrorHousings.map(mesh => mesh.visible);
    this.mirrorHousings.forEach(mesh => { mesh.visible = false; });
    const roofVisible = this.garageRoof?.visible;
    if (this.garageRoof) this.garageRoof.visible = true;
    const guideVisible = this.guideLine?.visible;
    const arrowVisible = this.guideArrow?.visible;
    const lessonVisible = this.lessonGroup?.visible;
    if (this.guideLine) this.guideLine.visible = false;
    if (this.guideArrow) this.guideArrow.visible = false;
    if (this.lessonGroup) this.lessonGroup.visible = false;
    // Reuse the main view's shadow map; no additional shadow passes for the mirrors.
    this.renderer.shadowMap.needsUpdate = false;
    try {
      for (const side of ["left", "right"] as const) {
        const panel = side === "left" ? this.ui.leftMirror : this.ui.rightMirror;
        let rect = this.insetRects.get(panel);
        if (!rect) { rect = panel.getBoundingClientRect(); this.insetRects.set(panel, rect); }
        const inset = 3;
        const width = Math.round(rect.width - inset * 2), height = Math.round(rect.height - inset * 2);
        if (width < 8 || height < 8) continue;
        const view = this.mirrorViews[side];
        const camera = view.camera;
        configureSideMirror(camera, side, this.visualMotion, this.currentCar, width / height);
        view.render(this.renderer, this.scene, Math.round(rect.left + inset), Math.round(innerHeight - rect.bottom + inset), width, height);
      }
    } finally {
      this.renderer.setScissorTest(false);
      this.mirrorHousings.forEach((mesh, index) => { mesh.visible = housingVisibility[index]; });
      if (cockpit) this.setCarViewVisibility(true);
      if (this.garageRoof) this.garageRoof.visible = roofVisible!;
      if (this.guideLine) this.guideLine.visible = guideVisible!;
      if (this.guideArrow) this.guideArrow.visible = arrowVisible!;
      if (this.lessonGroup) this.lessonGroup.visible = lessonVisible!;
    }
  }

  private renderOverview() {
    let rect = this.insetRects.get(this.ui.overview);
    if (!rect) { rect = this.ui.overview.getBoundingClientRect(); this.insetRects.set(this.ui.overview, rect); }
    const inset = 3;
    const width = Math.round(rect.width - inset * 2), height = Math.round(rect.height - inset * 2);
    if (width < 8 || height < 8) return;
    configureOverview(this.overviewCamera, this.visualMotion, width / height);
    const cockpit = this.cockpitPresentation;
    if (cockpit) this.setCarViewVisibility(false);
    const roofVisible = this.garageRoof?.visible;
    if (this.garageRoof) this.garageRoof.visible = false;
    this.renderer.shadowMap.needsUpdate = false;
    try {
      const x = Math.round(rect.left + inset), y = Math.round(innerHeight - rect.bottom + inset);
      this.renderer.setViewport(x, y, width, height);
      this.renderer.setScissor(x, y, width, height);
      this.renderer.setScissorTest(true);
      this.renderer.render(this.scene, this.overviewCamera);
    } finally {
      this.renderer.setScissorTest(false);
      if (cockpit) this.setCarViewVisibility(true);
      if (this.garageRoof) this.garageRoof.visible = roofVisible!;
    }
  }

  private physicsStep(dt: number) {
    const state = this.state;
    const car = this.currentCar;
    this.collisionCooldown = Math.max(0, this.collisionCooldown - dt);

    // Positive Y rotation turns the car toward screen-left in the chase view.
    // Keep the control names semantic across keyboard, touch, and gamepad.
    const directionalHeld = this.controls.left || this.controls.right;
    const steerInput = directionalHeld ? Number(this.controls.left) - Number(this.controls.right) : this.gamepadSteer;
    this.steeringInput.setDirectionalInput(directionalHeld || this.gamepadSteer !== 0);
    const maxSteer = THREE.MathUtils.degToRad(car.maxSteer);
    // Buttons build steering quickly and center immediately on release; mouse input holds.
    if (this.steeringInput.isClassic || this.steeringInput.usesDirectionalSteering || matchMedia("(pointer: coarse)").matches || innerWidth <= 700) {
      state.steer = directionalSteerAngle(state.steer, steerInput, maxSteer, dt);
      this.steeringInput.syncClassic(state.steer, true);
      this.steeringInput.finishDirectionalStep(state.steer);
    } else {
      state.steer = this.steeringInput.roadAngle();
    }

    const drive = stepDrive(state.speed, state.gear, this.controls, car, !!this.currentLevel.rain, dt, this.driveMode);
    state.speed = drive.speed;
    this.braking = drive.braking;
    if (state.gear !== drive.gear) {
      state.gear = drive.gear;
      this.updateGearUI();
    }

    const oldX = state.x;
    const oldZ = state.z;
    const oldHeading = state.heading;
    if (Math.abs(state.speed) > .001) {
      Object.assign(state, advanceVehicle(state, state.speed * dt, state.steer, car.wheelbase));
    }

    const collision = this.checkCollision();
    if (collision) {
      const impact = Math.abs(state.speed);
      state.x = oldX;
      state.z = oldZ;
      state.heading = oldHeading;
      state.speed *= -.12;
      if (this.collisionCooldown <= 0 && impact > .18) {
        const heavy = impact > 3.1;
        this.collisionCooldown = .5;
        this.sound.collision();
        if (navigator.vibrate) navigator.vibrate(heavy ? [45, 35, 55] : 35);
        this.collisionAlertUntil = performance.now() + 1800;
      }
    }

    this.evaluateParking(dt);
  }

  private getRectCorners(x: number, z: number, heading: number, width: number, length: number) {
    return rectangleCorners(x, z, heading, width, length);
  }

  private rectanglesOverlap(ax: number, az: number, ar: number, aw: number, al: number,
    bx: number, bz: number, br: number, bw: number, bl: number) {
    return footprintsOverlap({ x: ax, z: az, rotation: ar, width: aw, length: al },
      { x: bx, z: bz, rotation: br, width: bw, length: bl });
  }

  private checkCollision() {
    const state = this.state;
    const car = this.currentCar;
    const half = this.currentLevel.worldSize / 2 - .65;
    const corners = this.getRectCorners(state.x, state.z, state.heading, car.width, car.length);
    if (corners.some((corner) => Math.abs(corner.x) > half || Math.abs(corner.z) > half)) return true;
    return this.obstacles.some((obstacle) => this.rectanglesOverlap(
      state.x, state.z, state.heading, car.width, car.length,
      obstacle.x, obstacle.z, obstacle.rotation ?? 0, obstacle.width, obstacle.length,
    ));
  }

  private evaluateParking(dt: number) {
    const state = this.state;
    const zone = this.currentLevel.zone;
    const car = this.currentCar;
    const angle = parkingAngleDifference(state.heading, zone.rotation);
    const corners = this.getRectCorners(state.x, state.z, state.heading, car.width, car.length);
    const margin = .06;
    const inside = corners.every((corner) => {
      const cornerDx = corner.x - zone.x;
      const cornerDz = corner.z - zone.z;
      const x = cornerDx * Math.cos(zone.rotation) - cornerDz * Math.sin(zone.rotation);
      const z = cornerDx * Math.sin(zone.rotation) + cornerDz * Math.cos(zone.rotation);
      return Math.abs(x) <= zone.width / 2 - margin && Math.abs(z) <= zone.length / 2 - margin;
    });
    const valid = inside && angle < THREE.MathUtils.degToRad(14) && Math.abs(state.speed) < .16;
    if (valid) {
      state.hold += dt;
      const progress = clamp(state.hold / 1.5, 0, 1);
      if (this.targetMaterial) {
        this.targetMaterial.color.set(0xb9f34a);
        this.targetMaterial.emissive.set(0xb9f34a);
        this.targetMaterial.opacity = .24 + progress * .25;
        this.targetMaterial.emissiveIntensity = .8 + progress * 1.2;
      }
      if (state.hold >= 1.5 && !state.parked) {
        state.parked = true;
        this.showToast(m().settings.parked);
        this.sound.success();
      }
    } else {
      state.hold = 0;
      state.parked = false;
      if (this.targetMaterial) {
        this.targetMaterial.color.set(inside ? 0xffb547 : 0xb9f34a);
        this.targetMaterial.emissive.set(inside ? 0xffb547 : 0xb9f34a);
      }
    }
  }

  private nearestObstacleDistance() {
    return rearObstacleDistance(this.state, this.currentCar, this.obstacles, this.currentLevel.worldSize);
  }

  private updateHUD(now: number) {
    const state = this.state;
    this.ui.speed.textContent = Math.round(Math.abs(state.speed) * 3.6).toString();
    this.ui.steering.style.left = `${50 - (state.steer / THREE.MathUtils.degToRad(this.currentCar.maxSteer)) * 48}%`;
    const reversing = this.state.gear === -1;
    const distance = reversing ? this.nearestObstacleDistance() : Infinity;
    this.rearAlert = rearAlertLevel(distance, this.rearAlert);
    const collision = now < this.collisionAlertUntil;
    const sensorVisible = collision || this.rearAlert !== "hidden";
    this.ui.sensor.classList.toggle("visible", sensorVisible);
    this.ui.sensor.setAttribute("aria-hidden", String(!sensorVisible));
    this.ui.sensor.classList.toggle("warning", !collision && this.rearAlert === "warning");
    this.ui.sensor.classList.toggle("danger", collision || this.rearAlert === "danger");
    const sensor = m().hud;
    this.ui.sensorText.textContent = collision ? m().settings.collision : Number.isFinite(distance)
      ? `${sensor.sensorRear} · ${distance.toFixed(1)} m` : "";
    if (this.rearAlert !== "hidden" && (this.assists || distance < 1.25)) this.sound.sensor(distance, now);
    this.sound.updateEngine(state.speed, true);
  }

  private animateVehicle(delta: number) {
    this.carGroup.position.set(this.visualMotion.x, 0, this.visualMotion.z);
    this.carGroup.rotation.y = this.visualMotion.heading;
    const layout = wheelLayout(this.currentCar);
    for (const wheel of this.carWheels) {
      const scale = wheelTravelScale(this.state.steer, this.currentCar.wheelbase, wheel.userData.lateralOffset, wheel.userData.front);
      wheel.rotation.x += this.visualMotion.speed * delta * scale / layout.radius;
    }
    for (const wheel of this.frontWheels) wheel.rotation.y = wheelSteerAngle(this.state.steer, this.currentCar.wheelbase, wheel.position.x);
    const cabinRotor = this.cabinWheel?.userData.rotor as THREE.Group | undefined;
    if (cabinRotor) cabinRotor.rotation.z = THREE.MathUtils.degToRad(this.steeringInput.angleDegrees);
    for (const material of this.brakeLights) material.emissiveIntensity = this.braking ? 4 : .7;
  }

  private updateCamera(delta: number) {
    const heading = this.visualMotion.heading;
    const destination = cameraRig(this.cameraMode, driverEyeLocal(this.currentCar, this.viewSettings.driverSide), innerHeight > innerWidth, innerWidth / innerHeight);
    this.cameraTransition.moveTo(destination, this.currentCar.height);
    const rig = this.cameraTransition.step(delta);
    const carRotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading);
    this.cameraPosition.copy(rig.position).applyQuaternion(carRotation)
      .add(new THREE.Vector3(this.visualMotion.x, 0, this.visualMotion.z));
    this.camera.position.copy(this.cameraPosition);
    this.camera.quaternion.copy(carRotation).multiply(rig.rotation);
    if (Math.abs(this.camera.fov - rig.fov) > .001) {
      this.camera.fov = rig.fov;
      this.camera.updateProjectionMatrix();
    }
    // Hide the shell only while the actual camera is entering/leaving the cabin, not on keydown.
    const inCabin = Math.hypot(rig.position.x, rig.position.z) < this.currentCar.length / 2 + .3
      && rig.position.y < this.currentCar.height + .3;
    if (inCabin !== this.cockpitPresentation) {
      this.cockpitPresentation = inCabin;
      this.setCarViewVisibility(inCabin);
    }
    this.updateGarageRoofVisibility();
  }

  private pollGamepad() {
    this.gamepadSteer = 0;
    const gamepad = navigator.getGamepads?.()[0];
    if (!gamepad) return;
    const axis = gamepad.axes[0] || 0;
    if (Math.abs(axis) > .18) {
      this.gamepadSteer = axis < 0 ? 1 : -1;
    }
    this.controls.forward = (gamepad.buttons[7]?.value ?? 0) > .15;
    this.controls.reverse = (gamepad.buttons[6]?.value ?? 0) > .15;
  }

  private resize = () => {
    this.insetRects.clear();
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(renderPixelRatio(devicePixelRatio, innerWidth, innerHeight, this.renderOptions));
    this.renderer.setSize(innerWidth, innerHeight);
  };
}

new ParkingGame();
