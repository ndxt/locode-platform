const fs = require('node:fs');
const {chromium} = require('/home/locode/tools/playwright-core');
(async()=>{
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const context = await browser.newContext({storageState:'/home/locode/config/browser-state.json',viewport:{width:1440,height:1000}});
  try {
    const page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto('https://192.168.137.12:8088/locode2/?id=loonglab_demo',{waitUntil:'networkidle',timeout:90000});
    await page.getByText('文件树加载中...', {exact:true}).waitFor({state:'hidden',timeout:60000});
    await page.screenshot({path:'/home/locode/evidence/kylin-native-ide.png'});
    await page.goto('https://192.168.137.12:8088/locode2/applications/#/app/loonglab_demo/page/45dab8e1f68b42349b65c944c4b571e6',{waitUntil:'networkidle',timeout:90000});
    const row=page.getByRole('row').filter({hasText:'LOONG-001'}).filter({hasText:'修改后的国产验收订单'});
    await row.waitFor();
    await row.getByRole('button',{name:/^详\s*情$/}).click();
    await page.locator('.ant-drawer').getByText('修改后的国产验收订单',{exact:true}).waitFor();
    await page.screenshot({path:'/home/locode/evidence/kylin-native-order.png'});
    const result={browser:browser.version(),...await page.evaluate(()=>({userAgent:navigator.userAgent,platform:navigator.platform,secure:window.isSecureContext,locks:typeof navigator.locks})),errors,text:(await page.locator('body').innerText()).slice(0,7000)};
    fs.writeFileSync('/home/locode/evidence/native-browser.json',JSON.stringify(result,null,2));
    console.log(JSON.stringify(result,null,2));
  }finally{await context.close();await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
