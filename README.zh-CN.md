# Graph Editor

<p align="center">
  <img src="./public/brand/graph-editor-logo.webp" alt="Graph Editor logo" width="112" height="112" />
</p>

<p align="center">在浏览器中创建、编辑、排布并导出图论图形。</p>

<p align="center">
  <a href="./README.md">English</a> ·
  <a href="./README.ja.md">日本語</a> ·
  <a href="./README.zh-CN.md">简体中文</a>
</p>

Graph Editor 是一个 local-first 的浏览器应用，用来把图论想法快速变成清晰、可编辑的图形。你可以粘贴题面中的边列表，从内置样例开始，调整布局，然后导出为文本数据或 PNG 图片。

公开地址: <https://graph-editor.daikusutora3.workers.dev>

使用指南: <https://graph-editor.daikusutora3.workers.dev/zh-hans/guide>

## 亮点

- **快速输入**: 支持粘贴边列表、邻接表、邻接矩阵和 TikZ 代码，并会自动识别常见格式。
- **也能用 TikZ 代码编辑**: 在“导出”中点击“编辑 TikZ”，即可打开当前图的代码。在图中移动顶点时，代码里的坐标会随之改变；修改代码后，图也会同步更新。注释和排版保持不变。
- **面向图论场景**: 支持有向/无向、带权/无权、0-index/1-index、自环和多重边。
- **79 个内置样例**: 包括基础图族、0–1 BFS、负环、匹配、桥与割点、函数图等。21 种图支持参数调整，可通过随机种子复现树、DAG 和连通图。支持算法名称搜索、类别筛选和直接复制竞赛用边列表。
- **布局工具**: 支持自动布局、BFS、树、DAG、二分图、SCC、放射、圆形、网格、直线、同心圆和拉开重叠点布局。
- **导出选项**: 可以复制或保存边列表、邻接表、邻接矩阵、JSON、TikZ（TeX），以及带背景和留白设置的 PNG 图片。
- **多语言界面**: 应用支持日语、英语和简体中文。

顶点标签和边权各最多允许 256 个 Unicode 码点。超出限制时，文本导入会
显示字段和行号，并拒绝整个输入，不会截断内容。JSON 顶点坐标必须有限且
在 ±1,000,000,000 范围内；越界输入不会修改当前图。

## 用 TikZ 编辑

选择“导出 → TikZ (TeX) → 编辑 TikZ”（快捷键 `T`），即可用 TikZ 代码编辑图。在电脑和平板上，
代码与图并排显示；在手机上，代码占满整个屏幕。两边表示同一张图，并共用撤销记录。

- 在图中编辑时，只会修改代码中需要改动的部分。自己写的样式、宏、注释和换行都会保留，所选顶点和边对应的行会高亮显示。
- 修改代码后稍作停顿，内容就会反映到图中。语句尚未写完时，图保持不变，并会提示需要修改的行号。
- 也可以编辑已有的图：把代码粘贴到代码栏中，或通过“加载”打开 `.tex`、`.tikz` 文件。支持 `\foreach`、`\newcommand`、scope、样式、相对位置（`right=of a`）和 `edge` 等写法。
- `\fill`、`grid` 以及用 `child` 编写的树等无法显示在图中的内容，会保留在代码里，并在代码下方显示数量。虚线和线宽也会保留在代码里，但图中所有线的样子都相同。

图与代码保持同步的方式见 [TikZ 编辑](docs/tikz-view.md)（日语）。

保存的 `.tex` 文件可以用 `\input{graph.tex}` 放入 TeX 文档。请在导言区加入
`\usepackage{tikz}` 和 `\usetikzlibrary{arrows.meta,shapes.misc}`。

## 快速开始

请按照[开发环境设置](docs/development.md#local-setup)准备 Node **26.15.0**
和 Bun **1.4.5**。启动器也支持此项目目录专用的 `.local-bin/bun`。

```bash
node scripts/toolchain.mjs install --frozen-lockfile
node scripts/toolchain.mjs run dev
```

打开 Next.js 输出的本地地址，通常是 `http://localhost:3000`。

## 技术栈

- Next.js 16
- React 19
- TypeScript
- Cytoscape.js
- Jotai
- Tailwind CSS
- Bun

## 开发文档

运行 `node scripts/toolchain.mjs --doctor` 可检查开发环境，不会更改设置。
请参阅[代码与测试对照表](docs/development.md#code-boundaries)，
或运行 `node scripts/toolchain.mjs run test --list` 选择要运行的测试。

请参阅[文档索引](docs/README.md)和[开发指南](docs/development.md)，
了解代码结构、按改动选择的验证命令、浏览器检查和历史设计记录。
准备公开构建前请运行 `node scripts/toolchain.mjs run check:all`。

## 许可证

MIT License。
