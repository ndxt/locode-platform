const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('../../../../../../../locode-www/node_modules/typescript');
const file = path.resolve(__dirname, '../基础数据迁移/基础数据迁移工作台.modules/shared.tsx');
const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {compilerOptions: {module: ts.ModuleKind.CommonJS, jsx:ts.JsxEmit.React}}).outputText;
const out = {exports:{}};
new Function('exports','module',code)(out.exports,out);
const rows=[{id:'root',data:{targetKey:'ROOT',targetParentKey:'ROOT',expectedAfter:{parentUnit:'ROOT'}}},{id:'child',data:{targetKey:'CHILD',targetParentKey:'ROOT',expectedAfter:{parentUnit:'ROOT'}}}];
for(const mode of ['current','expected']) {
 const tree=out.exports.treeRows(rows,mode);
 assert.equal(tree.length,1,'A self-parent tenant root must retain its children');
 assert.equal(tree[0].children[0].id,'child');
}
console.log('Native root and expected tree hierarchy checks passed');
