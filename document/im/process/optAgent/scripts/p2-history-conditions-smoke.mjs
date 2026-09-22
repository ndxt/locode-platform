// Isolated TestOnt01 business fixtures. Real model, formal queries and guarded writes; no browser mocks.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { root, origin, headers, request, api, id, node, variable, template, edge, graph, draft, sql, query, publish, cleanup } from './p2-fixture-kit.mjs';
assert.ok(process.argv.includes('--apply'));
const output=new URL('locode-platform-core/target/p2-history-conditions-smoke.json',root);
try{const prior=JSON.parse(await readFile(output));assert.ok(prior.tablesDropped&&prior.recycled&&prior.ordersAfterFailure?.length===0,'Inspect and clean existing acceptance before repeating');}catch(e){if(e.code!=='ENOENT')throw e;}
const prefix='p2_conditions_'+id().slice(0,8),ids={setup:id(),history:id(),current:id(),save:id(),orders:id()};
const report={at:new Date().toISOString(),prefix,ids,created:[],grants:[],checks:[],errors:[],modelCalls:0};
const checkpoint=()=>writeFile(output,JSON.stringify(report,null,2));
const end=value=>node('end','results',{resultType:'data',returnData:variable(value)});
let setup,base;
async function model(message,candidates,forms,tag){
 report.modelCalls++;await checkpoint();
 const response=await fetch(origin+base+'/messages/stream',{method:'POST',headers,signal:AbortSignal.timeout(240000),body:JSON.stringify({message,candidates,formCandidates:forms,navigationCandidates:[]})});
 const text=await response.text();await writeFile(new URL('locode-platform-core/target/p2-conditions-'+tag+'.txt',root),text);assert.ok(!text.includes('event: error'),text.slice(-700));return text;
}
async function ref(tool){const m=await api(`/dde/meta/mcp-tools/${tool}?applicationId=TestOnt01&topUnit=Toftxj8v`);return {optApiId:tool,definitionDigest:m._meta.definitionDigest};}
try{
 setup=draft(ids.setup,'P2历史动态条件测试准备',[node('start','start'),
  sql('history_table',`create table ${prefix}_history(source_id varchar(32),owner_id varchar(32),source_kind varchar(20),product_id varchar(32),quantity integer,old_price decimal(10,2),note varchar(100))`),
  sql('stock_table',`create table ${prefix}_stock(product_id varchar(32),owner_id varchar(32),price decimal(10,2),available integer)`),
  sql('order_table',`create table ${prefix}_orders(order_id varchar(32),owner_id varchar(32),product_id varchar(32),quantity integer,price decimal(10,2),note varchar(100))`),
  sql('seed_history',`insert into ${prefix}_history values('h-requisition','Uuxbgvbt','领用','product-a',3,7,'领用测试用途'),('h-purchase','Uuxbgvbt','采购','product-b',4,8,'采购测试用途'),('other-private','Uscubjwi','领用','private-product',9,99,'不应出现在本人历史')`),
  sql('seed_stock',`insert into ${prefix}_stock values('product-a','Uuxbgvbt',10,5),('product-b','Uuxbgvbt',20,5)`),end('seed_stock')]);
 await api('/dde/info/draft','POST',setup);report.created.push(ids.setup);await checkpoint();await api('/dde/runDraft/'+ids.setup,'POST',{});report.tablesCreated=true;
 const role=(await api('/sys/power/userRole/Uuxbgvbt?topUnit=Toftxj8v'))[0].roleCode;
 const readProps=params=>({params,'x-agent':{execution:{effect:'read'}}});
 const history=draft(ids.history,'P2查询本人最近两类业务历史',[node('start','start'),query('rows',`select source_id,source_kind,product_id,quantity,old_price,note from ${prefix}_history where owner_id=:owner order by source_id`,{owner:template('=__session_user.userCode')}),end('rows')],readProps([]),'G');
 history.optDesc='本人领用和采购各自的最近一笔历史，不代表一个确定的上次来源。用户只说上次时应澄清来源；oldPrice 是历史价格，不能用于本次预订。';
 await publish(history,report,role);
 await publish(draft(ids.current,'P2查询本人商品当前价格库存',[node('start','start'),query('rows',`select product_id,price,available from ${prefix}_stock where product_id=:productId and owner_id=:owner`,{productId:variable('__request_params.productId'),owner:template('=__session_user.userCode')}),end('rows')],readProps([{name:'productId',in:'query',required:true,type:'string'}]),'G'),report,role);
 const schema={type:'object',additionalProperties:false,properties:{productId:{type:'string'},quantity:{type:'integer',minimum:1},price:{type:'number',exclusiveMinimum:0},note:{type:'string',minLength:1}},required:['productId','quantity','price','note']};
 const save=draft(ids.save,'P2按当前条件预订测试商品',[node('start','start'),sql('reserve',`update ${prefix}_stock set available=available-:quantity where product_id=:productId and owner_id=:owner and price=:price and available>=:quantity and :quantity>0`,{productId:variable('__request_body.productId'),quantity:variable('__request_body.quantity'),price:variable('__request_body.price'),owner:template('=__session_user.userCode')}),node('gate','branch'),
  sql('save',`insert into ${prefix}_orders values(:orderId,:owner,:productId,:quantity,:price,:note)`,{orderId:'acceptance-order',owner:template('=__session_user.userCode'),productId:variable('__request_body.productId'),quantity:variable('__request_body.quantity'),price:variable('__request_body.price'),note:variable('__request_body.note')}),end('save'),node('changed','results',{resultType:'error',returnData:{code:701,message:'当前价格或库存已变化，请重新查询并修正本次参数'}})],{params:[],requestBody:{required:true,schema},'x-agent':{execution:{effect:'write'}}});
 save.optDesc='隔离测试商品预订。必须先查询当前价格和库存，不使用历史价格。后台原子校验当前条件；不满足时返回701且不创建记录。';
 save.dataOptDescJson.edges=[edge('start','reserve'),edge('reserve','gate'),edge('gate','save','reserve.affectedRows == 1'),edge('gate','changed','else'),edge('save','end')];
 await publish(save,report,role);
 await publish(draft(ids.orders,'P2查询本人测试预订结果',[node('start','start'),query('rows',`select order_id,product_id,quantity,price,note from ${prefix}_orders where owner_id=:owner`,{owner:template('=__session_user.userCode')}),end('rows')],readProps([]),'G'),report,role);await checkpoint();
 report.history=await api('/dde/run/'+ids.history);assert.equal(report.history.length,2);assert.ok(!JSON.stringify(report.history).includes('other-private'));
 const session=await request('/api/agent/runtime/sessions','POST',{applicationId:'TestOnt01',profileId:'default',modelProvider:'zhipu',model:'glm-5.3'});report.sessionId=session.sessionId;base='/api/agent/runtime/sessions/'+session.sessionId;
 const reads=await Promise.all([ref(ids.history),ref(ids.current)]),forms=[await ref(ids.save)];
 const first=await model('照上次的业务信息，帮我准备 P2 测试商品预订。',reads,forms,'ambiguous');
 assert.ok(!first.includes('event: form_ready'),'Ambiguous history must not choose a source');assert.equal((await request(base+'/form')).form,null);
 report.checks.push('Real GLM does not choose arbitrarily between currently authorized history sources');
 const second=await model('采用领用历史的商品和用途，数量改成2，价格按现在的价格。请准备卡片。',reads,forms,'prepare');assert.ok(second.includes('event: form_ready'));
 let form=(await request(base+'/form')).form;report.preparedValues=form.values;
 assert.deepEqual(form.values.body,{productId:'product-a',quantity:2,price:10,note:'领用测试用途'});
 report.checks.push('After clarification, real model maps allowed history values, keeps explicit quantity and requeries current price instead of copying old price');
 setup.dataOptDescJson=graph([node('start','start'),sql('change',`update ${prefix}_stock set price=12,available=1 where product_id='product-a'`),end('change')]);
 await api('/dde/info/draft','PUT',setup);await api('/dde/runDraft/'+ids.setup,'POST',{});
 const rejected=(await request(base+'/form/submit','POST',{revision:form.revision})).form;report.rejected=rejected.execution;assert.equal(rejected.execution.result.code,701);assert.deepEqual(rejected.values,form.values);assert.deepEqual(await api('/dde/run/'+ids.orders),[]);
 const third=await model('价格或库存变了。请重新查当前条件，把数量改为1，采用现在价格，其他信息保持不变，更新原卡片。',reads,forms,'correct');assert.ok(third.includes('event: form_ready'));
 form=(await request(base+'/form')).form;assert.deepEqual(form.values.body,{productId:'product-a',quantity:1,price:12,note:'领用测试用途'});
 report.receipt=(await request(base+'/form/submit','POST',{revision:form.revision})).form.execution;assert.equal(report.receipt.result.code,0);
 report.orders=await api('/dde/run/'+ids.orders);assert.equal(report.orders.length,1);assert.equal(report.orders[0].price,12);assert.equal(report.orders[0].quantity,1);
 assert.deepEqual((await request(base+'/form/submit','POST',{revision:form.revision})).form.execution,report.receipt);
 report.finalStock=await api('/dde/run/'+ids.current+'?productId=product-a');assert.equal(report.finalStock[0].available,0);
 report.checks.push('Actual changed price/stock rejects the first business call without insertion; model requeries and updates same card, corrected submit creates one row, replay does not reserve stock again');
}catch(e){report.errors.push(e.message);process.exitCode=1;}
finally{
 if(base)try{const f=(await request(base+'/form')).form;if(f)await request(base+'/form','DELETE',{revision:f.revision});await request(base,'DELETE');report.sessionDeleted=true;}catch(e){report.errors.push('session cleanup: '+e.message);}
 await checkpoint();if(!report.errors.length){setup.dataOptDescJson=graph([node('start','start'),...['history','stock','orders'].map(name=>sql('drop_'+name,`drop table ${prefix}_${name}`)),end('drop_orders')]);await api('/dde/info/draft','PUT',setup);await api('/dde/runDraft/'+ids.setup,'POST',{});report.tablesDropped=true;await cleanup(report);await checkpoint();}
 console.log(JSON.stringify(report));
}
