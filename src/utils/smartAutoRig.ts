import type { AvatarLandmarks, AvatarModel, CustomRigPin, Point2D, RectNorm, RigPart } from '../types/rig';
import { uid } from '../engine/timelineEngine';

function clamp01(v: number): number {
  return v < 0.02 ? 0.02 : v > 0.98 ? 0.98 : v;
}

function round3(v: number): number {
  return Number(clamp01(v).toFixed(3));
}

function isUsableBounds(b?: RectNorm | null): b is RectNorm {
  return Boolean(b && b.w > 0.01 && b.h > 0.01);
}

function findBestPart(parts: RigPart[], roles: RigPart['role'][]): RigPart | undefined {
  for (const r of roles) {
    const found = parts.find((p) => p.visible && p.role === r && isUsableBounds(p.bounds));
    if (found) return found;
  }
  for (const r of roles) {
    const found = parts.find((p) => p.role === r && isUsableBounds(p.bounds));
    if (found) return found;
  }
  return undefined;
}

/**
 * Smartly estimate `waistPivot` from skirt/lower-body top seam or bust-to-body ratio.
 */
export function estimateSmartWaistPivot(
  parts: RigPart[],
  landmarks: AvatarLandmarks
): Point2D {
  const lower = findBestPart(parts, ['skirt_front', 'skirt_back']);
  if (lower?.bounds) {
    const b = lower.bounds;
    return {
      x: round3(b.x + b.w * 0.5),
      y: round3(b.y + Math.min(0.045, b.h * 0.14)),
    };
  }
  const body = findBestPart(parts, ['body']);
  if (body?.bounds) {
    const b = body.bounds;
    const bustY = landmarks.bustCenter?.y ?? b.y + b.h * 0.34;
    const bodyBottom = b.y + b.h;
    const waistY = bustY + (bodyBottom - bustY) * 0.44;
    return {
      x: round3(b.x + b.w * 0.5),
      y: round3(Math.max(b.y + b.h * 0.45, Math.min(b.y + b.h * 0.85, waistY))),
    };
  }
  return landmarks.waistPivot ?? { x: 0.48, y: 0.8 };
}

/**
 * Re-calibrate all 9 core Landmarks (head, neck, eyes, mouth, hair roots, bust, waist)
 * directly from actual part alpha bounds on any loaded model.
 */
