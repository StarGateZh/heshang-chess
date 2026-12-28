/**
 * 小苹果魔法棋 — 主状态机、SVG/Canvas 四阶段慢动作动画与 UI 控制器
 */

import {
  BOARD_SIZE,
  EMPTY,
  P1,
  P2,
  GAME_CONFIG,
  getAllEdges,
  createInitialBoard,
  cloneBoard,
  countPieces,
  previewMovesForPiece,
  applyMove,
  getGameOutcome,
  chooseAIMove,
  runSelfCheck,
} from './engine.js?v=20261228c';
import { sound } from './audio.js?v=20261228c';

const SVG_NS = 'http://www.w3.org/2000/svg';
const BOARD_PAD = 72;
const BOARD_STEP = (600 - BOARD_PAD * 2) / (BOARD_SIZE - 1); // 114
const PIECE_R = 36;
const STORAGE_KEY_SETTINGS = 'pingguo_settings_v2';
const STORAGE_KEY_BADGES = 'tjc_badges_v1';

const PALETTE_META = {
  classic: { label: '红黄经典', names: { [P1]: '红方', [P2]: '黄方' }, particle: { [P1]: '#ff6b6b', [P2]: '#ffd93d' } },
  bw: { label: '黑白对弈', names: { [P1]: '黑方', [P2]: '白方' }, particle: { [P1]: '#cfd8e8', [P2]: '#fffdf5' } },
  gem: { label: '蓝橙宝石', names: { [P1]: '蓝方', [P2]: '橙方' }, particle: { [P1]: '#54b4ff', [P2]: '#ffa94d' } },
};

const BADGE_DEFS = [
  { id: 'sandwich', icon: '🥢', name: '夹击能手' },
  { id: 'fork', icon: '⚡', name: '挑灯大师' },
  { id: 'skewer', icon: '🍢', name: '一串到底' },
  { id: 'chain', icon: '✨', name: '连环魔术师' },
  { id: 'comeback', icon: '🏆', name: '逆风翻盘' },
];

const EDGES = getAllEdges();

// ==================== 运行时状态 ====================

const state = {
  board: createInitialBoard(),
  turn: P1,
  pliesNoCapture: 0,
  history: [],
  mode: 'ai',          // 'pvp' | 'ai'
  level: 'medium',     // 'easy' | 'medium' | 'hard'
  humanPlayer: P1,     // 1 | 2
  boardView: 'auto',   // 'auto'（人机模式我方在下）| 'normal' | 'flipped'
  speed: 0.65,         // 默认慢动作赏析 0.65×
  palette: 'classic',  // 'classic' | 'bw' | 'gem'
  boardTheme: 'wood',  // 'forest' | 'wood' | 'paper' | 'starry'
  pieceStyle: 'cute',  // 'cute' | 'minimal'
  focusMode: false,
  selected: null,      // [r, c] | null
  movePreviews: [],    // 当前选中棋子的所有合法落点预览
  hoverMoveKey: null,
  hintMove: null,      // { from, to } | null
  outcome: null,
  minPiecesThisGame: { [P1]: 5, [P2]: 5 },
  badges: {},
  animating: false,
  animatingHasCapture: false,
  animatingMover: P1,
  aiThinking: false,
  animToken: 0,
  pendingCommitBoard: null,
  pendingCommitTurn: null,
  pendingCommitPlies: null,
};

// DOM 缓存
const dom = {};
const pieceElements = new Map();
let fxParticles = [];
let fxRaf = null;
let fxCtx = null;
let celeParticles = [];
let celeRaf = null;
let celeCtx = null;
let toastTimer = null;
let calloutTimer = null;
let blinkTimer = null;

// ==================== 工具函数 ====================

function isViewFlipped() {
  if (state.boardView === 'flipped') return true;
  if (state.boardView === 'normal') return false;
  return state.mode === 'ai' && state.humanPlayer === P2;
}

function displayRC(r, c) {
  return isViewFlipped()
    ? [BOARD_SIZE - 1 - r, BOARD_SIZE - 1 - c]
    : [r, c];
}

function nodeXY(r, c) {
  const [dr, dc] = displayRC(r, c);
  return {
    x: BOARD_PAD + dc * BOARD_STEP,
    y: BOARD_PAD + dr * BOARD_STEP,
  };
}

function keyRC(r, c) {
  return `${r},${c}`;
}

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
    if (raw) {
      const s = JSON.parse(raw);
      if (['pvp', 'ai'].includes(s.mode)) state.mode = s.mode;
      if (['easy', 'medium', 'hard'].includes(s.level)) state.level = s.level;
      if (s.humanPlayer === P1 || s.humanPlayer === P2) state.humanPlayer = s.humanPlayer;
      if (['auto', 'normal', 'flipped'].includes(s.boardView)) state.boardView = s.boardView;
      if ([0.65, 1, 1.8].includes(Number(s.speed))) state.speed = Number(s.speed);
      if (PALETTE_META[s.palette]) state.palette = s.palette;
      if (['forest', 'wood', 'paper', 'starry'].includes(s.boardTheme)) state.boardTheme = s.boardTheme;
      if (['cute', 'minimal'].includes(s.pieceStyle)) state.pieceStyle = s.pieceStyle;
    }
  } catch {
    // 忽略隐私模式下 storage 异常
  }
  try {
    const rawB = localStorage.getItem(STORAGE_KEY_BADGES);
    if (rawB) {
      state.badges = JSON.parse(rawB) || {};
    }
  } catch {
    state.badges = {};
  }
}

function saveSettings() {
  try {
    localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify({
      mode: state.mode,
      level: state.level,
      humanPlayer: state.humanPlayer,
      boardView: state.boardView,
      speed: state.speed,
      palette: state.palette,
      boardTheme: state.boardTheme,
      pieceStyle: state.pieceStyle,
    }));
  } catch {
    // ignore
  }
}

function saveBadges() {
  try {
    localStorage.setItem(STORAGE_KEY_BADGES, JSON.stringify(state.badges));
  } catch {
    // ignore
  }
}

function playerName(pid) {
  return (PALETTE_META[state.palette] || PALETTE_META.classic).names[pid] || `玩家 ${pid}`;
}

function playerRoleTag(pid) {
  if (state.mode !== 'ai') return '';
  return pid === state.humanPlayer ? '我方' : '电脑';
}

function playerFullLabel(pid) {
  const base = playerName(pid);
  if (state.mode !== 'ai') return base;
  return pid === state.humanPlayer ? `🧑 我方·${base}` : `🤖 电脑·${base}`;
}

function sleepToken(ms, token) {
  const dur = Math.max(20, Math.round(ms));
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve(token === state.animToken);
    }, dur);
  });
}

function showToast(text) {
  if (!dom.toast) return;
  dom.toast.textContent = text;
  dom.toast.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    dom.toast.classList.remove('show');
  }, 2200);
}

function unlockBadge(id) {
  if (state.badges[id]) return;
  const def = BADGE_DEFS.find((b) => b.id === id);
  if (!def) return;
  state.badges[id] = true;
  saveBadges();
  renderBadges();
  sound.playBadge();
  showToast(`解锁勋章：${def.icon} ${def.name}！`);
}

// ==================== 异步取消安全机制（animToken） ====================

function cancelAsync({ commitPending = false } = {}) {
  state.animToken += 1;
  if (commitPending && state.pendingCommitBoard) {
    state.board = state.pendingCommitBoard;
    state.turn = state.pendingCommitTurn;
    state.pliesNoCapture = state.pendingCommitPlies;
    updateMinCounts();
    state.outcome = getGameOutcome(state.board, state.turn, state.pliesNoCapture, GAME_CONFIG);
  }
  state.pendingCommitBoard = null;
  state.pendingCommitTurn = null;
  state.pendingCommitPlies = null;
  state.animating = false;
  state.animatingHasCapture = false;
  state.aiThinking = false;
  if (dom.boardWrapper) dom.boardWrapper.classList.remove('chain-active');
  if (dom.fxArcsLayer) dom.fxArcsLayer.innerHTML = '';
  if (dom.popupsLayer) dom.popupsLayer.innerHTML = '';
  if (dom.chainCallout) dom.chainCallout.classList.remove('show');
}

function updateMinCounts() {
  const c = countPieces(state.board);
  state.minPiecesThisGame[P1] = Math.min(state.minPiecesThisGame[P1], c[P1]);
  state.minPiecesThisGame[P2] = Math.min(state.minPiecesThisGame[P2], c[P2]);
}

// ==================== Canvas 粒子与彩带特效 ====================

