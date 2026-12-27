export type IconCategory = 'traits' | 'items' | 'ui';
export type IconTone = 'light' | 'dark' | 'colored' | 'outlined';

export type IconKey =
  // 13 Traits (7 Origins + 6 Elements)
  | 'trait_dino'
  | 'trait_ocean'
  | 'trait_jungle'
  | 'trait_butterfly'
  | 'trait_sky'
  | 'trait_plains'
  | 'trait_cartoon'
  | 'trait_fire'
  | 'trait_ice'
  | 'trait_lightning'
  | 'trait_poison'
  | 'trait_shadow'
  | 'trait_holy'
  // 6 Base Components
  | 'sigil_lua'
  | 'sigil_bang'
  | 'sigil_set'
  | 'sigil_doc'
  | 'sigil_toi'
  | 'sigil_sang'
  // 21 Combined Items
  | 'item_kiem_lua_bang'
  | 'item_dao_tang_toc'
  | 'item_gay_dot_doc'
  | 'item_kiem_hut_mau'
  | 'item_ao_giap_lua'
  | 'item_khien_giat_set'
  | 'item_tim_hoi_mau'
  | 'item_gang_khang_choang'
  | 'item_giap_khien_bang'
  | 'item_truong_set_doc'
  | 'item_no_xuyen_giap'
  | 'item_giay_tang_toc'
  | 'item_cau_phep_chi_mang'
  | 'item_chen_hoi_mau'
  | 'item_vuong_mien_toan_nang'
  | 'item_dai_kiem_lua'
  | 'item_giap_bang_phan_don'
  | 'item_riu_set_lien_hoan'
  | 'item_bom_doc_phep'
  | 'item_luoi_hai_ket_lieu'
  | 'item_khien_giai_khong_che'
  // 46 UI, Status & Quick Emotes
  | 'ui_gold'
  | 'ui_heart'
  | 'ui_heart_broken'
  | 'ui_hearts'
  | 'ui_star'
  | 'ui_stars'
  | 'ui_crown'
  | 'ui_trophy'
  | 'ui_book'
  | 'ui_lock'
  | 'ui_unlock'
  | 'ui_audio_on'
  | 'ui_audio_off'
  | 'ui_fullscreen'
  | 'ui_ready'
  | 'ui_close'
  | 'ui_roll'
  | 'ui_xp'
  | 'ui_sell'
  | 'ui_remover'
  | 'ui_ping'
  | 'ui_damage_meter'
  | 'ui_alert'
  | 'ui_question'
  | 'ui_timer'
  | 'ui_coop'
  | 'ui_solo'
  | 'ui_augment_hex'
  | 'ui_augment_forge'
  | 'ui_augment_colossus'
  | 'ui_augment_emblem'
  | 'ui_augment_diamond'
  | 'ui_dots'
  | 'ui_exclamations'
  | 'status_stun'
  | 'status_poison'
  | 'status_shield'
  | 'status_slow'
  | 'status_crit'
  | 'status_heal'
  | 'emote_happy'
  | 'emote_laugh'
  | 'emote_heart'
  | 'emote_star'
  | 'emote_alert'
  | 'emote_sad';

export interface IconManifestEntry {
  key: IconKey;
  category: IconCategory;
  file: string;
  path: string;
  source: string;
  tone: IconTone;
  defaultBg?: string;
}

function makeEntry(
  key: IconKey,
  category: IconCategory,
  file: string,
  source: string,
  tone: IconTone,
  defaultBg?: string
): IconManifestEntry {
  return {
    key,
    category,
    file,
    path: `/assets/ui/kenney2d/${category}/${file}`,
    source,
    tone,
    ...(defaultBg ? { defaultBg } : {}),
  };
}

