<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Modified for Drive Practice by TK12331; derived from PARK / SHIFT. See NOTICE. -->
# Drive Practice

**Practice parking in your browser. Connect what you do at the wheel with what you see in the mirrors and where the car goes.**

[简体中文](README.zh-CN.md) · [What you can practice](#what-you-can-practice) · [Parking guides](#watch-understand-then-try) · [Get started](#get-started) · [Controls](#controls)

Watched a parking tutorial but still unsure when to turn or straighten the wheel? Think there's room in the mirror, then look from above and discover the car is at the wrong angle?

Drive Practice gives you a place to **watch a demonstration, take the wheel, change viewpoints, and try again from the same position**. Start with reverse bay parking and parallel parking. See how each steering input changes the car's position, and build a feel for its width, rear-wheel path, and the space its front end needs when turning.

![Parking practice with side mirrors, an interactive steering wheel, and an overhead inset](docs/images/readme-practice-en.jpg)

## What you can practice

| What you want to understand | How to explore it |
| --- | --- |
| Where does the car go when I turn the wheel one full turn? | Turn the wheel with a mouse or trackpad and watch how the steering angle changes the car's path. |
| Will the rear wheel clear the corner of the bay? | Compare the mirrors and overhead inset, using guide lines to understand the rear-wheel path and front-end swing. |
| When should I steer the other way while parallel parking? | Watch the step-by-step diagrams and 3D demonstration, then practice from the example's starting position. |
| How do I adjust when the aisle is narrow or other cars are close? | Try restricted space and practice moving forward and back to straighten the car with less room. |
| What if I turn a little later this time? | Save your position, return to it, and compare the results of different inputs. |

Practice **reverse bay parking and curbside parallel parking**, from roomy spaces to narrow aisles and tight gaps. Parallel parking also offers a **Forward entry** variation: swing into the space going forward, then reverse to adjust.

![Choose reverse bay or parallel parking and adjust the available space](docs/images/readme-scenes-en.jpg)

## Watch, understand, then try

### Step-by-step diagrams: know what to do and where to look

The parking guides break a complete maneuver into manageable steps. Animated diagrams explain **how to steer, where to look, and why the movement works**. Reference points and approximate distances appear directly on the diagram to help you judge positions.

![Animated parking guide with reference points and step-by-step instructions](docs/images/readme-guide-en.jpg)

### 3D demonstrations: see the same move from the driver's seat

Watch the car perform the parking maneuver in the scene. Pause at a step you want to understand, then switch to the driver's seat or overhead view to inspect the front of the car, rear wheels, and nearby vehicles.

![3D parking demonstration with pause, step controls, and different viewpoints](docs/images/readme-demo-en.jpg)

### Guided practice: take the wheel yourself

After watching, try the maneuver yourself with step prompts and a reference path. Work from following the example toward judging when to steer on your own.

## Connect the view inside with the position outside

Judge the front of the car from the **driver's seat**, watch the gap to the bay lines in the **side mirrors**, and check the whole car's position in the **overhead inset**. Compare these views to understand what a particular mirror view means for the car's actual position.

![Driver's-seat view, side mirrors, and overhead inset showing the same vehicle position](docs/images/readme-cockpit-en.jpg)

## Try different approaches from the same position

Save a **checkpoint** and return whenever you want to try again. Turn earlier, turn later, or use less steering. Watch how the gap between the rear wheel and bay corner changes, and how much room the front of the car needs.

Repeating the same maneuver makes the relationship between your inputs and the car's movement easier to understand.

## Get started

You'll need Git, **Node.js 22.12 or newer**, and a desktop browser with graphics acceleration enabled. Use a mouse or trackpad.

```sh
git clone https://github.com/TK12331/drive-practice.git
cd drive-practice
npm ci
npm run dev -- --port 5173 --strictPort
```

Open **http://127.0.0.1:5173/**. For your first session, try reverse bay parking in normal space: watch the guide, then follow along. The interface starts in Chinese; select **语言 → English** in Settings to switch languages.

### Ask an AI assistant to install it

If your AI coding assistant can use your local terminal, give it this prompt:

```text
Please help me install and run Drive Practice locally:
https://github.com/TK12331/drive-practice

Check the current folder first. If the project is already present, preserve local
changes; otherwise clone it into a new drive-practice folder.
Read AGENTS.md and README.md. Check Git, Node.js >=22.12, and npm;
help me install any missing prerequisites from their official sources.
Run npm ci, then npm test.
Start npm run dev -- --port 5173 --strictPort; choose an available port if needed.
Tell me the actual local URL, verification results, and how to stop and restart it.
Help me select English and open the reverse bay parking guide in normal space
to begin my first guided practice.
```

## Controls

Drive with the keyboard, or move your mouse or trackpad in circles to turn the on-screen wheel.

<details>
<summary>Keyboard shortcuts</summary>

| Input | Action |
| --- | --- |
| W / ↑, S / ↓ | Drive forward / reverse |
| A / D or ← / → | Steer left / right; release to center |
| Space | Emergency brake |
| X or click the wheel | Take or release mouse steering control; move in circles to turn, release control to keep the steering angle |
| Z | Center the wheel |
| Tab | Cycle rear, overhead, and driver's-seat views |
| Q / E | Look left / right; press the same key to return |
| 1 | Toggle the overhead inset |
| 2 | Toggle the center rear camera, shown in reverse gear |
| 3 | Toggle side mirrors |
| H | Toggle guide lines |
| K / L | Save / load a checkpoint |
| Esc | Open / close Settings |

</details>

## Feedback and contributions

Tell us where practice could be clearer: a step where you don't know what to look for, a viewpoint that makes distances hard to judge, or another everyday driving situation you'd like to practice. [Share feedback or an idea](https://github.com/TK12331/drive-practice/issues).

[Contributing](CONTRIBUTING.md) · [Development guide](docs/development.md) · [Changelog](CHANGELOG.md)

Drive Practice is maintained by [TK12331](https://github.com/TK12331) and builds on [PARK / SHIFT](https://github.com/andreashxc/park-shift-game) by Andrew Manuilov. The project uses the [Apache-2.0 license](LICENSE); see [NOTICE](NOTICE) for attribution and third-party notices.
