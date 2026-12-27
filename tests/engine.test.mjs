import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BOARD_SIZE,
  EMPTY,
  P1,
  P2,
  isConnected,
  getAllEdges,
  createEmptyBoard,
  createInitialBoard,
  countPieces,
  getMovesForPiece,
  resolveCaptures,
  applyMove,
  runSelfCheck,
  chooseAIMove,
} from '../src/engine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function runTest(id, name, fn) {
  try {
    fn();
    console.log(`✅ ${id} ${name}`);
  } catch (err) {
    console.error(`❌ ${id} ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

// T1 图拓扑边数：正交 40 + 斜向 16 = 56
runTest('T1', '图拓扑边数 === 56（正交 40 + 斜向 16）', () => {
  const edges = getAllEdges();
  const ortho = edges.filter((e) => e.type === 'orthogonal').length;
  const diag = edges.filter((e) => e.type === 'diagonal').length;
  assert.equal(ortho, 40, `期望正交边 40，实际 ${ortho}`);
  assert.equal(diag, 16, `期望斜向边 16，实际 ${diag}`);
  assert.equal(edges.length, 56, `期望总边数 56，实际 ${edges.length}`);

  // 节点度数校验
  const degree = (r, c) => {
    let d = 0;
    for (let r2 = 0; r2 < BOARD_SIZE; r2++) {
      for (let c2 = 0; c2 < BOARD_SIZE; c2++) {
        if (isConnected(r, c, r2, c2)) d++;
      }
    }
    return d;
  };
  assert.equal(degree(0, 0), 3, '四角点度数应为 3');
  assert.equal(degree(0, 2), 5, '四边中点度数应为 5');
  assert.equal(degree(2, 2), 8, '中心偶校验点度数应为 8');
  assert.equal(degree(0, 1), 3, '外圈奇校验点度数应为 3');
  assert.equal(degree(1, 2), 4, '内部奇校验点度数应为 4');
});

// T2 奇偶斜线禁行
runTest('T2', '奇偶斜线禁行：不斜吃、不斜移', () => {
  const board = createEmptyBoard();
  board[0][1] = P1;
  board[1][2] = P2;
  board[2][3] = P1;
  const res = resolveCaptures(board, [0, 1], P1);
  assert.equal(res.totalCaptured, 0, '奇校验斜线不应发生夹吃');
  assert.equal(res.finalBoard[1][2], P2);

  const moves = getMovesForPiece(board, 1, 2);
  assert.ok(moves.length > 0, '(1,2) 应有正交合法移动');
  for (const mv of moves) {
    const [dr, dc] = mv.dir;
    assert.ok(dr === 0 || dc === 0, `奇校验点 (1,2) 不应存在斜向移动，发现 dir=${mv.dir}`);
  }
});

// T3 照片 5→6 竖夹
runTest('T3', '竖夹：P1@(2,2) 与 (4,2) 夹 P2@(3,2)', () => {
  const board = createEmptyBoard();
  board[2][2] = P1;
  board[3][2] = P2;
  board[4][2] = P1;
  const res = resolveCaptures(board, [2, 2], P1);
  assert.equal(res.waves.length, 1);
  assert.equal(res.totalCaptured, 1);
  assert.equal(res.finalBoard[3][2], P1);
  assert.deepEqual(res.waves[0].items[0].target, [3, 2]);
  assert.ok(res.waves[0].items[0].types.includes('夹'));
});

// T4 照片 7→8 斜夹
runTest('T4', '斜夹：P1@(0,0) 与 (2,2) 夹 P2@(1,1)', () => {
  const board = createEmptyBoard();
  board[0][0] = P1;
  board[1][1] = P2;
  board[2][2] = P1;
  const res = resolveCaptures(board, [0, 0], P1);
  assert.equal(res.waves.length, 1);
  assert.equal(res.totalCaptured, 1);
  assert.equal(res.finalBoard[1][1], P1);
  assert.ok(res.waves[0].items[0].types.includes('夹'));
});

// T5 照片 9→10 双夹
runTest('T5', '双夹：P1@(1,3) 同时夹 P2@(1,2) 与 P2@(2,3)', () => {
  const board = createEmptyBoard();
  board[1][1] = P1;
  board[1][2] = P2;
  board[1][3] = P1;
  board[2][3] = P2;
  board[3][3] = P1;
  const res = resolveCaptures(board, [1, 3], P1);
  assert.equal(res.waves.length, 1);
  assert.equal(res.totalCaptured, 2);
  assert.equal(res.finalBoard[1][2], P1);
  assert.equal(res.finalBoard[2][3], P1);
  for (const item of res.waves[0].items) {
    assert.ok(item.types.includes('夹'));
  }
});

// T6 双向对称性（遍历 3 套独立配色映射，确保规则纯数值对称）
runTest('T6', '双向对称性：mover=1 与 mover=2 在所有夹/串及 3 套配色下完全一致', () => {
  const palettes = [
    { name: 'classic', map: { [P1]: 'red', [P2]: 'yellow' } },
    { name: 'bw', map: { [P1]: 'black', [P2]: 'white' } },
    { name: 'gem', map: { [P1]: 'blue', [P2]: 'orange' } },
  ];

  const scenarios = [
    // T3 竖夹
    (m, o) => {
      const b = createEmptyBoard();
      b[2][2] = m; b[3][2] = o; b[4][2] = m;
      return { board: b, trigger: [2, 2], expectedWaves: 1, expectedCaps: 1 };
    },
    // T4 斜夹
    (m, o) => {
      const b = createEmptyBoard();
      b[0][0] = m; b[1][1] = o; b[2][2] = m;
      return { board: b, trigger: [0, 0], expectedWaves: 1, expectedCaps: 1 };
    },
    // T5 双夹
    (m, o) => {
      const b = createEmptyBoard();
      b[1][1] = m; b[1][2] = o; b[1][3] = m; b[2][3] = o; b[3][3] = m;
      return { board: b, trigger: [1, 3], expectedWaves: 1, expectedCaps: 2 };
    },
    // 端点串
    (m, o) => {
      const b = createEmptyBoard();
      b[2][0] = m; b[2][1] = o; b[2][2] = o; b[2][3] = o; b[2][4] = o;
      return { board: b, trigger: [2, 0], expectedWaves: 1, expectedCaps: 4 };
    },
  ];

  for (const pal of palettes) {
    assert.ok(pal.map[P1] !== pal.map[P2]);
    for (const make of scenarios) {
      const s1 = make(P1, P2);
      const s2 = make(P2, P1);
      const r1 = resolveCaptures(s1.board, s1.trigger, P1);
      const r2 = resolveCaptures(s2.board, s2.trigger, P2);
      assert.equal(r1.waves.length, s1.expectedWaves, `[${pal.name}] mover=1 波次不符`);
      assert.equal(r2.waves.length, s2.expectedWaves, `[${pal.name}] mover=2 波次不符`);
      assert.equal(r1.totalCaptured, s1.expectedCaps, `[${pal.name}] mover=1 吃子数不符`);
      assert.equal(r2.totalCaptured, s2.expectedCaps, `[${pal.name}] mover=2 吃子数不符`);
    }
  }
});

// T7 三波连环级联
runTest('T7', '三波连环级联：W1 夹(0,1) → W2 夹(1,1) → W3 挑(1,0)&(1,2)', () => {
  const board = createEmptyBoard();
  board[0][0] = P1;
  board[0][2] = P1;
  board[2][1] = P1;
  board[0][1] = P2;
  board[1][1] = P2;
  board[1][0] = P2;
  board[1][2] = P2;

  const res = resolveCaptures(board, [0, 2], P1);
  assert.equal(res.waves.length, 3, `期望 3 波连环，实际 ${res.waves.length}`);

  // W1: 夹 (0,1)
  assert.equal(res.waves[0].items.length, 1);
  assert.deepEqual(res.waves[0].items[0].target, [0, 1]);
  assert.ok(res.waves[0].items[0].types.includes('夹'));

  // W2: 夹 (1,1)
  assert.equal(res.waves[1].items.length, 1);
  assert.deepEqual(res.waves[1].items[0].target, [1, 1]);
  assert.ok(res.waves[1].items[0].types.includes('夹'));

  // W3: 挑 (1,0) & (1,2)
  assert.equal(res.waves[2].items.length, 2);
  const w3Keys = res.waves[2].items.map((it) => it.target.join(',')).sort();
  assert.deepEqual(w3Keys, ['1,0', '1,2']);
  for (const it of res.waves[2].items) {
    assert.ok(it.types.includes('挑'));
  }

  const counts = countPieces(res.finalBoard);
  assert.equal(counts[P1], 7, `最终 P1 应为 7 子，实际 ${counts[P1]}`);
  assert.equal(counts[P2], 0, `最终 P2 应为 0 子，实际 ${counts[P2]}`);
});

// T8 端点串吃（行 / 列 / 主对角线，正向与反向）
runTest('T8', '端点串吃：整行/列/主对角线 [1,2,2,2,2] 或 [2,2,2,2,1]', () => {
  const lines = [
    [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]], // 行
    [[0, 3], [1, 3], [2, 3], [3, 3], [4, 3]], // 列
    [[0, 0], [1, 1], [2, 2], [3, 3], [4, 4]], // 主对角线
    [[0, 4], [1, 3], [2, 2], [3, 1], [4, 0]], // 副对角线
  ];

  for (const line of lines) {
    // [1, 2, 2, 2, 2]
    const b1 = createEmptyBoard();
    b1[line[0][0]][line[0][1]] = P1;
    for (let i = 1; i <= 4; i++) b1[line[i][0]][line[i][1]] = P2;
    const r1 = resolveCaptures(b1, line[0], P1);
    assert.equal(r1.waves.length, 1);
    assert.equal(r1.totalCaptured, 4);
    for (const it of r1.waves[0].items) assert.ok(it.types.includes('串'));

    // [2, 2, 2, 2, 1]
    const b2 = createEmptyBoard();
    for (let i = 0; i <= 3; i++) b2[line[i][0]][line[i][1]] = P2;
    b2[line[4][0]][line[4][1]] = P1;
    const r2 = resolveCaptures(b2, line[4], P1);
    assert.equal(r2.waves.length, 1);
    assert.equal(r2.totalCaptured, 4);
    for (const it of r2.waves[0].items) assert.ok(it.types.includes('串'));
  }
});

// 额外检查：engine.js 严禁包含颜色字符串，且初始盘面/AI/自检正常
runTest('EXTRA', 'engine.js 零颜色字符串解耦检查 + AI 基础可落子 + 自检通过', () => {
  const engineSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'engine.js'), 'utf8');
  const forbidden = /\b(red|yellow|black|white|blue|orange|green|purple|pink)\b/i;
  assert.equal(forbidden.test(engineSrc), false, 'engine.js 中不得出现任何颜色字符串');

  assert.equal(runSelfCheck(), true);

  const initBoard = createInitialBoard();
  assert.equal(countPieces(initBoard).total, 10);
  const aiMove = chooseAIMove(initBoard, P1, 'easy', () => 0);
  assert.ok(aiMove !== null, 'AI 应返回合法落子');
  const moved = applyMove(initBoard, aiMove, P1);
  assert.equal(countPieces(moved.finalBoard).total, 10, '棋盘总数恒为 10');
});
