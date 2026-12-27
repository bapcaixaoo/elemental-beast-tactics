import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SHARED_ASSETS = path.resolve(REPO_ROOT, '../../shared_assets');
const PUBLIC_ASSETS = path.join(REPO_ROOT, 'client/public/assets');
const CACHE_FILE = path.join(__dirname, '.sync-cache.json');
const GLTF_CLI = path.join(__dirname, 'node_modules/@gltf-transform/cli/bin/cli.js');

const TARGET_MAX_BYTES = 300 * 1024; // 300 KB
const SKYBOX_MAX_BYTES = 600 * 1024; // 600 KB
const CONCURRENCY = 4;

// Explicit asset lists strictly from design.md Section F (NO recursive scanning of raw folders)
const ANIMAL_FILES = [
  // Khủng Long (13)
  'dinosaur/troodon.glb',
  'dinosaur/velociraptor.glb',
  'dinosaur/feathered-velociraptor.glb',
  'dinosaur/dilophosaurus.glb',
  'dinosaur/deinocheirus.glb',
  'dinosaur/einiosaurus.glb',
  'dinosaur/stegosaurus.glb',
  'dinosaur/triceratops.glb',
  'dinosaur/rhamphorhynchus.glb',
  'dinosaur/tapejara.glb',
  'dinosaur/pteranodon.glb',
  'dinosaur/spinosaurus.glb',
  'dinosaur/tyrannosaurus-rex.glb',
  // Đại Dương (13)
  'fish/stonefish.glb',
  'fish/mint-animated-porcupinefish.glb',
  'fish/mint-animated-anglerfish.glb',
  'turtle/mint-animated-low-poly-sea-turtle.glb',
  'turtle/mint-animated-leatherback-sea-turtle.glb',
  'fish/piranha-fish.glb',
  'fish/mint-animated-swordfish.glb',
  'shark/mint-animated-hammerhead-shark.glb',
  'reptile/mint-animated-plesiosaurus.glb',
  'reptile/mint-animated-elasmosaurus.glb',
  'dinosaur/kronosaurus.glb',
  'dolphin/mint-animated-orca.glb',
  'shark/mint-animated-megalodon-shark.glb',
  // Rừng Săn Mồi (14)
  'Jungle/tasmanian-devil.glb',
  'Jungle/wild-boar.glb',
  'Jungle/bull.glb',
  'wolf/mint-moving-red-fox.glb',
  'wolf/black-wolf.glb',
  'Jungle/dire-wolf.glb',
  'bear/black-bear.glb',
  'bear/grizzly-bear.glb',
  'bear/mint-animated-kodiak-bear.glb',
  'Jungle/african-lioness.glb',
  'Jungle/jaguar.glb',
  'Jungle/tiger.glb',
  'Jungle/gigantopithecus.glb',
  'Jungle/saber-toothed-cat.glb',
  // Cánh Bướm (7)
  'butterfly/mint-animated-swallowtail-butterfly.glb',
  'butterfly/mint-animated-monarch-butterfly.glb',
  'butterfly/mint-animated-blue-dragonfly.glb',
  'butterfly/mint-animated-meganeura.glb',
  'butterfly/mint-animated-blue-morpho-butterfly.glb',
  'butterfly/mint-animated-luna-moth.glb',
  'butterfly/mint-animated-atlas-moth.glb',
  // Bầu Trời (11)
  'penguin/mint-animated-adelie-penguin.glb',
  'penguin/mint-animated-king-penguin.glb',
  'chicken/mint-animated-rooster.glb',
  'bird on foot/mint-animated-ostrich.glb',
  'bird/mint-animated-flying-bald-eagle.glb',
  'chicken/mint-animated-wild-turkey.glb',
  'bird/flying-red-tailed-hawk.glb',
  'bird/mint-animated-bat.glb',
  'bird on foot/mint-animated-common-raven.glb',
  'bird/andean-condor.glb',
  'bird/mint-animated-stylized-fantasy-phoenix.glb',
  // Thảo Nguyên (14)
  'racoon/mint-animated-striped-skunk.glb',
  'racoon/mint-animated-raccoon.glb',
  'racoon/mint-animated-glyptodon.glb',
  'pig/mint-animated-warthog.glb',
  'cattle/mint-animated-asian-water-buffalo.glb',
  'elephant/mint-animated-black-rhinoceros.glb',
  'goat/mint-animated-merino-sheep.glb',
  'goat/mint-animated-angora-goat.glb',
  'goat/mint-animated-markhor.glb',
  'deer/mint-animated-scimitar-oryx.glb',
  'deer/mint-animated-reindeer.glb',
  'deer/mint-animated-irish-elk-megaloceros.glb',
  'elephant/mint-animated-hippopotamus.glb',
  'elephant/mint-animated-woolly-mammoth.glb',
  // Ảo Ảnh Hoạt Hình (11)
  'cartoon/cartoon-baby-chick.glb',
  'cartoon/cartoon-bird.glb',
  'cartoon/cartoon-goldfish.glb',
  'cartoon/cartoon-angelfish.glb',
  'cartoon/cartoon-orca.glb',
  'cartoon/cartoon-velociraptor.glb',
  'cartoon/cartoon-allosaurus.glb',
  'cartoon/cartoon-zebra.glb',
  'cartoon/cartoon-pachycephalosaurus.glb',
  'cartoon/cartoon-elephant.glb',
  'cartoon/cartoon-t-rex.glb',
  // Thú Triệu Hồi (6)
  'wolf/wolf.glb',
  'shark/mint-animated-spotted-eagle-ray.glb',
  'bird/flying-bald-eagle.glb',
  'goat/mint-animated-dall-sheep.glb',
  'cartoon/cartoon-spinosaurus.glb',
  'cartoon/cartoon-mosasaurus.glb',
  // Avatars (8)
  'camel/mint-animated-alpaca.glb',
  'camel/mint-animated-baby-giraffe.glb',
  'pig/mint-animated-pink-pig.glb',
  'racoon/mint-animated-winter-stoat.glb',
  'dolphin/mint-animated-pink-river-dolphin.glb',
  'chicken/mint-animated-wood-duck.glb',
  'cartoon/cartoon-sea-turtle.glb',
  'cartoon/cartoon-whale.glb',
  // Quái Kho Báu PvE (8)
  'cattle/mint-animated-domestic-yak.glb',
  'fish/great-barracuda.glb',
  'dinosaur/ankylosaurus.glb',
  'bear/mint-animated-cave-bear.glb',
  'reptile/mint-animated-pterodactyl-flying-reptile.glb',
  'dinosaur/giganotosaurus.glb',
  'Jungle/woolly-rhinoceros.glb',
  'fish/livyatan.glb',
];

