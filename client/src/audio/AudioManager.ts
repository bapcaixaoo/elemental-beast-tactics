import { useGameStore } from '../store/gameStore';

interface AudioManifest {
  bgm: Record<string, string>;
  sfx: Record<string, string>;
  ui: Record<string, string>;
}

const BGM_PLAYLIST_EARLY = ['bgm_jungle_1', 'bgm_synth_1', 'bgm_synth_2', 'bgm_rock_1'];
const BGM_PLAYLIST_MID = ['bgm_orchestral_1', 'bgm_rock_2', 'bgm_jungle_2', 'bgm_orchestral_2'];

class AudioManagerClass {
  private manifest: AudioManifest | null = null;
  private ctx: AudioContext | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private loadingBuffers = new Map<string, Promise<AudioBuffer | null>>();
  private lastPlayedAt = new Map<string, number>();
  private activeVoices = 0;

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
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx && !this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // ignore
    }
    if (this.currentBgmKey) this.playBgm(this.currentBgmKey);
  }

  public applyVolumes(): void {
    const { bgmMuted, bgmVolume } = useGameStore.getState();
    if (this.bgmAudio) {
      this.bgmAudio.muted = bgmMuted;
      this.bgmAudio.volume = Math.max(0, Math.min(1, bgmVolume));
    }
  }

  public playBgmForState(phase: string, round: number, isSuddenDeath: boolean, isPve: boolean): void {
    if (isSuddenDeath || (isPve && round >= 11)) {
      this.playBgm('bgm_boss_loop');
      return;
    }
    if (phase === 'lobby' || phase === 'augment') {
      this.playBgm('bgm_loop_1');
      return;
    }
    if (phase === 'prep') {
      if (round <= 5) this.playBgm('bgm_loop_2');
      else if (round <= 10) this.playBgm('bgm_loop_3');
      else this.playBgm('bgm_loop_4');
      return;
    }
    if (isPve) {
      this.playBgm('bgm_jungle_2');
      return;
    }
    if (round <= 6) {
      this.playBgm(BGM_PLAYLIST_EARLY[this.playlistIdx % BGM_PLAYLIST_EARLY.length]);
    } else {
      this.playBgm(BGM_PLAYLIST_MID[this.playlistIdx % BGM_PLAYLIST_MID.length]);
    }
  }

  public nextBgm(): void {
    this.playlistIdx++;
    const all = [...BGM_PLAYLIST_EARLY, ...BGM_PLAYLIST_MID, 'bgm_loop_2', 'bgm_boss_loop'];
    this.playBgm(all[this.playlistIdx % all.length]);
  }

  public playBgm(key: string): void {
    this.currentBgmKey = key;
    if (!this.manifest) return;
    const url = this.manifest.bgm[key];
    if (!url) return;

    const { bgmMuted, bgmVolume } = useGameStore.getState();
    if (!this.bgmAudio) {
      this.bgmAudio = new Audio();
      this.bgmAudio.loop = true;
      this.bgmAudio.preload = 'none';
    }
    if (this.bgmAudio.dataset.key !== key) {
      this.bgmAudio.src = url;
      this.bgmAudio.dataset.key = key;
    }
    this.bgmAudio.muted = bgmMuted;
    this.bgmAudio.volume = Math.max(0, Math.min(1, bgmVolume));

    if (this.unlocked && !bgmMuted) {
      this.bgmAudio.play().catch(() => {
        // autoplay blocked until next gesture
      });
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
    const { sfxMuted, sfxVolume } = useGameStore.getState();
    if (sfxMuted || sfxVolume <= 0 || !this.manifest || !this.ctx) return;

    const now = performance.now();
    if (now - (this.lastPlayedAt.get(key) ?? 0) < 50) return;
    if (this.activeVoices >= 12) return;

    const url = this.manifest.sfx[key] ?? this.manifest.ui[key];
    if (!url) return;
    this.lastPlayedAt.set(key, now);

    const existing = this.buffers.get(key);
    if (existing) {
      this.startBuffer(existing, sfxVolume * volumeScale);
    } else {
      void this.loadBuffer(key, url).then((buf) => {
        if (buf && this.activeVoices < 12) {
          this.startBuffer(buf, sfxVolume * volumeScale);
        }
      });
    }
  }

  private startBuffer(buffer: AudioBuffer, gainVal: number): void {
    if (!this.ctx) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      // Subtle pitch variance 0.94..1.06 for lively feel
      src.playbackRate.value = 0.94 + Math.random() * 0.12;
      const gain = this.ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, gainVal));
      src.connect(gain);
      gain.connect(this.ctx.destination);
      this.activeVoices++;
      src.onended = () => {
        this.activeVoices = Math.max(0, this.activeVoices - 1);
      };
      src.start(0);
    } catch {
      // ignore
    }
  }
}

export const AudioManager = new AudioManagerClass();
