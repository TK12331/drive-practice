/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { CARS, createTrainingScene, type SceneId, type SpaceCondition } from "./data";
import { getLang } from "./i18n";
import { LESSON_MAP_X_SCALE, advancePlayback, lessonCursor, togglePlayback, type LessonCursor, type PlaybackMode, sceneLesson, reverseBayReferences, sampleLesson, type ParkingLesson, type ParallelVariant } from "./parking-lesson";
import { wheelLayout, wheelSteerAngle } from "./vehicle-kinematics";
import { cabinGeometry } from "./driver-view";
import { MAX_WHEEL_DEGREES } from "./steering-math";

// All diagram labels share a bounded width and the same line spacing.
// Positions use the mirrored map's world coordinates, so keep text upright.
function mapLabelLayout(x: number, label: string) {
  const width = (s: string) => [...s].reduce((n, ch) => n + (ch.charCodeAt(0) > 255 ? .8 : .43), 0);
  const words = /[\u3400-\u9fff]/.test(label) ? [...label] : label.split(/(?<=\s)/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if (line && width(line + word) > 9) { lines.push(line.trim()); line = ""; }
    line += word;
  }
  if (line) lines.push(line.trim());
  const half = Math.max(...lines.map(width)) / 2;
  return { x: Math.max(-11.5 + half, Math.min(11.5 - half, x)), lines };
}

function mapLabel(x: number, y: number, label: string, cls = "") {
  const layout = mapLabelLayout(x, label);
  return `<text class="${cls}" transform="translate(${layout.x} ${y}) scale(-1 1)" text-anchor="middle">${layout.lines.map((line, i) => `<tspan x="0" dy="${i ? 1.05 : 0}">${line}</tspan>`).join("")}</text>`;
}

const copy = {
  zh: {
    eyebrow: "停车指南", title: "垂直倒库", subtitle: "留出侧距 → 车尾越线 → 向右倒入 → 回正停稳",
    setup: "示例：轿车 · 右侧车位", legend: "绿色：前进   ·   蓝色：倒车   ·   圆圈：下一位置",
    sideGap: "约 {widths} 车宽", passed: "车尾超过约 {lengths} 车长",
    reference: "侧距约 {widths} 个车宽，车尾越线约 {lengths} 个车长。",
    steps: [
      { title: "开过车位再停", action: "沿通道直行。车尾越过车位远端的白线后停下。", look: "看右侧车位的两条白线，再看车头左侧还剩多少空间。", why: "离库口太近，右后轮容易压到库角。离得太远，车头又容易碰到对面的车。" },
      { title: "向右打满，倒入车位", action: "向右打满，慢慢倒。车身快与白线平行时停下。", look: "先看右后视镜，确认右后轮能绕过库角。再看左前角，别碰到对面的车。", why: "车尾往右拐时，车头会向左摆。" },
      { title: "回正，直线倒入", action: "回正方向盘，直着倒进车位。车头进线后停下，车尾别碰到底线。", look: "交替看左右后视镜，确认车身与侧线平行、两侧间距合适。", why: "回正只能让车直着走。车身还歪着，就往前开一点，摆正再倒。" },
    ],
    prev: "上一步", next: "下一步", play: "播放图解", pause: "暂停图解", replay: "重新播放", close: "关闭指南",
    look: "看哪里", why: "为什么", practice: "开始跟练",
    demo: "看 3D 演示", reset: "跟练会把车移到示例起点，方向盘回正。", cancel: "取消", confirm: "重置并开始", progress: "演示进度",
  },
  en: {
    eyebrow: "PARKING GUIDE", title: "Reverse into a bay", subtitle: "Leave side clearance → pass the bay → reverse right → straighten",
    setup: "Example: sedan · bay on the right", legend: "Green: forward   ·   Blue: reverse   ·   Circle: next position",
    sideGap: "≈ {widths} car widths", passed: "Rear past line ≈ {lengths} car lengths",
    reference: "Leave about {widths} car widths on the right. The rear bumper passes the far line by about {lengths} car lengths.",
    steps: [
      { title: "Pass the bay and find the start", action: "Drive slowly past the bay and stop with the rear a little beyond its far boundary.", look: "Compare the side gap and distance past the line; check the opposing cars.", why: "Leave room both for the rear wheels to enter and the nose to swing." },
      { title: "Turn fully right and reverse", action: "Turn fully right and reverse slowly. Stop just before the car lines up with the bay.", look: "Watch the right rear wheel and bay corner in the right mirror, plus the left front corner and opposing cars.", why: "As the rear enters, the nose swings left. Both ends need clearance." },
      { title: "Straighten and park", action: "Center the wheel and reverse slowly. Stop inside the bay with clearance behind.", look: "Check both mirrors for alignment and clearance along the side lines.", why: "Straight wheels keep the current heading. Move forward to correct an offset before reversing again." },
    ],
    prev: "Previous", next: "Next", play: "Play diagram", pause: "Pause diagram", replay: "Replay", close: "Close guide",
    look: "WHERE TO LOOK", why: "WHY", practice: "Start practice",
    demo: "Watch 3D demo", reset: "Starting guided practice resets your position, speed and steering.", cancel: "Cancel", confirm: "Reset and begin", progress: "Demo progress",
  },
} as const;