const KENNEY_PACKS = [
  {
    name: 'mini-dungeon',
    srcBase: 'kenney_raw/kenney_mini-dungeon/Models/GLB format',
    dstBase: 'models/kenney/mini-dungeon',
    files: [
      'chest.glb',
      'column.glb',
      'banner.glb',
      'floor.glb',
      'floor-detail.glb',
      'stairs.glb',
      'wall-half.glb',
      'rocks.glb',
      'stones.glb',
      'coin.glb',
      'Textures/colormap.png',
    ],
  },
  {
    name: 'tower-defense-kit',
    srcBase: 'kenney_raw/kenney_tower-defense-kit/Models/GLB format',
    dstBase: 'models/kenney/tower-defense-kit',
    files: [
      'tile.glb',
      'snow-tile.glb',
      'detail-crystal.glb',
      'detail-crystal-large.glb',
      'selection-a.glb',
      'selection-b.glb',
      'spawn-round.glb',
      'tower-round-crystals.glb',
      'Textures/colormap.png',
    ],
  },
  {
    name: 'nature-kit',
    srcBase: 'kenney_raw/kenney_nature-kit/Models/GLTF format',
    dstBase: 'models/kenney/nature-kit',
    files: [
      'cliff_block_rock.glb',
      'cliff_corner_rock.glb',
      'tree_pineRoundA.glb',
      'tree_oak.glb',
      'tree_palm.glb',
      'rock_largeA.glb',
      'rock_tallB.glb',
      'statue_obelisk.glb',
      'statue_ring.glb',
      'campfire_stones.glb',
    ],
  },
  {
    name: 'platformer-kit',
    srcBase: 'kenney_raw/kenney_platformer-kit/Models/GLB format',
    dstBase: 'models/kenney/platformer-kit',
    files: [
      'star.glb',
      'jewel.glb',
      'fence-low-straight.glb',
      'fence-low-corner.glb',
      'Textures/colormap.png',
    ],
  },
];

const KENNEY_SKYBOXES = ['skybox-day.png', 'skybox-morning.png', 'skybox-night.png'];

const KENNEY_EMOTES_STYLE2 = [
  'emote__.png', 'emote_alert.png', 'emote_anger.png', 'emote_bars.png', 'emote_cash.png',
  'emote_circle.png', 'emote_cloud.png', 'emote_cross.png', 'emote_dots1.png', 'emote_dots2.png',
  'emote_dots3.png', 'emote_drop.png', 'emote_drops.png', 'emote_exclamation.png', 'emote_exclamations.png',
  'emote_faceAngry.png', 'emote_faceHappy.png', 'emote_faceSad.png', 'emote_heart.png', 'emote_heartBroken.png',
  'emote_hearts.png', 'emote_idea.png', 'emote_laugh.png', 'emote_music.png', 'emote_question.png',
  'emote_sleep.png', 'emote_sleeps.png', 'emote_star.png', 'emote_stars.png', 'emote_swirl.png',
];

