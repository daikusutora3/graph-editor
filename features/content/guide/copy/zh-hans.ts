import { formatRows } from "./format-rows";
import type { GuideCopy, GuideExampleCopy } from "./types";

export const guide: GuideCopy = {
  title: "用边列表和邻接矩阵绘制图形 | Graph Editor",
  description:
    "Graph Editor 使用方法：边列表和矩阵输入示例、手动编辑、自动布局、PNG 与 JSON 保存、键盘操作及常见问题处理。",
  heading: "使用指南",
  skipToContent: "跳转到指南正文",
  sections: [
    {
      id: "import",
      navTitle: "加载数据",
      title: "加载文本或文件",
      description: "粘贴文本或打开文件，确认预览后再应用。",
      subsections: [
        {
          id: "steps",
          title: "加载步骤",
          steps: [
            {
              title: "打开“加载”",
              description:
                "粘贴文本，或用“打开文件”选择文本文件、.tex 文件或 Graph Editor 的 JSON。",
            },
            {
              title: "检查格式和预览",
              description:
                "格式会自动识别；如果输入符合多种格式，在“格式”中重新选择。编号从 0 还是 1 开始也会自动推断，请在预览里核对标签。",
            },
            {
              title: "点击“应用到图”",
              description:
                "当前的图会被预览内容替换。有警告时先看清内容再应用；应用后也能用“撤销”恢复。",
            },
          ],
        },
        {
          id: "formats",
          title: "支持的输入格式",
          formats: formatRows("zh-Hans"),
        },
        {
          id: "weights",
          title: "权重与方向",
          text: "边列表第三列的数字或文字会作为权重读入，并自动切换为带权。如果首行是 `N M K`，且 K 是题目特有的参数，只保留 `N M`。需要有向图时，在“设置”中选“有向”。",
        },
      ],
    },
    {
      id: "draw",
      navTitle: "编辑顶点和边",
      title: "放置顶点，再用边连接",
      description: "绘图工具在电脑屏幕上方，手机屏幕下方。",
      subsections: [
        {
          id: "tools",
          title: "使用顶点、边和选择工具",
          steps: [
            {
              mode: "node",
              title: "放置顶点",
              description: "在画布空白处点击两个位置，分别放置两个顶点。",
            },
            {
              mode: "edge",
              title: "连接两个顶点",
              description:
                "依次选择起点和终点，有向图会画出从起点指向终点的箭头。点空白处或按 Esc 可以取消。",
            },
            {
              mode: "select",
              title: "选中并移动",
              description:
                "拖动顶点可以移动，拖动边可以弯曲。选中后，在屏幕下方的操作栏里编辑或删除。",
            },
          ],
        },
        {
          id: "selection",
          title: "框选",
          items: [
            "选择模式下按住 Shift 拖动即可框选多个元素。“选择”旁的 ⌄ 用来切换框选范围：全部、仅顶点或仅边。",
            "Ctrl（Mac 为 ⌘）+ Shift + 拖动仅选择顶点；Ctrl（Mac 为 ⌘）+ Alt + 拖动仅选择边。",
          ],
        },
        {
          id: "labels",
          title: "编辑标签和权重",
          text: "双击顶点或边，或选中一个后按 F2。按 Enter 确认，按 Esc 取消。在手机上，选中后点操作栏中的铅笔图标。",
        },
      ],
    },
    {
      id: "appearance",
      navTitle: "颜色与设置",
      title: "修改颜色、标签和图设置",
      description: "给部分元素上色，或切换成有向图、带权图。",
      subsections: [
        {
          id: "colors",
          title: "顶点和边的颜色",
          text: "选中一个或多个顶点或边，在下方操作栏中选择颜色。每按一次 C 换一种颜色。",
        },
        {
          id: "settings",
          title: "方向、权重和顶点编号",
          items: [
            "在“设置”中选择边的方向、是否带权，以及编号从 0 还是 1 开始。箭头大小和顶点标签也在这里设置。",
            "有向图中选中一条边即可反转方向；要反转所有边，用“设置”里的“反转全部边”。",
          ],
        },
        {
          id: "bends",
          title: "弯曲边",
          text: "“重置弯曲”可以撤销手动弯曲。右键菜单的“向左弯曲”“向右弯曲”也能弯曲边。",
        },
        {
          id: "grid",
          title: "对齐网格",
          text: "开启“吸附到网格”后，移动顶点时会自动对齐。",
        },
      ],
    },
    {
      id: "layouts",
      navTitle: "示例与布局",
      title: "试用示例并选择布局",
      description: "连接关系不变，只改变顶点的排列。",
      subsections: [
        {
          id: "samples",
          title: "选择示例",
          text: "在“加载”中点“使用示例”，试着搜索“DAG”。选“随机 DAG”，把顶点数设为 6、边数设为 8。点击“创建”会替换当前图。如果只需要输入数据，点“复制边列表”即可保留当前图。",
        },
        {
          id: "types",
          title: "选择布局",
          text: "选中一个顶点，点击“布局”→“树”，这个顶点就会成为根。下图是前面的带权树分别以顶点 1 和顶点 3 为根的结果。",
          items: [
            "可以先试“自动布局”，或用“圆形”“网格”规则排列。有向无环图用“DAG”，二分图用“二分图”。无法使用的布局会显示原因。",
            "“BFS 分层”按到起点的距离分层排列，“放射”把各层排成同心圆。先选中一个顶点，它就会作为起点。",
            "“SCC”把有向图按强连通分量分组。另外还有“直线”“同心圆”“消除重叠”。",
          ],
        },
        {
          id: "overlap",
          title: "避免边重叠",
          text: "开启“错开重叠的边”后，穿过顶点的边会尽量自动绕开。仍有重叠时，移动顶点或手动弯曲边即可。",
        },
        {
          id: "undo",
          title: "恢复原来的布局",
          text: "“撤销”可回到上一次的布局。大型图无法使用部分布局。",
        },
      ],
    },
    {
      id: "tikz",
      navTitle: "用 TikZ 编辑",
      title: "用 TikZ 代码编辑图",
      description: "图也可以用 TikZ 代码编辑。改动其中一方，另一方也会更新。",
      subsections: [
        {
          id: "switch",
          title: "打开并编辑代码",
          navTitle: "打开方法",
          steps: [
            {
              title: "打开代码",
              description:
                "在“导出”中选择“TikZ (TeX)”，再点击“编辑 TikZ”，也可以按 T 键。在电脑上，代码显示在图的左侧；在手机上，代码会取代图。",
            },
            {
              title: "修改代码或图",
              description:
                "改动坐标、标签或边，图会随之变化。移动顶点时，代码中的坐标也会改变。选中的顶点和边所在的行会高亮显示。",
            },
            {
              title: "关闭代码",
              description:
                "点击“×”或按 T 键，回到只有图的画面。在图上编辑时，代码中的注释和格式会保留。两边的改动都可以用“撤销”取消。",
            },
          ],
        },
        {
          id: "paste",
          title: "打开已有的 TikZ 代码",
          navTitle: "打开 TikZ",
          text: "把从 `\\begin{tikzpicture}` 到 `\\end{tikzpicture}` 的内容粘贴到“加载”或 TikZ 面板。如果粘贴整篇文档，会读取其中的第一张图。`\\foreach`、`scope`、`right=of` 这样的相对位置以及自定义样式都能识别。",
        },
        {
          id: "mistakes",
          title: "有未写完或写错的行时",
          navTitle: "修改错误",
          text: "如果某一行无法识别，会显示行号和修改方法。图保持原样，改好后就会更新。如果没改完就关闭代码，图的左上角会出现“未完成的 TikZ”，点击它即可继续。想放弃这些改动时，点击“恢复为图的状态”。",
        },
        {
          id: "limits",
          title: "图中不显示的内容",
          text: "`grid`、填充的图形、虚线和线宽不会显示在图中，但会原样留在代码里。如果在图上移动用 `\\foreach` 排列的某个顶点，这部分会改写成每行一个 `\\node`。",
        },
      ],
    },
    {
      id: "export",
      navTitle: "导出与保存",
      title: "选择格式导出",
      description: "以后还要编辑就用 JSON，作为图片分享就用 PNG。",
      subsections: [
        {
          id: "json",
          title: "用 JSON 保存以便再编辑",
          navTitle: "JSON",
          text: "在“导出”中选择“JSON”，保存为 .json 文件。顶点、边、标签、位置、颜色、弯曲和设置都会保留，之后从“加载”打开即可继续。",
        },
        {
          id: "png",
          title: "用 PNG 分享图像",
          navTitle: "PNG",
          text: "在“PNG”中选择范围（整张图或当前视图）、背景和长边长度，看过预览后保存或复制。留白以及按当前缩放或固定画布输出，可在“更多选项”中设置。",
        },
        {
          id: "text",
          title: "只导出连接关系时用文本",
          navTitle: "文本",
          text: "在“导出”中选择边列表、邻接表或邻接矩阵。位置、颜色和弯曲不会导出，自定义标签可能变成编号。若该格式表示不了某些边或权重，请改用 JSON 或对应的边列表。",
        },
        {
          id: "tikz",
          title: "放进 TeX 文档时用 TikZ",
          navTitle: "TikZ",
          text: "选择“TikZ (TeX)”，复制代码或保存为 .tex 文件，之后可从“加载”打开。需要的宏包写在代码开头的注释里。中文等标签需要支持这些字符的引擎和字体。",
        },
        {
          id: "autosave",
          title: "自动保存和备份",
          text: "编辑内容会自动保存在当前浏览器的本地存储中。保存失败或与其他标签页冲突时，请导出 JSON 留一份副本。JSON 不包含撤销历史和缩放状态。",
        },
      ],
    },
    {
      id: "shortcuts",
      navTitle: "键盘快捷键",
      title: "使用键盘操作",
      description: "以下快捷键适用于画布。在 Mac 上，Ctrl 对应 ⌘，Alt 对应 ⌥。",
      subsections: [
        {
          id: "keys",
          title: "快捷键列表",
          shortcuts: true,
        },
        {
          id: "clipboard",
          title: "关于复制与粘贴",
          text: "Ctrl / ⌘ + C、X、V 用于在编辑器内复制、剪切、粘贴顶点和边。题目等外部文本请粘贴到“加载”。",
        },
      ],
    },
    {
      id: "touch",
      navTitle: "视图与触控",
      title: "移动视图并在手机上编辑",
      description: "在手机上，点右下角的滑块图标即可打开“布局”和“设置”。",
      subsections: [
        {
          id: "pan",
          title: "平移和缩放",
          text: "拖动画布空白处即可平移。手机上用双指缩放和平移。",
        },
        {
          id: "edit",
          title: "轻触和拖动编辑",
          items: [
            "“顶点”模式下轻触空白处添加顶点，“边”模式下依次轻触两个顶点来连接。",
            "“选择”模式下轻触顶点或边会出现操作栏，可以改颜色、改标签或删除。拖动可移动顶点或弯曲边。",
          ],
        },
        {
          id: "fit",
          title: "显示整张图",
          text: "点击右下角的“适应视图”或按 Shift+1 即可显示全图。在手机上，图移出屏幕时，右下角会出现此按钮。",
        },
      ],
    },
  ],
  faqTitle: "常见问题",
  faq: [
    {
      question: "为什么加载结果与预期不同？",
      answer:
        "先手动选定格式，再检查首行的顶点数和边数、每行的列数，以及编号从 0 还是 1 开始。应用前看一下警告和预览。有向或无向在“设置”中切换。",
    },
    {
      question: "图保存在哪里？",
      answer:
        "保存在当前浏览器的本地存储中。不会上传到服务器，也不会同步到其他浏览器或设备。清除本站数据会一并删除，重要的图请导出 JSON。",
    },
    {
      question: "自动保存失败或与另一个标签页冲突怎么办？",
      answer:
        "当前内容仍在屏幕上。先用“保存当前的图”下载一份。保存失败可点重试；与其他标签页冲突时，比较内容后再选“使用另一个标签页的图”。无法自动保存时，边编辑边保存 JSON 文件。",
    },
    {
      question: "图的大小有上限吗？",
      answer:
        "最多 1,000 个顶点、5,000 条边。标签等文本最多 256 个字符，粘贴的文本最多 1,000,000 个字符，JSON 最多 2,000,000 个字符。大型图无法使用部分布局，自动布线后也可能残留少量重叠。",
    },
    {
      question: "无法复制图像或文本怎么办？",
      answer:
        "可能是浏览器的剪贴板权限限制了复制。请改为保存 PNG，或把文本下载为文件。如果所选格式表示不了这张图，换成 JSON 等格式。",
    },
    {
      question: "看不到图怎么办？",
      answer:
        "只是跑出屏幕的话，用适应视图即可找回。出现显示错误时，先保存 JSON 再重试。示例加载失败也能重试，或回到粘贴界面继续。",
    },
    {
      question: "需要付费或注册吗？",
      answer: "免费，无需注册。源代码在 GitHub 上公开。",
    },
  ],
};

export const examples: GuideExampleCopy = {
  heading: "输入示例",
  navTitle: "输入示例与图形",
  examples: [
    {
      navTitle: "边列表",
      title: "用边列表绘制图形",
      description:
        "格式为“带顶点数和边数的边列表”。第一行 `4 4` 是顶点数和边数，之后每行是一条边。",
      result: "4 个顶点、4 条边：1–2、2–3、2–4 和 3–4。",
    },
    {
      navTitle: "邻接矩阵",
      title: "将邻接矩阵转换为图形",
      description:
        "加载前在“设置”中选择“从 1 开始编号”，使编号和图中一致。第一行 `0 1 1` 表示顶点 1 与 2、3 相连。",
      result: "3 个顶点、3 条边组成三角形，每对顶点之间都有连接。",
    },
    {
      navTitle: "带权树",
      title: "绘制带权树",
      description:
        "格式为“带顶点数和边数的边列表”，第三列是权重。选中顶点 1，再选择“布局”→“树”，让它成为根节点。",
      result: "4 个顶点、3 条边的树：1–2 的权重为 5，1–3 为 2，3–4 为 7。",
    },
  ],
};
