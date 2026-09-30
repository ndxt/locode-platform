import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { connect } from './backend.mjs';

const canonical = v => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : v;
const hash = v => createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(canonical(v))).digest('hex');
const expectedRequirements = Array.from({length:12}, (_,i)=>`R${String(i+1).padStart(2,'0')}`);
const { service } = await connect();
const context = await service.getContext();
const tree = await service.listFileTree({pathPrefix:'/VE_20260928'});
const nodes=[...tree.nodes];
let nextOffset=tree.nodePage.nextOffset;
while(nextOffset!==null){
  const page=await service.listFileTree({pathPrefix:'/VE_20260928',offset:nextOffset,expectedRevision:tree.workspaceSync.revision});
  assert.equal(page.nodePage.matched,tree.nodePage.matched);
  nodes.push(...page.nodes);
  nextOffset=page.nodePage.nextOffset;
}
assert.equal(nodes.length,tree.nodePage.matched);
assert.equal(new Set(nodes.map(n=>n.id)).size,nodes.length);
const workspaceNodes=nodes.map(({id,type,path,fileType,remoteId})=>({id,type,path,fileType,remoteId}));
const modules = context.modules.filter(m=>/VE_20260928|器材领用评测/.test(m.moduleName));
const moduleIds = new Set(modules.map(m=>m.moduleId));
const selected = context.artifacts.filter(a=>moduleIds.has(a.moduleId) || /VE_20260928|器材领用评测/.test(`${a.path??''} ${a.name}`));
const artifacts=[];
for (let offset=0; offset<selected.length; offset+=3) {
  const part=await Promise.all(selected.slice(offset,offset+3).map(async a=>{
    const identity={fileId:a.fileId,fileType:a.fileType,moduleId:a.moduleId,path:a.path};
    try {
      const read=await service.readFile({fileId:a.fileId,fileType:a.fileType});
      const body=read.content??read.source;
      if(body===undefined) throw new Error('Missing body');
      const result={...identity,moduleId:read.ref.moduleId??a.moduleId,readAt:new Date().toISOString(),contentSha256:hash(body),contentBytes:Buffer.byteLength(typeof body==='string'?body:JSON.stringify(body)),readback:'observed',semanticAcceptance:null};
      if(read.source){
        const blocks=[...read.source.matchAll(/```task-requirements\s*\n([\s\S]*?)\n```/g)];
        result.requirementBlocks=blocks.length;
        if(blocks.length===1){
          try {
            const requirements=JSON.parse(blocks[0][1]).requirements;
            if(!Array.isArray(requirements)) throw new Error('Missing rows');
            result.requirements=requirements.map(r=>({id:r.id,criterionSha256:hash(String(r.criterion??'')),checkCount:Array.isArray(r.checks)?r.checks.length:null}));
            result.missingRequirements=expectedRequirements.filter(id=>!requirements.some(r=>r.id===id));
          }catch{result.requirementParse='invalid';}
        }
      } else result.rootKeys=Object.keys(read.content);
      return result;
    }catch(error){return {...identity,readback:'failed',errorType:error.name,semanticAcceptance:null};}
  }));
  artifacts.push(...part);
}
const report={caseId:'VERTICAL-001',observedAt:new Date().toISOString(),workspaceRevision:tree.workspaceSync.revision,workspaceNodes,modules:modules.map(m=>({moduleId:m.moduleId,moduleName:m.moduleName})),expectedRequirements,artifacts,boundaries:['Fresh independent backend read; not atomic across artifacts.','Hashes identify content, not semantic or runtime acceptance.','Missing or unobserved assertions remain unverified; complete R01-R12 denominator is never shrunk.']};
if(!process.argv[2]) throw new Error('Explicit output path required');
report.workspaceNodeCounts={total:tree.nodePage.total,matched:tree.nodePage.matched,collected:nodes.length};
await writeFile(process.argv[2],JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
