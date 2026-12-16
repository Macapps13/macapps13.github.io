BenOS has a few new apps. Most of them are about showing how something works, not just saying that it does.

## QNet Inspector

Snake.app has always shown the network's score for each move as bars under the board. The QNet Inspector shows the whole network instead.

On the left are the 11 inputs: is there danger straight ahead, to the right or to the left, which way the snake is heading, and which way the food is. In the middle are the 256 hidden units as a 16×16 grid, dithered so a stronger activation looks darker. On the right are the three moves and their scores. Lines connect each active input to the hidden units it pushes hardest, and the strongest of those to the move the network picks.

It follows whatever Snake.app is doing. With the trained weights you can see which units fire as the snake lines up on the food. Switch Snake.app to **Learning** and you can watch a fresh network go from noise to something that looks like a plan.

## Telemetry.app

On the M26 I worked on firmware and a wireless telemetry service. I can't put the car's real data on a website, so Telemetry.app is a simulation in the same spirit: a track map, a speed trace with throttle and brake under it, a friction circle, the battery pack's voltage and charge, and a log of CAN frames scrolling past.

The speeds come from a quasi-steady-state lap-time model, the usual first step in motorsport lap simulation:

1. Sample a made-up circuit every metre and measure how tightly it turns.
2. Cap the speed in each corner by how much sideways grip the tyres have.
3. Run forwards around the lap, accelerating out of each corner, limited by grip, an 80 kW power cap and drag.
4. Run backwards, braking into each corner as late as grip allows.

The result is a lap of about 40 seconds on a 1.1 km loop, which is in the right range for a Formula SAE car. Pick **Cautious**, **Push** or **Quali** and the grip changes, and so does the lap time.

The CAN log is encoded properly, so the hex bytes decode to the numbers next to them, but the message IDs and layout are an example, not the M26's.

## Paint

A 1-bit drawing app: pencil, eraser, lines, spray, rectangles, ovals, and fills using eight patterns. It has undo, keeps your drawing in the browser, and saves a PNG. It's mostly here because a black-and-white desktop felt incomplete without one.

## GitHub

The GitHub window loads my public repositories live from GitHub's API in your browser. Languages are drawn as 1-bit patterns rather than colours, and my avatar gets the same Floyd–Steinberg dithering as the Gym Tracker screenshots, so it matches the desktop.

## A screensaver

Leave BenOS alone for two minutes and the trained Snake network takes over the whole screen. The network only ever sees those 11 inputs, so it doesn't care how big the board is. You can change the delay or turn it off in Appearance.

## A Terminal with folders

Terminal now has a small read-only filesystem. `ls`, `cd projects` and `cat m26.txt` work, and the files are built from the same text as the windows, so they never go out of date. There's at least one file `ls` won't show you straight away.

## Achievements

There are 17 small things to find around BenOS, from opening the Terminal to teaching a fresh Snake network to average 20. A few are secret. One involves an old cheat code.

## Under the hood

Still no frameworks and no build step. Each app is its own file in `assets/apps/`, and the desktop shares a small API with them for opening windows and drawing icons. Things that happen, like a window opening or a lap finishing, are sent as events. The achievements listen to those events, and nothing else depends on them.
