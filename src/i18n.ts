/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from Drive Practice by Andrew Manuilov; see LICENSE and NOTICE. */
export type Lang = "zh" | "en";
export type DifficultyId = "easy" | "medium" | "hard" | "exam";
export type CarClassId = "hatchback" | "sedan" | "crossover";

export const LANG_STORAGE_KEY = "park-shift-lang";
export const DEFAULT_LANG: Lang = "zh";

export interface LevelCopy {
  name: string;
  shortName: string;
  description: string;
  objective: string;
  hint: string;
  condition: string;
}

type Messages = {
  checkpoint: {
    title: string; save: string; load: string; empty: string; help: string;
    saved: string; loaded: string; unavailable: string; obstructed: string; memoryOnly: string;
  };
  settings: {
    title: string; close: string; observation: string; mirrors: string;
    rearCamera: string; radar: string; guides: string;
    controls: string; help: string; chase: string; top: string; cockpit: string;
    driverSide: string; driverLeft: string; driverRight: string;
    taskHelp: string; wheelHelp: string; leftMirror: string; rightMirror: string;
    mirrorHelpTitle: string; mirrorHelp: string;
    overview: string; overviewToggle: string; overviewClose: string; overviewDirection: string;
    practiceHelp: string; collision: string; parked: string;
    leftView: string; rightView: string; spaceReset: string; cancel: string; confirmReset: string;
  };
  driving: {
    mode: string;
    direct: string;
    pedals: string;
    controls: string;
    keys: string;
    directHint: string;
    pedalsHint: string;
    emergency: string;
  };
  meta: {
    title: string;
    description: string;
    ogDescription: string;
  };
  chrome: {
    language: string;
    quality: string;
    qualityBalanced: string;
    qualityMedium: string;
    qualityHigh: string;
    qualityReload: string;
    qualityHints: string;
    dismissHint: string;
    qualityWait: string;
    qualityShadows: string;
    qualityDetail: string;
    qualitySlow: string;
    qualityTry: string;
    qualityChange: string;
    qualityCurrent: string;
    qualityApplied: string;
    canvas: string;
  };
  garage: {
    screen: string;
    eyebrow: string;
    titleHtml: string;
    description: string;
    features: string;
    scenarios: string;
    cars: string;
    attempts: string;
    setup: string;
    carStep: string;
    levelStep: string;
    mode: string;
    assistOn: string;
    assistOff: string;
    modeCoach: string;
    modeExpert: string;
    start: string;
    controls: string;
    pickCar: string;
    pickLevel: string;
    handling: string;
    size: string;
    difficulty: string;
    dimensions: string; wheelbase: string; baySize: string; aisle: string;
    space: string; normalSpace: string; narrowSpace: string; restrictedSpace: string;
  };
  hud: {
    run: string;
    task: string;
    time: string;
    penalty: string;
    pause: string;
    rearView: string;
    rearViewText: string;
    sensor: string;
    sensorRear: string;
    sensorClear: string;
    sensorClose: string;
    sensorStop: string;
    dash: string;
    gear: string;
    gearD: string;
    gearR: string;
    speedUnit: string;
    steering: string;
    accuracy: string;
    camera: string;
    help: string;
    cameraToggle: string;
    helpToggle: string;
  };
  mobile: {
    controls: string;
    left: string;
    right: string;
    brake: string;
    throttle: string;
    gearPick: string;
    forward: string;
    reverse: string;
  };
  pause: {
    eyebrow: string;
    title: string;
    keys: string;
    resume: string;
    restart: string;
    garage: string;
  };
  result: {
    successEyebrow: string;
    failEyebrow: string;
    perfect: string;
    parked: string;
    tryAgain: string;
    stars: string;
    score: string;
    accuracy: string;
    time: string;
    hits: string;
    newBest: string;
    bestScore: string;
    nextTry: string;
    nextLevel: string;
    retry: string;
    garage: string;
  };
  wheel: {
    panel: string;
    title: string;
    mode: string;
    orbit: string;
    gesture: string;
    classic: string;
    outerRing: string;
    innerRing: string;
    roadWheel: string;
    center: string;
    rangeTotal: string;
    capture: string;
    release: string;
    capturing: string;
    centered: string;
    left: string;
    right: string;
    turns: string;
    atLimit: string;
    statusIdleOrbit: string;
    statusIdleGesture: string;
    statusPending: string;
    statusOrbitLocked: string;
    statusOrbitPlain: string;
    statusGesture: string;
    statusClassic: string;
    statusOrbitFallback: string;
    statusNeedFocus: string;
    statusLockFail: string;
    hintClassic: string;
    hintOrbit: string;
    hintGesture: string;
    ariaWheel: string;
    ariaGauge: string;
  };
  toast: {
    graphicsLost: string;
    graphicsRestored: string;
    assistsOn: string;
    assistsOff: string;
    followSpot: string;
    expertBonus: string;
    cameraChase: string;
    cameraTop: string;
    cameraCockpit: string;
    stopFirst: string;
    gearD: string;
    gearR: string;
    bump: string;
    crash: string;
  };
  run: {
    hintsHidden: string;
    holding: string;
    slowDown: string;
    alignCenter: string;
    straighten: string;
    fullStop: string;
    wrecked: string;
    timeUp: string;
  };
  difficulty: Record<DifficultyId, string>;
  carClass: Record<CarClassId, string>;
  levels: Record<string, LevelCopy>;
  rotate: string;
};

