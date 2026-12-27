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
  // Thần Quái 9 Vàng (3 — .obj -> sculpted PBR .glb)
  'monster/stone-golem.obj',
  'monster/werewolf-creature.obj',
  'monster/insectoid-alien.obj',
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

const KENNEY_2D_ICONS = [
  // A. 13 Traits (7 Origins + 6 Elements)
  { key: 'trait_dino', category: 'traits', file: 'trait_dino.png', source: 'kenney_board-game-icons/PNG/Default (64px)/skull.png', tone: 'light', defaultBg: '#dc2626' },
  { key: 'trait_ocean', category: 'traits', file: 'trait_ocean.png', source: 'kenney_emotes-pack/PNG/Vector/Style 8/emote_drops.png', tone: 'colored', defaultBg: '#0e3a53' },
  { key: 'trait_jungle', category: 'traits', file: 'trait_jungle.png', source: 'kenney_board-game-icons/PNG/Default (64px)/chess_knight.png', tone: 'light', defaultBg: '#059669' },
  { key: 'trait_butterfly', category: 'traits', file: 'trait_butterfly.png', source: 'kenney_puzzle-pack-2/PNG/Tiles pink/tilePink_67.png', tone: 'colored', defaultBg: '#4a044e' },
  { key: 'trait_sky', category: 'traits', file: 'trait_sky.png', source: 'kenney_board-game-icons/PNG/Default (64px)/award.png', tone: 'light', defaultBg: '#2563eb' },
  { key: 'trait_plains', category: 'traits', file: 'trait_plains.png', source: 'kenney_board-game-icons/PNG/Default (64px)/resource_wheat.png', tone: 'light', defaultBg: '#b45309' },
  { key: 'trait_cartoon', category: 'traits', file: 'trait_cartoon.png', source: 'kenney_board-game-icons/PNG/Default (64px)/puzzle.png', tone: 'light', defaultBg: '#db2777' },
  { key: 'trait_fire', category: 'traits', file: 'trait_fire.png', source: 'kenney_board-game-icons/PNG/Default (64px)/fire.png', tone: 'light', defaultBg: '#ea580c' },
  { key: 'trait_ice', category: 'traits', file: 'trait_ice.png', source: 'kenney_puzzle-pack-2/PNG/Particles blue/particleBlue_6.png', tone: 'colored', defaultBg: '#0c4a6e' },
  { key: 'trait_lightning', category: 'traits', file: 'trait_lightning.png', source: 'kenney_emotes-pack/PNG/Vector/Style 8/emote_alert.png', tone: 'colored', defaultBg: '#1e293b' },
  { key: 'trait_poison', category: 'traits', file: 'trait_poison.png', source: 'kenney_board-game-icons/PNG/Default (64px)/flask_full.png', tone: 'light', defaultBg: '#15803d' },
  { key: 'trait_shadow', category: 'traits', file: 'trait_shadow.png', source: 'kenney_game-icons-expansion/Game icons (base)/PNG/White/2x/contrast.png', tone: 'light', defaultBg: '#6b21a8' },
  { key: 'trait_holy', category: 'traits', file: 'trait_holy.png', source: 'kenney_puzzle-pack-2/PNG/Particles yellow/particleYellow_6.png', tone: 'colored', defaultBg: '#713f12' },

  // B. 6 Base Components
  { key: 'sigil_lua', category: 'items', file: 'sigil_lua.png', source: 'kenney_puzzle-pack-2/PNG/Tiles orange/tileOrange_69.png', tone: 'colored', defaultBg: '#7c2d12' },
  { key: 'sigil_bang', category: 'items', file: 'sigil_bang.png', source: 'kenney_puzzle-pack-2/PNG/Tiles blue/tileBlue_63.png', tone: 'colored', defaultBg: '#0c4a6e' },
  { key: 'sigil_set', category: 'items', file: 'sigil_set.png', source: 'kenney_puzzle-pack-2/PNG/Tiles yellow/tileYellow_67.png', tone: 'colored', defaultBg: '#713f12' },
  { key: 'sigil_doc', category: 'items', file: 'sigil_doc.png', source: 'kenney_board-game-icons/PNG/Default (64px)/flask_half.png', tone: 'light', defaultBg: '#15803d' },
  { key: 'sigil_toi', category: 'items', file: 'sigil_toi.png', source: 'kenney_puzzle-pack-2/PNG/Tiles black/tileBlack_64.png', tone: 'colored', defaultBg: '#4c1d95' },
  { key: 'sigil_sang', category: 'items', file: 'sigil_sang.png', source: 'kenney_puzzle-pack-2/PNG/Tiles yellow/tileYellow_65.png', tone: 'colored', defaultBg: '#854d0e' },

  // C. 21 Combined Items
  { key: 'item_kiem_lua_bang', category: 'items', file: 'item_kiem_lua_bang.png', source: 'kenney_cursor-pack/PNG/Outline/Double/tool_sword_a.png', tone: 'outlined', defaultBg: '#ea580c' },
  { key: 'item_dao_tang_toc', category: 'items', file: 'item_dao_tang_toc.png', source: 'kenney_cursor-pack/PNG/Outline/Double/tool_axe_single.png', tone: 'outlined', defaultBg: '#d97706' },
  { key: 'item_gay_dot_doc', category: 'items', file: 'item_gay_dot_doc.png', source: 'kenney_cursor-pack/PNG/Outline/Double/tool_torch.png', tone: 'outlined', defaultBg: '#65a30d' },
  { key: 'item_kiem_hut_mau', category: 'items', file: 'item_kiem_hut_mau.png', source: 'kenney_board-game-icons/PNG/Default (64px)/sword.png', tone: 'light', defaultBg: '#dc2626' },
  { key: 'item_ao_giap_lua', category: 'items', file: 'item_ao_giap_lua.png', source: 'kenney_board-game-icons/PNG/Default (64px)/campfire.png', tone: 'light', defaultBg: '#c2410c' },
  { key: 'item_khien_giat_set', category: 'items', file: 'item_khien_giat_set.png', source: 'kenney_board-game-icons/PNG/Default (64px)/dice_shield.png', tone: 'light', defaultBg: '#0284c7' },
  { key: 'item_tim_hoi_mau', category: 'items', file: 'item_tim_hoi_mau.png', source: 'kenney_puzzle-pack-2/PNG/Tiles green/tileGreen_71.png', tone: 'colored', defaultBg: '#064e3b' },
  { key: 'item_gang_khang_choang', category: 'items', file: 'item_gang_khang_choang.png', source: 'kenney_cursor-pack/PNG/Outline/Double/gauntlet_default.png', tone: 'outlined', defaultBg: '#6366f1' },
  { key: 'item_giap_khien_bang', category: 'items', file: 'item_giap_khien_bang.png', source: 'kenney_board-game-icons/PNG/Default (64px)/tag_shield.png', tone: 'light', defaultBg: '#0369a1' },
  { key: 'item_truong_set_doc', category: 'items', file: 'item_truong_set_doc.png', source: 'kenney_cursor-pack/PNG/Outline/Double/tool_wand.png', tone: 'outlined', defaultBg: '#84cc16' },
  { key: 'item_no_xuyen_giap', category: 'items', file: 'item_no_xuyen_giap.png', source: 'kenney_cursor-pack/PNG/Outline/Double/tool_bow.png', tone: 'outlined', defaultBg: '#9333ea' },
  { key: 'item_giay_tang_toc', category: 'items', file: 'item_giay_tang_toc.png', source: 'kenney_cursor-pack/PNG/Outline/Double/boot.png', tone: 'outlined', defaultBg: '#ca8a04' },
  { key: 'item_cau_phep_chi_mang', category: 'items', file: 'item_cau_phep_chi_mang.png', source: 'kenney_puzzle-pack-2/PNG/Balls/Blue/ballBlue_01.png', tone: 'colored', defaultBg: '#581c87' },
  { key: 'item_chen_hoi_mau', category: 'items', file: 'item_chen_hoi_mau.png', source: 'kenney_game-icons-expansion/Game icons (base)/PNG/White/2x/trophy.png', tone: 'light', defaultBg: '#15803d' },
  { key: 'item_vuong_mien_toan_nang', category: 'items', file: 'item_vuong_mien_toan_nang.png', source: 'kenney_board-game-icons/PNG/Default (64px)/crown_a.png', tone: 'light', defaultBg: '#b45309' },
  { key: 'item_dai_kiem_lua', category: 'items', file: 'item_dai_kiem_lua.png', source: 'kenney_cursor-pack/PNG/Outline/Double/tool_sword_b.png', tone: 'outlined', defaultBg: '#dc2626' },
  { key: 'item_giap_bang_phan_don', category: 'items', file: 'item_giap_bang_phan_don.png', source: 'kenney_board-game-icons/PNG/Default (64px)/chess_rook.png', tone: 'light', defaultBg: '#0284c7' },
  { key: 'item_riu_set_lien_hoan', category: 'items', file: 'item_riu_set_lien_hoan.png', source: 'kenney_cursor-pack/PNG/Outline/Double/tool_axe.png', tone: 'outlined', defaultBg: '#ca8a04' },
  { key: 'item_bom_doc_phep', category: 'items', file: 'item_bom_doc_phep.png', source: 'kenney_cursor-pack/PNG/Outline/Double/tool_bomb.png', tone: 'outlined', defaultBg: '#16a34a' },
  { key: 'item_luoi_hai_ket_lieu', category: 'items', file: 'item_luoi_hai_ket_lieu.png', source: 'kenney_cursor-pack/PNG/Outline/Double/tool_pickaxe.png', tone: 'outlined', defaultBg: '#7c3aed' },
  { key: 'item_khien_giai_khong_che', category: 'items', file: 'item_khien_giai_khong_che.png', source: 'kenney_board-game-icons/PNG/Default (64px)/shield.png', tone: 'light', defaultBg: '#b45309' },

  // D. 46 UI, Status & Quick Emotes
  { key: 'ui_gold', category: 'ui', file: 'gold.png', source: 'kenney_puzzle-pack-2/PNG/Coins/coin_11.png', tone: 'colored' },
  { key: 'ui_heart', category: 'ui', file: 'heart.png', source: 'kenney_emotes-pack/PNG/Vector/Style 8/emote_heart.png', tone: 'colored' },
  { key: 'ui_heart_broken', category: 'ui', file: 'heart_broken.png', source: 'kenney_emotes-pack/PNG/Vector/Style 8/emote_heartBroken.png', tone: 'colored' },
  { key: 'ui_hearts', category: 'ui', file: 'hearts.png', source: 'kenney_emotes-pack/PNG/Vector/Style 8/emote_hearts.png', tone: 'colored' },
  { key: 'ui_star', category: 'ui', file: 'star.png', source: 'kenney_puzzle-pack-2/PNG/Particles yellow/particleYellow_3.png', tone: 'colored' },
  { key: 'ui_stars', category: 'ui', file: 'stars.png', source: 'kenney_emotes-pack/PNG/Vector/Style 8/emote_stars.png', tone: 'colored' },
  { key: 'ui_crown', category: 'ui', file: 'crown.png', source: 'kenney_board-game-icons/PNG/Default (64px)/crown_b.png', tone: 'light', defaultBg: '#b45309' },
  { key: 'ui_trophy', category: 'ui', file: 'trophy.png', source: 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/trophy.png', tone: 'dark' },
  { key: 'ui_book', category: 'ui', file: 'book.png', source: 'kenney_board-game-icons/PNG/Default (64px)/book_open.png', tone: 'light', defaultBg: '#0284c7' },
  { key: 'ui_lock', category: 'ui', file: 'lock.png', source: 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/locked.png', tone: 'dark' },
  { key: 'ui_unlock', category: 'ui', file: 'unlock.png', source: 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/unlocked.png', tone: 'dark' },
  { key: 'ui_audio_on', category: 'ui', file: 'audio_on.png', source: 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/musicOn.png', tone: 'dark' },
  { key: 'ui_audio_off', category: 'ui', file: 'audio_off.png', source: 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/musicOff.png', tone: 'dark' },
  { key: 'ui_fullscreen', category: 'ui', file: 'fullscreen.png', source: 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/larger.png', tone: 'dark' },
  { key: 'ui_ready', category: 'ui', file: 'ready.png', source: 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/checkmark.png', tone: 'dark' },
  { key: 'ui_close', category: 'ui', file: 'close.png', source: 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/cross.png', tone: 'dark' },
  { key: 'ui_roll', category: 'ui', file: 'roll.png', source: 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/return.png', tone: 'dark' },
  { key: 'ui_xp', category: 'ui', file: 'xp.png', source: 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/arrowUp.png', tone: 'dark' },
  { key: 'ui_sell', category: 'ui', file: 'sell.png', source: 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/trashcan.png', tone: 'dark' },
  { key: 'ui_remover', category: 'ui', file: 'remover.png', source: 'kenney_cursor-pack/PNG/Outline/Double/tool_hammer.png', tone: 'outlined' },
  { key: 'ui_ping', category: 'ui', file: 'ping.png', source: 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/target.png', tone: 'dark' },
  { key: 'ui_damage_meter', category: 'ui', file: 'damage_meter.png', source: 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/barsVertical.png', tone: 'dark' },
  { key: 'ui_alert', category: 'ui', file: 'alert.png', source: 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/warning.png', tone: 'dark' },
  { key: 'ui_question', category: 'ui', file: 'question.png', source: 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/question.png', tone: 'dark' },
  { key: 'ui_timer', category: 'ui', file: 'timer.png', source: 'kenney_cursor-pack/PNG/Outline/Double/busy_hourglass.png', tone: 'outlined' },
  { key: 'ui_coop', category: 'ui', file: 'coop.png', source: 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/multiplayer.png', tone: 'dark' },
  { key: 'ui_solo', category: 'ui', file: 'solo.png', source: 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/singleplayer.png', tone: 'dark' },
  { key: 'ui_augment_hex', category: 'ui', file: 'augment_hex.png', source: 'kenney_board-game-icons/PNG/Default (64px)/hexagon.png', tone: 'light', defaultBg: '#0284c7' },
  { key: 'ui_augment_forge', category: 'ui', file: 'augment_forge.png', source: 'kenney_cursor-pack/PNG/Outline/Double/tool_wrench.png', tone: 'outlined' },
  { key: 'ui_augment_colossus', category: 'ui', file: 'augment_colossus.png', source: 'kenney_emotes-pack/PNG/Vector/Style 8/emote_anger.png', tone: 'colored' },
  { key: 'ui_augment_emblem', category: 'ui', file: 'augment_emblem.png', source: 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/medal1.png', tone: 'dark' },
  { key: 'ui_augment_diamond', category: 'ui', file: 'augment_diamond.png', source: 'kenney_game-icons-expansion/PNG/Black/2x/diamond.png', tone: 'dark' },
  { key: 'ui_dots', category: 'ui', file: 'dots.png', source: 'kenney_emotes-pack/PNG/Vector/Style 8/emote_dots3.png', tone: 'colored' },
  { key: 'ui_exclamations', category: 'ui', file: 'exclamations.png', source: 'kenney_emotes-pack/PNG/Vector/Style 8/emote_exclamations.png', tone: 'colored' },
  { key: 'status_stun', category: 'ui', file: 'status_stun.png', source: 'kenney_emotes-pack/PNG/Vector/Style 8/emote_swirl.png', tone: 'colored' },
  { key: 'status_poison', category: 'ui', file: 'status_poison.png', source: 'kenney_emotes-pack/PNG/Vector/Style 8/emote_cloud.png', tone: 'colored' },
  { key: 'status_shield', category: 'ui', file: 'status_shield.png', source: 'kenney_board-game-icons/PNG/Default (64px)/tag_shield_1.png', tone: 'light', defaultBg: '#0369a1' },
  { key: 'status_slow', category: 'ui', file: 'status_slow.png', source: 'kenney_emotes-pack/PNG/Vector/Style 8/emote_drop.png', tone: 'colored' },
  { key: 'status_crit', category: 'ui', file: 'status_crit.png', source: 'kenney_board-game-icons/PNG/Default (64px)/exploding.png', tone: 'light', defaultBg: '#dc2626' },
  { key: 'status_heal', category: 'ui', file: 'status_heal.png', source: 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/plus.png', tone: 'dark' },
  { key: 'emote_happy', category: 'ui', file: 'emote_happy.png', source: 'kenney_emotes-pack/PNG/Vector/Style 2/emote_faceHappy.png', tone: 'colored' },
  { key: 'emote_laugh', category: 'ui', file: 'emote_laugh.png', source: 'kenney_emotes-pack/PNG/Vector/Style 2/emote_laugh.png', tone: 'colored' },
  { key: 'emote_heart', category: 'ui', file: 'emote_heart.png', source: 'kenney_emotes-pack/PNG/Vector/Style 2/emote_heart.png', tone: 'colored' },
  { key: 'emote_star', category: 'ui', file: 'emote_star.png', source: 'kenney_emotes-pack/PNG/Vector/Style 2/emote_star.png', tone: 'colored' },
  { key: 'emote_alert', category: 'ui', file: 'emote_alert.png', source: 'kenney_emotes-pack/PNG/Vector/Style 2/emote_alert.png', tone: 'colored' },
  { key: 'emote_sad', category: 'ui', file: 'emote_sad.png', source: 'kenney_emotes-pack/PNG/Vector/Style 2/emote_faceSad.png', tone: 'colored' },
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

function hash3(x, y, z) {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

function smoothNoise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const w = fz * fz * (3 - 2 * fz);
  const c000 = hash3(ix, iy, iz), c100 = hash3(ix + 1, iy, iz);
  const c010 = hash3(ix, iy + 1, iz), c110 = hash3(ix + 1, iy + 1, iz);
  const c001 = hash3(ix, iy, iz + 1), c101 = hash3(ix + 1, iy, iz + 1);
  const c011 = hash3(ix, iy + 1, iz + 1), c111 = hash3(ix + 1, iy + 1, iz + 1);
  const x00 = c000 + (c100 - c000) * u;
  const x10 = c010 + (c110 - c010) * u;
  const x01 = c001 + (c101 - c001) * u;
  const x11 = c011 + (c111 - c011) * u;
  const y0 = x00 + (x10 - x00) * v;
  const y1 = x01 + (x11 - x01) * v;
  return y0 + (y1 - y0) * w;
}

function clamp01(n) {
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

function mix3(a, b, t) {
  const k = clamp01(t);
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

function computeMonsterVertexColor(styleKey, nx, ny, nz, normalX, normalY, normalZ) {
  // nx, nz in [-1, 1], ny in [0, 1] (bottom to top)
  const cavity = clamp01(0.45 + 0.55 * (normalY * 0.55 + Math.abs(normalZ) * 0.3 + Math.abs(normalX) * 0.15));
  const fbm =
    smoothNoise3(nx * 5.2 + 3, ny * 6.4 + 1, nz * 5.2 + 7) * 0.65 +
    smoothNoise3(nx * 12.5, ny * 14.0, nz * 12.5) * 0.35;

  if (styleKey === 'stone-golem') {
    const stoneBase = [0.46, 0.50, 0.54];
    const crevice = [0.22, 0.25, 0.29];
    const highlight = [0.68, 0.72, 0.75];
    const runeGold = [0.95, 0.80, 0.30];
    const runeJade = [0.25, 0.85, 0.65];

    let col = mix3(crevice, stoneBase, clamp01(cavity * 0.75 + fbm * 0.45));
    col = mix3(col, highlight, clamp01((normalY - 0.35) * 0.85 + ny * 0.18));

    // Glowing rune core on upper chest & shoulder seams
    const chestDist = Math.hypot(nx * 1.15, (ny - 0.66) * 2.4, (nz - 0.35) * 1.4);
    const chestGlow = clamp01(1 - chestDist * 2.2);
    if (chestGlow > 0.05) col = mix3(col, runeGold, chestGlow * 0.88);

    const veinWave = Math.abs(Math.sin(nx * 9.5 + ny * 11.0 + fbm * 4.5));
    if (veinWave < 0.09 && ny > 0.25 && ny < 0.88) {
      col = mix3(col, runeJade, 0.68);
    }
    return col;
  }

  if (styleKey === 'werewolf-creature') {
    const darkFur = [0.24, 0.22, 0.30];
    const shadowFur = [0.14, 0.12, 0.18];
    const moonSilver = [0.58, 0.60, 0.72];
    const crimson = [0.88, 0.16, 0.24];

    const streak = smoothNoise3(nx * 14, ny * 5, nz * 14);
    let col = mix3(shadowFur, darkFur, clamp01(cavity * 0.65 + streak * 0.5));
    // Moonlit silver fur along shoulders, back & brow ridges
    const ridgeMask = clamp01((normalY + 0.15) * 0.75 * ny + streak * 0.25 - 0.2);
    col = mix3(col, moonSilver, ridgeMask * 0.78);

    // Blood-moon crimson mane, snout & clawed extremities
    const maneMask = clamp01(1 - Math.hypot(nx * 1.1, (ny - 0.76) * 3.0) * 1.6);
    const clawMask = ny < 0.18 || (Math.abs(nx) > 0.68 && ny < 0.52) ? 0.82 : 0;
    const snoutMask = ny > 0.74 && nz > 0.35 ? 0.75 : 0;
    const accent = Math.max(maneMask * 0.55, clawMask, snoutMask);
    if (accent > 0.05) col = mix3(col, crimson, accent);
    return col;
  }

  // insectoid-alien
  const chitinBase = [0.26, 0.14, 0.42];
  const deepVoid = [0.13, 0.08, 0.24];
  const bioEmerald = [0.20, 0.92, 0.48];
  const voidViolet = [0.65, 0.25, 0.95];

  let col = mix3(deepVoid, chitinBase, clamp01(cavity * 0.7 + fbm * 0.4));
  // Iridescent violet carapace sheen
  const sheen = clamp01(Math.abs(normalX * 0.5 + normalY * 0.7) * 0.9 + fbm * 0.2 - 0.25);
  col = mix3(col, voidViolet, sheen * 0.58);

  // Venomous emerald bio-luminescent thorax segments, carapace ridges & mandibles
  const ribBand = Math.abs(Math.sin(ny * 22.0 + fbm * 2.5));
  const thoraxMask = ny > 0.32 && ny < 0.82 && ribBand < 0.20 ? 0.72 : 0;
  const headGlow = ny > 0.76 && nz > 0.12 ? clamp01((ny - 0.74) * 3.4) * 0.82 : 0;
  const bio = Math.max(thoraxMask, headGlow);
  if (bio > 0.05) col = mix3(col, bioEmerald, bio);
  return col;
}

async function convertObjToGlb(srcObjPath, dstTmpGlbPath, styleKey) {
  const { Document, NodeIO } = await import('./node_modules/@gltf-transform/core/dist/index.js');
  const txt = fs.readFileSync(srcObjPath, 'utf8');
  const lines = txt.split(/\r?\n/);

  const rawV = [];
  const rawVt = [];
  const rawVn = [];
  const faces = [];

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line[0] === '#') continue;
    const p = line.split(/\s+/);
    const tag = p[0];
    if (tag === 'v' && p.length >= 4) {
      const x = Number(p[1]), y = Number(p[2]), z = Number(p[3]);
      rawV.push(x, y, z);
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    } else if (tag === 'vt' && p.length >= 3) {
      rawVt.push(Number(p[1]), 1 - Number(p[2]));
    } else if (tag === 'vn' && p.length >= 4) {
      rawVn.push(Number(p[1]), Number(p[2]), Number(p[3]));
    } else if (tag === 'f' && p.length >= 4) {
      const verts = [];
      for (let k = 1; k < p.length; k++) {
        const seg = p[k].split('/');
        const viRaw = parseInt(seg[0], 10);
        const tiRaw = seg[1] ? parseInt(seg[1], 10) : 0;
        const niRaw = seg[2] ? parseInt(seg[2], 10) : 0;
        const vCount = rawV.length / 3;
        const tCount = rawVt.length / 2;
        const nCount = rawVn.length / 3;
        const vi = viRaw < 0 ? vCount + viRaw : viRaw - 1;
        const ti = tiRaw === 0 ? -1 : tiRaw < 0 ? tCount + tiRaw : tiRaw - 1;
        const ni = niRaw === 0 ? -1 : niRaw < 0 ? nCount + niRaw : niRaw - 1;
        verts.push([vi, ti, ni]);
      }
      for (let k = 1; k < verts.length - 1; k++) {
        faces.push(verts[0], verts[k], verts[k + 1]);
      }
    }
  }

  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const halfX = Math.max(1e-4, (maxX - minX) * 0.5);
  const spanY = Math.max(1e-4, maxY - minY);
  const halfZ = Math.max(1e-4, (maxZ - minZ) * 0.5);

  const vertMap = new Map();
  const outPos = [];
  const outNorm = [];
  const outUv = [];
  const outCol = [];
  const outIdx = [];

  for (let i = 0; i < faces.length; i++) {
    const [vi, ti, ni] = faces[i];
    const key = `${vi}|${ti}|${ni}`;
    let idx = vertMap.get(key);
    if (idx === undefined) {
      idx = outPos.length / 3;
      vertMap.set(key, idx);

      const x = rawV[vi * 3] ?? 0;
      const y = rawV[vi * 3 + 1] ?? 0;
      const z = rawV[vi * 3 + 2] ?? 0;
      outPos.push(x, y, z);

      let nx = ni >= 0 ? (rawVn[ni * 3] ?? 0) : 0;
      let ny = ni >= 0 ? (rawVn[ni * 3 + 1] ?? 1) : 1;
      let nz = ni >= 0 ? (rawVn[ni * 3 + 2] ?? 0) : 0;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen; ny /= nLen; nz /= nLen;
      outNorm.push(nx, ny, nz);

      const u = ti >= 0 ? (rawVt[ti * 2] ?? 0) : 0;
      const v = ti >= 0 ? (rawVt[ti * 2 + 1] ?? 0) : 0;
      outUv.push(u, v);

      const col = computeMonsterVertexColor(
        styleKey,
        (x - cx) / halfX,
        (y - minY) / spanY,
        (z - cz) / halfZ,
        nx,
        ny,
        nz
      );
      outCol.push(col[0], col[1], col[2]);
    }
    outIdx.push(idx);
  }

  const doc = new Document();
  const buf = doc.createBuffer();
  const posAcc = doc.createAccessor('POSITION').setType('VEC3').setArray(new Float32Array(outPos)).setBuffer(buf);
  const normAcc = doc.createAccessor('NORMAL').setType('VEC3').setArray(new Float32Array(outNorm)).setBuffer(buf);
  const uvAcc = doc.createAccessor('TEXCOORD_0').setType('VEC2').setArray(new Float32Array(outUv)).setBuffer(buf);
  const colAcc = doc.createAccessor('COLOR_0').setType('VEC3').setArray(new Float32Array(outCol)).setBuffer(buf);
  const idxAcc = doc
    .createAccessor('INDICES')
    .setType('SCALAR')
    .setArray(outPos.length / 3 <= 65535 ? new Uint16Array(outIdx) : new Uint32Array(outIdx))
    .setBuffer(buf);

  const matCfg =
    styleKey === 'stone-golem'
      ? { metallic: 0.18, roughness: 0.72 }
      : styleKey === 'werewolf-creature'
        ? { metallic: 0.10, roughness: 0.68 }
        : { metallic: 0.22, roughness: 0.50 };

  const mat = doc
    .createMaterial(styleKey)
    .setBaseColorFactor([1, 1, 1, 1])
    .setMetallicFactor(matCfg.metallic)
    .setRoughnessFactor(matCfg.roughness);

  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', posAcc)
    .setAttribute('NORMAL', normAcc)
    .setAttribute('TEXCOORD_0', uvAcc)
    .setAttribute('COLOR_0', colAcc)
    .setIndices(idxAcc)
    .setMaterial(mat);

  const mesh = doc.createMesh(styleKey).addPrimitive(prim);
  const node = doc.createNode(styleKey).setMesh(mesh);
  doc.createScene('Scene').addChild(node);

  const io = new NodeIO();
  await io.write(dstTmpGlbPath, doc);
}

async function compressAnimalGlb(relSrc, cache) {
  const parts = relSrc.split('/');
  const folder = slugifyFolder(parts[0]);
  const filename = parts[1];
  const isObj = /\.obj$/i.test(filename);
  const outFilename = filename.replace(/\.obj$/i, '.glb');
  const srcPath = path.join(SHARED_ASSETS, 'animal_3D_raw', relSrc);
  const dstDir = path.join(PUBLIC_ASSETS, 'models/animals', folder);
  const dstPath = path.join(dstDir, outFilename);
  ensureDir(dstDir);

  if (!fs.existsSync(srcPath)) {
    throw new Error(`Missing source animal file: ${srcPath}`);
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
      file: `${folder}/${outFilename}`,
      beforeBytes: srcStat.size,
      afterBytes: outStat.size,
      round: cached.round,
      skipped: true,
    };
  }

  const randTag = `${process.pid}-${Math.random().toString(36).slice(2, 7)}`;
  const rawObjGlb = `${dstPath}.raw-${randTag}.glb`;
  const tmpPath = `${dstPath}.tmp-${randTag}.glb`;
  const tmpAlt = `${dstPath}.alt-${randTag}.glb`;
  const cleanup = () => {
    for (const p of [rawObjGlb, tmpPath, tmpAlt]) {
      try { if (fs.existsSync(p)) fs.unlinkSync(p); } catch { /* ignore */ }
    }
  };

  let bestBytes = Infinity;
  let usedRound = 'r1';

  try {
    let optInput = srcPath;
    if (isObj) {
      const styleKey = path.basename(filename, path.extname(filename)).toLowerCase();
      await convertObjToGlb(srcPath, rawObjGlb, styleKey);
      optInput = rawObjGlb;
    }

    // Round 1: High quality, no simplify
    await runGltfOptimize(optInput, tmpPath, [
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
        await runGltfOptimize(optInput, tmpAlt, [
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
        await runGltfOptimize(optInput, tmpAlt, [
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
        await runGltfOptimize(optInput, tmpAlt, [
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
          await runGltfOptimize(optInput, tmpAlt, [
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

    // Round 4 (static OBJ fallback): simplify 0.20 if still > 300 KB
    if (bestBytes > TARGET_MAX_BYTES && isObj) {
      try {
        await runGltfOptimize(optInput, tmpAlt, [
          '--compress', 'meshopt',
          '--simplify', 'true',
          '--simplify-ratio', '0.20',
          '--simplify-error', '0.015',
        ]);
        const sz4 = fs.statSync(tmpAlt).size;
        if (sz4 < bestBytes) {
          fs.renameSync(tmpAlt, tmpPath);
          bestBytes = sz4;
          usedRound = 'r4';
        }
      } catch {
        // keep best tmpPath
      }
    }

    // Extra texture-size 128 pass if still above 300 KB (helps high-res textures on SkinnedMeshes)
    if (bestBytes > TARGET_MAX_BYTES && !usedRound.startsWith('fallback-128')) {
      try {
        await runGltfOptimize(optInput, tmpAlt, [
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
    cleanup();

    cache[cacheKey] = { srcSize: srcStat.size, srcMtime: srcStat.mtimeMs, round: usedRound };
    return {
      file: `${folder}/${outFilename}`,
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
  // Remove legacy ui/emotes directory if present
  const legacyEmotesDir = path.join(PUBLIC_ASSETS, 'ui/emotes');
  if (fs.existsSync(legacyEmotesDir)) {
    fs.rmSync(legacyEmotesDir, { recursive: true, force: true });
    console.log('  Removed legacy client/public/assets/ui/emotes/ directory.');
  }

  // Sync curated 2D icons from shared_assets/kenney_2D_raw -> client/public/assets/ui/kenney2d/{traits,items,ui}/
  const kenney2dRoot = path.join(PUBLIC_ASSETS, 'ui/kenney2d');
  const expectedFiles = new Set();
  const manifestIcons = {};
  let iconBytes = 0;

  for (const item of KENNEY_2D_ICONS) {
    const src = path.join(SHARED_ASSETS, 'kenney_2D_raw', item.source);
    const dst = path.join(kenney2dRoot, item.category, item.file);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing kenney_2D_raw icon: ${src}`);
    }
    const raw = fs.readFileSync(src);
    if (raw.length < 8 || raw[0] !== 0x89 || raw[1] !== 0x50 || raw[2] !== 0x4e || raw[3] !== 0x47) {
      throw new Error(`Invalid PNG header for kenney_2D_raw icon: ${src}`);
    }
    ensureDir(path.dirname(dst));
    fs.writeFileSync(dst, raw);
    expectedFiles.add(`${item.category}/${item.file}`);
    iconBytes += raw.length;
    count++;

    manifestIcons[item.key] = {
      category: item.category,
      file: item.file,
      path: `/assets/ui/kenney2d/${item.category}/${item.file}`,
      source: item.source,
      tone: item.tone,
      ...(item.defaultBg ? { defaultBg: item.defaultBg } : {}),
    };
  }

  // Prune any orphan PNGs in kenney2d/{traits,items,ui}/
  for (const cat of ['traits', 'items', 'ui']) {
    const catDir = path.join(kenney2dRoot, cat);
    if (!fs.existsSync(catDir)) continue;
    for (const f of fs.readdirSync(catDir)) {
      if (!expectedFiles.has(`${cat}/${f}`)) {
        fs.unlinkSync(path.join(catDir, f));
      }
    }
  }

  const iconsManifestPath = path.join(kenney2dRoot, 'icons-manifest.json');
  fs.writeFileSync(
    iconsManifestPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        count: KENNEY_2D_ICONS.length,
        totalBytes: iconBytes,
        totalKB: +(iconBytes / 1024).toFixed(1),
        icons: manifestIcons,
      },
      null,
      2
    ),
    'utf8'
  );
  console.log(
    `  Copied ${count} Kenney prop/2D-icon files (${KENNEY_2D_ICONS.length} kenney_2D_raw icons, ${(iconBytes / 1024).toFixed(1)} KB -> icons-manifest.json).`
  );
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
    if (fs.existsSync(out) && fs.statSync(out).size > 0) return out;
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
  if (fs.existsSync(out) && fs.statSync(out).size > 0) return out;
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

const PLAYABLE_PORTRAITS = [
  // Khủng Long (6)
  { id: 'dino_raptor', cost: 1, relGlb: 'dinosaur/troodon.glb' },
  { id: 'dino_dilo', cost: 2, relGlb: 'dinosaur/dilophosaurus.glb' },
  { id: 'dino_trike', cost: 2, relGlb: 'dinosaur/einiosaurus.glb' },
  { id: 'dino_ptera', cost: 3, relGlb: 'dinosaur/rhamphorhynchus.glb' },
  { id: 'dino_spino', cost: 4, relGlb: 'dinosaur/spinosaurus.glb' },
  { id: 'dino_trex', cost: 5, relGlb: 'dinosaur/tyrannosaurus-rex.glb' },
  // Đại Dương (6)
  { id: 'ocean_stonefish', cost: 1, relGlb: 'fish/stonefish.glb' },
  { id: 'ocean_turtle', cost: 1, relGlb: 'turtle/mint-animated-low-poly-sea-turtle.glb' },
  { id: 'ocean_piranha', cost: 3, relGlb: 'fish/piranha-fish.glb' },
  { id: 'ocean_plesio', cost: 3, relGlb: 'reptile/mint-animated-plesiosaurus.glb' },
  { id: 'ocean_orca', cost: 4, relGlb: 'dolphin/mint-animated-orca.glb' },
  { id: 'ocean_megalodon', cost: 5, relGlb: 'shark/mint-animated-megalodon-shark.glb' },
  // Rừng Săn Mồi (6)
  { id: 'jungle_boar', cost: 1, relGlb: 'jungle/tasmanian-devil.glb' },
  { id: 'jungle_wolf', cost: 1, relGlb: 'wolf/mint-moving-red-fox.glb' },
  { id: 'jungle_bear', cost: 2, relGlb: 'bear/black-bear.glb' },
  { id: 'jungle_tiger', cost: 3, relGlb: 'jungle/african-lioness.glb' },
  { id: 'jungle_ape', cost: 4, relGlb: 'jungle/gigantopithecus.glb' },
  { id: 'jungle_saber', cost: 4, relGlb: 'jungle/saber-toothed-cat.glb' },
  // Cánh Bướm (6)
  { id: 'bfly_swallow', cost: 1, relGlb: 'butterfly/mint-animated-swallowtail-butterfly.glb' },
  { id: 'bfly_monarch', cost: 2, relGlb: 'butterfly/mint-animated-monarch-butterfly.glb' },
  { id: 'bfly_dragonfly', cost: 2, relGlb: 'butterfly/mint-animated-blue-dragonfly.glb' },
  { id: 'bfly_morpho', cost: 3, relGlb: 'butterfly/mint-animated-blue-morpho-butterfly.glb' },
  { id: 'bfly_luna', cost: 3, relGlb: 'butterfly/mint-animated-luna-moth.glb' },
  { id: 'bfly_atlas', cost: 4, relGlb: 'butterfly/mint-animated-atlas-moth.glb' },
  // Bầu Trời (6)
  { id: 'sky_penguin', cost: 1, relGlb: 'penguin/mint-animated-adelie-penguin.glb' },
  { id: 'sky_rooster', cost: 1, relGlb: 'chicken/mint-animated-rooster.glb' },
  { id: 'sky_hawk', cost: 2, relGlb: 'chicken/mint-animated-wild-turkey.glb' },
  { id: 'sky_raven', cost: 3, relGlb: 'bird/mint-animated-bat.glb' },
  { id: 'sky_condor', cost: 4, relGlb: 'bird/andean-condor.glb' },
  { id: 'sky_phoenix', cost: 5, relGlb: 'bird/mint-animated-stylized-fantasy-phoenix.glb' },
  // Thảo Nguyên (6)
  { id: 'plains_skunk', cost: 1, relGlb: 'racoon/mint-animated-striped-skunk.glb' },
  { id: 'plains_rhino', cost: 2, relGlb: 'pig/mint-animated-warthog.glb' },
  { id: 'plains_goat', cost: 2, relGlb: 'goat/mint-animated-merino-sheep.glb' },
  { id: 'plains_deer', cost: 3, relGlb: 'deer/mint-animated-scimitar-oryx.glb' },
  { id: 'plains_hippo', cost: 4, relGlb: 'elephant/mint-animated-hippopotamus.glb' },
  { id: 'plains_mammoth', cost: 5, relGlb: 'elephant/mint-animated-woolly-mammoth.glb' },
  // Ảo Ảnh Hoạt Hình (6)
  { id: 'toon_chick', cost: 1, relGlb: 'cartoon/cartoon-baby-chick.glb' },
  { id: 'toon_goldfish', cost: 2, relGlb: 'cartoon/cartoon-goldfish.glb' },
  { id: 'toon_raptor', cost: 2, relGlb: 'cartoon/cartoon-velociraptor.glb' },
  { id: 'toon_zebra', cost: 3, relGlb: 'cartoon/cartoon-zebra.glb' },
  { id: 'toon_elephant', cost: 4, relGlb: 'cartoon/cartoon-elephant.glb' },
  { id: 'toon_trex', cost: 5, relGlb: 'cartoon/cartoon-t-rex.glb' },
  // Thần Thú 7 Vàng (3)
  { id: 'apex_giganoto', cost: 7, relGlb: 'dinosaur/giganotosaurus.glb' },
  { id: 'apex_livyatan', cost: 7, relGlb: 'fish/livyatan.glb' },
  { id: 'apex_woolly_rhino', cost: 7, relGlb: 'jungle/woolly-rhinoceros.glb' },
  // Thần Quái 9 Vàng (3 — Mở khóa trong trận, dùng chung tỷ lệ bậc 5)
  { id: 'monster_stone_golem', cost: 9, relGlb: 'monster/stone-golem.glb' },
  { id: 'monster_werewolf', cost: 9, relGlb: 'monster/werewolf-creature.glb' },
  { id: 'monster_insectoid', cost: 9, relGlb: 'monster/insectoid-alien.glb' },
];

/** High-contrast medium-dark jewel radial gradients [center, edge] so BOTH white & dark beasts pop sharply */
const TIER_PORTRAIT_BG = {
  1: { center: [76, 94, 118], edge: [36, 48, 66] },    // cool slate-steel
  2: { center: [42, 118, 92], edge: [20, 64, 52] },    // emerald jade
  3: { center: [36, 108, 158], edge: [18, 56, 92] },   // sapphire ocean
  4: { center: [106, 62, 158], edge: [54, 28, 88] },   // royal amethyst
  5: { center: [164, 108, 30], edge: [84, 50, 14] },   // burnished gold
  7: { center: [184, 78, 142], edge: [72, 24, 96] },   // royal gold-violet prismatic
  9: { center: [168, 28, 52], edge: [58, 12, 28] },    // crimson-starlight mythic
};

function transformPoint(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

function normalizeVec3(x, y, z) {
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

function buildLookAtBasis(eye, target) {
  const forward = normalizeVec3(target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]);
  const right = normalizeVec3(
    forward[1] * 0 - forward[2] * 1,
    forward[2] * 0 - forward[0] * 0,
    forward[0] * 1 - forward[1] * 0
  );
  // right = cross(forward, up(0,1,0))
  const r = normalizeVec3(-forward[2], 0, forward[0]);
  // up = cross(right, forward)
  const u = [
    r[1] * forward[2] - r[2] * forward[1],
    r[2] * forward[0] - r[0] * forward[2],
    r[0] * forward[1] - r[1] * forward[0],
  ];
  void right;
  return { forward, right: r, up: u };
}

async function renderBeastPortraitWebp(glbPath, outPath, cost, io, sharpMod) {
  const doc = await io.read(glbPath);
  const root = doc.getRoot();
  const texCache = new Map();

  for (const tex of root.listTextures()) {
    const img = tex.getImage();
    if (!img) continue;
    try {
      const { data, info } = await sharpMod(Buffer.from(img)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      texCache.set(tex, { data, w: info.width, h: info.height });
    } catch {
      // skip undecodable texture; falls back to baseColorFactor
    }
  }

  // Collect all mesh triangles in world coordinates
  const tris = [];
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  const visitNode = (node) => {
    const mesh = node.getMesh();
    if (mesh) {
      const wm = node.getWorldMatrix();
      for (const prim of mesh.listPrimitives()) {
        const mode = prim.getMode();
        if (mode !== 4 && mode !== undefined) continue; // TRIANGLES only
        const pos = prim.getAttribute('POSITION');
        if (!pos) continue;
        const uv = prim.getAttribute('TEXCOORD_0');
        const col = prim.getAttribute('COLOR_0');
        const idx = prim.getIndices();
        const mat = prim.getMaterial();
        const bcf = mat ? mat.getBaseColorFactor() : [0.85, 0.85, 0.85, 1];
        const texObj = mat ? texCache.get(mat.getBaseColorTexture()) ?? null : null;

        const vCount = pos.getCount();
        const verts = new Float32Array(vCount * 3);
        const uvs = uv ? new Float32Array(vCount * 2) : null;
        const cols = col ? new Float32Array(vCount * 3) : null;
        const tmp = [0, 0, 0];
        const tmp2 = [0, 0, 0];
        const tmpC = [1, 1, 1, 1];

        for (let i = 0; i < vCount; i++) {
          pos.getElement(i, tmp);
          const p = transformPoint(wm, tmp[0], tmp[1], tmp[2]);
          verts[i * 3] = p[0];
          verts[i * 3 + 1] = p[1];
          verts[i * 3 + 2] = p[2];
          if (p[0] < minX) minX = p[0];
          if (p[1] < minY) minY = p[1];
          if (p[2] < minZ) minZ = p[2];
          if (p[0] > maxX) maxX = p[0];
          if (p[1] > maxY) maxY = p[1];
          if (p[2] > maxZ) maxZ = p[2];
          if (uv && uvs) {
            uv.getElement(i, tmp2);
            uvs[i * 2] = tmp2[0];
            uvs[i * 2 + 1] = tmp2[1];
          }
          if (col && cols) {
            col.getElement(i, tmpC);
            cols[i * 3] = tmpC[0];
            cols[i * 3 + 1] = tmpC[1];
            cols[i * 3 + 2] = tmpC[2];
          }
        }

        const triCount = idx ? Math.floor(idx.getCount() / 3) : Math.floor(vCount / 3);
        for (let t = 0; t < triCount; t++) {
          const i0 = idx ? idx.getScalar(t * 3) : t * 3;
          const i1 = idx ? idx.getScalar(t * 3 + 1) : t * 3 + 1;
          const i2 = idx ? idx.getScalar(t * 3 + 2) : t * 3 + 2;
          tris.push({ verts, uvs, cols, i0, i1, i2, bcf, texObj });
        }
      }
    }
    for (const child of node.listChildren()) visitNode(child);
  };

  for (const scene of root.listScenes()) {
    for (const child of scene.listChildren()) visitNode(child);
  }

  const SIZE = 256;
  const img = new Uint8Array(SIZE * SIZE * 4);
  const zBuf = new Float32Array(SIZE * SIZE);
  zBuf.fill(Infinity);

  // High-contrast medium-dark tier-tinted radial gradient background (crisp for white & dark beasts!)
  const tierGrad = TIER_PORTRAIT_BG[cost] ?? TIER_PORTRAIT_BG[1];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const dx = (x / SIZE - 0.5) * 2;
      const dy = (y / SIZE - 0.42) * 2;
      const d = Math.min(1, Math.hypot(dx, dy) / 1.18);
      const t = d * d;
      const off = (y * SIZE + x) * 4;
      const goldBoost =
        cost === 7
          ? Math.max(0, 1 - y / (SIZE * 0.55)) * 28
          : cost === 9
            ? Math.max(0, 1 - y / (SIZE * 0.48)) * 38
            : 0;
      img[off] = Math.min(255, Math.round(tierGrad.center[0] * (1 - t) + tierGrad.edge[0] * t + goldBoost));
      img[off + 1] = Math.min(255, Math.round(tierGrad.center[1] * (1 - t) + tierGrad.edge[1] * t + goldBoost * 0.72));
      img[off + 2] = Math.min(255, Math.round(tierGrad.center[2] * (1 - t) + tierGrad.edge[2] * t));
      img[off + 3] = 255;
    }
  }

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const spanX = Math.max(1e-4, maxX - minX);
  const spanY = Math.max(1e-4, maxY - minY);
  const spanZ = Math.max(1e-4, maxZ - minZ);
  const maxSpan = Math.max(spanX, spanY, spanZ);
  const scale = 1.18 / maxSpan;

  // Rotate around Y by -0.45 rad (dramatic 3/4 front view; all beasts face +Z)
  const yaw = -0.45;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  const eye = [0.34, 0.34, 1.95];
  const target = [0, 0.0, 0];
  const { forward, right, up } = buildLookAtBasis(eye, target);
  const fovScale = 1 / Math.tan((35 * Math.PI) / 360);
  const half = SIZE * 0.5;
  const sunDir = normalizeVec3(0.45, 0.78, 0.55);

  const projectVertex = (x, y, z) => {
    const nx = (x - cx) * scale;
    const ny = (y - cy) * scale;
    const nz = (z - cz) * scale;
    const rx = nx * cosY + nz * sinY;
    const rz = -nx * sinY + nz * cosY;
    const vx = rx - eye[0];
    const vy = ny - eye[1];
    const vz = rz - eye[2];
    const depth = vx * forward[0] + vy * forward[1] + vz * forward[2];
    if (depth <= 0.1) return null;
    const px = vx * right[0] + vy * right[1] + vz * right[2];
    const py = vx * up[0] + vy * up[1] + vz * up[2];
    const sx = half + (px / depth) * fovScale * half;
    const sy = half - (py / depth) * fovScale * half;
    return [sx, sy, depth, rx, ny, rz];
  };

  let fgPixels = 0;
  for (let ti = 0; ti < tris.length; ti++) {
    const tr = tris[ti];
    const { verts, uvs, cols, i0, i1, i2, bcf, texObj } = tr;
    const p0 = projectVertex(verts[i0 * 3], verts[i0 * 3 + 1], verts[i0 * 3 + 2]);
    const p1 = projectVertex(verts[i1 * 3], verts[i1 * 3 + 1], verts[i1 * 3 + 2]);
    const p2 = projectVertex(verts[i2 * 3], verts[i2 * 3 + 1], verts[i2 * 3 + 2]);
    if (!p0 || !p1 || !p2) continue;

    const minPx = Math.max(0, Math.floor(Math.min(p0[0], p1[0], p2[0])));
    const maxPx = Math.min(SIZE - 1, Math.ceil(Math.max(p0[0], p1[0], p2[0])));
    const minPy = Math.max(0, Math.floor(Math.min(p0[1], p1[1], p2[1])));
    const maxPy = Math.min(SIZE - 1, Math.ceil(Math.max(p0[1], p1[1], p2[1])));
    if (minPx > maxPx || minPy > maxPy) continue;

    const area = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p2[0] - p0[0]) * (p1[1] - p0[1]);
    if (Math.abs(area) < 1e-4) continue;
    const invArea = 1 / area;

    // Face normal in rotated space for bright sunlit double-sided shading
    const e1x = p1[3] - p0[3], e1y = p1[4] - p0[4], e1z = p1[5] - p0[5];
    const e2x = p2[3] - p0[3], e2y = p2[4] - p0[4], e2z = p2[5] - p0[5];
    const fn = normalizeVec3(
      e1y * e2z - e1z * e2y,
      e1z * e2x - e1x * e2z,
      e1x * e2y - e1y * e2x
    );
    const ndl = Math.abs(fn[0] * sunDir[0] + fn[1] * sunDir[1] + fn[2] * sunDir[2]);
    const hemi = 0.5 + 0.5 * fn[1];
    const light = Math.min(1.22, 0.54 + 0.54 * ndl + 0.16 * hemi);

    const invZ0 = 1 / p0[2];
    const invZ1 = 1 / p1[2];
    const invZ2 = 1 / p2[2];

    const u0 = uvs ? uvs[i0 * 2] : 0;
    const v0 = uvs ? uvs[i0 * 2 + 1] : 0;
    const u1 = uvs ? uvs[i1 * 2] : 0;
    const v1 = uvs ? uvs[i1 * 2 + 1] : 0;
    const u2 = uvs ? uvs[i2 * 2] : 0;
    const v2 = uvs ? uvs[i2 * 2 + 1] : 0;

    for (let y = minPy; y <= maxPy; y++) {
      for (let x = minPx; x <= maxPx; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const w0 = ((p1[0] - px) * (p2[1] - py) - (p2[0] - px) * (p1[1] - py)) * invArea;
        const w1 = ((p2[0] - px) * (p0[1] - py) - (p0[0] - px) * (p2[1] - py)) * invArea;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;

        const invZ = w0 * invZ0 + w1 * invZ1 + w2 * invZ2;
        const z = 1 / invZ;
        const bufIdx = y * SIZE + x;
        if (z >= zBuf[bufIdx]) continue;

        let cr = bcf[0], cg = bcf[1], cb = bcf[2], ca = bcf[3];
        if (texObj && uvs) {
          let tu = (w0 * u0 * invZ0 + w1 * u1 * invZ1 + w2 * u2 * invZ2) * z;
          let tv = (w0 * v0 * invZ0 + w1 * v1 * invZ1 + w2 * v2 * invZ2) * z;
          tu = tu - Math.floor(tu);
          tv = tv - Math.floor(tv);
          const tx = Math.min(texObj.w - 1, Math.max(0, Math.floor(tu * texObj.w)));
          const ty = Math.min(texObj.h - 1, Math.max(0, Math.floor(tv * texObj.h)));
          const toff = (ty * texObj.w + tx) * 4;
          const trA = texObj.data[toff + 3] / 255;
          if (trA < 0.25) continue;
          cr *= texObj.data[toff] / 255;
          cg *= texObj.data[toff + 1] / 255;
          cb *= texObj.data[toff + 2] / 255;
          ca *= trA;
        }
        if (cols) {
          cr *= w0 * cols[i0 * 3] + w1 * cols[i1 * 3] + w2 * cols[i2 * 3];
          cg *= w0 * cols[i0 * 3 + 1] + w1 * cols[i1 * 3 + 1] + w2 * cols[i2 * 3 + 1];
          cb *= w0 * cols[i0 * 3 + 2] + w1 * cols[i1 * 3 + 2] + w2 * cols[i2 * 3 + 2];
        }
        if (ca < 0.2) continue;

        if (zBuf[bufIdx] === Infinity) fgPixels++;
        zBuf[bufIdx] = z;

        // Slight sunlit gamma boost so colors look crisp & vibrant
        const r = Math.min(255, Math.round(Math.pow(Math.min(1, cr * light), 0.92) * 255));
        const g = Math.min(255, Math.round(Math.pow(Math.min(1, cg * light), 0.92) * 255));
        const b = Math.min(255, Math.round(Math.pow(Math.min(1, cb * light), 0.92) * 255));
        const off = bufIdx * 4;
        img[off] = r;
        img[off + 1] = g;
        img[off + 2] = b;
        img[off + 3] = 255;
      }
    }
  }

  ensureDir(path.dirname(outPath));
  await sharpMod(Buffer.from(img.buffer), { raw: { width: SIZE, height: SIZE, channels: 4 } })
    .resize(128, 128, { kernel: 'lanczos3' })
    .webp({ quality: 84 })
    .toFile(outPath);

  return fgPixels / (SIZE * SIZE);
}

async function syncPortraits(cache) {
  console.log(`\n[5/5] Pre-baking ${PLAYABLE_PORTRAITS.length} offline high-contrast 3D beast portraits (128x128 WebP)...`);
  const { NodeIO } = await import('./node_modules/@gltf-transform/core/dist/index.js');
  const { ALL_EXTENSIONS } = await import('./node_modules/@gltf-transform/extensions/dist/index.js');
  const { MeshoptDecoder } = await import('./node_modules/meshoptimizer/meshopt_decoder.mjs');
  const sharpMod = (await import('./node_modules/sharp/lib/index.js')).default;

  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

  const outDir = path.join(PUBLIC_ASSETS, 'ui/portraits');
  ensureDir(outDir);
  const VERSION = 'v2-contrast';
  let baked = 0;
  let skipped = 0;
  let minCov = 1;

  for (const entry of PLAYABLE_PORTRAITS) {
    const glbPath = path.join(PUBLIC_ASSETS, 'models/animals', entry.relGlb);
    const outPath = path.join(outDir, `${entry.id}.webp`);
    if (!fs.existsSync(glbPath)) throw new Error(`Missing compressed GLB for portrait: ${glbPath}`);
    const st = fs.statSync(glbPath);
    const cKey = `portrait:${entry.id}`;
    const cached = cache[cKey];
    if (
      cached &&
      cached.version === VERSION &&
      cached.glbSize === st.size &&
      cached.glbMtime === st.mtimeMs &&
      fs.existsSync(outPath) &&
      fs.statSync(outPath).size > 500
    ) {
      skipped++;
      continue;
    }

    const cov = await renderBeastPortraitWebp(glbPath, outPath, entry.cost, io, sharpMod);
    if (cov < minCov) minCov = cov;
    if (cov < 0.03) {
      console.warn(`  [portrait WARN] ${entry.id} low coverage: ${(cov * 100).toFixed(1)}%`);
    }
    cache[cKey] = { version: VERSION, glbSize: st.size, glbMtime: st.mtimeMs, cov: +cov.toFixed(3) };
    baked++;
  }

  saveCache(cache);
  console.log(`  Portraits done: baked ${baked}, cached ${skipped}, min coverage ${(minCov * 100).toFixed(1)}%`);
}

async function main() {
  if (!fs.existsSync(GLTF_CLI)) {
    throw new Error(`Missing @gltf-transform/cli at ${GLTF_CLI}. Run: npm --prefix scripts install`);
  }
  ensureDir(PUBLIC_ASSETS);

  console.log(`[1/5] Compressing ${ANIMAL_FILES.length} animal GLBs (target <= 300 KB, Meshopt+WebP)...`);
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
  await syncPortraits(cache);

  console.log('\nAsset sync complete!');
}

main().catch((err) => {
  console.error('sync-assets FAILED:', err);
  process.exit(1);
});