const KENNEY_UI_AUDIO = [
  { src: 'kenney_raw/kenney_ui-audio/Audio/click1.ogg', key: 'ui_click', dst: 'click1.ogg' },
  { src: 'kenney_raw/kenney_ui-audio/Audio/rollover2.ogg', key: 'ui_hover', dst: 'rollover2.ogg' },
  { src: 'kenney_raw/kenney_ui-audio/Audio/switch2.ogg', key: 'ui_switch', dst: 'switch2.ogg' },
  { src: 'kenney_raw/kenney_interface-sounds/Audio/confirmation_002.ogg', key: 'ui_confirm', dst: 'confirmation_002.ogg' },
  { src: 'kenney_raw/kenney_interface-sounds/Audio/select_002.ogg', key: 'ui_select', dst: 'select_002.ogg' },
  { src: 'kenney_raw/kenney_interface-sounds/Audio/drop_002.ogg', key: 'ui_drop', dst: 'drop_002.ogg' },
  { src: 'kenney_raw/kenney_interface-sounds/Audio/error_004.ogg', key: 'ui_error', dst: 'error_004.ogg' },
  { src: 'kenney_raw/kenney_interface-sounds/Audio/open_002.ogg', key: 'ui_open', dst: 'open_002.ogg' },
  { src: 'kenney_raw/kenney_interface-sounds/Audio/close_002.ogg', key: 'ui_close', dst: 'close_002.ogg' },
];

const PX1_FILES = [
  ...['fire', 'ice', 'lightning', 'poison', 'shadow', 'holy'].flatMap((e) =>
    ['aura', 'nova', 'orb', 'shield', 'sigil', 'strike'].map((t) => `${e}/${e}_${t}.png`)
  ),
  'nature/nature_aura.png',
  'nature/nature_nova.png',
  'nature/nature_sigil.png',
  'arcane/arcane_sigil.png',
  'arcane/arcane_orb.png',
  'arcane/arcane_nova.png',
  'water/water_nova.png',
  'water/water_orb.png',
];

const PX2_FILES = [
  ...[
    'aoe-circle-warn', 'aoe-circle-loop', 'aoe-line-warn', 'aoe-cross-warn',
    'aoe-cone-warn', 'aoe-ring-donut', 'meteor-shadow', 'danger-exclamation',
    'enrage-flare', 'ground-crack-warn', 'boss-roar-wave', 'lock-on-reticle',
  ].map((n) => `telegraphs/${n}`),
  ...[
    'card-reveal-flash', 'loot-beam', 'chest-open', 'star-burst-pickup',
    'level-up', 'coin-pickup', 'heal-plus', 'debuff-cleanse',
    'shield-gain', 'guard-break', 'combo-flash', 'respawn-shimmer',
  ].map((n) => `ui/${n}`),
  'fire/fire-breath', 'fire/meteor-strike', 'fire/phoenix-burst', 'fire/flame-ring',
  'explosions/fire-nova', 'explosions/firework-burst',
  'ice/frost-nova', 'ice/blizzard', 'ice/freeze-encase', 'ice/ice-shatter',
  'lightning/chain-lightning', 'lightning/lightning-strike', 'lightning/thunderclap', 'lightning/emp-shock-ring',
  'nature/poison-cloud', 'nature/vine-snare', 'nature/bloom-heal', 'nature/pollen-drift',
  'shadow/void-rift', 'shadow/void-implosion', 'shadow/soul-harvest', 'shadow/shadow-step', 'shadow/curse', 'shadow/dark-mist',
  'holy/holy-smite', 'holy/aegis-ward', 'holy/shield-bubble', 'holy/healing-circle', 'holy/resurrect',
  'arcane/gravity-well', 'arcane/polymorph-poof', 'arcane/teleport-in', 'arcane/blink-out',
  'water/tidal-wave', 'wind/wind-blade', 'wind/vacuum-pull',
  'melee/dual-claw-rend', 'melee/heavy-cleave',
  'impacts/ground-slam', 'impacts/crit-hit', 'impacts/hit-spark', 'impacts/death-poof', 'impacts/perfect-parry-flash', 'impacts/shockwave-ring',
  'projectiles/fireball-flight', 'projectiles/ice-shard-flight', 'projectiles/lightning-bolt-flight',
  'projectiles/shadow-bolt-flight', 'projectiles/holy-lance-flight', 'projectiles/poison-dart',
  'status/burning-aura', 'status/frozen-chill', 'status/poisoned', 'status/stun-stars',
  'status/silenced', 'status/taunt-aura', 'status/power-up-aura', 'status/haste',
];

