<h1 align="center">
  <img src="./public/brand/graph-editor-logo.webp" alt="" width="36" height="36" />
  Graph Editor
</h1>

<p align="center">
  <strong>粘贴竞赛题的边列表，生成可以直接编辑的图。</strong><br />
  在浏览器里拖动顶点，导出 PNG 插入幻灯片，或导出 TikZ 用于论文排版。
</p>

<p align="center">
  <strong><a href="https://graph-editor.daikusutora3.workers.dev/zh-hans">打开编辑器</a></strong> ·
  <a href="https://graph-editor.daikusutora3.workers.dev/zh-hans?example=tikz-export">编辑下方的树</a> ·
  <a href="https://graph-editor.daikusutora3.workers.dev/zh-hans/guide">使用指南</a>
</p>

[![在编辑器中打开这棵带权树。蓝色高亮的最后一行 3 4 7 表示顶点 3 和 4 之间的边权为 7。](docs/weighted-tree.svg)](https://graph-editor.daikusutora3.workers.dev/zh-hans?example=tikz-export)

<p align="center">
  <a href="./README.md">English</a> · <a href="./README.ja.md">日本語</a> · <strong>简体中文</strong>
</p>

## 试着给这棵树换个根

点击上图即可编辑示例，不会覆盖你原来的图。在电脑上，试着分别从画布和 TikZ 代码修改这棵树。

1. 只选中顶点 **3**，选择 **布局 → 树**。顶点 3 会移到最上方，1 和 4 排在它的下一层。
2. 按 **T** 打开 TikZ，拖动顶点 **4**，观察对应的 `\node` 命令中的坐标变化。
3. 在代码中把边权从 `{7}` 改成 `{9}`，图中的数字也会随之更新。

如果想从文本开始，在“加载”中粘贴下面四行。第一行是顶点数和边数，之后每行依次是两个端点的编号和边权。
确认预览显示 **N=4、M=3** 后，点击“应用到图”。

```text
4 3
1 2 5
1 3 2
3 4 7
```

[竞赛题的输入应该粘贴哪几行？](https://graph-editor.daikusutora3.workers.dev/zh-hans/articles/edge-list) ·
[把这棵树放入 LaTeX 文档](https://graph-editor.daikusutora3.workers.dev/zh-hans/articles/tikz-export)

## 探索图的结构

Graph Editor 是一款免费的图论绘图工具。图数据在浏览器内处理，不会上传到服务器。

- **构造测试用例** — 从 79 个样例中搜索 0–1 BFS、负环、匹配、桥与割点等，直接复制边列表。21 种图支持调整参数，还可以用随机种子复现随机树、DAG 和连通图。
- **展示图的结构** — 用 BFS 按到起点的距离分层，或把二分图的两个顶点集分列左右。共有 12 种布局，包括树、DAG、强连通分量（SCC）和圆形布局。
- **突出一条路径** — 为顶点和边着色，拖动重叠的边来调整弯曲程度。可以切换有向图和无向图、设置是否带权、从 0 或 1 开始编号，也支持自环和多重边。

## 输入与导出格式

“加载”会自动识别常见格式。如果输入有多种解释，可以手动选择格式并查看预览。

| 目的             | 导出格式                     | 保存的内容                                   |
| ---------------- | ---------------------------- | -------------------------------------------- |
| 稍后继续编辑     | **JSON**                     | 完整的图，包括位置、颜色、边的弯曲程度和设置 |
| 插入幻灯片或题解 | **PNG**                      | 整张图或当前视野，可调整背景、尺寸和留白     |
| 在 LaTeX 中排版  | **TikZ** (`.tex`)            | 位置、可见标签、颜色、箭头、边权和弯曲的边   |
| 作为程序输入     | **边列表、邻接表或邻接矩阵** | 连接关系和边权                               |

<details>
<summary>全部 9 种输入格式及导入限制</summary>

示例中的 `/` 表示换行。

| 格式                  | 示例或文件                                             |
| --------------------- | ------------------------------------------------------ |
| 带 `N M` 首行的边列表 | `4 3` / `1 2 5` / `1 3 2` / `3 4 7`                    |
| 无首行计数的边列表    | `1 2` / `2 3`                                          |
| 树的边列表            | `4` / `1 2` / `1 3` / `3 4`                            |
| 父节点数组            | `4` / `1 1 3`                                          |
| 带权父节点数组        | `4` / `1 5` / `1 2` / `3 7`                            |
| 邻接表                | `1: 2 3` / `3: 4`                                      |
| 邻接矩阵              | `0 1 1` / `1 0 1` / `1 1 0`                            |
| Graph Editor JSON     | 通过“导出”保存的 `.json` 文件                          |
| TikZ                  | `tikzpicture` 或 [TeX 文件](public/articles/graph.tex) |

每张图最多包含 1,000 个顶点和 5,000 条边。每个顶点标签和每条边的权重最多包含 256 个 Unicode 码点。
文本导入时若超出此限制，编辑器会指出字段和行号，并拒绝整段输入，不会截断内容。
JSON 顶点坐标必须是 ±1,000,000,000 以内的有限数值。坐标越界时，当前图保持不变。

</details>

## 用 TikZ 编辑

选择“导出 → TikZ (TeX) → 编辑 TikZ”或按 `T`，即可并排查看图和代码。手机上会全屏显示代码。两个视图共用撤销记录。

- 选中顶点或边时，对应的代码行会高亮显示。拖动顶点只会更新必要的代码，保留注释、换行和宏。
- 停止输入片刻后，图就会更新。如果语句还没写完，编辑器会保留上一次的图并标出需要修改的行。

<details>
<summary>打开已有的 TikZ 文件或将图插入 LaTeX 文档</summary>

粘贴代码或通过“加载”打开 `.tex` 或 `.tikz` 文件。编辑器支持 `\foreach`、`\newcommand`、scope、样式、相对位置（`right=of a`）和 `edge` 等写法。
画布无法显示的命令（如 `\fill`、`grid` 和用 `child` 绘制的树）会保留在代码中，代码下方会显示数量。
虚线和线宽也会保留在代码中，画布上的线条则使用统一的样式。[图与代码的同步原理](docs/tikz-view.md)（日语）

通过“导出 → TikZ (TeX)”保存 `graph.tex`。在导言区加入以下两行，在正文需要插图的位置写入 `\input{graph.tex}`。

```tex
\usepackage{tikz}
\usetikzlibrary{arrows.meta,shapes.misc}
```

中文等 Unicode 标签需要支持相应字符的引擎和字体。`$x_1$` 这样的标签在画布中按原文显示，在 TeX 中排成数学公式。其他 TeX 特殊字符会被转义。
自动生成的图使用适合打印的配色和 TeX 字体，坐标跨度最大为 12 cm。文字宽度和边的自动走线可能与画布略有不同。

如果编辑过代码，导出时会保留修改后的文本。如需恢复隐藏的标签和编号起点等设置，请另存一份 **JSON**。

</details>

## 本地开发

按照[环境设置指南](docs/development.md#local-setup)准备 Node **26.15.1** 和 Bun **1.5.0**。
启动器也支持当前项目下的 `.local-bin/bun`。

```bash
node scripts/toolchain.mjs install --frozen-lockfile
node scripts/toolchain.mjs run dev
```

打开 Next.js 输出的地址，通常是 `http://localhost:3000`。

- 运行 `node scripts/toolchain.mjs --doctor` 检查环境，运行 `node scripts/toolchain.mjs run test --list` 查看测试列表。
- 准备公开构建前请运行 `node scripts/toolchain.mjs run check:all`。

[开发指南](docs/development.md) · [代码与测试对照表](docs/development.md#code-boundaries) · [文档索引](docs/README.md) · [llms.txt](public/llms.txt)

Next.js 16 · React 19 · TypeScript · Cytoscape.js · Jotai · Tailwind CSS · Bun

## 许可证

[MIT](LICENSE)