function resizeFxCanvas() {
  if (dom.fxCanvas) {
    const rect = dom.fxCanvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    dom.fxCanvas.width = Math.max(1, Math.round(rect.width * dpr));
    dom.fxCanvas.height = Math.max(1, Math.round(rect.height * dpr));
    if (fxCtx) fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  if (dom.celeCanvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    dom.celeCanvas.width = Math.round(w * dpr);
    dom.celeCanvas.height = Math.round(h * dpr);
    if (celeCtx) celeCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
}

function ensureFxLoop() {
  if (fxRaf) return;
  const tick = () => {
    if (!fxCtx || !dom.fxCanvas) {
      fxRaf = null;
      return;
    }
    const rect = dom.fxCanvas.getBoundingClientRect();
    fxCtx.clearRect(0, 0, rect.width, rect.height);

    const alive = [];
    for (const p of fxParticles) {
      p.life -= p.decay;
      if (p.life <= 0) continue;
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.gravity;
      p.rot += p.vrot;

      fxCtx.save();
      fxCtx.globalAlpha = Math.max(0, Math.min(1, p.life));
      fxCtx.translate(p.x, p.y);
      fxCtx.rotate(p.rot);
      fxCtx.fillStyle = p.color;

      if (p.shape === 'ring') {
        const radius = p.size * (1.8 - p.life);
        fxCtx.strokeStyle = p.color;
        fxCtx.lineWidth = Math.max(1, 3 * p.life);
        fxCtx.beginPath();
        fxCtx.arc(0, 0, radius, 0, Math.PI * 2);
        fxCtx.stroke();
      } else if (p.shape === 'confetti') {
        fxCtx.fillRect(-p.size * 0.6, -p.size * 0.35, p.size * 1.2, p.size * 0.7);
      } else {
        // 星星菱形
        const s = p.size * (0.6 + 0.4 * p.life);
        fxCtx.beginPath();
        fxCtx.moveTo(0, -s);
        fxCtx.lineTo(s * 0.45, -s * 0.45);
        fxCtx.lineTo(s, 0);
        fxCtx.lineTo(s * 0.45, s * 0.45);
        fxCtx.lineTo(0, s);
        fxCtx.lineTo(-s * 0.45, s * 0.45);
        fxCtx.lineTo(-s, 0);
        fxCtx.lineTo(-s * 0.45, -s * 0.45);
        fxCtx.closePath();
        fxCtx.fill();
      }
      fxCtx.restore();
      alive.push(p);
    }
    fxParticles = alive;

    if (fxParticles.length > 0) {
      fxRaf = requestAnimationFrame(tick);
    } else {
      fxRaf = null;
    }
  };
  fxRaf = requestAnimationFrame(tick);
}

function spawnCaptureBurst(r, c, mover, waveIndex = 1) {
  if (!dom.fxCanvas) return;
  const speed = state.speed || 0.65;
  const rect = dom.fxCanvas.getBoundingClientRect();
  const pt = nodeXY(r, c);
  const cx = (pt.x / 600) * rect.width;
  const cy = (pt.y / 600) * rect.height;
  const mainColor = (PALETTE_META[state.palette] || PALETTE_META.classic).particle[mover];
  const palette = [mainColor, '#fff6c2', '#ffae42'];
  const count = 12 + Math.min(waveIndex - 1, 4) * 6;

  fxParticles.push({
    x: cx,
    y: cy,
    vx: 0,
    vy: 0,
    gravity: 0,
    rot: 0,
    vrot: 0,
    size: rect.width * 0.068,
    color: mainColor,
    life: 1,
    decay: 0.042 * speed,
    shape: 'ring',
  });

  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
    const pSpd = 1.6 + Math.random() * 3.4 + (waveIndex - 1) * 0.4;
    fxParticles.push({
      x: cx,
      y: cy,
      vx: Math.cos(angle) * pSpd,
      vy: Math.sin(angle) * pSpd,
      gravity: 0.05,
      rot: Math.random() * Math.PI,
      vrot: (Math.random() - 0.5) * 0.2,
      size: 5 + Math.random() * 5,
      color: palette[i % palette.length],
      life: 1,
      decay: (0.024 + Math.random() * 0.016) * speed,
      shape: 'star',
    });
  }
  ensureFxLoop();
}

function ensureCeleLoop() {
  if (celeRaf) return;
  const tick = () => {
    if (!celeCtx || !dom.celeCanvas) {
      celeRaf = null;
      return;
    }
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    celeCtx.clearRect(0, 0, w, h);

    const alive = [];
    for (const p of celeParticles) {
      p.life -= p.decay;
      if (p.life <= 0) continue;
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.992;
      p.vy += p.gravity;
      p.rot += p.vrot;

      celeCtx.save();
      celeCtx.globalAlpha = Math.max(0, Math.min(1, p.life));
      celeCtx.translate(p.x, p.y);
      celeCtx.rotate(p.rot);
      celeCtx.fillStyle = p.color;

      if (p.shape === 'confetti') {
        celeCtx.fillRect(-p.size * 0.7, -p.size * 0.4, p.size * 1.4, p.size * 0.8);
      } else {
        const s = p.size * (0.65 + 0.35 * Math.min(1, p.life));
        celeCtx.beginPath();
        celeCtx.moveTo(0, -s);
        celeCtx.lineTo(s * 0.42, -s * 0.42);
        celeCtx.lineTo(s, 0);
        celeCtx.lineTo(s * 0.42, s * 0.42);
        celeCtx.lineTo(0, s);
        celeCtx.lineTo(-s * 0.42, s * 0.42);
        celeCtx.lineTo(-s, 0);
        celeCtx.lineTo(-s * 0.42, -s * 0.42);
        celeCtx.closePath();
        celeCtx.fill();
      }
      celeCtx.restore();
      alive.push(p);
    }
    celeParticles = alive;

    if (celeParticles.length > 0) {
      celeRaf = requestAnimationFrame(tick);
    } else {
      celeRaf = null;
    }
  };
  celeRaf = requestAnimationFrame(tick);
}

function spawnConfetti() {
  const w = window.innerWidth || 800;
  const h = window.innerHeight || 600;
  const colors = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#ff924c', '#c77dff', '#ffffff'];

  // 1. 顶部全屏漫天彩带雨
  for (let i = 0; i < 120; i++) {
    celeParticles.push({
      x: Math.random() * w,
      y: -20 - Math.random() * 140,
      vx: (Math.random() - 0.5) * 3.8,
      vy: 2.2 + Math.random() * 4.2,
      gravity: 0.055,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.24,
      size: 6 + Math.random() * 6.5,
      color: colors[i % colors.length],
      life: 1.55 + Math.random() * 0.65,
      decay: 0.0065 + Math.random() * 0.004,
      shape: i % 4 === 0 ? 'star' : 'confetti',
    });
  }

  // 2. 左右两侧礼花炮齐射
  for (const side of [0, 1]) {
    const ox = side === 0 ? w * 0.14 : w * 0.86;
    const oy = h * 0.72;
    for (let i = 0; i < 42; i++) {
      const baseAngle = side === 0 ? -Math.PI * 0.34 : -Math.PI * 0.66;
      const angle = baseAngle + (Math.random() - 0.5) * 0.65;
      const spd = 6.5 + Math.random() * 8.5;
      celeParticles.push({
        x: ox,
        y: oy,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        gravity: 0.16,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.28,
        size: 6.5 + Math.random() * 6,
        color: colors[i % colors.length],
        life: 1.4 + Math.random() * 0.4,
        decay: 0.0085 + Math.random() * 0.005,
        shape: i % 2 === 0 ? 'confetti' : 'star',
      });
    }
  }
  ensureCeleLoop();
}

// ==================== SVG 棋盘与棋子渲染 ====================

function buildBoardStatic() {
  const svg = dom.boardSvg;
  svg.innerHTML = '';

  // 1. 强化四色温润玉瓷/曜石渐变 + 底部反光
  const defs = svgEl('defs');
  defs.innerHTML = `
    <radialGradient id="grad-p1" cx="32%" cy="26%" r="76%">
      <stop offset="0%" stop-color="var(--p1-light)" />
      <stop offset="38%" stop-color="var(--p1-main)" />
      <stop offset="82%" stop-color="var(--p1-dark)" />
      <stop offset="100%" stop-color="var(--p1-bounce)" />
    </radialGradient>
    <radialGradient id="grad-p2" cx="32%" cy="26%" r="76%">
      <stop offset="0%" stop-color="var(--p2-light)" />
      <stop offset="38%" stop-color="var(--p2-main)" />
      <stop offset="82%" stop-color="var(--p2-dark)" />
      <stop offset="100%" stop-color="var(--p2-bounce)" />
    </radialGradient>
    <linearGradient id="sheen-grad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.52" />
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
    </linearGradient>
    <radialGradient id="bevel-shadow" cx="50%" cy="50%" r="50%">
      <stop offset="68%" stop-color="#000000" stop-opacity="0" />
      <stop offset="100%" stop-color="#000000" stop-opacity="0.22" />
    </radialGradient>
  `;
  svg.appendChild(defs);

  // 1. 棋盘线条层
  const linesLayer = svgEl('g', { id: 'layer-lines' });
  for (const edge of EDGES) {
    const a = nodeXY(edge.from[0], edge.from[1]);
    const b = nodeXY(edge.to[0], edge.to[1]);
    linesLayer.appendChild(svgEl('line', {
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      class: edge.type === 'orthogonal' ? 'board-edge-ortho' : 'board-edge-diag',
    }));
  }
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const { x, y } = nodeXY(r, c);
      linesLayer.appendChild(svgEl('circle', { cx: x, cy: y, r: 9.5, class: 'board-node-ring' }));
      linesLayer.appendChild(svgEl('circle', { cx: x, cy: y, r: 4.5, class: 'board-node-dot' }));
    }
  }
  svg.appendChild(linesLayer);

  // 2. 落点提示 / 预判弧线 / 棋子 / 能量弧线 / 飘字特效 / 触控热区层
  dom.movesLayer = svgEl('g', { id: 'layer-moves' });
  dom.previewArcsLayer = svgEl('g', { id: 'layer-preview-arcs' });
  dom.piecesLayer = svgEl('g', { id: 'layer-pieces' });
  dom.fxArcsLayer = svgEl('g', { id: 'layer-fx-arcs' });
  dom.popupsLayer = svgEl('g', { id: 'layer-popups' });
  dom.hitLayer = svgEl('g', { id: 'layer-hit' });

  svg.appendChild(dom.movesLayer);
  svg.appendChild(dom.previewArcsLayer);
  svg.appendChild(dom.piecesLayer);
  svg.appendChild(dom.fxArcsLayer);
  svg.appendChild(dom.popupsLayer);
  svg.appendChild(dom.hitLayer);

  // 放大触控热区（r = 44）
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const { x, y } = nodeXY(r, c);
      const hit = svgEl('circle', {
        cx: x,
        cy: y,
        r: 44,
        class: 'cell-hitbox',
        'data-r': r,
        'data-c': c,
      });
      hit.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        sound.unlock();
        handleCellTap(r, c);
      });
      hit.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'mouse') handleCellHover(r, c);
      });
      hit.addEventListener('pointerleave', (e) => {
        if (e.pointerType === 'mouse') handleCellHover(null, null);
      });
      dom.hitLayer.appendChild(hit);
    }
  }
}

