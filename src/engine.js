/**
 * 小苹果魔法棋 — 纯数值规则引擎与 Alpha-Beta AI
 *
 * 核心原则：
 * - 零 DOM / CSS / 外部依赖，可直接在浏览器与 Node.js 中运行。
 * - 棋盘状态仅使用数值：EMPTY = 0，P1 = 1，P2 = 2，opp = 3 - mover。
 * - 绝不包含任何视觉样式或配色描述字符串。
 */

export const BOARD_SIZE = 5;
export const EMPTY = 0;
export const P1 = 1;
export const P2 = 2;

export const GAME_CONFIG = Object.freeze({
  chainMode: 'auto_cascade',
  sandwichMaxCount: 1,
  skewerMode: 'edge_only',
  passiveSelfCapture: false,
  winCondition: 'zero_or_blocked',
  maxPliesNoCapture: 80,
});

export const DIRECTIONS_8 = Object.freeze([
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
]);

export const AXES_4 = Object.freeze([
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
]);

const MAX_WAVES = 25;

// 12 条 5 点满长直线（5 行 + 5 列 + 2 条主对角线）
export const FULL_LINES = (() => {
  const lines = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    const row = [];
    for (let c = 0; c < BOARD_SIZE; c++) row.push([r, c]);
    lines.push(row);
  }
  for (let c = 0; c < BOARD_SIZE; c++) {
    const col = [];
    for (let r = 0; r < BOARD_SIZE; r++) col.push([r, c]);
    lines.push(col);
  }
  const d1 = [];
  const d2 = [];
  for (let i = 0; i < BOARD_SIZE; i++) {
    d1.push([i, i]);
    d2.push([i, BOARD_SIZE - 1 - i]);
  }
  lines.push(d1, d2);
  return lines;
})();

export function inBounds(r, c) {
  return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
}

export function isEvenParity(r, c) {
  return ((r + c) & 1) === 0;
}

/**
 * 严格拓扑连通判断：
 * - 正交相邻点均连通（共 40 条无向边）
 * - 斜向相邻点当且仅当两点坐标和均为偶数时连通（共 16 条无向边）
 */
export function isConnected(r1, c1, r2, c2) {
  if (!inBounds(r1, c1) || !inBounds(r2, c2)) return false;
  const dr = Math.abs(r1 - r2);
  const dc = Math.abs(c1 - c2);
  if (dr === 0 && dc === 0) return false;
  if (dr > 1 || dc > 1) return false;
  if (dr === 0 || dc === 0) return true;
  return isEvenParity(r1, c1) && isEvenParity(r2, c2);
}

export function getAllEdges() {
  const edges = [];
  for (let r1 = 0; r1 < BOARD_SIZE; r1++) {
    for (let c1 = 0; c1 < BOARD_SIZE; c1++) {
      for (let r2 = 0; r2 < BOARD_SIZE; r2++) {
        for (let c2 = 0; c2 < BOARD_SIZE; c2++) {
          if (r1 > r2 || (r1 === r2 && c1 >= c2)) continue;
          if (isConnected(r1, c1, r2, c2)) {
            const type = (r1 === r2 || c1 === c2) ? 'orthogonal' : 'diagonal';
            edges.push({ from: [r1, c1], to: [r2, c2], type });
          }
        }
      }
    }
  }
  return edges;
}

export function cellKey(r, c) {
  return `${r},${c}`;
}

export function createEmptyBoard() {
  return Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(EMPTY));
}

export function createInitialBoard() {
  const board = createEmptyBoard();
  for (let c = 0; c < BOARD_SIZE; c++) {
    board[0][c] = P2;
    board[BOARD_SIZE - 1][c] = P1;
  }
  return board;
}

export function cloneBoard(board) {
  return board.map((row) => row.slice());
}

export function countPieces(board) {
  let p1 = 0;
  let p2 = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c] === P1) p1++;
      else if (board[r][c] === P2) p2++;
    }
  }
  return { [P1]: p1, [P2]: p2, total: p1 + p2 };
}

/**
 * 获取单枚棋子的所有合法滑行落点（1~4 步，不可越子，严格遵循连通边）。
 */
