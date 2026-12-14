# He-man build status

## Working in this starter
- [x] Responsive app navigation and home dashboard
- [x] Mandatory recorder name + permanent profile photo gate
- [x] Fresh match-day recorder photo required for each match
- [x] Singles/doubles player registration with required names
- [x] Optional opponent photos during setup and later profile photo upload
- [x] Separate match records and player profile records
- [x] Manual score / point event logging
- [x] Manual best-rally and moment timestamp markers
- [x] Camera request ladder (4K60 → 1080p60 → 720p60)
- [x] MediaRecorder video chunks persisted to IndexedDB
- [x] Match history and local video playback
- [x] Share video and text report; export metadata backup
- [x] PWA install metadata and offline shell
- [x] Single-court full-frame default plus manual target-court region refinement from the live camera preview

## Remaining for full He-man
- [ ] Native iOS and Android project builds and app-store signing
- [ ] Device-specific guaranteed 60 FPS camera configuration and 4K validation
- [ ] Trained badminton-specific person detector, stable tracking and profile-photo re-identification (only generic HOG track candidates exist)
- [ ] Trained shuttlecock detection and trajectory tracking
- [ ] Shot / stroke classification and hit attribution
- [ ] Rally segmentation, winner attribution and fault analysis
- [ ] Best-player and best-rally award scoring backed by evidence
- [ ] Tactical / deception / technique analysis with linked clips
- [ ] Live speech commentary and coaching engine
- [ ] Automatic highlight clip generation and trimming
- [ ] Full video/photo backup and restore workflow

This status intentionally distinguishes working prototype functionality from AI capabilities that still need to be engineered and validated.

## First real-video trial (2026-12-14)

- Processed uploaded `IMG_0436.mp4`: 246.63s, 910x512, 30 FPS, 7,399 frames.
- Added `vision/analyze_video.py`, a reproducible OpenCV HOG person-proposal baseline, and trial outputs under `vision/trial_IMG_0436/`.
- 124 samples at 2-second intervals produced 0–7 generic person proposals (mean 3.42). The boxes are noisy and include adjacent-court/side-line people; they are not stable player IDs.
- Added `vision/TRIAL_IMG_0436.md` with limitations and next requirements.
- New requirement exposed by this trial: support manual target-court selection when more than one court is visible. This selector has now been added to the live camera screen; it stores the selected region with the match.
- Shuttle tracking, named-player identification, point attribution and AI awards remain unimplemented; do not infer them from this baseline.


## Single-court video trial + v0.3 update (2026-12-14)

- Processed uploaded `IMG_0426.mp4`: 207.10 seconds, 910x512, 30 FPS, 6,213 frames.
- Treated the fixed camera view as one court and used the full frame for the first pass.
- Added `vision/analyze_match.py`: HOG person proposals plus nearest-centre short-lived track candidates and rough pixel movement summaries.
- Result: 139 samples at 1.5-second intervals; 1–5 person proposals/sample (mean 2.79); 33 temporary track candidates. These are not verified player identities.
- Added an overlay preview and CSV/JSON diagnostics in `vision/trial_IMG_0426/`.
- Added a manual annotation workflow: 79 video frames, local HTML labeler, YOLO exporter, and optional Ultralytics training entry point. No custom model was trained because this clip has no ground-truth labels; boxes must be manually labelled first.
- Updated live match court selection: default full-frame single-court view, with a manual smaller court-area option.
- App version bumped to 0.3.0 and service-worker cache updated.

### Current boundary

Still not implemented: badminton-trained player detection/re-identification, shuttlecock tracking, shot classification, hit attribution, rally/point segmentation, winner/fault analysis, awards, tactical interpretation, live commentary, and automatic clip extraction. The new CV script is an experimental proposal/track baseline only.