function createFaceMarkup(pid, mood = 'normal') {
  const stroke = pid === P1 ? 'var(--p1-face)' : 'var(--p2-face)';
  const blush = pid === P1 ? 'var(--p1-blush)' : 'var(--p2-blush)';
  if (mood === 'panic') {
    return `
      <g class="piece-face" stroke="${stroke}" stroke-width="2.5" stroke-linecap="round" fill="none">
        <path d="M-15 -8 L-7 -2 M-7 -8 L-15 -2" />
        <path d="M7 -8 L15 -2 M15 -8 L7 -2" />
        <path d="M-9 10 Q-4.5 6 0 10 Q4.5 14 9 10" />
        <path d="M19 -15 C24 -8, 24 -2, 19 -2 C14 -2, 14 -8, 19 -15 Z" fill="#68d8ff" stroke="#1b7fb5" stroke-width="1" />
      </g>
    `;
  }
  if (mood === 'happy') {
    return `
      <g class="piece-face" stroke="${stroke}" stroke-width="2.6" stroke-linecap="round" fill="none">
        <ellipse cx="-16.5" cy="4" rx="5.2" ry="3.2" fill="${blush}" opacity="0.38" stroke="none" />
        <ellipse cx="16.5" cy="4" rx="5.2" ry="3.2" fill="${blush}" opacity="0.38" stroke="none" />
        <path d="M-14.5 -3.5 Q-10 -11 -5.5 -3.5" />
        <path d="M5.5 -3.5 Q10 -11 14.5 -3.5" />
        <path d="M-9 7 Q0 16.5 9 7" />
        <path d="M18 -13 L19.6 -9.6 L23 -8 L19.6 -6.4 L18 -3 L16.4 -6.4 L13 -8 L16.4 -9.6 Z" fill="#fff3a1" stroke="none" />
      </g>
    `;
  }
  if (mood === 'dizzy') {
    return `
      <g class="piece-face" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" fill="none">
        <circle cx="-10" cy="-4" r="4.8" />
        <circle cx="10" cy="-4" r="4.8" />
        <circle cx="-10" cy="-4" r="1.4" fill="${stroke}" stroke="none" />
        <circle cx="10" cy="-4" r="1.4" fill="${stroke}" stroke="none" />
        <path d="M-9 10 Q-4 5 0 10 Q4 15 9 10" />
      </g>
    `;
  }
  if (mood === 'blink') {
    return `
      <g class="piece-face" stroke="${stroke}" stroke-width="2.6" stroke-linecap="round" fill="none">
        <ellipse cx="-16" cy="4" rx="4.8" ry="2.8" fill="${blush}" opacity="0.32" stroke="none" />
        <ellipse cx="16" cy="4" rx="4.8" ry="2.8" fill="${blush}" opacity="0.32" stroke="none" />
        <path d="M-14.5 -4 Q-10 -1.5 -5.5 -4" />
        <path d="M5.5 -4 Q10 -1.5 14.5 -4" />
        <path d="M-7.5 8 Q0 13 7.5 8" />
      </g>
    `;
  }
  // normal：温润柔和、耐看治愈的表情
  return `
    <g class="piece-face" stroke="${stroke}" stroke-width="2.3" stroke-linecap="round" fill="${stroke}">
      <ellipse cx="-16" cy="4.2" rx="4.8" ry="2.8" fill="${blush}" opacity="0.34" stroke="none" />
      <ellipse cx="16" cy="4.2" rx="4.8" ry="2.8" fill="${blush}" opacity="0.34" stroke="none" />
      <ellipse cx="-10" cy="-4" rx="3.4" ry="4" stroke="none" />
      <ellipse cx="10" cy="-4" rx="3.4" ry="4" stroke="none" />
      <circle cx="-11.1" cy="-5.6" r="1.35" fill="#ffffff" stroke="none" opacity="0.95" />
      <circle cx="8.9" cy="-5.6" r="1.35" fill="#ffffff" stroke="none" opacity="0.95" />
      <circle cx="-9" cy="-2.4" r="0.65" fill="#ffffff" stroke="none" opacity="0.65" />
      <circle cx="11" cy="-2.4" r="0.65" fill="#ffffff" stroke="none" opacity="0.65" />
      <path d="M-7 8.2 Q0 13.8 7 8.2" fill="none" />
    </g>
  `;
}

function createMinimalEmblem(pid) {
  const rimColor = pid === P1 ? 'var(--p1-rim)' : 'var(--p2-rim)';
  if (pid === P1) {
    // 简约雅致双弧莲纹圆章（黑白灰度亦可一眼分辨）
    return `
      <g opacity="0.46" fill="none" stroke="${rimColor}" stroke-width="1.6">
        <circle cx="0" cy="0" r="${PIECE_R - 14}" />
        <circle cx="0" cy="0" r="4.5" fill="${rimColor}" stroke="none" />
      </g>
    `;
  }
  return `
    <g opacity="0.48" fill="none" stroke="${rimColor}" stroke-width="1.6">
      <circle cx="0" cy="0" r="${PIECE_R - 11}" />
      <circle cx="0" cy="0" r="${PIECE_R - 17}" stroke-dasharray="5 3.5" />
    </g>
  `;
}

function buildPieceNode(r, c, pid, mood = 'normal') {
  const { x, y } = nodeXY(r, c);
  const g = svgEl('g', {
    class: 'piece-group',
    transform: `translate(${x}, ${y})`,
    'data-r': r,
    'data-c': c,
    'data-pid': pid,
  });

  const rimColor = pid === P1 ? 'var(--p1-rim)' : 'var(--p2-rim)';
  const strokeColor = pid === P1 ? 'var(--p1-stroke)' : 'var(--p2-stroke)';
  const grad = pid === P1 ? 'url(#grad-p1)' : 'url(#grad-p2)';

  const innerArt = state.pieceStyle === 'cute'
    ? createFaceMarkup(pid, mood)
    : createMinimalEmblem(pid);

  g.innerHTML = `
    <circle class="piece-select-ring" cx="0" cy="0" r="${PIECE_R + 7}" />
    <g class="piece-body">
      <ellipse class="piece-shadow-soft" cx="0" cy="8.5" rx="${PIECE_R + 2}" ry="${PIECE_R - 1}" />
      <ellipse class="piece-shadow" cx="0" cy="5" rx="${PIECE_R - 1}" ry="${PIECE_R - 3}" />
      <circle cx="0" cy="0" r="${PIECE_R}" fill="${grad}" stroke="${strokeColor}" stroke-width="2.4" />
      <circle cx="0" cy="0" r="${PIECE_R - 1.4}" fill="url(#bevel-shadow)" />
      <circle cx="0" cy="0" r="${PIECE_R - 5.2}" fill="none" stroke="${rimColor}" stroke-width="1.5" opacity="0.54" />
      <circle cx="0" cy="0" r="${PIECE_R - 7.8}" fill="none" stroke="${strokeColor}" stroke-width="0.9" opacity="0.22" />
      <path d="M -21 -12 A 24 20 0 0 1 16 -18 A 27 16 0 0 0 -17 -7 Z" fill="url(#sheen-grad)" />
      <ellipse cx="-14" cy="-16" rx="4.2" ry="2.2" fill="#ffffff" opacity="0.62" transform="rotate(-28 -14 -16)" />
      ${innerArt}
    </g>
  `;
  return g;
}

function renderPieces() {
  dom.piecesLayer.innerHTML = '';
  pieceElements.clear();

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const pid = state.board[r][c];
      if (pid === EMPTY) continue;
      const node = buildPieceNode(r, c, pid);
      if (state.selected && state.selected[0] === r && state.selected[1] === c) {
        node.classList.add('selected');
      }
      dom.piecesLayer.appendChild(node);
      pieceElements.set(keyRC(r, c), node);
    }
  }
}

function setPieceMood(r, c, pid, mood) {
  if (state.pieceStyle !== 'cute') return;
  const el = pieceElements.get(keyRC(r, c));
  if (!el) return;
  const body = el.querySelector('.piece-body');
  if (!body) return;
  const old = body.querySelector('.piece-face');
  if (old) old.remove();
  body.insertAdjacentHTML('beforeend', createFaceMarkup(pid, mood));
}

function renderMoveHints() {
  dom.movesLayer.innerHTML = '';
  dom.previewArcsLayer.innerHTML = '';

  // 新手向导呼吸光圈
  if (state.hintMove && !state.animating && !state.outcome) {
    const f = nodeXY(state.hintMove.from[0], state.hintMove.from[1]);
    const t = nodeXY(state.hintMove.to[0], state.hintMove.to[1]);
    dom.movesLayer.appendChild(svgEl('circle', { cx: f.x, cy: f.y, r: PIECE_R + 9, class: 'hint-ring' }));
    dom.movesLayer.appendChild(svgEl('circle', { cx: t.x, cy: t.y, r: 22, class: 'hint-ring' }));
  }

  if (!state.selected || state.animating) return;

  for (const mv of state.movePreviews) {
    const { x, y } = nodeXY(mv.to[0], mv.to[1]);
    if (mv.totalCaptured > 0) {
      dom.movesLayer.appendChild(svgEl('circle', {
        cx: x,
        cy: y,
        r: 22,
        class: 'move-capture-ring',
      }));
      dom.movesLayer.appendChild(svgEl('circle', {
        cx: x + 17,
        cy: y - 17,
        r: 12,
        class: 'preview-count-badge',
      }));
      const txt = svgEl('text', { x: x + 17, y: y - 16.5, class: 'preview-count-text' });
      txt.textContent = `+${mv.totalCaptured}`;
      dom.movesLayer.appendChild(txt);
    } else {
      dom.movesLayer.appendChild(svgEl('circle', {
        cx: x,
        cy: y,
        r: 11,
        class: 'move-dot',
      }));
    }
  }

  // 悬停预览即将产生的夹/挑/串关系
  if (state.hoverMoveKey) {
    const mv = state.movePreviews.find((m) => keyRC(m.to[0], m.to[1]) === state.hoverMoveKey);
    if (mv && mv.waves.length > 0) {
      const firstWave = mv.waves[0];
      for (const item of firstWave.items) {
        const tgt = nodeXY(item.target[0], item.target[1]);
        for (const src of item.sources) {
          const s = nodeXY(src[0], src[1]);
          dom.previewArcsLayer.appendChild(svgEl('line', {
            x1: s.x,
            y1: s.y,
            x2: tgt.x,
            y2: tgt.y,
            class: 'preview-arc',
          }));
        }
      }
    }
  }
}

