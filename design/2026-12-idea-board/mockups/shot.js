const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const files=process.argv.slice(2);const scale=Number(process.env.S||1);
for(const f of files){const p=await b.newPage({viewport:{width:Number(process.env.W||1440),height:Number(process.env.H||1000)},deviceScaleFactor:scale});
await p.goto('file:///tmp/boards/'+f);await p.waitForTimeout(400);await p.evaluate(()=>document.fonts.ready);
await p.screenshot({path:(process.env.OUT||'/tmp/boards/shots/')+f.replace('.html','.png'),fullPage:true});await p.close();}
await b.close();})();
