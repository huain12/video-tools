# Third-party notices

- **lamejs 1.2.1** (MP3 encoding, loaded lazily from CDN only on the Video to MP3 tool) — LGPL-3.0. https://github.com/zhuker/lamejs
- GIF encoder and WAV encoder in `assets/js/video-core.js` are original code written for this project (MIT).
- No FFmpeg.wasm is used: it needs cross-origin isolation headers that GitHub Pages cannot set, and its multi-megabyte core is heavy on mobile. Processing uses native Canvas captureStream + MediaRecorder + Web Audio instead.