function drawEnergyArcsForWave(wave) {
  dom.fxArcsLayer.innerHTML = '';
  const badgesToDraw = [];
  const drawnSources = new Set();

  for (const item of wave.items) {
    const tgt = nodeXY(item.target[0], item.target[1]);
    const label = item.types.join('·');

    // 锁定目标的旋转准星
    const reticleWrap = svgEl('g', { transform: `translate(${tgt.x}, ${tgt.y})` });
    reticleWrap.appendChild(svgEl('circle', { cx: 0, cy: 0, r: PIECE_R + 10, class: 'lock-reticle' }));
    dom.fxArcsLayer.appendChild(reticleWrap);

    for (const src of item.sources) {
      const sk = keyRC(src[0], src[1]);
      const s = nodeXY(src[0], src[1]);
      if (!drawnSources.has(sk)) {
        drawnSources.add(sk);
        const auraWrap = svgEl('g', { transform: `translate(${s.x}, ${s.y})` });
        auraWrap.appendChild(svgEl('circle', { cx: 0, cy: 0, r: PIECE_R + 5, class: 'attacker-aura' }));
        dom.fxArcsLayer.appendChild(auraWrap);
      }

      const mx = (s.x + tgt.x) / 2;
      const my = (s.y + tgt.y) / 2;
      const dx = tgt.x - s.x;
      const dy = tgt.y - s.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const cx = mx + nx * 20;
      const cy = my + ny * 20;
      const dPath = `M ${s.x} ${s.y} Q ${cx} ${cy} ${tgt.x} ${tgt.y}`;

      // 双层能量光束（外层光晕 + 内层炽白电弧）
      dom.fxArcsLayer.appendChild(svgEl('path', { d: dPath, class: 'energy-arc-outer' }));
      dom.fxArcsLayer.appendChild(svgEl('path', { d: dPath, class: 'energy-arc' }));
    }

    badgesToDraw.push({ x: tgt.x, y: tgt.y - PIECE_R - 12, label });
  }

  for (const b of badgesToDraw) {
    const bg = svgEl('rect', {
      x: b.x - (b.label.length > 1 ? 26 : 16),
      y: b.y - 14,
      width: b.label.length > 1 ? 52 : 32,
      height: 28,
      rx: 14,
      class: 'type-badge-bg',
    });
    const txt = svgEl('text', {
      x: b.x,
      y: b.y + 0.5,
      class: 'type-badge-text',
    });
    txt.textContent = b.label;
    dom.fxArcsLayer.appendChild(bg);
    dom.fxArcsLayer.appendChild(txt);
  }
}

function spawnImpactFx(r, c, labelText, mover, waveIndex = 1) {
  const { x, y } = nodeXY(r, c);
  const fxWrap = svgEl('g', { transform: `translate(${x}, ${y})` });

  // 白光冲击闪片
  const flash = svgEl('circle', { cx: 0, cy: 0, r: PIECE_R + 10, class: 'impact-flash' });
  fxWrap.appendChild(flash);

  // 飘起战斗文字（放入独立 popupsLayer，绝不被清线截断）
  const pop = svgEl('text', { x: 0, y: -12, class: 'float-popup' });
  pop.textContent = `${labelText}!`;
  fxWrap.appendChild(pop);

  const layer = dom.popupsLayer || dom.fxArcsLayer;
  layer.appendChild(fxWrap);
  const removeAfter = Math.round(720 / (state.speed || 0.65));
  setTimeout(() => {
    if (fxWrap.parentNode) fxWrap.parentNode.removeChild(fxWrap);
  }, removeAfter);

  // 双方一视同仁的高能粒子爆发（随波次递增强度）
  spawnCaptureBurst(r, c, mover, waveIndex + 1);
}

function spawnEnergyComet(fromRC, toRC, color = '#fff2a6', durationMs = 260) {
  if (!dom.fxCanvas) return;
  const rect = dom.fxCanvas.getBoundingClientRect();
  const a = nodeXY(fromRC[0], fromRC[1]);
  const b = nodeXY(toRC[0], toRC[1]);
  const sx = (a.x / 600) * rect.width;
  const sy = (a.y / 600) * rect.height;
  const tx = (b.x / 600) * rect.width;
  const ty = (b.y / 600) * rect.height;
  const steps = Math.max(8, Math.round(durationMs / 16));
  const vx = (tx - sx) / steps;
  const vy = (ty - sy) / steps;
  for (let i = 0; i < 6; i++) {
    fxParticles.push({
      x: sx + (Math.random() - 0.5) * 6,
      y: sy + (Math.random() - 0.5) * 6,
      vx: vx * (0.92 + Math.random() * 0.16),
      vy: vy * (0.92 + Math.random() * 0.16),
      gravity: 0,
      rot: Math.random() * Math.PI,
      vrot: 0.25,
      size: 6 + Math.random() * 4,
      color: i % 2 === 0 ? '#ffffff' : color,
      life: 0.95,
      decay: 0.95 / steps,
      shape: 'star',
    });
  }
  ensureFxLoop();
}

function shakeBoard(heavy = false) {
  if (!dom.boardWrapper) return;
  dom.boardWrapper.classList.remove('shake', 'shake-heavy');
  void dom.boardWrapper.offsetWidth;
  dom.boardWrapper.classList.add(heavy ? 'shake-heavy' : 'shake');
}

async function runSmoothFlip(r, c, opp, mover, token, speed) {
  const oldEl = pieceElements.get(keyRC(r, c));
  const compressMs = Math.max(90, Math.round(200 / speed));
  const expandMs = Math.max(110, Math.round(240 / speed));

  // 第一段：scaleX 1.0 → 0.02（精确中心点翻折至侧边）
  if (oldEl) {
    oldEl.classList.remove('tremble');
    setPieceMood(r, c, opp, 'dizzy');
    const body = oldEl.querySelector('.piece-body');
    if (body) {
      await new Promise((resolve) => {
        const start = performance.now();
        const step = (now) => {
          if (token !== state.animToken) { resolve(false); return; }
          const t = Math.max(0, Math.min(1, (now - start) / compressMs));
          const ease = t * t;
          const sx = Math.max(0.02, 1 - ease * 0.98);
          const sy = 1 + ease * 0.16;
          body.setAttribute('transform', `scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`);
          if (t < 1) requestAnimationFrame(step);
          else resolve(true);
        };
        requestAnimationFrame(step);
      });
      if (token !== state.animToken) return false;
    }
  }

  // 精确中点切换为新阵营棋子（开心/闪眼表情）
  state.board[r][c] = mover;
  const newEl = buildPieceNode(r, c, mover, 'happy');
  const newBody = newEl.querySelector('.piece-body');
  if (newBody) newBody.setAttribute('transform', 'scale(0.02, 1.16)');
  if (oldEl && oldEl.parentNode) {
    oldEl.parentNode.replaceChild(newEl, oldEl);
  } else {
    dom.piecesLayer.appendChild(newEl);
  }
  pieceElements.set(keyRC(r, c), newEl);
  updateHUD();

  // 第二段：scaleX 0.02 → 1.14 → 1.0 弹性展开
  if (newBody) {
    await new Promise((resolve) => {
      const start = performance.now();
      const step = (now) => {
        if (token !== state.animToken) { resolve(false); return; }
        const t = Math.max(0, Math.min(1, (now - start) / expandMs));
        // 轻微过冲回弹曲线
        const sx = t < 0.65
          ? 0.02 + (t / 0.65) * 1.14
          : 1.16 - ((t - 0.65) / 0.35) * 0.16;
        const sy = t < 0.65
          ? 1.16 - (t / 0.65) * 0.22
          : 0.94 + ((t - 0.65) / 0.35) * 0.06;
        newBody.setAttribute('transform', `scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`);
        if (t < 1) requestAnimationFrame(step);
        else {
          newBody.removeAttribute('transform');
          resolve(true);
        }
      };
      requestAnimationFrame(step);
    });
  }

  return token === state.animToken;
}

function triggerCallout(text, waveNumber = 2) {
  if (!dom.chainCallout) return;
  const speed = state.speed || 0.65;
  dom.chainCallout.textContent = text;
  dom.chainCallout.classList.remove('show', 'level-3');
  if (waveNumber >= 3) dom.chainCallout.classList.add('level-3');
  void dom.chainCallout.offsetWidth;
  dom.chainCallout.classList.add('show');
  if (calloutTimer) clearTimeout(calloutTimer);
  calloutTimer = setTimeout(() => {
    dom.chainCallout.classList.remove('show', 'level-3');
  }, Math.round(980 / speed));

  if (dom.comboVignette) {
    dom.comboVignette.classList.remove('pulse-w2', 'pulse-w3');
    void dom.comboVignette.offsetWidth;
    dom.comboVignette.classList.add(waveNumber >= 3 ? 'pulse-w3' : 'pulse-w2');
  }
}

function spawnChainRipple(triggers, mover, waveIndex = 2) {
  if (!dom.fxCanvas) return;
  const speed = state.speed || 0.65;
  const rect = dom.fxCanvas.getBoundingClientRect();
  const mainColor = (PALETTE_META[state.palette] || PALETTE_META.classic).particle[mover];
  const count = Math.min(waveIndex, 4);
  for (const [tr, tc] of triggers) {
    const pt = nodeXY(tr, tc);
    const cx = (pt.x / 600) * rect.width;
    const cy = (pt.y / 600) * rect.height;
    for (let rIdx = 0; rIdx < count; rIdx++) {
      fxParticles.push({
        x: cx,
        y: cy,
        vx: 0,
        vy: 0,
        gravity: 0,
        rot: 0,
        vrot: 0,
        size: rect.width * (0.08 + rIdx * 0.045),
        color: rIdx % 2 === 0 ? '#ffe566' : mainColor,
        life: 1,
        decay: (0.022 + rIdx * 0.004) * speed,
        shape: 'ring',
      });
    }
    for (let s = 0; s < 10 + waveIndex * 4; s++) {
      const angle = (Math.PI * 2 * s) / (10 + waveIndex * 4) + Math.random() * 0.3;
      const spd = 2 + Math.random() * 3.8;
      fxParticles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        gravity: 0.03,
        rot: Math.random() * Math.PI,
        vrot: 0.16,
        size: 5 + Math.random() * 4.5,
        color: s % 2 === 0 ? '#fff6bd' : mainColor,
        life: 1.05,
        decay: (0.018 + Math.random() * 0.01) * speed,
        shape: 'star',
      });
    }
  }
  ensureFxLoop();
}

function spawnLandingPulse(r, c, mover) {
  if (!dom.fxCanvas) return;
  const speed = state.speed || 0.65;
  const rect = dom.fxCanvas.getBoundingClientRect();
  const pt = nodeXY(r, c);
  const cx = (pt.x / 600) * rect.width;
  const cy = (pt.y / 600) * rect.height;
  const mainColor = (PALETTE_META[state.palette] || PALETTE_META.classic).particle[mover];
  fxParticles.push({
    x: cx,
    y: cy,
    vx: 0,
    vy: 0,
    gravity: 0,
    rot: 0,
    vrot: 0,
    size: rect.width * 0.06,
    color: mainColor,
    life: 0.9,
    decay: 0.04 * speed,
    shape: 'ring',
  });
  ensureFxLoop();
}

