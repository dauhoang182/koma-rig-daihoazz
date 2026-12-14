import type {
  AvatarLandmarks,
  AvatarModel,
  CustomRigPin,
  EmotionStickerKind,
  PartBlendMode,
  PhysicsState,
  PostFxSettings,
  RectNorm,
  RigParams,
  RigPart,
  SocketSticker,
} from '../types/rig';
import { solvePinChainWorld } from './pinChainSolver';

export interface OnionSkinGhostPass {
  params: RigParams;
  physics: PhysicsState;
  camera: CameraTransform;
  tint: [number, number, number];
  opacity: number;
  visibilityOverrides?: Record<string, boolean> | null;
  customPins?: CustomRigPin[];
}

interface LoadedPartGPU {
  partId: string;
  role: RigPart['role'];
  imageUrl: string;
  texture: WebGLTexture;
  imgWidth: number;
  imgHeight: number;
  bounds: RectNorm;
  alphaMask: Uint8Array;
  alphaW: number;
  alphaH: number;
  cols: number;
  rows: number;
  uvs: Float32Array;
  basePos: Float32Array;
  deformedPos: Float32Array;
  vertexAlphas: Float32Array;
  triIndices: Uint16Array;
  lineIndices: Uint16Array;
  posBuffer: WebGLBuffer;
  uvBuffer: WebGLBuffer;
  alphaBuffer: WebGLBuffer;
  triIndexBuffer: WebGLBuffer;
  lineIndexBuffer: WebGLBuffer;
}

export interface CameraTransform {
  panX: number; // Normalized canvas width offset
  panY: number; // Normalized canvas height offset
  zoom: number; // 0.5 .. 3.0
}

const VERT_SRC = `
  attribute vec2 a_pos;
  attribute vec2 a_uv;
  attribute float a_alpha;

  uniform vec2 u_resolution;
  uniform vec2 u_modelSize;
  uniform vec2 u_pan;
  uniform float u_zoom;

  varying vec2 v_uv;
  varying float v_alpha;

  void main() {
    // Convert normalized character coordinates [0..1] into centered pixel space
    float scale = min(u_resolution.x / u_modelSize.x, u_resolution.y / u_modelSize.y) * 0.92 * u_zoom;
    vec2 centered = (a_pos - vec2(0.5, 0.5)) * u_modelSize * scale;
    vec2 px = centered + u_resolution * 0.5 + u_pan * u_resolution;

    // Convert pixel space to WebGL clip space (-1..1, y-up)
    vec2 clip = (px / u_resolution) * 2.0 - 1.0;
    gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
    v_uv = a_uv;
    v_alpha = a_alpha;
  }
`;

const FRAG_SRC = `
  precision mediump float;
  uniform sampler2D u_tex;
  uniform sampler2D u_maskTex;
  uniform int u_useMask;
  uniform vec2 u_maskOffset;
  uniform float u_opacity;
  uniform vec3 u_tint;
  uniform int u_mode; // 0 = textured part, 1 = wireframe overlay, 2 = cheek blush glow
  uniform vec4 u_color;

  varying vec2 v_uv;
  varying float v_alpha;

  void main() {
    if (u_mode == 1) {
      gl_FragColor = vec4(u_color.rgb, u_color.a * v_alpha);
      return;
    }
    if (u_mode == 2) {
      float d = length(v_uv * 2.0 - 1.0);
      float glow = smoothstep(1.0, 0.0, d);
      glow = glow * glow;
      gl_FragColor = vec4(u_color.rgb, u_color.a * glow * u_opacity);
      return;
    }
    vec4 texColor = texture2D(u_tex, v_uv);
    float finalAlpha = texColor.a * u_opacity * v_alpha;
    if (u_useMask == 1) {
      vec2 maskUv = v_uv + u_maskOffset;
      float maskAlpha = texture2D(u_maskTex, maskUv).a;
      finalAlpha *= smoothstep(0.05, 0.28, maskAlpha);
    }
    if (finalAlpha < 0.004) discard;
    gl_FragColor = vec4(texColor.rgb * u_tint, finalAlpha);
  }
`;

const POST_VERT_SRC = `
  attribute vec2 a_pos;
  varying vec2 v_uv;
  void main() {
    v_uv = a_pos * 0.5 + 0.5;
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`;

