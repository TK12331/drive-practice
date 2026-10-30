<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Modified for Drive Practice by TK12331; derived from PARK / SHIFT. See NOTICE. -->
# Drive Practice

**Get a feel for driving, one maneuver at a time.**

[简体中文](README.zh-CN.md) · [Get started](#get-started) · [Controls](#controls) · [Contributing](CONTRIBUTING.md)

How far should you turn the wheel? Where will the rear wheels go? How much room does the front of the car need when you turn?

Drive Practice gives you a place to explore those questions in your browser. Try a maneuver, watch the car from different viewpoints, and make adjustments at your own pace. The first exercises focus on parking, with more everyday driving practice planned for the future.

![Reverse parking with side mirrors, guide line and overhead inset](docs/images/reversing-guide.jpg)

*Reverse with side mirrors, a guide line and an overhead reference.*

## Practice at your own pace

Choose a **sedan or SUV**, then pick a situation:

- Reverse into a space between two rows of parked cars.
- Parallel park beside a curb.
- Enter or leave a 45° angled space.
- Park beside a pillar in an underground garage.

Try a wider space first, then choose a narrower bay or a tighter aisle when you're ready. You can keep practicing after a collision or after parking; restart whenever you want to try the maneuver again.

![Vehicle and parking scene selection menu](docs/images/scene-selection.jpg)

*Choose a vehicle, parking scene and space condition before you start.*

## See what the car is doing

Use the **driver's seat** to judge the bonnet and the view ahead. Watch the **left and right mirrors** as you reverse, or open the small overhead view to relate what you see inside the car to its position in the space. Rear, overhead, and left/right side views give you more ways to understand the same maneuver.

![Driver's-seat view with side mirrors and overhead inset](docs/images/driver-view.jpg)

*Compare the driver's view with the car's position from above.*

The on-screen wheel turns up to **2.8 turns from lock to lock**. Click it or press **X** to take control, then move your mouse or trackpad around the wheel. The colored rings show how far you've turned. You can also steer with A/D or the arrow keys.

## Get started

You'll need Git, **Node.js 22.12 or newer** and a desktop browser with WebGL and graphics acceleration. Node.js 24 LTS is recommended. A mouse or trackpad works well.

```sh
git clone https://github.com/TK12331/drive-practice.git
cd drive-practice
npm ci
npm run dev -- --port 5173 --strictPort
```

Open **http://127.0.0.1:5173/**, choose your car and practice scene, and select **开始练习**. The interface starts in Chinese; for English, open the gear icon and choose **语言 → English**.

### Ask an AI assistant to install it

If you have an AI coding assistant with access to your terminal, copy this prompt:

```text
Please help me install and run Drive Practice locally:
https://github.com/TK12331/drive-practice

Check the current folder first. Preserve local changes if the project is already
present; otherwise clone it into a new drive-practice folder. Read AGENTS.md and
README.md. Check Git, Node.js >=22.12 (prefer Node 24 LTS), and npm, and help me
obtain any missing prerequisite from its official source.
Run npm ci, then npm test. Start npm run dev -- --port 5173 --strictPort on
127.0.0.1. If that port is occupied, explain and choose an available port.
Tell me the actual local URL, the test result, how to stop and restart the app,
and how to select English and begin practicing.
```

## Controls

| Input | Action |
| --- | --- |
| W / ↑ | Drive forward |
| S / ↓ | Reverse; the car brakes first when changing direction |
| A / D or ← / → | Steer; release to center |
| Space | Emergency brake |
| X or click the wheel | Take or release steering control |
| Z | Center the on-screen wheel |
| C | Cycle rear, overhead, and driver's-seat views |
| Q / E | Look from the left or right; press the same key to return |
| F | Show or hide the overhead inset |
| H | Show or hide guide lines |
| Esc | Open or close Settings |

Settings also lets you choose the steering method, driver seat, mirror angle, language, graphics quality, and observation aids. For a separate throttle/brake setup, select **Separate pedals**: W is throttle, S is brake, and R changes between D and R.

## About this project

Drive Practice is an early-stage project, built around the idea that repeated, observable practice can make vehicle movement easier to understand. The vehicles, mirrors, and parking spaces use representative simulated dimensions; they have yet to be calibrated against a particular real-world car. We welcome feedback on what feels intuitive and where the experience could be clearer.

Have an idea for a driving exercise or found something that feels off? [Open an issue](https://github.com/TK12331/drive-practice/issues). For development setup and contributions, see [CONTRIBUTING.md](CONTRIBUTING.md) and the [development guide](docs/development.md).

Drive Practice is maintained by [TK12331](https://github.com/TK12331) and builds on [PARK / SHIFT](https://github.com/andreashxc/park-shift-game) by Andrew Manuilov. The project uses the [Apache-2.0 license](LICENSE); see [NOTICE](NOTICE) for attribution and third-party notices. Version history is in [CHANGELOG.md](CHANGELOG.md).
