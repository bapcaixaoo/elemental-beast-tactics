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

describe('Asset Integrity, Compression & Render Free Compliance', () => {
  it('all 105 animal GLBs exist, have valid glTF magic, and meet <= 300 KB compression target', () => {
    const urls = new Set<string>();
    for (const b of BEAST_LIST) for (const m of b.models) urls.add(m);
    for (const s of Object.values(SUMMON_DEFS)) urls.add(s.model);
    for (const a of AVATAR_DEFS) urls.add(a.model);
    for (const p of Object.values(PVE_MONSTER_DEFS)) urls.add(p.model);

    expect(urls.size).toBe(105);

    let totalBytes = 0;
    for (const url of urls) {
      const full = path.join(ROOT, 'client/public', url);
      expect(fs.existsSync(full), `Missing animal GLB: ${url}`).toBe(true);
      const sz = fs.statSync(full).size;
      expect(sz).toBeGreaterThan(0);
      expect(sz, `GLB exceeds 300 KB: ${url} (${Math.round(sz / 1024)} KB)`).toBeLessThanOrEqual(300 * 1024);
      expect(hasGlbMagic(full), `Invalid glTF magic: ${url}`).toBe(true);
      totalBytes += sz;
    }
    const avgKB = totalBytes / urls.size / 1024;
    expect(avgKB).toBeLessThanOrEqual(300);
  });

  it('Kenney packs keep isolated Textures/colormap.png files and no skybox bloat', () => {
    const colormapPacks = ['mini-dungeon', 'tower-defense-kit', 'platformer-kit'];
    const hashes = new Set<string>();
    for (const p of colormapPacks) {
      const cm = path.join(PUBLIC_ASSETS, 'models/kenney', p, 'Textures/colormap.png');
      expect(fs.existsSync(cm), `Missing colormap for ${p}`).toBe(true);
      const buf = fs.readFileSync(cm);
      expect(buf.length).toBeGreaterThan(0);
      hashes.add(crypto.createHash('md5').update(buf).digest('hex'));
    }
    // At least 2 distinct colormaps preserved without overwriting
    expect(hashes.size).toBeGreaterThanOrEqual(2);
    // Skyboxes > 600 KB were skipped
    expect(fs.existsSync(path.join(PUBLIC_ASSETS, 'models/kenney/skyboxes/skybox-day.png'))).toBe(false);
  });

  it('vfx-manifest.json contains all 126 px_vfx1 + px_vfx2 entries with exact physical PNGs', () => {
    const mPath = path.join(PUBLIC_ASSETS, 'vfx/vfx-manifest.json');
    expect(fs.existsSync(mPath)).toBe(true);
    const manifest = JSON.parse(fs.readFileSync(mPath, 'utf8')) as Record<string, { path: string; cols: number; rows: number; frameCount: number }>;
    const entries = Object.entries(manifest);
    expect(entries.length).toBe(126);

    for (const [key, meta] of entries) {
      const full = path.join(ROOT, 'client/public', meta.path);
      expect(fs.existsSync(full), `Missing VFX sheet ${key}: ${full}`).toBe(true);
      expect(fs.statSync(full).size).toBeGreaterThan(0);
      expect(meta.cols).toBeGreaterThanOrEqual(1);
      expect(meta.rows).toBeGreaterThanOrEqual(1);
      expect(meta.frameCount).toBeGreaterThanOrEqual(1);
      expect(meta.frameCount).toBeLessThanOrEqual(meta.cols * meta.rows);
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

    for (const url of [...Object.values(manifest.bgm), ...Object.values(manifest.sfx), ...Object.values(manifest.ui)]) {
      const full = path.join(ROOT, 'client/public', url);
      expect(fs.existsSync(full), `Missing audio: ${url}`).toBe(true);
      expect(fs.statSync(full).size).toBeGreaterThan(0);
    }
  });

  it('enforces MeshoptDecoder, SkeletonUtils, Render Free config, and 0 pixelfx_raw references', () => {
    const assetMgr = fs.readFileSync(path.join(ROOT, 'client/src/engine/AssetManager.ts'), 'utf8');
    expect(assetMgr).toContain('MeshoptDecoder');
    expect(assetMgr).toContain('setMeshoptDecoder(MeshoptDecoder)');
    expect(assetMgr).toContain('skeletonClone');

    const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
      workspaces: string[];
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      scripts: Record<string, string>;
    };
    expect(rootPkg.workspaces).not.toContain('scripts');
    expect(rootPkg.dependencies?.sharp).toBeUndefined();
    expect(rootPkg.devDependencies?.sharp).toBeUndefined();
    expect(rootPkg.dependencies?.['@gltf-transform/cli']).toBeUndefined();
    expect(rootPkg.devDependencies?.['@gltf-transform/cli']).toBeUndefined();
    expect(rootPkg.scripts.start).toContain('--max-old-space-size=384');

    const renderYaml = fs.readFileSync(path.join(ROOT, 'render.yaml'), 'utf8');
    expect(renderYaml).toContain('plan: free');
    expect(renderYaml).toContain('healthCheckPath: /healthz');

    // Confirm zero pixelfx_raw or cube-pets references in src
    const checkNoForbidden = (dir: string) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) checkNoForbidden(full);
        else if (/\.(ts|tsx|mjs|js)$/.test(ent.name)) {
          const txt = fs.readFileSync(full, 'utf8');
          expect(txt, `Forbidden pixelfx_raw in ${full}`).not.toContain('pixelfx_raw');
          expect(txt, `Forbidden cube-pets in ${full}`).not.toContain('kenney_cube-pets_3.0');
        }
      }
    };
    checkNoForbidden(path.join(ROOT, 'shared/src'));
    checkNoForbidden(path.join(ROOT, 'server/src'));
    checkNoForbidden(path.join(ROOT, 'client/src'));
  });
});
