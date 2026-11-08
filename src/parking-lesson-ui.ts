/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 TK12331 for Drive Practice modifications and additions.
 * Derived from PARK / SHIFT by Andrew Manuilov; see LICENSE and NOTICE. */
import { CARS, createTrainingScene, type SceneId, type SpaceCondition } from "./data";
import { getLang } from "./i18n";
import { LESSON_MAP_X_SCALE, LESSON_PLAYBACK_SPEED, sceneLesson, reverseBayReferences, sampleLesson, type ParkingLesson, type ParallelVariant } from "./parking-lesson";
import { wheelLayout, wheelSteerAngle } from "./vehicle-kinematics";
import { cabinGeometry } from "./driver-view";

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
    reference: "示例停点：车身右侧到库口线约 {widths} 个车宽；车尾超过车位远侧边线约 {lengths} 个车长。根据车型和空间调整。",
    steps: [
      { title: "驶过车位，找起点", action: "沿通道慢行，让车尾超过目标车位远侧边线一小段后停稳。", look: "对照图中的侧距和越线距离，同时留意对面车辆。", why: "起点既要让后轮能绕进库口，也要给车头外摆留空间。" },
      { title: "向右打满，倒入车位", action: "向右打满缓慢倒车，车身接近与车位侧线平行时停稳。", look: "右镜看右后轮与库角的间距，同时检查左前角与对面车辆。", why: "车尾转入时，车头会向左外摆，两端都要留出余量。" },
      { title: "回正倒车，停稳入位", action: "回正方向盘，继续缓慢倒车，车身进入车位且车尾留有余量时停稳。", look: "交替看左右后视镜，确认车身与侧线平行、两侧间距合适。", why: "回正后仍会沿当前方向移动；位置偏了，可以先前移调整再倒入。" },
    ],
    prev: "上一步", next: "下一步", play: "播放演示", pause: "暂停演示", replay: "重新播放", close: "关闭指南",
    look: "看哪里", why: "为什么", practice: "从示例起点跟着练",
    demo: "查看 3D 操作演示", reset: "开始引导会重置当前位置、车速和方向盘。", cancel: "取消", confirm: "重置并开始", progress: "演示进度",
  },
  en: {
    eyebrow: "PARKING GUIDE", title: "Reverse into a bay", subtitle: "Leave side clearance → pass the bay → reverse right → straighten",
    setup: "Example: sedan · bay on the right", legend: "Green: forward   ·   Blue: reverse   ·   Circle: next position",
    sideGap: "≈ {widths} car widths", passed: "Rear past line ≈ {lengths} car lengths",
    reference: "At the example stop, the right side is about {widths} car widths from the bay entrance and the rear is about {lengths} car lengths past its far side. Adjust for your car and the available space.",
    steps: [
      { title: "Pass the bay and find the start", action: "Drive slowly past the bay and stop with the rear a little beyond its far boundary.", look: "Compare the side gap and distance past the line; check the opposing cars.", why: "Leave room both for the rear wheels to enter and the nose to swing." },
      { title: "Turn fully right and reverse", action: "Reverse slowly with full right lock. Stop when nearly parallel to the bay's side lines.", look: "Watch the right rear wheel and bay corner in the right mirror, plus the left front corner and opposing cars.", why: "As the rear enters, the nose swings left. Both ends need clearance." },
      { title: "Straighten and park", action: "Center the wheel and reverse slowly. Stop inside the bay with clearance behind.", look: "Check both mirrors for alignment and clearance along the side lines.", why: "Straight wheels keep the current heading. Move forward to correct an offset before reversing again." },
    ],
    prev: "Previous", next: "Next", play: "Play demo", pause: "Pause demo", replay: "Replay", close: "Close guide",
    look: "WHERE TO LOOK", why: "WHY", practice: "Practice from the example start",
    demo: "Watch 3D demonstration", reset: "Starting guided practice resets your position, speed and steering.", cancel: "Cancel", confirm: "Reset and begin", progress: "Demo progress",
  },
} as const;