function triggerJoyHops(mover) {
  for (const [, el] of pieceElements.entries()) {
    if (Number(el.getAttribute('data-pid')) === mover) {
      el.classList.remove('hop');
      void el.offsetWidth;
      el.classList.add('hop');
      const r = Number(el.getAttribute('data-r'));
      const c = Number(el.getAttribute('data-c'));
      setPieceMood(r, c, mover, 'happy');
    }
  }
}

function spawnMiniSparkles(count = 26) {
  if (!dom.fxCanvas) return;
  const speed = state.speed || 0.65;
  const rect = dom.fxCanvas.getBoundingClientRect();
  const colors = ['#ffe066', '#ff9f43', '#ff6b6b', '#54b4ff', '#ffffff'];
  for (let i = 0; i < count; i++) {
    fxParticles.push({
      x: Math.random() * rect.width,
      y: rect.height * (0.15 + Math.random() * 0.45),
      vx: (Math.random() - 0.5) * 3.8,
      vy: -1.5 - Math.random() * 2.5,
      gravity: 0.06,
      rot: Math.random() * Math.PI,
      vrot: 0.2,
      size: 5 + Math.random() * 5,
      color: colors[i % colors.length],
      life: 1.1,
      decay: (0.015 + Math.random() * 0.008) * speed,
      shape: i % 3 === 0 ? 'confetti' : 'star',
    });
  }
  ensureFxLoop();
}

function buildJoyPraise(mover, result, prevCounts, nextCounts) {
  const actor = playerName(mover);
  const totalWaves = result.waves.length;
  const caps = result.totalCaptured;
  const wasBehind = prevCounts[mover] < prevCounts[3 - mover];
  const nowLeadingOrTied = nextCounts[mover] >= nextCounts[3 - mover];

  if (wasBehind && nowLeadingOrTied && caps >= 2) {
    return { text: `💫 ${actor}绝地反击！一举转化 ${caps} 枚扭转局势！`, tier: 2 };
  }
  if (totalWaves >= 3) {
    return { text: `🔥 惊艳全场的 ${totalWaves} 波超级连环！${actor}狂收 ${caps} 枚！`, tier: 2 };
  }
  if (totalWaves === 2) {
    return { text: `🎉 太精彩了！${actor}触发 2 波连环，共转化 ${caps} 枚！`, tier: 2 };
  }
  const allTypes = new Set(result.waves.flatMap((w) => w.items.flatMap((it) => it.types)));
  if (allTypes.has('串')) {
    return { text: `🍢 满堂彩！${actor}一串横扫 ${caps} 枚！`, tier: 2 };
  }
  if (caps >= 2) {
    return { text: `✨ 妙手连击！${actor}一招同时拿下 ${caps} 枚！`, tier: 1 };
  }
  if (allTypes.has('挑')) {
    return { text: `⚡ 灵巧一挑！${actor}漂亮得分！`, tier: 1 };
  }
  return { text: `🥢 精准夹击！${actor}稳稳吃子！`, tier: 1 };
}

function spawnSlideSparkle(svgX, svgY, mover) {
  if (!dom.fxCanvas) return;
  const speed = state.speed || 0.65;
  const rect = dom.fxCanvas.getBoundingClientRect();
  const cx = (svgX / 600) * rect.width;
  const cy = (svgY / 600) * rect.height;
  const mainColor = (PALETTE_META[state.palette] || PALETTE_META.classic).particle[mover];
  fxParticles.push({
    x: cx + (Math.random() - 0.5) * 10,
    y: cy + (Math.random() - 0.5) * 10,
    vx: (Math.random() - 0.5) * 0.7,
    vy: (Math.random() - 0.5) * 0.7,
    gravity: 0,
    rot: Math.random() * Math.PI,
    vrot: 0.15,
    size: 4 + Math.random() * 4,
    color: Math.random() < 0.5 ? '#fff8cc' : mainColor,
    life: 0.9,
    decay: 0.045 * speed,
    shape: 'star',
  });
  ensureFxLoop();
}

// ==================== 四阶段慢动作逐波递增炫酷演出（双方平等） ====================

async function animateMoveAndWaves(result, token) {
  const speed = state.speed || 0.65;
  const mover = result.mover;
  const opp = 3 - mover;
  const actor = playerName(mover);
  const [fr, fc] = result.from;
  const [tr, tc] = result.to;

  // 阶段 1：沿真实路径滑行（380~590ms ÷ speed，带闪烁星光尾迹）
  const distSteps = Math.max(1, Math.max(Math.abs(tr - fr), Math.abs(tc - fc)));
  const slideBase = Math.min(590, 380 + (distSteps - 1) * 70);
  const slideMs = Math.round(slideBase / speed);

  const pieceEl = pieceElements.get(keyRC(fr, fc));
  const startPt = nodeXY(fr, fc);
  const endPt = nodeXY(tr, tc);

  // 滑行路径柔和轨迹光带
  let trailLine = null;
  if (dom.fxArcsLayer) {
    trailLine = svgEl('line', {
      x1: startPt.x,
      y1: startPt.y,
      x2: startPt.x,
      y2: startPt.y,
      class: 'preview-arc',
    });
    dom.fxArcsLayer.appendChild(trailLine);
  }

  sound.playSlide();
  if (pieceEl) {
    pieceEl.classList.remove('selected');
    dom.piecesLayer.appendChild(pieceEl);

    let lastSpark = 0;
    await new Promise((resolve) => {
      const startTime = performance.now();
      const step = (now) => {
        if (token !== state.animToken) {
          resolve(false);
          return;
        }
        const t = Math.max(0, Math.min(1, (now - startTime) / slideMs));
        const ease = 1 - Math.pow(1 - t, 3);
        const x = startPt.x + (endPt.x - startPt.x) * ease;
        const y = startPt.y + (endPt.y - startPt.y) * ease;
        pieceEl.setAttribute('transform', `translate(${x}, ${y})`);
        if (trailLine) {
          trailLine.setAttribute('x2', x);
          trailLine.setAttribute('y2', y);
        }
        if (now - lastSpark >= 24) {
          lastSpark = now;
          spawnSlideSparkle(x, y, mover);
        }
        if (t < 1) {
          requestAnimationFrame(step);
        } else {
          resolve(true);
        }
      };
      requestAnimationFrame(step);
    });
    if (trailLine && trailLine.parentNode) trailLine.parentNode.removeChild(trailLine);
    if (token !== state.animToken) return false;

    pieceElements.delete(keyRC(fr, fc));
    pieceEl.setAttribute('data-r', tr);
    pieceEl.setAttribute('data-c', tc);
    pieceEl.classList.add('placed');
    pieceElements.set(keyRC(tr, tc), pieceEl);
  }

  sound.playPlace();
  spawnLandingPulse(tr, tc, mover);
  const prevCounts = countPieces(state.board);
  state.board = cloneBoard(result.movedBoard);

  // 无吃子：保留 150ms ÷ speed 落地弹跳与星光余韵，不显得瞬间跳转
  if (result.waves.length === 0) {
    return sleepToken(150 / speed, token);
  }

  // 落子后留出明显缓冲呼吸感，让玩家看清棋子落定位置
  const okAfterLand = await sleepToken(220 / speed, token);
  if (!okAfterLand) return false;

  // 多波次吃子连环演出：双方完全一致，严格一波一波分开，且每一波兴奋度与情绪递进！
  const totalWaves = result.waves.length;
  if (totalWaves >= 2 && dom.boardWrapper) {
    dom.boardWrapper.classList.add('chain-active');
  }

  try {
    for (let wIdx = 0; wIdx < totalWaves; wIdx++) {
      if (token !== state.animToken) return false;
      const wave = result.waves[wIdx];
      const waveNum = wIdx + 1;

      // 阶段 0（第 2 波起）：连动之间的蓄力缓冲与激动宣言！绝不一步带过
      if (wIdx > 0) {
        dom.fxArcsLayer.innerHTML = '';
        dom.statusBanner.textContent = `🔥 ${actor} 触发第 ${waveNum} 波连环蓄力中…`;

        // 短暂定格展示上一波翻色结果
        const okSettle = await sleepToken(280 / speed, token);
        if (!okSettle) return false;

        const label = waveNum === 2
          ? '连环 ×2!'
          : waveNum === 3
            ? '超级连环 ×3!'
            : `无双连环 ×${waveNum}!`;
        shakeBoard(true);
        triggerCallout(label, waveNum);
        spawnChainRipple(wave.triggers, mover, waveNum);
        if (waveNum >= 3) spawnMiniSparkles(28);
        sound.playChain(waveNum);

        // 递进蓄力停顿（与 --anim-scale 同步）
        const waitMs = Math.min(1260, 880 + (waveNum - 2) * 150) / speed;
        const okPause = await sleepToken(waitMs, token);
        if (!okPause) return false;
      } else if (totalWaves > 1) {
        dom.statusBanner.textContent = `⚡ ${actor} 第 1 波命中！连锁反应蓄势中…`;
      } else {
        dom.statusBanner.textContent = `✨ ${actor} 漂亮吃子！`;
      }

      // 阶段 2：攻方蓄力发光 + 双层能量弧线 + 敌方惊慌颤抖准星锁定
      drawEnergyArcsForWave(wave);
      sound.playLock(waveNum);

      const charged = new Set();
      for (const item of wave.items) {
        const [cr, cc] = item.target;
        const targetEl = pieceElements.get(keyRC(cr, cc));
        if (targetEl) {
          targetEl.classList.add('tremble');
          setPieceMood(cr, cc, opp, 'panic');
        }
        for (const [sr, sc] of item.sources) {
          const sk = keyRC(sr, sc);
          if (!charged.has(sk)) {
            charged.add(sk);
            const atkEl = pieceElements.get(sk);
            if (atkEl) {
              atkEl.classList.remove('attacker-charge');
              void atkEl.offsetWidth;
              atkEl.classList.add('attacker-charge');
              setPieceMood(sr, sc, mover, 'happy');
            }
          }
          // 双方同等：波次越高彗星越多越亮
          const cometDuration = Math.round(360 / speed);
          spawnEnergyComet([sr, sc], [cr, cc], waveNum >= 2 ? '#fff48f' : '#ffe066', cometDuration);
          if (waveNum >= 2) {
            spawnEnergyComet([sr, sc], [cr, cc], '#ff9248', Math.round(460 / speed));
          }
        }
        if (item.types.includes('夹')) unlockBadge('sandwich');
        if (item.types.includes('挑')) unlockBadge('fork');
        if (item.types.includes('串')) unlockBadge('skewer');
      }
      if (wIdx >= 1) unlockBadge('chain');

      // 充裕清晰的锁敌蓄力时间（0.65× 下约 1.1 秒），看清是谁吃谁
      const lockMs = (720 + (waveNum - 1) * 140) / speed;
      const okLock = await sleepToken(lockMs, token);
      if (!okLock) return false;

      // 阶段 3：逐枚冲击闪光 + 双冲击波粒子爆发 + 丝滑两段 3D 弹性翻转（每枚分开演出）
      for (let i = 0; i < wave.items.length; i++) {
        if (token !== state.animToken) return false;
        const item = wave.items[i];
        const [cr, cc] = item.target;

        sound.playImpact(waveNum);
        shakeBoard(waveNum >= 2 || wave.items.length >= 2);
        spawnImpactFx(cr, cc, item.types.join('·'), mover, waveNum + (waveNum >= 2 ? 1 : 0));
        sound.playFlip(i, waveNum);

        // 放缓单枚翻转，让每一颗棋子的变身都清晰悦目
        const flipSpeed = speed * (waveNum >= 2 ? 0.88 : 0.92);
        const okFlip = await runSmoothFlip(cr, cc, opp, mover, token, flipSpeed);
        if (!okFlip) return false;

        // 同一波次多颗棋子之间留出清晰节奏停顿
        const gapMs = (wave.items.length > 1 ? 220 : 160) / speed;
        const okStep = await sleepToken(gapMs, token);
        if (!okStep) return false;
      }

      dom.fxArcsLayer.innerHTML = '';

      // 每波收尾缓冲：若是连环中间波，短停顿再进入下一波
      if (wIdx < totalWaves - 1) {
        const okWaveGap = await sleepToken(160 / speed, token);
        if (!okWaveGap) return false;
      }
    }

    // 开心值鼓励收官：无论吃 1 枚还是连环多枚，都有完整的欢呼、跳跃、音效与停顿欣赏！
    const nextCounts = countPieces(result.finalBoard);
    const praise = buildJoyPraise(mover, result, prevCounts, nextCounts);
    dom.statusBanner.textContent = praise.text;
    showToast(praise.text);
    sound.playPraise(praise.tier);
    triggerJoyHops(mover);
    spawnChainRipple([[tr, tc]], mover, Math.max(2, totalWaves + 1));
    if (totalWaves >= 2 || result.totalCaptured >= 2) {
      spawnMiniSparkles(26);
    }
    const lingerMs = (totalWaves >= 2 || result.totalCaptured >= 2 ? 620 : 480) / speed;
    const okAfterglow = await sleepToken(lingerMs, token);
    if (!okAfterglow) return false;
  } finally {
    if (dom.boardWrapper) dom.boardWrapper.classList.remove('chain-active');
  }

  return token === state.animToken;
}

