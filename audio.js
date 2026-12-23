// cuse — 音（BGMの継ぎ目なしループ・ボイス・ボイス中はBGMを下げる）
const Snd = (() => {
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, master, bgmGain, voiceGain;
  let bgmNode = null, bgmSrc = '', voiceNode = null, wantBgm = null;
  const buffers = {}, loading = {};
  const BGM_VOL = 0.45, DUCK_VOL = 0.12, VOICE_VOL = 1.0;
  const cfg = (() => { try { return JSON.parse(localStorage.getItem('cuse.v1.sound')) || { bgm: true, voice: true }; } catch (e) { return { bgm: true, voice: true }; } })();
  const saveCfg = () => { try { localStorage.setItem('cuse.v1.sound', JSON.stringify(cfg)); } catch (e) {} };

  const init = () => {
    if (ctx || !AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.connect(ctx.destination);
    bgmGain = ctx.createGain(); bgmGain.gain.value = 0; bgmGain.connect(master);
    voiceGain = ctx.createGain(); voiceGain.gain.value = VOICE_VOL; voiceGain.connect(master);
  };
  const load = src => {
    if (buffers[src]) return Promise.resolve(buffers[src]);
    if (loading[src]) return loading[src];
    init(); if (!ctx) return Promise.resolve(null);
    loading[src] = fetch(src).then(r => r.arrayBuffer()).then(b => new Promise((ok, ng) => ctx.decodeAudioData(b, ok, ng)))
      .then(buf => (buffers[src] = buf)).catch(() => null);
    return loading[src];
  };
  const ramp = (g, v, t = 0.6) => { const n = ctx.currentTime; g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(g.gain.value, n); g.gain.linearRampToValueAtTime(v, n + t); };

  // iPhoneは画面をタップしないと音が出ないので、最初のタップで呼ぶ
  const unlock = () => {
    init(); if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume();
    const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0);
    if (wantBgm) playBgm(wantBgm, 0.8);
  };

  // def = { src, len }。前後0.2秒の余白を使って継ぎ目なくループ
  const playBgm = async (def, fade = 1.0) => {
    wantBgm = def;
    if (!ctx || ctx.state !== 'running') return;
    if (!cfg.bgm) { stopBgm(0.5); return; }
    if (bgmNode && bgmSrc === def.src) return;
    const buf = await load(def.src); if (!buf || wantBgm !== def) return;
    const old = bgmNode;
    if (old) { ramp(bgmGain, 0, fade * 0.6); setTimeout(() => { try { old.stop(); } catch (e) {} }, fade * 600 + 50); }
    const n = ctx.createBufferSource(); n.buffer = buf; n.loop = true;
    n.loopStart = 0.2; n.loopEnd = Math.min(buf.duration, 0.2 + def.len);
    n.connect(bgmGain);
    const go = () => { n.start(0, 0.2); bgmNode = n; bgmSrc = def.src; ramp(bgmGain, voiceNode ? DUCK_VOL : BGM_VOL, fade); };
    if (old) setTimeout(go, fade * 600); else go();
  };
  const stopBgm = (fade = 0.6) => {
    if (!bgmNode) return; const n = bgmNode; bgmNode = null; bgmSrc = '';
    ramp(bgmGain, 0, fade); setTimeout(() => { try { n.stop(); } catch (e) {} }, fade * 1000 + 50);
  };

  // ボイス。onSeg(i) で吹き出しの切り替え、終わったら onEnd
  let segTimers = [];
  const stopVoice = () => {
    segTimers.forEach(clearTimeout); segTimers = [];
    if (voiceNode) { const n = voiceNode; voiceNode = null; n.onended = null; try { n.stop(); } catch (e) {} if (bgmNode) ramp(bgmGain, BGM_VOL, 0.8); }
  };
  const playVoice = async (v, onSeg, onEnd) => {
    if (!cfg.voice || !ctx || ctx.state !== 'running') return false;
    const buf = await load(v.f); if (!buf) return false;
    stopVoice();
    const n = ctx.createBufferSource(); n.buffer = buf; n.connect(voiceGain);
    voiceNode = n; if (bgmNode) ramp(bgmGain, DUCK_VOL, 0.3);
    n.onended = () => { if (voiceNode === n) { voiceNode = null; if (bgmNode) ramp(bgmGain, BGM_VOL, 0.8); } onEnd && onEnd(); };
    n.start(0);
    v.s.forEach((sg, i) => segTimers.push(setTimeout(() => onSeg && onSeg(i, sg[1]), sg[0] * 1000)));
    return true;
  };

  // 声の大きさ（3Dの口の動きに使う）
  let an = null, wave = null;
  const level = () => { if (!ctx || !voiceNode) return 0; if (!an) { an = ctx.createAnalyser(); an.fftSize = 512; wave = new Uint8Array(512); voiceGain.connect(an); } an.getByteTimeDomainData(wave); let s = 0; for (const v of wave) s += Math.abs(v - 128); return s / 512 / 128; };

  return {
    level, unlock, playBgm, stopBgm, playVoice, stopVoice, load,
    get ready() { return !!ctx && ctx.state === 'running'; },
    get ctx() { init(); return ctx; },
    get out() { init(); return master; },
    get cfg() { return cfg; },
    set(k, v) { cfg[k] = v; saveCfg(); if (k === 'bgm') { if (v && wantBgm) playBgm(wantBgm, 0.8); else if (!v) stopBgm(); } if (k === 'voice' && !v) stopVoice(); },
  };
})();