const zh: Messages = {
  checkpoint: {
    title: "练习检查点", save: "保存 · K", load: "加载 · L", empty: "尚未保存检查点",
    help: "只能存一个位置。加载后车会停在原处，方向盘也会回到保存时的角度。",
    saved: "检查点已保存", loaded: "已回到检查点", unavailable: "尚无可用检查点", obstructed: "场景已变化，检查点位置被占用；请保存新的检查点。",
    memoryOnly: "检查点已保存，本次页面有效",
  },
  settings: {
    title: "设置", close: "关闭设置", observation: "观察辅助", mirrors: "左右后视镜",
    rearCamera: "中央倒车影像", radar: "倒车雷达提醒",
    guides: "辅助线", controls: "操作与说明", help: "用鼠标转向时，按 X 或点击方向盘接管，再按一次松手，保留当前角度。按 Z 回正。选择「自由画圈」后，可以在任意位置画圈。",
    leftView: "左侧视角", rightView: "右侧视角", spaceReset: "切换空间条件将重置车辆位置、车速和方向盘，是否继续？", cancel: "取消", confirmReset: "确认并重置",
    practiceHelp: "练习不限时。碰到邻车或停进车位后都可以继续开。想重新开始或换个车位，按 Esc 打开设置。",
    collision: "发生碰撞", parked: "已停好",
    chase: "车后", top: "俯视", cockpit: "主驾", taskHelp: "任务说明", wheelHelp: "方向盘说明",
    driverSide: "驾驶座位置", driverLeft: "左侧（左舵）", driverRight: "右侧（右舵）",
    leftMirror: "左后视镜", rightMirror: "右后视镜", mirrorHelpTitle: "后视镜说明",
    mirrorHelp: "按 3 打开两侧后视镜。看不清后轮离车位线有多远时，按 1 打开俯视窗对照。",
    overview: "俯视对照小窗", overviewToggle: "开关俯视小窗 1", overviewClose: "关闭俯视小窗", overviewDirection: "↑ 车头方向",
  },
  driving: {
    mode: "驾驶操作",
    direct: "前后控制",
    pedals: "独立踏板",
    controls: "W/↑ 前进 · S/↓ 倒车 · Space 急刹 · Tab 视角 · H 辅助线",
    keys: "<span><kbd>W S / ↑ ↓</kbd> 前进 / 倒车</span><span><kbd>A D</kbd> 转向</span><span><kbd>Space</kbd> 急刹</span><span><kbd>Tab</kbd> 视角</span><span>反向按键先刹停，再反向行驶</span>",
    directHint: "W/↑ 前进 · S/↓ 倒车 · 松键自动制动\nSpace 急刹 · 反向先刹停再换向 · Tab 视角",
    pedalsHint: "W/↑ 油门 · S/↓ 刹车 · R 换挡\n松油门自动制动 · Space 急刹 · Tab 视角",
    emergency: "急刹",
  },
  meta: {
    title: "Drive Practice — 3D 泊车训练",
    description: "在浏览器里练习倒车入库和侧方停车，支持分步图解和 3D 演示。",
    ogDescription: "看停车演示，从同一个位置自己试一次。",
  },
  chrome: {
    language: "语言",
    quality: "画质",
    qualityBalanced: "流畅 · 核显推荐",
    qualityMedium: "均衡 · 实时光影",
    qualityHigh: "精细 · 高性能显卡",
    qualityReload: "画质已切换。刷新页面后，抗锯齿设置才会生效。",
    qualityHints: "根据帧率建议画质",
    dismissHint: "暂不切换",
    qualityWait: "行驶一段时间后，停车时会显示画质建议。由你决定是否切换。",
    qualityShadows: "画面很流畅，试试实时光影？",
    qualityDetail: "帧率稳定，试试更细腻的路面和树影？",
    qualitySlow: "最近有些掉帧，建议降低画质",
    qualityTry: "试试{quality}",
    qualityChange: "切到{quality}",
    qualityCurrent: "最近行驶帧率约 {fps} FPS",
    qualityApplied: "已切到{quality}，可在设置里改回",
    canvas: "三维泊车训练场景",
  },
  garage: {
    screen: "车库",
    eyebrow: "Drive Practice",
    titleHtml: "倒车入库<br /><em>侧方停车</em>",
    description: "选好车位就能开练。想先看一遍怎么停，打开停车指南。",
    features: "游戏亮点",
    scenarios: "场景",
    cars: "车型",
    attempts: "次尝试",
    setup: "练习设置",
    carStep: "车辆",
    levelStep: "停车场景",
    mode: "模式",
    assistOn: "开启辅助",
    assistOff: "关闭辅助",
    modeCoach: "辅助开启",
    modeExpert: "辅助关闭",
    start: "开始练习",
    controls: "W/↑ 油门 · S/↓ 刹车 · R 换挡 · Space 急刹 · Tab 视角 · H 辅助线",
    pickCar: "选择车辆",
    pickLevel: "选择停车场景",
    handling: "操控",
    size: "车身",
    difficulty: "难度",
    dimensions: "长 × 宽 × 高", wheelbase: "轴距", baySize: "车位", aisle: "通道",
    space: "空间条件", normalSpace: "正常空间", narrowSpace: "窄车位 / 短车位", restrictedSpace: "受限空间",
  },
  hud: {
    run: "练习中",
    task: "任务",
    time: "时间",
    penalty: "罚分",
    pause: "暂停",
    rearView: "倒车影像",
    rearViewText: "倒车影像",
    sensor: "倒车雷达",
    sensorRear: "后方",
    sensorClear: "畅通",
    sensorClose: "很近",
    sensorStop: "停",
    dash: "仪表",
    gear: "挡位",
    gearD: "D 挡，前进",
    gearR: "R 挡，倒车",
    speedUnit: "公里/时",
    steering: "方向盘",
    accuracy: "精准度",
    camera: "视角",
    help: "辅助线",
    cameraToggle: "切换视角",
    helpToggle: "开关辅助线",
  },
  mobile: {
    controls: "触控操作",
    left: "向左打方向",
    right: "向右打方向",
    brake: "刹车",
    throttle: "油门",
    gearPick: "选择挡位",
    forward: "前进",
    reverse: "倒车",
  },
  pause: {
    eyebrow: "练习已暂停",
    title: "暂停",
    keys: "<span><kbd>W S / ↑ ↓</kbd> 油门 / 刹车</span><span><kbd>A D</kbd> 转向</span><span><kbd>R</kbd> 换挡</span><span><kbd>Space</kbd> 急刹</span><span><kbd>Tab</kbd> 视角</span>",
    resume: "继续",
    restart: "重新开始",
    garage: "返回车库",
  },
  result: {
    successEyebrow: "泊车完成",
    failEyebrow: "本次结束",
    perfect: "完美入库。",
    parked: "已停好",
    tryAgain: "再来一次。",
    stars: "成绩：{n} / 3 星",
    score: "总分",
    accuracy: "精准度",
    time: "用时",
    hits: "碰撞",
    newBest: "新纪录！",
    bestScore: "最佳 · {score}",
    nextTry: "下次会更准",
    nextLevel: "下一关",
    retry: "再试一次",
    garage: "回车库",
  },
  wheel: {
    panel: "方向盘控制",
    title: "方向盘",
    mode: "转向方式",
    orbit: "圆周转盘",
    gesture: "自由画圈",
    classic: "键盘 A/D · 松开即回正",
    outerRing: "外环 <b>1 圈</b>",
    innerRing: "内环 <b>＋0.4 圈</b>",
    roadWheel: "等效前轮",
    center: "回正 Z",
    rangeTotal: "总行程 {n} 圈",
    capture: "点击接管",
    release: "点击松手",
    capturing: "接管中",
    centered: "已回正",
    left: "左",
    right: "右",
    turns: "圈",
    atLimit: "，已打满",
    statusIdleOrbit: "点击接管 · 光标自动吸附到标记",
    statusIdleGesture: "按 X 接管，在任意位置画圈",
    statusPending: "正在接管…",
    statusOrbitLocked: "已吸附 · 围绕光点画圆，无需按住",
    statusOrbitPlain: "已接管 · 普通圆周转盘 · X 松手",
    statusGesture: "已接管 · 自由画圈，无需按住鼠标",
    statusClassic: "键盘渐进转向 · 松开 A/D 立即回正",
    statusOrbitFallback: "吸附未启用 · 普通圆周转盘 · X 松手",
    statusNeedFocus: "请切到本页后重新接管 · 当前可普通转盘",
    statusLockFail: "未能隐藏光标，请再点一次或改用圆周转盘",
    hintClassic: "A/D 或 ←/→ 转向 · 松开自动回正",
    hintOrbit: "X 松手 · Esc 设置 · Z 回正\nA/D 或 ←/→ 转向 · 松开自动回正",
    hintGesture: "在手边画圈，顺时针向右打，逆时针向左打。按 X 松手，按 Z 回正。",
    ariaWheel: "方向盘，{side}，{action}",
    ariaGauge: "方向盘{side}，外环第一圈，内环额外零点四圈{limit}",
  },
  toast: {
    graphicsLost: "画面中断，正在恢复场景…",
    graphicsRestored: "场景已恢复",
    assistsOn: "辅助线已开启",
    assistsOff: "辅助线已关闭",
    followSpot: "驶向指定车位",
    expertBonus: "专家挑战 · 额外 +100",
    cameraChase: "视角：车后",
    cameraTop: "视角：俯视",
    cameraCockpit: "视角：驾驶座",
    stopFirst: "请先完全停稳再换挡",
    gearD: "D 挡 · 前进",
    gearR: "R 挡 · 倒车",
    bump: "轻碰",
    crash: "重撞",
  },
  run: {
    hintsHidden: "辅助已关闭。看标线和后视镜自己判断。",
    holding: "保持车位… {pct}%",
    slowDown: "先减速，再微调入库。",
    alignCenter: "把车身中心对准车位。",
    straighten: "沿标线把车身摆正。",
    fullStop: "在框线内完全停稳。",
    wrecked: "车辆损毁",
    timeUp: "时间到",
  },
  difficulty: {
    easy: "简单",
    medium: "普通",
    hard: "困难",
    exam: "考核",
  },
  carClass: {
    hatchback: "两厢",
    sedan: "轿车",
    crossover: "SUV",
  },
  levels: {
    "training": {"name":"停车场 · 垂直倒库","shortName":"垂直倒库","description":"倒进右侧车位，留意左前角和对面的车。","condition":"地面停车场","objective":"","hint":""},
    "parallel": {"name":"路边 · 侧方停车","shortName":"路边侧方","description":"倒进两辆车之间，停到与路缘平行。","condition":"道路 · 人行道","objective":"","hint":""},
    "angled": {"name":"停车场 · 斜列车位","shortName":"斜列停车","description":"练习斜列车位进出与邻车边角距离","condition":"45° 斜列车位","objective":"","hint":""},
    "garage": {"name":"地下车库 · 柱旁倒库","shortName":"柱旁倒库","description":"观察立柱、后视镜盲区及两排车辆之间的腾挪空间","condition":"地下车库 · 立柱","objective":"","hint":""},
  },
  rotate: "横过来更好练 · 推荐横屏 <b>↻</b>",
};