export function autoCalibrateModelLandmarks(model: AvatarModel): {
  landmarks: AvatarLandmarks;
  updatedCount: number;
} {
  const parts = model.parts;
  const lm: AvatarLandmarks = JSON.parse(JSON.stringify(model.landmarks)) as AvatarLandmarks;
  let updatedCount = 0;

  const head = findBestPart(parts, ['head_base']);
  if (head?.bounds) {
    const b = head.bounds;
    lm.headCenter = { x: round3(b.x + b.w * 0.5), y: round3(b.y + b.h * 0.5) };
    lm.headPivot = { x: round3(b.x + b.w * 0.5), y: round3(b.y + b.h * 0.96) };
    lm.faceRadius = {
      rx: Number(Math.max(0.05, Math.min(0.28, b.w * 0.48)).toFixed(3)),
      ry: Number(Math.max(0.06, Math.min(0.28, b.h * 0.48)).toFixed(3)),
    };
    updatedCount += 2;
  }

  const eyeL = findBestPart(parts, ['eye_l', 'eye_l_pupil']);
  if (eyeL?.bounds) {
    const b = eyeL.bounds;
    lm.leftEye = {
      x: round3(b.x + b.w * 0.5),
      y: round3(b.y + b.h * 0.5),
      w: Number(Math.max(0.02, b.w).toFixed(3)),
      h: Number(Math.max(0.015, b.h).toFixed(3)),
    };
    lm.leftBrow = {
      x: lm.leftEye.x,
      y: round3(lm.leftEye.y - Math.max(0.035, b.h * 1.15)),
      w: Number(Math.max(0.025, b.w * 1.1).toFixed(3)),
    };
    lm.leftCheek = { x: round3(lm.leftEye.x - 0.01), y: round3(lm.leftEye.y + Math.max(0.035, b.h * 1.05)) };
    updatedCount++;
  }

  const eyeR = findBestPart(parts, ['eye_r', 'eye_r_pupil']);
  if (eyeR?.bounds) {
    const b = eyeR.bounds;
    lm.rightEye = {
      x: round3(b.x + b.w * 0.5),
      y: round3(b.y + b.h * 0.5),
      w: Number(Math.max(0.02, b.w).toFixed(3)),
      h: Number(Math.max(0.015, b.h).toFixed(3)),
    };
    lm.rightBrow = {
      x: lm.rightEye.x,
      y: round3(lm.rightEye.y - Math.max(0.035, b.h * 1.15)),
      w: Number(Math.max(0.025, b.w * 1.1).toFixed(3)),
    };
    lm.rightCheek = { x: round3(lm.rightEye.x + 0.01), y: round3(lm.rightEye.y + Math.max(0.035, b.h * 1.05)) };
    updatedCount++;
  }

  const mouth = findBestPart(parts, ['mouth', 'mouth_open']);
  if (mouth?.bounds) {
    const b = mouth.bounds;
    lm.mouth = {
      x: round3(b.x + b.w * 0.5),
      y: round3(b.y + b.h * 0.5),
      w: Number(Math.max(0.02, b.w).toFixed(3)),
      h: Number(Math.max(0.012, b.h).toFixed(3)),
    };
    updatedCount++;
  }

  const hairL = findBestPart(parts, ['twin_tail_l', 'sidelock_l']);
  if (hairL?.bounds) {
    const b = hairL.bounds;
    lm.hairRootL = { x: round3(b.x + b.w * 0.58), y: round3(b.y + b.h * 0.08) };
    updatedCount++;
  }

  const hairR = findBestPart(parts, ['twin_tail_r', 'sidelock_r']);
  if (hairR?.bounds) {
    const b = hairR.bounds;
    lm.hairRootR = { x: round3(b.x + b.w * 0.42), y: round3(b.y + b.h * 0.08) };
    updatedCount++;
  }

  const frontHair = findBestPart(parts, ['front_hair']);
  if (frontHair?.bounds) {
    const b = frontHair.bounds;
    lm.bangsRoot = { x: round3(b.x + b.w * 0.5), y: round3(b.y + b.h * 0.08) };
    updatedCount++;
  }

  const body = findBestPart(parts, ['body']);
  if (body?.bounds) {
    const b = body.bounds;
    lm.bustCenter = {
      x: round3(b.x + b.w * 0.5),
      y: round3(b.y + b.h * 0.34),
      w: Number(Math.min(0.46, b.w * 0.65).toFixed(3)),
      h: Number(Math.min(0.32, b.h * 0.35).toFixed(3)),
    };
    updatedCount++;
  }

  lm.waistPivot = estimateSmartWaistPivot(parts, lm);
  updatedCount++;

  return { landmarks: lm, updatedCount };
}

const APPENDAGE_KEYWORD_RE =
  /(tail|duoi|đuôi|wing|canh|cánh|ear|tai|ribbon|ruy|bow|no|nơ|cape|choang|choàng|scarf|khan|khăn|sleeve|tay_ao|weapon|sword|kiem|kiếm|staff|gay|gậy|ahoge|horn|sung|sừng)/i;

/**
 * Automatically generate clean 2-3 joint FK Bone Chains for appendages that don't have bones yet:
 * - Left & Right Arms (`arm_l`, `arm_r`) -> 3-joint chain (Shoulder -> Elbow -> Wrist)
 * - Appendage accessories / custom layers (tails, wings, ears, ribbons, capes, weapons) -> 2-3 joint chain
 * Skips parts that already have at least one CustomRigPin bound to them.
 */
