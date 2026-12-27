# Local Data Converter · 本地数据工作台

**[在线试用（无需安装）](https://yscyao.com/tools/data/)** · [Try online](https://yscyao.com/tools/data/)（也可继续下载或克隆并离线使用。）

一个不需要安装软件、不调用外部 API 的 JSON / CSV / TSV 工具。直接在浏览器中完成转换、检查与下载，适合日常数据清洗、开发调试和表格整理。

**MIT License · JavaScript · No dependencies**

> 下载或克隆代码后，打开 `index.html` 即可使用。浏览器不会上传你输入的任何数据。

## 功能

| 工具 | 说明 |
|---|---|
| JSON 美化 / 压缩 | 2 或 4 空格缩进，一键压缩。只修改结构外的空白，不改变数字字面量、字符串转义或重复的键。 |
| JSON 语法验证 | 通过浏览器原生 JSON 解析器定位常见语法错误；有效时原样显示输入（去除可选的 BOM）。 |
| CSV / TSV → JSON | 支持 UTF-8 BOM、逗号 / 制表符、CRLF / LF / CR、转义双引号、引号内的换行。可选择是否把首行用作列名。字段按字符串保留。 |
| JSON → CSV / TSV | 接受对象数组或等宽二维数组。对象数组合并所有记录的键；缺失项与 null 变为空字段，嵌套数据输出为 JSON 文本。 |
| 表格预览 | 预览最多 25 行、12 列，每个单元格最多显示 160 字符，不影响完整结果。 |
| 本地文件操作 | 导入 UTF-8 文件、示例、复制结果、下载对应格式。支持 Ctrl/⌘ + Enter。 |
| 默认防公式注入 | 导出时为可能被常用电子表格解释为公式的内容加单引号，包括标题行；可手动关闭以保留原始文本。 |

## 开始使用

1. 将仓库下载为 ZIP 后解压，双击 `index.html`（不需要联网）。
2. 选择转换方式，将原始数据粘贴到左侧，也可以通过“导入”选择本地文件。
3. 设置缩进、首行列名和公式防护等适用选项，点击“转换 / 验证”。
4. 确认输出、表格预览和提示后，点击“复制”或“下载”。

如浏览器对 `file://` 的复制功能有限制，工具会自动选中输出，可手动复制。也可以使用 Python 自带的本地静态服务器：

```bash
python3 -m http.server 8000
# 在自己的电脑上访问 http://localhost:8000/
```

## 转换示例

选择 CSV → JSON，保留“首行是列名”：

```csv
name,id,notes
小姚,0007,"支持 JSON, CSV"
```

输出：

```json
[
  {
    "name": "小姚",
    "id": "0007",
    "notes": "支持 JSON, CSV"
  }
]
```

选择 JSON → CSV，输入：

```json
[
  {"name":"测试","amount":"12.50"},
  {"name":"样例","notes":"含有逗号, 引号"}
]
```

输出（合并对象键；空值输出为 `""`）：

```csv
name,amount,notes
测试,12.50,""
样例,"","含有逗号, 引号"
```

## 隐私、数据边界与兼容性

- 应用源码不包含远程库、遥测、网络请求或服务端接口；输入与结果仅保存在当前页面内存中，不写入本地存储。关闭页面会丢失未保存数据。
- JSON 美化与压缩保留原始数字字面量；表格模式基于 JavaScript JSON 解析，重复键只保留最后值，小数可能发生精度舍入，超出安全整数范围或非有限的数值会报错。需要精确数据时，请把它写为字符串。
- CSV/TSV 不自动识别数字、日期、true 或 null，以免丢失前导零等文本内容。格式转换并非无损逆运算：null/缺失值转为空字符串，嵌套值转为 JSON 文本。
- 解析时严格处理引号（闭合引号后不得出现多余空格），拒绝列数不一致、空列名或重复列名。空行视为数据记录，不会默默删除。CSV/TSV 仅支持逗号或制表符；其他分隔符应先转换为这两种之一。
- 为避免页面卡顿，输入限制 200 万 UTF-16 字符、文件不超过 8 MB；表格最多 10 万行、每行最多 1000 列、总计 50 万单元格。输出最多 800 万字符。
- 公式防护默认开启，为以 `=`、`+`、`-`、`@` 或制表/换行等开头的字段（包括部分前导空白）加单引号。某些正常负数文本也会被保护。预览仍显示原始值，实际结果包含前缀。它不能保证所有表格软件及二次保存后都安全；不要在不受信任的表格中启用外部数据、宏或自动公式执行。关闭防护仅适用于信任的输入。
- 下载统一为 UTF-8 文本。某些旧版电子表格应用需要通过“导入文本”选择 UTF-8 编码。
- 面向现代浏览器（ES2020+）；复制功能依赖 Clipboard API，失败时提供手动复制方式。

## 开发与测试

没有运行时依赖，也无须 `npm install`；只需 Node.js 18 或更新版本运行测试：

```bash
npm test
```

测试覆盖 JSON 格式、转义、BOM、CSV/TSV 多行数据、无效输入、原型键、精确数字、公式防护、文件导入、复制、下载及 UI 入口的转换和预览行为。UI 入口测试使用测试 DOM；不是跨浏览器视觉测试。

```text
index.html       页面结构
style.css        响应式布局
app.js           页面交互
core.js          无依赖转换逻辑（同时支持 Node.js）
icon.svg         图标
test/            自动测试
```

## English quick start

An offline, dependency-free browser utility for JSON pretty-printing, minification, validation, CSV/TSV ↔ JSON conversion and quick table previews.

1. Download/clone this repository and open `index.html` in a modern browser, or serve the directory locally.
2. Choose an operation, paste text or load a UTF-8 file, and click **转换 / 验证** (Convert/validate).
3. Preview results, then **复制** (Copy) or **下载** (Download).

CSV/TSV parsing preserves all cells as strings, including leading zeros. Malformed quotes, inconsistent row widths and invalid headers produce explicit errors. JSON formatting preserves original number lexemes; converting JSON to tables uses JavaScript values and has documented precision and type limits. Spreadsheet-formula mitigation is on by default, but is not a guarantee of safe spreadsheet behavior.

No external libraries, API keys, upload, server, telemetry or account required. Tests: `npm test` using Node 18+.

## License

MIT © 2026 Yao.