export const sceneSteps = {
  zh: {
    parallel: { title: "路边侧方停车", subtitle: "对齐前车 → 左镜看后车 → 反打进车头 → 前后挪正", setup: "示例：轿车 · 右侧路边车位", steps: [
      { title: "与前车并排停下", action: "慢慢往前开。右后视镜对准前车的 B 柱时停下。", look: "B 柱就在前车两扇车门之间。两车尽量保持平行。", why: "停得太靠前，车头容易被前车挡住；太靠后，车尾又容易过早接近后车。" },
      { title: "向右打满，车尾入位", action: "向右打满，慢慢倒。车尾进了车位、左后轮快到外侧白线时停下。", look: "从左镜找后车的轮廓。看不清左后轮时，打开俯视窗对照白线。", why: "这时左后轮还在线外。太早反打，右前角可能绕不过前车。" },
      { title: "向左打满，收进车头", action: "停稳后向左打满继续倒车，车身接近平行或接近后车时停下。", look: "看左后轮从线外进入车位，同时检查前车尾角、后车和路缘。", why: "向左打方向继续倒，车头就会往右收。" },
      { title: "向右打满，短距离前移", action: "停稳后向右打满，向前小幅挪动；前方距离不足时停下。", look: "观察前车尾部和本车车头。", why: "往前挪一点，下一次倒车才有空间。" },
      { title: "向左打满，倒入停稳", action: "停稳后向左打满，缓慢倒车；车身平行后回正停稳。", look: "确认前后间距，并观察车身与路缘的距离。", why: "空间不足时，继续少量前后挪动，逐步摆正。" }] },
    angled: { title: "斜列停车", setup: "示例：轿车 · 正常空间 · 倒入斜列车位", steps: [
      { title: "寻找倒车起点", action: "沿通道驶过车位，留出转弯空间后停稳。", look: "观察车位方向、邻车及通道空间。", why: "为车头外摆和倒车弧线预留空间。" },
      { title: "向车位倒入", action: "方向盘向右约 1.1 圈，保持低速倒车。", look: "交替观察后轮、两侧邻车与车头，车身沿虚线转入。", why: "此示例采用固定转角；车型和位置变化时应根据空间调整。" },
      { title: "回正并停稳", action: "车身与斜线平行后回正并停稳。", look: "确认两侧标线和车尾空间。", why: "若两侧不均，停稳后前移调整。" }] },
    garage: { title: "柱旁倒库", setup: "示例：轿车 · 正常空间 · 右侧柱旁车位", steps: [
      { title: "找到倒车起点", action: "沿通道驶过车位，留出转弯空间后停稳。", look: "先确认柱子、邻车和通道位置。", why: "柱子占用车位边缘附近的空间。" },
      { title: "向右倒入", action: "方向盘向右打满，缓慢倒车。", look: "重点观察靠柱侧后轮、车身和后视镜，同时留意另一侧车头。", why: "后轮靠近库角时，车头仍会向外摆。" },
      { title: "回正并停稳", action: "车身接近平行时回正，缓慢倒入并停稳。", look: "确认柱子、左右标线和车尾空间。", why: "本车碰撞按车身矩形近似，后视镜突出部分需要额外留意。" }] },
  },
  en: {
    parallel: { title: "Parallel parking", subtitle: "Align beside the front car → watch the rear car → countersteer → adjust", setup: "Example: sedan · bay on the right", steps: [
      {title:"Find the starting position",action:"Drive slowly beside the front car and stop with your right mirror near its B-pillar.",look:"Check your right mirror against the pillar between the front car's front and rear doors, while keeping a side gap.",why:"Too far forward risks trapping the front; too far back brings the rear close to the other car too soon."},
      {title:"Turn right and reverse",action:"Turn fully right and reverse. Stop when the rear enters the space and the left rear wheel approaches the outer line.",look:"Look for the rear car in the left mirror. Use the overhead view to check the wheel against the line.",why:"The rear car and wheel help judge entry while leaving room for the front to clear the other car."},
      {title:"Turn left to bring in the front",action:"Stop, turn fully left and reverse until nearly parallel or close to the rear car.",look:"Watch the left rear wheel enter the bay; check the front car, rear car and curb.",why:"The rear wheel continues into the bay as countersteering brings in the front."},
      {title:"Turn right and move forward",action:"Stop, turn fully right and move forward a little; stop before the front car gets too close.",look:"Watch your front corner and the front car.",why:"The front moves inward and the rear gains room for the next reverse."},
      {title:"Turn left and finish",action:"Stop, turn fully left and reverse slowly. Center the wheel when parallel and stop.",look:"Check alignment with the curb and clearance at both ends.",why:"Make further small adjustments if needed."}] },
    angled: {title:"Angled parking",setup:"Example: sedan · normal space · reverse into an angled bay",steps:[
      {title:"Find the starting position",action:"Drive past the bay and stop with room to turn.",look:"Check the aisle, bay angle and neighboring cars.",why:"Leave room for the front to swing."},
      {title:"Reverse into the bay",action:"Turn right about 1.1 wheel turns and reverse slowly.",look:"Watch the rear wheels, neighbors and front corners.",why:"Adjust the turn for different cars and starting positions."},
      {title:"Center and stop",action:"Center the wheel when parallel to the lines and stop.",look:"Check the lines on both sides and the rear clearance.",why:"Move forward to correct uneven clearance."}] },
    garage: {title:"Parking by a pillar",setup:"Example: sedan · normal space · pillar-side bay",steps:[
      {title:"Find the starting position",action:"Drive past the bay and stop with room to turn.",look:"Locate the pillar, neighbors and aisle.",why:"The pillar takes space near the bay edge."},
      {title:"Reverse toward the bay",action:"Turn fully right and reverse slowly.",look:"Watch the pillar-side rear wheel, body and mirror, plus the opposite front corner.",why:"The front swings as the rear approaches the bay."},
      {title:"Center and stop",action:"Center when parallel and reverse to a stop.",look:"Check the pillar, both bay lines and the rear.",why:"Allow extra room for projecting mirrors."}] },
  },
} as const;

