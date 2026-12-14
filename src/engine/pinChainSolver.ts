import type { CustomRigPin, PhysicsState } from '../types/rig';

export interface SolvedBonePin {
  pin: CustomRigPin;
  /** Depth in bone chain (0 = root, 1 = child, 2 = grandchild, ...) */
  depth: number;
  /** Resolved parent pin ID (undefined if root or missing/cyclic) */
  parentId?: string;
  /** World deformed position in normalized [0..1] model coordinates */
  worldX: number;
  worldY: number;
  /** Effective world displacement (worldX - pin.x, worldY - pin.y) */
  worldDx: number;
  worldDy: number;
  /** Accumulated world rotation in radians (FK parent rotation + local + spring) */
  worldAngleRad: number;
  /** Accumulated world rotation in degrees */
  worldAngleDeg: number;
  /** Whether this bone or any node in its connected chain has active motion/deformation */
  chainActive: boolean;
}

/**
 * Returns true if `candidateDescendantId` is equal to `ancestorId` or is a descendant of it.
 * Used to prevent circular parent links in the bone hierarchy.
 */
export function isDescendantPin(
  pins: CustomRigPin[],
  ancestorId: string,
  candidateDescendantId: string
): boolean {
  if (ancestorId === candidateDescendantId) return true;
  const byId = new Map<string, CustomRigPin>();
  for (const p of pins) byId.set(p.id, p);
  let cur = byId.get(candidateDescendantId);
  let guard = 0;
  while (cur?.parentPinId && guard < 16) {
    if (cur.parentPinId === ancestorId) return true;
    cur = byId.get(cur.parentPinId);
    guard++;
  }
  return false;
}

/**
 * Build an ordered depth-indented list of pins (root -> children) for tree display in Inspector.
 */
export function buildPinTreeList(
  pins: CustomRigPin[]
): Array<{ pin: CustomRigPin; depth: number; childCount: number }> {
  const byId = new Map<string, CustomRigPin>();
  const childrenMap = new Map<string, CustomRigPin[]>();
  for (const p of pins) {
    byId.set(p.id, p);
  }
  const roots: CustomRigPin[] = [];
  for (const p of pins) {
    if (p.parentPinId && p.parentPinId !== p.id && byId.has(p.parentPinId)) {
      const list = childrenMap.get(p.parentPinId);
      if (list) list.push(p);
      else childrenMap.set(p.parentPinId, [p]);
    } else {
      roots.push(p);
    }
  }

  const out: Array<{ pin: CustomRigPin; depth: number; childCount: number }> = [];
  const visited = new Set<string>();
  const visit = (pin: CustomRigPin, depth: number) => {
    if (visited.has(pin.id) || depth > 8) return;
    visited.add(pin.id);
    const kids = childrenMap.get(pin.id) || [];
    out.push({ pin, depth, childCount: kids.length });
    for (const k of kids) visit(k, depth + 1);
  };
  for (const r of roots) visit(r, 0);
  for (const p of pins) {
    if (!visited.has(p.id)) visit(p, 0);
  }
  return out;
}

/**
 * Solve Forward Kinematics (Parent -> Child) + progressive Chain Spring for all CustomRigPins.
 * Shared identically by `live2dRenderer.ts` (WebGL Rigid MLS) and `Live2DStage.tsx` (visual bone overlay),
 * guaranteeing 100% coordinate parity between the skeleton UI and deformed pixels.
 */