const BGM_MAP = [
  { key: 'bgm_loop_1', src: 'background_music/bgm_loop_1.wav', slug: 'bgm_loop_1' },
  { key: 'bgm_loop_2', src: 'background_music/bgm_loop_2.wav', slug: 'bgm_loop_2' },
  { key: 'bgm_loop_3', src: 'background_music/bgm_loop_3.wav', slug: 'bgm_loop_3' },
  { key: 'bgm_loop_4', src: 'background_music/bgm_loop_4.wav', slug: 'bgm_loop_4' },
  { key: 'bgm_synth_1', src: 'background_music/bgm_loop_Arcade_Synth-Pop_1.wav', slug: 'bgm_synth_1' },
  { key: 'bgm_synth_2', src: 'background_music/bgm_loop_Arcade_Synth-Pop_2.wav', slug: 'bgm_synth_2' },
  { key: 'bgm_jungle_1', src: 'background_music/bgm_loop_Tribal_Jungle_Groove_1.wav', slug: 'bgm_jungle_1' },
  { key: 'bgm_jungle_2', src: 'background_music/bgm_loop_Tribal_Jungle_Groove_2.wav', slug: 'bgm_jungle_2' },
  { key: 'bgm_orchestral_1', src: 'background_music/bgm_loop_Heroic_Orchestral_1.wav', slug: 'bgm_orchestral_1' },
  { key: 'bgm_orchestral_2', src: 'background_music/bgm_loop_Heroic_Orchestral_2.wav', slug: 'bgm_orchestral_2' },
  { key: 'bgm_rock_1', src: 'background_music/bgm_loop_Upbeat_Action_Rock_1.wav', slug: 'bgm_rock_1' },
  { key: 'bgm_rock_2', src: 'background_music/bgm_loop_Upbeat_Action_Rock_1 (2).wav', slug: 'bgm_rock_2' },
  { key: 'bgm_boss_loop', src: 'zd_bgm_boss_loop.wav', slug: 'bgm_boss_loop' },
];

const SFX_MAP = [
  { key: 'sfx_buy', src: 'buy 1.wav' },
  { key: 'sfx_payfee', src: 'payfee 1.wav' },
  { key: 'sfx_dice', src: 'dice 1.wav' },
  { key: 'sfx_build', src: 'build 1.wav' },
  { key: 'sfx_place', src: 'zd_build_place.wav' },
  { key: 'sfx_move', src: 'move.wav' },
  { key: 'sfx_error', src: 'error 1.wav' },
  { key: 'sfx_gold', src: 'zd_coop_gold_send.wav' },
  { key: 'sfx_harvest', src: 'zd_farm_harvest.wav' },
  { key: 'sfx_upgrade_2', src: 'zd_build_upgrade.wav' },
  { key: 'sfx_upgrade_3', src: 'zd_build_upgrade_t3.wav' },
  { key: 'sfx_upgrade_legend', src: 'zd_build_upgrade_legend.wav' },
  { key: 'sfx_tech', src: 'zd_tech_research.wav' },
  { key: 'sfx_synergy', src: 'zd_coop_synergy.wav' },
  { key: 'sfx_slash', src: 'zd_atk_melee_slash.wav' },
  { key: 'sfx_bow', src: 'zd_atk_bow.wav' },
  { key: 'sfx_fireball', src: 'zd_atk_fireball.wav' },
  { key: 'sfx_frost', src: 'zd_atk_frost_cast.wav' },
  { key: 'sfx_ice_shatter', src: 'zd_atk_ice_shatter.wav' },
  { key: 'sfx_lightning', src: 'zd_atk_lightning.wav' },
  { key: 'sfx_splash', src: 'zd_atk_chef_splash.wav' },
  { key: 'sfx_crit', src: 'zd_atk_sniper_crit.wav' },
  { key: 'sfx_boom', src: 'zd_atk_cannon_boom.wav' },
  { key: 'sfx_horn_atk', src: 'zd_atk_elephant_horn.wav' },
  { key: 'sfx_roar', src: 'zd_enemy_lion_roar.wav' },
  { key: 'sfx_pop', src: 'zd_enemy_pop.wav' },
  { key: 'sfx_warning', src: 'zd_boss_warning.wav' },
  { key: 'sfx_meteor', src: 'zd_ult_carrot_meteor.wav' },
  { key: 'sfx_storm', src: 'zd_ult_unicorn_storm.wav' },
  { key: 'sfx_shield_up', src: 'zd_boss_shield_up.wav' },
  { key: 'sfx_shield_break', src: 'zd_boss_shield_break.wav' },
  { key: 'sfx_stomp', src: 'zd_boss_stomp.wav' },
  { key: 'sfx_rally', src: 'zd_rally_flag.wav' },
  { key: 'sfx_sync', src: 'zd_ult_sync_zoo.wav' },
  { key: 'sfx_gate_hit', src: 'zd_gate_hit.wav' },
  { key: 'sfx_wave_horn', src: 'zd_wave_horn.wav' },
  { key: 'sfx_win', src: 'win 1.wav' },
  { key: 'sfx_victory', src: 'zd_victory_fanfare.wav' },
  { key: 'sfx_loss', src: 'loss 1.wav' },
  { key: 'sfx_defeat', src: 'zd_defeat_sting.wav' },
];

function slugifyFolder(name) {
  return name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9\-]/g, '');
}

