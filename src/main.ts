/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import "./style.css";
import { CARS, LEVELS, createTrainingScene, type CarConfig, type LevelConfig, type ObstacleConfig, type SceneId, type SpaceCondition } from "./data";
import { rectangleCorners, footprintsOverlap } from "./spatial";
import { buildTrainingEnvironment } from "./training-environment";
import { instanceParkedCars } from "./parked-car-instances";
import { wheelArchBody } from "./wheel-arch-body";
import { cameraRig, CameraTransition } from "./camera-transition";
import { SteeringWheelInput } from "./steering-wheel";
import { disposeSceneResources } from "./scene-resources";
import { RENDER_OPTIONS, renderPixelRatio, type RenderOptions } from "./render-options";
import { FramePacer } from "./frame-pacer";
import { stepDrive, type DriveMode } from "./drive-controls";
import { rearObstacleDistance, REAR_SENSOR_RANGE } from "./parking-sensors";
import { configureSideMirror, MirrorView, mirrorTiltPreference, MIRROR_NORMAL_TILT, MIRROR_PARKING_TILT, MIRROR_VERSION } from "./side-mirrors";
import { configureOverview } from "./overview-camera";
import { cabinGeometry, driverEyeLocal, type DriverSide } from "./driver-view";
import { directionalSteerAngle } from "./steering-control";
import { advanceVehicle, wheelLayout, wheelSteerAngle, wheelTravelScale } from "./vehicle-kinematics";
import { VehiclePresentation, PHYSICS_STEP } from "./vehicle-presentation";
import "./driving-ui.css";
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
  muted: boolean;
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
const defaultSave = (): SaveData => ({ version: 2, car: "sedan", level: "training", space: "normal", assists: true, muted: false });

class SoundSystem {
  private context?: AudioContext;
  private engine?: OscillatorNode;
  private engineGain?: GainNode;
  private lastSensorBeep = 0;
  muted = false;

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

  setMuted(muted: boolean) {
    this.muted = muted;
    if (muted && this.engineGain && this.context) {
      this.engineGain.gain.setTargetAtTime(0, this.context.currentTime, .03);
    }
  }

  updateEngine(speed: number, driving: boolean) {
    if (!this.context || !this.engine || !this.engineGain) return;
    const now = this.context.currentTime;
    const intensity = clamp(Math.abs(speed) / 9, 0, 1);
    this.engine.frequency.setTargetAtTime(48 + intensity * 92, now, .08);
    this.engineGain.gain.setTargetAtTime(this.muted || !driving ? 0 : .018 + intensity * .022, now, .08);
  }

