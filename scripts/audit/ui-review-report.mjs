import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const input = process.env.INPUT_DIR ?? "/tmp/graph-editor-ui-review";
const output = process.env.OUTPUT_DIR ?? path.join(input, "report");
const phases = ["before", "after"];

async function readPhase(phase) {
  const manifest = JSON.parse(
    await readFile(path.join(input, phase, "manifest.json"), "utf8"),
  );
  if (manifest.errors.length) throw new Error(`Page errors in ${phase}`);
  if (!manifest.results.length)
    throw new Error(`No ${phase} screenshots in ${input}`);
  const records = new Map();
  for (const record of manifest.results) {
    const { file, locale, theme, width, height, state } = record;
    if (
      !/^[a-zA-Z0-9-]+[.]png$/.test(file) ||
      file !== `${locale}-${theme}-${width}x${height}-${state}.png` ||
      records.has(file)
    )
      throw new Error(`Invalid or duplicate screenshot in ${phase}: ${file}`);
    records.set(file, record);
  }
  return records;
}

const [before, after] = await Promise.all(phases.map(readPhase));
const records = [...before.values()].map((record) => {
  const updated = after.get(record.file);
  if (!updated) throw new Error(`Missing after screenshot: ${record.file}`);
  return { ...record, before: record, after: updated };
});
if (after.size !== before.size)
  throw new Error("Extra after screenshots without a matching baseline");
const remaining = records.filter(
  ({ after: result }) =>
    result.offscreen.length ||
    result.clipped.length ||
    result.horizontalOverflow,
);
if (remaining.length)
  throw new Error(
    `Remaining geometry findings: ${remaining.map((record) => record.file).join(", ")}`,
  );

for (const phase of phases) {
  await mkdir(path.join(output, phase), { recursive: true });
  for (let start = 0; start < records.length; start += 32) {
    await Promise.all(
      records
        .slice(start, start + 32)
        .map(({ file }) =>
          copyFile(
            path.join(input, phase, file),
            path.join(output, phase, file),
          ),
        ),
    );
  }
}
const names = {
  empty: "初期画面",
  "import-empty": "読み込み・空欄",
  "import-valid": "読み込み・有効な入力",
  "import-invalid": "読み込み・警告",
  samples: "サンプル一覧",
  "samples-search": "サンプル検索",
  "samples-empty": "検索結果なし",
  graph: "グラフ表示",
  "node-selected": "頂点選択",
  "node-edit": "ラベル編集",
  "context-menu": "右クリックメニュー",
  "multi-selected": "複数選択",
  layouts: "配置",
  settings: "設定",
  menu: "モバイルの配置・設定",
  export: "辺リストの書き出し",
  "export-json": "JSON 書き出し",
  "export-tikz": "TikZ 書き出し",
  png: "PNG プレビュー",
  "app-menu": "アプリメニュー",
  shortcuts: "ショートカット",
  "draw-node": "頂点を描く",
  "draw-edge": "辺を描く",
};

function values(key) {
  const entries = [...new Set(records.map((record) => record[key]))];
  return key === "width" || key === "height"
    ? entries.sort((a, b) => a - b)
    : entries;
}
const widths = values("width");
const states = values("state");
const screenshots = records.length * 2;
await writeFile(
  path.join(output, "manifest.json"),
  JSON.stringify({ widths, states, screenshots, records }, null, 2),
);

function filter(key, label) {
  const options = values(key).map(
    (value) =>
      `<option value="${value}">${key === "state" ? (names[value] ?? value) : value}</option>`,
  );
  return `<label>${label}<select name="${key}"><option value="">すべて</option>${options.join("")}</select></label>`;
}

const coverage = new Map();
function pair({ file, state, locale, theme, width, height }) {
  const condition = `${locale} / ${theme} / ${width} × ${height}`;
  coverage.set(condition, (coverage.get(condition) ?? 0) + 1);
  const title = names[state] ?? state;
  const images = phases.map((phase) => {
    const label = phase === "before" ? "変更前" : "変更後";
    return `<a href="${phase}/${file}">${label}<img src="${phase}/${file}" loading="lazy" alt="${title} ${condition} ${label}"></a>`;
  });
  return `<article data-state="${state}" data-locale="${locale}" data-theme="${theme}" data-width="${width}" data-height="${height}">
    <h2>${title}</h2><p>${condition}</p><div class="images">${images.join("")}</div>
  </article>`;
}

const gallery = records.map(pair).join("\n");
const markup = `<!doctype html>
<html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Graph Editor UIレビュー</title>
<style>
  body { max-width: 1500px; margin: auto; padding: 1rem; background: #f5f7fb; color: #16243b; font: 1rem/1.6 system-ui, sans-serif }
  form { position: sticky; top: 0; display: flex; flex-wrap: wrap; align-items: end; gap: .75rem; padding: .75rem 0; background: #f5f7fb }
  label { display: grid; font-size: .875rem }
  select, button { font: inherit; min-height: 40px; background: white; border: 1px solid #9da9bd; border-radius: .5rem; padding: .5rem }
  a { color: #17499c }
  .gallery, .images { display: grid; gap: 1rem }
  .gallery { grid-template-columns: repeat(auto-fit, minmax(min(100%, 400px), 1fr)) }
  .images { grid-template-columns: 1fr 1fr }
  article { padding: 1rem; background: white; border: 1px solid #dfe6f0; border-radius: .75rem }
  h2 { font-size: 1.125rem; margin: 0 }
  img { display: block; width: 100%; height: 320px; object-fit: contain; object-position: top; margin-top: .5rem; background: #eef2f7 }
</style>
<main>
<h1>Graph Editor UIレビュー</h1>
<p>変更前後の画像を選ぶと原寸で表示します。<a href="manifest.json">撮影・検査データ（JSON）</a></p>
<details><summary>撮影条件と状態数</summary><ul>
${[...coverage].map(([condition, count]) => `<li>${condition} · ${count}状態</li>`).join("")}
</ul></details>
<form>
  ${filter("state", "画面の状態")}${filter("width", "横幅")}${filter("height", "高さ")}
  ${filter("theme", "テーマ")}${filter("locale", "言語")}
  <button type="reset">条件をクリア</button>
</form>
<p aria-live="polite" id="count">${records.length}条件・${screenshots}枚</p>
<div class="gallery">${gallery}</div>
</main>
<script>
  const form = document.querySelector("form");
  const cards = document.querySelectorAll("article");
  function render() {
    const filters = [...new FormData(form)];
    let count = 0;
    for (const card of cards) {
      card.hidden = filters.some(([key, value]) => value && card.dataset[key] !== value);
      if (!card.hidden) count++;
    }
    document.getElementById("count").textContent = count + "条件・" + count * 2 + "枚";
  }
  form.addEventListener("change", render);
  form.addEventListener("reset", () => requestAnimationFrame(render));
</script>
</html>`;
await writeFile(path.join(output, "index.html"), markup);
console.log(
  JSON.stringify(
    {
      output,
      screenshots,
      widths,
      states: states.length,
      remainingFindings: remaining.length,
    },
    null,
    2,
  ),
);
