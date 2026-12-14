# First-build checks

- JavaScript parser check after target-court selector changes: `node --check app.js` — passed.
- Python syntax check: `python3 -m py_compile vision/analyze_video.py` — passed.
- Video baseline trial on `IMG_0436.mp4`: 124 two-second samples processed successfully; result JSON and annotated proposal sheet generated.
- JSON parse check: `manifest.webmanifest` — passed.
- HTML-to-JS static ID reference scan — only reports `shareVideoBtn`, `shareReportBtn`, and `videoPreviewSlot`, which are dynamically inserted in the match-detail screen by design.
- Static files and icon assets verified in the project directory.

Not yet verified on physical iPhone or Android hardware: browser camera permission, actual 4K/60 and 1080p/60 availability, long-session storage quota, video codec/playback compatibility, native share sheets and PWA installation. Those require device testing over HTTPS.


## v0.3 checks (2026-12-14)

- `node --check app.js` — passed after adding single-court full-frame default and court-area controls.
- `python3 -m py_compile vision/analyze_match.py vision/prepare_training_data.py vision/export_yolo.py vision/train_detector.py` — passed.
- `vision/analyze_match.py` on `IMG_0426.mp4` — passed: 139 samples, 1–5 generic person proposals/sample (mean 2.79), 33 temporary track candidates, JSON/CSV/preview written.
- `vision/prepare_training_data.py` on `IMG_0426.mp4` — passed: 79 evenly spaced frames extracted; offline annotation tool generated.
- `vision/export_yolo.py` — smoke-tested on a temporary two-image labelled dataset; train/validation folders and dataset YAML were created successfully. This was a script smoke test, not a model training run.
- `manifest.webmanifest` — valid JSON.
- Not performed: Ultralytics training, because this upload has no manual ground-truth labels; live iPhone/Android testing; camera 4K/60 device verification.
- Frame-labeler inline JavaScript extracted from the generated HTML and checked with `node --check` — passed.
- Browser-based end-to-end UI test was attempted with headless Chromium but blocked by the container's browser network policy; physical iPhone/Android tests remain outstanding.