export function getMovesForPiece(board, r, c) {
  if (!inBounds(r, c)) return [];
  const mover = board[r][c];
  if (mover !== P1 && mover !== P2) return [];

  const moves = [];
  for (const [dr, dc] of DIRECTIONS_8) {
    let pr = r;
    let pc = c;
    const path = [];
    for (let step = 1; step <= BOARD_SIZE - 1; step++) {
      const nr = pr + dr;
      const nc = pc + dc;
      if (!isConnected(pr, pc, nr, nc)) break;
      if (board[nr][nc] !== EMPTY) break;
      path.push([nr, nc]);
      moves.push({
        from: [r, c],
        to: [nr, nc],
        dir: [dr, dc],
        steps: step,
        path: path.slice(),
      });
      pr = nr;
      pc = nc;
    }
  }
  return moves;
}

export function getLegalMoves(board, mover) {
  if (mover !== P1 && mover !== P2) return [];
  const moves = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c] === mover) {
        const pieceMoves = getMovesForPiece(board, r, c);
        for (let i = 0; i < pieceMoves.length; i++) {
          moves.push(pieceMoves[i]);
        }
      }
    }
  }
  return moves;
}

function addCapture(capturedMap, tr, tc, type, sourceList) {
  const key = cellKey(tr, tc);
  let entry = capturedMap.get(key);
  if (!entry) {
    entry = {
      target: [tr, tc],
      types: new Set(),
      sources: [],
      _sourceKeys: new Set(),
    };
    capturedMap.set(key, entry);
  }
  entry.types.add(type);
  for (const [sr, sc] of sourceList) {
    const sk = cellKey(sr, sc);
    if (!entry._sourceKeys.has(sk)) {
      entry._sourceKeys.add(sk);
      entry.sources.push([sr, sc]);
    }
  }
}

/**
 * 基于当前触发点列表与分波次 BFS 解析 夹 / 挑 / 串 转化吃子。
 * 返回 { finalBoard, waves, totalCaptured }，不修改传入的 board。
 */
export function resolveCaptures(board, landingCell, mover, config = GAME_CONFIG) {
  const opp = 3 - mover;
  const work = cloneBoard(board);
  let triggers = [landingCell];
  const waves = [];
  let totalCaptured = 0;

  for (let waveIndex = 0; waveIndex < MAX_WAVES; waveIndex++) {
    if (triggers.length === 0) break;

    const capturedMap = new Map();
    const seenTriggers = new Set();

    for (const [tr, tc] of triggers) {
      if (!inBounds(tr, tc)) continue;
      const tk = cellKey(tr, tc);
      if (seenTriggers.has(tk)) continue;
      seenTriggers.add(tk);
      if (work[tr][tc] !== mover) continue;

      // 1. 夹（Sandwich）：[mover, opp, mover]
      for (const [dr, dc] of DIRECTIONS_8) {
        const mr = tr + dr;
        const mc = tc + dc;
        const er = tr + 2 * dr;
        const ec = tc + 2 * dc;
        if (
          isConnected(tr, tc, mr, mc) &&
          isConnected(mr, mc, er, ec) &&
          work[mr][mc] === opp &&
          work[er][ec] === mover
        ) {
          addCapture(capturedMap, mr, mc, '夹', [[tr, tc], [er, ec]]);
        }
      }

      // 2. 挑（Fork）：[opp, mover, opp]
      for (const [dr, dc] of AXES_4) {
        const ar = tr - dr;
        const ac = tc - dc;
        const br = tr + dr;
        const bc = tc + dc;
        if (
          isConnected(tr, tc, ar, ac) &&
          isConnected(tr, tc, br, bc) &&
          work[ar][ac] === opp &&
          work[br][bc] === opp
        ) {
          addCapture(capturedMap, ar, ac, '挑', [[tr, tc]]);
          addCapture(capturedMap, br, bc, '挑', [[tr, tc]]);
        }
      }

      // 3. 串（Skewer）：端点满长直线 [M, O, O, O, O] 或 [O, O, O, O, M]
      if (config.skewerMode === 'edge_only') {
        for (const line of FULL_LINES) {
          const containsTrigger = line.some(([lr, lc]) => lr === tr && lc === tc);
          if (!containsTrigger) continue;

          const start = line[0];
          const end = line[4];
          const startVal = work[start[0]][start[1]];
          const endVal = work[end[0]][end[1]];

          const patternA =
            startVal === mover &&
            work[line[1][0]][line[1][1]] === opp &&
            work[line[2][0]][line[2][1]] === opp &&
            work[line[3][0]][line[3][1]] === opp &&
            endVal === opp;

          const patternB =
            endVal === mover &&
            work[line[0][0]][line[0][1]] === opp &&
            work[line[1][0]][line[1][1]] === opp &&
            work[line[2][0]][line[2][1]] === opp &&
            work[line[3][0]][line[3][1]] === opp;

          if (patternA) {
            for (let i = 1; i <= 4; i++) {
              addCapture(capturedMap, line[i][0], line[i][1], '串', [[tr, tc]]);
            }
          } else if (patternB) {
            for (let i = 0; i <= 3; i++) {
              addCapture(capturedMap, line[i][0], line[i][1], '串', [[tr, tc]]);
            }
          }
        }
      }
    }

    if (capturedMap.size === 0) break;

    const nextTriggers = [];
    const items = [];
    for (const entry of capturedMap.values()) {
      const [cr, cc] = entry.target;
      work[cr][cc] = mover;
      nextTriggers.push([cr, cc]);
      items.push({
        target: [cr, cc],
        types: Array.from(entry.types),
        sources: entry.sources,
      });
    }

    waves.push({
      waveIndex: waveIndex + 1,
      items,
      triggers: triggers.map((p) => [p[0], p[1]]),
    });
    totalCaptured += items.length;
    triggers = nextTriggers;
  }

  return {
    finalBoard: work,
    waves,
    totalCaptured,
  };
}