export const ICON_DEFS: Record<IconKey, IconManifestEntry> = {
  // A. 13 Traits (7 Origins + 6 Elements)
  trait_dino: makeEntry('trait_dino', 'traits', 'trait_dino.png', 'kenney_board-game-icons/PNG/Default (64px)/skull.png', 'light', '#dc2626'),
  trait_ocean: makeEntry('trait_ocean', 'traits', 'trait_ocean.png', 'kenney_emotes-pack/PNG/Vector/Style 8/emote_drops.png', 'colored', '#0e3a53'),
  trait_jungle: makeEntry('trait_jungle', 'traits', 'trait_jungle.png', 'kenney_board-game-icons/PNG/Default (64px)/chess_knight.png', 'light', '#059669'),
  trait_butterfly: makeEntry('trait_butterfly', 'traits', 'trait_butterfly.png', 'kenney_puzzle-pack-2/PNG/Tiles pink/tilePink_67.png', 'colored', '#4a044e'),
  trait_sky: makeEntry('trait_sky', 'traits', 'trait_sky.png', 'kenney_board-game-icons/PNG/Default (64px)/award.png', 'light', '#2563eb'),
  trait_plains: makeEntry('trait_plains', 'traits', 'trait_plains.png', 'kenney_board-game-icons/PNG/Default (64px)/resource_wheat.png', 'light', '#b45309'),
  trait_cartoon: makeEntry('trait_cartoon', 'traits', 'trait_cartoon.png', 'kenney_board-game-icons/PNG/Default (64px)/puzzle.png', 'light', '#db2777'),
  trait_fire: makeEntry('trait_fire', 'traits', 'trait_fire.png', 'kenney_board-game-icons/PNG/Default (64px)/fire.png', 'light', '#ea580c'),
  trait_ice: makeEntry('trait_ice', 'traits', 'trait_ice.png', 'kenney_puzzle-pack-2/PNG/Particles blue/particleBlue_6.png', 'colored', '#0c4a6e'),
  trait_lightning: makeEntry('trait_lightning', 'traits', 'trait_lightning.png', 'kenney_emotes-pack/PNG/Vector/Style 8/emote_alert.png', 'colored', '#1e293b'),
  trait_poison: makeEntry('trait_poison', 'traits', 'trait_poison.png', 'kenney_board-game-icons/PNG/Default (64px)/flask_full.png', 'light', '#15803d'),
  trait_shadow: makeEntry('trait_shadow', 'traits', 'trait_shadow.png', 'kenney_game-icons-expansion/Game icons (base)/PNG/White/2x/contrast.png', 'light', '#6b21a8'),
  trait_holy: makeEntry('trait_holy', 'traits', 'trait_holy.png', 'kenney_puzzle-pack-2/PNG/Particles yellow/particleYellow_6.png', 'colored', '#713f12'),

  // B. 6 Base Components
  sigil_lua: makeEntry('sigil_lua', 'items', 'sigil_lua.png', 'kenney_puzzle-pack-2/PNG/Tiles orange/tileOrange_69.png', 'colored', '#7c2d12'),
  sigil_bang: makeEntry('sigil_bang', 'items', 'sigil_bang.png', 'kenney_puzzle-pack-2/PNG/Tiles blue/tileBlue_63.png', 'colored', '#0c4a6e'),
  sigil_set: makeEntry('sigil_set', 'items', 'sigil_set.png', 'kenney_puzzle-pack-2/PNG/Tiles yellow/tileYellow_67.png', 'colored', '#713f12'),
  sigil_doc: makeEntry('sigil_doc', 'items', 'sigil_doc.png', 'kenney_board-game-icons/PNG/Default (64px)/flask_half.png', 'light', '#15803d'),
  sigil_toi: makeEntry('sigil_toi', 'items', 'sigil_toi.png', 'kenney_puzzle-pack-2/PNG/Tiles black/tileBlack_64.png', 'colored', '#4c1d95'),
  sigil_sang: makeEntry('sigil_sang', 'items', 'sigil_sang.png', 'kenney_puzzle-pack-2/PNG/Tiles yellow/tileYellow_65.png', 'colored', '#854d0e'),

  // C. 21 Combined Items
  item_kiem_lua_bang: makeEntry('item_kiem_lua_bang', 'items', 'item_kiem_lua_bang.png', 'kenney_cursor-pack/PNG/Outline/Double/tool_sword_a.png', 'outlined', '#ea580c'),
  item_dao_tang_toc: makeEntry('item_dao_tang_toc', 'items', 'item_dao_tang_toc.png', 'kenney_cursor-pack/PNG/Outline/Double/tool_axe_single.png', 'outlined', '#d97706'),
  item_gay_dot_doc: makeEntry('item_gay_dot_doc', 'items', 'item_gay_dot_doc.png', 'kenney_cursor-pack/PNG/Outline/Double/tool_torch.png', 'outlined', '#65a30d'),
  item_kiem_hut_mau: makeEntry('item_kiem_hut_mau', 'items', 'item_kiem_hut_mau.png', 'kenney_board-game-icons/PNG/Default (64px)/sword.png', 'light', '#dc2626'),
  item_ao_giap_lua: makeEntry('item_ao_giap_lua', 'items', 'item_ao_giap_lua.png', 'kenney_board-game-icons/PNG/Default (64px)/campfire.png', 'light', '#c2410c'),
  item_khien_giat_set: makeEntry('item_khien_giat_set', 'items', 'item_khien_giat_set.png', 'kenney_board-game-icons/PNG/Default (64px)/dice_shield.png', 'light', '#0284c7'),
  item_tim_hoi_mau: makeEntry('item_tim_hoi_mau', 'items', 'item_tim_hoi_mau.png', 'kenney_puzzle-pack-2/PNG/Tiles green/tileGreen_71.png', 'colored', '#064e3b'),
  item_gang_khang_choang: makeEntry('item_gang_khang_choang', 'items', 'item_gang_khang_choang.png', 'kenney_cursor-pack/PNG/Outline/Double/gauntlet_default.png', 'outlined', '#6366f1'),
  item_giap_khien_bang: makeEntry('item_giap_khien_bang', 'items', 'item_giap_khien_bang.png', 'kenney_board-game-icons/PNG/Default (64px)/tag_shield.png', 'light', '#0369a1'),
  item_truong_set_doc: makeEntry('item_truong_set_doc', 'items', 'item_truong_set_doc.png', 'kenney_cursor-pack/PNG/Outline/Double/tool_wand.png', 'outlined', '#84cc16'),
  item_no_xuyen_giap: makeEntry('item_no_xuyen_giap', 'items', 'item_no_xuyen_giap.png', 'kenney_cursor-pack/PNG/Outline/Double/tool_bow.png', 'outlined', '#9333ea'),
  item_giay_tang_toc: makeEntry('item_giay_tang_toc', 'items', 'item_giay_tang_toc.png', 'kenney_cursor-pack/PNG/Outline/Double/boot.png', 'outlined', '#ca8a04'),
  item_cau_phep_chi_mang: makeEntry('item_cau_phep_chi_mang', 'items', 'item_cau_phep_chi_mang.png', 'kenney_puzzle-pack-2/PNG/Balls/Blue/ballBlue_01.png', 'colored', '#581c87'),
  item_chen_hoi_mau: makeEntry('item_chen_hoi_mau', 'items', 'item_chen_hoi_mau.png', 'kenney_game-icons-expansion/Game icons (base)/PNG/White/2x/trophy.png', 'light', '#15803d'),
  item_vuong_mien_toan_nang: makeEntry('item_vuong_mien_toan_nang', 'items', 'item_vuong_mien_toan_nang.png', 'kenney_board-game-icons/PNG/Default (64px)/crown_a.png', 'light', '#b45309'),
  item_dai_kiem_lua: makeEntry('item_dai_kiem_lua', 'items', 'item_dai_kiem_lua.png', 'kenney_cursor-pack/PNG/Outline/Double/tool_sword_b.png', 'outlined', '#dc2626'),
  item_giap_bang_phan_don: makeEntry('item_giap_bang_phan_don', 'items', 'item_giap_bang_phan_don.png', 'kenney_board-game-icons/PNG/Default (64px)/chess_rook.png', 'light', '#0284c7'),
  item_riu_set_lien_hoan: makeEntry('item_riu_set_lien_hoan', 'items', 'item_riu_set_lien_hoan.png', 'kenney_cursor-pack/PNG/Outline/Double/tool_axe.png', 'outlined', '#ca8a04'),
  item_bom_doc_phep: makeEntry('item_bom_doc_phep', 'items', 'item_bom_doc_phep.png', 'kenney_cursor-pack/PNG/Outline/Double/tool_bomb.png', 'outlined', '#16a34a'),
  item_luoi_hai_ket_lieu: makeEntry('item_luoi_hai_ket_lieu', 'items', 'item_luoi_hai_ket_lieu.png', 'kenney_cursor-pack/PNG/Outline/Double/tool_pickaxe.png', 'outlined', '#7c3aed'),
  item_khien_giai_khong_che: makeEntry('item_khien_giai_khong_che', 'items', 'item_khien_giai_khong_che.png', 'kenney_board-game-icons/PNG/Default (64px)/shield.png', 'light', '#b45309'),

  // D. 46 UI, Status & Quick Emotes
  ui_gold: makeEntry('ui_gold', 'ui', 'gold.png', 'kenney_puzzle-pack-2/PNG/Coins/coin_11.png', 'colored'),
  ui_heart: makeEntry('ui_heart', 'ui', 'heart.png', 'kenney_emotes-pack/PNG/Vector/Style 8/emote_heart.png', 'colored'),
  ui_heart_broken: makeEntry('ui_heart_broken', 'ui', 'heart_broken.png', 'kenney_emotes-pack/PNG/Vector/Style 8/emote_heartBroken.png', 'colored'),
  ui_hearts: makeEntry('ui_hearts', 'ui', 'hearts.png', 'kenney_emotes-pack/PNG/Vector/Style 8/emote_hearts.png', 'colored'),
  ui_star: makeEntry('ui_star', 'ui', 'star.png', 'kenney_puzzle-pack-2/PNG/Particles yellow/particleYellow_3.png', 'colored'),
  ui_stars: makeEntry('ui_stars', 'ui', 'stars.png', 'kenney_emotes-pack/PNG/Vector/Style 8/emote_stars.png', 'colored'),
  ui_crown: makeEntry('ui_crown', 'ui', 'crown.png', 'kenney_board-game-icons/PNG/Default (64px)/crown_b.png', 'light', '#b45309'),
  ui_trophy: makeEntry('ui_trophy', 'ui', 'trophy.png', 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/trophy.png', 'dark'),
  ui_book: makeEntry('ui_book', 'ui', 'book.png', 'kenney_board-game-icons/PNG/Default (64px)/book_open.png', 'light', '#0284c7'),
  ui_lock: makeEntry('ui_lock', 'ui', 'lock.png', 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/locked.png', 'dark'),
  ui_unlock: makeEntry('ui_unlock', 'ui', 'unlock.png', 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/unlocked.png', 'dark'),
  ui_audio_on: makeEntry('ui_audio_on', 'ui', 'audio_on.png', 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/musicOn.png', 'dark'),
  ui_audio_off: makeEntry('ui_audio_off', 'ui', 'audio_off.png', 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/musicOff.png', 'dark'),
  ui_fullscreen: makeEntry('ui_fullscreen', 'ui', 'fullscreen.png', 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/larger.png', 'dark'),
  ui_ready: makeEntry('ui_ready', 'ui', 'ready.png', 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/checkmark.png', 'dark'),
  ui_close: makeEntry('ui_close', 'ui', 'close.png', 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/cross.png', 'dark'),
  ui_roll: makeEntry('ui_roll', 'ui', 'roll.png', 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/return.png', 'dark'),
  ui_xp: makeEntry('ui_xp', 'ui', 'xp.png', 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/arrowUp.png', 'dark'),
  ui_sell: makeEntry('ui_sell', 'ui', 'sell.png', 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/trashcan.png', 'dark'),
  ui_remover: makeEntry('ui_remover', 'ui', 'remover.png', 'kenney_cursor-pack/PNG/Outline/Double/tool_hammer.png', 'outlined'),
  ui_ping: makeEntry('ui_ping', 'ui', 'ping.png', 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/target.png', 'dark'),
  ui_damage_meter: makeEntry('ui_damage_meter', 'ui', 'damage_meter.png', 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/barsVertical.png', 'dark'),
  ui_alert: makeEntry('ui_alert', 'ui', 'alert.png', 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/warning.png', 'dark'),
  ui_question: makeEntry('ui_question', 'ui', 'question.png', 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/question.png', 'dark'),
  ui_timer: makeEntry('ui_timer', 'ui', 'timer.png', 'kenney_cursor-pack/PNG/Outline/Double/busy_hourglass.png', 'outlined'),
  ui_coop: makeEntry('ui_coop', 'ui', 'coop.png', 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/multiplayer.png', 'dark'),
  ui_solo: makeEntry('ui_solo', 'ui', 'solo.png', 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/singleplayer.png', 'dark'),
  ui_augment_hex: makeEntry('ui_augment_hex', 'ui', 'augment_hex.png', 'kenney_board-game-icons/PNG/Default (64px)/hexagon.png', 'light', '#0284c7'),
  ui_augment_forge: makeEntry('ui_augment_forge', 'ui', 'augment_forge.png', 'kenney_cursor-pack/PNG/Outline/Double/tool_wrench.png', 'outlined'),
  ui_augment_colossus: makeEntry('ui_augment_colossus', 'ui', 'augment_colossus.png', 'kenney_emotes-pack/PNG/Vector/Style 8/emote_anger.png', 'colored'),
  ui_augment_emblem: makeEntry('ui_augment_emblem', 'ui', 'augment_emblem.png', 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/medal1.png', 'dark'),
  ui_augment_diamond: makeEntry('ui_augment_diamond', 'ui', 'augment_diamond.png', 'kenney_game-icons-expansion/PNG/Black/2x/diamond.png', 'dark'),
  ui_dots: makeEntry('ui_dots', 'ui', 'dots.png', 'kenney_emotes-pack/PNG/Vector/Style 8/emote_dots3.png', 'colored'),
  ui_exclamations: makeEntry('ui_exclamations', 'ui', 'exclamations.png', 'kenney_emotes-pack/PNG/Vector/Style 8/emote_exclamations.png', 'colored'),

  // Combat Status Icons
  status_stun: makeEntry('status_stun', 'ui', 'status_stun.png', 'kenney_emotes-pack/PNG/Vector/Style 8/emote_swirl.png', 'colored'),
  status_poison: makeEntry('status_poison', 'ui', 'status_poison.png', 'kenney_emotes-pack/PNG/Vector/Style 8/emote_cloud.png', 'colored'),
  status_shield: makeEntry('status_shield', 'ui', 'status_shield.png', 'kenney_board-game-icons/PNG/Default (64px)/tag_shield_1.png', 'light', '#0369a1'),
  status_slow: makeEntry('status_slow', 'ui', 'status_slow.png', 'kenney_emotes-pack/PNG/Vector/Style 8/emote_drop.png', 'colored'),
  status_crit: makeEntry('status_crit', 'ui', 'status_crit.png', 'kenney_board-game-icons/PNG/Default (64px)/exploding.png', 'light', '#dc2626'),
  status_heal: makeEntry('status_heal', 'ui', 'status_heal.png', 'kenney_game-icons-expansion/Game icons (base)/PNG/Black/2x/plus.png', 'dark'),

  // 6 Quick Co-op Emotes
  emote_happy: makeEntry('emote_happy', 'ui', 'emote_happy.png', 'kenney_emotes-pack/PNG/Vector/Style 2/emote_faceHappy.png', 'colored'),
  emote_laugh: makeEntry('emote_laugh', 'ui', 'emote_laugh.png', 'kenney_emotes-pack/PNG/Vector/Style 2/emote_laugh.png', 'colored'),
  emote_heart: makeEntry('emote_heart', 'ui', 'emote_heart.png', 'kenney_emotes-pack/PNG/Vector/Style 2/emote_heart.png', 'colored'),
  emote_star: makeEntry('emote_star', 'ui', 'emote_star.png', 'kenney_emotes-pack/PNG/Vector/Style 2/emote_star.png', 'colored'),
  emote_alert: makeEntry('emote_alert', 'ui', 'emote_alert.png', 'kenney_emotes-pack/PNG/Vector/Style 2/emote_alert.png', 'colored'),
  emote_sad: makeEntry('emote_sad', 'ui', 'emote_sad.png', 'kenney_emotes-pack/PNG/Vector/Style 2/emote_faceSad.png', 'colored'),
};

export const ALL_ICON_KEYS: IconKey[] = Object.keys(ICON_DEFS) as IconKey[];

export const QUICK_EMOTE_KEYS: IconKey[] = [
  'emote_happy',
  'emote_laugh',
  'emote_heart',
  'emote_star',
  'emote_alert',
  'emote_sad',
];

const LEGACY_EMOTE_MAP: Record<string, IconKey> = {
  emote_faceHappy: 'emote_happy',
  emote_faceSad: 'emote_sad',
};

export function normalizeIconKey(raw: string): IconKey {
  const clean = raw.replace(/\.png$/i, '');
  if (clean in ICON_DEFS) return clean as IconKey;
  if (clean in LEGACY_EMOTE_MAP) return LEGACY_EMOTE_MAP[clean];
  return 'ui_question';
}

export function getIconPath(key: string): string {
  return ICON_DEFS[normalizeIconKey(key)].path;
}