// ==================== 回合执行与 AI 调度 ====================

async function executeMove(move) {
  if (state.animating || state.outcome) return;

  // 保存悔棋快照
  state.history.push({
    board: cloneBoard(state.board),
    turn: state.turn,
    pliesNoCapture: state.pliesNoCapture,
    minPiecesThisGame: { ...state.minPiecesThisGame },
  });

  state.selected = null;
  state.movePreviews = [];
  state.hoverMoveKey = null;
  state.hintMove = null;
  renderMoveHints();

  const mover = state.turn;
  const result = applyMove(state.board, move, mover, GAME_CONFIG);
  const nextTurn = 3 - mover;
  const nextPlies = result.totalCaptured > 0 ? 0 : state.pliesNoCapture + 1;

  state.pendingCommitBoard = result.finalBoard;
  state.pendingCommitTurn = nextTurn;
  state.pendingCommitPlies = nextPlies;
  state.animating = true;
  state.animatingHasCapture = result.totalCaptured > 0;
  state.animatingMover = mover;
  state.aiThinking = false;
  const token = ++state.animToken;
  updateHUD();

  const finished = await animateMoveAndWaves(result, token);
  if (!finished) return;

  // 提交最终状态
  state.board = result.finalBoard;
  state.turn = nextTurn;
  state.pliesNoCapture = nextPlies;
  state.pendingCommitBoard = null;
  state.pendingCommitTurn = null;
  state.pendingCommitPlies = null;
  state.animating = false;
  state.animatingHasCapture = false;

  await finishTurnFromState(token, { justCaptured: result.totalCaptured > 0 });
}

async function finishTurnFromState(token = state.animToken, { justCaptured = false } = {}) {
  updateMinCounts();
  state.outcome = getGameOutcome(state.board, state.turn, state.pliesNoCapture, GAME_CONFIG);

  renderPieces();
  renderMoveHints();
  updateHUD();

  if (state.outcome) {
    await handleGameOver(state.outcome, token);
    return;
  }

  const speed = state.speed || 0.65;
  const delay = Math.round((justCaptured ? 480 : 210) / speed);
  maybeTriggerAI(delay);
}

function maybeTriggerAI(thinkDelayMs = 280) {
  if (state.outcome || state.animating) return;
  if (state.mode !== 'ai') return;
  if (state.turn === state.humanPlayer) return;

  state.aiThinking = true;
  const token = ++state.animToken;
  updateHUD();

  // 预留一帧让 UI 绘制“思考中”提示（并在吃子后给人类留出充足欣赏时间）
  requestAnimationFrame(() => {
    setTimeout(() => {
      if (token !== state.animToken) return;
      const move = chooseAIMove(state.board, state.turn, state.level);
      state.aiThinking = false;
      if (token !== state.animToken) return;
      if (!move) {
        state.outcome = getGameOutcome(state.board, state.turn, state.pliesNoCapture, GAME_CONFIG);
        updateHUD();
        if (state.outcome) handleGameOver(state.outcome, token);
        return;
      }
      executeMove(move);
    }, thinkDelayMs);
  });
}

async function handleGameOver(outcome, token = state.animToken) {
  const modalCard = document.querySelector('#modal-result .modal-card');
  if (modalCard) modalCard.classList.remove('win-card');

  if (outcome.winner === P1 || outcome.winner === P2) {
    const loser = 3 - outcome.winner;
    if (state.minPiecesThisGame[outcome.winner] <= 3) {
      unlockBadge('comeback');
    }

    const isHumanLoss = state.mode === 'ai' && outcome.winner !== state.humanPlayer;
    const winLabel = outcome.reason === 'blocked'
      ? '绝杀困毙!'
      : outcome.reason === 'score_limit'
        ? '点数制胜!'
        : '全盘制霸!';

    if (dom.boardWrapper) dom.boardWrapper.classList.add('chain-active');
    triggerJoyHops(outcome.winner);

    // 若为困毙绝杀，高亮被困死的敌方棋子（惊慌颤抖 + 红色锁定准星），一目了然！
    if (outcome.reason === 'blocked' && dom.fxArcsLayer) {
      dom.fxArcsLayer.innerHTML = '';
      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          if (state.board[r][c] === loser) {
            const el = pieceElements.get(keyRC(r, c));
            if (el) el.classList.add('tremble');
            setPieceMood(r, c, loser, 'panic');
            const pt = nodeXY(r, c);
            const wrap = svgEl('g', { transform: `translate(${pt.x}, ${pt.y})` });
            wrap.appendChild(svgEl('circle', { cx: 0, cy: 0, r: PIECE_R + 10, class: 'lock-reticle' }));
            dom.fxArcsLayer.appendChild(wrap);
          }
        }
      }
    }

    if (isHumanLoss) {
      sound.playDraw();
      triggerCallout(`${playerName(outcome.winner)}胜出`, 2);
      showToast(`🌱 ${playerName(outcome.winner)}险胜！差一点点就能翻盘啦，再来一局！`);
      const okLossWait = await sleepToken(950, token);
      if (dom.boardWrapper) dom.boardWrapper.classList.remove('chain-active');
      if (dom.fxArcsLayer) dom.fxArcsLayer.innerHTML = '';
      if (!okLossWait || !state.outcome) return;
    } else {
      if (modalCard) modalCard.classList.add('win-card');
      sound.playWin();
      shakeBoard(true);
      triggerCallout(winLabel, 3);
      spawnConfetti();
      const winners = [];
      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          if (state.board[r][c] === outcome.winner) winners.push([r, c]);
        }
      }
      if (winners.length > 0) {
        spawnChainRipple(winners.slice(0, 4), outcome.winner, 3);
      }
      const winToast = state.mode === 'ai'
        ? `🍎 小苹果太棒了！课间大捷，击败电脑！`
        : `🏆 太棒了！${playerName(outcome.winner)}大获全胜！`;
      dom.statusBanner.textContent = winToast;
      showToast(winToast);

      const celeScale = 1 / Math.min(1.4, Math.sqrt(state.speed || 0.65));

      // 第一段欣赏后再次全屏放礼花 + 全员跳跃欢呼！
      const okStage1 = await sleepToken(620 * celeScale, token);
      if (!okStage1 || !state.outcome) {
        if (dom.boardWrapper) dom.boardWrapper.classList.remove('chain-active');
        if (dom.fxArcsLayer) dom.fxArcsLayer.innerHTML = '';
        return;
      }
      triggerJoyHops(outcome.winner);
      spawnConfetti();
      spawnMiniSparkles(32);
      sound.playPraise(2);

      // 第二段欣赏后再稳稳弹出胜利奖杯弹窗
      const okStage2 = await sleepToken(760 * celeScale, token);
      if (dom.boardWrapper) dom.boardWrapper.classList.remove('chain-active');
      if (dom.fxArcsLayer) dom.fxArcsLayer.innerHTML = '';
      if (!okStage2 || !state.outcome) return;
      spawnConfetti();
    }
  } else {
    sound.playDraw();
    triggerCallout('旗鼓相当!', 2);
    const okDraw = await sleepToken(750, token);
    if (!okDraw || !state.outcome) return;
  }

  const emojiEl = document.getElementById('result-emoji');
  const titleEl = document.getElementById('result-title');
  const msgEl = document.getElementById('result-message');

  if (outcome.winner === 0) {
    emojiEl.textContent = '🤝';
    titleEl.textContent = '旗鼓相当，平局！';
    msgEl.textContent = '双方势均力敌，达成友好平手。再来一局试试新策略吧！';
  } else if (state.mode === 'ai' && outcome.winner !== state.humanPlayer) {
    emojiEl.textContent = '🍎';
    titleEl.textContent = `${playerName(outcome.winner)}本局险胜`;
    msgEl.textContent = '小苹果别灰心，写会儿作业放松一下，下局记住“夹、挑、串”一定能翻盘！';
  } else {
    const reasonText = outcome.reason === 'blocked'
      ? '对方已无路可走（绝杀困毙）'
      : outcome.reason === 'score_limit'
        ? '达到回合上限，按子数胜出'
        : '成功转化对方全部棋子';
    emojiEl.textContent = '🍎';
    titleEl.textContent = state.mode === 'ai'
      ? `小苹果大获全胜！`
      : `${playerName(outcome.winner)}大获全胜！`;
    msgEl.textContent = `${reasonText}！比分 ${outcome.counts[P1]} : ${outcome.counts[P2]}，课间能量满满！`;
  }

  openModal('modal-result');
}

