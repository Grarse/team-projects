import http from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.woff2':'font/woff2','.svg':'image/svg+xml'};
const exposed=new Set(["app.mjs", "catalog.mjs", "data.mjs", "finance.mjs", "fonts/InterVariable.woff2", "fonts/LICENSE-Inter.txt", "history.mjs", "index.html", "market-snapshot.mjs", "moex.mjs", "recovery.mjs", "style.css", "vendor/LICENSE", "vendor/NOTICE", "vendor/lightweight-charts.mjs"]);
const server=http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost'),file=path.resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
    if(!exposed.has(path.relative(root,file).split(path.sep).join('/'))||!file.startsWith(root)||file.split(path.sep).some(part=>part.startsWith('.')))throw new Error('Invalid path');
    const body=await readFile(file);
    res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self' https://iss.moex.com; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"}).end(body);
  }catch{res.writeHead(404).end('Not found');}
});
server.listen(Number(process.env.ASSET_RECOVERY_PORT??0),'127.0.0.1',()=>console.log(`Local: http://127.0.0.1:${server.address().port}/`));
