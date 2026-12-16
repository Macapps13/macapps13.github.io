# benalv.dev · BenOS

My portfolio as a calm black-and-white desktop: windows you can drag, a menu bar, desktop icons, and a few apps. Pixel type is used for the interface; everything you read is set in IBM Plex Sans.

It's plain HTML, CSS and JavaScript. No frameworks, no build step.

## On the desktop

The site opens with two windows side by side: **About Ben** and **Projects**. Everything else opens from the desktop icons, the **Go** menu, or **⌘K / Ctrl+K**.

| Window | What it is |
| --- | --- |
| About Ben | Name, roles, intro, links, and what I'm doing currently. |
| Projects | A two-pane browser: pick a project on the left, read the description, highlights and stack on the right. Use ↑ ↓ to move through the list. |
| Timeline | Work, study and projects from 2023 to now, plus certificates. |
| Now.txt | What I'm working on at the moment. |
| Blog | My posts, written in Markdown. Each post has its own link, like `benalv.dev/#post-building-benos`. |
| Contact | Email (with a copy button), LinkedIn and GitHub. |
| Snake.app | My Snake DQN playing live, with the network's score for each move. **Trained** plays with the trained weights. **Learning** starts a fresh network from random weights and trains it in your browser as it plays, with a live chart of score per game and the 10-game average, plus how often it's still exploring and how full its replay memory is (**Start over** resets it). Play/pause (or Space), speeds from 1× to 10× or Max, and click the board to step while paused. Switch to "You play" to take over. |
| QNet Inspector | The Snake network, live: the 11 inputs, the 256 hidden units as a dithered 16×16 grid, and the three Q-values, with lines for the strongest connections in use. Follows whatever Snake.app is playing, including a network that's still learning. Opens beside Snake.app. |
| Telemetry.app | A simulated lap of an electric Formula SAE car, in the spirit of the M26's telemetry: track map, speed/throttle/brake trace, friction circle, pack voltage and charge, and a CAN log with the frames encoded in hex. Pick a driver (Cautious, Push, Quali) and the lap time changes. Clearly labelled as simulated. |
| Paint | A 1-bit drawing app: pencil, eraser, line, spray, rectangles, ovals, pattern fill, undo (⌘Z), and Save as PNG. Keys P E L S R F O B pick tools. The drawing is kept in the browser. |
| GitHub | Public repositories, live from api.github.com, with languages drawn as 1-bit patterns and a dithered avatar. Cached for 15 minutes. |
| Achievements | 17 small things to find around BenOS, from opening the Terminal to an old cheat code. Pops a toast when you find one. |
| Terminal | A small filesystem built from the page itself: `ls`, `cd`, `cat`, `tree`, `open` (try `cat projects/m26.txt` or `ls -a`). Also `help`, `blog`, `read`, `telemetry`, `paint`, `github`, `screensaver`, `fortune`, `uptime`, `history`, `man`, `benfetch`, `sudo hire ben`… Tab completes commands and paths. |
| Appearance | Theme (auto, light, dark), desktop pattern (dots, plain, classic), screensaver delay and text size. Saved in the browser. |
| Find | ⌘K launcher for every window, project and file. |

`basketball.html` is **Predictor.app**. When it opens, it runs the model in the browser on today's published ratings and odds, filling in one game at a time while the console logs the working (Skip shows everything at once). It uses the same appearance settings.

**Screensaver:** after 2 minutes idle (change it or turn it off in Appearance), the trained Snake network plays on a board the size of your screen. It also starts from the BenOS menu, `screensaver` in Terminal, or ↑ ↑ ↓ ↓ ← → ← → B A. It never starts by itself on phones, in list view, or with reduced motion.

Keyboard: **⌘K** find, **Esc** closes the front window, double-click a title bar to collapse it.

On screens narrower than 860px, or with **View → As List**, the windows stack into one column and every project is shown in full.

## Files

```
index.html             The desktop (all CSS and JS inline; icons are drawn from 16x16 bitmaps)
basketball.html        Predictor.app, the live demo
assets/snake/engine.js Snake game + Linear_QNet + DQN agent, a JS port of Macapps13/SnakeAI
assets/snake/model.js  Trained weights (base64 float32)
assets/apps/           One file per app, loaded after the desktop:
  achievements.js        achievements and toasts
  brain.js               QNet Inspector
  telemetry.js           Telemetry.app and its lap-time model
  paint.js               Paint
  repos.js               GitHub window
  saver.js               screensaver and the cheat code
assets/icons/          App icons for the manifest and home screens
assets/og-image.png    Link preview image (1200×630)
assets/vendor/         marked 12.0.2 (MIT), renders the blog's Markdown
posts/posts.json       The list of blog posts
posts/*.md             One Markdown file per post
assets/*.png, *.mp4    Gym tracker screenshots, Snake gameplay video
predictor/             Script that generates the basketball predictions
data/predictions.json  Latest predictions, written by the scheduled workflow
.github/workflows/     The scheduled predictions job
BenAlvaroResume.pdf    Resume
404.html               "Page not found" dialog (GitHub Pages serves it for missing paths)
manifest.webmanifest   Lets the site be added to a home screen as BenOS
robots.txt, sitemap.xml  For search engines
CNAME                  www.benalv.dev
```

