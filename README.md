# Slice Realm

First-person magical slicing game. Your phone camera tracks your whole body (MediaPipe Pose, runs in the browser):
your real hands become the blades, and stepping/twisting moves you through a small ruined, overgrown map. Everything is built from breakable bricks.

Pure static web app in `www/` (Three.js + MediaPipe loaded from CDN, so the first launch needs internet). No backend, no engine, tiny repo.

## Get an APK
**Code assist / any Capacitor builder:** upload this zip. The project is a Capacitor app (`capacitor.config.json`, web files in `www/`).
The Android manifest needs the camera permission and landscape:
- `<uses-permission android:name="android.permission.CAMERA" />`
- `android:screenOrientation="sensorLandscape"` on the main activity

**GitHub Actions (no tools needed):** push this folder to a repo, open Actions > "Build APK" > Run workflow, download `slice-realm-apk` (debug APK).

**Play in browser instead:** Settings > Pages > Source: GitHub Actions, then open the Pages link on your phone (HTTPS gives camera access).

## Controls
- Prop the phone up in landscape, step back until head-to-knees is visible, press Start, hold still for the 3 s calibration.
- Step toward / away from the phone = forward / back. Step sideways = strafe. Twist your shoulders = turn (tick "Flip turn" if it goes the wrong way).
- Swipe a hand fast across the screen to slice. Cut low through a wall and everything above falls.
- Reach toward the phone to extend your hand deeper into the world (longer reach).
- No camera: drag to slash, joystick to walk, arrow buttons to turn. Desktop: WASD, arrow keys, mouse drag.
- Slash too easy / hard? Use the "Slash sens" slider.
