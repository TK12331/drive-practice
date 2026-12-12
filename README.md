<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Modified for Drive Practice by TK12331; derived from PARK / SHIFT. See NOTICE. -->
# Drive Practice

[简体中文](README.zh-CN.md) · [Core features](#core-features) · [Parking scenarios](#parking-scenarios) · [Parking guide](#parking-guide) · [Run locally](#run-locally) · [Controls](#controls)

Drive Practice is a browser-based 3D simulator for reverse bay and parallel parking.

## Core features

| Feature | Use |
| --- | --- |
| Adjustable parking spaces | Judge how much room you need to turn in wide aisles and tighter spaces. |
| Animated diagrams | Compare the rear wheel’s path with the swing of the front corner to judge when to steer. |
| 3D demos | Switch from any point in the diagram to the driver’s seat and check the mirrors at that instant. |
| Guided practice | Repeat a single turn or drive the whole route with prompts. |
| Checkpoints | Try turning earlier or later from the same starting position. |
| Camera views | Check your clearance using the side mirrors, rear camera and overhead inset together. |
| Steering and pedals | Set the wheel angle with a mouse or trackpad. Use pedal mode to control the throttle, brake and gear separately. |

![Guided parallel parking with a prompt between the side mirrors](docs/images/readme-practice-en.jpg)

## Parking scenarios

Choose a scenario and space in the garage, then start free practice or open the parking guide.

![Garage with reverse bay and parallel parking options and the space selector](docs/images/readme-scenes-en.jpg)

- **Reverse bay parking** — Clear the corner with the rear wheel while leaving room for the nose to swing out. Restricted space brings the opposite row closer.
- **Parallel parking** — Reverse between two cars and straighten up along the curb. In normal space, choose **Forward entry** in the guide to pull in nose first and reverse to straighten up.

## Parking guide

### Trace the turn

Drag the slider to compare the rear wheel’s path in orange with the front corner’s path in pink. Select **Loop step** and slow down playback to see how each movement of the steering wheel changes the car’s path.

![Reverse bay diagram showing the corner, the right rear wheel and the end of the step](docs/images/readme-guide-en.jpg)

### Watch in 3D

Select **View in 3D** to start from the current point in the diagram. Exiting the demo restores your position, camera and practice progress.

![Parallel parking demo with playback, step and camera controls](docs/images/readme-demo-en.jpg)

### Take the wheel

- **Practice this step** starts the selected maneuver with the gear set and the wheel centered.
- **Practice full route** guides you along the dashed line. Slow down when prompted and stop inside the outline.
- **Choose your own starting point** with **K**. Press **L** to leave guided practice and return to that spot with the car stopped. Your browser keeps only the latest checkpoint.

## Driver’s view

Press **Tab** for the driver’s seat and **1** for the overhead inset. The car points up in the inset, so left and right match the driver’s view.

![Driver’s view with both side mirrors and a live overhead inset](docs/images/readme-cockpit-en.jpg)

Switch between left- and right-hand drive in settings to compare sightlines through the windows and mirrors.

## Run locally

Install Git and [Node.js](https://nodejs.org/) 22.12 or later, then run these commands in a terminal.

```sh
git clone https://github.com/TK12331/drive-practice.git
cd drive-practice
npm ci
npm run dev -- --port 5173 --strictPort
```

Open [127.0.0.1:5173](http://127.0.0.1:5173/) in a desktop browser. Press Ctrl+C to stop the server. To start it again, run the last command from the project directory.

The default graphics preset is **Smooth**. When you stop, you may see a suggestion based on your frame rate. Quality changes only if you accept. Click the preset in the garage or press **Esc** while driving to adjust graphics, disable suggestions or change language.

## Controls

By default, releasing W or S slows the car to a stop. For mouse steering, follow the rim marker in **Orbit wheel** mode or choose **Free circles** to draw anywhere. Circle clockwise to steer right or counterclockwise to steer left.

| Key | Action |
| --- | --- |
| W / S or ↑ / ↓ | Drive forward / reverse, or accelerate / brake in pedal mode |
| R | Shift between drive and reverse while stopped in pedal mode |
| A / D or ← / → | Steer left / right. Release to center |
| Space | Emergency brake |
| X or click the wheel | Start mouse steering. Toggle again to hold the angle |
| Z | Center the wheel |
| Tab | Cycle through chase, overhead and driver views |
| Q / E | Look left / right. Press again to return |
| 1 | Toggle overhead inset |
| 2 | Toggle rear camera, visible in reverse |
| 3 | Toggle side mirrors |
| H | Toggle guide lines |
| K / L | Save / load a checkpoint |
| Esc | Open or close settings, or exit the demo |

[Report an issue](https://github.com/TK12331/drive-practice/issues) · [Contributing](CONTRIBUTING.md) · [Development guide](docs/development.md) · [Changelog](CHANGELOG.md)

Drive Practice is maintained by [TK12331](https://github.com/TK12331) and builds on [PARK / SHIFT](https://github.com/andreashxc/park-shift-game) by Andrew Manuilov. The project uses the [Apache-2.0 license](LICENSE); see [NOTICE](NOTICE) for attribution and third-party notices.