  tone(frequency: number, duration = .09, volume = .055, type: OscillatorType = "sine") {
    if (!this.context || this.muted) return;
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
    if (!this.context || this.muted || distance > 3.1) return;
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
  private viewSettings = { mirrors: true, overview: false, rearCamera: false, radar: true, mirrorTilt: MIRROR_NORMAL_TILT, mirrorVersion: MIRROR_VERSION, driverSide: "left" as DriverSide };
  private cabinWheel?: THREE.Group;
  private mirrorHousings: THREE.Mesh[] = [];
  private settingsResume = false;
  private insetRects: Map<HTMLElement, DOMRect> = new Map();
  private clock = new THREE.Clock();
  private accumulator = 0;
  private lastFrame = 0;
  private frameRequest = 0;
  private framePacer = new FramePacer();
  private carGroup = new THREE.Group();
  private carWheels: THREE.Object3D[] = [];
  private frontWheels: THREE.Object3D[] = [];
  private brakeLights: THREE.MeshStandardMaterial[] = [];
  private reverseLight?: THREE.SpotLight;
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
    hintButton: $("#hint-button") as HTMLButtonElement,
    toast: $("#toast"),
    rain: $("#rain-layer"),
    rotateNotice: $(".rotate-device"),
    sound: $("#sound-toggle") as HTMLButtonElement,
  };

  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem("park-shift-view-settings") || "null");
      if (saved) this.viewSettings = {
        mirrors: saved.mirrors !== false, overview: saved.overview === true, rearCamera: saved.rearCamera === true,
        radar: saved.radar !== false, mirrorTilt: mirrorTiltPreference(saved.mirrorTilt, saved.mirrorVersion), mirrorVersion: MIRROR_VERSION,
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
        this.save.space = ["normal", "narrow", "restricted"].includes(parsed.space) ? parsed.space : "normal";
        this.save.assists = parsed.assists !== false;
        this.save.muted = parsed.muted === true;
      }
    } catch {
      this.save = defaultSave();
    }
    this.selectedCar = Math.max(0, CARS.findIndex(car => car.id === this.save.car));
    this.selectedLevel = Math.max(0, LEVELS.findIndex(level => level.id === this.save.level));
    this.spaceCondition = this.save.space;
    this.assists = this.save.assists;
    this.sound.setMuted(this.save.muted);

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
      () => this.inGame && !this.paused,
      () => THREE.MathUtils.degToRad(this.currentCar.maxSteer),
      () => this.state.steer,
      () => { this.lockEscapeTime = performance.now(); this.openSettings(); },
    );
    this.bindUI();
    onLangChange(() => this.applyLocale());
    this.applyLocale();
    this.buildGarage();
    this.ui.sound.textContent = this.sound.muted ? "×" : "♪";
    this.ui.sound.setAttribute("aria-pressed", String(this.sound.muted));
    this.clock.start();
    this.frameRequest = requestAnimationFrame(this.frame);
  }

  private applyLocale() {
    applyStaticI18n();
    this.renderPickers();
    this.updateAssistUI();
    this.steeringInput.refreshLocale();
    this.updateDriveUI();
  }

  private freshState(): RunState {
    return { x: 0, z: 0, heading: 0, speed: 0, steer: 0, gear: 1, hold: 0, parked: false };
  }

  private persist() {
    this.save.car = CARS[this.selectedCar].id;
    this.save.level = LEVELS[this.selectedLevel].id;
    this.save.space = this.spaceCondition;
    this.save.assists = this.assists;
    this.save.muted = this.sound.muted;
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
    for (const [id, key] of [["mirrors-toggle", "mirrors"], ["overview-toggle", "overview"], ["rear-camera-toggle", "rearCamera"], ["radar-toggle", "radar"]] as const) {
      const toggle = $<HTMLInputElement>(`#${id}`);
      toggle.checked = this.viewSettings[key];
      toggle.addEventListener("change", () => { this.viewSettings[key] = toggle.checked; saveViewSettings(); });
    }
    const mirrorAngle = $<HTMLSelectElement>("#mirror-angle");
    mirrorAngle.value = String(this.viewSettings.mirrorTilt);
    mirrorAngle.addEventListener("change", () => {
      this.viewSettings.mirrorTilt = mirrorAngle.value === String(MIRROR_PARKING_TILT) ? MIRROR_PARKING_TILT : MIRROR_NORMAL_TILT;
      saveViewSettings();
    });
    const driverSide = $<HTMLSelectElement>("#driver-side");
    driverSide.value = this.viewSettings.driverSide;
    driverSide.addEventListener("change", () => {
      this.releaseControls();
      this.viewSettings.driverSide = driverSide.value === "right" ? "right" : "left";
      if (this.cabinWheel) this.cabinWheel.position.x = driverEyeLocal(this.currentCar, this.viewSettings.driverSide).x;
      saveViewSettings();
    });
    $<HTMLSelectElement>("#camera-mode").addEventListener("change", (event) => {
      this.switchCamera(Number((event.target as HTMLSelectElement).value));
    });
    document.querySelectorAll<HTMLButtonElement>("[data-gear]").forEach((button) => {
      button.addEventListener("click", () => this.setGear(Number(button.dataset.gear) as Gear));
    });
    this.ui.start.addEventListener("click", () => this.startRun());
    $("#overview-close").addEventListener("click", () => this.toggleOverview());
    this.ui.hintButton.addEventListener("click", () => this.toggleAssists());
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
    this.ui.sound.addEventListener("click", () => {
      this.sound.ensure();
      this.sound.setMuted(!this.sound.muted);
      this.ui.sound.textContent = this.sound.muted ? "×" : "♪";
      this.ui.sound.setAttribute("aria-pressed", String(this.sound.muted));
      this.persist();
    });

    const keyControl: Record<string, ControlName> = {
      KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right",
      KeyW: "forward", ArrowUp: "forward", KeyS: "reverse", ArrowDown: "reverse", Space: "handbrake",
    };
    window.addEventListener("keydown", (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.code === "Escape") {
        event.preventDefault();
        if (event.repeat || performance.now() - this.lockEscapeTime < 250) return;
        this.ui.settings.open ? this.ui.settings.close() : this.openSettings();
        return;
      }
      if (this.ui.settings.open) return;
      if (event.target instanceof Element && event.target.closest("select, input, textarea, [contenteditable=true]")) return;
      if (this.steeringInput.handleKeyDown(event)) return;
      const control = keyControl[event.code];
      if (control) {
        this.controls[control] = true;
        if (control === "left" || control === "right") this.steeringInput.setDirectionalInput(true);
        event.preventDefault();
      }
      if (event.repeat) return;
      if (event.code === "KeyR" && this.inGame && !this.paused) this.setGear(this.state.gear === 1 ? -1 : 1);
      if (event.code === "KeyC" && this.inGame) this.switchCamera();
      if (event.code === "KeyQ" && this.inGame) this.switchCamera(4, true);
      if (event.code === "KeyE" && this.inGame) this.switchCamera(5, true);
      if (event.code === "KeyF" && this.inGame) { event.preventDefault(); this.toggleOverview(); }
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
    $("#scene-details").textContent = `${levelText.description} · ${copy.garage.baySize} ${level.zone.width.toFixed(2)} × ${level.zone.length.toFixed(2)} m · ${copy.garage.aisle} ${level.aisleWidth.toFixed(1)} m`;

  }

  private updateAssistUI() {
    this.ui.hintButton.classList.toggle("active", this.assists);
    this.ui.hintButton.setAttribute("aria-pressed", String(this.assists));
    if (this.guideLine) this.guideLine.visible = this.assists;
    if (this.guideArrow) this.guideArrow.visible = this.assists;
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

  private startRun() {
    this.sound.ensure();
    this.currentCar = CARS[this.selectedCar];
    this.currentLevel = createTrainingScene(LEVELS[this.selectedLevel].id, this.spaceCondition);
    this.state = this.freshState();
    Object.assign(this.state, this.currentLevel.spawn);
    this.resetPresentation();
    this.cameraMode = Number($<HTMLSelectElement>("#camera-mode").value);
    if ([0, 1, 3].includes(this.cameraMode)) this.primaryCameraMode = this.cameraMode;
    this.cameraTransition.reset(cameraRig(this.cameraMode, driverEyeLocal(this.currentCar, this.viewSettings.driverSide), innerHeight > innerWidth));
    this.collisionCooldown = 0;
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
    this.persist();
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
    this.addReverseLight();
    if (level.night) this.addHeadlights();

    this.camera.position.set(this.state.x - 8 * Math.sin(this.state.heading), 4.7, this.state.z - 8 * Math.cos(this.state.heading));
    this.cameraTarget.set(this.state.x, 1, this.state.z);
    this.cameraPosition.copy(this.camera.position);
    this.ui.rain.classList.toggle("active", Boolean(level.rain));
    this.updateAssistUI();
  }

  private resetScene(background: number, fogColor: number, fogDensity: number) {
    disposeSceneResources(this.scene);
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
    this.reverseLight = undefined;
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
    const bodyMaterial = new THREE.MeshPhysicalMaterial({ color: paintColor, roughness: .2, metalness: .48, clearcoat: this.renderOptions.clearcoat, clearcoatRoughness: .16 });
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
    const { roofY, greenhouseBottom, greenhouseHeight, greenhouseWidth, greenhouseLength, greenhouseZ, hoodLength, hoodZ } = cabin;
    const trunkLength = config.length * (isSedan ? .23 : isSuv ? .16 : .13);
    const trunkZ = -config.length * .5 + trunkLength * .56;

    // Keep the underbody inboard; the visible sides must leave actual openings around the wheels.
    place(rounded(config.width * .66, .28, config.length * .91, bodyShadeMaterial, .08), 0, .52, 0);
    const body = new THREE.Mesh(wheelArchBody(config.width, config.length * .84,
      shoulderY - shoulderHeight / 2, shoulderY + shoulderHeight / 2, config.wheelbase, wheelRadius), bodyMaterial);
    body.castShadow = body.receiveShadow = true;
    group.add(body);
    const hood = place(rounded(config.width * .9, cabin.hoodThickness, hoodLength, bodyMaterial, .065), 0, cabin.hoodTop - cabin.hoodThickness / 2, hoodZ);
    hood.userData.cockpitVisible = true;
    place(rounded(config.width * .88, isSedan ? .2 : .16, trunkLength, bodyMaterial, .055), 0, isSuv ? 1.08 : .99, trunkZ);

    const greenhouse = rounded(greenhouseWidth, greenhouseHeight, greenhouseLength, glassMaterial, .105);
    const glassPositions = greenhouse.geometry.getAttribute("position");
    const roofLengthRatio = isSedan ? .75 : .9;
    for (let i = 0; i < glassPositions.count; i++) {
      const t = clamp(glassPositions.getY(i) / greenhouseHeight + .5, 0, 1);
      glassPositions.setX(i, glassPositions.getX(i) * (1 - .08 * t));
      glassPositions.setZ(i, glassPositions.getZ(i) * (1 - (1 - roofLengthRatio) * t));
    }
    greenhouse.geometry.computeVertexNormals();
    place(greenhouse, 0, greenhouseBottom + greenhouseHeight / 2, greenhouseZ);
    place(rounded(greenhouseWidth * .93, .07, greenhouseLength * roofLengthRatio, bodyMaterial, .035), 0, roofY, greenhouseZ);

    for (const side of [-1, 1]) {
      const x = side * greenhouseWidth * .51;
      for (const z of [greenhouseZ + greenhouseLength * .42, greenhouseZ, greenhouseZ - greenhouseLength * .42]) {
        const bottom = new THREE.Vector3(x, greenhouseBottom, z);
        const top = new THREE.Vector3(x * .92, roofY, greenhouseZ + (z - greenhouseZ) * roofLengthRatio);
        const direction = top.clone().sub(bottom);
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(.025, .03, direction.length(), 6), trimMaterial);
        pillar.position.copy(bottom).add(top).multiplyScalar(.5);
        pillar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
        group.add(pillar);
      }
      place(rounded(.035, .045, greenhouseLength * .9, trimMaterial, .012), side * greenhouseWidth * .515, greenhouseBottom + .055, greenhouseZ);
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
      const doorZPositions = isSedan ? [greenhouseZ + greenhouseLength * .22, greenhouseZ - greenhouseLength * .27] : [greenhouseZ + greenhouseLength * .2, greenhouseZ - greenhouseLength * .24];
      for (const side of [-1, 1]) {
        const skinX = side * config.width * .502;
        for (const z of doorZPositions) {
          place(rounded(.024, .12, greenhouseLength * .42, bodyShadeMaterial, .012), skinX, shoulderY + shoulderHeight / 2 - .07, z);
          place(rounded(.035, .045, .2, chromeMaterial, .012), side * config.width * .516, 1.02, z - greenhouseLength * .1);
        }
        for (const seamZ of [greenhouseZ + greenhouseLength * .43, greenhouseZ, greenhouseZ - greenhouseLength * .44]) {
          place(new THREE.Mesh(new THREE.BoxGeometry(.027, .1, .022), trimMaterial), side * config.width * .502, shoulderY + shoulderHeight / 2 - .06, seamZ);
        }
        this.mirrorHousings.push(place(rounded(.055, .12, .25, bodyMaterial, .035), side * config.width * .55, 1.22 + (isSuv ? .08 : 0), greenhouseZ + greenhouseLength * .31));
        this.mirrorHousings.push(place(rounded(.018, .075, .16, glassMaterial, .015), side * config.width * .581, 1.22 + (isSuv ? .08 : 0), greenhouseZ + greenhouseLength * .275));
        place(rounded(.06, .08, config.wheelbase - 2 * (wheelRadius + .07), softTrimMaterial, .02), side * (config.width / 2 - .035), .43, 0);
      }

      for (const seatX of [-config.width * .19, config.width * .19]) {
        place(rounded(.38, .43, .36, interiorMaterial, .06), seatX, cabin.eyeHeight - .155, cabin.seatBackZ);
        place(rounded(.32, .16, .2, interiorMaterial, .05), seatX, cabin.eyeHeight + .02, cabin.seatBackZ - .06);
      }
      const dashboard = place(rounded(greenhouseWidth * .95, .14, .24, interiorMaterial, .035), 0, cabin.hoodTop - .01, cabin.dashboardZ);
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
      const columnDirection = new THREE.Vector3(0, cabin.hoodTop - .01 - (eye.y - .28), cabin.dashboardZ - (eye.z + .46))
        .applyAxisAngle(new THREE.Vector3(1, 0, 0), .3);
      const column = new THREE.Mesh(new THREE.CylinderGeometry(.025, .035, columnDirection.length(), 12), trimMaterial);
      column.position.copy(columnDirection).multiplyScalar(.5);
      column.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), columnDirection.normalize());
      column.userData.cockpitVisible = true;
      wheelMount.add(column);
      place(wheelMount, eye.x, eye.y - .28, eye.z + .46);
      this.cabinWheel = wheelMount;
      wheelMount.userData.rotor = wheel;
      const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(.13, .022, 8, 20), softTrimMaterial);
      place(steeringWheel, config.width * .2, 1.23, greenhouseZ + greenhouseLength * .25, 0, 0, -.12);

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

  private addReverseLight() {
    const target = new THREE.Object3D();
    target.position.set(0, .08, -7);
    this.carGroup.add(target);
    const light = new THREE.SpotLight(0xe8f8ff, 0, 13, .58, .62, 1.35);
    light.position.set(0, .82, -this.currentCar.length * .42);
    light.target = target;
    light.castShadow = false;
    this.carGroup.add(light);
    this.reverseLight = light;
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

  private openSettings() {
    if (this.ui.settings.open) return;
    this.settingsResume = this.inGame && !this.paused;
    if (this.settingsResume) this.paused = true;
    this.releaseControls();
    this.updateViewPresentation();
    this.ui.settings.showModal();
  }

  private openGarage() {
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
      if (this.cameraMode === mode) this.cameraMode = this.primaryCameraMode;
      else {
        if (modes.includes(this.cameraMode)) this.primaryCameraMode = this.cameraMode;
        this.cameraMode = mode;
      }
    } else {
      const current = modes.includes(this.cameraMode) ? this.cameraMode : this.primaryCameraMode;
      this.cameraMode = mode ?? modes[(modes.indexOf(current) + 1) % modes.length];
      this.primaryCameraMode = this.cameraMode;
    }
    if (hardCut) this.cameraTransition.reset(cameraRig(this.cameraMode,
      driverEyeLocal(this.currentCar, this.viewSettings.driverSide), innerHeight > innerWidth));
    this.updateGarageRoofVisibility();
    this.updateViewPresentation();
    const labels: Record<number, string> = { 0: m().toast.cameraChase, 1: m().toast.cameraTop, 3: m().toast.cameraCockpit, 4: m().settings.leftView, 5: m().settings.rightView };
    this.showToast(labels[this.cameraMode]);
  }

  private updateGarageRoofVisibility() {
    if (!this.garageRoof) return;
    // Exterior and overhead views use a cutaway; the driver stays inside the garage.
    this.garageRoof.visible = this.cameraMode === 3 && this.camera.position.y < 3.1;
  }

  private isRearViewActive() {
    return this.viewSettings.rearCamera && this.inGame && !this.paused && this.state.gear === -1;
  }

  private isOverviewActive() {
    return this.viewSettings.overview && this.cameraMode !== 1 && this.inGame && !this.paused;
  }

  private toggleOverview() {
    if (this.cameraMode === 1) return;
    this.viewSettings.overview = !this.viewSettings.overview;
    $<HTMLInputElement>("#overview-toggle").checked = this.viewSettings.overview;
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
    if (!driving || this.state.gear !== -1 || !this.viewSettings.radar) {
      this.ui.sensor.classList.remove("visible");
      this.ui.sensor.setAttribute("aria-hidden", "true");
    }
    $<HTMLSelectElement>("#camera-mode").value = String(this.cameraMode);
    this.setCarViewVisibility(cockpitActive);
  }

  private setCarViewVisibility(driver: boolean) {
    // Keep the real bonnet and cabin controls, without looking through the closed glass shell.
    this.carGroup.traverse((object) => {
      if (object instanceof THREE.Mesh) object.visible = !driver || object.userData.cockpitVisible === true;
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
    const pedals = this.driveMode === "pedals";
    this.ui.app.classList.toggle("drive-direct", !pedals);
    const copy = m().driving;
    $(".controls-note").textContent = pedals ? m().garage.controls : copy.controls;
    $("#shortcut-strip").textContent = (pedals ? m().garage.controls : copy.controls) + " · " + m().settings.shortcutExtra;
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
    if (this.reverseLight) this.reverseLight.intensity = this.state.gear === -1 ? 18 : 0;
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
      this.accumulator += delta;
      while (this.accumulator >= PHYSICS_STEP) {
        this.presentation.capture(this.state);
        this.physicsStep(PHYSICS_STEP);
        this.accumulator -= PHYSICS_STEP;
      }
      this.visualMotion = this.presentation.sample(this.state, this.accumulator / PHYSICS_STEP);
      this.pollGamepad();
      this.updateHUD(time);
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
  };

  private renderRearView() {
    const canvasRect = this.canvas.getBoundingClientRect();
    const monitorRect = this.ui.rearView.getBoundingClientRect();
    const inset = 4;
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
    if (this.guideLine) this.guideLine.visible = false;
    if (this.guideArrow) this.guideArrow.visible = false;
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
        configureSideMirror(camera, side, this.visualMotion, this.currentCar, width / height, this.viewSettings.mirrorTilt);
        view.render(this.renderer, this.scene, Math.round(rect.left + inset), Math.round(innerHeight - rect.bottom + inset), width, height);
      }
    } finally {
      this.renderer.setScissorTest(false);
      this.mirrorHousings.forEach((mesh, index) => { mesh.visible = housingVisibility[index]; });
      if (cockpit) this.setCarViewVisibility(true);
      if (this.garageRoof) this.garageRoof.visible = roofVisible!;
      if (this.guideLine) this.guideLine.visible = guideVisible!;
      if (this.guideArrow) this.guideArrow.visible = arrowVisible!;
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
        this.showToast(m().settings.collision, true);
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
    const reversing = this.state.gear === -1 && this.viewSettings.radar;
    const distance = reversing ? this.nearestObstacleDistance() : Infinity;
    const sensorVisible = reversing && distance < REAR_SENSOR_RANGE;
    this.ui.sensor.classList.toggle("visible", sensorVisible);
    this.ui.sensor.setAttribute("aria-hidden", String(!sensorVisible));
    this.ui.sensor.classList.toggle("warning", distance < 2.1 && distance >= .85);
    this.ui.sensor.classList.toggle("danger", distance < .85);
    const sensor = m().hud;
    this.ui.sensorText.textContent = distance < .45 ? sensor.sensorStop : distance < 1 ? `${distance.toFixed(1)} m · ${sensor.sensorClose}` : distance < 4.2 ? `${distance.toFixed(1)} m` : sensor.sensorClear;
    if (sensorVisible && (this.assists || distance < 1.25)) this.sound.sensor(distance, now);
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
    const destination = cameraRig(this.cameraMode, driverEyeLocal(this.currentCar, this.viewSettings.driverSide), innerHeight > innerWidth);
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
