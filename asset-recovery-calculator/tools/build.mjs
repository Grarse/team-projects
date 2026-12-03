import {cp,mkdir} from 'node:fs/promises';
const assets=["app.mjs", "catalog.mjs", "data.mjs", "finance.mjs", "fonts/InterVariable.woff2", "fonts/LICENSE-Inter.txt", "history.mjs", "index.html", "market-snapshot.mjs", "moex.mjs", "recovery.mjs", "style.css", "vendor/LICENSE", "vendor/NOTICE", "vendor/lightweight-charts.mjs"];
await mkdir(new URL('../dist/',import.meta.url),{recursive:true});
for(const file of assets)await cp(new URL('../'+file,import.meta.url),new URL('../dist/'+file,import.meta.url),{recursive:true});
console.log('Static distribution built in dist/.');