/**
 * 执行一次合法移动并结算多波次转化，返回新棋盘与演出数据。
 */
export function applyMove(board, move, mover, config = GAME_CONFIG) {
  const [fr, fc] = move.from;
  const [tr, tc] = move.to;
  const movedBoard = cloneBoard(board);
  movedBoard[fr][fc] = EMPTY;
  movedBoard[tr][tc] = mover;

  const { finalBoard, waves, totalCaptured } = resolveCaptures(
    movedBoard,
    [tr, tc],
    mover,
    config,
  );

  return {
    movedBoard,
    finalBoard,
    waves,
    totalCaptured,
    from: [fr, fc],
    to: [tr, tc],
    mover,
  };
}

/**
 * 预览某枚棋子所有合法落点的预计吃子效果（供高亮星星角标与连线预览）。
 */
export function previewMovesForPiece(board, r, c, config = GAME_CONFIG) {
  const mover = board[r][c];
  if (mover !== P1 && mover !== P2) return [];
  const moves = getMovesForPiece(board, r, c);
  return moves.map((move) => {
    const res = applyMove(board, move, mover, config);
    return {
      ...move,
      waves: res.waves,
      totalCaptured: res.totalCaptured,
      captureTypes: Array.from(
        new Set(res.waves.flatMap((w) => w.items.flatMap((it) => it.types))),
      ),
    };
  });
}

/**
 * 胜负/平局判定。
 * 返回：null（未结束），或 { winner: 0 | 1 | 2, reason: 'zero' | 'blocked' | 'draw_limit' | 'score_limit' }
 */
export function getGameOutcome(board, nextToMove, pliesNoCapture = 0, config = GAME_CONFIG) {
  const counts = countPieces(board);
  if (counts[P1] === 0) return { winner: P2, reason: 'zero', counts };
  if (counts[P2] === 0) return { winner: P1, reason: 'zero', counts };

  const legal = getLegalMoves(board, nextToMove);
  if (legal.length === 0) {
    return { winner: 3 - nextToMove, reason: 'blocked', counts };
  }

  if (pliesNoCapture >= config.maxPliesNoCapture) {
    if (counts[P1] > counts[P2]) return { winner: P1, reason: 'score_limit', counts };
    if (counts[P2] > counts[P1]) return { winner: P2, reason: 'score_limit', counts };
    return { winner: 0, reason: 'draw_limit', counts };
  }

  return null;
}

// 位置权重表：中心 (2,2) 与偶校验枢纽节点加分
const POS_WEIGHTS = [
  [2, 1, 3, 1, 2],
  [1, 4, 2, 4, 1],
  [3, 2, 6, 2, 3],
  [1, 4, 2, 4, 1],
  [2, 1, 3, 1, 2],
];

/**
 * 评估局面得分（相对 aiPlayer）。
 */