export function generateSmartBoneChains(model: AvatarModel): {
  newPins: CustomRigPin[];
  riggedPartNames: string[];
} {
  const existingPins = model.customPins || [];
  const boundPartIds = new Set<string>();
  for (const pin of existingPins) {
    for (const pid of pin.partIds) boundPartIds.add(pid);
  }

  const centerX = model.landmarks.headCenter?.x ?? 0.5;
  const newPins: CustomRigPin[] = [];
  const riggedPartNames: string[] = [];

  for (const part of model.parts) {
    if (!part.visible || !isUsableBounds(part.bounds) || boundPartIds.has(part.id)) continue;

    const b = part.bounds;
    const isArmL = part.role === 'arm_l' || part.physicsGroup === 'arm_l';
    const isArmR = part.role === 'arm_r' || part.physicsGroup === 'arm_r';
    const isAppendage =
      !isArmL &&
      !isArmR &&
      (part.role === 'accessory' || part.role === 'custom') &&
      APPENDAGE_KEYWORD_RE.test(part.name) &&
      Math.max(b.w, b.h) >= 0.08;

    if (!isArmL && !isArmR && !isAppendage) continue;

    let pts: Array<{ x: number; y: number; suffix: string; spring: number }>;

    if (isArmL || isArmR) {
      // Shoulder (inner-top) -> Elbow (mid) -> Wrist (outer-bottom)
      const rootX = isArmL ? b.x + b.w * 0.78 : b.x + b.w * 0.22;
      const tipX = isArmL ? b.x + b.w * 0.28 : b.x + b.w * 0.72;
      const rootY = b.y + b.h * 0.14;
      const tipY = b.y + b.h * 0.86;
      pts = [
        { x: rootX, y: rootY, suffix: 'Vai', spring: 0.1 },
        { x: (rootX + tipX) * 0.5, y: (rootY + tipY) * 0.5, suffix: 'Khuỷu', spring: 0.22 },
        { x: tipX, y: tipY, suffix: 'Cổ tay', spring: 0.35 },
      ];
    } else {
      // Smartly detect orientation (horizontal vs vertical) & anchor closest to character centerline
      const horizontal = b.w > b.h * 1.15;
      const partCx = b.x + b.w * 0.5;
      const onLeftSide = partCx < centerX;
      const longSpan = Math.max(b.w, b.h);
      const use3Joints = longSpan >= 0.18;

      let rx: number;
      let ry: number;
      let tx: number;
      let ty: number;
      if (horizontal) {
        rx = onLeftSide ? b.x + b.w * 0.86 : b.x + b.w * 0.14;
        tx = onLeftSide ? b.x + b.w * 0.14 : b.x + b.w * 0.86;
        ry = b.y + b.h * 0.5;
        ty = b.y + b.h * 0.5;
      } else {
        rx = b.x + b.w * 0.5;
        tx = b.x + b.w * 0.5;
        // Ears / horns anchor at bottom; tails / ribbons / capes anchor at top
        const bottomAnchored = /(ear|tai|horn|sung|sừng|ahoge)/i.test(part.name);
        ry = bottomAnchored ? b.y + b.h * 0.86 : b.y + b.h * 0.14;
        ty = bottomAnchored ? b.y + b.h * 0.14 : b.y + b.h * 0.86;
      }

      if (use3Joints) {
        pts = [
          { x: rx, y: ry, suffix: 'Gốc', spring: 0.15 },
          { x: (rx + tx) * 0.5, y: (ry + ty) * 0.5, suffix: 'Giữa', spring: 0.38 },
          { x: tx, y: ty, suffix: 'Ngọn', spring: 0.6 },
        ];
      } else {
        pts = [
          { x: rx, y: ry, suffix: 'Gốc', spring: 0.2 },
          { x: tx, y: ty, suffix: 'Ngọn', spring: 0.52 },
        ];
      }
    }

    const baseRadius = Number(
      Math.max(0.08, Math.min(0.24, Math.max(b.w, b.h) * 0.42)).toFixed(2)
    );
    let prevId: string | undefined;
    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      const id = uid('pin');
      newPins.push({
        id,
        name: `${part.name} · ${pt.suffix}`,
        x: round3(pt.x),
        y: round3(pt.y),
        radius: Number(Math.max(0.06, baseRadius * (1 - i * 0.12)).toFixed(2)),
        partIds: [part.id],
        dx: 0,
        dy: 0,
        rotDeg: 0,
        spring: pt.spring,
        parentPinId: prevId,
      });
      prevId = id;
    }
    riggedPartNames.push(part.name);
  }

  return { newPins, riggedPartNames };
}
