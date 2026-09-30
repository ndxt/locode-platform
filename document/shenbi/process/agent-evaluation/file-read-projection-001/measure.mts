import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { connect } from '../vertical-001/backend.mjs';
import { projectResourceMessages } from '../../../../../locode-www/vendor/claude-lib/packages/core/src/runtime/resourceProjection.js';
import { projectFileRead } from '../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/contextProjection.js';
import type { RuntimeMessage } from '../../../../../locode-www/vendor/claude-lib/packages/core/src/protocol/events.js';
const output=process.argv[2]; if(!output)throw new Error('Explicit output required');
const {service}=await connect();
const input={fileId:'65ddb66874cc4e62a28f9018efb565b5',fileType:'md' as const};
const messages:RuntimeMessage[]=[];
const observations=[];
for(let i=1;i<=2;i++){
  const read=projectFileRead(await service.readFile(input));
  const content=JSON.stringify(read), id=`read-${i}`;
  observations.push({id,readAt:new Date().toISOString(),bytes:Buffer.byteLength(content),sha256:createHash('sha256').update(content).digest('hex')});
  messages.push({id:`a-${i}`,role:'assistant',content:'',toolCalls:[{id,name:'mcp__locode_file__read',input}]},
    {id:`t-${i}`,role:'tool',name:'mcp__locode_file__read',toolCallId:id,content,metadata:{data:read}});
}
const projected=projectResourceMessages(messages);
const bodies=(value:RuntimeMessage[])=>value.filter(m=>m.role==='tool').map(m=>m.content);
const originalBytes=Buffer.byteLength(JSON.stringify(bodies(messages)));
const projectedBytes=Buffer.byteLength(JSON.stringify(bodies(projected)));
const report={caseId:'FILE-READ-PROJECTION-001',capturedAt:new Date().toISOString(),input,observations,
  exactRepeatedResult:observations[0].sha256===observations[1].sha256,originalBytes,projectedBytes,
  byteReductionPercent:100*(originalBytes-projectedBytes)/originalBytes,
  preservedOriginalBodies:messages.filter(m=>m.role==='tool'&&m.content.length>1000).length,
  projectedFullBodies:bodies(projected).filter(v=>v===messages[1].content).length,
  boundary:'Two fresh read-only backend observations. Only outbound result bytes measured; no provider usage or overall token/quality savings claim. Original results retained in audit history.'};
await writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