// ==================== 玩家交互 ====================

function isHumanTurn() {
  if (state.outcome || state.animating || state.aiThinking) return false;
  if (state.mode === 'ai' && state.turn !== state.humanPlayer) return false;
  return true;
}

function handleCellTap(r, c) {
  if (!isHumanTurn()) return;
  const pid = state.board[r][c];

  // 点击己方棋子：选中并预览合法落点
  if (pid === state.turn) {
    state.hintMove = null;
    if (state.selected && state.selected[0] === r && state.selected[1] === c) {
      state.selected = null;
      state.movePreviews = [];
      state.hoverMoveKey = null;
    } else {
      state.selected = [r, c];
      state.movePreviews = previewMovesForPiece(state.board, r, c, GAME_CONFIG);
      state.hoverMoveKey = null;
      sound.playSelect();
    }
    renderPieces();
    renderMoveHints();
    return;
  }

  // 点击空位：若为合法落点则执行移动
  if (state.selected && pid === EMPTY) {
    const mv = state.movePreviews.find((m) => m.to[0] === r && m.to[1] === c);
    if (mv) {
      executeMove(mv);
      return;
    }
  }
}

function handleCellHover(r, c) {
  if (!state.selected || state.animating) {
    if (state.hoverMoveKey !== null) {
      state.hoverMoveKey = null;
      dom.previewArcsLayer.innerHTML = '';
    }
    return;
  }
  const nextKey = r !== null ? keyRC(r, c) : null;
  if (nextKey === state.hoverMoveKey) return;
  state.hoverMoveKey = nextKey;
  renderMoveHints();
}

function handleUndo() {
  if (state.history.length === 0) return;
  cancelAsync({ commitPending: false });

  // 人机模式下优先退回人类回合
  let target = state.history.pop();
  if (state.mode === 'ai' && state.history.length > 0 && target.turn !== state.humanPlayer) {
    target = state.history.pop();
  }

  state.board = cloneBoard(target.board);
  state.turn = target.turn;
  state.pliesNoCapture = target.pliesNoCapture;
  state.minPiecesThisGame = { ...target.minPiecesThisGame };
  state.selected = null;
  state.movePreviews = [];
  state.hoverMoveKey = null;
  state.hintMove = null;
  state.outcome = null;
  closeModal('modal-result');

  renderPieces();
  renderMoveHints();
  updateHUD();
  sound.playUndo();
  showToast('已悔棋');
}

function handleRestart() {
  cancelAsync({ commitPending: false });
  state.board = createInitialBoard();
  state.turn = P1;
  state.pliesNoCapture = 0;
  state.history = [];
  state.selected = null;
  state.movePreviews = [];
  state.hoverMoveKey = null;
  state.hintMove = null;
  state.outcome = null;
  state.minPiecesThisGame = { [P1]: 5, [P2]: 5 };
  closeModal('modal-result');

  renderPieces();
  renderMoveHints();
  updateHUD();
  sound.playStart();
  maybeTriggerAI();
}

function handleHint() {
  if (!isHumanTurn()) return;
  const best = chooseAIMove(state.board, state.turn, 'medium');
  if (!best) return;
  state.hintMove = best;
  state.selected = best.from;
  state.movePreviews = previewMovesForPiece(state.board, best.from[0], best.from[1], GAME_CONFIG);
  state.hoverMoveKey = keyRC(best.to[0], best.to[1]);
  sound.playSelect();
  renderPieces();
  renderMoveHints();
  showToast('绿色光圈是最推荐的走法！');
}

// ==================== UI 同步与装扮切换 ====================

function applyVisualAttrs() {
  const root = document.documentElement;
  root.setAttribute('data-board', state.boardTheme);
  root.setAttribute('data-palette', state.palette);
  root.setAttribute('data-piece-style', state.pieceStyle);
  root.style.setProperty('--anim-scale', (1 / (state.speed || 0.65)).toFixed(3));
  dom.app.classList.toggle('focus-mode', state.focusMode);
  setTimeout(resizeFxCanvas, 240);
}

function syncActiveButtons() {
  document.querySelectorAll('button[data-mode]').forEach((b) => {
    b.classList.toggle('active', b.getAttribute('data-mode') === state.mode);
  });
  document.querySelectorAll('button[data-level]').forEach((b) => {
    b.classList.toggle('active', b.getAttribute('data-level') === state.level);
  });
  document.querySelectorAll('button[data-human]').forEach((b) => {
    b.classList.toggle('active', Number(b.getAttribute('data-human')) === state.humanPlayer);
  });
  document.querySelectorAll('button[data-view]').forEach((b) => {
    b.classList.toggle('active', b.getAttribute('data-view') === state.boardView);
  });
  document.querySelectorAll('button[data-speed]').forEach((b) => {
    b.classList.toggle('active', Number(b.getAttribute('data-speed')) === state.speed);
  });
  document.querySelectorAll('button[data-palette]').forEach((b) => {
    b.classList.toggle('active', b.getAttribute('data-palette') === state.palette);
  });
  document.querySelectorAll('button[data-board]').forEach((b) => {
    b.classList.toggle('active', b.getAttribute('data-board') === state.boardTheme);
  });
  document.querySelectorAll('button[data-piece-style]').forEach((b) => {
    b.classList.toggle('active', b.getAttribute('data-piece-style') === state.pieceStyle);
  });

  const aiOpts = document.getElementById('ai-options');
  if (aiOpts) aiOpts.style.display = state.mode === 'ai' ? '' : 'none';
  if (dom.btnFlip) dom.btnFlip.classList.toggle('active', isViewFlipped());
  if (dom.btnFocus) dom.btnFocus.classList.toggle('active', state.focusMode);
  if (dom.btnMute) dom.btnMute.textContent = sound.isMuted() ? '🔇' : '🔊';
}

function renderBadges() {
  const html = BADGE_DEFS.map((b) => {
    const unlocked = Boolean(state.badges[b.id]);
    return `<div class="badge-item ${unlocked ? 'unlocked' : ''}" title="${b.name}">
      <span class="badge-icon">${b.icon}</span>
      <span>${b.name}</span>
    </div>`;
  }).join('');
  if (dom.badgeGrid) dom.badgeGrid.innerHTML = html;
  if (dom.badgeGridModal) dom.badgeGridModal.innerHTML = html;
  const count = BADGE_DEFS.filter((b) => state.badges[b.id]).length;
  if (dom.badgeCountLabel) dom.badgeCountLabel.textContent = `${count} / ${BADGE_DEFS.length}`;
}

function renderSeatTags() {
  if (!dom.seatTop || !dom.seatBottom) return;
  const flipped = isViewFlipped();
  const topPid = flipped ? P1 : P2;
  const bottomPid = flipped ? P2 : P1;

  const formatSeat = (pid) => {
    const order = pid === P1 ? '先手' : '后手';
    const color = playerName(pid);
    const swatch = `<span class="seat-swatch p${pid}"></span>`;
    if (state.mode === 'ai') {
      const isHuman = pid === state.humanPlayer;
      const role = isHuman ? '🧑 我方' : '🤖 电脑';
      return `${swatch}<span>${role} · ${color}（${order}）</span>`;
    }
    return `${swatch}<span>${color}（${order}）</span>`;
  };

  dom.seatTop.innerHTML = formatSeat(topPid);
  dom.seatBottom.innerHTML = formatSeat(bottomPid);

  dom.seatTop.classList.toggle('is-human', state.mode === 'ai' && topPid === state.humanPlayer);
  dom.seatBottom.classList.toggle('is-human', state.mode === 'ai' && bottomPid === state.humanPlayer);
  dom.seatTop.classList.toggle('active-turn', !state.outcome && state.turn === topPid);
  dom.seatBottom.classList.toggle('active-turn', !state.outcome && state.turn === bottomPid);
}

function updateHUD() {
  const counts = countPieces(state.board);
  dom.nameP1.textContent = playerName(P1);
  dom.nameP2.textContent = playerName(P2);
  if (dom.roleP1) {
    dom.roleP1.textContent = state.mode === 'ai' ? (state.humanPlayer === P1 ? '🧑 我' : '🤖 机') : '';
    dom.roleP1.className = 'role-tag ' + (state.mode === 'ai' ? (state.humanPlayer === P1 ? 'is-human' : 'is-ai') : '');
  }
  if (dom.roleP2) {
    dom.roleP2.textContent = state.mode === 'ai' ? (state.humanPlayer === P2 ? '🧑 我' : '🤖 机') : '';
    dom.roleP2.className = 'role-tag ' + (state.mode === 'ai' ? (state.humanPlayer === P2 ? 'is-human' : 'is-ai') : '');
  }
  dom.countP1.textContent = counts[P1];
  dom.countP2.textContent = counts[P2];

  dom.pillP1.classList.toggle('active', state.turn === P1 && !state.outcome);
  dom.pillP2.classList.toggle('active', state.turn === P2 && !state.outcome);
  renderSeatTags();

  const canUndo = state.history.length > 0;
  dom.btnUndo.disabled = !canUndo;
  dom.dockUndo.disabled = !canUndo;
  dom.btnHint.disabled = !isHumanTurn();
  dom.dockHint.disabled = !isHumanTurn();

  dom.statusBanner.classList.toggle('thinking', state.aiThinking);
  if (state.outcome) {
    dom.statusBanner.textContent = state.outcome.winner === 0
      ? '本局平局'
      : `${playerFullLabel(state.outcome.winner)}获胜！`;
  } else if (state.aiThinking) {
    dom.statusBanner.textContent = `${playerFullLabel(state.turn)}正在思考`;
  } else if (state.animating) {
    dom.statusBanner.textContent = state.animatingHasCapture
      ? `✨ ${playerFullLabel(state.animatingMover)} 连环转化演绎中…`
      : `✨ ${playerFullLabel(state.animatingMover)} 落子中…`;
  } else {
    dom.statusBanner.textContent = `轮到 ${playerFullLabel(state.turn)} 落子`;
  }
}

