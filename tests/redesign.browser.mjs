import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { findPdfBrowser } from '../pdfExport.ts';
import { INITIAL_DEFAULT_CASE } from '../src/data/defaultCase.ts';
const dir = mkdtempSync(path.join(tmpdir(), 'xbook-design-'));
const base = 'http://127.0.0.1:3128';
const mode = process.env.DESIGN_CAPTURE || 'after';
mkdirSync('artifacts/redesign', { recursive: true });
const server = spawn(process.execPath, ['--import','tsx','server.ts'], { env: { ...process.env, PORT:'3128', HOST:'127.0.0.1', NODE_ENV:'production', DATABASE_URL:'', DATABASE_PATH:path.join(dir,'test.db'), RENDER:'', SETUP_TOKEN:'' }, stdio:'ignore' });
let browser;
try {
 for(let i=0;i<100;i++){if(await fetch(base+'/health').then(r=>r.ok,()=>false))break;await new Promise(r=>setTimeout(r,200));}
 browser = await chromium.launch({ executablePath:findPdfBrowser(), headless:true });
 const context=await browser.newContext({ reducedMotion: 'reduce' });const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base);await page.getByRole('heading',{name:'Create the owner account'}).waitFor();
 await page.screenshot({path:`artifacts/redesign/${mode}-auth.png`});
 await context.request.post(base+'/api/auth/setup',{data:{username:'design-test',password:'design-test-password'}});
 await context.request.post(base+'/api/auth/login',{data:{username:'design-test',password:'design-test-password'}});
 const account = await context.request.get(base+'/api/auth/me');
 assert.equal(account.status(), 200);
 assert.equal(account.headers()['cache-control'], 'no-store');

 const invoices=Array.from({length:31},(_,i)=>({...structuredClone(INITIAL_DEFAULT_CASE),id:'design-'+i,workflowId:'design-'+i,proformaNo:'DESIGN-'+String(i).padStart(3,'0'),stage:'PROFORMA',auditLog:[]}));
 await context.request.put(base+'/api/state/autoexport_multi_cases_registry_v2',{data:{value:invoices}});
 await page.reload();await page.getByRole('heading',{name:'Invoices',exact:true}).waitFor();
 for(const width of [360,390,768,1024,1280,1440,1920]){
  await page.setViewportSize({width,height:1000});
  await page.waitForTimeout(100);
  await page.screenshot({path:`artifacts/redesign/${mode}-invoices-${width}.png`,fullPage:true});
  if(mode==='after')assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Viewport overflow '+width);
 }
 await page.setViewportSize({width:1440,height:1000});
 if(mode==='after'){
  await page.getByRole('button',{name:'Next page',exact:true}).click();assert.equal(await page.locator('tbody tr').count(),6);
  assert.equal(await page.getByRole('navigation', { name: 'Table pagination' }).getByRole('status').textContent(), '26–31 of 31');
  await page.getByRole('searchbox',{name:'Search invoices'}).fill('DESIGN-000');assert.equal(await page.locator('tbody tr').count(),1);
  assert.equal(new URL(page.url()).searchParams.get('invoicesSearch'),'DESIGN-000');
  assert.equal(await page.getByRole('navigation', { name: 'Table pagination' }).count(), 0);
  assert.equal(await page.locator('.invoice-register .pagination').textContent(), '1 result');
  await page.getByRole('button',{name:'Open DESIGN-000',exact:true}).click();
  await page.getByRole('button',{name:'Invoice details',exact:true}).click();
  await page.reload();
  await page.getByRole('button',{name:'Invoice details',pressed:true,exact:true}).waitFor();
  await page.getByRole('link',{name:'Invoices',exact:true}).click();
  await page.getByRole('searchbox',{name:'Search invoices'}).waitFor();
  assert.equal(await page.getByRole('searchbox',{name:'Search invoices'}).inputValue(),'DESIGN-000');

  await page.getByRole('button',{name:'Create invoice',exact:true}).first().click();const dialog=page.getByRole('dialog');await dialog.waitFor();
  await page.keyboard.press('Shift+Tab');assert.ok(await dialog.evaluate(el=>el.contains(document.activeElement)));
  await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  for(const name of ['Items','Consignees','General']){await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name,exact:true}).click();await page.getByRole('heading',{name,exact:true}).waitFor();for (const width of [360,390,768,1024,1280,1440,1920]) {
    await page.setViewportSize({width,height:1000});await page.waitForTimeout(100);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Module overflow '+name+' '+width);
    await page.screenshot({path:`artifacts/redesign/${mode}-${name.replaceAll(' ','-')}-${width}.png`,fullPage:true});
   }
   await page.setViewportSize({width:1440,height:1000});}
 }
 if(mode==='after'){
  const tabs = page.getByRole('tablist', { name: 'Settings sections' });
  assert.equal(await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Company Info' }).count(), 0);
  await tabs.getByRole('tab', { name: 'Company Info' }).click();
  await page.getByRole('heading', { name: 'Company details', exact: true }).waitFor();
  assert.equal(await page.getByLabel('Application name').count(), 0);
  await page.reload();
  await tabs.getByRole('tab', { name: 'Company Info', selected: true }).waitFor();
  await tabs.getByRole('tab', { name: 'Printing' }).click();
  await page.getByRole('heading', { name: 'Document printing', exact: true }).waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Company details' }).count(), 0);
  await tabs.getByRole('tab', { name: 'Invoice defaults' }).click();
  const appName=page.getByLabel('Application name',{exact:false});await appName.fill('Unsaved name');
  page.once('dialog',dialog=>dialog.dismiss());
  await tabs.getByRole('tab', { name: 'Company Info' }).click();
  assert.equal(await appName.inputValue(), 'Unsaved name');
  page.once('dialog',dialog=>dialog.dismiss());
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Invoices',exact:true}).click();
  assert.equal(await appName.inputValue(),'Unsaved name');
  await page.getByRole('button',{name:'Save settings',exact:true}).click();
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Invoices',exact:true}).click();
  await page.getByRole('heading',{name:'Invoices',exact:true}).waitFor();
 }
 assert.deepEqual(errors,[]);console.log('PASS '+mode+' responsive captures, console'+(mode==='after'?', pagination, search, dialogs and module navigation':''));
}finally{await browser?.close();server.kill();await new Promise(r=>setTimeout(r,500));rmSync(dir,{recursive:true,force:true});}