const en: Messages = {
  checkpoint: {
    title: "Practice checkpoint", save: "Save · K", load: "Load · L", empty: "No saved checkpoint",
    help: "One checkpoint; saving replaces it. Loading restores the car, scene and steering with the vehicle stopped.",
    saved: "Checkpoint saved", loaded: "Checkpoint loaded", unavailable: "No checkpoint available", obstructed: "The scene changed and this checkpoint is obstructed. Save a new checkpoint.",
    memoryOnly: "Checkpoint saved for this page only",
  },
  settings: {
    title: "Settings", close: "Close settings", observation: "Observation aids", mirrors: "Side mirrors",
    rearCamera: "Center reversing camera", radar: "Rear parking alerts",
    guides: "Guide lines", controls: "Controls and help", help: "Click the wheel or press X to capture / release. Z centers it. Esc opens or closes settings. Opening pauses practice and releases the wheel; closing resumes it.",
    leftView: "Left-side view", rightView: "Right-side view", spaceReset: "Changing space conditions resets vehicle position, speed and steering. Continue?", cancel: "Cancel", confirmReset: "Confirm and reset",
    practiceHelp: "Take your time. You can keep driving after a bump or a successful park. Press Esc to restart or change scenes.",
    collision: "Collision", parked: "Parked",
    chase: "Chase", top: "Top", cockpit: "Driver", taskHelp: "Task details", wheelHelp: "Steering help",
    driverSide: "Driver position", driverLeft: "Left-hand drive", driverRight: "Right-hand drive",
    leftMirror: "Left mirror", rightMirror: "Right mirror", mirrorHelpTitle: "Mirror help",
    mirrorHelp: "Press 3 for the side mirrors. Press 1 to check the rear wheels against the bay lines from above.",
    overview: "Overhead reference", overviewToggle: "Toggle overhead view 1", overviewClose: "Close overhead reference", overviewDirection: "↑ Car forward",
  },
  driving: {
    mode: "Driving controls",
    direct: "Forward / reverse",
    pedals: "Separate pedals",
    controls: "W/↑ forward · S/↓ reverse · Space emergency brake · Tab camera · H guide lines",
    keys: "<span><kbd>W S / ↑ ↓</kbd> forward / reverse</span><span><kbd>A D</kbd> steer</span><span><kbd>Space</kbd> emergency brake</span><span><kbd>Tab</kbd> camera</span><span>Opposite input brakes to a stop, then changes direction</span>",
    directHint: "W/↑ forward · S/↓ reverse · release to brake\nSpace emergency brake · opposite input stops first · Tab camera",
    pedalsHint: "W/↑ throttle · S/↓ brake · R gear\nRelease throttle to brake · Space emergency brake · Tab camera",
    emergency: "Emergency brake",
  },
  meta: {
    title: "Drive Practice — 3D Parking Trainer",
    description: "Drive Practice — a light 3D parking trainer with multiple cars, scenarios, and optional assists.",
    ogDescription: "Explore vehicle control and spatial awareness through interactive practice.",
  },
  chrome: {
    language: "Language",
    quality: "Quality",
    qualityBalanced: "Smooth · Integrated GPU",
    qualityMedium: "Balanced · Live shadows",
    qualityHigh: "Detail · High-end GPU",
    qualityReload: "Anti-aliasing changes take effect on the next page load. Other quality settings are already applied.",
    qualityHints: "Suggest quality based on FPS",
    dismissHint: "Dismiss suggestion",
    qualityWait: "After you drive, suggestions appear when you stop. You decide whether to switch.",
    qualityShadows: "Running smoothly. Try live shadows?",
    qualityDetail: "Try finer road textures and shadows?",
    qualitySlow: "Lower quality may reduce stutter",
    qualityTry: "Try {quality}",
    qualityChange: "Use {quality}",
    qualityCurrent: "Recent frame rate while driving · {fps} FPS",
    qualityApplied: "Switched to {quality}. Change it back in Settings.",
    canvas: "3D parking trainer scene",
  },
  garage: {
    screen: "Garage",
    eyebrow: "Drive Practice",
    titleHtml: "Reverse bay<br /><em>Parallel parking</em>",
    description: "Pick a space or watch a demo in the parking guide.",
    features: "Highlights",
    scenarios: "scenes",
    cars: "cars",
    attempts: "tries",
    setup: "Run setup",
    carStep: "Car",
    levelStep: "Parking scene",
    mode: "Mode",
    assistOn: "Assists on",
    assistOff: "Assists off",
    modeCoach: "Assists on",
    modeExpert: "Assists off",
    start: "Start practice",
    controls: "W/↑ throttle · S/↓ brake · R gear · Space emergency brake · Tab camera · H guide lines",
    pickCar: "Choose a car",
    pickLevel: "Choose a stage",
    handling: "Handling",
    size: "Size",
    difficulty: "Difficulty",
    dimensions: "L × W × H", wheelbase: "Wheelbase", baySize: "Bay", aisle: "Aisle",
    space: "Space conditions", normalSpace: "Normal space", narrowSpace: "Narrow / shorter bay", restrictedSpace: "Restricted space",
  },
  hud: {
    run: "On course",
    task: "Task",
    time: "Time",
    penalty: "Penalty",
    pause: "Pause",
    rearView: "Rear camera",
    rearViewText: "REAR VIEW",
    sensor: "Park sensor",
    sensorRear: "Rear",
    sensorClear: "Clear",
    sensorClose: "very close",
    sensorStop: "Stop",
    dash: "Dashboard",
    gear: "Gear",
    gearD: "Drive, forward",
    gearR: "Reverse",
    speedUnit: "KM/H",
    steering: "Wheel",
    accuracy: "Accuracy",
    camera: "Cam",
    help: "Assist",
    cameraToggle: "Switch camera",
    helpToggle: "Toggle assists",
  },
  mobile: {
    controls: "Touch controls",
    left: "Steer left",
    right: "Steer right",
    brake: "Brake",
    throttle: "Throttle",
    gearPick: "Select gear",
    forward: "Drive",
    reverse: "Reverse",
  },
  pause: {
    eyebrow: "Run paused",
    title: "Paused",
    keys: "<span><kbd>W S / ↑ ↓</kbd> gas / brake</span><span><kbd>A D</kbd> steer</span><span><kbd>R</kbd> gear</span><span><kbd>Space</kbd> emergency brake</span><span><kbd>Tab</kbd> camera</span>",
    resume: "Resume",
    restart: "Restart",
    garage: "Back to garage",
  },
  result: {
    successEyebrow: "Parked",
    failEyebrow: "Run over",
    perfect: "Clean park.",
    parked: "Parked",
    tryAgain: "Try again.",
    stars: "Result: {n} of 3 stars",
    score: "Final score",
    accuracy: "Accuracy",
    time: "Time",
    hits: "Hits",
    newBest: "New personal best",
    bestScore: "Best · {score}",
    nextTry: "Next try will be cleaner",
    nextLevel: "Next stage",
    retry: "Retry run",
    garage: "Garage",
  },
  wheel: {
    panel: "Steering controls",
    title: "Steering wheel",
    mode: "Steering mode",
    orbit: "Orbit wheel",
    gesture: "Free circles",
    classic: "Keyboard A/D · instant center",
    outerRing: "Outer <b>1 turn</b>",
    innerRing: "Inner <b>+0.4 turn</b>",
    roadWheel: "Equivalent steer",
    center: "Center Z",
    rangeTotal: "{n} turns total",
    capture: "Click to take over",
    release: "Click to release",
    capturing: "Taking over…",
    centered: "Centered",
    left: "Left",
    right: "Right",
    turns: "turns",
    atLimit: ", at lock",
    statusIdleOrbit: "Click to take over · cursor snaps to the mark",
    statusIdleGesture: "Press X to start drawing circles anywhere",
    statusPending: "Taking over…",
    statusOrbitLocked: "Snapped · circle the mark, no need to hold",
    statusOrbitPlain: "Active · plain orbit wheel · X to release",
    statusGesture: "Draw circles without holding the mouse button",
    statusClassic: "Progressive keyboard steering · release A/D to center instantly",
    statusOrbitFallback: "Snap unavailable · plain orbit · X to release",
    statusNeedFocus: "Focus this tab, then take over again · orbit still works",
    statusLockFail: "Couldn’t hide the cursor — try again or use orbit wheel",
    hintClassic: "A/D or ←/→ steer · release to center",
    hintOrbit: "X release · Esc settings · Z center\nA/D or ←/→ steer · release to center",
    hintGesture: "Draw a circle anywhere. Turn clockwise to steer right or counterclockwise to steer left. X releases the wheel. Z centers it.",
    ariaWheel: "Steering wheel, {side}, {action}",
    ariaGauge: "Steering {side}, outer first turn, inner extra 0.4 turn{limit}",
  },
  toast: {
    graphicsLost: "Graphics lost. Restoring the scene…",
    graphicsRestored: "Scene restored",
    assistsOn: "Coach assists on",
    assistsOff: "Expert mode: assists hidden",
    followSpot: "Head for the marked bay",
    expertBonus: "Expert run · +100 bonus",
    cameraChase: "Camera: chase",
    cameraTop: "Camera: top-down",
    cameraCockpit: "Camera: cockpit",
    stopFirst: "Come to a full stop first",
    gearD: "Gear D · forward",
    gearR: "Gear R · reverse",
    bump: "Nudge",
    crash: "Hard hit",
  },
  run: {
    hintsHidden: "Assists off. Read the lines and mirrors.",
    holding: "Hold position… {pct}%",
    slowDown: "Slow down before the final move.",
    alignCenter: "Line the car up with the bay.",
    straighten: "Square up to the painted lines.",
    fullStop: "Come to a full stop inside the box.",
    wrecked: "Car wrecked",
    timeUp: "Time’s up",
  },
  difficulty: {
    easy: "Easy",
    medium: "Medium",
    hard: "Hard",
    exam: "Exam",
  },
  carClass: {
    hatchback: "Hatchback",
    sedan: "Sedan",
    crossover: "SUV",
  },
  levels: {
    "training": {"name":"Parking lot · reverse bay","shortName":"Reverse bay","description":"Reverse into the bay on your right. Watch your front left corner.","condition":"Outdoor parking lot","objective":"","hint":""},
    "parallel": {"name":"Street · parallel parking","shortName":"Parallel parking","description":"Reverse between two cars and judge rear-wheel clearance to the curb","condition":"Street · sidewalk","objective":"","hint":""},
    "angled": {"name":"Parking lot · angled bays","shortName":"Angled parking","description":"Practice entering and leaving angled bays with neighboring cars","condition":"45° angled bays","objective":"","hint":""},
    "garage": {"name":"Garage · pillar-side bay","shortName":"Pillar-side bay","description":"Judge pillar blind spots and maneuver between opposing rows","condition":"Garage · pillars","objective":"","hint":""},
  },
  rotate: "Rotate your phone landscape — parking is easier that way <b>↻</b>",
};