export function solvePinChainWorld(
  pins: CustomRigPin[],
  aspect: number,
  phys?: PhysicsState | null,
  wind = 0
): SolvedBonePin[] {
  if (!pins || pins.length === 0) return [];
  const safeAspect = aspect > 0.05 ? aspect : 1;

  const byId = new Map<string, CustomRigPin>();
  for (const p of pins) byId.set(p.id, p);

  const solvedMap = new Map<string, SolvedBonePin>();
  const visiting = new Set<string>();

  const solveOne = (pin: CustomRigPin): SolvedBonePin => {
    const existing = solvedMap.get(pin.id);
    if (existing) return existing;

    if (visiting.has(pin.id)) {
      const fallback: SolvedBonePin = {
        pin,
        depth: 0,
        worldX: pin.x + pin.dx,
        worldY: pin.y + pin.dy,
        worldDx: pin.dx,
        worldDy: pin.dy,
        worldAngleRad: (pin.rotDeg * Math.PI) / 180,
        worldAngleDeg: pin.rotDeg,
        chainActive: false,
      };
      solvedMap.set(pin.id, fallback);
      return fallback;
    }

    visiting.add(pin.id);
    const parentPin =
      pin.parentPinId && pin.parentPinId !== pin.id ? byId.get(pin.parentPinId) : undefined;
    const parentSolved = parentPin ? solveOne(parentPin) : undefined;
    visiting.delete(pin.id);

    const depth = parentSolved ? Math.min(8, parentSolved.depth + 1) : 0;
    const sp = Math.max(0, Math.min(1, pin.spring ?? 0));

    // Progressive Chain Spring: deeper joints inherit parent sway & lag slightly for S-curve whip
    let spRotDeg = 0;
    let spDx = 0;
    let spDy = 0;
    if (phys && sp > 0.01) {
      const pinPhase = (pin.x * 7.3 + pin.y * 5.1) * Math.PI - depth * 0.72;
      const sideTip = pin.x < 0.5 ? phys.hairLTip.angle : phys.hairRTip.angle;
      const gustEnv = 0.35 + 0.65 * phys.windGust;
      const gustWave = gustEnv * Math.sin(phys.windPhase * 1.85 + pinPhase);
      const depthBoost = 1 + depth * 0.32;

      spRotDeg =
        (phys.accessory.angle * 10.5 +
          sideTip * 7.5 +
          gustWave * wind * 8.0) *
        sp *
        depthBoost;

      // Root pins translate slightly with spring; child bones primarily swing via FK rotation
      const transScale = parentSolved ? 0.35 : 1.0;
      spDx =
        (phys.accessory.angle * 0.022 +
          sideTip * 0.014 +
          phys.bangs.angle * 0.008 +
          gustWave * wind * 0.014) *
        sp *
        transScale;
      spDy =
        (-Math.abs(phys.accessory.angle) * 0.007 +
          phys.bounce.velY * 0.012 +
          Math.cos(phys.windPhase * 2.1 + pinPhase) * wind * 0.0035) *
        sp *
        transScale;
    }

    const localAngleRad = ((pin.rotDeg + spRotDeg) * Math.PI) / 180;

    let worldX: number;
    let worldY: number;
    let worldAngleRad: number;

    if (parentSolved) {
      // Exact rigid-body FK in isotropic space: rotate rest bone vector by parent's world angle
      const bx = (pin.x - parentSolved.pin.x) * safeAspect;
      const by = pin.y - parentSolved.pin.y;
      const cosA = Math.cos(parentSolved.worldAngleRad);
      const sinA = Math.sin(parentSolved.worldAngleRad);
      const rx = bx * cosA - by * sinA;
      const ry = bx * sinA + by * cosA;
      worldX = parentSolved.worldX + rx / safeAspect + pin.dx + spDx;
      worldY = parentSolved.worldY + ry + pin.dy + spDy;
      worldAngleRad = parentSolved.worldAngleRad + localAngleRad;
    } else {
      worldX = pin.x + pin.dx + spDx;
      worldY = pin.y + pin.dy + spDy;
      worldAngleRad = localAngleRad;
    }

    const solved: SolvedBonePin = {
      pin,
      depth,
      parentId: parentSolved?.pin.id,
      worldX,
      worldY,
      worldDx: worldX - pin.x,
      worldDy: worldY - pin.y,
      worldAngleRad,
      worldAngleDeg: (worldAngleRad * 180) / Math.PI,
      chainActive: false,
    };
    solvedMap.set(pin.id, solved);
    return solved;
  };

  const results = pins.map(solveOne);

  // Propagate `chainActive` across connected bone chains so a stationary root anchor stays pinned
  // whenever any child bone in its chain moves or has spring physics!
  const rootOf = (s: SolvedBonePin): string => {
    let cur: SolvedBonePin | undefined = s;
    let guard = 0;
    while (cur?.parentId && guard < 10) {
      cur = solvedMap.get(cur.parentId);
      guard++;
    }
    return cur?.pin.id ?? s.pin.id;
  };

  const activeRoots = new Set<string>();
  for (const s of results) {
    const selfActive =
      Math.abs(s.worldDx) > 0.0005 ||
      Math.abs(s.worldDy) > 0.0005 ||
      Math.abs(s.worldAngleDeg) > 0.05 ||
      (s.pin.spring ?? 0) > 0.01;
    if (selfActive) {
      activeRoots.add(rootOf(s));
    }
  }
  for (const s of results) {
    if (activeRoots.has(rootOf(s))) {
      s.chainActive = true;
    }
  }

  return results;
}

