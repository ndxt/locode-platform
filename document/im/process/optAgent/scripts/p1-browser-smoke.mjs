// Requires a temporary session seeded by p1-runtime-smoke.mjs --seed.
// Run alone: another login of the same test user may invalidate this session.
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
const root = new URL('../../../../../', import.meta.url);
const require = createRequire(new URL('locode-www/apps/preview/package.json', root));
const { chromium } = require('@playwright/test');
const accounts = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root),'utf8');
const match=accounts.match(/^\| A \| (UserA) \| ([^|]+) \|/m);
const login=await fetch('http://127.0.0.1:8080/apis/sys/auth/testLogin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:match[1],password:match[2].trim(),topUnit:'Toftxj8v',loginSource:'p1-browser-smoke'})});
const token=login.headers.get('x-auth-token'); if(!token) throw Error('login');
const browser=await chromium.launch({headless:true,channel:'chrome'});
const errors=[]; const checks=[];
try {
 const context=await browser.newContext({viewport:{width:1440,height:1000}});
 await context.route('**/messages/stream',route=>route.abort());
 await context.addInitScript(value=>localStorage.setItem('locode2_store',JSON.stringify({accessToken:value,user:{userCode:'Urlk7ejo'},bootstrapAuth:{topUnit:'Toftxj8v',applicationId:'TestOnt01'}})),token);
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:8890/#/app/TestOnt01/page/mu4w7smip6i4mi');
 await page.getByText('P1 no-model restart probe',{exact:true}).waitFor({timeout:45000}); checks.push('Published assistant restores Java messages');
 const input=page.locator('textarea:visible').first(); await input.fill('P1 未发送输入');
 await page.getByRole('menuitem',{name:'我的申请',exact:true}).click();
 await page.waitForURL('**/page/c5dc1dc94ea745eaa3cea0383e7184c0*');
 await page.getByText('查询条件',{exact:true}).waitFor();
 await page.getByRole('menuitem',{name:'业务助手',exact:true}).click();
 await page.waitForURL('**/page/mu4w7smip6i4mi*');
 await page.getByText('P1 no-model restart probe',{exact:true}).waitFor({timeout:15000});
 if(await page.locator('textarea:visible').first().inputValue()!=='P1 未发送输入') throw Error('Unsent input not restored');checks.push('Cross-page history and unsent input restored');
 await page.reload();await page.getByText('P1 no-model restart probe',{exact:true}).waitFor({timeout:15000});checks.push('Refresh restores persisted history');
 await page.screenshot({path:new URL('locode-platform-core/target/p1-browser.png',root).pathname.replace(/^\/([A-Z]:)/,'$1'),fullPage:true});
 await writeFile(new URL('locode-platform-core/target/p1-browser-result.json',root),JSON.stringify({checks,errors,modelCalls:0},null,2));
 console.log(JSON.stringify({checks,errors,modelCalls:0}));
} catch (e) { for(const context of browser.contexts()) for(const page of context.pages()) console.log(JSON.stringify({url:page.url(),errors})); throw e; } finally {await browser.close();}



