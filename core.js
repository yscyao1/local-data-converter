/* SPDX-License-Identifier: MIT */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.LocalData = api;
})(typeof globalThis === "undefined" ? this : globalThis, function () {
  "use strict";

  const MAX_TEXT = 2_000_000;
  const MAX_ROWS = 100_000;
  const MAX_COLUMNS = 1_000;
  const MAX_CELLS = 500_000;

  class DataError extends Error {
    constructor(message) { super(message); this.name = "DataError"; }
  }

  function checkText(input) {
    if (typeof input !== "string") throw new DataError("输入必须为文本。");
    if (input.length > MAX_TEXT) throw new DataError("输入超过 200 万字符上限，请拆分文件。");
    return input.charCodeAt(0) === 0xFEFF ? input.slice(1) : input;
  }

  function readJSON(input) {
    const text = checkText(input);
    if (!text.trim()) throw new DataError("请输入 JSON 内容。");
    try { return { text, value: JSON.parse(text) }; }
    catch (e) { throw new DataError("JSON 格式错误：" + e.message); }
  }

  // Syntax is first validated by JSON.parse. Then only insignificant whitespace
  // is changed, so large numeric literals, duplicate keys and escape sequences are preserved.
  function formatJSON(input, indentation = 2) {
    const { text } = readJSON(input);
    const step = Math.round(Number(indentation));
    if (![0, 2, 4].includes(step)) throw new DataError("缩进仅支持 0、2 或 4 个空格。");
    let quoted = false, escaped = false, depth = 0;
    const chunks = [];
    const indent = () => "\n" + " ".repeat(depth * step);
    let outputLength = 0;
    const push = (chunk) => {
      outputLength += chunk.length;
      if (outputLength > MAX_TEXT * 4) throw new DataError("格式化结果过大，请改用压缩模式或拆分输入。");
      chunks.push(chunk);
    };
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        push(c);
        if (escaped) escaped = false;
        else if (c === "\\") escaped = true;
        else if (c === '"') quoted = false;
        continue;
      }
      if (/[ \r\n\t]/.test(c)) continue;
      if (c === '"') { quoted = true; push(c); continue; }
      if (!step) { push(c); continue; }
      if (c === "{" || c === "[") {
        push(c); depth++;
        let j = i + 1;
        while (/[ \r\n\t]/.test(text[j] || "")) j++;
        const closing = c === "{" ? "}" : "]";
        if (text[j] !== closing) push(indent());
      } else if (c === "}" || c === "]") {
        depth--;
        let j = i - 1;
        while (/[ \r\n\t]/.test(text[j] || "")) j--;
        const opening = c === "}" ? "{" : "[";
        if (text[j] !== opening) push(indent());
        push(c);
      } else if (c === ",") { push(c); push(indent()); }
      else if (c === ":") push(": ");
      else push(c);
    }
    return chunks.join("");
  }

  function ensureDelimiter(delimiter) {
    if (delimiter !== "," && delimiter !== "\t") throw new DataError("分隔符仅支持逗号和制表符。");
  }

  // RFC 4180-style parser. CRLF, LF, CR and newlines inside quoted fields all work.
  // Deliberately rejects malformed quotes instead of guessing and silently altering data.
  function parseDelimited(input, delimiter = ",") {
    ensureDelimiter(delimiter);
    const text = checkText(input);
    if (text === "") return [];
    const result = [];
    let row = [], field = "", quoted = false, afterQuote = false, cells = 0;
    let line = 1, column = 1, pending = false;

    function pushField() {
      cells++;
      if (cells > MAX_CELLS || row.length >= MAX_COLUMNS) throw new DataError("数据过多：最多 50 万单元格，每行最多 1000 列。");
      row.push(field); field = ""; afterQuote = false; pending = true;
    }
    function pushRow() {
      pushField();
      if (result.length >= MAX_ROWS) throw new DataError("数据超过 10 万行上限。");
      result.push(row); row = []; pending = false;
    }
    function fail(message) { throw new DataError("第 " + line + " 行，第 " + column + " 字符：" + message); }

    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; column++; }
          else { quoted = false; afterQuote = true; }
        } else {
          field += c;
          if (c === "\n" || (c === "\r" && text[i + 1] !== "\n")) { line++; column = 0; }
        }
        column++;
        continue;
      }
      if (c === delimiter) { pushField(); column++; continue; }
      if (c === "\r" || c === "\n") {
        pushRow();
        if (c === "\r" && text[i + 1] === "\n") i++;
        line++; column = 1; continue;
      }
      if (afterQuote) fail("闭合引号后只能接分隔符或换行。");
      if (c === '"') {
        if (field !== "") fail("字段中间存在未转义的双引号。");
        quoted = true; pending = true;
      } else { field += c; pending = true; }
      column++;
    }
    if (quoted) fail("字段的双引号未闭合。");
    // A final line break does not introduce a new phantom record.
    if (pending || row.length || field.length || afterQuote) pushRow();
    return result;
  }

  function validateWidth(rows) {
    if (!rows.length) return 0;
    const width = rows[0].length;
    for (let i = 1; i < rows.length; i++) {
      if (rows[i].length !== width) throw new DataError("第 " + (i + 1) + " 条记录有 " + rows[i].length + " 列，预期 " + width + " 列。请补齐缺失字段或移除多余字段。");
    }
    return width;
  }

  function delimitedToJSON(input, delimiter = ",", header = true) {
    const rows = parseDelimited(input, delimiter);
    const width = validateWidth(rows);
    if (!rows.length) return { value: [], table: { headers: [], rows: [] } };
    let headers, data, value;
    if (header) {
      headers = rows[0].slice(); data = rows.slice(1);
      const seen = new Set();
      for (const col of headers) {
        if (!col.trim()) throw new DataError("标题行包含空列名。请填写列名，或取消“首行是列名”。");
        if (seen.has(col)) throw new DataError("标题行存在重复列名：" + col);
        seen.add(col);
      }
      // Object.fromEntries defines own data properties even for __proto__.
      value = data.map(row => Object.fromEntries(headers.map((key, i) => [key, row[i]])));
    } else {
      headers = Array.from({ length: width }, (_, i) => "列 " + (i + 1));
      data = rows;
      value = data;
    }
    return { value, table: { headers, rows: data } };
  }

  function valueToCell(value) {
    if (value === null || value === undefined) return "";
    function checkNumber(number) {
      if (!Number.isFinite(number) || (Number.isInteger(number) && !Number.isSafeInteger(number))) {
        throw new DataError("JSON 数值超出 JavaScript 安全整数或有限数值范围；请将精确数值写为字符串后再转表格。");
      }
    }
    if (typeof value === "object") return JSON.stringify(value, (_, child) => {
      if (typeof child === "number") checkNumber(child);
      return child;
    });
    if (typeof value === "number") checkNumber(value);
    return String(value);
  }

  function jsonTable(value) {
    if (!Array.isArray(value)) throw new DataError("转换为表格时，JSON 顶层必须是数组。");
    if (value.length > MAX_ROWS) throw new DataError("数据超过 10 万行上限。");
    if (!value.length) return { headers: [], rows: [], objectRows: false };
    const isArray = Array.isArray(value[0]);
    const isObject = !isArray && value[0] !== null && typeof value[0] === "object";
    if (!isArray && !isObject) throw new DataError("数组元素必须全部为对象或全部为数组。");
    for (const element of value) {
      const valid = isArray ? Array.isArray(element) : (element !== null && typeof element === "object" && !Array.isArray(element));
      if (!valid) throw new DataError("数组元素类型混合：请勿混用对象、数组或标量。");
    }
    let headers, rows;
    if (isArray) {
      const width = validateWidth(value);
      if (!width) throw new DataError("数组行不能为空。");
      if (width > MAX_COLUMNS || width * value.length > MAX_CELLS) throw new DataError("数据过多：最多 50 万单元格，每行最多 1000 列。");
      headers = Array.from({ length: width }, (_, i) => "列 " + (i + 1));
      rows = value.map(row => row.map(valueToCell));
    } else {
      const keys = new Set();
      for (const obj of value) {
        for (const key of Object.keys(obj)) {
          keys.add(key);
          if (keys.size > MAX_COLUMNS || keys.size * value.length > MAX_CELLS) throw new DataError("数据过多：最多 50 万单元格，每行最多 1000 列。");
        }
      }
      headers = Array.from(keys);
      if (!headers.length) throw new DataError("对象数组没有列名。");
      rows = value.map(obj => headers.map(key => Object.prototype.hasOwnProperty.call(obj, key) ? valueToCell(obj[key]) : ""));
    }
    return { headers, rows, objectRows: isObject };
  }

  // Leading spreadsheet formula markers, including leading whitespace, can execute
  // formulas when opened in a spreadsheet. Prefix an apostrophe by default.
  function protectCell(text) {
    return /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(text) ? "'" + text : text;
  }

  function encodeDelimited(table, delimiter = ",", options = {}) {
    ensureDelimiter(delimiter);
    const safe = options.protect !== false;
    const header = options.header !== false;
    const rows = header ? [table.headers, ...table.rows] : table.rows;
    let protectedCells = 0;
    const escape = (value) => {
      let field = String(value ?? "");
      if (safe) {
        const next = protectCell(field);
        if (next !== field) { protectedCells++; field = next; }
      }
      if (field === "" || field.includes(delimiter) || /["\r\n]/.test(field)) return '"' + field.replace(/"/g, '""') + '"';
      return field;
    };
    const parts = [];
    let length = 0;
    for (const row of rows) {
      const part = row.map(escape).join(delimiter);
      length += part.length + 2;
      if (length > MAX_TEXT * 4) throw new DataError("输出超过 800 万字符上限，请拆分数据。");
      parts.push(part);
    }
    return { text: parts.join("\r\n"), protectedCells };
  }

  function convert(input, mode, options = {}) {
    if (mode === "format" || mode === "minify" || mode === "validate") {
      const { value } = readJSON(input);
      let table = null;
      if (Array.isArray(value)) {
        try { table = jsonTable(value); } catch (_) { /* valid non-tabular JSON */ }
      }
      const output = mode === "validate" ? checkText(input) : formatJSON(input, mode === "minify" ? 0 : (options.indent ?? 2));
      return { text: output, table, extension: "json", message: mode === "validate" ? "JSON 语法有效，输出保留原文。" : "JSON 转换完成。" };
    }
    if (mode === "csv-json" || mode === "tsv-json") {
      const { value, table } = delimitedToJSON(input, mode === "csv-json" ? "," : "\t", options.header !== false);
      const text = JSON.stringify(value, null, Number(options.indent) === 4 ? 4 : 2);
      if (text.length > MAX_TEXT * 4) throw new DataError("JSON 输出过大，请拆分数据。");
      return { text, table, extension: "json", message: "转换完成；CSV/TSV 字段按文本保留（不自动猜测数字或日期）。" };
    }
    if (mode === "json-csv" || mode === "json-tsv") {
      const table = jsonTable(readJSON(input).value);
      const extension = mode === "json-csv" ? "csv" : "tsv";
      const { text, protectedCells } = encodeDelimited(table, extension === "csv" ? "," : "\t", {
        header: options.header !== false, protect: options.protect !== false
      });
      return { text, table, extension, message: "转换完成。" + (protectedCells ? " 已为 " + protectedCells + " 个可能触发电子表格公式的单元格添加前导单引号。" : ""), protectedCells };
    }
    throw new DataError("不支持的转换方式。");
  }

  return { MAX_TEXT, DataError, readJSON, formatJSON, parseDelimited, delimitedToJSON, jsonTable, encodeDelimited, convert, protectCell };
});