export function evaluateBoard(board, aiPlayer) {
  const opp = 3 - aiPlayer;
  let score = 0;
  let myCount = 0;
  let oppCount = 0;

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const v = board[r][c];
      if (v === aiPlayer) {
        myCount++;
        score += 100 + POS_WEIGHTS[r][c] * 3;
      } else if (v === opp) {
        oppCount++;
        score -= 100 + POS_WEIGHTS[r][c] * 3;
      }
    }
  }

  if (oppCount === 0) return 100000;
  if (myCount === 0) return -100000;

  const myMoves = getLegalMoves(board, aiPlayer);
  const oppMoves = getLegalMoves(board, opp);
  score += (myMoves.length - oppMoves.length) * 2;

  return score;
}

function orderMoves(board, moves, mover) {
  return moves
    .map((move) => {
      const res = applyMove(board, move, mover);
      const [tr, tc] = move.to;
      const priority = res.totalCaptured * 200 + res.waves.length * 40 + POS_WEIGHTS[tr][tc];
      return { move, res, priority };
    })
    .sort((a, b) => b.priority - a.priority);
}

function alphaBeta(board, depth, alpha, beta, maximizing, mover, aiPlayer) {
  const opp = 3 - mover;
  const counts = countPieces(board);
  if (counts[aiPlayer] === 0) return -100000 - depth;
  if (counts[3 - aiPlayer] === 0) return 100000 + depth;

  const legal = getLegalMoves(board, mover);
  if (legal.length === 0) {
    return mover === aiPlayer ? -90000 - depth : 90000 + depth;
  }

  if (depth === 0) {
    return evaluateBoard(board, aiPlayer);
  }

  const ordered = orderMoves(board, legal, mover);

  if (maximizing) {
    let value = -Infinity;
    for (const item of ordered) {
      const score = alphaBeta(item.res.finalBoard, depth - 1, alpha, beta, false, opp, aiPlayer);
      if (score > value) value = score;
      if (value > alpha) alpha = value;
      if (alpha >= beta) break;
    }
    return value;
  } else {
    let value = Infinity;
    for (const item of ordered) {
      const score = alphaBeta(item.res.finalBoard, depth - 1, alpha, beta, true, opp, aiPlayer);
      if (score < value) value = score;
      if (value < beta) beta = value;
      if (alpha >= beta) break;
    }
    return value;
  }
}

/**
 * 选择 AI 落子或新手提示落子。
 * level: 'easy' (深度 1) | 'medium' (深度 2) | 'hard' (深度 3)
 */
export function chooseAIMove(board, mover, level = 'medium', rng = Math.random) {
  const legal = getLegalMoves(board, mover);
  if (legal.length === 0) return null;

  const depth = level === 'easy' ? 1 : level === 'hard' ? 3 : 2;
  const opp = 3 - mover;
  const ordered = orderMoves(board, legal, mover);

  const scored = ordered.map((item) => {
    const score = alphaBeta(item.res.finalBoard, depth - 1, -Infinity, Infinity, false, opp, mover);
    return {
      move: item.move,
      score,
      totalCaptured: item.res.totalCaptured,
      wavesCount: item.res.waves.length,
    };
  });

  scored.sort((a, b) => b.score - a.score);

  if (level === 'easy' && scored.length > 1 && rng() < 0.35) {
    const pool = Math.min(3, scored.length);
    return scored[Math.floor(rng() * pool)].move;
  }

  // 在同分最佳步中轻微随机，避免每局千篇一律
  const bestScore = scored[0].score;
  const tied = scored.filter((s) => s.score >= bestScore - 1);
  return tied[Math.floor(rng() * tied.length)].move;
}

/**
 * 生产包启动轻量自检：验证图拓扑与对称吃子规则完好。
 */
export function runSelfCheck() {
  const edges = getAllEdges();
  if (edges.length !== 56) {
    throw new Error(`Topology self-check failed: expected 56 edges, got ${edges.length}`);
  }
  const b1 = createEmptyBoard();
  b1[2][2] = P1;
  b1[3][2] = P2;
  b1[4][2] = P1;
  const r1 = resolveCaptures(b1, [2, 2], P1);
  if (r1.totalCaptured !== 1 || r1.finalBoard[3][2] !== P1) {
    throw new Error('Rule self-check failed: P1 vertical sandwich');
  }
  const b2 = createEmptyBoard();
  b2[2][2] = P2;
  b2[3][2] = P1;
  b2[4][2] = P2;
  const r2 = resolveCaptures(b2, [2, 2], P2);
  if (r2.totalCaptured !== 1 || r2.finalBoard[3][2] !== P2) {
    throw new Error('Rule self-check failed: P2 vertical sandwich symmetry');
  }
  return true;
}