## Run locally

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Writing a blog post

1. Create a Markdown file in `posts/`, for example `posts/my-first-race.md`. Don't repeat the title as a `#` heading, the page shows it for you. Start sections at `##`.
2. Add an entry to the top of `posts/posts.json`:

   ```json
   {
     "slug": "my-first-race",
     "title": "My first race",
     "date": "2026-12-01",
     "summary": "One or two sentences shown in the post list.",
     "file": "my-first-race.md"
   }
   ```

   - `slug` is the post's link (`#post-my-first-race`). Use lowercase letters, numbers and hyphens only.
   - `date` is `YYYY-MM-DD`. Posts are listed newest first.
   - Add `"draft": true` to keep a post off the site while you work on it.
   - Keep the commas between entries valid, or no posts will load.
3. Images go in `posts/images/`. Reference them from the post as `images/photo.jpg`.
4. Preview with `python3 -m http.server 8000`, then commit and push.

Markdown supports headings, lists, links, images, block quotes, tables and fenced code blocks.

## Basketball predictions

Predictor.app reads `data/predictions.json`. Nothing runs on a server: the **Update NBA predictions** workflow (`.github/workflows/predictions.yml`) runs `predictor/update_predictions.py` three times a day and commits the file when the predictions change. GitHub Pages then republishes the site.

- The script runs the model from [BasketballPredictor](https://github.com/Macapps13/BasketballPredictor) (`websiteOutput.py` and the logistic and normal win-probability models in `oddsCalc.py`). Everything comes from cdn.nba.com: today's games and US odds from the live feed, and each team's rating from the season schedule's final scores.
- Team rating is average point differential per regular-season game. The original used stats.nba.com's estimated net rating, but stats.nba.com doesn't respond to requests from GitHub's servers. Point differential is on the same scale, so the formulas are unchanged.
- `marketOdds` is the bookmaker's price for the predicted winner, so it can be compared directly with `fairOdds`.
- Predictor.app re-runs the same formulas in JavaScript from the published ratings (stored to 4 decimals, which the Python job also uses), so the browser and the job always agree. The pauses between games are only for show.
- Runs at 15:17, 20:17 and 22:47 UTC. To run it now: **Actions → Update NBA predictions → Run workflow**.
- If cdn.nba.com doesn't respond, the run fails (GitHub emails you) and the site keeps showing the last good predictions.
- To change the model, edit `predictor/update_predictions.py`. To test it locally:

  ```sh
  pip install -r predictor/requirements.txt
  python predictor/update_predictions.py
  ```

## How the apps plug in

The desktop script exposes a small API as `window.BenOS` (`openWin`, `closeWin`, `run`, `emit`, `bitmapSVG`, `BITMAPS`, `prefs`…). Each app in `assets/apps/` finds its window by id, listens for the window's `winopen` and `winclose` events, and only animates while its window is open. Snake.app shares its game and network as `BenOS.snake`.

Things that happen (a window opening, a game ending, a lap finishing, a command typed) are sent as a `benos` event on `document`. Achievements listen to that; nothing else depends on it.

To add an app: add a `<section class="win" id="win-NAME">` to `index.html` (copy one of the others), an icon or menu item with `data-cmd="open:NAME"`, an entry in `FIND`, and a script in `assets/apps/`. New 16×16 icons go in `BITMAPS`.

### Telemetry.app's model

It's a quasi-steady-state lap simulation, the usual first step in motorsport lap-time tools. The made-up circuit is a closed spline sampled every metre. Corner speed is capped by lateral grip (v = √(a_lat / curvature)), a forward pass accelerates out of corners limited by tyre grip (a friction ellipse), the 80 kW power limit and drag, and a backward pass brakes into corners. Battery current, voltage sag, charge and motor temperature are simple models on top. The CAN IDs and byte layout are an example, not the M26's real messages. Car numbers are in `CAR` at the top of `telemetry.js`.

## Updating content

- Projects live in `index.html` as `<article class="pdetail">` blocks, with a matching button in the sidebar (`data-proj`) and an entry in the `FIND` list in the script. Terminal's `projects/` folder is built from these blocks, so it updates by itself.
- The link preview image is `assets/og-image.png`. If the desktop changes a lot, retake it: a 1600×840 screenshot of the home page scaled to 1200×630.
- Now.txt is plain HTML in `#win-now`. Update the month in its heading when you change it.
