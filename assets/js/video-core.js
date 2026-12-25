/* Video Tools Hub — pure logic helpers (browser + Node testable). MIT. */
(function (root) {
  'use strict';
  function parseTime(v) {
    if (typeof v === 'number') return isFinite(v) && v >= 0 ? v : NaN;
    if (!v) return NaN;
    v = String(v).trim();
    if (/^\d+(\.\d+)?$/.test(v)) return parseFloat(v);
    var m = v.match(/^(?:(\d+):)?([0-5]?\d):([0-5]?\d(?:\.\d+)?)$/);
    if (!m) return NaN;
    return (parseInt(m[1] || '0', 10) * 3600) + (parseInt(m[2], 10) * 60) + parseFloat(m[3]);
  }
  function formatTime(s) {
    if (!isFinite(s) || s < 0) s = 0;
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    var ss = (sec < 10 ? '0' : '') + sec.toFixed(1);
    return (h > 0 ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + ss;
  }
  function clampRange(start, end, duration) {
    start = Math.max(0, Math.min(isFinite(start) ? start : 0, duration));
    end = Math.max(0, Math.min(isFinite(end) && end > 0 ? end : duration, duration));
    if (end <= start) end = Math.min(duration, start + 0.1);
    return { start: start, end: end, length: end - start };
  }
  /* Crop rectangle in source pixels from fractional overlay (0..1). */
  function cropMath(frac, srcW, srcH) {
    var x = Math.round(Math.max(0, Math.min(0.95, frac.x)) * srcW);
    var y = Math.round(Math.max(0, Math.min(0.95, frac.y)) * srcH);
    var w = Math.round(Math.max(0.05, Math.min(1 - frac.x, frac.w)) * srcW);
    var h = Math.round(Math.max(0.05, Math.min(1 - frac.y, frac.h)) * srcH);
    w = Math.max(2, Math.min(srcW - x, w)); h = Math.max(2, Math.min(srcH - y, h));
    return { x: x, y: y, w: w - (w % 2), h: h - (h % 2) };
  }
  /* Fit src into target box preserving aspect; even dimensions for codecs. */
  function resizeAspect(srcW, srcH, targetW, targetH) {
    var scale = Math.min(targetW / srcW, targetH ? targetH / srcH : Infinity);
    if (!targetH) scale = targetW / srcW;
    var w = Math.max(2, Math.round(srcW * scale)), h = Math.max(2, Math.round(srcH * scale));
    return { w: w - (w % 2) || 2, h: h - (h % 2) || 2, scale: scale };
  }
  function presetSize(preset, srcW, srcH) {
    var map = { '2160': 3840, '1440': 2560, '1080': 1920, '720': 1280, '480': 854, '360': 640, '240': 426 };
    if (preset === 'original' || !map[preset]) return { w: srcW - (srcW % 2), h: srcH - (srcH % 2) };
    var long = Math.max(srcW, srcH);
    if (long <= map[preset]) return { w: srcW - (srcW % 2), h: srcH - (srcH % 2) };
    return resizeAspect(srcW, srcH, srcW >= srcH ? map[preset] : Math.round(map[preset] * srcW / srcH),
      srcW >= srcH ? Math.round(map[preset] * srcH / srcW) : map[preset]);
  }
  /* Suggested video bitrate (bps) for resolution + quality level. */
  function bitrateCalc(w, h, quality) {
    var px = w * h;
    var bpp = { low: 0.04, medium: 0.08, high: 0.14, max: 0.22 }[quality] || 0.08;
    var bps = Math.round(px * 30 * bpp);
    return Math.max(100000, Math.min(20000000, bps));
  }
  function estimateBytes(bitrateBps, seconds) { return Math.round(bitrateBps / 8 * seconds); }
  /* GIF frame plan: timestamps to capture + per-frame delay in centiseconds. */
  function gifFrameTiming(start, end, fps) {
    fps = Math.max(1, Math.min(30, fps || 10));
    var frames = [], t = start, step = 1 / fps;
    while (t < end - 1e-6 && frames.length < 600) { frames.push(+t.toFixed(3)); t += step; }
    return { frames: frames, delayCs: Math.max(2, Math.round(100 / fps)), count: frames.length };
  }
  function fadeAlpha(t, start, end, fadeIn, fadeOut) {
    var a = 1;
    if (fadeIn > 0 && t - start < fadeIn) a = Math.min(a, Math.max(0, (t - start) / fadeIn));
    if (fadeOut > 0 && end - t < fadeOut) a = Math.min(a, Math.max(0, (end - t) / fadeOut));
    return a;
  }
  function formatBytes(n) {
    if (!isFinite(n) || n < 0) return '—';
    var u = ['B', 'KB', 'MB', 'GB'], i = 0;
    while (n >= 1024 && i < 3) { n /= 1024; i++; }
    return n.toFixed(i ? 2 : 0) + ' ' + u[i];
  }
  /* ---- Minimal GIF89a encoder: 3-3-2 palette + LZW. Original code, MIT. ---- */
  function gifEncode(frames, width, height, delayCs) {
    var palette = [];
    for (var i = 0; i < 256; i++) {
      var r = (i >> 5) & 7, g = (i >> 2) & 7, b = i & 3;
      palette.push(Math.round(r * 255 / 7), Math.round(g * 255 / 7), Math.round(b * 255 / 3));
    }
    var out = [];
    function pushStr(s) { for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i)); }
    function push16(v) { out.push(v & 255, (v >> 8) & 255); }
    pushStr('GIF89a'); push16(width); push16(height);
    out.push(0xF7, 0, 0);
    for (i = 0; i < 768; i++) out.push(palette[i]);
    pushStr('\x21\xFF\x0BNETSCAPE2.0\x03\x01\x00\x00\x00'); // loop forever
    frames.forEach(function (rgba) {
      out.push(0x21, 0xF9, 4, 0); push16(delayCs); out.push(0, 0);
      out.push(0x2C); push16(0); push16(0); push16(width); push16(height); out.push(0);
      var idx = new Uint8Array(width * height);
      for (var p = 0, j = 0; p < idx.length; p++, j += 4) {
        idx[p] = ((rgba[j] >> 5) << 5) | ((rgba[j + 1] >> 5) << 2) | (rgba[j + 2] >> 6);
      }
      out.push(8); // min code size
      var compressed = lzw(idx, 8);
      for (var o = 0; o < compressed.length; o += 255) {
        var chunk = compressed.slice(o, o + 255);
        out.push(chunk.length);
        for (var k = 0; k < chunk.length; k++) out.push(chunk[k]);
      }
      out.push(0);
    });
    out.push(0x3B);
    return new Uint8Array(out);
  }
  function lzw(indices, minCode) {
    var clear = 1 << minCode, eoi = clear + 1;
    var bytes = [], cur = 0, curBits = 0;
    function emit(code, size) {
      cur |= code << curBits; curBits += size;
      while (curBits >= 8) { bytes.push(cur & 255); cur >>= 8; curBits -= 8; }
    }
    var dict, nextCode, codeSize;
    function reset() { dict = new Map(); nextCode = eoi + 1; codeSize = minCode + 1; }
    reset(); emit(clear, codeSize);
    var prefix = indices[0];
    for (var i = 1; i < indices.length; i++) {
      var k = indices[i], key = prefix * 256 + k;
      if (dict.has(key)) { prefix = dict.get(key); continue; }
      emit(prefix, codeSize);
      if (nextCode < 4096) {
        dict.set(key, nextCode++);
        if (nextCode - 1 === (1 << codeSize) && codeSize < 12) codeSize++;
      } else { emit(clear, codeSize); reset(); }
      prefix = k;
    }
    emit(prefix, codeSize); emit(eoi, codeSize);
    if (curBits > 0) bytes.push(cur & 255);
    return bytes;
  }
  /* WAV (16-bit PCM) encode from channel Float32Arrays. */
  function wavEncode(channels, sampleRate) {
    var nCh = channels.length, len = channels[0].length;
    var buf = new ArrayBuffer(44 + len * nCh * 2), v = new DataView(buf);
    function str(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
    str(0, 'RIFF'); v.setUint32(4, 36 + len * nCh * 2, true); str(8, 'WAVEfmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nCh, true);
    v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * nCh * 2, true);
    v.setUint16(32, nCh * 2, true); v.setUint16(34, 16, true); str(36, 'data');
    v.setUint32(40, len * nCh * 2, true);
    var o = 44;
    for (var i = 0; i < len; i++) for (var c = 0; c < nCh; c++) {
      var s = Math.max(-1, Math.min(1, channels[c][i]));
      v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7FFF, true); o += 2;
    }
    return new Uint8Array(buf);
  }
  var api = { parseTime: parseTime, formatTime: formatTime, clampRange: clampRange,
    cropMath: cropMath, resizeAspect: resizeAspect, presetSize: presetSize,
    bitrateCalc: bitrateCalc, estimateBytes: estimateBytes, gifFrameTiming: gifFrameTiming,
    fadeAlpha: fadeAlpha, formatBytes: formatBytes, gifEncode: gifEncode, wavEncode: wavEncode };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.VideoCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