const catalogs: Record<Lang, Messages> = { zh, en };
const listeners = new Set<() => void>();

let lang: Lang = loadLang();

function loadLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === "zh" || saved === "en") return saved;
  } catch { /* Storage can be disabled. */ }
  return DEFAULT_LANG;
}

export function getLang(): Lang {
  return lang;
}

export function m(): Messages {
  return catalogs[lang];
}

export function setLang(next: Lang): void {
  if (next !== "zh" && next !== "en") return;
  lang = next;
  try { localStorage.setItem(LANG_STORAGE_KEY, next); } catch { /* Storage can be disabled. */ }
  document.documentElement.lang = next === "zh" ? "zh-CN" : "en";
  listeners.forEach((listener) => listener());
}

export function onLangChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function levelCopy(id: string): LevelCopy {
  return m().levels[id] ?? m().levels.training;
}

export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));
}

export function applyDocumentMeta(): void {
  const copy = m();
  document.title = copy.meta.title;
  const description = document.querySelector('meta[name="description"]');
  if (description) description.setAttribute("content", copy.meta.description);
  const ogTitle = document.querySelector('meta[property="og:title"]');
  if (ogTitle) ogTitle.setAttribute("content", copy.meta.title);
  const ogDescription = document.querySelector('meta[property="og:description"]');
  if (ogDescription) ogDescription.setAttribute("content", copy.meta.ogDescription);
}

