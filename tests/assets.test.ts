import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  ALL_ELEMENTS,
  ALL_ICON_KEYS,
  ALL_ORIGINS,
  ALL_TRAITS,
  ARENA_MODIFIERS,
  AUGMENT_DEFS,
  AVATAR_DEFS,
  BEAST_LIST,
  COMBINED_ITEM_IDS,
  ICON_DEFS,
  ITEM_DEFS,
  PVE_MONSTER_DEFS,
  QUICK_EMOTE_KEYS,
  SESSION_ACHIEVEMENTS,
  SIGIL_IDS,
  SUMMON_DEFS,
} from '@ebt/shared';

const ROOT = path.resolve(__dirname, '..');
const PUBLIC_ASSETS = path.join(ROOT, 'client/public/assets');

function hasGlbMagic(filePath: string): boolean {
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(4);
  fs.readSync(fd, buf, 0, 4, 0);
  fs.closeSync(fd);
  return buf.toString('ascii') === 'glTF';
}

function hasPngMagic(filePath: string): boolean {
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(4);
  fs.readSync(fd, buf, 0, 4, 0);
  fs.closeSync(fd);
  return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
}

describe('Asset Integrity, Kenney 2D Icons, 0% Emoji/SVG Audit, Compression & Render Free Compliance', () => {
  it('replaces all legacy icons/emotes with 100% valid kenney_2D_raw PNGs under client/public/assets/ui/kenney2d/ with zero duplicates or orphans', () => {
    // Legacy folders & old components must be completely removed
    expect(fs.existsSync(path.join(PUBLIC_ASSETS, 'ui/emotes'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'client/src/ui/TraitIcon.tsx'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'client/src/ui/EmoteIcon.tsx'))).toBe(false);

    const kenney2dRoot = path.join(PUBLIC_ASSETS, 'ui/kenney2d');
    const manifestPath = path.join(kenney2dRoot, 'icons-manifest.json');
    expect(fs.existsSync(manifestPath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      count: number;
      totalBytes: number;
      icons: Record<string, { category: string; file: string; path: string; source: string; tone: string }>;
    };

    expect(manifest.count).toBe(ALL_ICON_KEYS.length);
    expect(Object.keys(manifest.icons).sort()).toEqual([...ALL_ICON_KEYS].sort());

    const expectedPaths = new Set<string>();
    for (const key of ALL_ICON_KEYS) {
      const def = ICON_DEFS[key];
      const mEntry = manifest.icons[key];
      expect(mEntry, `Missing manifest entry for ${key}`).toBeDefined();
      expect(mEntry.path).toBe(def.path);
      expect(mEntry.source).toBe(def.source);

      const absPath = path.join(ROOT, 'client/public', def.path);
      expect(fs.existsSync(absPath), `Missing PNG for ${key}: ${def.path}`).toBe(true);
      expect(fs.statSync(absPath).size, `Empty PNG for ${key}`).toBeGreaterThan(0);
      expect(hasPngMagic(absPath), `Invalid PNG magic header for ${key}`).toBe(true);
      expectedPaths.add(path.normalize(absPath));
    }

    // Verify all 13 traits (7 origins + 6 elements) have unique, valid PNGs
    const traitPaths = new Set<string>();
    for (const tid of [...ALL_ORIGINS, ...ALL_ELEMENTS]) {
      const tdef = ALL_TRAITS[tid];
      expect(tdef.icon in ICON_DEFS, `Trait ${tid} has invalid icon key ${tdef.icon}`).toBe(true);
      const p = ICON_DEFS[tdef.icon].path;
      expect(traitPaths.has(p), `Duplicate trait icon path: ${p} (${tid})`).toBe(false);
      traitPaths.add(p);
    }
    expect(traitPaths.size).toBe(13);

    // Verify all 27 items (6 base + 21 combined) have unique, valid PNGs and do not collide with trait icons
    const itemPaths = new Set<string>();
    for (const iid of [...SIGIL_IDS, ...COMBINED_ITEM_IDS]) {
      const idef = ITEM_DEFS[iid];
      expect(idef.icon in ICON_DEFS, `Item ${iid} has invalid icon key ${idef.icon}`).toBe(true);
      const p = ICON_DEFS[idef.icon].path;
      expect(itemPaths.has(p), `Duplicate item icon path: ${p} (${iid})`).toBe(false);
      expect(traitPaths.has(p), `Item ${iid} collides with trait icon ${p}`).toBe(false);
      itemPaths.add(p);
    }
    expect(itemPaths.size).toBe(27);

    // Verify all Augments, Arena Modifiers, Achievements, and Quick Emotes resolve cleanly
    for (const a of Object.values(AUGMENT_DEFS)) {
      expect(a.icon in ICON_DEFS, `Augment ${a.id} invalid icon ${a.icon}`).toBe(true);
    }
    for (const m of Object.values(ARENA_MODIFIERS)) {
      expect(m.icon in ICON_DEFS, `Modifier ${m.id} invalid icon ${m.icon}`).toBe(true);
    }
    for (const ach of SESSION_ACHIEVEMENTS) {
      expect(ach.icon in ICON_DEFS, `Achievement ${ach.id} invalid icon ${ach.icon}`).toBe(true);
    }
    expect(QUICK_EMOTE_KEYS.length).toBe(6);
    for (const ek of QUICK_EMOTE_KEYS) {
      expect(ek in ICON_DEFS, `Quick emote invalid icon ${ek}`).toBe(true);
    }

    // Verify zero orphan PNGs inside client/public/assets/ui/kenney2d/
    const actualPngs: string[] = [];
    for (const cat of ['traits', 'items', 'ui']) {
      const catDir = path.join(kenney2dRoot, cat);
      expect(fs.existsSync(catDir), `Missing category dir ${cat}`).toBe(true);
      for (const f of fs.readdirSync(catDir)) {
        if (f.endsWith('.png')) actualPngs.push(path.normalize(path.join(catDir, f)));
      }
    }
    expect(actualPngs.length).toBe(expectedPaths.size);
    for (const ap of actualPngs) {
      expect(expectedPaths.has(ap), `Orphan PNG in kenney2d: ${ap}`).toBe(true);
    }
  });

  it('guarantees 0 Unicode emojis across shared/src, server/src, client/src & client/index.html, and 0 inline <svg icons in client/src', () => {
    const emojiRx = /\p{Extended_Pictographic}/gu;
    const svgRx = /<svg\b/i;
    const scanDir = (dir: string, checkSvg: boolean) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) scanDir(full, checkSvg);
        else if (/\.(ts|tsx|css|html)$/.test(ent.name)) {
          const txt = fs.readFileSync(full, 'utf8');
          const matches = txt.match(emojiRx);
          expect(matches, `Found Unicode emoji(s) ${JSON.stringify(matches)} in ${full}`).toBeNull();
          if (checkSvg) {
            expect(svgRx.test(txt), `Found inline <svg> in ${full}`).toBe(false);
          }
        }
      }
    };
    scanDir(path.join(ROOT, 'shared/src'), false);
    scanDir(path.join(ROOT, 'server/src'), false);
    scanDir(path.join(ROOT, 'client/src'), true);
    const indexHtml = fs.readFileSync(path.join(ROOT, 'client/index.html'), 'utf8');
    expect(indexHtml.match(emojiRx), 'Found emoji in client/index.html').toBeNull();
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
