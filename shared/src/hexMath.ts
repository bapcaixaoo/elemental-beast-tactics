export interface HexCoord {
  col: number; // 0..9
  row: number; // 0..9
}

export interface AxialCoord {
  q: number;
  r: number;
}

export const HEX_COLS = 10;
export const HEX_ROWS = 10;
export const HEX_RADIUS = 0.80;
export const HEX_SQRT3 = Math.sqrt(3);
export const HEX_WIDTH = HEX_SQRT3 * HEX_RADIUS; // ~1.38564
export const HEX_ROW_STEP = 1.5 * HEX_RADIUS; // 1.20
export const HEX_ORIGIN_X = -4.75 * HEX_WIDTH;
export const HEX_ORIGIN_Z = -4.5 * HEX_ROW_STEP;

export const BENCH_SIZE = 14;
export const BENCH_STEP = 0.98;
export const BENCH_Z = 7.45;

// 6 axial directions for pointy-top hex grid
const AXIAL_DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];

/** Convert odd-r offset (col, row) to axial (q, r) */
export function offsetToAxial(col: number, row: number): AxialCoord {
  const q = col - ((row - (row & 1)) >> 1);
  return { q, r: row };
}

/** Convert axial (q, r) to odd-r offset (col, row) */
export function axialToOffset(q: number, r: number): HexCoord {
  const col = q + ((r - (r & 1)) >> 1);
  return { col, row: r };
}

export function isValidHex(col: number, row: number): boolean {
  return col >= 0 && col < HEX_COLS && row >= 0 && row < HEX_ROWS;
}

/** Exact 6-direction hex grid distance between two offset coordinates */
export function hexDistance(a: HexCoord, b: HexCoord): number {
  const aa = offsetToAxial(a.col, a.row);
  const bb = offsetToAxial(b.col, b.row);
  const dq = aa.q - bb.q;
  const dr = aa.r - bb.r;
  return (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) / 2;
}

/** Return up to 6 valid neighboring hexes inside 8x8 */
export function getHexNeighbors(col: number, row: number): HexCoord[] {
  const a = offsetToAxial(col, row);
  const out: HexCoord[] = [];
  for (let i = 0; i < 6; i++) {
    const off = axialToOffset(a.q + AXIAL_DIRS[i][0], a.r + AXIAL_DIRS[i][1]);
    if (isValidHex(off.col, off.row)) {
      out.push(off);
    }
  }
  return out;
}

/** Pointy-top hex center in world coordinates (y = 0 plane) */
export function hexToWorld(col: number, row: number): { x: number; z: number } {
  const { q, r } = offsetToAxial(col, row);
  return {
    x: HEX_ORIGIN_X + HEX_RADIUS * HEX_SQRT3 * (q + r / 2),
    z: HEX_ORIGIN_Z + HEX_RADIUS * 1.5 * r,
  };
}

/** Exact cube rounding for O(1) world->hex conversion */
export function cubeRound(qf: number, rf: number): AxialCoord {
  const sf = -qf - rf;
  let rq = Math.round(qf);
  let rr = Math.round(rf);
  const rs = Math.round(sf);

  const qDiff = Math.abs(rq - qf);
  const rDiff = Math.abs(rr - rf);
  const sDiff = Math.abs(rs - sf);

  if (qDiff > rDiff && qDiff > sDiff) {
    rq = -rr - rs;
  } else if (rDiff > sDiff) {
    rr = -rq - rs;
  }
  return { q: rq, r: rr };
}

/** O(1) world coordinate -> hex cell conversion using cubeRound */
export function worldToHex(x: number, z: number): HexCoord | null {
  const dx = x - HEX_ORIGIN_X;
  const dz = z - HEX_ORIGIN_Z;
  const qf = ((HEX_SQRT3 / 3) * dx - (1 / 3) * dz) / HEX_RADIUS;
  const rf = ((2 / 3) * dz) / HEX_RADIUS;
  const ax = cubeRound(qf, rf);
  const off = axialToOffset(ax.q, ax.r);
  return isValidHex(off.col, off.row) ? off : null;
}

/** All valid hexes within hexDistance <= maxDist */
export function getHexesWithinRange(center: HexCoord, maxDist: number): HexCoord[] {
  const res: HexCoord[] = [];
  for (let row = 0; row < HEX_ROWS; row++) {
    for (let col = 0; col < HEX_COLS; col++) {
      if (hexDistance(center, { col, row }) <= maxDist) {
        res.push({ col, row });
      }
    }
  }
  return res;
}

/** Find the closest unoccupied hex using concentric hex rings */
export function findNearestFreeHex(
  target: HexCoord,
  isOccupied: (col: number, row: number) => boolean
): HexCoord | null {
  const tc = Math.max(0, Math.min(HEX_COLS - 1, target.col));
  const tr = Math.max(0, Math.min(HEX_ROWS - 1, target.row));
  if (!isOccupied(tc, tr)) return { col: tc, row: tr };

  const centerAxial = offsetToAxial(tc, tr);
  for (let radius = 1; radius <= 18; radius++) {
    let q = centerAxial.q + AXIAL_DIRS[4][0] * radius;
    let r = centerAxial.r + AXIAL_DIRS[4][1] * radius;
    for (let side = 0; side < 6; side++) {
      for (let step = 0; step < radius; step++) {
        const off = axialToOffset(q, r);
        if (isValidHex(off.col, off.row) && !isOccupied(off.col, off.row)) {
          return off;
        }
        q += AXIAL_DIRS[side][0];
        r += AXIAL_DIRS[side][1];
      }
    }
  }
  return null;
}