const POST_FRAG_SRC = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif
  uniform sampler2D u_tex;
  uniform vec2 u_texelSize;
  uniform float u_time;
  uniform float u_rimLight;
  uniform vec2 u_rimDir;
  uniform vec3 u_rimColor;
  uniform float u_lineBoil;
  uniform float u_chromatic;
  uniform float u_impact;
  uniform float u_bloom;
  uniform vec4 u_fxExt1; // x: diffusion, y: filmGrain, z: speedlines, w: vignette
  uniform vec4 u_fxExt2; // x: halftone, y: celCrisp, z: gateWeave, w: smearStrength
  uniform vec2 u_fxExt3; // x: sketchEdge (Genga), y: celPosterize (90s Cel)
  uniform vec4 u_colorGrade; // x: exposure, y: contrast, z: saturation, w: temp
  uniform vec2 u_smearVec;

  varying vec2 v_uv;

  void main() {
    vec2 uv = v_uv;

    // 0) 35mm Cel Gate Weave (subtle organic film gate micro-shift)
    if (u_fxExt2.z > 0.005) {
      float wt = floor(u_time * 18.0);
      float wx = (fract(sin(wt * 17.31) * 43758.5453) - 0.5) * 2.0;
      float wy = (fract(sin(wt * 31.17 + 4.2) * 28461.1234) - 0.5) * 2.0;
      uv += vec2(wx, wy) * u_texelSize * (3.2 * u_fxExt2.z);
    }

    // 1) Hand-Drawn 2D Animation Line Boil (8 Hz quantized UV jitter across BOTH outer silhouette AND interior layer lineart!)
    if (u_lineBoil > 0.005) {
      float stepT = floor(u_time * 8.0);
      vec4 tC = texture2D(u_tex, uv);
      vec4 tL = texture2D(u_tex, uv - vec2(u_texelSize.x * 2.0, 0.0));
      vec4 tR = texture2D(u_tex, uv + vec2(u_texelSize.x * 2.0, 0.0));
      vec4 tU = texture2D(u_tex, uv + vec2(0.0, u_texelSize.y * 2.0));
      vec4 tD = texture2D(u_tex, uv - vec2(0.0, u_texelSize.y * 2.0));
      float alphaEdge = (abs(tR.a - tL.a) + abs(tU.a - tD.a)) * 1.8 + step(0.02, tC.a) * step(tC.a, 0.96);
      float lC = dot(tC.rgb, vec3(0.299, 0.587, 0.114));
      float lL = dot(tL.rgb, vec3(0.299, 0.587, 0.114));
      float lR = dot(tR.rgb, vec3(0.299, 0.587, 0.114));
      float lU = dot(tU.rgb, vec3(0.299, 0.587, 0.114));
      float lD = dot(tD.rgb, vec3(0.299, 0.587, 0.114));
      float lumaEdge = (abs(lR - lL) + abs(lU - lD)) * tC.a;
      float inkWeight = 1.0 + smoothstep(0.55, 0.14, lC) * 1.2;
      float edge = clamp(alphaEdge + lumaEdge * 2.4 * inkWeight, 0.0, 1.0);
      vec2 cell = floor(uv * 82.0);
      float n1 = fract(sin(dot(cell + stepT * 13.7, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      float n2 = fract(sin(dot(cell + stepT * 29.3, vec2(39.346, 11.135))) * 43758.5453) - 0.5;
      uv += vec2(n1, n2) * u_texelSize * (3.0 * u_lineBoil * edge);
    }

    vec4 base = texture2D(u_tex, uv);
    vec3 col = base.rgb;
    float baseA = base.a;
    float fxA = 0.0;

    // 1b) 2D Velocity Smear / Motion Trail (directional 3-tap smear on fast motion)
    if (u_fxExt2.w > 0.005 && length(u_smearVec) > 0.0005) {
      vec2 sv = u_smearVec * (u_fxExt2.w * 0.018);
      vec4 m1 = texture2D(u_tex, uv - sv);
      vec4 m2 = texture2D(u_tex, uv - sv * 2.0);
      vec4 m3 = texture2D(u_tex, uv + sv * 0.6);
      float wTot = baseA + m1.a * 0.55 + m2.a * 0.3 + m3.a * 0.25 + 0.0001;
      col = (col * baseA + m1.rgb * m1.a * 0.55 + m2.rgb * m2.a * 0.3 + m3.rgb * m3.a * 0.25) / wTot;
      fxA = max(fxA, max(m1.a * 0.55, m2.a * 0.32));
    }

    // 1c) Cel Ink Crispness (subtle unsharp mask on character interior)
    if (u_fxExt2.y > 0.005 && baseA > 0.05) {
      vec3 blur4 = (
        texture2D(u_tex, uv + vec2(u_texelSize.x * 1.4, 0.0)).rgb +
        texture2D(u_tex, uv - vec2(u_texelSize.x * 1.4, 0.0)).rgb +
        texture2D(u_tex, uv + vec2(0.0, u_texelSize.y * 1.4)).rgb +
        texture2D(u_tex, uv - vec2(0.0, u_texelSize.y * 1.4)).rgb
      ) * 0.25;
      col = clamp(col + (col - blur4) * (1.25 * u_fxExt2.y), 0.0, 1.0);
    }

    // 2) Chromatic Aberration (RGB split with clean transparent alpha preservation)
    if (u_chromatic > 0.005) {
      vec2 off = vec2(u_texelSize.x * (6.0 * u_chromatic), u_texelSize.y * (1.5 * u_chromatic));
      vec4 cR = texture2D(u_tex, uv + off);
      vec4 cB = texture2D(u_tex, uv - off);
      col = vec3(
        mix(col.r, cR.r, clamp(cR.a, 0.0, 1.0) * 0.85 + 0.15 * u_chromatic),
        col.g,
        mix(col.b, cB.b, clamp(cB.a, 0.0, 1.0) * 0.85 + 0.15 * u_chromatic)
      );
      fxA = max(fxA, max(cR.a, cB.a) * (0.7 * u_chromatic));
    }

    // 3) 2D Alpha-Boundary Rim Light (crisp cel-shaded edge highlight along light direction)
    if (u_rimLight > 0.005 && baseA > 0.02) {
      vec2 d1 = u_rimDir * u_texelSize * 2.5;
      vec2 d2 = u_rimDir * u_texelSize * 5.0;
      float a1 = texture2D(u_tex, uv + d1).a;
      float a2 = texture2D(u_tex, uv + d2).a;
      float rim = clamp(baseA - min(a1, a2), 0.0, 1.0);
      float rimMask = smoothstep(0.18, 0.72, rim);
      col = mix(col, min(vec3(1.0), col * 0.35 + u_rimColor * 1.15), rimMask * u_rimLight * 0.9);
    }

    // 4) Selective Bloom + Anime Soft Diffusion Glow (Shinkai/Ufotable style, alpha-safe)
    if (u_bloom > 0.005 || u_fxExt1.x > 0.005) {
      vec2 bOff = u_texelSize * (u_fxExt1.x > 0.005 ? 6.5 : 3.5);
      vec4 s1 = texture2D(u_tex, uv + vec2( bOff.x,  bOff.y));
      vec4 s2 = texture2D(u_tex, uv + vec2(-bOff.x,  bOff.y));
      vec4 s3 = texture2D(u_tex, uv + vec2( bOff.x, -bOff.y));
      vec4 s4 = texture2D(u_tex, uv + vec2(-bOff.x, -bOff.y));
      if (u_bloom > 0.005) {
        float w1 = smoothstep(0.62, 0.96, dot(s1.rgb, vec3(0.299, 0.587, 0.114)) * s1.a);
        float w2 = smoothstep(0.62, 0.96, dot(s2.rgb, vec3(0.299, 0.587, 0.114)) * s2.a);
        float w3 = smoothstep(0.62, 0.96, dot(s3.rgb, vec3(0.299, 0.587, 0.114)) * s3.a);
        float w4 = smoothstep(0.62, 0.96, dot(s4.rgb, vec3(0.299, 0.587, 0.114)) * s4.a);
        vec3 bSum = (s1.rgb * w1 + s2.rgb * w2 + s3.rgb * w3 + s4.rgb * w4) * 0.25;
        float bAlpha = (w1 * s1.a + w2 * s2.a + w3 * s3.a + w4 * s4.a) * 0.25;
        col = min(vec3(1.0), col + bSum * (0.95 * u_bloom));
        fxA = max(fxA, bAlpha * (0.55 * u_bloom));
      }
      if (u_fxExt1.x > 0.005) {
        vec3 dCol = (s1.rgb * s1.a + s2.rgb * s2.a + s3.rgb * s3.a + s4.rgb * s4.a) * 0.25;
        float dA = (s1.a + s2.a + s3.a + s4.a) * 0.25;
        vec3 screenGlow = 1.0 - (1.0 - col) * (1.0 - dCol * (0.65 * u_fxExt1.x));
        col = mix(col, screenGlow, clamp(u_fxExt1.x * 0.78, 0.0, 0.9));
        fxA = max(fxA, dA * (0.35 * u_fxExt1.x));
      }
    }

    // Clean transparent alpha (never darkens edges on alpha exports)
    float outA = max(baseA, fxA);

    // 4b) Lightweight GPU Color Grading (Exposure, Contrast, Saturation, Temperature)
    if (outA > 0.005 && (abs(u_colorGrade.x) > 0.005 || abs(u_colorGrade.y - 1.0) > 0.005 || abs(u_colorGrade.z - 1.0) > 0.005 || abs(u_colorGrade.w) > 0.005)) {
      col = col * pow(2.0, u_colorGrade.x);
      col = (col - 0.5) * u_colorGrade.y + 0.5;
      float lumaG = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(lumaG), col, u_colorGrade.z);
      col.r += u_colorGrade.w * 0.09;
      col.b -= u_colorGrade.w * 0.09;
      col = clamp(col, 0.0, 1.0);
    }

    // 4b2) 90s Cel Shading Posterize (quantizes smooth digital gradients into crisp 2D cel bands)
    if (u_fxExt3.y > 0.005 && outA > 0.02) {
      float bands = mix(10.0, 4.0, clamp(u_fxExt3.y, 0.0, 1.0));
      vec3 celCol = floor(col * bands + 0.35) / bands;
      col = mix(col, clamp(celCol, 0.0, 1.0), u_fxExt3.y * 0.78);
    }

    // 4b3) Genga Pencil / Douga Contour Sketch (detects interior & outer ink contours with paper tooth)
    if (u_fxExt3.x > 0.005 && baseA > 0.04) {
      vec3 sL = texture2D(u_tex, uv - vec2(u_texelSize.x * 1.5, 0.0)).rgb;
      vec3 sR = texture2D(u_tex, uv + vec2(u_texelSize.x * 1.5, 0.0)).rgb;
      vec3 sU = texture2D(u_tex, uv + vec2(0.0, u_texelSize.y * 1.5)).rgb;
      vec3 sD = texture2D(u_tex, uv - vec2(0.0, u_texelSize.y * 1.5)).rgb;
      float gEdge = length(sR - sL) + length(sU - sD);
      float pencil = smoothstep(0.16, 0.52, gEdge);
      float tooth = 0.85 + 0.3 * fract(sin(dot(floor(uv / u_texelSize) * 0.7, vec2(12.9898, 78.233))) * 43758.5453);
      vec3 paperTint = mix(col, vec3(0.96, 0.94, 0.90), u_fxExt3.x * 0.55);
      vec3 graphite = vec3(0.14, 0.15, 0.20);
      col = mix(paperTint, graphite, clamp(pencil * tooth * u_fxExt3.x * 1.35, 0.0, 0.92));
    }

    // 4c) Manga Halftone Screen Dots
    if (u_fxExt2.x > 0.005 && outA > 0.02) {
      float lumaH = dot(col, vec3(0.299, 0.587, 0.114));
      vec2 grid = fract(uv / (u_texelSize * 6.0)) - 0.5;
      float dotMask = smoothstep(0.46 - lumaH * 0.38, 0.52 - lumaH * 0.38, length(grid));
      vec3 toneCol = mix(col * 0.58, col * 1.05, dotMask);
      col = mix(col, clamp(toneCol, 0.0, 1.0), u_fxExt2.x * 0.75);
    }

    // 4d) 35mm Film Grain
    if (u_fxExt1.y > 0.005 && outA > 0.01) {
      float gt = floor(u_time * 24.0);
      float grain = fract(sin(dot(floor(uv / u_texelSize) * 0.5 + gt * 19.1, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      col = clamp(col + vec3(grain * 0.22 * u_fxExt1.y), 0.0, 1.0);
    }

    // 4e) Action Manga Radial Speedlines (crisp edge action lines, alpha-safe)
    if (u_fxExt1.z > 0.005) {
      vec2 p = uv - vec2(0.5);
      float dist = length(p);
      float ang = atan(p.y, p.x);
      float streak = smoothstep(0.78, 0.96, sin(ang * 44.0 + floor(u_time * 16.0) * 2.3) * 0.5 + 0.5);
      float radialMask = smoothstep(0.30, 0.62, dist) * streak * u_fxExt1.z;
      vec3 lineCol = vec3(0.96, 0.98, 1.0);
      col = baseA < 0.05 ? lineCol : mix(col, lineCol, radialMask * 0.65);
      outA = max(outA, radialMask * 0.55);
    }

    // 4f) Cinematic Vignette
    if (u_fxExt1.w > 0.005 && outA > 0.01) {
      float vDist = length((uv - vec2(0.5)) * vec2(1.15, 1.0));
      float vig = smoothstep(0.32, 0.88, vDist) * u_fxExt1.w * 0.68;
      col *= (1.0 - vig);
    }

    // 5) Anime Impact Frames (clean Sakuga B&W high-contrast ink punch, no stray rays)
    if (u_impact > 0.005 && outA > 0.01) {
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      float hi = smoothstep(0.41, 0.51, luma);
      vec3 impactCol = mix(vec3(0.03, 0.03, 0.05), vec3(0.98, 0.98, 1.0), 1.0 - hi);
      col = mix(col, impactCol, clamp(u_impact, 0.0, 1.0));
    }

    if (outA < 0.003) discard;
    gl_FragColor = vec4(col, outA);
  }
`;

function parseHexTint(hex?: string): [number, number, number] {
  if (!hex || hex === '#ffffff' || hex === '#FFFFFF') return [1, 1, 1];
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [1, 1, 1];
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function createEmotionStickerCanvas(kind: EmotionStickerKind): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (kind === 'sweat') {
    ctx.beginPath();
    ctx.moveTo(64, 14);
    ctx.bezierCurveTo(92, 54, 102, 82, 92, 100);
    ctx.bezierCurveTo(84, 114, 44, 114, 36, 100);
    ctx.bezierCurveTo(26, 82, 36, 54, 64, 14);
    ctx.closePath();
    const g = ctx.createLinearGradient(64, 14, 64, 112);
    g.addColorStop(0, '#E0F7FF');
    g.addColorStop(0.55, '#60C5FF');
    g.addColorStop(1, '#2563EB');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#1E3A8A';
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.beginPath();
    ctx.ellipse(50, 74, 7, 16, -0.22, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'anger') {
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#EF4444';
    const arcs: Array<[number, number, number, number, number, number]> = [
      [22, 54, 54, 54, 54, 22],
      [74, 22, 74, 54, 106, 54],
      [106, 74, 74, 74, 74, 106],
      [54, 106, 54, 74, 22, 74],
    ];
    for (const [x0, y0, cx, cy, x1, y1] of arcs) {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx, cy, x1, y1);
      ctx.stroke();
    }
  } else if (kind === 'sparkle') {
    ctx.beginPath();
    ctx.moveTo(64, 10);
    ctx.quadraticCurveTo(70, 56, 118, 64);
    ctx.quadraticCurveTo(70, 72, 64, 118);
    ctx.quadraticCurveTo(58, 72, 10, 64);
    ctx.quadraticCurveTo(58, 56, 64, 10);
    ctx.closePath();
    ctx.fillStyle = '#FDE047';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#CA8A04';
    ctx.stroke();
  } else if (kind === 'question') {
    ctx.font = '900 94px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#1E293B';
    ctx.strokeText('?', 64, 68);
    ctx.fillStyle = '#38BDF8';
    ctx.fillText('?', 64, 68);
  } else if (kind === 'heart') {
    ctx.beginPath();
    ctx.moveTo(64, 108);
    ctx.bezierCurveTo(18, 78, 12, 38, 36, 24);
    ctx.bezierCurveTo(50, 16, 60, 26, 64, 38);
    ctx.bezierCurveTo(68, 26, 78, 16, 92, 24);
    ctx.bezierCurveTo(116, 38, 110, 78, 64, 108);
    ctx.closePath();
    ctx.fillStyle = '#FB7185';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#9F1239';
    ctx.stroke();
  } else {
    // shock lines
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#F59E0B';
    const rays: Array<[number, number, number, number]> = [
      [26, 96, 48, 24],
      [64, 104, 64, 18],
      [102, 96, 80, 24],
    ];
    for (const [x0, y0, x1, y1] of rays) {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
  }
  return c;
}

function applyPartBlendMode(gl: WebGLRenderingContext, mode?: PartBlendMode): void {
  if (mode === 'additive') {
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  } else if (mode === 'multiply') {
    gl.blendFuncSeparate(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
  } else if (mode === 'screen') {
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_COLOR, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  } else {
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Unable to create WebGL shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${info}`);
  }
  return shader;
}

/**
 * Live2D 3x3 Quadratic Bezier Parent Warp Cage for the Head.
 * Keeps head_base, facial features, bangs, and accessories locked in one unified
 * deformation coordinate system so eyes/brows never detach from cheeks or bangs.
 */
interface HeadWarpCage {
  x0: number;
  y0: number;
  w: number;
  h: number;
  dx: Float32Array;
  dy: Float32Array;
}

function buildHeadWarpCage(
  lm: AvatarLandmarks,
  ax: number,
  ay: number,
  intensity: number
): HeadWarpCage {
  const Rx = Math.max(0.04, lm.faceRadius.rx);
  const Ry = Math.max(0.045, lm.faceRadius.ry);

  const cageRx = Rx * 1.68;
  const cageRyTop = Ry * 1.55;
  const cageRyBot = Ry * 1.25;

  const x0 = lm.headCenter.x - cageRx;
  const y0 = lm.headCenter.y - cageRyTop;
  const w = cageRx * 2;
  const h = cageRyTop + cageRyBot;

  // Live2D Synthesize-Corners damping: prevent X+Y diagonal extremes from stacking linearly
  const cornerDamp = 1.0 - 0.18 * Math.abs(ax * ay);
  const ex = ax * cornerDamp * intensity;
  const ey = ay * cornerDamp * intensity;

  const dx = new Float32Array(9);
  const dy = new Float32Array(9);

  const rowYawScale = [0.84, 1.0, 0.72];
  const rowPitchShift = [0.135, 0.21, 0.12];
  const rowPitchWidth = [-0.045, 0.0, 0.042];

  for (let row = 0; row < 3; row++) {
    const yawW = rowYawScale[row];
    for (let col = 0; col < 3; col++) {
      const idx = row * 3 + col;

      let colShiftX = 0;
      if (col === 1) {
        colShiftX = ex * 0.28 * Rx;
      } else {
        const isFar = (ex >= 0 && col === 2) || (ex < 0 && col === 0);
        colShiftX = isFar ? -ex * 0.045 * Rx : ex * 0.095 * Rx;
      }

      const colNorm = col - 1;
      const pitchTaperX = colNorm * ey * rowPitchWidth[row] * Rx;
      let shiftY = -ey * rowPitchShift[row] * Ry;

      if (col !== 1) {
        shiftY += ey * 0.025 * Ry;
      }

      if (row === 2 && col !== 1) {
        const isFar = (ex >= 0 && col === 2) || (ex < 0 && col === 0);
        shiftY += (isFar ? -0.025 : 0.015) * Math.abs(ex) * Ry;
      }

      dx[idx] = colShiftX * yawW + pitchTaperX;
      dy[idx] = shiftY;
    }
  }

  return { x0, y0, w, h, dx, dy };
}

function evalHeadWarpCage(
  cage: HeadWarpCage,
  x: number,
  y: number,
  outVec: [number, number]
): void {
  const uRaw = (x - cage.x0) / cage.w;
  const vRaw = (y - cage.y0) / cage.h;

  const u = Math.max(0, Math.min(1, uRaw));
  const v = Math.max(0, Math.min(1, vRaw));

  const du = uRaw < 0 ? -uRaw : uRaw > 1 ? uRaw - 1 : 0;
  const dv = vRaw < 0 ? -vRaw : vRaw > 1 ? vRaw - 1 : 0;
  const falloff = du === 0 && dv === 0 ? 1.0 : Math.exp(-(du * du * 0.55 + dv * dv * 0.42));

  const bu0 = (1 - u) * (1 - u);
  const bu1 = 2 * u * (1 - u);
  const bu2 = u * u;

  const bv0 = (1 - v) * (1 - v);
  const bv1 = 2 * v * (1 - v);
  const bv2 = v * v;

  const bu = [bu0, bu1, bu2];
  const bv = [bv0, bv1, bv2];

  let offX = 0;
  let offY = 0;
  for (let row = 0; row < 3; row++) {
    const wv = bv[row];
    const baseIdx = row * 3;
    for (let col = 0; col < 3; col++) {
      const weight = wv * bu[col];
      offX += weight * cage.dx[baseIdx + col];
      offY += weight * cage.dy[baseIdx + col];
    }
  }

  outVec[0] = offX * falloff;
  outVec[1] = offY * falloff;
}

/**
 * Aspect-correct 2D rotation around a pivot so non-square portraits (3:4, 9:16) never shear.
 */
function rotateIsotropic(
  x: number,
  y: number,
  px: number,
  py: number,
  cosA: number,
  sinA: number,
  aspect: number
): [number, number] {
  const rx = (x - px) * aspect;
  const ry = y - py;
  const nx = rx * cosA - ry * sinA;
  const ny = rx * sinA + ry * cosA;
  return [px + nx / aspect, py + ny];
}

/**
 * Compute tight alpha bounding box and non-empty cell occupancy so the ArtMesh
 * hugs painted Live2D parts tightly (making deformation & wireframe display crisp).
 */
function analyzePartTexture(
  img: HTMLImageElement,
  cols: number,
  rows: number
): { bounds: RectNorm; activeCells: Uint8Array; alphaMask: Uint8Array; alphaW: number; alphaH: number } {
  const sampleW = 192;
  const sampleH = Math.max(64, Math.round((img.height / Math.max(1, img.width)) * sampleW));
  const c = document.createElement('canvas');
  c.width = sampleW;
  c.height = sampleH;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      bounds: { x: 0, y: 0, w: 1, h: 1 },
      activeCells: new Uint8Array(cols * rows).fill(1),
      alphaMask: new Uint8Array(sampleW * sampleH),
      alphaW: sampleW,
      alphaH: sampleH,
    };
  }
  ctx.clearRect(0, 0, sampleW, sampleH);
  ctx.drawImage(img, 0, 0, sampleW, sampleH);
  const data = ctx.getImageData(0, 0, sampleW, sampleH).data;
  const alphaMask = new Uint8Array(sampleW * sampleH);

  let minX = sampleW;
  let minY = sampleH;
  let maxX = 0;
  let maxY = 0;
  let found = false;

  for (let y = 0; y < sampleH; y++) {
    for (let x = 0; x < sampleW; x++) {
      const idx = y * sampleW + x;
      const a = data[idx * 4 + 3];
      alphaMask[idx] = a;
      if (a > 12) {
        found = true;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (!found) {
    return {
      bounds: { x: 0, y: 0, w: 1, h: 1 },
      activeCells: new Uint8Array(cols * rows),
      alphaMask,
      alphaW: sampleW,
      alphaH: sampleH,
    };
  }

  const padX = Math.max(2, Math.round(sampleW * 0.015));
  const padY = Math.max(2, Math.round(sampleH * 0.015));
  minX = Math.max(0, minX - padX);
  minY = Math.max(0, minY - padY);
  maxX = Math.min(sampleW - 1, maxX + padX);
  maxY = Math.min(sampleH - 1, maxY + padY);

  const bounds: RectNorm = {
    x: minX / sampleW,
    y: minY / sampleH,
    w: Math.max(0.02, (maxX - minX + 1) / sampleW),
    h: Math.max(0.02, (maxY - minY + 1) / sampleH),
  };

  const rawCells = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const sy0 = Math.floor((bounds.y + (r / rows) * bounds.h) * sampleH);
    const sy1 = Math.min(sampleH, Math.ceil((bounds.y + ((r + 1) / rows) * bounds.h) * sampleH));
    for (let col = 0; col < cols; col++) {
      const sx0 = Math.floor((bounds.x + (col / cols) * bounds.w) * sampleW);
      const sx1 = Math.min(sampleW, Math.ceil((bounds.x + ((col + 1) / cols) * bounds.w) * sampleW));
      let hasPixel = false;
      for (let py = sy0; py < sy1 && !hasPixel; py++) {
        for (let px = sx0; px < sx1; px++) {
          if (data[(py * sampleW + px) * 4 + 3] > 8) {
            hasPixel = true;
            break;
          }
        }
      }
      if (hasPixel) rawCells[r * cols + col] = 1;
    }
  }

  const activeCells = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      let on = 0;
      for (let dr = -1; dr <= 1 && !on; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr;
          const nc = col + dc;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && rawCells[nr * cols + nc]) {
            on = 1;
            break;
          }
        }
      }
      activeCells[r * cols + col] = on;
    }
  }

  return { bounds, activeCells, alphaMask, alphaW: sampleW, alphaH: sampleH };
}