export function lessonSteps(scene: SceneId, space: SpaceCondition, lang: "zh" | "en", variant: ParallelVariant = "standard") {
  if (scene === "parallel" && space === "normal" && variant === "claim") return lang === "zh" ? [
    { title: "驾驶位靠近后车车头", action: "沿车位外侧慢行，驾驶位与后车车头大致齐平时停下。", look: "右侧留出约 0.6 个车宽，同时看清前车、后车与车位入口。", why: "从车位后方起步，为向前摆入留出空间。" },
    { title: "向右打满，向前摆入", action: "向右打满，缓慢前进，让车头先转向空车位。", look: "留意左侧 A 柱附近与车位外侧线的位置，并观察前车尾角；到示例转向点停稳。", why: "先把车头摆进空位，再反打，让车尾朝向车位。" },
    { title: "向左打满，继续前进", action: "向左打满继续缓慢前进，车头向道路侧摆出；到示例位置停稳。", look: "左镜观察后车车头，交替确认前车尾角和车头外摆空间。", why: "此时车尾朝向车位，为下一步直线倒车留出通道。" },
    { title: "回正，斜向倒入", action: "停稳回正方向盘，缓慢倒车，让车尾继续进入车位。", look: "右镜观察车身与路缘的间距，同时留意后车；到示例反打点停稳。", why: "门把手与路缘的位置可作观察参考，具体看点会随座位和镜面角度变化。" },
    { title: "向左打满，收进车头", action: "向左打满继续倒车，车身与路缘平行后回正停稳。", look: "交替查看前后车间距，以及右侧车身与路缘的距离。", why: "前后间距不均时，再回正小幅挪动。本示例停在车位中央。" },
  ] : [
    { title: "Align the seat with the rear car", action: "Drive beside the bay and stop with your seat roughly level with the rear car's front.", look: "Leave about 0.6 car widths beside it; locate both cars and the bay entrance.", why: "Start behind the bay to leave room for a forward entry." },
    { title: "Turn right and enter forward", action: "Turn fully right and creep forward toward the empty bay.", look: "Watch the left A-pillar area against the outer bay line and the front car's rear corner. Stop at the example turn point.", why: "Bring the nose into the space before countersteering." },
    { title: "Turn left and continue forward", action: "Turn fully left and move forward, swinging the nose toward the road. Stop at the example position.", look: "Check the rear car in the left mirror, the front car corner and the space outside.", why: "The rear now points toward the bay for straight reversing." },
    { title: "Straighten and reverse diagonally", action: "Stop, center the wheel and reverse slowly into the bay.", look: "Watch the right-side clearance to the curb and the rear car. Stop at the example turn point.", why: "Door-handle and curb alignment depends on your seat and mirror settings." },
    { title: "Turn left and bring in the front", action: "Turn fully left and reverse. Center the wheel and stop when parallel to the curb.", look: "Check both end gaps and the right-side clearance.", why: "Adjust with small straight moves if needed; this example ends in the middle." },
  ];
  if (space !== "restricted") return scene === "training" ? copy[lang].steps : sceneSteps[lang][scene].steps;
  if (scene === "training") return lang === "zh" ? [
    { title: "靠通道左侧停车", action: "沿通道驶过目标车位，让车尾超过车位远侧边线一小段后停稳。", look: "对面车排更近，留意车头与邻车之间的空间。", why: "受限通道需要提前留出转弯位置。" },
    { title: "向右打满，倒入车位", action: "向右打满，慢慢倒。车身快与白线平行时停下。", look: "右镜看后轮能否绕过库角。再看左前角离对面的车还有多远。", why: "通道窄，车头往左甩时更容易碰到对面的车。" },
    { title: "回正，直线倒入", action: "回正方向盘，直着倒进车位。车头进线后停下，车尾别碰到底线。", look: "交替观察左右车身与侧线的间距，以及车尾剩余空间。", why: "两侧距离不合适时停下，先前移调整，再继续倒入。" },
  ] : [
    { title: "Find a wider starting position", action: "Drive past the bay and stop with your rear just beyond its far boundary.", look: "Check the opposing row and the front corners.", why: "The narrow aisle leaves less turning room." },
    { title: "Turn fully right and reverse", action: "Reverse slowly with full right lock. Stop when nearly parallel to the bay's side lines.", look: "Check the right rear wheel in the right mirror. Then look left to check the front corner against the opposite row.", why: "The narrow aisle leaves less room for the nose to swing. Watch both ends." },
    { title: "Straighten and park", action: "Center the wheel and reverse slowly. Stop inside the bay with clearance behind.", look: "Check both side gaps and the remaining room behind.", why: "If clearance is uneven, stop and move forward to adjust before reversing again." },
  ];
  const base = sceneSteps[lang].parallel.steps;
  if (lang === "zh") return [base[0], base[1], base[2], base[3],
    { title: "向左打满，再倒一点", action: "停稳后向左打满，缓慢倒车；接近后车时停下。", look: "交替观察后车、路缘和前车尾角。", why: "车位较短，前后挪动时每次只留出一小段空间。" },
    { title: "向右打满，再前移", action: "停稳后向右打满，向前小幅挪动；接近前车时停下。", look: "观察前车尾部和本车车头。", why: "再给后方留出一点空间，继续摆正车身。" },
    { title: "向左打满，倒直车身", action: "停稳后向左打满，缓慢倒车；车身接近平行后停下。", look: "留意后车距离，车身摆直后还需向前调整位置。", why: "这一步先摆正车身，下一步再留匀前后间距。" },
    { title: "回正前移，留匀间距", action: "回正方向盘，缓慢向前挪一点，前后间距接近均匀后停稳。", look: "交替确认前车、后车和路缘，示例前移约 0.4 米。", why: "停在车位中间，为自己和前后车辆留出进出空间。" }];
  return [base[0], base[1], base[2], base[3],
    { title: "Turn left and reverse again", action: "Stop, turn fully left and reverse slowly; stop before the rear car gets too close.", look: "Check the rear car, curb and front corner.", why: "In a short space, each move creates a little room for the next." },
    { title: "Turn right and move forward again", action: "Stop, turn fully right and move forward a little; stop before the front car gets too close.", look: "Watch the front corner and front car.", why: "Make room behind the car and continue aligning it." },
    { title: "Turn left and align the car", action: "Stop, turn fully left and reverse slowly; stop when nearly parallel.", look: "Check the rear car. A final forward adjustment follows.", why: "Align first, then balance the clearance at both ends." },
    { title: "Straighten and move to the middle", action: "Center the wheel and move forward slowly. Stop with similar clearance at both ends.", look: "Check both cars and the curb. This example moves forward about 0.4 m.", why: "Leave room for you and neighboring drivers to get out." }];
}

export function playbackOptions(zh: boolean) {
  return `<select class="lesson-mode" aria-label="${zh ? "播放范围" : "Playback mode"}">
    <option value="route">${zh ? "连续播放" : "Continue"}</option>
    <option value="step">${zh ? "只看这步" : "This step"}</option>
    <option value="repeat">${zh ? "循环这步" : "Loop step"}</option>
  </select><select class="lesson-rate" aria-label="${zh ? "播放速度" : "Playback speed"}">
    <option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1" selected>1×</option>
  </select>`;
}

export function bindPlaybackOptions(root: HTMLElement, cursor: LessonCursor) {
  const mode = root.querySelector<HTMLSelectElement>(".lesson-mode")!;
  const rate = root.querySelector<HTMLSelectElement>(".lesson-rate")!;
  mode.value = cursor.mode;
  rate.value = String(cursor.rate);
  mode.onchange = () => { cursor.mode = mode.value as PlaybackMode; mode.blur(); };
  rate.onchange = () => { cursor.rate = Number(rate.value); rate.blur(); };
}

export class ParkingLessonUI {
  private dialog: HTMLDialogElement;
  private lesson: ParkingLesson;
  private cursor = lessonCursor();
  private get step() { return this.cursor.step; }
  private get progress() { return this.cursor.progress; }
  private get playing() { return this.cursor.playing; }
  get playback() { return { ...this.cursor }; }
  private single = false;
  private level = createTrainingScene("training", "normal");
  private wide = false;
  get singleStep() { return this.single; }
  private lastTime = 0;
  private frame = 0;
  private needsReset = false;
  private selectedScene: SceneId = "training";
  private space: SpaceCondition = "normal";
  private variant: ParallelVariant = "standard";
  private onStart: () => void;
  private onDemo: () => void;
  private onClose: () => void;

  constructor(onStart: () => void, onDemo: () => void, onClose: () => void) {
    this.onStart = onStart;
    this.onDemo = onDemo;
    this.onClose = onClose;
    this.lesson = sceneLesson("training");
    this.dialog = document.createElement("dialog");
    this.dialog.className = "lesson-dialog";
    this.dialog.setAttribute("aria-labelledby", "lesson-title");
    document.body.append(this.dialog);
    this.dialog.addEventListener("close", () => { this.stop(); this.onClose(); });
  }

  get open() { return this.dialog.open; }
  get selectedSpace() { return this.space; }
  get scene() { return this.selectedScene; }
  get selectedVariant() { return this.variant; }
  close() { if (this.dialog.open) this.dialog.close(); }

