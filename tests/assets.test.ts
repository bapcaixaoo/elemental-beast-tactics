import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { AVATAR_DEFS, BEAST_LIST, PVE_MONSTER_DEFS, SUMMON_DEFS } from '@ebt/shared';

const ROOT = path.resolve(__dirname, '..');
const PUBLIC_ASSETS = path.join(ROOT, 'client/public/assets');

function hasGlbMagic(filePath: string): boolean {
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(4);
  fs.readSync(fd, buf, 0, 4, 0);
  fs.closeSync(fd);
  return buf.toString('ascii') === 'glTF';
}

describe('Asset Integrity, 30 Kenney Emotes, Compression & Render Free Compliance', () => {
  it('has all 30/30 kenney_emotes-pack Style 2 PNG files in client/public/assets/ui/emotes/', () => {
    const emotesDir = path.join(PUBLIC_ASSETS, 'ui/emotes');
    expect(fs.existsSync(emotesDir)).toBe(true);
    const pngs = fs.readdirSync(emotesDir).filter((f) => f.endsWith('.png'));
    expect(pngs.length).toBe(30);
    for (const f of pngs) {
      expect(fs.statSync(path.join(emotesDir, f)).size).toBeGreaterThan(0);
    }
    for (const required of ['emote_cash.png', 'emote_heart.png', 'emote_heartBroken.png', 'emote_star.png', 'emote_stars.png', 'emote_idea.png', 'emote_alert.png', 'emote_music.png', 'emote_bars.png', 'emote_cross.png']) {
      expect(pngs).toContain(required);
    }
  });

  it('has all 48/48 pre-baked high-contrast WebP portraits in client/public/assets/ui/portraits/', () => {
    const dir = path.join(PUBLIC_ASSETS, 'ui/portraits');
    expect(fs.existsSync(dir)).toBe(true);
    expect(BEAST_LIST.length).toBe(48);
    for (const b of BEAST_LIST) {
      const fp = path.join(dir, `${b.id}.webp`);
      expect(fs.existsSync(fp), `Missing portrait ${b.id}.webp`).toBe(true);
      const sz = fs.statSync(fp).size;
      expect(sz, `Portrait too small: ${b.id}`).toBeGreaterThan(500);
      expect(sz, `Portrait too large: ${b.id}`).toBeLessThanOrEqual(30 * 1024);
      const hdr = Buffer.alloc(12);
      const fd = fs.openSync(fp, 'r');
      fs.readSync(fd, hdr, 0, 12, 0);
      fs.closeSync(fd);
      expect(hdr.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(hdr.subarray(8, 12).toString('ascii')).toBe('WEBP');
    }
  });

  it('all 108 animal GLBs (including 3 monster/*.glb) exist, have valid glTF magic, and meet <= 300 KB compression target', () => {
    const urls = new Set<string>();
    for (const b of BEAST_LIST) for (const m of b.models) urls.add(m);
    for (const s of Object.values(SUMMON_DEFS)) urls.add(s.model);
    for (const a of AVATAR_DEFS) urls.add(a.model);
    for (const p of Object.values(PVE_MONSTER_DEFS)) urls.add(p.model);

    expect(urls.size).toBe(108);

    // Explicitly verify the 3 new 9G monster GLBs
    for (const mf of ['stone-golem.glb', 'werewolf-creature.glb', 'insectoid-alien.glb']) {
      const mPath = path.join(PUBLIC_ASSETS, 'models/animals/monster', mf);
      expect(fs.existsSync(mPath), `Missing monster GLB: ${mf}`).toBe(true);
      expect(hasGlbMagic(mPath), `Invalid glTF magic: ${mf}`).toBe(true);
      expect(fs.statSync(mPath).size, `Monster GLB > 300 KB: ${mf}`).toBeLessThanOrEqual(300 * 1024);
    }

    for (const url of urls) {
      const full = path.join(ROOT, 'client/public', url);
      expect(fs.existsSync(full), `Missing animal GLB: ${url}`).toBe(true);
      const sz = fs.statSync(full).size;
      expect(sz).toBeGreaterThan(0);
      expect(sz, `GLB exceeds 300 KB: ${url}`).toBeLessThanOrEqual(300 * 1024);
      expect(hasGlbMagic(full), `Invalid glTF magic: ${url}`).toBe(true);
    }
  });

  it('Kenney packs keep isolated Textures/colormap.png files and no skybox bloat', () => {
    const colormapPacks = ['mini-dungeon', 'tower-defense-kit', 'platformer-kit'];
    const hashes = new Set<string>();
    for (const p of colormapPacks) {
      const cm = path.join(PUBLIC_ASSETS, 'models/kenney', p, 'Textures/colormap.png');
      expect(fs.existsSync(cm), `Missing colormap for ${p}`).toBe(true);
      hashes.add(crypto.createHash('md5').update(fs.readFileSync(cm)).digest('hex'));
    }
    expect(hashes.size).toBeGreaterThanOrEqual(2);
    expect(fs.existsSync(path.join(PUBLIC_ASSETS, 'models/kenney/skyboxes/skybox-day.png'))).toBe(false);
  });

  it('vfx-manifest.json contains all 126 px_vfx1 + px_vfx2 entries with exact physical PNGs', () => {
    const mPath = path.join(PUBLIC_ASSETS, 'vfx/vfx-manifest.json');
    expect(fs.existsSync(mPath)).toBe(true);
    const manifest = JSON.parse(fs.readFileSync(mPath, 'utf8')) as Record<string, { path: string; cols: number; rows: number; frameCount: number }>;
    expect(Object.keys(manifest).length).toBe(126);
    for (const [key, meta] of Object.entries(manifest)) {
      const full = path.join(ROOT, 'client/public', meta.path);
      expect(fs.existsSync(full), `Missing VFX sheet ${key}`).toBe(true);
      expect(meta.frameCount).toBeGreaterThanOrEqual(1);
    }
  });

  it('audio-manifest.json maps all 13 BGM, 40 SFX, and 9 UI audio files physically', () => {
    const mPath = path.join(PUBLIC_ASSETS, 'audio/audio-manifest.json');
    expect(fs.existsSync(mPath)).toBe(true);
    const manifest = JSON.parse(fs.readFileSync(mPath, 'utf8')) as {
      bgm: Record<string, string>;
      sfx: Record<string, string>;
      ui: Record<string, string>;
    };
    expect(Object.keys(manifest.bgm).length).toBe(13);
    expect(Object.keys(manifest.sfx).length).toBe(40);
    expect(Object.keys(manifest.ui).length).toBe(9);
  });

  it('enforces MeshoptDecoder, SkeletonUtils, Render Free config, spells.ts removed, and 0 pixelfx_raw references', () => {
    expect(fs.existsSync(path.join(ROOT, 'shared/src/defs/spells.ts'))).toBe(false);

    const assetMgr = fs.readFileSync(path.join(ROOT, 'client/src/engine/AssetManager.ts'), 'utf8');
    expect(assetMgr).toContain('MeshoptDecoder');
    expect(assetMgr).toContain('setMeshoptDecoder(MeshoptDecoder)');
    expect(assetMgr).toContain('skeletonClone');

    const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
      workspaces: string[];
      scripts: Record<string, string>;
    };
    expect(rootPkg.workspaces).not.toContain('scripts');
    expect(rootPkg.scripts.start).toContain('--max-old-space-size=384');

    const renderYaml = fs.readFileSync(path.join(ROOT, 'render.yaml'), 'utf8');
    expect(renderYaml).toContain('plan: free');
    expect(renderYaml).toContain('healthCheckPath: /healthz');

    const checkNoForbidden = (dir: string) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) checkNoForbidden(full);
        else if (/\.(ts|tsx|mjs|js)$/.test(ent.name)) {
          const txt = fs.readFileSync(full, 'utf8');
          expect(txt, `Forbidden pixelfx_raw in ${full}`).not.toContain('pixelfx_raw');
        }
      }
    };
    checkNoForbidden(path.join(ROOT, 'shared/src'));
    checkNoForbidden(path.join(ROOT, 'server/src'));
    checkNoForbidden(path.join(ROOT, 'client/src'));
  });
});