export class Live2DWebGLRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext;
  private program: WebGLProgram;
  private locPos: number;
  private locUv: number;
  private locAlpha: number;
  private uResolution: WebGLUniformLocation | null;
  private uModelSize: WebGLUniformLocation | null;
  private uPan: WebGLUniformLocation | null;
  private uZoom: WebGLUniformLocation | null;
  private uOpacity: WebGLUniformLocation | null;
  private uTint: WebGLUniformLocation | null;
  private uMode: WebGLUniformLocation | null;
  private uColor: WebGLUniformLocation | null;
  private uTex: WebGLUniformLocation | null;
  private uMaskTex: WebGLUniformLocation | null;
  private uUseMask: WebGLUniformLocation | null;
  private uMaskOffset: WebGLUniformLocation | null;

  private partCache = new Map<string, LoadedPartGPU>();
  private loadingKeys = new Set<string>();
  private stickerTexCache = new Map<EmotionStickerKind, WebGLTexture>();

  private blushPosBuf: WebGLBuffer;
  private blushUvBuf: WebGLBuffer;
  private blushAlphaBuf: WebGLBuffer;
  private blushIdxBuf: WebGLBuffer;
  private blushQuad = new Float32Array(8);

  // V3.0 Sprint 3: 0-GC Reusable buffers for Rigid MLS CustomRigPin deformation (max 24 handles)
  private mlsPx = new Float64Array(24);
  private mlsPy = new Float64Array(24);
  private mlsQx = new Float64Array(24);
  private mlsQy = new Float64Array(24);
  private mlsW = new Float64Array(24);

  // Reusable Single-FBO Post-FX resources (0-GC in steady-state 60fps loop)
  private postProgram: WebGLProgram;
  private postLocPos: number;
  private postUTex: WebGLUniformLocation | null;
  private postUTexelSize: WebGLUniformLocation | null;
  private postUTime: WebGLUniformLocation | null;
  private postURimLight: WebGLUniformLocation | null;
  private postURimDir: WebGLUniformLocation | null;
  private postURimColor: WebGLUniformLocation | null;
  private postULineBoil: WebGLUniformLocation | null;
  private postUChromatic: WebGLUniformLocation | null;
  private postUImpact: WebGLUniformLocation | null;
  private postUBloom: WebGLUniformLocation | null;
  private postUFxExt1: WebGLUniformLocation | null;
  private postUFxExt2: WebGLUniformLocation | null;
  private postUFxExt3: WebGLUniformLocation | null;
  private postUColorGrade: WebGLUniformLocation | null;
  private postUSmearVec: WebGLUniformLocation | null;
  private postQuadBuf: WebGLBuffer;
  private postFbo: WebGLFramebuffer | null = null;
  private postFboTex: WebGLTexture | null = null;
  private postFboW = 0;
  private postFboH = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: false,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      throw new Error('WebGL is not supported in this browser.');
    }
    this.gl = gl;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    const program = gl.createProgram()!;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Program link error: ${gl.getProgramInfoLog(program)}`);
    }
    this.program = program;
    gl.useProgram(program);

    this.locPos = gl.getAttribLocation(program, 'a_pos');
    this.locUv = gl.getAttribLocation(program, 'a_uv');
    this.locAlpha = gl.getAttribLocation(program, 'a_alpha');

    this.uResolution = gl.getUniformLocation(program, 'u_resolution');
    this.uModelSize = gl.getUniformLocation(program, 'u_modelSize');
    this.uPan = gl.getUniformLocation(program, 'u_pan');
    this.uZoom = gl.getUniformLocation(program, 'u_zoom');
    this.uOpacity = gl.getUniformLocation(program, 'u_opacity');
    this.uTint = gl.getUniformLocation(program, 'u_tint');
    this.uMode = gl.getUniformLocation(program, 'u_mode');
    this.uColor = gl.getUniformLocation(program, 'u_color');
    this.uTex = gl.getUniformLocation(program, 'u_tex');
    this.uMaskTex = gl.getUniformLocation(program, 'u_maskTex');
    this.uUseMask = gl.getUniformLocation(program, 'u_useMask');
    this.uMaskOffset = gl.getUniformLocation(program, 'u_maskOffset');

    this.blushPosBuf = gl.createBuffer()!;
    this.blushUvBuf = gl.createBuffer()!;
    this.blushAlphaBuf = gl.createBuffer()!;
    this.blushIdxBuf = gl.createBuffer()!;

    gl.bindBuffer(gl.ARRAY_BUFFER, this.blushUvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.blushAlphaBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.blushIdxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 1, 3, 2]), gl.STATIC_DRAW);

    // Compile Single-FBO Anime Post-FX program (reusable fullscreen quad)
    const pvs = compileShader(gl, gl.VERTEX_SHADER, POST_VERT_SRC);
    const pfs = compileShader(gl, gl.FRAGMENT_SHADER, POST_FRAG_SRC);
    const postProgram = gl.createProgram()!;
    gl.attachShader(postProgram, pvs);
    gl.attachShader(postProgram, pfs);
    gl.linkProgram(postProgram);
    if (!gl.getProgramParameter(postProgram, gl.LINK_STATUS)) {
      throw new Error(`Post-FX program link error: ${gl.getProgramInfoLog(postProgram)}`);
    }
    this.postProgram = postProgram;
    this.postLocPos = gl.getAttribLocation(postProgram, 'a_pos');
    this.postUTex = gl.getUniformLocation(postProgram, 'u_tex');
    this.postUTexelSize = gl.getUniformLocation(postProgram, 'u_texelSize');
    this.postUTime = gl.getUniformLocation(postProgram, 'u_time');
    this.postURimLight = gl.getUniformLocation(postProgram, 'u_rimLight');
    this.postURimDir = gl.getUniformLocation(postProgram, 'u_rimDir');
    this.postURimColor = gl.getUniformLocation(postProgram, 'u_rimColor');
    this.postULineBoil = gl.getUniformLocation(postProgram, 'u_lineBoil');
    this.postUChromatic = gl.getUniformLocation(postProgram, 'u_chromatic');
    this.postUImpact = gl.getUniformLocation(postProgram, 'u_impact');
    this.postUBloom = gl.getUniformLocation(postProgram, 'u_bloom');
    this.postUFxExt1 = gl.getUniformLocation(postProgram, 'u_fxExt1');
    this.postUFxExt2 = gl.getUniformLocation(postProgram, 'u_fxExt2');
    this.postUFxExt3 = gl.getUniformLocation(postProgram, 'u_fxExt3');
    this.postUColorGrade = gl.getUniformLocation(postProgram, 'u_colorGrade');
    this.postUSmearVec = gl.getUniformLocation(postProgram, 'u_smearVec');

    this.postQuadBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.postQuadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    gl.useProgram(program);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  private ensurePostFbo(w: number, h: number): boolean {
    const gl = this.gl;
    if (this.postFbo && this.postFboTex && this.postFboW === w && this.postFboH === h) {
      return true;
    }
    if (!this.postFbo) {
      this.postFbo = gl.createFramebuffer();
    }
    if (!this.postFboTex) {
      this.postFboTex = gl.createTexture();
    }
    if (!this.postFbo || !this.postFboTex) return false;
    gl.bindTexture(gl.TEXTURE_2D, this.postFboTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.postFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.postFboTex, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      return false;
    }
    this.postFboW = w;
    this.postFboH = h;
    return true;
  }

  public syncParts(parts: RigPart[], ultraMesh = false): void {
    const densityTag = ultraMesh ? '2x' : '1x';
    const partCacheKey = (p: RigPart) =>
      `${p.id}::${p.role}::${p.imageUrl}::${densityTag}::${p.meshCols ?? 0}x${p.meshRows ?? 0}`;
    const neededKeys = new Set(parts.map(partCacheKey));

    for (const [key, gpu] of this.partCache.entries()) {
      if (!neededKeys.has(key)) {
        this.disposePartGPU(gpu);
        this.partCache.delete(key);
      }
    }

    for (const part of parts) {
      const key = partCacheKey(part);
      if (this.partCache.has(key) || this.loadingKeys.has(key)) continue;
      this.loadingKeys.add(key);

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        this.loadingKeys.delete(key);
        const gpu = this.createPartGPU(part, img, ultraMesh);
        this.partCache.set(key, gpu);
      };
      img.onerror = () => {
        this.loadingKeys.delete(key);
      };
      img.src = part.imageUrl;
    }
  }

  private createPartGPU(part: RigPart, img: HTMLImageElement, ultraMesh = false): LoadedPartGPU {
    const gl = this.gl;
    const mult = ultraMesh ? 2 : 1;
    const cols = Math.max(4, Math.min(36, (part.meshCols || 14) * mult));
    const rows = Math.max(4, Math.min(36, (part.meshRows || 14) * mult));
    const { bounds, activeCells, alphaMask, alphaW, alphaH } = analyzePartTexture(img, cols, rows);

    const numVerts = (cols + 1) * (rows + 1);
    const basePos = new Float32Array(numVerts * 2);
    const deformedPos = new Float32Array(numVerts * 2);
    const uvs = new Float32Array(numVerts * 2);
    const vertexAlphas = new Float32Array(numVerts);
    vertexAlphas.fill(1.0);

    let vi = 0;
    for (let r = 0; r <= rows; r++) {
      const v = bounds.y + (r / rows) * bounds.h;
      for (let c = 0; c <= cols; c++) {
        const u = bounds.x + (c / cols) * bounds.w;
        basePos[vi * 2] = u;
        basePos[vi * 2 + 1] = v;
        deformedPos[vi * 2] = u;
        deformedPos[vi * 2 + 1] = v;
        uvs[vi * 2] = u;
        uvs[vi * 2 + 1] = v;
        vi++;
      }
    }

    const triList: number[] = [];
    const lineList: number[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!activeCells[r * cols + c]) continue;
        const tl = r * (cols + 1) + c;
        const tr = tl + 1;
        const bl = (r + 1) * (cols + 1) + c;
        const br = bl + 1;
        triList.push(tl, tr, bl, tr, br, bl);
        lineList.push(tl, tr, tr, br, br, bl, bl, tl, tl, br);
      }
    }

    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);

    const posBuffer = gl.createBuffer()!;
    const uvBuffer = gl.createBuffer()!;
    const alphaBuffer = gl.createBuffer()!;
    const triIndexBuffer = gl.createBuffer()!;
    const lineIndexBuffer = gl.createBuffer()!;

    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);

    const triIndices = new Uint16Array(triList);
    const lineIndices = new Uint16Array(lineList);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triIndexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, triIndices, gl.STATIC_DRAW);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lineIndexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, lineIndices, gl.STATIC_DRAW);

    return {
      partId: part.id,
      role: part.role,
      imageUrl: part.imageUrl,
      texture,
      imgWidth: img.naturalWidth || 864,
      imgHeight: img.naturalHeight || 1152,
      bounds,
      alphaMask,
      alphaW,
      alphaH,
      cols,
      rows,
      uvs,
      basePos,
      deformedPos,
      vertexAlphas,
      triIndices,
      lineIndices,
      posBuffer,
      uvBuffer,
      alphaBuffer,
      triIndexBuffer,
      lineIndexBuffer,
    };
  }

  private disposePartGPU(gpu: LoadedPartGPU): void {
    const gl = this.gl;
    gl.deleteTexture(gpu.texture);
    gl.deleteBuffer(gpu.posBuffer);
    gl.deleteBuffer(gpu.uvBuffer);
    gl.deleteBuffer(gpu.alphaBuffer);
    gl.deleteBuffer(gpu.triIndexBuffer);
    gl.deleteBuffer(gpu.lineIndexBuffer);
  }

  /**
   * Pixel-accurate top-down hit-test against loaded part alpha masks.
   * Used to auto-bind Custom Rig Pins to the exact part/strand clicked.
   */
  public pickPartAt(
    model: AvatarModel,
    nx: number,
    ny: number,
    ultraMesh = false,
    visibilityOverrides?: Record<string, boolean> | null
  ): { id: string; name: string } | null {
    const densityTag = ultraMesh ? '2x' : '1x';
    const topDown = [...model.parts].sort((a, b) => b.zIndex - a.zIndex);
    for (const part of topDown) {
      const vis =
        visibilityOverrides && Object.prototype.hasOwnProperty.call(visibilityOverrides, part.id)
          ? visibilityOverrides[part.id]
          : part.visible;
      if (!vis || part.opacity <= 0.01) continue;
      const key = `${part.id}::${part.role}::${part.imageUrl}::${densityTag}::${part.meshCols ?? 0}x${part.meshRows ?? 0}`;
      const gpu = this.partCache.get(key);
      if (!gpu || gpu.alphaMask.length === 0) continue;
      const cx = Math.max(0, Math.min(gpu.alphaW - 1, Math.round(nx * (gpu.alphaW - 1))));
      const cy = Math.max(0, Math.min(gpu.alphaH - 1, Math.round(ny * (gpu.alphaH - 1))));
      let maxA = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const py = Math.max(0, Math.min(gpu.alphaH - 1, cy + dy));
        for (let dx = -1; dx <= 1; dx++) {
          const px = Math.max(0, Math.min(gpu.alphaW - 1, cx + dx));
          const a = gpu.alphaMask[py * gpu.alphaW + px];
          if (a > maxA) maxA = a;
        }
      }
      if (maxA > 24) {
        return { id: part.id, name: part.name };
      }
    }
    return null;
  }

  public resize(width: number, height: number, dpr: number): void {
    const targetW = Math.max(1, Math.round(width * dpr));
    const targetH = Math.max(1, Math.round(height * dpr));
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
    this.gl.viewport(0, 0, targetW, targetH);
  }

  public render(
    model: AvatarModel,
    params: RigParams,
    physics: PhysicsState,
    camera: CameraTransform,
    options: {
      showMesh: boolean;
      highlightedPartId: string | null;
      ultraMesh?: boolean;
      customPins?: CustomRigPin[];
      visibilityOverrides?: Record<string, boolean> | null;
      zOverrides?: Record<string, number> | null;
      postFx?: PostFxSettings;
      timeSec?: number;
      smearVec?: [number, number];
      ghostPasses?: OnionSkinGhostPass[];
    }
  ): void {
    const gl = this.gl;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const postFx = options.postFx;
    const effRim = Math.min(1, Math.max(0, (postFx?.rimLight ?? 0) + (params.fxRimLight ?? 0)));
    const effBoil = Math.min(1, Math.max(0, (postFx?.lineBoil ?? 0) + (params.fxLineBoil ?? 0)));
    const effChroma = Math.min(1, Math.max(0, (postFx?.chromatic ?? 0) + (params.fxChromatic ?? 0)));
    const effImpact = Math.min(1, Math.max(0, (postFx?.impactFrame ?? 0) + (params.fxImpact ?? 0)));
    const effBloom = Math.min(1, Math.max(0, (postFx?.bloom ?? 0) + (params.fxBloom ?? 0)));
    const effDiffusion = Math.min(1, Math.max(0, postFx?.diffusion ?? 0));
    const effGrain = Math.min(1, Math.max(0, postFx?.filmGrain ?? 0));
    const effSpeedlines = Math.min(1, Math.max(0, postFx?.speedlines ?? 0));
    const effVignette = Math.min(1, Math.max(0, postFx?.vignette ?? 0));
    const effHalftone = Math.min(1, Math.max(0, postFx?.halftone ?? 0));
    const effCelCrisp = Math.min(1, Math.max(0, postFx?.celCrisp ?? 0));
    const effGateWeave = Math.min(1, Math.max(0, postFx?.gateWeave ?? 0));
    const effSmear = Math.min(1, Math.max(0, postFx?.smearStrength ?? 0));
    const effSketch = Math.min(1, Math.max(0, postFx?.sketchEdge ?? 0));
    const effCelPosterize = Math.min(1, Math.max(0, postFx?.celPosterize ?? 0));
    const effExposure = postFx?.colorExposure ?? 0;
    const effContrast = postFx?.colorContrast ?? 1;
    const effSaturation = postFx?.colorSaturation ?? 1;
    const effTemp = postFx?.colorTemp ?? 0;
    const hasColorGrade =
      Math.abs(effExposure) > 0.005 ||
      Math.abs(effContrast - 1) > 0.005 ||
      Math.abs(effSaturation - 1) > 0.005 ||
      Math.abs(effTemp) > 0.005;
    const wantPostFx =
      effRim > 0.005 ||
      effBoil > 0.005 ||
      effChroma > 0.005 ||
      effImpact > 0.005 ||
      effBloom > 0.005 ||
      effDiffusion > 0.005 ||
      effGrain > 0.005 ||
      effSpeedlines > 0.005 ||
      effVignette > 0.005 ||
      effHalftone > 0.005 ||
      effCelCrisp > 0.005 ||
      effGateWeave > 0.005 ||
      effSmear > 0.005 ||
      effSketch > 0.005 ||
      effCelPosterize > 0.005 ||
      hasColorGrade;
    const usePostFx = wantPostFx && this.ensurePostFbo(w, h);
    const ghosts = options.ghostPasses;
    const hasGhosts = Boolean(ghosts && ghosts.length > 0);

    // 1) Draw main character into offscreen FBO if Post-FX active, else directly to screen
    if (usePostFx) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.postFbo);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      this.renderScenePass(model, params, physics, camera, {
        showMesh: options.showMesh,
        highlightedPartId: options.highlightedPartId,
        ultraMesh: options.ultraMesh,
        customPins: options.customPins,
        visibilityOverrides: options.visibilityOverrides,
        zOverrides: options.zOverrides,
        castShadow: Boolean(postFx?.castShadow),
        castShadowOpacity: postFx?.castShadowOpacity ?? 0.22,
      });

      // Blit to default framebuffer (draw Onion Skinning ghosts first so FX only affects active frame)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (hasGhosts && ghosts) {
        for (let gi = 0; gi < ghosts.length; gi++) {
          const g = ghosts[gi];
          this.renderScenePass(model, g.params, g.physics, g.camera, {
            showMesh: false,
            highlightedPartId: null,
            ultraMesh: options.ultraMesh,
            customPins: g.customPins,
            visibilityOverrides: g.visibilityOverrides,
            castShadow: false,
            castShadowOpacity: 0,
            ghostTint: g.tint,
            ghostOpacity: g.opacity,
          });
        }
      }

      // Fullscreen Single-FBO Anime Post-FX Pass
      gl.useProgram(this.postProgram);
      if (!hasGhosts) {
        gl.disable(gl.BLEND);
      } else {
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.postFboTex);
      gl.uniform1i(this.postUTex, 0);
      gl.uniform2f(this.postUTexelSize, 1 / Math.max(1, w), 1 / Math.max(1, h));
      gl.uniform1f(this.postUTime, ((options.timeSec ?? 0) % 600 + 600) % 600);
      gl.uniform1f(this.postURimLight, effRim);
      const rimRad = ((postFx?.rimAngleDeg ?? 35) * Math.PI) / 180;
      gl.uniform2f(this.postURimDir, Math.cos(rimRad), Math.sin(rimRad));
      const [rr, rg, rb] = parseHexTint(postFx?.rimColor ?? '#FFF3C4');
      gl.uniform3f(this.postURimColor, rr, rg, rb);
      gl.uniform1f(this.postULineBoil, effBoil);
      gl.uniform1f(this.postUChromatic, effChroma);
      gl.uniform1f(this.postUImpact, effImpact);
      gl.uniform1f(this.postUBloom, effBloom);
      gl.uniform4f(this.postUFxExt1, effDiffusion, effGrain, effSpeedlines, effVignette);
      gl.uniform4f(this.postUFxExt2, effHalftone, effCelCrisp, effGateWeave, effSmear);
      gl.uniform2f(this.postUFxExt3, effSketch, effCelPosterize);
      gl.uniform4f(this.postUColorGrade, effExposure, effContrast, effSaturation, effTemp);
      const sv = options.smearVec;
      gl.uniform2f(this.postUSmearVec, sv ? sv[0] : 0, sv ? sv[1] : 0);

      gl.disableVertexAttribArray(this.locUv);
      gl.disableVertexAttribArray(this.locAlpha);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.postQuadBuf);
      gl.enableVertexAttribArray(this.postLocPos);
      gl.vertexAttribPointer(this.postLocPos, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      if (!hasGhosts) {
        gl.enable(gl.BLEND);
      }
      return;
    }

    // Fast-path: 0 extra GPU passes when Post-FX are all disabled
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (hasGhosts && ghosts) {
      for (let gi = 0; gi < ghosts.length; gi++) {
        const g = ghosts[gi];
        this.renderScenePass(model, g.params, g.physics, g.camera, {
          showMesh: false,
          highlightedPartId: null,
          ultraMesh: options.ultraMesh,
          customPins: g.customPins,
          visibilityOverrides: g.visibilityOverrides,
          castShadow: false,
          castShadowOpacity: 0,
          ghostTint: g.tint,
          ghostOpacity: g.opacity,
        });
      }
    }

    this.renderScenePass(model, params, physics, camera, {
      showMesh: options.showMesh,
      highlightedPartId: options.highlightedPartId,
      ultraMesh: options.ultraMesh,
      customPins: options.customPins,
      visibilityOverrides: options.visibilityOverrides,
      zOverrides: options.zOverrides,
      castShadow: Boolean(postFx?.castShadow),
      castShadowOpacity: postFx?.castShadowOpacity ?? 0.22,
    });
  }

  private renderScenePass(
    model: AvatarModel,
    params: RigParams,
    physics: PhysicsState,
    camera: CameraTransform,
    options: {
      showMesh: boolean;
      highlightedPartId: string | null;
      ultraMesh?: boolean;
      customPins?: CustomRigPin[];
      visibilityOverrides?: Record<string, boolean> | null;
      zOverrides?: Record<string, number> | null;
      castShadow: boolean;
      castShadowOpacity: number;
      ghostTint?: [number, number, number];
      ghostOpacity?: number;
    }
  ): void {
    const gl = this.gl;
    const densityTag = options.ultraMesh ? '2x' : '1x';
    const visOv = options.visibilityOverrides;
    const isPartVis = (p: RigPart) => (visOv && p.id in visOv ? visOv[p.id] : p.visible);
    const isGhost = Boolean(options.ghostTint);
    const ghostOp = options.ghostOpacity ?? 1;
    gl.useProgram(this.program);

    const w = this.canvas.width;
    const h = this.canvas.height;
    const mw = model.width || 864;
    const mh = model.height || 1152;
    const aspect = mw / Math.max(1, mh);

    gl.uniform2f(this.uResolution, w, h);
    gl.uniform2f(this.uModelSize, mw, mh);
    gl.uniform2f(this.uPan, camera.panX, camera.panY);
    gl.uniform1f(this.uZoom, camera.zoom);
    gl.uniform1i(this.uTex, 0);
    gl.uniform1i(this.uMaskTex, 1);

    gl.enableVertexAttribArray(this.locPos);
    gl.enableVertexAttribArray(this.locUv);
    gl.enableVertexAttribArray(this.locAlpha);

    // Lookup sclera textures (eye clipping mask) & head_base texture (bangs cast shadow mask)
    let eyeLTex: WebGLTexture | null = null;
    let eyeRTex: WebGLTexture | null = null;
    let headBaseTex: WebGLTexture | null = null;
    for (const gpu of this.partCache.values()) {
      if (gpu.role === 'eye_l') eyeLTex = gpu.texture;
      else if (gpu.role === 'eye_r') eyeRTex = gpu.texture;
      else if (gpu.role === 'head_base') headBaseTex = gpu.texture;
    }

    // Build unified Atelier 3x3 Live2D Parent Warp Cage (restrained, zero-distortion head curve)
    const ax = params.angleX / 30.0;
    const ay = params.angleY / 30.0;
    const headCage = buildHeadWarpCage(model.landmarks, ax, ay, 0.62);

    const zOv = options.zOverrides;
    const sortedParts = [...model.parts].sort(
      (a, b) =>
        a.zIndex + (zOv && a.id in zOv ? zOv[a.id] : 0) -
        (b.zIndex + (zOv && b.id in zOv ? zOv[b.id] : 0))
    );
    const roleCounts: Partial<Record<RigPart['role'], number>> = {};
    for (const p of sortedParts) {
      if (isPartVis(p) && p.opacity > 0.005) {
        roleCounts[p.role] = (roleCounts[p.role] || 0) + 1;
      }
    }
    let blushDrawn = false;

    for (const part of sortedParts) {
      const shouldDrawBlush =
        !isGhost &&
        (model.createdWith === 'local-smart' ? params.cheekBlush > 0.25 : params.cheekBlush > 0.02);
      if (!blushDrawn && part.zIndex > 45 && shouldDrawBlush) {
        this.drawCheekBlush(model.landmarks, params, physics, headCage, aspect);
        blushDrawn = true;
      }

      if (!isPartVis(part) || part.opacity <= 0.005) continue;

      const key = `${part.id}::${part.role}::${part.imageUrl}::${densityTag}::${part.meshCols ?? 0}x${part.meshRows ?? 0}`;
      const gpu = this.partCache.get(key);
      if (!gpu || gpu.triIndices.length === 0) continue;

      const { opacity: partOpacity, maskOffset } = this.computePartDeformation(
        gpu,
        part,
        model.landmarks,
        params,
        physics,
        headCage,
        aspect,
        options.customPins || model.customPins,
        roleCounts[part.role] || 1
      );
      if (partOpacity <= 0.004) continue;

      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.posBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, gpu.deformedPos, gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(this.locPos, 2, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.uvBuffer);
      gl.vertexAttribPointer(this.locUv, 2, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.alphaBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, gpu.vertexAlphas, gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(this.locAlpha, 1, gl.FLOAT, false, 0, 0);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, gpu.texture);

      // V3.0: 2D Alpha-Offset Cast Shadow for bangs (reuses u_maskTex = head_base + smoothstep)
      if (!isGhost && options.castShadow && part.role === 'front_hair' && headBaseTex !== null) {
        const shX = -ax * 0.0045;
        const shY = 0.0085 - ay * 0.003;
        gl.uniform2f(this.uPan, camera.panX + shX, camera.panY + shY);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, headBaseTex);
        gl.uniform1i(this.uUseMask, 1);
        gl.uniform2f(this.uMaskOffset, -shX, -shY);
        gl.uniform1i(this.uMode, 0);
        gl.uniform1f(
          this.uOpacity,
          partOpacity * Math.max(0.05, Math.min(0.45, options.castShadowOpacity))
        );
        gl.uniform3f(this.uTint, 0.24, 0.18, 0.42);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gpu.triIndexBuffer);
        gl.drawElements(gl.TRIANGLES, gpu.triIndices.length, gl.UNSIGNED_SHORT, 0);
        gl.uniform2f(this.uPan, camera.panX, camera.panY);
      }

      // Clip pupils cleanly inside sclera alpha mask (Live2D ID Clipping Mask)
      const useMask =
        (part.role === 'eye_l_pupil' && eyeLTex !== null) ||
        (part.role === 'eye_r_pupil' && eyeRTex !== null);

      if (useMask) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, part.role === 'eye_l_pupil' ? eyeLTex : eyeRTex);
        gl.uniform1i(this.uUseMask, 1);
        gl.uniform2f(this.uMaskOffset, maskOffset[0], maskOffset[1]);
      } else {
        gl.uniform1i(this.uUseMask, 0);
        gl.uniform2f(this.uMaskOffset, 0, 0);
      }

      const [tr, tg, tb] = options.ghostTint ?? parseHexTint(part.tint);
      const nonNormalBlend = !isGhost && part.blendMode && part.blendMode !== 'normal';
      if (nonNormalBlend) applyPartBlendMode(gl, part.blendMode);
      gl.uniform1i(this.uMode, 0);
      gl.uniform1f(this.uOpacity, partOpacity * ghostOp);
      gl.uniform3f(this.uTint, tr, tg, tb);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gpu.triIndexBuffer);
      gl.drawElements(gl.TRIANGLES, gpu.triIndices.length, gl.UNSIGNED_SHORT, 0);
      if (nonNormalBlend) applyPartBlendMode(gl, 'normal');

      const isHighlighted = !isGhost && options.highlightedPartId === part.id;
      if (!isGhost && (options.showMesh || isHighlighted)) {
        gl.uniform1i(this.uUseMask, 0);
        gl.uniform1i(this.uMode, 1);
        gl.uniform1f(this.uOpacity, 1.0);
        if (isHighlighted) {
          gl.uniform4f(this.uColor, 0.91, 0.36, 0.16, 0.85);
        } else if (part.depth < -0.25) {
          gl.uniform4f(this.uColor, 0.05, 0.58, 0.53, 0.36);
        } else if (part.role === 'body') {
          gl.uniform4f(this.uColor, 0.85, 0.39, 0.18, 0.34);
        } else {
          gl.uniform4f(this.uColor, 0.15, 0.31, 0.86, 0.42);
        }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gpu.lineIndexBuffer);
        gl.drawElements(gl.LINES, gpu.lineIndices.length, gl.UNSIGNED_SHORT, 0);
      }
    }

    const shouldDrawBlushEnd =
      !isGhost &&
      (model.createdWith === 'local-smart' ? params.cheekBlush > 0.25 : params.cheekBlush > 0.02);
    if (!blushDrawn && shouldDrawBlushEnd) {
      this.drawCheekBlush(model.landmarks, params, physics, headCage, aspect);
    }

    // V3.0 Sprint 2: Socket-Attached 2D Emotion Stickers (locked to deformed head_base/body space)
    if (!isGhost && model.stickers && model.stickers.length > 0) {
      this.drawSocketStickers(
        model.stickers,
        model.landmarks,
        params,
        physics,
        headCage,
        aspect,
        visOv
      );
    }
  }

  /**
   * Core Live2D ArtMesh vertex deformer (Atelier Gaze-First + Unified 3x3 Warp Cage).
   */
  private computePartDeformation(
    gpu: LoadedPartGPU,
    part: RigPart,
    lm: AvatarLandmarks,
    p: RigParams,
    phys: PhysicsState,
    headCage: HeadWarpCage,
    aspect: number,
    customPins?: CustomRigPin[],
    sameRoleCount = 1
  ): { opacity: number; maskOffset: [number, number] } {
    const base = gpu.basePos;
    const out = gpu.deformedPos;
    const vAlpha = gpu.vertexAlphas;
    const count = base.length / 2;

    const ax = p.angleX / 30.0;
    const ay = p.angleY / 30.0;
    const azRad = ((p.angleZ * Math.PI) / 180.0) * 0.78;
    const bodyX = p.bodyAngleX / 10.0;
    const bodyY = (p.bodyAngleY ?? 0) / 10.0;
    const bodyZRad = ((p.bodyAngleZ * Math.PI) / 180.0) * 0.52;
    const hipX = (p.hipSwayX ?? 0) / 10.0;
    const hipZRad = (((p.hipTiltZ ?? 0) * Math.PI) / 180.0) * 0.6;
    const hasHip = Math.abs(hipX) > 0.0005 || Math.abs(hipZRad) > 0.0005;
    const waist = lm.waistPivot ?? { x: 0.48, y: 0.80 };
    const isLowerBodyPart =
      part.id === 'part_body_lower' ||
      part.role === 'skirt_front' ||
      part.role === 'skirt_back' ||
      part.name.toLowerCase().includes('váy') ||
      part.name.toLowerCase().includes('lower');
    const mouthForm = p.mouthForm ?? 0;
    const mouthX = p.mouthX ?? 0;
    const eyeSmile = p.eyeSmile ?? 0;
    const eyeWide = p.eyeWide ?? 0;
    const pupilScale = p.pupilScale ?? 0;
    const browL = p.browL ?? 0;
    const browR = p.browR ?? 0;
    const browAngle = p.browAngle ?? 0;
    const noseY = p.noseY ?? 0;
    const solvedBones =
      customPins && customPins.length > 0
        ? solvePinChainWorld(customPins, aspect, phys, p.wind)
        : [];
    const activePins = solvedBones
      .filter(
        (sb) =>
          sb.chainActive &&
          (sb.pin.partIds.length === 0 || sb.pin.partIds.includes(part.id))
      )
      .map((sb) => {
        const pin = sb.pin;
        const r = Math.max(0.03, pin.radius);
        // Clamp isotropic displacement safely below MLS fold limit; bone chains allow larger arc travel
        const maxDisp = sb.parentId ? Math.max(r * 1.35, 0.32) : r * 0.85;
        const isoMag = Math.hypot(sb.worldDx * aspect, sb.worldDy);
        const scale = isoMag > maxDisp ? maxDisp / isoMag : 1;
        return {
          x: pin.x,
          y: pin.y,
          r,
          invR2: 1 / (r * r),
          dx: sb.worldDx * scale,
          dy: sb.worldDy * scale,
          rotDeg: sb.worldAngleDeg,
        };
      });

    // V3.0 Sprint 3: Pre-build Rigid MLS control handles (0-GC reusable typed arrays)
    let mlsCount = 0;
    let mlsMaxR = 0.12;
    if (activePins.length > 0) {
      const mPx = this.mlsPx;
      const mPy = this.mlsPy;
      const mQx = this.mlsQx;
      const mQy = this.mlsQy;
      const pinCap = Math.min(8, activePins.length);
      for (let pi = 0; pi < pinCap; pi++) {
        const pin = activePins[pi];
        if (pin.r > mlsMaxR) mlsMaxR = pin.r;
        const px = pin.x * aspect;
        const py = pin.y;
        const qx = (pin.x + pin.dx) * aspect;
        const qy = pin.y + pin.dy;
        mPx[mlsCount] = px;
        mPy[mlsCount] = py;
        mQx[mlsCount] = qx;
        mQy[mlsCount] = qy;
        mlsCount++;
        // Encode local pin rotation via a companion rotated handle at 0.28 * r
        if (Math.abs(pin.rotDeg) > 0.05 && mlsCount < 20) {
          const rad = (pin.rotDeg * Math.PI) / 180.0;
          const arm = pin.r * 0.28;
          mPx[mlsCount] = px + arm;
          mPy[mlsCount] = py;
          mQx[mlsCount] = qx + Math.cos(rad) * arm;
          mQy[mlsCount] = qy + Math.sin(rad) * arm;
          mlsCount++;
        }
      }
      // Gotcha #3: Pair virtual fixed anchors at part.pivot and outer boundary radius
      // so single-pin (P = 1) deformations bend smoothly while preserving lineart thickness.
      const pivPx = part.pivot.x * aspect;
      const pivPy = part.pivot.y;
      let pivotFarEnough = true;
      for (let pi = 0; pi < pinCap; pi++) {
        const d = Math.hypot(pivPx - activePins[pi].x * aspect, pivPy - activePins[pi].y);
        if (d < activePins[pi].r * 0.35) {
          pivotFarEnough = false;
          break;
        }
      }
      if (pivotFarEnough && mlsCount < 22) {
        mPx[mlsCount] = pivPx;
        mPy[mlsCount] = pivPy;
        mQx[mlsCount] = pivPx;
        mQy[mlsCount] = pivPy;
        mlsCount++;
      }
      // Add 2 outer-ring fixed anchors outside pin influence radius to prevent global drift
      if (pinCap === 1 && mlsCount <= 22) {
        const p0 = activePins[0];
        const ringR = Math.max(0.09, p0.r * 1.45);
        const a1x = p0.x * aspect - ringR;
        const a1y = p0.y - ringR * 0.65;
        const a2x = p0.x * aspect + ringR;
        const a2y = p0.y + ringR * 0.65;
        mPx[mlsCount] = a1x; mPy[mlsCount] = a1y; mQx[mlsCount] = a1x; mQy[mlsCount] = a1y; mlsCount++;
        mPx[mlsCount] = a2x; mPy[mlsCount] = a2y; mQx[mlsCount] = a2x; mQy[mlsCount] = a2y; mlsCount++;
      }
    }

    const headBlend = part.followHead;
    const sinH = Math.sin(azRad * headBlend);
    const cosH = Math.cos(azRad * headBlend);
    const sinB = Math.sin(bodyZRad);
    const cosB = Math.cos(bodyZRad);

    let hairAngle = 0;
    let hairVel = 0;
    let tipAngle = 0;
    let isSkirt = false;
    let isArm = false;
    if (part.role === 'twin_tail_l' || part.role === 'sidelock_l') {
      hairAngle = phys.hairL.angle;
      hairVel = phys.hairL.vel;
      tipAngle = phys.hairLTip.angle;
    } else if (part.role === 'twin_tail_r' || part.role === 'sidelock_r') {
      hairAngle = phys.hairR.angle;
      hairVel = phys.hairR.vel;
      tipAngle = phys.hairRTip.angle;
    } else if (part.role === 'front_hair') {
      hairAngle = phys.bangs.angle;
      hairVel = phys.bangs.vel;
      tipAngle = phys.bangs.angle * 1.15 - phys.bangs.vel * 0.04;
    } else if (part.role === 'back_hair') {
      hairAngle = phys.backHair.angle;
      hairVel = phys.backHair.vel;
      tipAngle = phys.backHairTip.angle;
    } else if (part.role === 'accessory') {
      hairAngle = phys.accessory.angle;
      hairVel = phys.accessory.vel;
      tipAngle = phys.accessory.angle * 1.18 - phys.accessory.vel * 0.05;
    } else if (part.role === 'arm_l' || part.role === 'arm_r' || part.physicsGroup === 'arm_l' || part.physicsGroup === 'arm_r') {
      isArm = true;
      const sideSign = part.role === 'arm_l' || part.physicsGroup === 'arm_l' ? 1 : -1;
      hairAngle = (p.breath * 0.14 - bodyX * 0.22) * sideSign + phys.accessory.angle * 0.18;
      tipAngle = hairAngle;
    } else if (part.role === 'skirt_front') {
      hairAngle = phys.skirtFront.angle;
      hairVel = phys.skirtFront.vel;
      tipAngle = phys.skirtFrontTip.angle;
      isSkirt = true;
    } else if (part.role === 'skirt_back') {
      hairAngle = phys.skirtBack.angle;
      hairVel = phys.skirtBack.vel;
      tipAngle = phys.skirtBackTip.angle;
      isSkirt = true;
    } else if (part.physicsGroup === 'hair_long') {
      const isLeft = part.pivot.x < 0.5;
      const src = isLeft ? phys.hairL : phys.hairR;
      hairAngle = src.angle;
      hairVel = src.vel;
      tipAngle = isLeft ? phys.hairLTip.angle : phys.hairRTip.angle;
    } else if (part.physicsGroup === 'hair_front') {
      hairAngle = phys.bangs.angle;
      hairVel = phys.bangs.vel;
      tipAngle = phys.bangs.angle * 1.15 - phys.bangs.vel * 0.04;
    } else if (part.physicsGroup === 'accessory') {
      hairAngle = phys.accessory.angle;
      hairVel = phys.accessory.vel;
      tipAngle = phys.accessory.angle * 1.18 - phys.accessory.vel * 0.05;
    }

    // Auto multi-strand physics differentiation & root pivot when 1 role is split into multiple clumps (e.g. 3 front_hair strands)
    const isMultiStrand = sameRoleCount > 1 && !isArm && part.physicsWeight > 0.01;
    const strandCenterX = gpu.bounds.x + gpu.bounds.w * 0.5;
    const strandPhase = isMultiStrand ? strandCenterX * 7.3 + part.zIndex * 1.17 : 0;
    if (isMultiStrand) {
      const strandLightness = 1.0 + Math.max(-0.18, Math.min(0.32, (0.26 - gpu.bounds.w) * 1.25));
      hairAngle = hairAngle * strandLightness + hairVel * 0.042 * Math.sin(strandPhase);
    }
    const pivotOutsideStrand =
      isMultiStrand &&
      (part.pivot.x < gpu.bounds.x - 0.05 ||
        part.pivot.x > gpu.bounds.x + gpu.bounds.w + 0.05 ||
        part.pivot.y < gpu.bounds.y - 0.06 ||
        part.pivot.y > gpu.bounds.y + gpu.bounds.h + 0.06);
    const effPivotX = pivotOutsideStrand ? strandCenterX : part.pivot.x;
    const effPivotY = pivotOutsideStrand
      ? part.anchorSide === 'bottom'
        ? gpu.bounds.y + gpu.bounds.h * 0.92
        : gpu.bounds.y + gpu.bounds.h * 0.08
      : part.pivot.y;

    let layerOpacity = part.opacity;
    if (part.role === 'mouth') {
      layerOpacity *= 1.0 - smoothstep(0.05, 0.15, p.mouthOpenY);
    } else if (part.role === 'mouth_open') {
      layerOpacity *= smoothstep(0.1, 0.24, p.mouthOpenY);
    } else if (part.role === 'eye_l_pupil') {
      layerOpacity *= smoothstep(0.12, 0.3, p.eyeLOpen);
    } else if (part.role === 'eye_r_pupil') {
      layerOpacity *= smoothstep(0.12, 0.3, p.eyeROpen);
    } else if (part.role === 'eye_l') {
      layerOpacity *= smoothstep(0.03, 0.22, p.eyeLOpen);
    } else if (part.role === 'eye_r') {
      layerOpacity *= smoothstep(0.03, 0.22, p.eyeROpen);
    }

    if (layerOpacity <= 0.004) return { opacity: 0, maskOffset: [0, 0] };

    const bounceY = phys.bounce.offsetY * 0.042;
    const bounceSquash = 1.0 + phys.bounce.offsetY * 0.032;
    const headScale = Math.max(0.28, Math.min(1.25, lm.faceRadius.rx / 0.15));
    const neckRadiusX = Math.max(0.035, lm.faceRadius.rx * 1.15);
    const neckRadiusY = Math.max(0.04, lm.faceRadius.ry * 0.95);

    // Subtle upper-eyelid follow when looking down (authentic VTuber / anime lobby softness)
    const lidFollowDown = Math.max(0, -p.eyeBallY) * 0.14;
    const effEyeLOpen = Math.max(0, p.eyeLOpen * (1 - lidFollowDown));
    const effEyeROpen = Math.max(0, p.eyeROpen * (1 - lidFollowDown));

    // Lively gaze tracking protected inside sclera by WebGL Clipping Mask
    let maskOffset: [number, number] = [0, 0];
    if (part.role === 'eye_l_pupil') {
      maskOffset = [p.eyeBallX * lm.leftEye.w * 0.17, -p.eyeBallY * lm.leftEye.h * 0.13];
    } else if (part.role === 'eye_r_pupil') {
      maskOffset = [p.eyeBallX * lm.rightEye.w * 0.17, -p.eyeBallY * lm.rightEye.h * 0.13];
    }

    const cageDelta: [number, number] = [0, 0];
    const Rx = Math.max(0.04, lm.faceRadius.rx);
    const Ry = Math.max(0.045, lm.faceRadius.ry);
    const cornerDamp = 1.0 - 0.18 * Math.abs(ax * ay);

    const isFaceFeature =
      part.role === 'eye_l' ||
      part.role === 'eye_r' ||
      part.role === 'eye_l_pupil' ||
      part.role === 'eye_r_pupil' ||
      part.role === 'eye_closed' ||
      part.role === 'eyebrows' ||
      part.role === 'mouth' ||
      part.role === 'mouth_open';

    for (let i = 0; i < count; i++) {
      const ux = base[i * 2];
      const uy = base[i * 2 + 1];
      let x = ux;
      let y = uy;
      let alphaMul = 1.0;

      // 1) Local part expression deformations (in head-local space before warp cage)
      if (part.role === 'eye_l') {
        const ey = lm.leftEye.y + lm.leftEye.h * 0.14;
        const openScale = 0.08 + (0.92 + eyeWide * 0.18) * effEyeLOpen;
        y = ey + (y - ey) * openScale;
        if (eyeSmile > 0.001 && y > ey) {
          const smileLift = Math.min(1, (y - ey) / Math.max(0.01, lm.leftEye.h * 0.55));
          y -= eyeSmile * lm.leftEye.h * 0.28 * smileLift * effEyeLOpen;
        }
      } else if (part.role === 'eye_r') {
        const ey = lm.rightEye.y + lm.rightEye.h * 0.14;
        const openScale = 0.08 + (0.92 + eyeWide * 0.18) * effEyeROpen;
        y = ey + (y - ey) * openScale;
        if (eyeSmile > 0.001 && y > ey) {
          const smileLift = Math.min(1, (y - ey) / Math.max(0.01, lm.rightEye.h * 0.55));
          y -= eyeSmile * lm.rightEye.h * 0.28 * smileLift * effEyeROpen;
        }
      } else if (part.role === 'eye_l_pupil') {
        const ex = lm.leftEye.x;
        const ey = lm.leftEye.y + lm.leftEye.h * 0.14;
        const openScale = 0.08 + (0.92 + eyeWide * 0.18) * effEyeLOpen;
        if (Math.abs(pupilScale) > 0.001) {
          x = ex + (x - ex) * (1 + pupilScale);
          y = ey + (y - ey) * (1 + pupilScale);
        }
        x += maskOffset[0];
        y = ey + (y + maskOffset[1] - ey) * openScale;
      } else if (part.role === 'eye_r_pupil') {
        const ex = lm.rightEye.x;
        const ey = lm.rightEye.y + lm.rightEye.h * 0.14;
        const openScale = 0.08 + (0.92 + eyeWide * 0.18) * effEyeROpen;
        if (Math.abs(pupilScale) > 0.001) {
          x = ex + (x - ex) * (1 + pupilScale);
          y = ey + (y - ey) * (1 + pupilScale);
        }
        x += maskOffset[0];
        y = ey + (y + maskOffset[1] - ey) * openScale;
      } else if (part.role === 'eye_closed') {
        const isLeft = ux < lm.headCenter.x;
        const openVal = isLeft ? p.eyeLOpen : p.eyeROpen;
        alphaMul = 1.0 - smoothstep(0.06, 0.34, openVal);
        y += (1.0 - openVal) * 0.003 * headScale;
      } else if (part.role === 'eyebrows') {
        const isLeft = ux < lm.headCenter.x;
        const browCenter = isLeft ? lm.leftBrow : lm.rightBrow;
        const localX = ux - browCenter.x;
        const sideY = p.browY + (isLeft ? browL : browR);
        y -= sideY * 0.014 * headScale;
        const tiltSlope = (sideY * 0.18 + browAngle * 0.32) * (isLeft ? -1 : 1);
        y += localX * tiltSlope;
      } else if (part.role === 'mouth_open') {
        const my = lm.mouth.y;
        const openT = smoothstep(0.1, 1.0, p.mouthOpenY);
        const formScaleX = 1.0 + mouthForm * 0.24;
        const scaleY = (0.48 + 0.68 * openT) * (1.0 - mouthForm * 0.08);
        const scaleX = (0.92 + 0.14 * openT) * formScaleX;
        const dx = x - lm.mouth.x;
        x = lm.mouth.x + dx * scaleX + mouthX * 0.012 * headScale;
        y = my + (y - my) * scaleY;
        if (Math.abs(mouthForm) > 0.001) {
          const cornerNorm = Math.min(1.5, Math.abs(dx) / Math.max(0.008, lm.mouth.w * 0.5));
          y -= mouthForm * 0.004 * headScale * cornerNorm * cornerNorm;
        }
      } else if (part.role === 'mouth') {
        const dx = x - lm.mouth.x;
        if (Math.abs(mouthForm) > 0.001) {
          x = lm.mouth.x + dx * (1.0 + mouthForm * 0.22);
          const cornerNorm = Math.min(1.5, Math.abs(dx) / Math.max(0.008, lm.mouth.w * 0.5));
          y -= mouthForm * 0.0045 * headScale * cornerNorm * cornerNorm;
        }
        x += mouthX * 0.012 * headScale;
        y += p.mouthOpenY * 0.002 * headScale;
      } else if (Math.abs(noseY) > 0.001 && part.role === 'custom' && part.followHead >= 0.8) {
        const ndx = (ux - lm.headCenter.x) / Math.max(0.02, lm.faceRadius.rx * 0.45);
        const ndy = (uy - (lm.mouth.y - lm.faceRadius.ry * 0.32)) / Math.max(0.02, lm.faceRadius.ry * 0.4);
        const nd2 = ndx * ndx + ndy * ndy;
        if (nd2 < 3.0) {
          y -= noseY * 0.008 * headScale * Math.exp(-nd2 * 0.8);
        }
      }

      // 2) Hair, Skirt, Arm & Accessory spring-damper pendulum bend (pinned strictly at effective pivot!)
      const partStiffness = Math.max(0.3, Math.min(2.5, part.physicsScale?.stiffness ?? 1));
      const partDamping = Math.max(0.3, Math.min(2.5, part.physicsScale?.damping ?? 1));
      const partAmplitude = Math.max(0, Math.min(2.5, part.physicsScale?.amplitude ?? 1));
      const partWindScale = Math.max(0, Math.min(2.5, part.physicsScale?.wind ?? 1));
      const stiffGain = 1 / (0.35 + 0.65 * partStiffness);
      const dampGain = 1 / Math.pow(partDamping, 0.9);
      const effPhysWeight = part.physicsWeight * partAmplitude * stiffGain * dampGain;
      const localWindBoost = Math.max(0, partWindScale - 1) * 0.65;
      const effPartWind = p.wind * partWindScale + localWindBoost;
      const effHairAngle =
        hairAngle +
        (partAmplitude > 0.05
          ? Math.sin(phys.windPhase * 1.15 + strandPhase) *
              (0.035 + 0.04 * phys.windGust) *
              partAmplitude +
            hairVel * 0.04 * dampGain
          : 0);
      const effTipAngle =
        tipAngle +
        (partAmplitude > 0.05
          ? Math.sin(phys.windPhase * 1.15 - 0.85 + strandPhase) *
              (0.045 + 0.055 * phys.windGust) *
              partAmplitude
          : 0);
      if (
        effPhysWeight > 0.008 &&
        (Math.abs(effHairAngle) > 0.0001 || Math.abs(effTipAngle) > 0.0001 || effPartWind > 0.02)
      ) {
        const isUpwardAnchor = part.anchorSide === 'bottom';
        const dyRoot = isUpwardAnchor
          ? Math.max(0, effPivotY - y)
          : Math.max(0, y - effPivotY);
        const span = isUpwardAnchor
          ? Math.max(0.12, effPivotY - 0.04)
          : Math.max(0.22, (isSkirt ? 0.94 : 0.85) - effPivotY);
        const tLen = Math.min(1.28, dyRoot / span);
        const bend =
          partStiffness === 1 ? tLen * tLen : Math.pow(tLen, 0.72 + partStiffness * 0.95);
        // S-curve weights: root follows root pendulum, mid-to-tip whips with delayed tip pendulum
        const rootCurve = tLen * (1.0 - 0.38 * Math.min(1.0, tLen));
        const tipCurve = bend * (0.48 + 0.52 * Math.min(1.0, tLen));
        const gustEnv = 0.35 + 0.65 * Math.min(1.5, phys.windGust / Math.max(0.15, p.wind || 0.5));

        if (isArm) {
          // Gentle shoulder-joint pendulum rotation (root dome stays pinned to torso)
          const armAng = effHairAngle * 0.24 * effPhysWeight;
          const [arx, ary] = rotateIsotropic(
            x,
            y,
            effPivotX,
            effPivotY,
            Math.cos(armAng),
            Math.sin(armAng),
            aspect
          );
          x = arx;
          y = ary;
        } else if (isSkirt) {
          const sideDist = x - effPivotX;
          const phaseOff = (part.role === 'skirt_back' ? 1.4 : 0.0) + strandPhase;
          // Traveling silk wave flowing downward from waist to hem
          const hemWaveX =
            Math.sin(phys.windPhase * 2.15 - tLen * 4.4 + x * 9.5 + phaseOff) *
            (0.004 + 0.015 * effPartWind * gustEnv) *
            bend;
          const hemWaveY =
            Math.cos(phys.windPhase * 2.35 - tLen * 3.8 + x * 8.5 + phaseOff) *
            (0.002 + 0.006 * effPartWind * gustEnv) *
            bend;
          const windStream = effPartWind * 0.022 * gustEnv * tipCurve;
          const flare =
            (Math.abs(effTipAngle) * 0.052 + Math.max(0, -phys.bounce.velY) * 0.026) * bend;
          const dxTotal =
            (effHairAngle * 0.048 * rootCurve +
              effTipAngle * 0.058 * tipCurve +
              windStream +
              hemWaveX +
              sideDist * flare) *
            effPhysWeight;
          // Arc-length preservation: lateral swing gently lifts the hem along a true circular arc
          const arcLift = -Math.min(0.032, (dxTotal * dxTotal) / Math.max(0.24, span) * 0.55);
          x += dxTotal;
          y += arcLift + hemWaveY * effPhysWeight;
        } else {
          const swayScale = 0.45 + 0.55 * headScale;
          const sideOff = part.role === 'twin_tail_r' || part.role === 'sidelock_r' ? 1.25 : 0;
          // Downward-traveling silk wave modulated by organic gust envelope
          const windRipple =
            effPartWind > 0.02
              ? (effPartWind * 0.024 * gustEnv * tipCurve +
                  Math.sin(phys.windPhase * 2.25 - tLen * 4.6 + sideOff + strandPhase) *
                    0.015 *
                    effPartWind *
                    gustEnv *
                    bend) *
                swayScale
              : 0;
          const dxTotal =
            (effHairAngle * 0.056 * rootCurve * swayScale +
              effTipAngle * 0.078 * tipCurve * swayScale +
              windRipple) *
            effPhysWeight;
          // Arc-length preservation prevents stiff horizontal shear on long hair
          const arcLift = Math.min(0.036, (dxTotal * dxTotal) / Math.max(0.22, span) * 0.58);
          x += dxTotal;
          y += (isUpwardAnchor ? 1 : -1) * arcLift;
        }
      }

      // 2b) Live 2.5D Depth Parallax & Perspective Scale driven by part.depth (-1 .. +1)
      if (Math.abs(part.depth) > 0.005) {
        const dVal = Math.max(-1, Math.min(1, part.depth));
        x += ax * dVal * 0.055 * Rx * cornerDamp;
        y += -ay * dVal * 0.04 * Ry * cornerDamp;
        const dScale = 1 + dVal * 0.032;
        x = lm.headCenter.x + (x - lm.headCenter.x) * dScale;
        y = lm.headCenter.y + (y - lm.headCenter.y) * dScale;
      }

      // 3) Unified Live2D 3x3 Parent Warp Cage + Calibrated Micro-Parallax + Isotropic Head Roll
      if (headBlend > 0.001) {
        evalHeadWarpCage(headCage, x, y, cageDelta);
        x += cageDelta[0] * headBlend;
        y += cageDelta[1] * headBlend;

        const microScale = 0.55;
        if (
          part.role === 'front_hair' ||
          part.role === 'sidelock_l' ||
          part.role === 'sidelock_r' ||
          part.role === 'accessory'
        ) {
          x += ax * 0.055 * Rx * cornerDamp * microScale * headBlend;
          y += -ay * 0.032 * Ry * cornerDamp * microScale * headBlend;
        } else if (part.role === 'back_hair') {
          const upperWeight = smoothstep(lm.headPivot.y + 0.35, lm.headCenter.y - 0.02, uy);
          x -= ax * 0.17 * Rx * cornerDamp * microScale * (0.35 + 0.65 * upperWeight);
          y += ay * 0.09 * Ry * cornerDamp * microScale * upperWeight;
        } else if (isFaceFeature) {
          x += ax * 0.028 * Rx * cornerDamp * microScale * headBlend;
          y += -ay * 0.018 * Ry * cornerDamp * microScale * headBlend;
        }

        const [rx, ry] = rotateIsotropic(x, y, lm.headPivot.x, lm.headPivot.y, cosH, sinH, aspect);
        x = rx;
        y = ry;
      }

      // 4) Body Breathing, Bust Physics, Soft Neck-Spline Follow
      const torsoWeight = smoothstep(lm.headPivot.y - 0.04, lm.headPivot.y + 0.12, uy);
      if (part.role === 'body') {
        const ndx = (ux - lm.headPivot.x) / neckRadiusX;
        const ndy = (uy - (lm.headPivot.y - neckRadiusY * 0.15)) / neckRadiusY;
        const nDist2 = ndx * ndx + ndy * ndy;
        if (nDist2 < 2.6 && uy < lm.headPivot.y + neckRadiusY * 0.65) {
          const neckInf =
            Math.exp(-nDist2 * 1.35) *
            smoothstep(lm.headPivot.y + neckRadiusY * 0.6, lm.headPivot.y - neckRadiusY * 0.35, uy);
          x += ax * 0.009 * headScale * neckInf * 0.65;
          y -= ay * 0.007 * headScale * neckInf * 0.65;
        }

        const bx = (ux - lm.bustCenter.x) / Math.max(0.06, lm.bustCenter.w * 0.65);
        const by = (uy - lm.bustCenter.y) / Math.max(0.06, lm.bustCenter.h * 0.65);
        const bDist2 = bx * bx + by * by;
        if (bDist2 < 2.8) {
          const bInf = Math.exp(-bDist2 * 1.45);
          x += phys.bust.offsetX * 0.08 * bInf;
          y += phys.bust.offsetY * 0.095 * bInf;
        }
        x += (ux - 0.5) * p.breath * 0.015 * torsoWeight;
        y -= p.breath * 0.0085 * torsoWeight;
      } else {
        y -= p.breath * 0.0075;
      }

      // 5) Global Body Sway & Hip Sway (isotropic rotation around lower spine & waistPivot)
      {
        const spineX = 0.5;
        const spineY = 0.98;
        const liftFactor = Math.max(0, 1.0 - uy);
        const leanX = bodyX * 0.036 * liftFactor;
        const [bx, by] = rotateIsotropic(x, y, spineX, spineY, cosB, sinB, aspect);
        x = bx + leanX;
        y = by - bodyY * 0.032 * liftFactor;

        if (hasHip) {
          if (isLowerBodyPart) {
            const groundPin = smoothstep(0.985, waist.y + 0.02, uy);
            const hAng = hipZRad * 0.65 * groundPin;
            const [hx, hy] = rotateIsotropic(x, y, waist.x, 0.98, Math.cos(hAng), Math.sin(hAng), aspect);
            x = hx + hipX * 0.044 * groundPin;
            y = hy;
          } else {
            const upperAng = -hipZRad * 0.36;
            const [uxH, uyH] = rotateIsotropic(
              x,
              y,
              waist.x,
              waist.y,
              Math.cos(upperAng),
              Math.sin(upperAng),
              aspect
            );
            const waistWeight = smoothstep(0.98, waist.y - 0.05, uy);
            x = uxH + hipX * 0.028 * waistWeight;
            y = uyH;
          }
        }
      }

      // 5.5) V3.0 Sprint 3: Rigid Moving Least Squares (MLS) for Custom Rig Pins (0-GC, preserves lineart width)
      if (mlsCount >= 2) {
        const vx = ux * aspect;
        const vy = uy;
        let minPinDist2 = 1e9;
        for (let pi = 0; pi < activePins.length; pi++) {
          const pin = activePins[pi];
          const d2 = ((vx - pin.x * aspect) * (vx - pin.x * aspect) + (vy - pin.y) * (vy - pin.y)) * pin.invR2;
          if (d2 < minPinDist2) minPinDist2 = d2;
        }
        if (minPinDist2 < 9.0) {
          const mPx = this.mlsPx;
          const mPy = this.mlsPy;
          const mQx = this.mlsQx;
          const mQy = this.mlsQy;
          const mW = this.mlsW;
          const invR2Ref = 1.0 / (mlsMaxR * mlsMaxR);
          let sumW = 0;
          let pStarX = 0;
          let pStarY = 0;
          let qStarX = 0;
          let qStarY = 0;
          for (let k = 0; k < mlsCount; k++) {
            const ddx = vx - mPx[k];
            const ddy = vy - mPy[k];
            const distNorm = (ddx * ddx + ddy * ddy) * invR2Ref;
            const wk = 1.0 / (distNorm * Math.sqrt(distNorm + 1e-6) + 1e-4);
            mW[k] = wk;
            sumW += wk;
            pStarX += wk * mPx[k];
            pStarY += wk * mPy[k];
            qStarX += wk * mQx[k];
            qStarY += wk * mQy[k];
          }
          if (sumW > 1e-8) {
            const invSumW = 1.0 / sumW;
            pStarX *= invSumW;
            pStarY *= invSumW;
            qStarX *= invSumW;
            qStarY *= invSumW;

            let mA = 0;
            let mB = 0;
            for (let k = 0; k < mlsCount; k++) {
              const wk = mW[k];
              const phx = mPx[k] - pStarX;
              const phy = mPy[k] - pStarY;
              const qhx = mQx[k] - qStarX;
              const qhy = mQy[k] - qStarY;
              mA += wk * (phx * qhx + phy * qhy);
              mB += wk * (phx * qhy - phy * qhx);
            }
            const norm = Math.hypot(mA, mB);
            let newVx = qStarX;
            let newVy = qStarY;
            if (norm > 1e-7) {
              const cosR = mA / norm;
              const sinR = mB / norm;
              const dvx = vx - pStarX;
              const dvy = vy - pStarY;
              newVx = qStarX + cosR * dvx - sinR * dvy;
              newVy = qStarY + sinR * dvx + cosR * dvy;
            }
            const env = 1.0 - smoothstep(1.6, 3.0, Math.sqrt(minPinDist2));
            x += (newVx / aspect - ux) * env;
            y += (newVy - uy) * env;
          }
        }
      }

      // 5.8) V3.0 Sprint 2: 1-Slider Area-Preserving Squash & Stretch (sx * sy = 1 around bottom pivot)
      const squashVal = p.squashStretch ?? 0;
      if (Math.abs(squashVal) > 0.0005) {
        const sy = Math.max(0.72, Math.min(1.36, 1.0 + squashVal * 0.24));
        const sx = 1.0 / sy;
        x = 0.5 + (x - 0.5) * sx;
        y = 0.96 + (y - 0.96) * sy;
      }

      // 6) Click Bounce ("ぴょん") global hop & elastic stretch
      y = 0.98 + (y - 0.98) * bounceSquash + bounceY;

      out[i * 2] = x;
      out[i * 2 + 1] = y;
      vAlpha[i] = alphaMul;
    }

    return { opacity: layerOpacity, maskOffset };
  }

  /**
   * Renders soft rosy anime cheek blush patches right over the deformed cheek landmarks.
   */
  private drawCheekBlush(
    lm: AvatarLandmarks,
    p: RigParams,
    phys: PhysicsState,
    headCage: HeadWarpCage,
    aspect: number
  ): void {
    const gl = this.gl;
    const azRad = ((p.angleZ * Math.PI) / 180.0) * 0.78;
    const bodyZRad = ((p.bodyAngleZ * Math.PI) / 180.0) * 0.52;
    const cosH = Math.cos(azRad);
    const sinH = Math.sin(azRad);
    const cosB = Math.cos(bodyZRad);
    const sinB = Math.sin(bodyZRad);

    const cheeks = [lm.leftCheek, lm.rightCheek];
    const rx = Math.max(0.015, Math.min(0.052, lm.faceRadius.rx * 0.29));
    const ry = Math.max(0.008, Math.min(0.028, lm.faceRadius.ry * 0.17));

    gl.uniform1i(this.uUseMask, 0);
    gl.uniform1i(this.uMode, 2);
    gl.uniform1f(this.uOpacity, Math.min(1, p.cheekBlush * 0.52));
    gl.uniform4f(this.uColor, 1.0, 0.44, 0.56, 1.0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.blushUvBuf);
    gl.vertexAttribPointer(this.locUv, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.blushAlphaBuf);
    gl.vertexAttribPointer(this.locAlpha, 1, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.blushIdxBuf);

    const cageDelta: [number, number] = [0, 0];

    for (const c of cheeks) {
      evalHeadWarpCage(headCage, c.x, c.y, cageDelta);
      let cx = c.x + cageDelta[0];
      let cy = c.y + cageDelta[1];

      const [rxH, ryH] = rotateIsotropic(cx, cy, lm.headPivot.x, lm.headPivot.y, cosH, sinH, aspect);
      cx = rxH;
      cy = ryH - p.breath * 0.0075;

      const [bx, by] = rotateIsotropic(cx, cy, 0.5, 0.98, cosB, sinB, aspect);
      cx = bx + (p.bodyAngleX / 10.0) * 0.036 * (1 - cy);
      cy = by - ((p.bodyAngleY ?? 0) / 10.0) * 0.032 * (1 - cy) + phys.bounce.offsetY * 0.042;
      const hipXBlush = (p.hipSwayX ?? 0) / 10.0;
      const hipZBlush = (((p.hipTiltZ ?? 0) * Math.PI) / 180.0) * 0.6;
      if (Math.abs(hipXBlush) > 0.0005 || Math.abs(hipZBlush) > 0.0005) {
        const w = lm.waistPivot ?? { x: 0.48, y: 0.80 };
        const a = -hipZBlush * 0.36;
        const [hx, hy] = rotateIsotropic(cx, cy, w.x, w.y, Math.cos(a), Math.sin(a), aspect);
        cx = hx + hipXBlush * 0.028;
        cy = hy;
      }

      const q = this.blushQuad;
      q[0] = cx - rx; q[1] = cy - ry;
      q[2] = cx + rx; q[3] = cy - ry;
      q[4] = cx - rx; q[5] = cy + ry;
      q[6] = cx + rx; q[7] = cy + ry;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.blushPosBuf);
      gl.bufferData(gl.ARRAY_BUFFER, q, gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(this.locPos, 2, gl.FLOAT, false, 0, 0);
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    }
  }

  private getOrCreateStickerTex(kind: EmotionStickerKind): WebGLTexture {
    const existing = this.stickerTexCache.get(kind);
    if (existing) return existing;
    const gl = this.gl;
    const canvas = createEmotionStickerCanvas(kind);
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    this.stickerTexCache.set(kind, tex);
    return tex;
  }

  private drawSocketStickers(
    stickers: SocketSticker[],
    lm: AvatarLandmarks,
    p: RigParams,
    phys: PhysicsState,
    headCage: HeadWarpCage,
    aspect: number,
    visOv?: Record<string, boolean> | null
  ): void {
    const gl = this.gl;
    const azRad = ((p.angleZ * Math.PI) / 180.0) * 0.78;
    const bodyZRad = ((p.bodyAngleZ * Math.PI) / 180.0) * 0.52;
    const cosH = Math.cos(azRad);
    const sinH = Math.sin(azRad);
    const cosB = Math.cos(bodyZRad);
    const sinB = Math.sin(bodyZRad);
    const squashVal = p.squashStretch ?? 0;
    const sy = Math.abs(squashVal) > 0.0005 ? Math.max(0.72, Math.min(1.36, 1.0 + squashVal * 0.24)) : 1;
    const sx = 1.0 / sy;
    const bounceY = phys.bounce.offsetY * 0.042;
    const bounceSquash = 1 - phys.bounce.offsetY * 0.03;
    const cageDelta: [number, number] = [0, 0];

    gl.uniform1i(this.uUseMask, 0);
    gl.uniform1i(this.uMode, 0);
    gl.uniform1f(this.uOpacity, 1.0);
    gl.uniform3f(this.uTint, 1, 1, 1);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.blushUvBuf);
    gl.vertexAttribPointer(this.locUv, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.blushAlphaBuf);
    gl.vertexAttribPointer(this.locAlpha, 1, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.blushIdxBuf);

    for (let si = 0; si < stickers.length; si++) {
      const st = stickers[si];
      const vis = visOv && st.id in visOv ? visOv[st.id] : st.visible;
      if (!vis) continue;

      let cx = st.anchorX;
      let cy = st.anchorY;
      if (st.anchorPartRole === 'head_base') {
        evalHeadWarpCage(headCage, cx, cy, cageDelta);
        cx += cageDelta[0];
        cy += cageDelta[1];
        const [rxH, ryH] = rotateIsotropic(cx, cy, lm.headPivot.x, lm.headPivot.y, cosH, sinH, aspect);
        cx = rxH;
        cy = ryH - p.breath * 0.0075;
      }

      const [bx, by] = rotateIsotropic(cx, cy, 0.5, 0.98, cosB, sinB, aspect);
      cx = bx + (p.bodyAngleX / 10.0) * 0.036 * (1 - cy);
      cy = by - ((p.bodyAngleY ?? 0) / 10.0) * 0.032 * (1 - cy);
      if (Math.abs(squashVal) > 0.0005) {
        cx = 0.5 + (cx - 0.5) * sx;
        cy = 0.96 + (cy - 0.96) * sy;
      }
      cy = 0.98 + (cy - 0.98) * bounceSquash + bounceY;

      const halfH = 0.048 * Math.max(0.4, Math.min(2.0, st.scale || 1));
      const halfW = halfH / Math.max(0.35, aspect);
      const rotRad = ((st.rotationDeg ?? 0) * Math.PI) / 180 + (st.anchorPartRole === 'head_base' ? azRad : bodyZRad);
      const cr = Math.cos(rotRad);
      const sr = Math.sin(rotRad);
      const corners: Array<[number, number]> = [
        [-halfW, -halfH],
        [halfW, -halfH],
        [-halfW, halfH],
        [halfW, halfH],
      ];
      const q = this.blushQuad;
      for (let ci = 0; ci < 4; ci++) {
        const lx = corners[ci][0] * aspect;
        const ly = corners[ci][1];
        q[ci * 2] = cx + (lx * cr - ly * sr) / aspect;
        q[ci * 2 + 1] = cy + (lx * sr + ly * cr);
      }

      const tex = this.getOrCreateStickerTex(st.kind);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.blushPosBuf);
      gl.bufferData(gl.ARRAY_BUFFER, q, gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(this.locPos, 2, gl.FLOAT, false, 0, 0);
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    }
  }

  public dispose(): void {
    for (const gpu of this.partCache.values()) {
      this.disposePartGPU(gpu);
    }
    this.partCache.clear();
    for (const tex of this.stickerTexCache.values()) {
      this.gl.deleteTexture(tex);
    }
    this.stickerTexCache.clear();
    this.gl.deleteBuffer(this.blushPosBuf);
    this.gl.deleteBuffer(this.blushUvBuf);
    this.gl.deleteBuffer(this.blushAlphaBuf);
    this.gl.deleteBuffer(this.blushIdxBuf);
    this.gl.deleteBuffer(this.postQuadBuf);
    if (this.postFboTex) this.gl.deleteTexture(this.postFboTex);
    if (this.postFbo) this.gl.deleteFramebuffer(this.postFbo);
    this.gl.deleteProgram(this.postProgram);
    this.gl.deleteProgram(this.program);
  }
}