// Reusable zero-GC BFS buffers for 100-cell 10x10 hex pathfinding
const TOTAL_HEX = HEX_COLS * HEX_ROWS;
const bfsVisited = new Uint8Array(TOTAL_HEX);
const bfsParent = new Int16Array(TOTAL_HEX);
const bfsQueue = new Int16Array(TOTAL_HEX);

/**
 * Zero-GC BFS shortest-path next step on the 8x8 6-neighbor hex graph.
 * Returns the adjacent unoccupied hex to move to, or null if no move helps.
 */
export function findHexPathNextStep(
  start: HexCoord,
  isGoal: (col: number, row: number) => boolean,
  isBlocked: (col: number, row: number) => boolean,
  goalHint?: HexCoord
): HexCoord | null {
  if (!isValidHex(start.col, start.row)) return null;
  if (isGoal(start.col, start.row)) return null;

  bfsVisited.fill(0);
  bfsParent.fill(-1);

  const startIdx = start.row * HEX_COLS + start.col;
  let head = 0;
  let tail = 0;
  bfsVisited[startIdx] = 1;
  bfsQueue[tail++] = startIdx;

  let foundIdx = -1;
  while (head < tail) {
    const cur = bfsQueue[head++];
    const cc = cur % HEX_COLS;
    const cr = (cur / HEX_COLS) | 0;
    const a = offsetToAxial(cc, cr);

    for (let i = 0; i < 6; i++) {
      const nc = a.q + AXIAL_DIRS[i][0] + ((a.r + AXIAL_DIRS[i][1] - ((a.r + AXIAL_DIRS[i][1]) & 1)) >> 1);
      const nr = a.r + AXIAL_DIRS[i][1];
      if (nc < 0 || nc >= HEX_COLS || nr < 0 || nr >= HEX_ROWS) continue;
      const nIdx = nr * HEX_COLS + nc;
      if (bfsVisited[nIdx]) continue;
      if (isBlocked(nc, nr)) continue;

      bfsVisited[nIdx] = 1;
      bfsParent[nIdx] = cur;
      if (isGoal(nc, nr)) {
        foundIdx = nIdx;
        head = tail; // break outer loop
        break;
      }
      bfsQueue[tail++] = nIdx;
    }
  }

  if (foundIdx !== -1) {
    let step = foundIdx;
    while (bfsParent[step] !== -1 && bfsParent[step] !== startIdx) {
      step = bfsParent[step];
    }
    return { col: step % HEX_COLS, row: (step / HEX_COLS) | 0 };
  }

  // Fallback: step to the open neighbor that strictly reduces hex distance to goalHint
  if (goalHint) {
    const curDist = hexDistance(start, goalHint);
    let best: HexCoord | null = null;
    let bestD = curDist;
    const a = offsetToAxial(start.col, start.row);
    for (let i = 0; i < 6; i++) {
      const off = axialToOffset(a.q + AXIAL_DIRS[i][0], a.r + AXIAL_DIRS[i][1]);
      if (!isValidHex(off.col, off.row) || isBlocked(off.col, off.row)) continue;
      const d = hexDistance(off, goalHint);
      if (d < bestD) {
        bestD = d;
        best = off;
      }
    }
    return best;
  }
  return null;
}

/** Upper half (row 0..4, -Z) is Enemy prep zone (50 hexes) */
export function isEnemyPrepHex(col: number, row: number): boolean {
  return isValidHex(col, row) && row <= 4;
}

/** Lower half (row 5..9, +Z) is Ally prep zone (50 hexes); split Left (P1: col 0..4) / Right (P2: col 5..9) in Co-op */
export function isAllyPrepHex(col: number, row: number, side: 0 | 1, mode: 'solo' | 'coop'): boolean {
  if (!isValidHex(col, row) || row < 5) return false;
  if (mode === 'solo') return true;
  return side === 0 ? col <= 4 : col >= 5;
}

/** Single-row 12-slot bench centered beneath row 9 of the 10x10 hex grid */
export function benchToWorld(index: number): { x: number; z: number } {
  return {
    x: (index - (BENCH_SIZE - 1) / 2) * BENCH_STEP,
    z: BENCH_Z,
  };
}

export function worldToBench(x: number, z: number): number | null {
  if (Math.abs(z - BENCH_Z) > 0.72) return null;
  const idx = Math.round(x / BENCH_STEP + (BENCH_SIZE - 1) / 2);
  if (idx < 0 || idx >= BENCH_SIZE) return null;
  const centerX = (idx - (BENCH_SIZE - 1) / 2) * BENCH_STEP;
  return Math.abs(x - centerX) <= BENCH_STEP * 0.52 ? idx : null;
}

// Facing helpers (all 105 verified GLBs natively face local +Z)
export const PREP_YAW_ALLY = Math.PI; // looking UP (-Z) toward enemies
export const PREP_YAW_ENEMY = 0; // looking DOWN (+Z) toward allies

export function computeFacingYaw(fromX: number, fromZ: number, toX: number, toZ: number): number {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  if (dx * dx + dz * dz < 1e-6) return PREP_YAW_ALLY;
  return Math.atan2(dx, dz);
}

export function shortestAngleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Dot product between forward vector (sin(yaw), cos(yaw)) and unit direction to target */
export function forwardDotTarget(yaw: number, fromX: number, fromZ: number, toX: number, toZ: number): number {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return 1;
  return Math.sin(yaw) * (dx / len) + Math.cos(yaw) * (dz / len);
}
