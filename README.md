# BD 3D Map

A 3D navigation map of Bangladesh for Android.

- Apple-Maps-style 3D: real-width asphalt roads with lane markings, footpaths and bridge shadows; buildings with windows and rooftops (lit windows at night); round 3D trees filling parks and forests; hills (terrain); tilt and rotate with two fingers
- Views: 3D, driving (follows behind the vehicle), side, top
- Live GPS tracking, speedometer, speed warning, trip distance, max and average speed, a trail of where you drove
- Search places (OpenStreetMap), routes and turn-by-turn directions with Bangla voice guidance
- Traffic signals, police, speed / AI / CCTV cameras from OpenStreetMap, with voice warnings when one is ahead
- Live weather (Open-Meteo): falling rain, storm flashes, fog, sunshine, dusk and night lighting that follows the real sun
- Rain radar (RainViewer)
- Live traffic jams via TomTom (paste a free API key in settings)

## Download

Open the **Releases** page of this repository on your phone and download the newest `.apk`.

## How the APK is built

Every push to `main` runs `.github/workflows/build.yml`, which builds a signed APK and publishes it as a GitHub Release. The app checks the latest release and offers the update in-app.

The first build creates the signing key and saves it in `keystore/`. That key is what lets each new APK install over the old one. Keep it; if it changes, the app has to be uninstalled before the new one installs.

## Edit the app

All of the app is in `www/` (`index.html`, `app.js`). Change those, push, and a new APK appears under Releases a few minutes later.