  show(canPractice: boolean, needsReset: boolean, scene: SceneId = "training", space: SpaceCondition = this.space, resume?: LessonCursor, variant = this.variant) {
    this.selectedScene = scene;
    this.space = space;
    this.variant = scene === "parallel" && space === "normal" ? variant : "standard";
    this.lesson = sceneLesson(scene, space, this.variant);
    this.needsReset = needsReset;
    this.stop();
    this.cursor = resume ? { ...resume, playing: false, pauseFor: 0 } : lessonCursor();
    this.single = false;
    const zh = getLang() === "zh";
    const base = copy[getLang()];
    const extra = scene === "training" ? null : sceneSteps[getLang()][scene];
    const t = { ...base, ...extra, ...(this.variant === "claim" ? {
      title: getLang() === "zh" ? "侧方停车 · 抢位版（先前进）" : "Parallel parking · Forward entry",
      subtitle: getLang() === "zh" ? "向前摆入 → 反打找角度 → 回正倒车 → 收进车头" : "Enter forward → countersteer → reverse straight → align",
    } : {}), unavailable: getLang() === "zh" ? "切换到此场景后可开始演示和跟练。" : "Select this scene to start the demo or guided practice." };
    const available = canPractice;
    const level = this.level = createTrainingScene(scene, space);
    this.wide = false;
    const ref = reverseBayReferences(this.lesson, CARS[0], level.zone);
    const widths = (ref.lateralGap / CARS[0].width).toFixed(1), lengths = (ref.passedDistance / CARS[0].length).toFixed(1);
    const label = (template: string) => template.replace("{widths}", widths).replace("{lengths}", lengths);
    const turn = this.lesson.segments[0].points.at(-1)!;
    const parallelGap = ((level.zone.z - turn.z - CARS[0].width) / CARS[0].width).toFixed(1);
    const referenceText = this.variant === "claim" ? (getLang() === "zh" ? `示例停点：驾驶位与后车车头大致齐平，侧距约 ${parallelGap} 个车宽。` : `Example start: seat level with the rear car's front, about ${parallelGap} car widths apart. Adjust to the actual clearance.`) : scene === "parallel" ? (getLang() === "zh" ? `图中两车之间约留了 ${parallelGap} 个车宽。` : `Example stop: about ${parallelGap} car widths beside the front car, with your right mirror near its B-pillar. Adjust for your car, seat and available space.`) : label(t.reference);
    const bays = level.bays.map(bay => `<rect x="${-bay.width / 2}" y="${-bay.length / 2}" width="${bay.width}" height="${bay.length}" transform="translate(${bay.x} ${-bay.z}) rotate(${bay.rotation * 180 / Math.PI})" class="lesson-bay"/>`).join("");
    const cars = level.obstacles.filter(o => o.kind === "car").map(car => `<rect x="${-car.width / 2}" y="${-car.length / 2}" width="${car.width}" height="${car.length}" rx=".28" transform="translate(${car.x} ${-car.z}) rotate(${(car.rotation ?? 0) * 180 / Math.PI})" class="lesson-neighbor"/>`).join("");
    const paths = this.lesson.segments.map(segment => `<polyline class="lesson-path ${segment.points[0].gear > 0 ? "lesson-path-forward" : ""}" points="${segment.points.map(p => `${p.x},${-p.z}`).join(" ")}"/>`).join("");
    const wheels = wheelLayout(CARS[0]);
    const highlightedSide = scene === "training" ? -1 : 1;
    const rearWheelPaths = this.lesson.segments.map((segment, i) => {
      const points = segment.points.map(p => {
        const x = p.x + Math.cos(p.heading) * highlightedSide * wheels.track / 2 - Math.sin(p.heading) * CARS[0].wheelbase / 2;
        const z = p.z - Math.sin(p.heading) * highlightedSide * wheels.track / 2 - Math.cos(p.heading) * CARS[0].wheelbase / 2;
        return `${x},${-z}`;
      }).join(" ");
      return `<polyline class="lesson-wheel-path" data-step="${i}" points="${points}"/>`;
    }).join("");
    const wheelIcons = [-1, 1].flatMap(side => [-1, 1].map(axle => axle === 1
      ? `<rect class="lesson-wheel lesson-wheel-front" data-side="${side}" x="${-wheels.wheelWidth / 2}" y="${-wheels.radius}" width="${wheels.wheelWidth}" height="${wheels.radius * 2}" rx=".07"/>`
      : `<rect class="lesson-wheel ${side === highlightedSide ? "lesson-wheel-highlighted" : ""}" x="${side * wheels.track / 2 - wheels.wheelWidth / 2}" y="${CARS[0].wheelbase / 2 - wheels.radius}" width="${wheels.wheelWidth}" height="${wheels.radius * 2}" rx=".07"/>`)).join("");
    const neighborLabels = scene === "parallel" ? [1, -1].map(sign => {
      const neighbor = level.obstacles.filter(o => o.kind === "car" && o.x * sign > 0).sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0];
      return `<text class="lesson-neighbor-label" transform="translate(${neighbor.x} ${-neighbor.z}) scale(-1 1)" text-anchor="middle">${getLang() === "zh" ? (sign > 0 ? "前车" : "后车") : (sign > 0 ? "FRONT" : "REAR")}</text>`;
    }).join("") : "";
    const gapSide = this.variant === "claim" ? 1 : -1;
    const gapEdge = turn.x + gapSide * CARS[0].length / 2;
    const gapX = gapEdge + gapSide * .55;
    const carSide = turn.z + CARS[0].width / 2, neighborSide = level.zone.z - CARS[0].width / 2;
    const measurement = scene === "parallel" ? `<g class="lesson-measures lesson-side-gap">
      <path class="lesson-measure-extension" d="M ${gapEdge} ${-carSide} H ${gapX} M ${gapEdge} ${-neighborSide} H ${gapX}"/>
      <path d="M ${gapX} ${-carSide} V ${-neighborSide} M ${gapX-.18} ${-carSide} H ${gapX+.18} M ${gapX-.18} ${-neighborSide} H ${gapX+.18}"/>
      ${mapLabel(gapX+gapSide*3.1, -(carSide+neighborSide)/2+.22, getLang() === "zh" ? `约 ${parallelGap} 个车宽` : `≈ ${parallelGap} car widths`)}</g>` : scene !== "training" ? "" : `<g class="lesson-measures">
      <path class="lesson-measure-extension" d="M ${ref.farSide} ${-ref.bayEntrance} V 1.55 M ${ref.carRear} ${-turn.z+CARS[0].width/2} V 1.55"/>
      <path d="M ${ref.turn.x} ${-ref.carSide} V ${-ref.bayEntrance} M ${ref.turn.x-.18} ${-ref.carSide} H ${ref.turn.x+.18} M ${ref.turn.x-.18} ${-ref.bayEntrance} H ${ref.turn.x+.18} M ${ref.farSide} 1.55 H ${ref.carRear} M ${ref.farSide} 1.37 V 1.73 M ${ref.carRear} 1.37 V 1.73"/>
      ${mapLabel(ref.turn.x, -(ref.carSide+ref.bayEntrance)/2, label(t.sideGap))}${mapLabel((ref.farSide+ref.carRear)/2, 2.7, label(t.passed))}</g>`;
    this.dialog.innerHTML = `<header class="lesson-header"><div><h2 id="lesson-title">${t.eyebrow}</h2></div><button class="lesson-close" type="button" aria-label="${t.close}">×</button></header>
      <div class="lesson-steps" role="group" aria-label="${zh ? "选择动作" : "Choose a step"}"></div>
      <div class="lesson-content"><div class="lesson-visual"><div class="lesson-visual-title">${t.setup} · ${space === "restricted" ? (getLang() === "zh" ? "受限空间" : "restricted space") : (getLang() === "zh" ? "正常空间" : "normal space")}</div>
      <svg class="lesson-map" viewBox="${scene === "parallel" ? "-12 -9.5 24 16" : "-12 -11 24 20"}" role="img" aria-label="${t.title}"><rect x="-12" y="-12" width="24" height="22" fill="#283a3a"/><g transform="scale(${LESSON_MAP_X_SCALE} 1)">${bays}<rect x="${-level.zone.width/2}" y="${-level.zone.length/2}" width="${level.zone.width}" height="${level.zone.length}" transform="translate(${level.zone.x} ${-level.zone.z}) rotate(${level.zone.rotation * 180 / Math.PI})" class="lesson-target"/>${cars}${neighborLabels}${level.obstacles.filter(o => o.kind === "pillar" || o.kind === "curb" || o.kind === "wall").map(o => `<rect x="${-o.width/2}" y="${-o.length/2}" width="${o.width}" height="${o.length}" transform="translate(${o.x} ${-o.z}) rotate(${(o.rotation ?? 0) * 180 / Math.PI})" fill="${o.kind === "pillar" ? "#ffcd6c" : "#8d9b91"}"/>`).join("")}${paths}${rearWheelPaths}${measurement}<polyline class="lesson-swing"/><rect class="lesson-end" x="-.9" y="-2.325" width="1.8" height="4.65" rx=".35"/><circle class="lesson-marker" r=".38"/><g class="lesson-car"><rect x="-.9" y="-2.325" width="1.8" height="4.65" rx=".35"/><rect x="-.65" y="-.6" width="1.3" height="2.15" rx=".2" class="lesson-window"/><path d="M-.35 -1.7 L0 -2.05 L.35 -1.7" class="lesson-nose"/>${wheelIcons}</g></g></svg>
      <div class="lesson-legend"></div><div class="lesson-timeline"><button class="lesson-play" type="button"></button><input class="lesson-progress" type="range" min="0" max="1000" value="0" aria-label="${t.progress}"/>${playbackOptions(zh)}</div></div>
      <section class="lesson-instructions"><div class="lesson-counter"></div><h3 class="lesson-step-title"></h3><p class="lesson-action"></p><p class="lesson-reference">${referenceText}</p><div class="lesson-detail"><b>${t.look}</b><p class="lesson-look"></p></div><div class="lesson-detail"><b>${t.why}</b><p class="lesson-why"></p></div><div class="lesson-nav"><button class="lesson-prev" type="button">← ${t.prev}</button><button class="lesson-next" type="button">${t.next} →</button></div></section></div>
      <footer class="lesson-footer"><div><div class="lesson-footer-buttons"><button class="lesson-demo" type="button" ${available ? "" : "disabled"}>▶ ${zh ? "从这里看 3D 演示" : "View in 3D"}</button>
      <button class="lesson-start" type="button" ${available ? "" : "disabled"}>${zh ? "只练这一步" : "Practice this step"}</button>
      <button class="lesson-full" type="button" ${available ? "" : "disabled"}>${zh ? "从头跟练" : "Practice full route"}</button></div>${available ? "" : `<p>${t.unavailable}</p>`}</div><div class="lesson-confirm" hidden><span>${t.reset}</span><button class="lesson-cancel" type="button">${t.cancel}</button><button class="lesson-confirm-start" type="button">${t.confirm}</button></div></footer>`;
    const notes = document.createElementNS("http://www.w3.org/2000/svg", "g");
    notes.classList.add("lesson-map-notes");
    this.dialog.querySelector(".lesson-car")!.parentElement!.append(notes);
    const motion = document.createElement("span");
    motion.className = "lesson-motion";
    const zoom = document.createElement("button");
    zoom.type = "button";
    zoom.className = "lesson-zoom";
    zoom.onclick = () => { this.wide = !this.wide; this.updateMapView(); };
    this.dialog.querySelector(".lesson-visual-title")!.append(motion, zoom);
    this.dialog.querySelector(".lesson-nav")!.insertAdjacentHTML("beforebegin", `
      <div class="lesson-steer">
        <svg aria-hidden="true" viewBox="-28 -28 56 56"><circle r="23" fill="none" stroke="#71918f" stroke-width="5"/>
          <g><path d="M-22 -6L0 0L22 -6M0 0V22" stroke="#a8bfbd" stroke-width="5" fill="none"/>
          <circle r="8" fill="#537473"/><path d="M0 -26V-20" stroke="#73efc4" stroke-width="6"/></g>
        </svg>
        <div><small>${zh ? "方向盘" : "Steering wheel"}</small><b></b></div><span></span>
      </div>`);
    const mirrorZ = cabinGeometry(CARS[0]).aPillarZ - .10;
    this.dialog.querySelector(".lesson-car")!.insertAdjacentHTML("beforeend", [-1, 1].map(side =>
      `<rect class="lesson-map-mirror" x="${side * CARS[0].width * .55 - .055}" y="${-mirrorZ - .125}" width=".11" height=".25" rx=".035"/>`).join(""));
    const find = <T extends Element>(s: string) => this.dialog.querySelector<T>(s)!;
    bindPlaybackOptions(this.dialog, this.cursor);
    const stepList = find<HTMLElement>(".lesson-steps");
    lessonSteps(scene, space, getLang(), this.variant).forEach((item, index) => {
      const button = document.createElement("button");
      button.type = "button";
      const { gear, steer } = this.lesson.segments[index].points[0];
      const drive = gear > 0 ? (zh ? "前进" : "Forward") : (zh ? "倒车" : "Reverse");
      const turn = steer < 0 ? (zh ? "右打" : "Right") : steer > 0 ? (zh ? "左打" : "Left") : (zh ? "直行" : "Straight");
      button.innerHTML = `<b>${index + 1}</b><span>${index === 0 ? (zh ? "找起点" : "Line up") : zh ? (steer === 0 ? "回正" : turn) + drive : drive + " · " + turn}</span>`;
      button.title = item.title;
      button.setAttribute("aria-label", (index + 1) + ". " + item.title);
      button.onclick = () => this.gotoStep(index);
      stepList.append(button);
    });
    find<HTMLButtonElement>(".lesson-close").onclick = () => this.close();
    find<HTMLButtonElement>(".lesson-prev").onclick = () => this.gotoStep(this.step - 1);
    find<HTMLButtonElement>(".lesson-next").onclick = () => this.gotoStep(this.step + 1);
    find<HTMLButtonElement>(".lesson-play").onclick = () => {
      togglePlayback(this.cursor, this.lesson);
      if (!this.playing) this.stop();
      else { this.lastTime = 0; this.frame = requestAnimationFrame(this.tick); }
      this.render();
    };
    find<HTMLInputElement>(".lesson-progress").oninput = event => { this.stop(); this.cursor.progress = Number((event.target as HTMLInputElement).value) / 1000; this.render(); };
    const practice = (single: boolean) => {
      this.stop();
      this.single = single;
      this.render();
      if (this.needsReset) find<HTMLElement>(".lesson-confirm span").textContent = zh
        ? (single ? `车辆将移到第 ${this.step + 1} 步的起点。` : "车辆将回到整条路线的起点。")
        : (single ? `Move the car to the start of step ${this.step + 1}?` : "Move the car to the start of the route?");
      if (this.needsReset) find<HTMLElement>(".lesson-confirm").hidden = false;
      else this.onStart();
    };
    find<HTMLButtonElement>(".lesson-start").onclick = () => practice(true);
    find<HTMLButtonElement>(".lesson-full").onclick = () => practice(false);
    find<HTMLButtonElement>(".lesson-cancel").onclick = () => { find<HTMLElement>(".lesson-confirm").hidden = true; };
    find<HTMLButtonElement>(".lesson-confirm-start").onclick = () => this.onStart();
    find<HTMLButtonElement>(".lesson-demo").onclick = () => this.onDemo();
    this.addPickers(scene, canPractice, needsReset);
    if (!this.dialog.open) this.dialog.showModal();
    this.dialog.scrollTop = 0;
    this.render();
  }

  private addPickers(scene: SceneId, canPractice: boolean, needsReset: boolean) {
    const zh = getLang() === "zh";
    const pickers = document.createElement("div");
    pickers.className = "lesson-pickers";
    const label = document.createElement("label");
    label.className = "lesson-scene-picker";
    label.textContent = zh ? "场景 " : "Scene ";
    const select = document.createElement("select");
    for (const [id, name] of (zh ? [["training", "垂直倒库"], ["parallel", "路边侧方"]] : [["training", "Reverse bay"], ["parallel", "Parallel parking"]])) {
      const option = document.createElement("option"); option.value = id; option.textContent = name; select.append(option);
    }
    select.value = scene;
    select.onchange = () => { this.stop(); this.show(canPractice, needsReset, select.value as SceneId); };
    label.append(select);
    const spaceLabel = document.createElement("label");
    spaceLabel.className = "lesson-scene-picker";
    spaceLabel.textContent = zh ? "空间条件 " : "Space ";
    const spaceSelect = document.createElement("select");
    for (const [id, name] of (zh ? [["normal", "正常空间"], ["restricted", "受限空间"]] : [["normal", "Normal space"], ["restricted", "Restricted space"]])) {
      const option = document.createElement("option"); option.value = id; option.textContent = name; spaceSelect.append(option);
    }
    spaceSelect.value = this.space;
    spaceSelect.onchange = () => { this.stop(); this.show(canPractice, needsReset, scene, spaceSelect.value as SpaceCondition); };
    spaceLabel.append(spaceSelect);
    pickers.append(label, spaceLabel);
    if (scene === "parallel" && this.space === "normal") {
      const toggleLabel = document.createElement("label");
      toggleLabel.className = "lesson-variant-toggle";
      const toggle = document.createElement("input");
      toggle.type = "checkbox";
      toggle.setAttribute("role", "switch");
      toggle.checked = this.variant === "claim";
      toggleLabel.append(toggle, zh ? "抢位版" : "Forward entry");
      toggle.onchange = () => {
        this.stop(); this.variant = toggle.checked ? "claim" : "standard";
        this.show(canPractice, needsReset, scene, this.space);
      };
      pickers.append(toggleLabel);
    }
    this.dialog.querySelector(".lesson-close")!.before(pickers);
  }

  private gotoStep(step: number) {
    this.stop();
    this.cursor.step = Math.max(0, Math.min(this.lesson.segments.length - 1, step));
    this.cursor.progress = 0;
    this.render();
  }
  private updateMapView() {
    const parallel = this.selectedScene === "parallel";
    const full = parallel ? "-12 -9.5 24 16" : "-12 -11 24 20";
    const close = parallel
      ? (this.step >= 3 && this.variant !== "claim" ? "-9 -7 18 10" : "-12 -9 24 14")
      : (this.step === 2 ? "-9 -9.6 18 12" : "-12 -7.4 24 13");
    this.dialog.querySelector(".lesson-map")!.setAttribute("viewBox", this.wide ? full : close);
    const button = this.dialog.querySelector<HTMLButtonElement>(".lesson-zoom")!;
    button.textContent = this.wide ? (getLang() === "zh" ? "放大" : "Zoom in") : (getLang() === "zh" ? "全景" : "Zoom out");
  }
  private stop() { this.cursor.playing = false; this.cursor.pauseFor = 0; cancelAnimationFrame(this.frame); this.lastTime = 0; }
  private tick = (time: number) => {
    if (!this.playing) return;
    if (this.lastTime) advancePlayback(this.cursor, this.lesson, Math.min((time - this.lastTime) / 1000, .1));
    this.lastTime = time;
    this.render();
    if (this.playing) this.frame = requestAnimationFrame(this.tick);
  };

  private render() {
    const base = copy[getLang()];
    const t = this.selectedScene === "training" ? base : { ...base, ...sceneSteps[getLang()][this.selectedScene] };
    const item = lessonSteps(this.selectedScene, this.space, getLang(), this.variant)[this.step], segment = this.lesson.segments[this.step];
    const find = <T extends Element>(s: string) => this.dialog.querySelector<T>(s)!;
    const counter = find<HTMLElement>(".lesson-counter");
    if (counter.dataset.step !== String(this.step)) {
      counter.dataset.step = String(this.step);
      this.updateMapView();
      find<HTMLElement>(".lesson-confirm").hidden = true;
      const end = segment.points.at(-1)!;
      find<SVGElement>(".lesson-end").setAttribute("transform", `translate(${end.x} ${-end.z}) rotate(${end.heading * 180 / Math.PI})`);
      const side = -Math.sign(segment.points[0].steer);
      const car = CARS[0];
      const swing = side ? segment.points.map(p => {
        const x = p.x + Math.cos(p.heading) * side * car.width / 2 + Math.sin(p.heading) * car.length / 2;
        const z = p.z - Math.sin(p.heading) * side * car.width / 2 + Math.cos(p.heading) * car.length / 2;
        return `${x},${-z}`;
      }).join(" ") : "";
      find<SVGElement>(".lesson-swing").setAttribute("points", swing);
      const zh = getLang() === "zh";
      const wheel = this.selectedScene === "training" ? (zh ? "右后轮" : "Right rear") : (zh ? "左后轮" : "Left rear");
      find<HTMLElement>(".lesson-legend").innerHTML =
        `<span class="key-end">${zh ? "停车位置" : "Stop position"}</span>`
        + (this.step ? `<span class="key-wheel">${wheel}</span>` : "")
        + (side ? `<span class="key-front">${zh ? "车头外侧轨迹" : "Outer front corner"}</span>` : "");
      counter.textContent = getLang() === "zh" ? `第 ${this.step + 1} 步，共 ${this.lesson.segments.length} 步` : `Step ${this.step + 1} of ${this.lesson.segments.length}`;
      this.dialog.querySelectorAll(".lesson-steps button").forEach((button, index) => {
        if (index === this.step) button.setAttribute("aria-current", "step");
        else button.removeAttribute("aria-current");
      });
      find<HTMLElement>(".lesson-step-title").textContent = item.title;
      find<HTMLElement>(".lesson-action").textContent = item.action;
      find<HTMLElement>(".lesson-reference").hidden = this.step !== 0;
      const measures = this.dialog.querySelector<SVGElement>(".lesson-measures"); if (measures) measures.style.display = this.step === 0 ? "" : "none";
      find<HTMLElement>(".lesson-look").textContent = item.look;
      find<HTMLElement>(".lesson-why").textContent = item.why;
    }
    const zh = getLang() === "zh", control = segment.points[0];
    const finished = this.step === this.lesson.segments.length - 1 && this.progress >= 1;
    const motion = find<HTMLElement>(".lesson-motion");
    motion.classList.toggle("is-reverse", control.gear < 0);
    const fullLock = Math.abs(control.steer) >= CARS[0].maxSteer * Math.PI / 180 - .001;
    motion.textContent = `${control.gear > 0 ? (zh ? "前进" : "Forward") : (zh ? "倒车" : "Reverse")} · ${Math.abs(control.steer) < .001 ? (zh ? "回正" : "Straight") : control.steer < 0 ? (zh ? (fullLock ? "右打满" : "右转") : (fullLock ? "Full right" : "Right")) : (zh ? (fullLock ? "左打满" : "左转") : (fullLock ? "Full left" : "Left"))}`;
    if (finished) motion.textContent = zh ? "停稳 · 回正" : "Parked · Straight";
    find<HTMLButtonElement>(".lesson-prev").disabled = this.step === 0;
    find<HTMLButtonElement>(".lesson-next").disabled = this.step === this.lesson.segments.length - 1;
    const continues = this.cursor.mode === "route" && this.step < this.lesson.segments.length - 1;
    find<HTMLButtonElement>(".lesson-play").textContent = this.playing ? `Ⅱ ${t.pause}`
      : this.progress < 1 ? `▶ ${t.play}` : continues ? (zh ? "▶ 继续" : "▶ Continue") : `↻ ${t.replay}`;
    find<HTMLInputElement>(".lesson-progress").value = String(Math.round(this.progress * 1000));
    const p = sampleLesson(segment, this.progress), target = segment.points[segment.points.length - 1];
    if (finished) p.steer = 0;
    const gauge = find<HTMLElement>(".lesson-steer");
    const degrees = -p.steer / (CARS[0].maxSteer * Math.PI / 180) * MAX_WHEEL_DEGREES;
    const code = degrees + "/" + p.gear + "/" + finished;
    if (gauge.dataset.position !== code) {
      gauge.dataset.position = code;
      find<SVGElement>(".lesson-steer g").setAttribute("transform", `rotate(${degrees})`);
      const direction = degrees > 0 ? (zh ? "向右" : "Right") : (zh ? "向左" : "Left");
      find<HTMLElement>(".lesson-steer b").textContent = !degrees ? (zh ? "回正" : "Centered")
        : direction + " " + (Math.abs(degrees) / 360).toFixed(1) + (zh ? " 圈" : " turns");
      find<HTMLElement>(".lesson-steer span").textContent = finished ? (zh ? "停稳" : "Parked")
        : p.gear === 1 ? (zh ? "D 前进" : "D Drive") : (zh ? "R 倒车" : "R Reverse");
    }
    find<SVGElement>(".lesson-map").classList.toggle("is-setup", this.step === 0);
    find<SVGElement>(".lesson-car").setAttribute("transform", `translate(${p.x} ${-p.z}) rotate(${p.heading * 180 / Math.PI})`);
    const layout = wheelLayout(CARS[0]);
    this.dialog.querySelectorAll<SVGElement>(".lesson-wheel-front").forEach(wheel => {
      const lateral = Number(wheel.dataset.side) * layout.track / 2;
      const angle = wheelSteerAngle(p.steer, CARS[0].wheelbase, lateral) * 180 / Math.PI;
      wheel.setAttribute("transform", `translate(${lateral} ${-layout.frontZ}) rotate(${angle})`);
    });
    const marker = find<SVGElement>(".lesson-marker"); marker.setAttribute("cx", String(target.x)); marker.setAttribute("cy", String(-target.z));
    this.dialog.querySelectorAll<SVGElement>(".lesson-path").forEach((path, i) => path.classList.toggle("current", i === this.step));
    this.dialog.querySelectorAll<SVGElement>(".lesson-wheel-path").forEach(path => path.classList.toggle("current", Number(path.dataset.step) === this.step));
    this.renderMapNotes();
  }

  private renderMapNotes() {
    const notes = this.dialog.querySelector<SVGElement>(".lesson-map-notes")!;
    // Observation anchors follow the car; captions stay in reserved open areas.
    const zh = getLang() === "zh", scene = this.selectedScene;
    const level = this.level, car = CARS[0], layout = wheelLayout(car);
    const segment = this.lesson.segments[this.step], end = segment.points.at(-1)!;
    const current = sampleLesson(segment, this.progress);
    const text = mapLabel;
    const point = (pose: typeof end, side: number, front = false) => ({
      x: pose.x + Math.cos(pose.heading) * side * layout.track / 2 + Math.sin(pose.heading) * (front ? 1 : -1) * car.wheelbase / 2,
      y: -pose.z + Math.sin(pose.heading) * side * layout.track / 2 - Math.cos(pose.heading) * (front ? 1 : -1) * car.wheelbase / 2,
    });
    const callout = (p: { x: number; y: number }, x: number, y: number, label: string) => {
      const layout = mapLabelLayout(x, label);
      const edgeY = y < p.y ? y + (layout.lines.length - 1) * 1.05 + .35 : y - .75;
      return `<path d="M ${p.x} ${p.y} L ${layout.x} ${edgeY}"/><circle cx="${p.x}" cy="${p.y}" r=".15"/>${text(x, y, label)}`;
    };
    let content = this.step === 0 ? text(level.zone.x, -level.zone.z + .25, zh ? "目标" : "BAY", "lesson-target-label")
      : "";
    if (scene === "training") {
      const entry = level.zone.z - level.zone.length / 2;
      if (this.step === 1) {
        const corner = { x: level.zone.x + level.zone.width / 2, y: -entry };
        content += callout(point(current, -1), level.zone.x - 5.8, -entry + 2.1, zh ? "本车右后轮" : "Right rear wheel");
        content += callout(corner, level.zone.x + 8.3, -entry + 1.4, zh ? "库角" : "Bay corner");
      } else if (this.step === 2) {
        for (const side of [-1, 1]) {
          const edge = level.zone.x + side * level.zone.width / 2;
          const body = current.x + side * car.width / 2;
          content += `<path class="lesson-clearance" d="M ${body} ${-current.z} H ${edge}"/>`;
          content += callout({ x: (body + edge) / 2, y: -current.z },
            level.zone.x + side * 4.6, -entry + 2.8, zh ? (side < 0 ? "左侧间距" : "右侧间距") : (side < 0 ? "Left clearance" : "Right clearance"));
        }
      }
    } else if (scene === "parallel") {
      const neighborAt = (sign: number) => level.obstacles.filter(o => o.kind === "car" && o.x * sign > 0)
        .sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0];
      const frontCar = neighborAt(1), rearCar = neighborAt(-1);
      const outerLine = -level.zone.z + level.zone.width / 2;
      const frontCorner = { x: frontCar.x - frontCar.length / 2, y: -frontCar.z + frontCar.width / 2 };
      // Keep labels in separate open areas of the aisle; leaders never share a caption.
      const clearance = (sign: number) => {
        const neighbor = sign > 0 ? frontCar : rearCar;
        const bodyExtent = Math.abs(Math.sin(current.heading)) * car.length / 2 + Math.abs(Math.cos(current.heading)) * car.width / 2;
        const ownX = current.x + sign * bodyExtent, otherX = neighbor.x - sign * neighbor.length / 2;
        const y = -level.zone.z + level.zone.width / 2 + .45;
        const x = (ownX + otherX) / 2;
        return `<path class="lesson-clearance" d="M ${ownX} ${y} H ${otherX} M ${ownX} ${y-.18} V ${y+.18} M ${otherX} ${y-.18} V ${y+.18}"/>`
          + callout({ x, y }, sign * 4.8, y + 2.6, zh ? (sign > 0 ? "前车间距" : "后车间距") : (sign > 0 ? "Front clearance" : "Rear clearance"));
      };
      if (this.variant === "claim") {
        const cabin = cabinGeometry(car);
        const localPoint = (side: number, z: number) => ({
          x: current.x + Math.cos(current.heading) * side + Math.sin(current.heading) * z,
          y: -current.z + Math.sin(current.heading) * side - Math.cos(current.heading) * z,
        });
        if (this.step === 0) {
          const seat = localPoint(car.width * .19, cabin.eyeZ);
          const rearFront = { x: rearCar.x + rearCar.length / 2, y: -rearCar.z + rearCar.width / 2 };
          content += callout(rearFront, rearFront.x + 1.5, rearFront.y - 4.2,
            zh ? "驾驶位与后车车头大致齐平" : "Seat roughly level with rear car front");
          content += `<path class="lesson-alignment" d="M ${rearFront.x} ${rearFront.y} L ${seat.x} ${seat.y}"/>`;
          content += callout(seat, current.x + 1, -current.z + 3.3, zh ? "本车驾驶位" : "Your driving position");
        } else if (this.step === 1) {
          content += `<path class="lesson-reference-edge" d="M ${-level.zone.length/2} ${outerLine} H ${level.zone.length/2}"/>`;
          content += callout(localPoint(car.width*.4, cabin.aPillarZ), -3, outerLine + 4.6,
            zh ? "左侧 A 柱 · 对照车位线" : "Left A-pillar / bay line");
          content += callout(frontCorner, 5, outerLine + 2, zh ? "留意前车尾角" : "Front car corner");
        } else if (this.step === 2) {
          content += callout({ x: rearCar.x + rearCar.length/2, y: -rearCar.z + rearCar.width/2 }, -4, outerLine - 4.2,
            zh ? "左镜看后车轮廓" : "Rear car in the left mirror");
          content += callout(frontCorner, 5, outerLine + 3, zh ? "留出车头外摆空间" : "Room for the nose to swing");
        } else if (this.step === 3) {
          content += callout(localPoint(-car.width*.55, cabin.aPillarZ-.1), 3.8, outerLine - 4.2,
            zh ? "右镜观察车身与路缘" : "Right mirror: body / curb");
          content += clearance(-1);
        } else {
          content += clearance(1) + clearance(-1);
        }
      } else if (this.step === 0) {
        const cabin = cabinGeometry(car), mirrorZ = cabin.aPillarZ - .10;
        const mirror = {
          x: current.x - Math.cos(current.heading) * car.width * .55 + Math.sin(current.heading) * mirrorZ,
          y: -current.z - Math.sin(current.heading) * car.width * .55 - Math.cos(current.heading) * mirrorZ,
        };
        const heading = frontCar.rotation ?? 0, pillarZ = cabin.bPillarZ * frontCar.length / car.length;
        const pillar = {
          x: frontCar.x + Math.cos(heading) * frontCar.width / 2 + Math.sin(heading) * pillarZ,
          y: -frontCar.z + Math.sin(heading) * frontCar.width / 2 - Math.cos(heading) * pillarZ,
        };
        content += `<g transform="translate(${frontCar.x} ${-frontCar.z}) rotate(${heading * 180 / Math.PI})"><rect class="lesson-map-pillar" x="${-frontCar.width/2}" y="${-pillarZ-.065}" width="${frontCar.width}" height=".13"/></g>`;
        const labelX = Math.min(10, mirror.x + 3);
        content += `<path class="lesson-alignment" d="M ${pillar.x} ${pillar.y} L ${mirror.x} ${mirror.y}"/>`;
        content += `<path class="lesson-label-leader" d="M ${mirror.x} ${mirror.y} H ${labelX-.9}"/>`;
        content += `<circle cx="${mirror.x}" cy="${mirror.y}" r=".15"/>`;
        content += callout(pillar, pillar.x - 3.1, pillar.y - 4.3, zh ? "与前车 B 柱大致齐平" : "Roughly level with front car B-pillar");
        content += text(labelX, mirror.y + .22, zh ? "本车右后视镜" : "Your right mirror", "lesson-part-label");
      } else if (this.step === 1) {
        content += `<path class="lesson-reference-edge" d="M ${-level.zone.length/2} ${outerLine} H ${level.zone.length/2}"/>`;
        content += callout(point(current, 1), 5, outerLine + 4.8, zh ? "左后轮与车位外侧线" : "Left rear wheel / outer bay line");
        content += callout({ x: rearCar.x + rearCar.length/2, y: -rearCar.z + rearCar.width/2 }, -4.8, outerLine + 2, zh ? "左镜看后车轮廓" : "Rear car: check in left mirror");
      } else if (this.step === 2) {
        content += callout(frontCorner, 5, outerLine + 2.5, zh ? "前车尾角 · 留出余量" : "Front car corner · leave room");
        content += callout(point(current, 1), -4.6, outerLine + 4, zh ? "左后轮逐渐进入车位" : "Left rear wheel enters the bay");
      } else if (this.step === this.lesson.segments.length - 1 && segment.points[0].steer === 0) {
        content += clearance(1) + clearance(-1);
      } else {
        const forward = segment.points[0].gear > 0;
        content += clearance(forward ? 1 : -1);
        if (this.step === this.lesson.segments.length - 1) content += clearance(1);
      }
    }
    notes.innerHTML = content;
  }
}