/**
 * Given a child bone being dragged toward target `(targetX, targetY)`, compute the exact
 * local `rotDeg` for its parent bone so the bone shaft aims directly at the cursor
 * while preserving 100% rigid bone length (AE-style direct bone aiming!).
 */
export function computeParentRotForChildAim(
  parentSolved: SolvedBonePin,
  childPin: CustomRigPin,
  targetX: number,
  targetY: number,
  aspect: number,
  grandParentWorldAngleRad = 0
): number {
  const safeAspect = aspect > 0.05 ? aspect : 1;
  const restBx = (childPin.x - parentSolved.pin.x) * safeAspect;
  const restBy = childPin.y - parentSolved.pin.y;
  if (Math.hypot(restBx, restBy) < 1e-4) return parentSolved.pin.rotDeg;

  const curBx = (targetX - parentSolved.worldX) * safeAspect;
  const curBy = targetY - parentSolved.worldY;
  if (Math.hypot(curBx, curBy) < 1e-4) return parentSolved.pin.rotDeg;

  const restAng = Math.atan2(restBy, restBx);
  const desiredAng = Math.atan2(curBy, curBx);
  let deltaRad = desiredAng - restAng - grandParentWorldAngleRad;
  while (deltaRad > Math.PI) deltaRad -= Math.PI * 2;
  while (deltaRad < -Math.PI) deltaRad += Math.PI * 2;
  const deg = (deltaRad * 180) / Math.PI;
  return Math.max(-90, Math.min(90, Number(deg.toFixed(1))));
}

/**
 * Collect all pin IDs belonging to the same connected bone chain (root + all descendants)
 * containing `pinId`, in root-to-leaf order.
 */
export function collectPinChainIds(pins: CustomRigPin[], pinId: string): string[] {
  const byId = new Map<string, CustomRigPin>();
  const childrenMap = new Map<string, string[]>();
  for (const p of pins) byId.set(p.id, p);
  for (const p of pins) {
    if (p.parentPinId && p.parentPinId !== p.id && byId.has(p.parentPinId)) {
      const list = childrenMap.get(p.parentPinId);
      if (list) list.push(p.id);
      else childrenMap.set(p.parentPinId, [p.id]);
    }
  }
  // Walk up to root
  let rootId = pinId;
  let guard = 0;
  while (guard < 16) {
    const p = byId.get(rootId);
    if (!p?.parentPinId || !byId.has(p.parentPinId) || p.parentPinId === rootId) break;
    rootId = p.parentPinId;
    guard++;
  }
  const out: string[] = [];
  const visited = new Set<string>();
  const dfs = (id: string) => {
    if (visited.has(id)) return;
    visited.add(id);
    out.push(id);
    for (const childId of childrenMap.get(id) || []) dfs(childId);
  };
  if (byId.has(rootId)) dfs(rootId);
  return out;
}
