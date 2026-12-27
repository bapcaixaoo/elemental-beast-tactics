import { useGameStore } from '../store/gameStore';

interface AudioManifest {
  bgm: Record<string, string>;
  sfx: Record<string, string>;
  ui: Record<string, string>;
}

const BGM_ERA_1 = ['bgm_jungle_1', 'bgm_synth_1'];
const BGM_ERA_2 = ['bgm_synth_2', 'bgm_rock_1'];
const BGM_ERA_3 = ['bgm_orchestral_1', 'bgm_jungle_2'];
const BGM_ERA_4 = ['bgm_orchestral_2', 'bgm_rock_2'];

class AudioManagerClass {
  private manifest: AudioManifest | null = null;
  private ctx: AudioContext | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private loadingBuffers = new Map<string, Promise<AudioBuffer | null>>();
  private lastPlayedAt = new Map<string, number>();
  private activeVoices = 0;
  private activeSources = new Set<{ src: AudioBufferSourceNode; gain: GainNode }>();

  private bgmAudio: HTMLAudioElement | null = null;
  private currentBgmKey: string | null = null;
  private playlistIdx = 0;
  private unlocked = false;

  public async init(): Promise<void> {
    if (this.manifest) return;
    try {
      const res = await fetch('/assets/audio/audio-manifest.json');
      if (res.ok) this.manifest = (await res.json()) as AudioManifest;
    } catch {
      // ignore offline
    }
  }

  public unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx && !this.ctx) this.ctx = new AudioCtx();
      if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
    } catch {
      // ignore
    }
    if (this.currentBgmKey) this.playBgm(this.currentBgmKey);
  }

  public applyVolumes(): void {
    const muted = useGameStore.getState().audioMuted;
    if (this.bgmAudio) {
      this.bgmAudio.muted = muted;
      this.bgmAudio.volume = 0.34;
      if (!muted && this.unlocked && this.bgmAudio.paused) {
        this.bgmAudio.play().catch(() => {});
      }
    }
  }

  public playBgmForState(phase: string, level: number, isBossLevel: boolean, isLowHp: boolean): void {
    if (isBossLevel || isLowHp) {
      this.playBgm('bgm_boss_loop');
      return;
    }
    if (phase === 'lobby' || phase === 'augment') {
      this.playBgm('bgm_loop_1');
      return;
    }
    if (phase === 'prep') {
      if (level <= 5) this.playBgm('bgm_loop_2');
      else if (level <= 10) this.playBgm('bgm_loop_3');
      else this.playBgm('bgm_loop_4');
      return;
    }
    // Dynamic Endless combat era music
    const list =
      level <= 5 ? BGM_ERA_1 : level <= 10 ? BGM_ERA_2 : level <= 15 ? BGM_ERA_3 : BGM_ERA_4;
    this.playBgm(list[this.playlistIdx % list.length]);
  }

  public nextBgm(): void {
    this.playlistIdx++;
    const all = [...BGM_ERA_1, ...BGM_ERA_2, ...BGM_ERA_3, ...BGM_ERA_4, 'bgm_boss_loop'];
    this.playBgm(all[this.playlistIdx % all.length]);
  }

  public playBgm(key: string): void {
    this.currentBgmKey = key;
    if (!this.manifest) return;
    const url = this.manifest.bgm[key];
    if (!url) return;

    const muted = useGameStore.getState().audioMuted;
    if (!this.bgmAudio) {
      this.bgmAudio = new Audio();
      this.bgmAudio.loop = true;
      this.bgmAudio.preload = 'none';
    }
    if (this.bgmAudio.dataset.key !== key) {
      this.bgmAudio.src = url;
      this.bgmAudio.dataset.key = key;
    }
    this.bgmAudio.muted = muted;
    this.bgmAudio.volume = 0.34;
    if (this.unlocked && !muted) {
      this.bgmAudio.play().catch(() => {});
    }
  }

  private async loadBuffer(key: string, url: string): Promise<AudioBuffer | null> {
    if (!this.ctx) return null;
    if (this.buffers.has(key)) return this.buffers.get(key)!;
    if (this.loadingBuffers.has(key)) return this.loadingBuffers.get(key)!;

    const p = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((buf) => (buf && this.ctx ? this.ctx.decodeAudioData(buf) : null))
      .then((decoded) => {
        if (decoded) this.buffers.set(key, decoded);
        this.loadingBuffers.delete(key);
        return decoded;
      })
      .catch(() => {
        this.loadingBuffers.delete(key);
        return null;
      });
    this.loadingBuffers.set(key, p);
    return p;
  }

  public playSfx(key: string, volumeScale = 1): void {
    if (useGameStore.getState().audioMuted || !this.manifest || !this.ctx) return;

    const now = performance.now();
    if (now - (this.lastPlayedAt.get(key) ?? 0) < 55) return;
    if (this.activeVoices >= 12) return;

    const url = this.manifest.sfx[key] ?? this.manifest.ui[key];
    if (!url) return;
    this.lastPlayedAt.set(key, now);

    const existing = this.buffers.get(key);
    if (existing) this.startBuffer(existing, 0.52 * volumeScale);
    else {
      void this.loadBuffer(key, url).then((buf) => {
        if (buf && this.activeVoices < 12) this.startBuffer(buf, 0.52 * volumeScale);
      });
    }
  }

  private startBuffer(buffer: AudioBuffer, gainVal: number): void {
    if (!this.ctx) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = 0.94 + Math.random() * 0.12;
      const gain = this.ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, gainVal));
      src.connect(gain);
      gain.connect(this.ctx.destination);
      const entry = { src, gain };
      this.activeSources.add(entry);
      this.activeVoices++;
      src.onended = () => {
        this.activeSources.delete(entry);
        try {
          src.disconnect();
          gain.disconnect();
        } catch {
          // ignore
        }
        this.activeVoices = Math.max(0, this.activeVoices - 1);
      };
      src.start(0);
    } catch {
      // ignore
    }
  }

  public stopAllSfx(): void {
    for (const entry of Array.from(this.activeSources)) {
      try {
        entry.src.onended = null;
        entry.src.stop();
        entry.src.disconnect();
        entry.gain.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeSources.clear();
    this.activeVoices = 0;
    this.lastPlayedAt.clear();
  }

  public stopAll(): void {
    this.stopAllSfx();
    if (this.bgmAudio) {
      try {
        this.bgmAudio.pause();
        this.bgmAudio.currentTime = 0;
      } catch {
        // ignore
      }
    }
  }
}

export const AudioManager = new AudioManagerClass();
