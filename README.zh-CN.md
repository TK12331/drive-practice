<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Drive Practice documentation by TK12331. See LICENSE and NOTICE. -->
# Drive Practice

**多练几个动作，慢慢找到开车的感觉。**

[English](README.md) · [开始使用](#开始使用) · [操作方式](#操作方式) · [参与开发](CONTRIBUTING.md)

方向盘打这么多，车会往哪里走？倒车时后轮会怎么动？转弯时车头需要留出多少空间？

Drive Practice 想给你一个可以反复尝试的地方。选一个场景，亲手操作方向盘，从不同视角观察车的位置，再按照自己的节奏调整。目前先从停车练起，后续会逐步扩展到更多日常驾驶场景。

![倒车时的左右后视镜、辅助线和俯视小窗](docs/images/reversing-guide.jpg)

*倒车时结合后视镜、辅助线和俯视小窗观察车辆。*

## 想怎么练，就怎么练

选择**轿车或 SUV**，挑一个想练习的场景：

- 在两排车之间倒车入库。
- 沿路边侧方停车。
- 驶入或驶出 45° 斜列车位。
- 在地下车库的立柱旁倒车入位。

可以先从宽松的空间开始，熟悉以后再试窄车位、较短的侧方车位或更紧的通道。碰到障碍物后可以继续调整，停好之后也可以重新开始，再试一次不同的打法。

![车型和停车场景选择菜单](docs/images/scene-selection.jpg)

*开始前选择车型、停车场景和空间条件。*

## 从不同视角理解车辆

在**驾驶座视角**观察车头和前方道路；倒车时看看**左右后视镜**；想确认整车位置时，打开右下角的俯视小窗，把镜中的画面和车身实际位置对照起来。车后、俯视和左右侧视角也可以随时切换。

![驾驶座视角、左右后视镜和俯视小窗](docs/images/driver-view.jpg)

*在驾驶座视角中对照俯视画面，理解车身位置。*

屏幕上的方向盘从左打满到右打满共 **2.8 圈**。点击方向盘或按 **X** 接管，鼠标或触控板围绕方向盘画圈即可转动；周围的光环会显示已经打了多少。也可以用 A/D 或方向键转向。

## 开始使用

准备好 Git、**Node.js 22.12 或更新版本**，以及支持 WebGL 且已开启图形加速的桌面浏览器。推荐 Node.js 24 LTS；鼠标和触控板都可以操作。

```sh
git clone https://github.com/TK12331/drive-practice.git
cd drive-practice
npm ci
npm run dev -- --port 5173 --strictPort
```

打开 **http://127.0.0.1:5173/**，选择车型和场景，点击「开始练习」即可。

### 让 AI 助手帮你安装

如果你的 AI 编程助手可以使用电脑终端，直接把下面这段话发给它：

```text
请帮我在本机安装并运行 Drive Practice：
https://github.com/TK12331/drive-practice

先查看当前目录。已有项目时保留其本地修改；没有时克隆到新的 drive-practice 目录。
阅读 AGENTS.md 和 README.md，检查 Git、Node.js >=22.12（推荐 Node 24 LTS）与 npm；
缺少前置工具时指导我从官方来源安装。执行 npm ci，再执行 npm test。
使用 npm run dev -- --port 5173 --strictPort 在 127.0.0.1 启动；
端口占用时说明原因并更换可用端口。
最后告诉我实际访问地址、验证结果、停止与重新启动命令，以及如何开始第一个练习。
```

## 操作方式

| 输入 | 作用 |
| --- | --- |
| W / ↑ | 前进 |
| S / ↓ | 倒车；换向时车辆会先刹停 |
| A / D 或 ← / → | 转向，松键回正 |
| Space | 急刹 |
| X 或点击方向盘 | 接管／松开方向盘 |
| Z | 方向盘回正 |
| C | 切换车后、俯视、主驾视角 |
| Q / E | 查看左／右侧，再按同一键返回 |
| F | 开关俯视小窗 |
| H | 开关辅助线 |
| Esc | 打开／关闭设置 |

设置中还可以调整转向方式、驾驶座左右位置、镜面角度、画质和观察辅助。喜欢分别控制油门和刹车的话，可以选择「独立踏板」模式：W 油门、S 刹车、R 切换 D/R 挡。

## 关于项目

Drive Practice 目前处于早期阶段，希望通过可观察、可重复的练习，让车辆运动更容易理解。当前车型、镜面和车位使用模拟尺寸，尚未针对某一款实车完成标定。欢迎分享你的使用感受，帮助我们把体验做得更直观。

有想练习的驾驶场景，或者发现哪里不顺手？欢迎[提出问题或建议](https://github.com/TK12331/drive-practice/issues)。开发与贡献方式见 [CONTRIBUTING.md](CONTRIBUTING.md) 和[开发说明](docs/development.md)。

Drive Practice 由 [TK12331](https://github.com/TK12331) 维护，基于 Andrew Manuilov 的 [PARK / SHIFT](https://github.com/andreashxc/park-shift-game) 开发。项目使用 [Apache-2.0 许可证](LICENSE)，作者归属及第三方声明见 [NOTICE](NOTICE)，版本变化见 [CHANGELOG.md](CHANGELOG.md)。
