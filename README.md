# 🍎 小苹果魔法棋

写给「小苹果」的课间放松小乐园！基于 **5×5 米字格棋盘** 的零构建纯静态策略转化网页棋游，支持双人同屏与三级人机 AI，具备默认 `0.65×` 慢动作四阶段连环动画演出、三套独立棋子配色、四套棋盘主题以及 PC / 平板 / 手机三端 `100dvh` 视口锁定自适应布局。

## 核心特性

- **零构建纯静态**：原生 `HTML5 + CSS3 + ES Modules` + 内联 `SVG` + `Canvas 2D` + `Web Audio API`，无任何外部 CDN 或 npm 运行时依赖。
- **规则与视觉彻底解耦**：核心规则引擎 [`src/engine.js`](./src/engine.js) 仅使用数值玩家 ID（`0 / 1 / 2`）与对称参数（`mover` / `opp = 3 - mover`），绝不包含颜色字符串。
- **完整规则实现**：
  - 5×5 米字格拓扑（56 条无向边：40 正交 + 16 斜向，奇校验点禁斜行/斜吃）。
  - 沿线 1~4 步直线滑行（不可越子）。
  - **夹**（`M-O-M`）、**挑**（`O-M-O`）、**串**（端点满线 `M-O-O-O-O` / `O-O-O-O-M`）及**多波次连环级联转化**。
- **三套独立棋子配色**：红黄经典、黑白对弈（双层高对比轮廓光）、蓝橙宝石（色弱友好）。
- **四套棋盘主题**：森林童话、暖心木盘、素雅宣纸、星空秘境。
- **慢动作演出**：默认 `0.65×`（可选 `1.0×` / `1.8×`），四阶段动画（滑行 → 锁敌蓄力预警 → 逐个翻转粒子爆发 → 连环波次微震浮标）。
- **异步取消安全**：单调递增 `animToken`，动画中悔棋 / 重开 / 换色 / 切换难度绝不锁死状态机。

## 本地运行与测试

运行规则引擎单元测试（T1–T8 及解耦检查）：

```bash
node tests/engine.test.mjs
```

使用任意静态服务器打开项目根目录即可试玩（因使用 ES Modules，请勿直接以 `file://` 协议打开）：

```bash
npx serve .
```

## 目录结构

```text
tiao-jia-chuan/
├── index.html                  # 主入口（全相对路径）
├── SPEC.md                     # 软件需求规格说明书
├── README.md                   # 项目说明
├── .gitignore
├── src/
│   ├── styles.css              # CSS 变量主题、4 棋盘 + 3 配色 + 三端响应式
│   ├── engine.js               # 纯数值规则引擎与 Alpha-Beta AI
│   ├── audio.js                # Web Audio API 合成音效
│   └── app.js                  # 状态机、SVG/Canvas 四阶段动画与 UI
├── tests/
│   └── engine.test.mjs         # Node 原生 assert 单元测试（T1-T8）
└── .github/
    └── workflows/
        └── deploy-pages.yml    # GitHub Actions 测试并部署至 GitHub Pages
```

## 部署说明

### GitHub Pages 自动部署

1. 推送代码到 GitHub 仓库的 `main` 分支。
2. 打开仓库 `Settings → Pages → Build and deployment → Source`，选择 **`GitHub Actions`**。
3. 工作流 [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml) 会先运行 `node tests/engine.test.mjs`，全部通过后自动发布到 GitHub Pages。

### 自定义域名

当前已正式绑定以下两个域名：
- **Cloudflare Workers**：`https://game.zhoujing.eu.org/`（以及 `https://heshang-chess.fuzhouj.workers.dev/`）
- **GitHub Pages**：`https://game2027.devs.li/`
