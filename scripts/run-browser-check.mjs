import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const test = process.argv[2];
if (!test || !/^tests\/[a-zA-Z0-9.-]+\.mjs$/.test(test)) throw new Error('Pass a browser test under tests/');
const dir = mkdtempSync(path.join(tmpdir(), 'xbook-browser-'));
const port = process.env.BROWSER_TEST_PORT || '3131';
const base = 'http://127.0.0.1:' + port;
const server = spawn(process.execPath, ['--import','tsx','server.ts'], {env:{...process.env, NODE_ENV:'production', PORT:port, HOST:'127.0.0.1', DATABASE_URL:'', DATABASE_PATH:path.join(dir,'test.db'), RENDER:'', SETUP_TOKEN:''},stdio:'ignore'});
try {
 let ready=false;
 for(let i=0;i<100;i++){ if(await fetch(base+'/health').then(r=>r.ok,()=>false)){ready=true;break;} await new Promise(r=>setTimeout(r,200)); }
 if(!ready)throw new Error('Temporary test server failed to start');
 const child=spawn(process.execPath,['--import','tsx',test],{env:{...process.env,APP_TEST_URL:base},stdio:'inherit'});
 process.exitCode=await new Promise(resolve=>{child.on('exit',code=>resolve(code??1));child.on('error',()=>resolve(1));});
}finally{server.kill();await new Promise(r=>setTimeout(r,500));rmSync(dir,{recursive:true,force:true});}