function slugifyAudioName(fileName) {
  const ext = path.extname(fileName).toLowerCase();
  const base = path.basename(fileName, ext);
  return base
    .toLowerCase()
    .replace(/[()]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') + ext;
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function isValidGlb(filePath) {
  if (!fs.existsSync(filePath)) return false;
  const st = fs.statSync(filePath);
  if (st.size < 12) return false;
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(4);
  fs.readSync(fd, buf, 0, 4, 0);
  fs.closeSync(fd);
  return buf[0] === 0x67 && buf[1] === 0x6c && buf[2] === 0x54 && buf[3] === 0x46; // 'glTF'
}

function readPngDimensions(filePath) {
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(24);
  fs.readSync(fd, buf, 0, 24, 0);
  fs.closeSync(fd);
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function loadCache() {
  try {
    return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function saveCache(cache) {
  fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2), 'utf8');
}

async function runGltfOptimize(input, output, args) {
  await execFileAsync(process.execPath, [GLTF_CLI, 'optimize', input, output, ...args], {
    windowsHide: true,
    maxBuffer: 10 * 1024 * 1024,
  });
  if (!isValidGlb(output)) {
    throw new Error(`Invalid GLB output produced for ${path.basename(input)}`);
  }
}

async function compressAnimalGlb(relSrc, cache) {
  const parts = relSrc.split('/');
  const folder = slugifyFolder(parts[0]);
  const filename = parts[1];
  const srcPath = path.join(SHARED_ASSETS, 'animal_3D_raw', relSrc);
  const dstDir = path.join(PUBLIC_ASSETS, 'models/animals', folder);
  const dstPath = path.join(dstDir, filename);
  ensureDir(dstDir);

  if (!fs.existsSync(srcPath)) {
    throw new Error(`Missing source animal GLB: ${srcPath}`);
  }
  const srcStat = fs.statSync(srcPath);
  const cacheKey = relSrc;
  const cached = cache[cacheKey];

  if (
    cached &&
    cached.srcSize === srcStat.size &&
    cached.srcMtime === srcStat.mtimeMs &&
    isValidGlb(dstPath)
  ) {
    const outStat = fs.statSync(dstPath);
    return {
      file: `${folder}/${filename}`,
      beforeBytes: srcStat.size,
      afterBytes: outStat.size,
      round: cached.round,
      skipped: true,
    };
  }

  const tmpPath = `${dstPath}.tmp-${process.pid}-${Math.random().toString(36).slice(2, 7)}.glb`;
  const tmpAlt = `${dstPath}.alt-${process.pid}-${Math.random().toString(36).slice(2, 7)}.glb`;
  const cleanup = () => {
    for (const p of [tmpPath, tmpAlt]) {
      try { if (fs.existsSync(p)) fs.unlinkSync(p); } catch { /* ignore */ }
    }
  };

  let bestBytes = Infinity;
  let usedRound = 'r1';

  try {
    // Round 1: High quality, no simplify
    await runGltfOptimize(srcPath, tmpPath, [
      '--compress', 'meshopt',
      '--texture-compress', 'webp',
      '--texture-size', '512',
      '--simplify', 'false',
    ]);
    bestBytes = fs.statSync(tmpPath).size;
    usedRound = 'r1';

    // Round 2: If > 300 KB, simplify 0.55 + tex 256
    if (bestBytes > TARGET_MAX_BYTES) {
      try {
        await runGltfOptimize(srcPath, tmpAlt, [
          '--compress', 'meshopt',
          '--texture-compress', 'webp',
          '--texture-size', '256',
          '--simplify', 'true',
          '--simplify-ratio', '0.55',
          '--simplify-error', '0.01',
        ]);
        const sz2 = fs.statSync(tmpAlt).size;
        if (sz2 < bestBytes) {
          fs.renameSync(tmpAlt, tmpPath);
          bestBytes = sz2;
          usedRound = 'r2';
        }
      } catch {
        // SkinnedMesh simplify fallback -> no simplify @ 256
        await runGltfOptimize(srcPath, tmpAlt, [
          '--compress', 'meshopt',
          '--texture-compress', 'webp',
          '--texture-size', '256',
          '--simplify', 'false',
        ]);
        const szFb = fs.statSync(tmpAlt).size;
        if (szFb < bestBytes) {
          fs.renameSync(tmpAlt, tmpPath);
          bestBytes = szFb;
          usedRound = 'fallback-256';
        }
      }
    }

    // Round 3: If still > 300 KB, simplify 0.30 + tex 256
    if (bestBytes > TARGET_MAX_BYTES) {
      try {
        await runGltfOptimize(srcPath, tmpAlt, [
          '--compress', 'meshopt',
          '--texture-compress', 'webp',
          '--texture-size', '256',
          '--simplify', 'true',
          '--simplify-ratio', '0.30',
          '--simplify-error', '0.01',
        ]);
        const sz3 = fs.statSync(tmpAlt).size;
        if (sz3 < bestBytes) {
          fs.renameSync(tmpAlt, tmpPath);
          bestBytes = sz3;
          usedRound = 'r3';
        }
      } catch {
        // Keep safe no-simplify fallback at 256 or 128
        try {
          await runGltfOptimize(srcPath, tmpAlt, [
            '--compress', 'meshopt',
            '--texture-compress', 'webp',
            '--texture-size', '128',
            '--simplify', 'false',
          ]);
          const szFb128 = fs.statSync(tmpAlt).size;
          if (szFb128 < bestBytes) {
            fs.renameSync(tmpAlt, tmpPath);
            bestBytes = szFb128;
            usedRound = 'fallback-128';
          }
        } catch {
          // keep best tmpPath already produced
        }
      }
    }

    // Extra texture-size 128 pass if still above 300 KB (helps high-res textures on SkinnedMeshes)
    if (bestBytes > TARGET_MAX_BYTES && !usedRound.startsWith('fallback-128')) {
      try {
        await runGltfOptimize(srcPath, tmpAlt, [
          '--compress', 'meshopt',
          '--texture-compress', 'webp',
          '--texture-size', '128',
          '--simplify', usedRound === 'r3' ? 'true' : 'false',
          ...(usedRound === 'r3' ? ['--simplify-ratio', '0.30', '--simplify-error', '0.01'] : []),
        ]);
        const sz128 = fs.statSync(tmpAlt).size;
        if (sz128 < bestBytes) {
          fs.renameSync(tmpAlt, tmpPath);
          bestBytes = sz128;
          usedRound = `${usedRound}+128`;
        }
      } catch {
        // ignore, keep tmpPath
      }
    }

    if (fs.existsSync(dstPath)) fs.unlinkSync(dstPath);
    fs.renameSync(tmpPath, dstPath);
    if (fs.existsSync(tmpAlt)) fs.unlinkSync(tmpAlt);

    cache[cacheKey] = { srcSize: srcStat.size, srcMtime: srcStat.mtimeMs, round: usedRound };
    return {
      file: `${folder}/${filename}`,
      beforeBytes: srcStat.size,
      afterBytes: bestBytes,
      round: usedRound,
      skipped: false,
    };
  } catch (err) {
    cleanup();
    throw err;
  }
}

async function runPool(items, worker, concurrency) {
  const results = new Array(items.length);
  let nextIdx = 0;
  let done = 0;
  const runners = Array.from({ length: concurrency }, async () => {
    while (true) {
      const idx = nextIdx++;
      if (idx >= items.length) break;
      results[idx] = await worker(items[idx], idx);
      done++;
      if (done % 15 === 0 || done === items.length) {
        console.log(`  [animals] ${done}/${items.length} processed...`);
      }
    }
  });
  await Promise.all(runners);
  return results;
}

function syncKenney() {
  console.log('\n[2/4] Syncing Kenney props & UI...');
  let count = 0;
  for (const pack of KENNEY_PACKS) {
    for (const rel of pack.files) {
      const src = path.join(SHARED_ASSETS, pack.srcBase, rel);
      const dst = path.join(PUBLIC_ASSETS, pack.dstBase, rel);
      if (!fs.existsSync(src)) throw new Error(`Missing Kenney file: ${src}`);
      ensureDir(path.dirname(dst));
      fs.copyFileSync(src, dst);
      count++;
    }
  }
  // Check skyboxes > 600 KB -> skip and use procedural shader sky dome
  for (const sky of KENNEY_SKYBOXES) {
    const src = path.join(SHARED_ASSETS, 'kenney_raw/kenney_skyboxes/Skyboxes', sky);
    if (fs.existsSync(src)) {
      const sz = fs.statSync(src).size;
      if (sz > SKYBOX_MAX_BYTES) {
        console.log(`  [skybox] Skipping ${sky} (${Math.round(sz / 1024)} KB > 600 KB) -> using procedural SkyDome shader`);
      } else {
        const dst = path.join(PUBLIC_ASSETS, 'models/kenney/skyboxes', sky);
        ensureDir(path.dirname(dst));
        fs.copyFileSync(src, dst);
        count++;
      }
    }
  }
  // Emotes (30 Vector Style 2 PNGs)
  for (const em of KENNEY_EMOTES_STYLE2) {
    const src = path.join(SHARED_ASSETS, 'kenney_raw/kenney_emotes-pack/PNG/Vector/Style 2', em);
    const dst = path.join(PUBLIC_ASSETS, 'ui/emotes', em);
    if (!fs.existsSync(src)) throw new Error(`Missing emote: ${src}`);
    ensureDir(path.dirname(dst));
    fs.copyFileSync(src, dst);
    count++;
  }
  console.log(`  Copied ${count} Kenney prop/emote files (isolated colormap.png per pack).`);
}

function syncVfx() {
  console.log('\n[3/4] Syncing px_vfx1 & px_vfx2 sprite-sheets + generating vfx-manifest.json...');
  const manifest = {};

  for (const rel of PX1_FILES) {
    const src = path.join(SHARED_ASSETS, 'px_vfx1/sheets', rel);
    const dst = path.join(PUBLIC_ASSETS, 'vfx/px1', rel);
    if (!fs.existsSync(src)) throw new Error(`Missing px_vfx1 file: ${src}`);
    ensureDir(path.dirname(dst));
    fs.copyFileSync(src, dst);
    const { width, height } = readPngDimensions(dst);
    const cols = Math.max(1, Math.round(width / height));
    const key = `px1/${rel.replace(/\.png$/i, '')}`;
    const isLoop = rel.includes('_aura') || rel.includes('_sigil') || rel.includes('_shield') || rel.includes('_orb');
    manifest[key] = {
      path: `/assets/vfx/px1/${rel}`,
      width,
      height,
      frameWidth: Math.round(width / cols),
      frameHeight: height,
      cols,
      rows: 1,
      frameCount: cols,
      fps: isLoop ? 12 : 16,
      loop: isLoop,
    };
  }

  for (const rel of PX2_FILES) {
    const srcImg = path.join(SHARED_ASSETS, 'px_vfx2/effects', rel, 'lit/grid/sprite-sheet.png');
    const srcMeta = path.join(SHARED_ASSETS, 'px_vfx2/effects', rel, 'lit/grid/manifest.json');
    const dst = path.join(PUBLIC_ASSETS, 'vfx/px2', `${rel}.png`);
    if (!fs.existsSync(srcImg)) throw new Error(`Missing px_vfx2 sheet: ${srcImg}`);
    ensureDir(path.dirname(dst));
    fs.copyFileSync(srcImg, dst);
    const { width, height } = readPngDimensions(dst);

    let cols = 1;
    let rows = 1;
    let frameCount = 1;
    let fps = 15;
    let loop = false;
    let frameWidth = width;
    let frameHeight = height;

    if (fs.existsSync(srcMeta)) {
      const meta = JSON.parse(fs.readFileSync(srcMeta, 'utf8'));
      const [sw, sh] = meta.source_size ?? [height, height];
      frameWidth = sw;
      frameHeight = sh;
      cols = Math.max(1, Math.round(width / sw));
      rows = Math.max(1, Math.round(height / sh));
      frameCount = Array.isArray(meta.frames) && meta.frames.length > 0 ? meta.frames.length : cols * rows;
      const durMs = meta.frames?.[0]?.duration?.numerator_ms ?? 66;
      fps = Math.max(6, Math.min(30, Math.round(1000 / Math.max(16, durMs))));
      loop = meta.loop_mode === 'loop';
    } else {
      cols = Math.max(1, Math.round(width / height));
      frameCount = cols;
      frameWidth = Math.round(width / cols);
      frameHeight = height;
    }

    const key = `px2/${rel}`;
    manifest[key] = {
      path: `/assets/vfx/px2/${rel}.png`,
      width,
      height,
      frameWidth,
      frameHeight,
      cols,
      rows,
      frameCount,
      fps,
      loop,
    };
  }

  const manifestPath = path.join(PUBLIC_ASSETS, 'vfx/vfx-manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
  console.log(`  Synced ${PX1_FILES.length} px_vfx1 + ${PX2_FILES.length} px_vfx2 sheets -> vfx-manifest.json (${Object.keys(manifest).length} entries).`);
}

function hasFfmpeg() {
  const res = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore', windowsHide: true });
  return res.status === 0;
}

function copyOrTranscodeAudio(src, dstBaseNoExt, bitrate, ffmpegAvailable) {
  if (ffmpegAvailable && path.extname(src).toLowerCase() === '.wav') {
    const out = `${dstBaseNoExt}.mp3`;
    ensureDir(path.dirname(out));
    const res = spawnSync(
      'ffmpeg',
      ['-y', '-i', src, '-codec:a', 'libmp3lame', '-b:a', bitrate, '-ac', '2', out],
      { stdio: 'ignore', windowsHide: true }
    );
    if (res.status === 0 && fs.existsSync(out) && fs.statSync(out).size > 0) {
      return out;
    }
  }
  const out = `${dstBaseNoExt}${path.extname(src).toLowerCase()}`;
  ensureDir(path.dirname(out));
  fs.copyFileSync(src, out);
  return out;
}

function syncAudio() {
  console.log('\n[4/4] Syncing SFX_raw & Kenney UI audio...');
  const ffmpegAvailable = hasFfmpeg();
  console.log(`  ffmpeg detected: ${ffmpegAvailable ? 'YES (transcoding WAV -> MP3)' : 'NO (keeping original WAV, BGM lazy-loaded)'}`);

  const audioManifest = { bgm: {}, sfx: {}, ui: {} };

  for (const item of BGM_MAP) {
    const src = path.join(SHARED_ASSETS, 'SFX_raw', item.src);
    if (!fs.existsSync(src)) throw new Error(`Missing BGM: ${src}`);
    const out = copyOrTranscodeAudio(src, path.join(PUBLIC_ASSETS, 'audio/bgm', item.slug), '128k', ffmpegAvailable);
    audioManifest.bgm[item.key] = `/assets/audio/bgm/${path.basename(out)}`;
  }

  for (const item of SFX_MAP) {
    const src = path.join(SHARED_ASSETS, 'SFX_raw', item.src);
    if (!fs.existsSync(src)) throw new Error(`Missing SFX: ${src}`);
    const slugFile = slugifyAudioName(item.src);
    const baseNoExt = slugFile.replace(/\.[^.]+$/, '');
    const out = copyOrTranscodeAudio(src, path.join(PUBLIC_ASSETS, 'audio/sfx', baseNoExt), '96k', ffmpegAvailable);
    audioManifest.sfx[item.key] = `/assets/audio/sfx/${path.basename(out)}`;
  }

  for (const item of KENNEY_UI_AUDIO) {
    const src = path.join(SHARED_ASSETS, item.src);
    if (!fs.existsSync(src)) throw new Error(`Missing UI audio: ${src}`);
    const dst = path.join(PUBLIC_ASSETS, 'audio/ui', item.dst);
    ensureDir(path.dirname(dst));
    fs.copyFileSync(src, dst);
    audioManifest.ui[item.key] = `/assets/audio/ui/${item.dst}`;
  }

  fs.writeFileSync(path.join(PUBLIC_ASSETS, 'audio/audio-manifest.json'), JSON.stringify(audioManifest, null, 2), 'utf8');
  console.log(`  Synced ${BGM_MAP.length} BGM + ${SFX_MAP.length} SFX + ${KENNEY_UI_AUDIO.length} UI audio files.`);
}

async function main() {
  if (!fs.existsSync(GLTF_CLI)) {
    throw new Error(`Missing @gltf-transform/cli at ${GLTF_CLI}. Run: npm --prefix scripts install`);
  }
  ensureDir(PUBLIC_ASSETS);

  console.log(`[1/4] Compressing ${ANIMAL_FILES.length} animal GLBs (target <= 300 KB, Meshopt+WebP)...`);
  const cache = loadCache();
  const reportRows = await runPool(ANIMAL_FILES, (rel) => compressAnimalGlb(rel, cache), CONCURRENCY);
  saveCache(cache);

  const totalBefore = reportRows.reduce((s, r) => s + r.beforeBytes, 0);
  const totalAfter = reportRows.reduce((s, r) => s + r.afterBytes, 0);
  const under300 = reportRows.filter((r) => r.afterBytes <= TARGET_MAX_BYTES).length;
  const maxAfter = Math.max(...reportRows.map((r) => r.afterBytes));
  const avgAfter = totalAfter / reportRows.length;

  const over300 = reportRows
    .filter((r) => r.afterBytes > TARGET_MAX_BYTES)
    .sort((a, b) => b.afterBytes - a.afterBytes);

  const report = {
    generatedAt: new Date().toISOString(),
    fileCount: reportRows.length,
    totalBeforeMB: +(totalBefore / 1048576).toFixed(2),
    totalAfterMB: +(totalAfter / 1048576).toFixed(2),
    reductionPct: +((1 - totalAfter / totalBefore) * 100).toFixed(1),
    under300KBCount: under300,
    avgAfterKB: +(avgAfter / 1024).toFixed(1),
    maxAfterKB: +(maxAfter / 1024).toFixed(1),
    files: reportRows.map((r) => ({
      file: r.file,
      beforeKB: +(r.beforeBytes / 1024).toFixed(1),
      afterKB: +(r.afterBytes / 1024).toFixed(1),
      round: r.round,
    })),
  };

  fs.writeFileSync(
    path.join(PUBLIC_ASSETS, 'models/animals/compression-report.json'),
    JSON.stringify(report, null, 2),
    'utf8'
  );

  console.log(
    `  DONE animals: ${report.totalBeforeMB} MB -> ${report.totalAfterMB} MB (-${report.reductionPct}%) | ` +
    `${under300}/${reportRows.length} <= 300 KB | avg ${report.avgAfterKB} KB | max ${report.maxAfterKB} KB`
  );
  if (over300.length > 0) {
    console.log(`  Files > 300 KB (${over300.length}):`);
    for (const r of over300.slice(0, 10)) {
      console.log(`    - ${r.file}: ${(r.beforeBytes / 1024).toFixed(0)} KB -> ${(r.afterBytes / 1024).toFixed(0)} KB (${r.round})`);
    }
  }

  syncKenney();
  syncVfx();
  syncAudio();

  console.log('\nAsset sync complete!');
}

main().catch((err) => {
  console.error('sync-assets FAILED:', err);
  process.exit(1);
});