export const sceneSteps = {
  zh: {
    parallel: { title: "路边侧方停车", subtitle: "对齐前车 → 左镜看后车 → 反打进车头 → 前后挪正", setup: "示例：轿车 · 右侧路边车位", steps: [
      { title: "靠近前车，找起点", action: "与前车并排慢行；右后视镜接近前车 B 柱时停车。", look: "看右后视镜与前车前后门之间的立柱是否接近对齐，同时保持侧向间距。", why: "停得太靠前，车头容易被前车挡住；太靠后，车尾又容易过早接近后车。" },
      { title: "向右打满，车尾入位", action: "向右打满缓慢倒车；左镜中看清后车车头、左后轮接近车位外侧线时停稳。", look: "此时左后轮仍在线外，车尾已进入车位；车身遮挡时可用俯视小窗对照。", why: "观察后车和后轮，判断车尾是否已转入，同时为车头绕过前车留余量。" },
      { title: "向左打满，带车头入位", action: "停稳后向左打满继续倒车，车身接近平行或接近后车时停下。", look: "看左后轮从线外进入车位，同时检查前车尾角、后车和路缘。", why: "后轮继续倒入，反打带动车头向车位内转。" },
      { title: "向右打满，短距离前移", action: "停稳后向右打满，向前小幅挪动；前方距离不足时停下。", look: "观察前车尾部和本车车头。", why: "车头朝车位内摆，同时给后方重新留出空间。" },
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
      {title:"Turn right and reverse",action:"Turn fully right and reverse slowly. Stop when the rear car is visible in the left mirror and the left rear wheel nears the bay's outer line.",look:"The left rear wheel remains outside as the rear enters the space; use the overhead inset if your car blocks the view.",why:"The rear car and wheel help judge entry while leaving room for the front to clear the other car."},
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
    { title: "向右打满，向前摆入", action: "向右打满，缓慢前进，让车头先转向空车位。", look: "留意左侧 A 柱附近与车位外侧线的位置，并观察前车尾角；到示例转向点停稳。", why: "先把车头摆进空位，再反打，为斜向倒车建立角度。" },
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
    { title: "靠通道另一侧寻找起点", action: "沿通道驶过目标车位，让车尾超过车位远侧边线一小段后停稳。", look: "对面车排更近，留意车头与邻车之间的空间。", why: "受限通道需要提前留出转弯位置。" },
    { title: "向右打满，倒入车位", action: "向右打满缓慢倒车，车身接近与车位侧线平行时停稳。", look: "右镜看右后轮与库角，同时重点检查左前角与对面车辆。", why: "通道较窄，车头外摆余量更小，需要同时照顾车头和车尾。" },
    { title: "回正倒车，停稳入位", action: "回正方向盘，继续缓慢倒车，车身进入车位且车尾留有余量时停稳。", look: "交替观察左右车身与侧线的间距，以及车尾剩余空间。", why: "两侧距离不合适时停下，先前移调整，再继续倒入。" },
  ] : [
    { title: "Find a wider starting position", action: "Drive past the bay and stop with your rear just beyond its far boundary.", look: "Check the opposing row and the front corners.", why: "The narrow aisle leaves less turning room." },
    { title: "Turn fully right and reverse", action: "Reverse slowly with full right lock. Stop when nearly parallel to the bay's side lines.", look: "Check the right rear wheel and bay corner in the right mirror, especially the left front corner near opposing cars.", why: "The narrow aisle leaves less room for the nose to swing. Watch both ends." },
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

export class ParkingLessonUI {
  private dialog: HTMLDialogElement;
  private lesson: ParkingLesson;
  private step = 0;
  private progress = 0;
  private playing = false;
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

  show(canPractice: boolean, needsReset: boolean, scene: SceneId = "training", space: SpaceCondition = this.space) {
    this.selectedScene = scene;
    this.space = space;
    if (scene !== "parallel" || space !== "normal") this.variant = "standard";
    this.lesson = sceneLesson(scene, space, this.variant);
    this.needsReset = needsReset;
    this.step = 0; this.progress = 0; this.playing = false;
    const base = copy[getLang()];
    const extra = scene === "training" ? null : sceneSteps[getLang()][scene];
    const t = { ...base, ...extra, ...(this.variant === "claim" ? {
      title: getLang() === "zh" ? "侧方停车 · 抢位版" : "Parallel parking · Forward entry",
      subtitle: getLang() === "zh" ? "向前摆入 → 反打找角度 → 回正倒车 → 收进车头" : "Enter forward → countersteer → reverse straight → align",
    } : {}), unavailable: getLang() === "zh" ? "切换到此场景后可开始演示和跟练。" : "Select this scene to start the demo or guided practice." };
    const available = canPractice;
    const level = createTrainingScene(scene, space);
    const ref = reverseBayReferences(this.lesson, CARS[0], level.zone);
    const widths = (ref.lateralGap / CARS[0].width).toFixed(1), lengths = (ref.passedDistance / CARS[0].length).toFixed(1);
    const label = (template: string) => template.replace("{widths}", widths).replace("{lengths}", lengths);
    const turn = this.lesson.segments[0].points.at(-1)!;
    const parallelGap = ((level.zone.z - turn.z - CARS[0].width) / CARS[0].width).toFixed(1);
    const referenceText = this.variant === "claim" ? (getLang() === "zh" ? `示例停点：驾驶位与后车车头大致齐平，侧距约 ${parallelGap} 个车宽。沿示例观察转向时机，按实际间距调整。` : `Example start: seat level with the rear car's front, about ${parallelGap} car widths apart. Adjust to the actual clearance.`) : scene === "parallel" ? (getLang() === "zh" ? `示例停点：与前车侧向净距约 ${parallelGap} 个车宽，右后视镜接近前车 B 柱。按车型、座位和实际空间适当调整。` : `Example stop: about ${parallelGap} car widths beside the front car, with your right mirror near its B-pillar. Adjust for your car, seat and available space.`) : label(t.reference);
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
    this.dialog.innerHTML = `<header class="lesson-header"><div><small>${t.eyebrow}</small><h2 id="lesson-title">${t.title}</h2><p>${t.subtitle}</p></div><button class="lesson-close" type="button" aria-label="${t.close}">×</button></header>
      <div class="lesson-content"><div class="lesson-visual"><div class="lesson-visual-title">${t.setup} · ${space === "restricted" ? (getLang() === "zh" ? "受限空间" : "restricted space") : (getLang() === "zh" ? "正常空间" : "normal space")}</div>
      <svg class="lesson-map" viewBox="-12 -12 24 22" role="img" aria-label="${t.title}"><rect x="-12" y="-12" width="24" height="22" fill="#283a3a"/><g transform="scale(${LESSON_MAP_X_SCALE} 1)">${bays}<rect x="${-level.zone.width/2}" y="${-level.zone.length/2}" width="${level.zone.width}" height="${level.zone.length}" transform="translate(${level.zone.x} ${-level.zone.z}) rotate(${level.zone.rotation * 180 / Math.PI})" class="lesson-target"/>${cars}${neighborLabels}${level.obstacles.filter(o => o.kind === "pillar" || o.kind === "curb" || o.kind === "wall").map(o => `<rect x="${-o.width/2}" y="${-o.length/2}" width="${o.width}" height="${o.length}" transform="translate(${o.x} ${-o.z}) rotate(${(o.rotation ?? 0) * 180 / Math.PI})" fill="${o.kind === "pillar" ? "#ffcd6c" : "#8d9b91"}"/>`).join("")}${paths}${rearWheelPaths}${measurement}<circle class="lesson-marker" r=".38"/><g class="lesson-car"><rect x="-.9" y="-2.325" width="1.8" height="4.65" rx=".35"/><rect x="-.65" y="-.6" width="1.3" height="2.15" rx=".2" class="lesson-window"/><path d="M-.35 -1.7 L0 -2.05 L.35 -1.7" class="lesson-nose"/>${wheelIcons}</g></g></svg>
      <div class="lesson-legend">${t.legend}${getLang() === "zh" ? ` · 橙色：${highlightedSide === -1 ? "右" : "左"}后轮与轨迹` : ` · Orange: ${highlightedSide === -1 ? "right" : "left"} rear wheel and path`}</div><div class="lesson-timeline"><button class="lesson-play" type="button"></button><input class="lesson-progress" type="range" min="0" max="1000" value="0" aria-label="${t.progress}"/></div></div>
      <section class="lesson-instructions"><div class="lesson-counter"></div><h3 class="lesson-step-title"></h3><p class="lesson-action"></p><p class="lesson-reference">${referenceText}</p><div class="lesson-detail"><b>${t.look}</b><p class="lesson-look"></p></div><div class="lesson-detail"><b>${t.why}</b><p class="lesson-why"></p></div><div class="lesson-nav"><button class="lesson-prev" type="button">← ${t.prev}</button><button class="lesson-next" type="button">${t.next} →</button></div></section></div>
      <footer class="lesson-footer"><div><div class="lesson-footer-buttons"><button class="lesson-start" type="button" ${available ? "" : "disabled"}>${t.practice} ↗</button><button class="lesson-demo" type="button" ${available ? "" : "disabled"}>▶ ${t.demo}</button></div>${available ? "" : `<p>${t.unavailable}</p>`}</div><div class="lesson-confirm" hidden><span>${t.reset}</span><button class="lesson-cancel" type="button">${t.cancel}</button><button class="lesson-confirm-start" type="button">${t.confirm}</button></div></footer>`;
    const notes = document.createElementNS("http://www.w3.org/2000/svg", "g");
    notes.classList.add("lesson-map-notes");
    this.dialog.querySelector(".lesson-car")!.parentElement!.append(notes);
    const motion = document.createElement("span");
    motion.className = "lesson-motion";
    this.dialog.querySelector(".lesson-visual-title")!.append(motion);
    const mirrorZ = cabinGeometry(CARS[0]).aPillarZ - .10;
    this.dialog.querySelector(".lesson-car")!.insertAdjacentHTML("beforeend", [-1, 1].map(side =>
      `<rect class="lesson-map-mirror" x="${side * CARS[0].width * .55 - .055}" y="${-mirrorZ - .125}" width=".11" height=".25" rx=".035"/>`).join(""));
    const find = <T extends Element>(s: string) => this.dialog.querySelector<T>(s)!;
    find<HTMLButtonElement>(".lesson-close").onclick = () => this.close();
    find<HTMLButtonElement>(".lesson-prev").onclick = () => this.gotoStep(this.step - 1);
    find<HTMLButtonElement>(".lesson-next").onclick = () => this.gotoStep(this.step + 1);
    find<HTMLButtonElement>(".lesson-play").onclick = () => {
      if (this.playing) this.stop();
      else { if (this.step === this.lesson.segments.length - 1 && this.progress >= 1) { this.step = 0; this.progress = 0; } this.playing = true; this.lastTime = 0; this.frame = requestAnimationFrame(this.tick); }
      this.render();
    };
    find<HTMLInputElement>(".lesson-progress").oninput = event => { this.stop(); this.progress = Number((event.target as HTMLInputElement).value) / 1000; this.render(); };
    find<HTMLButtonElement>(".lesson-start").onclick = () => {
      if (this.needsReset) find<HTMLElement>(".lesson-confirm").hidden = false;
      else this.onStart();
    };
    find<HTMLButtonElement>(".lesson-cancel").onclick = () => { find<HTMLElement>(".lesson-confirm").hidden = true; };
    find<HTMLButtonElement>(".lesson-confirm-start").onclick = () => this.onStart();
    find<HTMLButtonElement>(".lesson-demo").onclick = () => this.onDemo();
    this.addPickers(scene, canPractice, needsReset);
    if (!this.dialog.open) this.dialog.showModal();
    this.render();
  }

  private addPickers(scene: SceneId, canPractice: boolean, needsReset: boolean) {
    const zh = getLang() === "zh";
    const pickers = document.createElement("div");
    pickers.className = "lesson-pickers";
    const label = document.createElement("label");
    label.className = "lesson-scene-picker";
    label.textContent = zh ? "选择指南 " : "Choose a guide ";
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
    this.dialog.querySelector(".lesson-header")!.after(pickers);
  }

  private gotoStep(step: number) { this.stop(); this.step = Math.max(0, Math.min(this.lesson.segments.length - 1, step)); this.progress = 0; this.render(); }
  private stop() { this.playing = false; cancelAnimationFrame(this.frame); this.lastTime = 0; }
  private tick = (time: number) => {
    if (!this.playing) return;
    if (this.lastTime) this.progress += Math.min((time - this.lastTime) / 1000, .1) * LESSON_PLAYBACK_SPEED / this.lesson.segments[this.step].duration;
    this.lastTime = time;
    if (this.progress >= 1) {
      if (this.step < this.lesson.segments.length - 1) { this.step++; this.progress = 0; }
      else { this.progress = 1; this.stop(); }
    }
    this.render();
    if (this.playing) this.frame = requestAnimationFrame(this.tick);
  };

  private render() {
    const base = copy[getLang()];
    const t = this.selectedScene === "training" ? base : { ...base, ...sceneSteps[getLang()][this.selectedScene] };
    const item = lessonSteps(this.selectedScene, this.space, getLang(), this.variant)[this.step], segment = this.lesson.segments[this.step];
    const find = <T extends Element>(s: string) => this.dialog.querySelector<T>(s)!;
    find<HTMLElement>(".lesson-counter").textContent = `0${this.step + 1} / 0${this.lesson.segments.length}`;
    find<HTMLElement>(".lesson-step-title").textContent = item.title;
    find<HTMLElement>(".lesson-action").textContent = item.action;
    find<HTMLElement>(".lesson-reference").hidden = this.step !== 0;
    const measures = this.dialog.querySelector<SVGElement>(".lesson-measures"); if (measures) measures.style.display = this.step === 0 ? "" : "none";
    find<HTMLElement>(".lesson-look").textContent = item.look;
    find<HTMLElement>(".lesson-why").textContent = item.why;
    const zh = getLang() === "zh", control = segment.points[0];
    const finished = this.step === this.lesson.segments.length - 1 && this.progress >= 1;
    const motion = find<HTMLElement>(".lesson-motion");
    motion.classList.toggle("is-reverse", control.gear < 0);
    const fullLock = Math.abs(control.steer) >= CARS[0].maxSteer * Math.PI / 180 - .001;
    motion.textContent = `${control.gear > 0 ? (zh ? "前进" : "Forward") : (zh ? "倒车" : "Reverse")} · ${Math.abs(control.steer) < .001 ? (zh ? "回正" : "Straight") : control.steer < 0 ? (zh ? (fullLock ? "右打满" : "右转") : (fullLock ? "Full right" : "Right")) : (zh ? (fullLock ? "左打满" : "左转") : (fullLock ? "Full left" : "Left"))}`;
    if (finished) motion.textContent = zh ? "停稳 · 回正" : "Parked · Straight";
    find<HTMLElement>(".lesson-legend").textContent = zh
      ? `虚线：本步${control.gear > 0 ? "前进" : "倒车"}轨迹${this.step ? ` · 圆圈：本步终点 · 橙色：${this.selectedScene === "training" ? "右" : "左"}后轮轨迹` : ""}`
      : `Dashed: ${control.gear > 0 ? "forward" : "reverse"} path${this.step ? ` · Ring: step end · Orange: ${this.selectedScene === "training" ? "right" : "left"} rear wheel` : ""}`;
    find<HTMLButtonElement>(".lesson-prev").disabled = this.step === 0;
    find<HTMLButtonElement>(".lesson-next").disabled = this.step === this.lesson.segments.length - 1;
    find<HTMLButtonElement>(".lesson-play").textContent = this.playing ? `Ⅱ ${t.pause}` : this.step === this.lesson.segments.length - 1 && this.progress === 1 ? `↻ ${t.replay}` : `▶ ${t.play}`;
    find<HTMLInputElement>(".lesson-progress").value = String(Math.round(this.progress * 1000));
    const p = sampleLesson(segment, this.progress), target = segment.points[segment.points.length - 1];
    if (finished) p.steer = 0;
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
    const level = createTrainingScene(scene, this.space), car = CARS[0], layout = wheelLayout(car);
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
        content += callout(point(current, -1), level.zone.x - 4.4, -entry + 2.1, zh ? "右镜看本车右后轮" : "Right rear wheel in right mirror");
        content += callout(corner, level.zone.x + 4.6, -entry + 3.7, zh ? "库角 · 留出余量" : "Bay corner · leave room");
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
            zh ? "左镜中观察后车车头" : "Rear car in the left mirror");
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
        content += callout({ x: rearCar.x + rearCar.length/2, y: -rearCar.z + rearCar.width/2 }, -4.8, outerLine + 2, zh ? "左镜中观察后车车头" : "Rear car: check in left mirror");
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
