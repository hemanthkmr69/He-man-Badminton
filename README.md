# He-man — AI Badminton (Prototype v0.3)

He-man is an installable, cross-platform web app starter designed for iPhone and Android. This build focuses on the usable match workflow and local-first foundation.

## Included in this build

- Futuristic dark He-man interface and supplied He-man icon artwork.
- Mandatory recorder profile name and permanent profile photo.
- A fresh recorder match-day photo is also required for every new match.
- Singles and doubles match setup.
- Required names for every Team A and Team B player.
- Optional opponent/player photos during setup, with an option to add missing photos later in the Players area.
- Persistent player profiles keyed by player identity (name match in this starter).
- Separate match records, point-by-point score logging and rally/moment markers.
- Rear-camera capture with a 60 FPS requirement: requests 4K/60 first, then 1080p/60, then 720p/60. It will not intentionally fall back to 30 FPS.
- Local video chunks, profile photos and match metadata stored in IndexedDB on the device.
- Match video preview and native share/download fallback where supported.
- Single-court full-camera view is selected by default; recorder can draw a smaller target-court region to exclude spectators/background activity.
- Shareable text match report and metadata backup.
- Offline app shell after first load (PWA service worker).

## Run locally

Camera access requires a secure context. `http://localhost` is treated as secure by modern browsers on the same device, but opening the app from another phone using a plain LAN IP will not allow camera access.

1. Install Python 3 if it is not already installed.
2. From this folder, start the local server. On Windows, double-click `start-windows.bat`. On macOS/Linux, run `bash start-local.sh`. Or run:

   ```bash
   python3 -m http.server 8000
   ```

3. Open `http://localhost:8000` in a desktop browser for a UI preview.
4. For iPhone/Android camera testing, deploy this folder to an HTTPS static host (for example, Netlify Drop or Cloudflare Pages), then open the HTTPS URL on the phone.
5. On iPhone, use Safari → Share → Add to Home Screen. On Android, use Chrome → Install app / Add to Home screen.

No application backend or cloud database is required for the included workflows. Match data is held in the browser's local IndexedDB. Browser storage can be cleared by the user or reclaimed by the operating system; export backups regularly. Large videos use significant device storage.

## Camera / 4K 60 FPS notes

The app requests these capture modes in order:

1. 3840 × 2160 at 60 FPS
2. 1920 × 1080 at 60 FPS
3. 1280 × 720 at 60 FPS

The app displays the camera settings reported by the browser. Actual 4K/60 availability depends on the phone model, selected lens, OS, browser and thermal state. If none of the requested 60 FPS modes are available, it refuses to start capture instead of silently choosing 30 FPS. Recording should be tested in landscape orientation with the phone's rear main camera.

## Vision engineering baseline (v0.3)

- `vision/analyze_match.py` runs generic OpenCV HOG person proposals and short-lived geometric track candidates on a fixed-camera video. Track IDs are not verified player identities.
- `vision/TRIAL_IMG_0426.md` documents the latest 3:27, 910×512, 30 FPS single-court video trial. It produced 139 samples, 1–5 person proposals per sample (mean 2.79), and 33 temporary track candidates.
- `vision/trial_IMG_0426/` contains `analysis.json`, `track_candidates.csv`, and `tracking_preview.jpg`.
- `vision/prepare_training_data.py` extracted 160 evenly spaced frames from the new video. `vision/training_data/IMG_0426/label_tool.html` is an offline manual annotation tool for player and clearly visible shuttlecock boxes.
- `vision/export_yolo.py` converts manually drawn boxes to a YOLO dataset; `vision/train_detector.py` is an optional training entry point requiring Ultralytics and labelled data.
- The live app defaults to single-court full-frame mode and allows a smaller region to be marked to exclude spectators or background activity.

## Not yet implemented — next engineering phase

This first build is a real match workflow prototype, not yet the complete AI analyst. These require purpose-built badminton vision models, training/evaluation footage and device performance work:

- Automatic player re-identification from profile photos during live play.
- Shuttlecock tracking, shot classification and contact attribution.
- Automatic rally segmentation, score recognition and winner/loser reasoning.
- Line-call analysis (player reaction/next-serve cues can only be supporting evidence).
- Best-player awards, best-rally rankings, mind-game and technique detection.
- Live AI voice commentary and coaching recommendations.
- Automatic extraction of highlight clips from video. This build records manual timestamp markers only.
- Native iOS/Android camera modules for more deterministic 4K/60 capture and store-ready binaries.

The app's current report explicitly identifies manually entered data and does not invent AI scores or awards.

## Training and analysis workflow

See `vision/TRAINING_GUIDE.md` for exact steps to label the extracted frames, export a YOLO dataset, optionally train an experimental detector, and run match diagnostics. This build has not yet trained a custom neural model; it prepares the labelled-data workflow.

## Project structure

- `index.html` — app screens and controls
- `styles.css` — responsive visual design
- `app.js` — local database, match workflow, camera recording and sharing
- `manifest.webmanifest` — installable PWA metadata
- `sw.js` — offline shell cache
- `assets/heman-logo.png` — He-man artwork
- `icons/` — app icons

## Privacy

Player images, match metadata and locally captured videos remain in the browser's local IndexedDB unless the user explicitly shares or exports them. This is not a secure identity system; profile photo matching is not yet implemented. Obtain the other players' consent before taking or sharing photos and match video.