/** Refresh every element tagged with data-i18n / data-i18n-html / data-i18n-attr. */
export function applyStaticI18n(root: ParentNode = document): void {
  const copy = m() as unknown as Record<string, unknown>;

  const readPath = (path: string): unknown => path.split(".").reduce<unknown>((node, part) => {
    if (node && typeof node === "object") return (node as Record<string, unknown>)[part];
    return undefined;
  }, copy);

  root.querySelectorAll<HTMLElement>("[data-i18n]").forEach((element) => {
    const value = readPath(element.dataset.i18n || "");
    if (typeof value === "string") element.textContent = value;
  });

  root.querySelectorAll<HTMLElement>("[data-i18n-html]").forEach((element) => {
    const value = readPath(element.dataset.i18nHtml || "");
    if (typeof value === "string") element.innerHTML = value;
  });

  root.querySelectorAll<HTMLElement>("[data-i18n-attr]").forEach((element) => {
    for (const binding of (element.dataset.i18nAttr || "").split(";")) {
      const [attr, path] = binding.split(":").map((part) => part.trim());
      if (!attr || !path) continue;
      const value = readPath(path);
      if (typeof value === "string") element.setAttribute(attr, value);
    }
  });

  applyDocumentMeta();
}

// Apply stored language as early as the module loads so first paint matches preference.
document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
