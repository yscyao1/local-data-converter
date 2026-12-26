const { test } = require("node:test");
const assert = require("node:assert/strict");
const core = require("../core.js");

test("pretty / compact JSON preserve number literals, escaping and duplicate keys", () => {
  const raw = '  {"large":900719925474099312345,"str":"a \\n b \\"quoted\\"", "a":1, "a":2,"nested":[{}, [],true,null]}';
  const compact = core.formatJSON(raw,0);
  assert.equal(compact, '{"large":900719925474099312345,"str":"a \\n b \\"quoted\\"","a":1,"a":2,"nested":[{},[],true,null]}');
  const pretty = core.formatJSON(raw,4);
  assert.match(pretty,/\n {4}"large": 900719925474099312345/);
  assert.deepEqual(JSON.parse(pretty), JSON.parse(raw));
});
test("JSON errors and BOM", () => {
  assert.throws(() => core.readJSON(''), /请输入/);
  assert.throws(() => core.formatJSON('{"trailing":1,}'), /格式错误/);
  assert.equal(core.formatJSON('\uFEFF {"hello":1}',0), '{"hello":1}');
  assert.equal(core.convert('true',"validate").text,"true");
});
test("CSV supports quotes, commas, BOM, all line endings and embedded CRLF", () => {
  const csv = '\uFEFFname,notes\r\n"A, B","quoted ""word""\r\nmore"\n中文,保留\r最后,一行\r\n';
  assert.deepEqual(core.parseDelimited(csv), [["name","notes"],["A, B",'quoted "word"\r\nmore'],["中文","保留"],["最后","一行"]]);
});
test("CSV empty strings, trailing separators, quoted blank and no phantom record", () => {
  assert.deepEqual(core.parseDelimited('x,,\n"",y,\r\n'), [['x','',''],['','y','']]);
  assert.deepEqual(core.parseDelimited(''), []);
  assert.deepEqual(core.parseDelimited('""\n'), [['']]);
  assert.equal(core.encodeDelimited({headers:['field'],rows:[['']]},',',{header:false}).text,'""');
  assert.deepEqual(core.parseDelimited('\n\n'), [[''],['']]);
});
test("TSV supports quoted tabs and nested linebreaks", () => {
  assert.deepEqual(core.parseDelimited('"a\tb"\tc\r\n"d\ne"\tf',"\t"),[["a\tb","c"],["d\ne","f"]]);
});
test("invalid quoting produces useful errors", () => {
  for (const raw of ['x,"not closed', 'a,b"c', '"a"suffix,b', '"a" ,b']) assert.throws(() => core.parseDelimited(raw), /第 1 行/);
});
test("CSV headers, text preservation, duplicate and empty column validation", () => {
  const result = core.delimitedToJSON("id,when,info\n00042,2026-12-01,TRUE");
  assert.deepEqual(result.value, [{id:"00042",when:"2026-12-01",info:"TRUE"}]);
  assert.throws(() => core.delimitedToJSON("a,a\nx,y"), /重复/);
  assert.throws(() => core.delimitedToJSON("a,\nx,y"), /空列名/);
  assert.throws(() => core.delimitedToJSON("a,b\nx"), /预期 2 列/);
  assert.deepEqual(core.delimitedToJSON("a,b\nx,y",",",false).value,[["a","b"],["x","y"]]);
});
test("object keys are safe, including __proto__ and constructor", () => {
  const {value} = core.delimitedToJSON("__proto__,constructor\nvalue,text");
  assert.equal(value[0].__proto__,"value");
  assert.equal(value[0].constructor,"text");
  assert.equal(Object.getPrototypeOf(value[0]),Object.prototype);
  assert.deepEqual(core.jsonTable([{a:1},{b:"2"}]).rows,[["1",""],["","2"]]);
});
test("JSON table union, nested values, null/missing, incompatible array shape", () => {
  assert.deepEqual(core.jsonTable([{a:[1,2],n:null},{b:{x:1}}]), {headers:["a","n","b"],rows:[["[1,2]","",""],["","","{\"x\":1}"]],objectRows:true});
  assert.throws(() => core.jsonTable([["x"],["y","z"]]), /预期/);
  assert.throws(() => core.jsonTable([{x:1},["y"]]),/混合/);
  assert.throws(() => core.jsonTable({a:1}),/顶层/);
  assert.throws(() => core.jsonTable([{"n":9007199254740992}]),/安全整数/);
  assert.throws(() => core.jsonTable([{a:{n:Infinity}}]),/安全整数/);
});
test("CSV/TSV round-trip with formula protection disabled", () => {
  const rows=[["one","two"],["line\r\ninside","with \"quote\""],["",""],["=literal","+literal"]];
  for(const sep of [",","\t"]){
    const table = {headers:["h1","h2"],rows};
    const encoded = core.encodeDelimited(table,sep,{protect:false});
    assert.deepEqual(core.parseDelimited(encoded.text,sep),[["h1","h2"],...rows]);
  }
});
test("spreadsheet formula protection is default and covers headers and leading whitespace", () => {
  const table = {headers:["=formula","normal"], rows:[[" =1+2","plain"],["\tname","@bad"],["-1","normal"]]};
  const encoded = core.encodeDelimited(table);
  assert.equal(encoded.protectedCells,5);
  assert.deepEqual(core.parseDelimited(encoded.text),[["'=formula","normal"],["' =1+2","plain"],["'\tname","'@bad"],["'-1","normal"]]);
});
test("end-to-end modes, limits, and JSON precision", () => {
  assert.equal(core.convert("a\tb\n01\t中","tsv-json").text,'[\n  {\n    "a": "01",\n    "b": "中"\n  }\n]');
  assert.equal(core.convert('[{"x":"a,b"}]',"json-csv").text,'x\r\n"a,b"');
  assert.equal(core.convert('[["x","y"]]',"json-tsv",{header:false}).text,"x\ty");
  assert.throws(() => core.convert('[{"n":9007199254740993}]',"json-csv"),/安全整数/);
  assert.throws(() => core.parseDelimited("x".repeat(core.MAX_TEXT+1)),/上限/);
  assert.throws(() => core.parseDelimited(Array(1001).fill("x").join(",")),/1000 列/);
});
