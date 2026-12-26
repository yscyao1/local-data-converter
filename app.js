/* SPDX-License-Identifier: MIT */
(function () {
  "use strict";
  const Data = window.LocalData;
  const el = (id) => document.getElementById(id);
  const operation = el("operation"), input = el("input"), output = el("output");
  let lastResult = null;
  const labels = {
    format: ["JSON", "JSON"], minify: ["JSON", "JSON"], validate: ["JSON", "JSON"],
    "csv-json": ["CSV", "JSON"], "tsv-json": ["TSV", "JSON"],
    "json-csv": ["JSON", "CSV"], "json-tsv": ["JSON", "TSV"]
  };
  const examples = {
    json: '[{"工具":"本地数据转换器","类别":"数据整理","用户数":3,"备注":"无需上传"},{"工具":"截图编辑器","类别":"图像","用户数":7,"备注":"支持 PNG, JPEG"}]',
    csv: '工具,类别,备注\r\n本地数据转换器,数据整理,无需上传\r\n截图编辑器,图像,"支持 PNG, JPEG"\r\n文本工具,整理,"含有 ""引号"" 的内容"',
    tsv: '工具\t类别\t备注\n本地数据转换器\t数据整理\t无需上传\n截图编辑器\t图像\t支持 PNG, JPEG'
  };

  function notice(message, state = "") {
    el("announcement").textContent = message;
    el("announcement").dataset.state = state;
  }

  function counts() {
    el("input-count").textContent = input.value.length.toLocaleString("zh-CN") + " 字符";
    el("output-count").textContent = output.value.length.toLocaleString("zh-CN") + " 字符";
  }

  function preview(table) {
    const holder = el("table-holder");
    holder.replaceChildren();
    const empty = (message) => {
      const p = document.createElement("p");
      p.className = "empty"; p.textContent = message; holder.append(p);
    };
    if (!table || !table.headers.length) {
      el("table-info").textContent = "暂无表格";
      el("table-limit").textContent = "表格仅用于快速检查；实际下载文件包含完整结果。";
      empty("暂无二维表格可预览；转换结果仍可在上方查看。");
      return;
    }
    const maxRows = 25, maxCols = 12, maxCellChars = 160;
    const columnCount = Math.min(table.headers.length, maxCols);
    const rowCount = Math.min(table.rows.length, maxRows);
    el("table-info").textContent = table.rows.length.toLocaleString("zh-CN") + " 行 × " + table.headers.length.toLocaleString("zh-CN") + " 列";
    el("table-limit").textContent = "预览最多 25 行、12 列，每个单元格最多显示 160 字符；下载文件不受预览限制。" + (lastResult && lastResult.protectedCells ? " 防公式注入的单引号仅在导出文件中显示。" : "");
    const node = document.createElement("table"), caption = document.createElement("caption");
    caption.textContent = "转换后的数据预览"; node.append(caption);
    const head = document.createElement("thead"), heading = document.createElement("tr");
    table.headers.slice(0, columnCount).forEach((title) => {
      const th = document.createElement("th");
      th.scope = "col"; th.textContent = String(title).slice(0,maxCellChars); heading.append(th);
    });
    head.append(heading); node.append(head);
    const body = document.createElement("tbody");
    for (let i = 0; i < rowCount; i++) {
      const tr = document.createElement("tr");
      for (let j = 0; j < columnCount; j++) {
        const td = document.createElement("td");
        const cell = String(table.rows[i][j] ?? "");
        td.textContent = cell.length > maxCellChars ? cell.slice(0, maxCellChars) + "…" : cell;
        tr.append(td);
      }
      body.append(tr);
    }
    node.append(body); holder.append(node);
  }

  function invalidate(message = "") {
    lastResult = null; output.value = "";
    el("copy").disabled = true; el("download").disabled = true;
    el("output-info").textContent = "等待处理"; counts(); preview(null);
    if (message) notice(message);
  }

  function syncMode() {
    const mode = operation.value;
    const [source, target] = labels[mode];
    el("input-format").textContent = source;
    el("output-format").textContent = target;
    input.placeholder = "在这里粘贴 " + source + "，或导入本地文件…";
    el("indent-wrap").hidden = !["format","csv-json","tsv-json"].includes(mode);
    el("header-wrap").hidden = !mode.includes("-");
    el("header-wrap").querySelector("span").textContent = mode.startsWith("json-") ? "导出列名" : "首行是列名";
    el("protect-wrap").hidden = !mode.startsWith("json-");
    invalidate("已切换转换方式。点击“转换 / 验证”继续。");
  }

  function run() {
    invalidate();
    if (input.value === "") { notice("请先输入数据、导入文件或载入示例。", "error"); input.focus(); return; }
    try {
      lastResult = Data.convert(input.value, operation.value, {
        indent: Number(el("indent").value),
        header: el("header-row").checked,
        protect: el("protect").checked
      });
      output.value = lastResult.text; el("copy").disabled = false; el("download").disabled = false;
      el("output-info").textContent = lastResult.extension.toUpperCase() + " · 已处理";
      counts(); preview(lastResult.table); notice(lastResult.message, "success");
    } catch (error) {
      notice(error.message || "转换失败，请检查输入格式。", "error");
      el("output-info").textContent = "处理失败";
    }
  }

  operation.addEventListener("change", syncMode);
  input.addEventListener("input", () => { invalidate("数据已修改，请重新转换。"); });
  ["indent", "header-row", "protect"].forEach(id => el(id).addEventListener("change", () => invalidate("转换选项已修改，请重新转换。")));
  el("run").addEventListener("click", run);
  el("example").addEventListener("click", () => {
    input.value = examples[labels[operation.value][0].toLowerCase()];
    invalidate(); run();
  });
  el("clear").addEventListener("click", () => { input.value = ""; invalidate("内容已清空。"); input.focus(); });
  el("open").addEventListener("click", () => el("file").click());
  el("file").addEventListener("change", async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    try {
      if (file.size > 8_000_000) throw new Error("文件超过 8 MB 上限，请拆分文件。");
      let text;
      try { text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()); }
      catch (_) { throw new Error("文件不是有效的 UTF-8 编码，请保存为 UTF-8 后重新导入。"); }
      if (text.length > Data.MAX_TEXT) throw new Error("文件超过 200 万字符上限，请拆分文件。");
      input.value = text; invalidate("已导入 " + file.name + "。确认转换方式后点击转换。");
    } catch (error) { notice(error.message || "读取文件失败。", "error"); }
    finally { event.target.value = ""; }
  });
  el("copy").addEventListener("click", async () => {
    if (!lastResult) return;
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(output.value);
      notice("结果已复制。", "success");
    } catch (_) {
      output.focus(); output.select();
      notice("当前环境不支持自动复制。已选中结果，请手动复制。");
    }
  });
  el("download").addEventListener("click", () => {
    if (!lastResult) return;
    const ext = lastResult.extension;
    const mime = ext === "json" ? "application/json" : ext === "csv" ? "text/csv" : "text/tab-separated-values";
    const blob = new Blob([output.value], { type: mime + ";charset=utf-8" });
    const url = URL.createObjectURL(blob), link = document.createElement("a");
    link.href = url; link.download = "converted-data." + ext; document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    notice("已创建本地下载文件。", "success");
  });
  document.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") { event.preventDefault(); run(); }
  });
  counts();
})();
