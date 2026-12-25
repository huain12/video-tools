/* Video Tools Hub editor engine. Browser-local processing only.
   Video export: Canvas captureStream + MediaRecorder (realtime).
   Audio extract: Web Audio decode; MP3 via lamejs (lazy CDN, LGPL). */
(function () {
  'use strict';
  var VC = window.VideoCore;
  // theme + search (all pages)
  var tb = document.getElementById('themeBtn');
  function syncThemeBtn() { if (tb) tb.textContent = document.documentElement.getAttribute('data-theme') === 'dark' ? '☀️ Light' : '🌙 Dark'; }
  if (tb) tb.addEventListener('click', function () {
    var d = document.documentElement.getAttribute('data-theme') === 'dark';
    document.documentElement.setAttribute('data-theme', d ? 'light' : 'dark');
    try { localStorage.setItem('vth-theme', d ? 'light' : 'dark'); } catch (e) {}
    syncThemeBtn();
  });
  syncThemeBtn();
  var search = document.getElementById('search');
  if (search) search.addEventListener('input', function () {
    var q = search.value.trim().toLowerCase(), any = false;
    document.querySelectorAll('#allGrid .card').forEach(function (c) {
      var show = !q || c.getAttribute('data-name').indexOf(q) >= 0;
      c.style.display = show ? '' : 'none'; if (show) any = true;
    });
    var nr = document.getElementById('noResults'); if (nr) nr.hidden = any;
  });

  var root = document.getElementById('editor');
  if (!root) return;
  var tool = root.getAttribute('data-tool');
  var $ = function (id) { return document.getElementById(id); };
  var drop = $('drop'), fileInput = $('fileInput'), video = $('preview'),
      info = $('fileInfo'), statusEl = $('status'), result = $('result'),
      processBtn = $('processBtn'), cancelBtn = $('cancelBtn'),
      startRange = $('startRange'), endRange = $('endRange'),
      startTime = $('startTime'), endTime = $('endTime');
  var files = [], currentURL = null, cancelled = false, processing = false;
  var cropFrac = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };

  function setStatus(msg, isError) {
    statusEl.textContent = msg || '';
    statusEl.className = 'status' + (isError ? ' error' : '');
  }
  function compat() {
    var okRec = typeof MediaRecorder !== 'undefined';
    var okCap = !!(HTMLCanvasElement.prototype.captureStream);
    var okAudio = !!(window.AudioContext || window.webkitAudioContext);
    return { okRec: okRec, okCap: okCap, okAudio: okAudio,
      mp4: okRec && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported('video/mp4') };
  }
  var cp = compat();
  var needsRecorder = ['trimmer','merger','cropper','resizer','compressor','speed','rotator','volume','mute','fade'].indexOf(tool) >= 0;
  if (needsRecorder && (!cp.okRec || !cp.okCap)) {
    setStatus('This browser cannot export video (MediaRecorder/canvas capture is missing). Please try a recent Chrome, Edge or Firefox on desktop or Android. No file was processed.', true);
    processBtn.disabled = true;
  }
  function pickMime() {
    var types = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    for (var i = 0; i < types.length; i++) if (MediaRecorder.isTypeSupported(types[i])) return types[i];
    return '';
  }

  function acceptFiles(list) {
    var arr = Array.prototype.slice.call(list || []).filter(function (f) {
      return /^video\//.test(f.type) || /\.(mp4|webm|mov|m4v|mkv|avi)$/i.test(f.name);
    });
    if (!arr.length) { setStatus('Please choose a video file (MP4, WebM or MOV work best in the browser).', true); return; }
    if (tool === 'merger') files = files.concat(arr); else files = [arr[0]];
    var total = files.reduce(function (a, f) { return a + f.size; }, 0);
    if (total > 500 * 1024 * 1024) setStatus('Warning: very large file (' + VC.formatBytes(total) + '). Browser export is realtime and may run out of memory on mobile — a shorter or smaller clip is safer.', true);
    else if (total > 100 * 1024 * 1024) setStatus('Large file (' + VC.formatBytes(total) + '). Export runs in realtime, so it will take about as long as the clip itself.');
    else setStatus('');
    loadPreview(files[0]);
    renderFileList();
    result.innerHTML = '';
  }
  function loadPreview(file) {
    if (currentURL) URL.revokeObjectURL(currentURL);
    currentURL = URL.createObjectURL(file);
    video.src = currentURL; video.hidden = false;
    $('stage').hidden = false;
    video.onloadedmetadata = function () {
      var d = video.duration;
      info.textContent = file.name + ' • ' + VC.formatBytes(file.size) + ' • ' +
        video.videoWidth + '×' + video.videoHeight + ' • ' + VC.formatTime(d);
      [startRange, endRange].forEach(function (r) { if (r) { r.max = d; r.step = 0.1; } });
      if (startRange) startRange.value = 0;
      if (endRange) endRange.value = d;
      if (startTime) startTime.value = '0:00.0';
      if (endTime) endTime.value = VC.formatTime(d);
      positionCrop();
      updateEstimate();
    };
    video.onerror = function () {
      setStatus('This file could not be opened by your browser. The codec may be unsupported (for example some MKV/AVI or HEVC files). Try an MP4 (H.264) or WebM file.', true);
    };
  }
  function renderFileList() {
    var list = $('fileList'); if (!list) return;
    list.innerHTML = '';
    files.forEach(function (f, i) {
      var li = document.createElement('li');
      li.innerHTML = '<span></span><span class="rowbtns">' +
        '<button type="button" data-act="up" aria-label="Move up">↑</button>' +
        '<button type="button" data-act="down" aria-label="Move down">↓</button>' +
        '<button type="button" data-act="del" aria-label="Remove">✕</button></span>';
      li.firstChild.textContent = (i + 1) + '. ' + f.name + ' (' + VC.formatBytes(f.size) + ')';
      li.addEventListener('click', function (e) {
        var act = e.target.getAttribute('data-act'); if (!act) return;
        if (act === 'del') files.splice(i, 1);
        if (act === 'up' && i > 0) { var t = files[i - 1]; files[i - 1] = files[i]; files[i] = t; }
        if (act === 'down' && i < files.length - 1) { var t2 = files[i + 1]; files[i + 1] = files[i]; files[i] = t2; }
        renderFileList(); if (files[0]) loadPreview(files[0]);
      });
      list.appendChild(li);
    });
  }
  drop.addEventListener('click', function (e) { if (e.target.tagName !== 'INPUT') fileInput.click(); });
  drop.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } });
  ['dragover', 'dragenter'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { acceptFiles(e.dataTransfer.files); });
  fileInput.addEventListener('change', function () { acceptFiles(fileInput.files); fileInput.value = ''; });
  $('resetBtn').addEventListener('click', function () {
    files = []; video.removeAttribute('src'); video.load();
    $('stage').hidden = true; info.textContent = ''; result.innerHTML = '';
    renderFileList(); setStatus('');
  });

  function range() {
    var d = video.duration || 0;
    var s = startTime ? VC.parseTime(startTime.value) : 0;
    var e = endTime ? VC.parseTime(endTime.value) : d;
    return VC.clampRange(s, e, d);
  }
  function syncRange(fromSlider) {
    if (!video.duration) return;
    if (fromSlider) {
      startTime.value = VC.formatTime(parseFloat(startRange.value));
      endTime.value = VC.formatTime(parseFloat(endRange.value));
    } else {
      var r = range();
      if (startRange) startRange.value = r.start;
      if (endRange) endRange.value = r.end;
    }
    updateEstimate();
  }
  if (startRange) [startRange, endRange].forEach(function (r) { r.addEventListener('input', function () { syncRange(true); }); });
  if (startTime) [startTime, endTime].forEach(function (t) { t.addEventListener('change', function () { syncRange(false); }); });
  var previewSel = $('previewSel');
  if (previewSel) previewSel.addEventListener('click', function () {
    var r = range(); video.currentTime = r.start; video.play();
    var stop = function () { if (video.currentTime >= r.end) { video.pause(); video.removeEventListener('timeupdate', stop); } };
    video.addEventListener('timeupdate', stop);
  });

  /* crop overlay */
  var cropBox = $('cropBox');
  function positionCrop() {
    if (!cropBox || video.hidden) return;
    cropBox.style.left = (cropFrac.x * 100) + '%'; cropBox.style.top = (cropFrac.y * 100) + '%';
    cropBox.style.width = (cropFrac.w * 100) + '%'; cropBox.style.height = (cropFrac.h * 100) + '%';
  }
  if (cropBox) {
    var drag = null;
    cropBox.addEventListener('pointerdown', function (e) {
      drag = { mode: e.target.classList.contains('handle') ? 'resize' : 'move',
        x: e.clientX, y: e.clientY, f: Object.assign({}, cropFrac),
        rect: video.getBoundingClientRect() };
      cropBox.setPointerCapture(e.pointerId); e.preventDefault();
    });
    cropBox.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = (e.clientX - drag.x) / drag.rect.width, dy = (e.clientY - drag.y) / drag.rect.height;
      if (drag.mode === 'move') {
        cropFrac.x = Math.max(0, Math.min(1 - cropFrac.w, drag.f.x + dx));
        cropFrac.y = Math.max(0, Math.min(1 - cropFrac.h, drag.f.y + dy));
      } else {
        cropFrac.w = Math.max(0.08, Math.min(1 - cropFrac.x, drag.f.w + dx));
        cropFrac.h = Math.max(0.08, Math.min(1 - cropFrac.y, drag.f.h + dy));
      }
      positionCrop();
    });
    cropBox.addEventListener('pointerup', function () { drag = null; });
    document.querySelectorAll('[data-aspect]').forEach(function (b) {
      b.addEventListener('click', function () {
        var a = b.getAttribute('data-aspect');
        if (a === 'free') { cropFrac = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 }; }
        else {
          var p = a.split(':').map(Number), target = p[0] / p[1];
          var va = video.videoWidth / video.videoHeight;
          if (target > va) { cropFrac = { x: 0, y: (1 - va / target) / 2, w: 1, h: va / target }; }
          else { cropFrac = { x: (1 - target / va) / 2, y: 0, w: target / va, h: 1 }; }
        }
        positionCrop();
      });
    });
  }

  function opt(id, def) { var el = $(id); return el ? el.value : def; }
  function updateEstimate() {
    var el = $('estimate'); if (!el || !video.videoWidth) return;
    var size = outputSize(), r = range();
    var bps = VC.bitrateCalc(size.w, size.h, opt('quality', 'medium'));
    el.textContent = 'Output: ' + size.w + '×' + size.h + ' • about ' +
      VC.formatBytes(VC.estimateBytes(bps + 128000, r.length / speedVal())) + ' (estimate) • export takes ~' +
      VC.formatTime(r.length / speedVal()) + ' (realtime)';
  }
  function speedVal() { return tool === 'speed' ? parseFloat(opt('speed', '1')) || 1 : 1; }
  function outputSize() {
    var w = video.videoWidth, h = video.videoHeight;
    if (tool === 'cropper' || tool === 'thumbnail') { var c = VC.cropMath(cropFrac, w, h); return { w: c.w, h: c.h }; }
    if (tool === 'rotator') { var deg = parseInt(opt('rotate', '90'), 10); return deg === 180 ? { w: w, h: h } : { w: h, h: w }; }
    if (tool === 'resizer') {
      var preset = opt('preset', 'original');
      if (preset !== 'custom') return VC.presetSize(preset, w, h);
      var cw = parseInt(opt('customW', ''), 10), ch = parseInt(opt('customH', ''), 10);
      if (cw && ch) return { w: cw - cw % 2, h: ch - ch % 2 };
      if (cw) return VC.resizeAspect(w, h, cw, 0);
      return { w: w, h: h };
    }
    if (tool === 'compressor') return VC.presetSize(opt('preset', '720'), w, h);
    return { w: w - w % 2, h: h - h % 2 };
  }
  ['quality', 'preset', 'speed', 'rotate', 'customW', 'customH'].forEach(function (id) {
    var el = $(id); if (el) el.addEventListener('change', updateEstimate);
  });

  function showResult(blob, filename, note) {
    var url = URL.createObjectURL(blob);
    var isVideo = /^video/.test(blob.type), isImage = /^image/.test(blob.type), isAudio = /^audio/.test(blob.type);
    result.innerHTML = '<h3>Done — your file is ready</h3>' +
      (isVideo ? '<video controls playsinline src="' + url + '"></video>' : '') +
      (isImage ? '<img alt="Processed image preview" src="' + url + '">' : '') +
      (isAudio ? '<audio controls src="' + url + '"></audio>' : '') +
      '<p>Output size: <strong>' + VC.formatBytes(blob.size) + '</strong>' +
      (files[0] ? ' (original ' + VC.formatBytes(files[0].size) + ')' : '') + (note ? ' • ' + note : '') + '</p>' +
      '<a class="btn primary big" download="' + filename + '" href="' + url + '">⬇ Download ' + filename + '</a>';
    setStatus('Processing complete. Preview the result above, then download it.');
    result.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function baseName() { return (files[0] ? files[0].name.replace(/\.[^.]+$/, '') : 'video').replace(/[^\w-]+/g, '-'); }

  cancelBtn.addEventListener('click', function () { cancelled = true; setStatus('Cancelling…'); });

  /* ---- realtime canvas export for one or more clips ---- */
  function exportVideo(clips) {
    return new Promise(function (resolve, reject) {
      var size = outputSize();
      var canvas = document.createElement('canvas'); canvas.width = size.w; canvas.height = size.h;
      var ctx = canvas.getContext('2d');
      var stream = canvas.captureStream(30);
      var audioCtx = null, gain = null;
      var wantAudio = tool !== 'mute';
      var vol = tool === 'volume' ? (parseFloat(opt('volume', '150')) || 100) / 100 : 1;
      if (wantAudio && cp.okAudio) {
        try {
          audioCtx = new (window.AudioContext || window.webkitAudioContext)();
          var src = audioCtx.createMediaElementSource(video);
          gain = audioCtx.createGain(); gain.gain.value = vol;
          var dest = audioCtx.createMediaStreamDestination();
          src.connect(gain); gain.connect(dest); gain.connect(audioCtx.destination);
          dest.stream.getAudioTracks().forEach(function (t) { stream.addTrack(t); });
        } catch (e) { audioCtx = null; }
      }
      var mime = pickMime();
      var bps = VC.bitrateCalc(size.w, size.h, opt('quality', tool === 'compressor' ? 'low' : 'medium'));
      if (tool === 'compressor') {
        var custom = parseInt(opt('bitrate', ''), 10);
        if (custom > 0) bps = custom * 1000;
      }
      var rec;
      try { rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: bps, audioBitsPerSecond: 128000 }); }
      catch (e) { reject(new Error('MediaRecorder could not start in this browser: ' + e.message)); return; }
      var chunks = [];
      rec.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
      rec.onstop = function () {
        video.pause(); video.playbackRate = 1;
        if (cancelled) { reject(new Error('cancelled')); return; }
        var type = (mime || 'video/webm').split(';')[0];
        resolve({ blob: new Blob(chunks, { type: type }), ext: type === 'video/mp4' ? 'mp4' : 'webm' });
      };
      var clipIndex = 0, raf = 0;
      function draw() {
        var w = video.videoWidth, h = video.videoHeight;
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, size.w, size.h);
        if (tool === 'cropper') {
          var c = VC.cropMath(cropFrac, w, h);
          ctx.drawImage(video, c.x, c.y, c.w, c.h, 0, 0, size.w, size.h);
        } else if (tool === 'rotator') {
          var deg = parseInt(opt('rotate', '90'), 10);
          ctx.save(); ctx.translate(size.w / 2, size.h / 2); ctx.rotate(deg * Math.PI / 180);
          ctx.drawImage(video, -w / 2, -h / 2, w, h); ctx.restore();
        } else {
          ctx.drawImage(video, 0, 0, size.w, size.h);
        }
        if (tool === 'fade') {
          var r = range(), a = VC.fadeAlpha(video.currentTime, r.start, r.end,
            parseFloat(opt('fadeIn', '1')) || 0, parseFloat(opt('fadeOut', '1')) || 0);
          if (a < 1) { ctx.fillStyle = 'rgba(0,0,0,' + (1 - a).toFixed(3) + ')'; ctx.fillRect(0, 0, size.w, size.h); }
          if (gain) gain.gain.value = a;
        }
        if (!cancelled && processing) raf = requestAnimationFrame(draw);
      }
      function playClip() {
        if (cancelled) { try { rec.stop(); } catch (e) {} return; }
        if (clipIndex >= clips.length) { cancelAnimationFrame(raf); try { rec.stop(); } catch (e) {} return; }
        var clip = clips[clipIndex];
        var url = URL.createObjectURL(clip.file);
        video.src = url;
        video.onloadedmetadata = function () {
          var r = clip.range || VC.clampRange(0, video.duration, video.duration);
          video.currentTime = r.start;
          video.playbackRate = speedVal();
          video.muted = false;
          var begin = function () {
            video.removeEventListener('seeked', begin);
            if (clipIndex === 0) { rec.start(250); draw(); }
            video.play().catch(function (e) { reject(new Error('Playback was blocked: ' + e.message)); });
            var watch = setInterval(function () {
              var pct = Math.min(100, Math.round((video.currentTime - r.start) / Math.max(0.1, r.length) * 100));
              setStatus('Processing clip ' + (clipIndex + 1) + ' of ' + clips.length + ' — ' + pct +
                '% (realtime export, keep this tab in front)');
              if (cancelled || video.currentTime >= r.end || video.ended) {
                clearInterval(watch); video.pause(); URL.revokeObjectURL(url);
                clipIndex++; playClip();
              }
            }, 200);
          };
          video.addEventListener('seeked', begin);
        };
        video.onerror = function () { reject(new Error('A clip could not be opened — unsupported codec in this browser.')); };
      }
      playClip();
    });
  }

  function seekTo(t) {
    return new Promise(function (res) {
      var done = function () { video.removeEventListener('seeked', done); res(); };
      video.addEventListener('seeked', done);
      video.currentTime = Math.max(0, Math.min(t, (video.duration || 0) - 0.05));
      setTimeout(res, 1500);
    });
  }

  async function processGif() {
    var r = range(), fps = parseInt(opt('fps', '10'), 10) || 10;
    var outW = parseInt(opt('gifWidth', '480'), 10) || 480;
    var plan = VC.gifFrameTiming(r.start, r.end, fps);
    if (plan.count > 300) throw new Error('That selection makes ' + plan.count + ' frames. Shorten the clip or lower the frame rate (max 300 frames).');
    var size = VC.resizeAspect(video.videoWidth, video.videoHeight, Math.min(outW, video.videoWidth), 0);
    var canvas = document.createElement('canvas'); canvas.width = size.w; canvas.height = size.h;
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    var frames = [];
    for (var i = 0; i < plan.frames.length; i++) {
      if (cancelled) throw new Error('cancelled');
      await seekTo(plan.frames[i]);
      ctx.drawImage(video, 0, 0, size.w, size.h);
      frames.push(ctx.getImageData(0, 0, size.w, size.h).data);
      setStatus('Capturing GIF frame ' + (i + 1) + ' of ' + plan.frames.length + '…');
    }
    setStatus('Encoding GIF…');
    var bytes = VC.gifEncode(frames, size.w, size.h, plan.delayCs);
    showResult(new Blob([bytes], { type: 'image/gif' }), baseName() + '.gif',
      size.w + '×' + size.h + ', ' + plan.count + ' frames at ' + fps + ' fps');
  }

  async function decodeAudio() {
    if (!cp.okAudio) throw new Error('Web Audio is not available in this browser.');
    var buf = await files[0].arrayBuffer();
    var ctx = new (window.AudioContext || window.webkitAudioContext)();
    try { return await ctx.decodeAudioData(buf); }
    catch (e) { throw new Error('The audio track could not be decoded. The video may have no audio, or use a codec this browser cannot decode (try MP4/AAC or WebM/Opus).'); }
    finally { ctx.close(); }
  }
  function slicedChannels(buffer) {
    var r = range(), sr = buffer.sampleRate;
    var from = Math.floor(r.start * sr), to = Math.min(buffer.length, Math.ceil(r.end * sr));
    var chans = [];
    for (var c = 0; c < Math.min(2, buffer.numberOfChannels); c++) {
      chans.push(buffer.getChannelData(c).slice(from, to));
    }
    return { chans: chans, sampleRate: sr };
  }
  async function processWav() {
    setStatus('Decoding audio track…');
    var buffer = await decodeAudio(), s = slicedChannels(buffer);
    var bytes = VC.wavEncode(s.chans, s.sampleRate);
    showResult(new Blob([bytes], { type: 'audio/wav' }), baseName() + '.wav',
      s.chans.length + ' channel(s), ' + s.sampleRate + ' Hz');
  }
  function loadLame() {
    return new Promise(function (resolve, reject) {
      if (window.lamejs) return resolve();
      var sc = document.createElement('script');
      sc.src = 'https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lame.min.js';
      sc.onload = resolve;
      sc.onerror = function () { reject(new Error('MP3 encoder library could not be loaded (network). WAV export works fully offline.')); };
      document.head.appendChild(sc);
    });
  }
  async function processMp3() {
    setStatus('Decoding audio track…');
    var buffer = await decodeAudio(), s = slicedChannels(buffer);
    setStatus('Loading MP3 encoder…');
    await loadLame();
    var kbps = parseInt(opt('kbps', '192'), 10) || 192;
    var enc = new window.lamejs.Mp3Encoder(s.chans.length, s.sampleRate, kbps);
    var to16 = function (f) {
      var out = new Int16Array(f.length);
      for (var i = 0; i < f.length; i++) { var v = Math.max(-1, Math.min(1, f[i])); out[i] = v < 0 ? v * 0x8000 : v * 0x7FFF; }
      return out;
    };
    var left = to16(s.chans[0]), right = s.chans[1] ? to16(s.chans[1]) : null;
    var parts = [];
    for (var i = 0; i < left.length; i += 1152) {
      if (cancelled) throw new Error('cancelled');
      var chunk = right ? enc.encodeBuffer(left.subarray(i, i + 1152), right.subarray(i, i + 1152))
                        : enc.encodeBuffer(left.subarray(i, i + 1152));
      if (chunk.length) parts.push(new Uint8Array(chunk));
      if (i % (1152 * 200) === 0) setStatus('Encoding MP3 — ' + Math.round(i / left.length * 100) + '%');
    }
    var end = enc.flush(); if (end.length) parts.push(new Uint8Array(end));
    showResult(new Blob(parts, { type: 'audio/mpeg' }), baseName() + '.mp3', kbps + ' kbps');
  }

  async function processFrame() {
    var t = parseFloat(opt('frameTime', '')); if (isNaN(t)) t = video.currentTime;
    await seekTo(t);
    var fmt = opt('imgFormat', 'png');
    var canvas = document.createElement('canvas');
    if (tool === 'thumbnail') {
      var c = VC.cropMath(cropFrac, video.videoWidth, video.videoHeight);
      var tw = parseInt(opt('thumbWidth', '1280'), 10) || 1280;
      var size = VC.resizeAspect(c.w, c.h, tw, 0);
      canvas.width = size.w; canvas.height = size.h;
      canvas.getContext('2d').drawImage(video, c.x, c.y, c.w, c.h, 0, 0, size.w, size.h);
    } else {
      canvas.width = video.videoWidth; canvas.height = video.videoHeight;
      canvas.getContext('2d').drawImage(video, 0, 0);
    }
    var blob = await new Promise(function (res) { canvas.toBlob(res, 'image/' + fmt, 0.92); });
    if (!blob) throw new Error('Frame capture failed in this browser.');
    showResult(blob, baseName() + '-frame.' + (fmt === 'jpeg' ? 'jpg' : 'png'),
      canvas.width + '×' + canvas.height + ' at ' + VC.formatTime(t));
  }

  processBtn.addEventListener('click', async function () {
    if (processing) return;
    if (!files.length) { setStatus('Choose a video first.', true); return; }
    if (!video.videoWidth) { setStatus('Wait for the video to load, then try again.', true); return; }
    cancelled = false; processing = true;
    processBtn.disabled = true; cancelBtn.hidden = false; result.innerHTML = '';
    try {
      if (tool === 'gif') await processGif();
      else if (tool === 'wav') await processWav();
      else if (tool === 'mp3') await processMp3();
      else if (tool === 'frame' || tool === 'thumbnail') await processFrame();
      else {
        var clips = tool === 'merger'
          ? files.map(function (f) { return { file: f, range: null }; })
          : [{ file: files[0], range: range() }];
        var out = await exportVideo(clips);
        showResult(out.blob, baseName() + '-' + tool + '.' + out.ext,
          out.ext.toUpperCase() + ' export' + (out.ext === 'webm' ? ' (this browser records WebM; MP4 recording is not supported here)' : ''));
        loadPreview(files[0]);
      }
    } catch (e) {
      if (e.message === 'cancelled') setStatus('Processing cancelled. No file was created.');
      else setStatus(e.message, true);
    } finally {
      processing = false; processBtn.disabled = false; cancelBtn.hidden = true;
    }
  });
})();
