# Video Tools Hub

Free online video editing and conversion — 15 tools, processed locally in the browser.
Live: https://huain12.github.io/video-tools/

## Tools
- [Video Trimmer](https://huain12.github.io/video-tools/tools/video-trimmer.html) — Cut a clip between start and end times.
- [Video Merger](https://huain12.github.io/video-tools/tools/video-merger.html) — Join multiple clips into one video.
- [Video Cropper](https://huain12.github.io/video-tools/tools/video-cropper.html) — Crop with a visual overlay box.
- [Video Resizer](https://huain12.github.io/video-tools/tools/video-resizer.html) — Resize to 1080p, 720p or custom size.
- [Video Compressor](https://huain12.github.io/video-tools/tools/video-compressor.html) — Reduce file size with quality controls.
- [Video Speed Changer](https://huain12.github.io/video-tools/tools/video-speed-changer.html) — Speed up or slow down playback.
- [Video to GIF](https://huain12.github.io/video-tools/tools/video-to-gif.html) — Convert a clip into an animated GIF.
- [Video to MP3](https://huain12.github.io/video-tools/tools/video-to-mp3.html) — Extract audio as an MP3 file.
- [Video to WAV](https://huain12.github.io/video-tools/tools/video-to-wav.html) — Extract uncompressed WAV audio.
- [Video Rotator](https://huain12.github.io/video-tools/tools/video-rotator.html) — Rotate 90°, 180° or 270°.
- [Video Volume Adjuster](https://huain12.github.io/video-tools/tools/video-volume-adjuster.html) — Make video audio louder or quieter.
- [Mute Video](https://huain12.github.io/video-tools/tools/mute-video.html) — Export video without any audio.
- [Video Frame Extractor](https://huain12.github.io/video-tools/tools/video-frame-extractor.html) — Save any frame as PNG or JPG.
- [Video Fade In / Fade Out](https://huain12.github.io/video-tools/tools/video-fade-in-out.html) — Add smooth fade effects.
- [Video Thumbnail Generator](https://huain12.github.io/video-tools/tools/video-thumbnail-generator.html) — Create a thumbnail from any frame.

## How it works / honest limitations
- Canvas `captureStream` + `MediaRecorder` for video export: **realtime** (a 60s clip takes ~60s), WebM output in most browsers, MP4 only where the browser supports recording it. Extensions are never faked.
- Web Audio `decodeAudioData` for MP3/WAV extraction; MP3 via lamejs (LGPL, lazy CDN).
- Original GIF89a encoder (3-3-2 palette + LZW) in `assets/js/video-core.js`.
- No FFmpeg.wasm: GitHub Pages cannot set the cross-origin isolation headers it needs, and the core is heavy on mobile.

## Deployment (GitHub Pages)
1. Create repo `video-tools`, add `.github/workflows/extract.yml`.
2. Upload `video-tools.zip` to the repo root — the workflow extracts it and commits.
3. Settings → Pages → Deploy from branch `main`, folder `/ (root)`.

## Google Search Console / Bing
1. GSC: add URL-prefix property `https://huain12.github.io/video-tools/`, verify with the HTML file method (place the file in repo root), submit `sitemap.xml`.
2. Bing Webmaster Tools: import the property from GSC, submit the same sitemap.

## Monetization
Adsterra only (10 iframe-isolated banners + Popunder + Social Bar per page, configured in `assets/ads-config.js`), kept separate from upload/process/download controls. GA4 `G-EQZFM4MF0B`.
