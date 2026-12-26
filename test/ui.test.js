const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");

// Exercising the published browser entrypoint without network or DOM packages.
function boot() {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  class Element {
    constructor(tag = "node") {
      Object.assign(this,{tag,value:"",children:[],dataset:{},handlers:{},textContent:"",checked:false,disabled:false,hidden:false});
    }
    addEventListener(e,f) { this.handlers[e]=f; }
    dispatch(e,arg={target:this}) { return this.handlers[e]?.(arg); }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children=children; }
    querySelector(tag) { return this.children.find(x=>x.tag===tag); }
    focus() { this.focused=true; }
    select() { this.selected=true; }
    click() { this.clicked=true; this.dispatch("click"); }
    remove() { this.removed=true; }
  }
  const elements = Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new Element()]));
  elements.operation.value="format"; elements.indent.value="2";
  elements["header-row"].checked=true; elements.protect.checked=true;
  elements["header-wrap"].append(new Element("span"));
  const doc=new Element("document");
  doc.getElementById=id=>elements[id];doc.createElement=tag=>new Element(tag);doc.body=new Element("body");
  let copied,blob;
  const context={document:doc,console,navigator:{clipboard:{async writeText(t){copied=t;}}},TextDecoder,Blob,
    URL:{createObjectURL(b){blob=b;return "blob:mock";},revokeObjectURL(){}},setTimeout(fn){fn();}};
  context.window=context;
  vm.createContext(context);
  for(const script of [...html.matchAll(/<script src="([^"]+)" defer><\/script>/g)].map(m=>m[1])){
    vm.runInContext(fs.readFileSync(path.join(root,script),"utf8"),context,{filename:script});
  }
  return {elements,doc,getCopied:()=>copied,getBlob:()=>blob};
}

test("published HTML entrypoint runs example, validates, clears and transforms", () => {
  const {elements:e}=boot();
  e.example.click();
  assert(e.output.value.includes("本地数据转换器"));
  assert.equal(e.announcement.dataset.state,"success"); assert.equal(e.copy.disabled,false);
  assert.equal(e["table-holder"].children[0].tag,"table");
  e.operation.value="csv-json";e.operation.dispatch("change");
  assert.equal(e.output.value,"");assert.equal(e.copy.disabled,true);
  e.input.value='a,b\n"<img src=x onerror=alert(1)>","01"';e.run.click();
  assert.deepEqual(JSON.parse(e.output.value),[{a:"<img src=x onerror=alert(1)>",b:"01"}]);
  const table=e["table-holder"].children[0],cell=table.children[2].children[0].children[0];
  assert.equal(cell.tag,"td");assert.equal(cell.textContent,"<img src=x onerror=alert(1)>");assert.equal(cell.children.length,0);
  e.input.value='a,b\n1';e.run.click();assert.equal(e.announcement.dataset.state,"error");assert.equal(e.copy.disabled,true);
  e.clear.click();assert.equal(e.input.value,"");assert.equal(e.output.value,"");assert.equal(e.input.focused,true);
});

test("published HTML entrypoint supports file import, copy and blob download",async () => {
  const {elements:e,doc,getCopied,getBlob}=boot();
  const bytes=new TextEncoder().encode('{"a":1}');
  e.file.files=[{name:"example.json",size:bytes.length,async arrayBuffer(){return bytes.buffer;}}];
  await e.file.dispatch("change");
  assert.equal(e.input.value,'{"a":1}');
  e.run.click();await e.copy.dispatch("click");assert.equal(getCopied(),e.output.value);
  e.download.click();assert.equal(await getBlob().text(),e.output.value);
  assert.equal(getBlob().type,"application/json;charset=utf-8");
  assert.equal(doc.body.children[0].download,"converted-data.json");
  e.file.files=[{name:"bad.txt",size:1,async arrayBuffer(){return new Uint8Array([255]).buffer;}}];
  await e.file.dispatch("change");assert.equal(e.announcement.dataset.state,"error");
});