function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('open');
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('open');
}

function startAmbientBlink() {
  if (blinkTimer) clearInterval(blinkTimer);
  blinkTimer = setInterval(() => {
    if (state.animating || state.pieceStyle !== 'cute') return;
    const keys = Array.from(pieceElements.keys());
    if (keys.length === 0) return;
    const pick = keys[Math.floor(Math.random() * keys.length)];
    const [r, c] = pick.split(',').map(Number);
    const pid = state.board[r]?.[c];
    if (pid !== P1 && pid !== P2) return;
    setPieceMood(r, c, pid, 'blink');
    setTimeout(() => {
      if (!state.animating && state.board[r]?.[c] === pid) {
        setPieceMood(r, c, pid, 'normal');
      }
    }, 150);
  }, 2400);
}

// ==================== 事件绑定 ====================

function bindEvents() {
  document.addEventListener('pointerdown', () => sound.unlock(), { passive: true });
  dom.btnUndo.addEventListener('click', () => { sound.unlock(); handleUndo(); });
  dom.dockUndo.addEventListener('click', () => { sound.unlock(); handleUndo(); });
  dom.btnHint.addEventListener('click', () => { sound.unlock(); handleHint(); });
  dom.dockHint.addEventListener('click', () => { sound.unlock(); handleHint(); });
  dom.btnRestart.addEventListener('click', () => { sound.unlock(); handleRestart(); });
  dom.dockRestart.addEventListener('click', () => { sound.unlock(); handleRestart(); });
  document.getElementById('btn-result-restart').addEventListener('click', () => { sound.unlock(); handleRestart(); });
  document.getElementById('btn-result-review').addEventListener('click', () => closeModal('modal-result'));

  dom.btnTutorial.addEventListener('click', () => openModal('modal-tutorial'));
  dom.btnTutorialTop.addEventListener('click', () => openModal('modal-tutorial'));
  dom.dockTutorial.addEventListener('click', () => openModal('modal-tutorial'));

  dom.btnSettingsMobile.addEventListener('click', () => openModal('modal-settings'));
  dom.dockSettings.addEventListener('click', () => openModal('modal-settings'));

  function applyViewChange() {
    const wasAnimating = state.animating;
    if (wasAnimating) {
      cancelAsync({ commitPending: true });
    }
    buildBoardStatic();
    syncActiveButtons();
    if (wasAnimating) {
      finishTurnFromState();
    } else {
      renderPieces();
      renderMoveHints();
      updateHUD();
    }
  }

  dom.btnFlip.addEventListener('click', () => {
    state.boardView = isViewFlipped() ? 'normal' : 'flipped';
    saveSettings();
    applyViewChange();
    const bottomRole = isViewFlipped() ? playerFullLabel(P2) : playerFullLabel(P1);
    showToast(`视角已翻转：${bottomRole} 在下方`);
  });

  dom.btnFocus.addEventListener('click', () => {
    state.focusMode = !state.focusMode;
    applyVisualAttrs();
    syncActiveButtons();
  });

  dom.btnMute.addEventListener('click', () => {
    sound.setMuted(!sound.isMuted());
    if (!sound.isMuted()) sound.unlock();
    syncActiveButtons();
    showToast(sound.isMuted() ? '已静音' : '音效已开启');
  });

  // 模式 / 难度 / 先后手 / 视角 / 速度 / 配色 / 主题 / 风格（严格限定为 button，避免匹配 <html> 上的 data-* 属性导致棋盘点击冒泡取消动画！）
  document.querySelectorAll('button[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.getAttribute('data-mode');
      if (m === state.mode) return;
      state.mode = m;
      saveSettings();
      buildBoardStatic();
      syncActiveButtons();
      handleRestart();
    });
  });

  document.querySelectorAll('button[data-level]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const lv = btn.getAttribute('data-level');
      if (lv === state.level) return;
      state.level = lv;
      saveSettings();
      syncActiveButtons();
      if (state.animating) {
        cancelAsync({ commitPending: true });
        finishTurnFromState();
      }
      showToast('已切换 AI 难度');
    });
  });

  document.querySelectorAll('button[data-human]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const hp = Number(btn.getAttribute('data-human'));
      if (hp === state.humanPlayer) return;
      state.humanPlayer = hp;
      saveSettings();
      buildBoardStatic();
      syncActiveButtons();
      handleRestart();
    });
  });

  document.querySelectorAll('button[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const view = btn.getAttribute('data-view');
      if (view === state.boardView) return;
      state.boardView = view;
      saveSettings();
      applyViewChange();
      showToast(state.boardView === 'auto' ? '视角：🧑 我方自动在下' : isViewFlipped() ? '视角：后手在下' : '视角：先手在下');
    });
  });

  document.querySelectorAll('button[data-speed]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const spd = Number(btn.getAttribute('data-speed'));
      if (spd === state.speed) return;
      state.speed = spd;
      saveSettings();
      applyVisualAttrs();
      syncActiveButtons();
      showToast(`动画速度：${state.speed}×`);
    });
  });

  document.querySelectorAll('button[data-palette]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextPalette = btn.getAttribute('data-palette');
      if (nextPalette === state.palette) return;
      state.palette = nextPalette;
      saveSettings();
      const wasAnimating = state.animating;
      if (wasAnimating) {
        cancelAsync({ commitPending: true });
      }
      applyVisualAttrs();
      syncActiveButtons();
      if (wasAnimating) {
        finishTurnFromState();
      } else {
        renderPieces();
        renderMoveHints();
        updateHUD();
      }
    });
  });

  document.querySelectorAll('button[data-board]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextBoard = btn.getAttribute('data-board');
      if (nextBoard === state.boardTheme) return;
      state.boardTheme = nextBoard;
      saveSettings();
      applyVisualAttrs();
      syncActiveButtons();
    });
  });

  document.querySelectorAll('button[data-piece-style]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextStyle = btn.getAttribute('data-piece-style');
      if (nextStyle === state.pieceStyle) return;
      state.pieceStyle = nextStyle;
      saveSettings();
      const wasAnimating = state.animating;
      if (wasAnimating) {
        cancelAsync({ commitPending: true });
      }
      applyVisualAttrs();
      syncActiveButtons();
      if (wasAnimating) {
        finishTurnFromState();
      } else {
        renderPieces();
        renderMoveHints();
        updateHUD();
      }
    });
  });

  // 关闭弹窗按钮与遮罩点击
  document.querySelectorAll('button[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close')));
  });
  document.querySelectorAll('.modal-backdrop').forEach((bg) => {
    bg.addEventListener('click', (e) => {
      if (e.target === bg) bg.classList.remove('open');
    });
  });

  // 键盘快捷键
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === 'z') handleUndo();
    else if (key === 'h') handleHint();
    else if (key === 'v') dom.btnFlip.click();
    else if (key === 'f') {
      state.focusMode = !state.focusMode;
      applyVisualAttrs();
      syncActiveButtons();
    } else if (key === 'm') {
      sound.setMuted(!sound.isMuted());
      syncActiveButtons();
      showToast(sound.isMuted() ? '已静音' : '音效已开启');
    } else if (key === 'escape') {
      document.querySelectorAll('.modal-backdrop.open').forEach((m) => m.classList.remove('open'));
    }
  });

  window.addEventListener('resize', resizeFxCanvas);
}

// ==================== 初始化 ====================

function init() {
  try {
    runSelfCheck();
  } catch (err) {
    console.error('[Engine Self-Check]', err);
  }

  dom.app = document.getElementById('app');
  dom.boardSvg = document.getElementById('board-svg');
  dom.boardWrapper = document.getElementById('board-wrapper');
  dom.fxCanvas = document.getElementById('fx-canvas');
  dom.celeCanvas = document.getElementById('celebration-canvas');
  dom.comboVignette = document.getElementById('combo-vignette');
  dom.chainCallout = document.getElementById('chain-callout');
  dom.statusBanner = document.getElementById('status-banner');
  dom.toast = document.getElementById('toast');

  dom.pillP1 = document.getElementById('pill-p1');
  dom.pillP2 = document.getElementById('pill-p2');
  dom.nameP1 = document.getElementById('name-p1');
  dom.nameP2 = document.getElementById('name-p2');
  dom.roleP1 = document.getElementById('role-p1');
  dom.roleP2 = document.getElementById('role-p2');
  dom.countP1 = document.getElementById('count-p1');
  dom.countP2 = document.getElementById('count-p2');
  dom.seatTop = document.getElementById('seat-top');
  dom.seatBottom = document.getElementById('seat-bottom');

  dom.btnUndo = document.getElementById('btn-undo');
  dom.btnHint = document.getElementById('btn-hint');
  dom.btnRestart = document.getElementById('btn-restart');
  dom.btnTutorial = document.getElementById('btn-tutorial');
  dom.btnTutorialTop = document.getElementById('btn-tutorial-top');
  dom.btnFlip = document.getElementById('btn-flip');
  dom.btnFocus = document.getElementById('btn-focus');
  dom.btnMute = document.getElementById('btn-mute');
  dom.btnSettingsMobile = document.getElementById('btn-settings-mobile');

  dom.dockUndo = document.getElementById('dock-undo');
  dom.dockHint = document.getElementById('dock-hint');
  dom.dockSettings = document.getElementById('dock-settings');
  dom.dockTutorial = document.getElementById('dock-tutorial');
  dom.dockRestart = document.getElementById('dock-restart');

  dom.badgeGrid = document.getElementById('badge-grid');
  dom.badgeGridModal = document.getElementById('badge-grid-modal');
  dom.badgeCountLabel = document.getElementById('badge-count-label');

  fxCtx = dom.fxCanvas.getContext('2d');
  celeCtx = dom.celeCanvas ? dom.celeCanvas.getContext('2d') : null;

  loadSettings();
  applyVisualAttrs();
  buildBoardStatic();
  syncActiveButtons();
  renderBadges();
  renderPieces();
  renderMoveHints();
  updateHUD();
  bindEvents();
  resizeFxCanvas();
  startAmbientBlink();
  maybeTriggerAI();
}

init();
