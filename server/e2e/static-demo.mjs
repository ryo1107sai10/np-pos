import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
const root=new URL('../../docs/',import.meta.url);
const names=new Set(await readdir(root));
const mime={html:'text/html; charset=utf-8',mjs:'text/javascript; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',svg:'image/svg+xml',png:'image/png',webmanifest:'application/manifest+json'};
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  const name=url.pathname==='/'?'index.html':url.pathname.slice(1);
  if (!['GET','HEAD'].includes(req.method)||!names.has(name)||!mime[name.split('.').at(-1)]) {res.writeHead(404);res.end();return;}
  const body=await readFile(new URL(name,root));
  res.writeHead(200,{'Content-Type':mime[name.split('.').at(-1)],'Cache-Control':'no-store'});
  res.end(req.method==='HEAD'?undefined:body);
});
server.listen(8120,'127.0.0.1');
