// Browser-based layout smoke test for the public guide.
import { chromium } from 'playwright';
import { mkdir, writeFile, readdir } from 'node:fs/promises';
const origin = process.env.QA_BASE || 'http://127.0.0.1:4173';
const widths = [320,360,390,430,768,1024,1440];
const entryNames = (await readdir('src/content/entries'))
  .filter(name => name.endsWith('.md'))
  .map(name => name.slice(0,-3));
const routes = [
  '/', '/questions/', '/knowledge/', '/search/', '/learn/', '/feedback/',
  '/about/', '/downloads/', '/tools/', '/tools/nhi-calculator/', '/tools/insurance-2026/', '/tools/insurance-2027/', '/admin/feedback/',
  '/knowledge/basics/', '/knowledge/organizations/', '/knowledge/plans/',
  '/knowledge/finance/', '/knowledge/people/', '/knowledge/tools/',
  ...entryNames.map(name => '/entries/'+name+'/')
];
const browser = await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']});
const failures=[], warnings=[],records=[];
await mkdir('qa-screenshots',{recursive:true});
try {
  for(const width of widths) {
    const context = await browser.newContext({
      viewport:{width,height:900}, deviceScaleFactor:width<500?2:1,
      isMobile:width<500,hasTouch:width<500,reducedMotion:'reduce'
    });
    for(const route of routes) {
      const page = await context.newPage();
      try {
        const response = await page.goto(origin+route,{waitUntil:'domcontentloaded',timeout:25000});
        if(!response?.ok()) {
          failures.push(width+'px '+route+': HTTP '+response?.status());
          continue;
        }
        if([390,1440].includes(width) && (route==='/' || route==='/entries/labor-health-insurance/' || route==='/admin/feedback/')){
          const beacons=await page.locator('script[src="https://static.cloudflareinsights.com/beacon.min.js"]').count();
          const expected=route==='/admin/feedback/' ? 0 : 1;
          if(beacons!==expected)
            failures.push(width+'px '+route+': expected '+expected+' Cloudflare analytics tag(s), found '+beacons);
        }
        if([390,1440].includes(width) && route==='/about/') {
          const photo=page.locator('.guide-about-photo img');
          if(await photo.count()!==1) failures.push('About-page team photo is missing');
          else {
            await photo.scrollIntoViewIfNeeded();
            await photo.evaluate(img=>new Promise(resolve=>{
              if(img.complete) resolve();
              else {img.addEventListener('load',resolve,{once:true});img.addEventListener('error',resolve,{once:true});}
            }));
            const imageInfo=await photo.evaluate(img=>({
              src:img.currentSrc,naturalWidth:img.naturalWidth,naturalHeight:img.naturalHeight,
              displayedWidth:img.getBoundingClientRect().width,
              displayedHeight:img.getBoundingClientRect().height
            }));
            if(imageInfo.naturalWidth<900 || imageInfo.naturalHeight<500)
              failures.push('About team photo failed to load at '+width+'px');
            if(imageInfo.displayedWidth>width+3)
              failures.push('About team photo stretches beyond '+width+'px');
          }
          const caption=await page.locator('.guide-about-photo figcaption').innerText();
          if(caption!=='社團法人花蓮縣牛犁社區交流協會2026')
            failures.push('Team photo caption changed');
        }
        if(route==='/about/' && [390,1440].includes(width)){
          const orgs=page.locator('.guide-about-community-card');
          if(await orgs.count()!==2) failures.push('Expected two organizations in About');
          const links=page.locator('.guide-about-community-card nav a');
          if(await links.count()!==6) failures.push('Expected six organization links on About');
          for(const link of await links.all()){
            if(await link.getAttribute('target')!=='_blank')
              failures.push('Organization link must open safely in a new tab');
            if(!(await link.getAttribute('rel')||'').includes('noopener'))
              failures.push('Organization link missing noopener');
          }
        }
        if(route==='/' && [390,1440].includes(width)){
          if(await page.locator('.footer-social-group').count()!==2)
            failures.push('Footer is missing two organization groups');
          if(await page.locator('.footer-grid > .footer-social').count()!==1)
            failures.push('Social links must be a distinct third footer column');
          if(await page.locator('.footer-social-group a').count()!==6)
            failures.push('Footer must link to six organization destinations');
          if(!(await page.locator('.footer-copyright').innerText()).includes('© 2026'))
            failures.push('Footer missing explicit copyright notice');
          const legal=await page.locator('.footer-disclaimer').innerText();
          if(!legal.includes('主管機關最新公告')||!legal.includes('相關法令'))
            failures.push('Footer disclaimer not published');
        }
        if(route==='/' && [390,1440].includes(width)){
          if(await page.getByText('地方實踐指南・V1.1',{exact:true}).count()!==1)
            failures.push('Footer V1.1 version label missing at '+width+'px');
        }
        if(width===390 && route==='/about/') {
          const heads=await page.locator('.guide-about-article h2').allTextContents();
          if(heads.join('|')!=='這個網站誕生的原因|這是一份仍在編輯中的指南|關於我們')
            failures.push('About guide missing required three sections');
          if(!await page.locator('.guide-about-support').getByText('地方創生青年培力工作站').count())
            failures.push('About guide missing funding acknowledgment');
        }
        if(route==='/entries/labor-health-insurance/' && [390,1440].includes(width)){
          const cta=page.locator('.insurance-article .insurance-calculator-cta');
          if(await cta.count()!==1) failures.push('Labor-health entry must contain exactly one prominent calculator shortcut');
          else {
            const href=await cta.getAttribute('href');
            if(!href?.endsWith('/tools/insurance-2027/'))
              failures.push('Labor-health calculator shortcut points to wrong page: '+href);
            const intro=page.locator('.article.guide-article > h2').first();
            const order=await cta.evaluate((node)=>{
              const heading=node.closest('.article.guide-article')?.querySelector(':scope > h2');
              return heading ? Boolean(node.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING) : false;
            });
            if(!order) failures.push('Calculator shortcut should appear before the first chapter');
            if(!await cta.isVisible()) failures.push('Calculator shortcut is not visible at '+width+'px');
          }
        }
        if(['/tools/insurance-2026/','/tools/insurance-2027/'].includes(route) && [390,1440].includes(width)) {
          const rangeCell=page.locator('.wage-combined-table tbody tr:first-child td:nth-child(2)');
          const note=rangeCell.locator('.wage-range-first-note');
          if(!await note.count()) failures.push('First insurance grade explanatory line is missing');
          else {
            const geometry=await rangeCell.evaluate(node=>{
              const main=node.querySelector('.wage-range-value span:first-child').getBoundingClientRect();
              const note=node.querySelector('.wage-range-first-note').getBoundingClientRect();
              return {lineBreak:note.top>=main.bottom-1,width:node.getBoundingClientRect().width};
            });
            if(!geometry.lineBreak) failures.push(width+'px salary first-grade note should occupy second line');
            if(width===1440 && geometry.width>145)
              failures.push('Salary range column is wider than neighboring grade ranges: '+geometry.width+'px');
          }
        }
        if(width===390 && ['/tools/insurance-2026/','/tools/insurance-2027/'].includes(route)) {
          const nextYear=route.includes('2027');
          const fullTable = page.locator('.wage-combined-table');
          const rows = fullTable.locator('tbody tr');
          if((await fullTable.count())!==1 || (await rows.count())!==(nextYear?57:58))
            failures.push('Insurance levels must appear in ONE table containing all grades for '+route+'');
          if(await page.locator('.wage-grade-details').count())
            failures.push('Split/collapsible insurance grade tables still exist');
          const salaryRow = page.locator('.wage-combined-table tr[data-insurance-grade="34800"]');
          if(await salaryRow.count()) {
            const totals = await salaryRow.locator('.wage-total-cell').allTextContents();
            if(totals.join('|') !== (nextYear?'6,939|1,445':'6,817|1,410'))
              failures.push('Unified insurance grade 34,800 totals mismatch: '+totals.join(' / '));
          }
          if(await page.locator('.wage-combined-table tr.wage-current-row').count()!==1)
            failures.push('One current salary row should be highlighted');

          const displayed=await page.locator('#out-employee-total').innerText();
          const employer=await page.locator('#out-employer-total').innerText();
          if(displayed!==(nextYear?'1,445 元':'1,410 元')||employer!==(nextYear?'6,939 元':'6,817 元'))
            failures.push(route+' salary calculator 34k default mismatch: '+displayed+' / '+employer);
          await page.locator('#wage-monthly').fill('45801');
          const cap=await page.locator('#out-labor-grade').innerText();
          if(cap!=='45,800 元') failures.push('Labor insurance 45,800 upper bound failed: '+cap);
          const activeAfterChange = page.locator('.wage-combined-table tbody tr.wage-current-row');
          if((await activeAfterChange.count())!==1 ||
            await activeAfterChange.first().getAttribute('data-insurance-grade')!=='48200')
            failures.push('Changing salary must highlight only the new 48,200 grade');
          const oldGrade=page.locator('.wage-combined-table tr[data-insurance-grade="34800"]');
          if(await oldGrade.evaluate(row=>row.classList.contains('wage-current-row') ||
            row.classList.contains('wage-example-row')))
            failures.push('34,800 grade retains obsolete highlight after salary change');
          if(await page.locator('.wage-combined-table .wage-example-row').count()!==0)
            failures.push('Static original 34,800 highlight must not exist');
          await page.locator('#wage-monthly').fill('34000');
          const activeAfterReset=page.locator('.wage-combined-table tbody tr.wage-current-row');
          if((await activeAfterReset.count())!==1 ||
            await activeAfterReset.first().getAttribute('data-insurance-grade')!=='34800')
            failures.push('Returning salary to 34,000 must restore only the 34,800 highlight');
          await page.locator('#wage-dependents').selectOption('1');
          const dep=await page.locator('#out-employee-health').innerText();
          if(dep!=='1,080 元')failures.push('Health dependent multiplier failed: '+dep);
          await page.locator('#wage-dependents').selectOption('0');
          await page.locator('#wage-accident-choice').selectOption('0.12');
          const occ=await page.locator('#out-employer-accident').innerText();
          if(occ!=='42 元')failures.push('Accident insurance calculation failed: '+occ);
        }
        if(width===390 && route==='/knowledge/tools/') {
          if(!await page.locator('a[href$="/tools/insurance-2026/"]').count())
            failures.push('2026 insurance calculator not listed in Tools & Skills');
          const pdf=page.locator('a[download][href$="/downloads/youth-workstation-proposal-114.pdf"]');
          const xlsx=page.locator('a[download][href$="/經費案例.xlsx"]');
          if(!(await pdf.count()) || !(await xlsx.count())) failures.push('Practical downloads missing from tools category');
          const nav=page.locator('.desktop-nav');
          if(!(await nav.getByText('關於指南',{exact:true}).count())) failures.push('About link missing from navigation');
          if(await nav.getByText('文件與範本',{exact:true}).count()) failures.push('Removed downloads navigation still present');
        }
        if(route==='/' && width===390) {
          const support = page.locator('.desktop-nav .nav-support');
          if((await support.getAttribute('href'))!=='https://mountcounty.com/shop/')
            failures.push('Support shop link missing from header');
          const bubble = page.locator('.guide-question-card-bubble').first();
          if(await bubble.count()){
            const bg=await bubble.evaluate(node=>getComputedStyle(node).backgroundColor);
            if(bg!=='rgba(0, 0, 0, 0)')failures.push('Question card still has bubble background '+bg);
          }
        }
        if(route==='/knowledge/tools/' && width===390) {
          if(await page.locator('a[href$="/tools/nhi-calculator/"]').count()===0)
            failures.push('Calculator missing from knowledge tools');
        }
        const data = await page.evaluate(() => {
          const viewport=window.innerWidth;
          const docWidth=document.documentElement.scrollWidth,bodyWidth=document.body.scrollWidth;
          const offenders=[...document.querySelectorAll('main *')].filter(node => {
            const rect=node.getBoundingClientRect(),style=getComputedStyle(node);
            if(style.display==='none'||style.visibility==='hidden'||rect.width<1||rect.height<1) return false;
            if(rect.right<=viewport+3&&rect.left>=-3) return false;
            for(let p=node.parentElement;p&&p!==document.body;p=p.parentElement){
              if(/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) return false;
            }
            return true;
          }).slice(0,12).map(node => node.tagName.toLowerCase()+'.'+
            String(node.className||'').replace(/\s+/g,'.').slice(0,75));
          const innerScrollers=[...document.querySelectorAll('.article.guide-article *')]
            .filter(node=>{
              const style=getComputedStyle(node);
              const box=node.getBoundingClientRect();
              return /auto|scroll/.test(style.overflowX) &&
                node.clientWidth>=90 && box.height>0 && node.scrollWidth>node.clientWidth+8;
            }).map(node=>({tag:node.tagName.toLowerCase(),
              className:String(node.className||'').replace(/\s+/g,'.').slice(0,90),
              width:node.clientWidth,scrollWidth:node.scrollWidth})).slice(0,12);
          const form=document.querySelector('.hero .search-form'),art=document.querySelector('.hero .hero-art');
          const a=form?.getBoundingClientRect(),b=art?.getBoundingClientRect();
          return {viewport,docWidth,bodyWidth,offenders,innerScrollers,heroFormBottom:a?.bottom,heroArtTop:b?.top};
        });
        records.push({route,width,...data});
        if(data.docWidth>data.viewport+3||data.bodyWidth>data.viewport+3) {
          failures.push(width+'px '+route+': horizontal overflow '+data.docWidth+'/'+data.bodyWidth+
            ' (viewport '+data.viewport+'); candidates '+data.offenders.join(', '));
        }
        if(route==='/'&&width<=430&&data.heroArtTop<data.heroFormBottom+4) {
          failures.push(width+'px homepage: artwork overlaps search controls');
        }
        if(data.offenders.length&&width<500) {
          warnings.push(width+'px '+route+': outside-box '+data.offenders.join(', '));
        }
        if(width<=430&&data.innerScrollers.length) {
          failures.push(width+'px '+route+': inner horizontal scrollers '+
            data.innerScrollers.map(x=>x.tag+'.'+x.className+' ('+x.width+'/'+x.scrollWidth+')').join(', '));
        }
        // Every responsive table card must preserve an explicit source-column label.
        if(width<=430) {
          const tables = await page.locator('.guide-mobile-stack > table').count();
          if(tables>0) {
            const labelled = await page.evaluate(() =>
              [...document.querySelectorAll('.guide-mobile-stack > table')].every(table =>
                [...table.querySelectorAll('tbody tr')].every(row =>
                  [...row.children].every(cell => cell.matches('td,th')
                    ? Boolean(cell.getAttribute('data-guide-label')) &&
                    Boolean(cell.querySelector(':scope > .guide-mobile-cell-value')) : true))));
            if(!labelled) failures.push(width+'px '+route+': stacked table has unlabeled data cells');
          }
        }
        if(width===390&&route.startsWith('/entries/')) {
          const stacks=page.locator('.guide-mobile-stack');
          if(await stacks.count()) {
            const closed=page.locator('.insurance-grade-details');
            if(await closed.count()) await closed.evaluate(node=>{node.open=true;});
            await stacks.first().scrollIntoViewIfNeeded({timeout:5000});
            await page.screenshot({
              path:'qa-screenshots/table-'+route.split('/')[2]+'.png',fullPage:false
            });
          }
        }
        const shots={'/':'home','/about/':'about','/entries/why-establish-legal-person/':'entry',
          '/feedback/':'feedback','/tools/nhi-calculator/':'calculator'};
        if(shots[route]&&[390,768,1440].includes(width)) {
          await page.screenshot({path:'qa-screenshots/'+shots[route]+'-'+width+'.png',
            fullPage:route==='/'&&width===390});
        }
      } catch(e){failures.push(width+'px '+route+': '+e.message);}
      finally {await page.close();}
    }
    await context.close();
    console.log('Checked '+width+'px on '+routes.length+' routes');
  }

  // Site-wide notes: POST without choosing an entry, using the EXISTING
  // Cloudflare Worker schema and the same Turnstile verification action.
  // Tests mock responses locally; no real D1 records or secrets are touched.
  for(const width of [390,1440]){
    const context=await browser.newContext({
      viewport:{width,height:900},deviceScaleFactor:width===390?2:1,
      isMobile:width===390,hasTouch:width===390
    });
    const page=await context.newPage();
    const outgoing=[];
    try{
      await page.addInitScript(()=>{
        window.turnstile={
          render:()=>3,getResponse:()=> 'fake-local-qa-turnstile-token',
          reset:()=>{}
        };
      });
      const sample={
        id:'33333333-3333-4333-8333-333333333333',
        entry_id:'site-feedback',entry_title:'網站整體留言與新主題建議',
        section_id:'',quote:'',author:'讀者建議',kind:'supplement',
        body:'【希望新增的主題】\n建議主題：社區活動中心\n想學習如何申請使用社區活動中心與相關文件。',
        status:'approved',created_at:'2026-11-06T00:00:00.000Z',admin_reply:''
      };
      const articleSample={
        id:'44444444-4444-4444-8444-444444444444',
        entry_id:'income-withholding',entry_title:'預扣所得稅',
        section_id:'',quote:'課程講師費如何扣繳？',author:'社區工作者',kind:'question',
        body:'請問課程講師費如何處理預扣所得稅？',
        status:'resolved',created_at:'2026-11-05T00:00:00.000Z',
        admin_reply:'已補充課程與所得分類的案例。'
      };
      await page.route('**/api/comments?*',async route=>{
        await route.fulfill({status:200,
          headers:{'Content-Type':'application/json','Access-Control-Allow-Origin':'*'},
          body:JSON.stringify({ok:true,items:[sample,articleSample],has_more:false})});
      });
      await page.route('**/api/comments',async route=>{
        if(route.request().method()==='POST') {
          outgoing.push(route.request().postDataJSON());
          await route.fulfill({status:201,
            headers:{'Content-Type':'application/json','Access-Control-Allow-Origin':'*'},
            body:JSON.stringify({ok:true,status:'pending',message:'已收到留言，審核通過後會公開。'})});
        }else{
          await route.fulfill({status:405,body:'{"ok":false}'});
        }
      });
      await page.goto(origin+'/feedback/',{waitUntil:'domcontentloaded'});
      const form=page.locator('#guide-direct-form');
      await form.waitFor({state:'visible',timeout:10000});
      const proposed=page.locator('.guide-feedback-note-kind').filter({hasText:'新主題建議'});
      await proposed.waitFor({state:'visible',timeout:10000});
      if(await proposed.count()!==1)failures.push(width+'px: published site suggestion not tagged correctly');
      if(await page.locator('.guide-feedback-note').count()!==2)
        failures.push(width+'px: public feed should show all two moderated notes by default');
      const scopes=await page.locator('.guide-feedback-note-scope').allTextContents();
      if(scopes.join(',')!=='整體網站,個別文章')
        failures.push(width+'px: site and article note scopes not clearly labelled '+scopes.join(','));
      const publicLinks=page.locator('.guide-feedback-note-entry');
      if(await publicLinks.count()!==1||
         await publicLinks.first().getAttribute('href')!=='/entries/income-withholding/')
        failures.push(width+'px: article note should link to its entry, site-wide note should not have an article link');
      if(await page.locator('.guide-feedback-editor-response').count()!==1)
        failures.push(width+'px: published editor response missing');
      await page.locator('[data-filter-scope="site"]').click();
      if(await page.locator('.guide-feedback-note').count()!==1||
         !await page.locator('.guide-feedback-note-kind').first().innerText().then(s=>s.includes('新主題建議')))
        failures.push(width+'px: site-wide filter did not show the correct note');
      await page.locator('[data-filter-kind="question"]').click();
      if(await page.locator('.guide-feedback-note').count()!==0)
        failures.push(width+'px: combined filters should yield zero mismatched notes');
      await page.locator('[data-filter-scope="article"]').click();
      if(await page.locator('.guide-feedback-note').count()!==1||
         !await page.locator('.guide-feedback-note-kind').first().innerText().then(s=>s.includes('提問諮詢')))
        failures.push(width+'px: article-question filter failed');
      await page.locator('[data-filter-reset]').click();
      if(await page.locator('.guide-feedback-note').count()!==2||
         !await page.locator('[data-filter-reset]').isHidden())
        failures.push(width+'px: clear-filters action did not restore full note list');
      await form.locator('select[name="topic_kind"]').selectOption('topic');
      await form.locator('input[name="subject"]').fill('地方課程經費核銷');
      await form.locator('textarea[name="body"]').fill('希望有社區親子課程經費編列和實際核銷的對照案例。');
      await form.locator('[data-direct-submit]').click();
      await page.waitForFunction(()=>document.querySelector('#guide-direct-message')
        ?.textContent?.includes('已收到你的留言'),{timeout:5000});
      if(outgoing.length!==1)failures.push(width+'px: expected one site suggestion request, got '+outgoing.length);
      const sent=outgoing[0]||{};
      if(sent.entry_id!=='site-feedback'||sent.entry_title!=='網站整體留言與新主題建議'||
         sent.kind!=='supplement'||!sent.body?.startsWith('【希望新增的主題】\n')||
         !sent.body?.includes('地方課程經費核銷')||
         sent.turnstile_token!=='fake-local-qa-turnstile-token'||
         sent.section_id!==''||sent.quote!=='')
        failures.push(width+'px: site suggestion request not compatible with Worker schema '+JSON.stringify(sent).slice(0,240));
      await form.locator('select[name="topic_kind"]').selectOption('site');
      const title=page.locator('#guide-direct-subject-wrap');
      if(await title.isVisible()) failures.push(width+'px: topic-only title still visible for general website feedback');
      await form.locator('textarea[name="body"]').fill('我覺得手機上的詞條搜尋結果可以讓標題和預覽更容易辨識。');
      await form.locator('[data-direct-submit]').click();
      await page.waitForFunction(()=>document.querySelector('#guide-direct-message')
        ?.textContent?.includes('已收到你的留言'),{timeout:5000});
      if(outgoing.length!==2||outgoing[1]?.kind!=='supplement'||
         !outgoing[1]?.body?.startsWith('【網站使用建議】\n'))
        failures.push(width+'px: general website suggestion incorrectly serialized');
      await page.screenshot({path:'qa-screenshots/feedback-direct-'+width+'.png',fullPage:false});
      console.log('Direct moderated feedback tested at '+width+'px: two kinds, two POST requests, no D1 writes.');
    }catch(error){
      failures.push(width+'px direct site feedback functional test: '+error.message);
    }finally{await page.close();await context.close();}
  }

  // Text selection itself must never display the feedback popup.
  // Only hovering the highlighted characters may reveal it.
  for(const width of [390,1440]){
    const context=await browser.newContext({
      viewport:{width,height:900},deviceScaleFactor:width===390?2:1,
      isMobile:width===390,hasTouch:width===390
    });
    const page=await context.newPage();
    try{
      await page.goto(origin+'/entries/labor-health-insurance/',{waitUntil:'domcontentloaded'});
      await page.locator('.article.guide-article p').first().scrollIntoViewIfNeeded();
      const rect=await page.locator('.article.guide-article p').first().evaluate(p=>{
        const walker=document.createTreeWalker(p,NodeFilter.SHOW_TEXT);
        let node,found=null;
        while((node=walker.nextNode())) {
          if(node.textContent.trim().length>10){found=node;break;}
        }
        if(!found) throw new Error('Could not find selectable article text');
        const range=document.createRange();
        range.setStart(found,0);range.setEnd(found,Math.min(13,found.textContent.length));
        const selection=window.getSelection();
        selection.removeAllRanges();selection.addRange(range);
        document.dispatchEvent(new Event('selectionchange'));
        const r=range.getClientRects()[0];
        return {x:r.left+Math.min(r.width/2,30),y:r.top+r.height/2};
      });
      await page.waitForTimeout(170);
      const action=page.locator('#guide-feedback-select');
      if(await action.isVisible()) failures.push(width+'px selection should not immediately show popup');
      if(width===1440) {
        // Repeated selection updates and mouseup are intentionally inert.
        await page.evaluate(()=>document.dispatchEvent(new MouseEvent('mouseup',{bubbles:true})));
        await page.waitForTimeout(150);
        if(await action.isVisible()) failures.push('Desktop mouseup unexpectedly reveals feedback action');
        await page.mouse.move(rect.x,rect.y);
        await action.waitFor({state:'visible',timeout:2500});
        await page.mouse.move(2,2);
        await page.waitForTimeout(450);
        if(await action.isVisible()) failures.push('Feedback popup stays visible after cursor leaves selection');
        await page.mouse.move(rect.x,rect.y);
        await action.waitFor({state:'visible',timeout:2500});
        await action.click();
        if(!await page.locator('#guide-feedback-dialog').evaluate(el=>el.open))
          failures.push('Hover-triggered feedback button did not open note dialog');
      } else {
        // Simulate deliberate second tap inside already selected text.
        const tapped=await page.evaluate(({x,y})=>{
          const selection=window.getSelection();
          const r=selection.getRangeAt(0);
          const textNode=r.startContainer;
          const target=textNode.nodeType===Node.TEXT_NODE?textNode.parentElement:textNode;
          const touch=new Touch({identifier:0,target,clientX:x,clientY:y});
          target.dispatchEvent(new TouchEvent('touchstart',{touches:[touch],targetTouches:[touch],changedTouches:[touch],bubbles:true}));
          target.dispatchEvent(new TouchEvent('touchend',{touches:[],targetTouches:[],changedTouches:[touch],bubbles:true}));
          return !!target;
        },rect);
        if(!tapped)failures.push('Touch feedback test could not dispatch deliberate tap');
        await action.waitFor({state:'visible',timeout:3000});
      }
      console.log('Text highlight interaction checked at '+width+'px.');
    }catch(error){
      failures.push(width+'px text selection interaction: '+error.message);
    }finally{await page.close();await context.close();}
  }

  // Functional + visual regression: two different quotes inside ONE paragraph
  // must produce ONE badge, and no paragraph-wide highlighting.
  const twoNotes = [
    {id:'11111111-1111-4111-8111-111111111111',
      entry_id:'why-establish-legal-person',entry_title:'為什麼要成立法人？',
      section_id:'',quote:'假設你和朋友一起經營工作室',
      author:'示例 A',kind:'question',body:'請問這一段可以再補充工作室的案例嗎？',
      status:'approved',created_at:'2026-11-06T00:00:00.000Z',admin_reply:''},
    {id:'22222222-2222-4222-8222-222222222222',
      entry_id:'why-establish-legal-person',entry_title:'為什麼要成立法人？',
      section_id:'',quote:'最後欠下一筆付不出來的錢',
      author:'示例 B',kind:'supplement',body:'這一段如果加上財產清算的說明會更清楚。',
      status:'approved',created_at:'2026-11-06T01:00:00.000Z',admin_reply:''}
  ];
  for(const width of [390,1440]) {
    const context=await browser.newContext({viewport:{width,height:900},
      deviceScaleFactor:width===390?2:1,isMobile:width===390,hasTouch:width===390});
    const page=await context.newPage();
    try{
      await page.route('**/api/comments?*', async route => {
        const req=new URL(route.request().url());
        const isArticle=req.searchParams.get('entry')==='why-establish-legal-person';
        await route.fulfill({status:200,
          headers:{'Content-Type':'application/json','Access-Control-Allow-Origin':'*'},
          body:JSON.stringify({ok:true,items:isArticle?twoNotes:[],has_more:false})});
      });
      await page.goto(origin+'/entries/why-establish-legal-person/',{waitUntil:'domcontentloaded'});
      await page.locator('.guide-annotation-marker').first().waitFor({timeout:12000});
      const marks=page.locator('.guide-annotation-marker');
      const markCount=await marks.count();
      const label=await marks.first().innerText();
      if(markCount!==1||!label.includes('2 則留言')){
        failures.push(width+'px annotation grouping: got '+markCount+' markers, label '+label);
      }
      await marks.first().click();
      const dialog=page.locator('#guide-feedback-notes-dialog');
      const opened=await dialog.evaluate(node=>node.open);
      const shown=await dialog.locator('[data-feedback-paragraph-notes] .guide-feedback-note').count();
      if(!opened||shown!==2)failures.push(width+'px annotation dialog: open='+opened+', notes='+shown);
      await page.screenshot({path:'qa-screenshots/annotation-'+width+'.png',fullPage:false});
      console.log('Annotation grouping '+width+'px: '+markCount+' paragraph marker, '+shown+' notes.');
    } catch(error){
      failures.push(width+'px annotation functional test: '+error.message);
    } finally {await page.close();await context.close();}
  }
} finally {await browser.close();}
await writeFile('qa-screenshots/layout-results.json',JSON.stringify({failures,warnings,records},null,2));
console.log('Total browser viewport cases: '+records.length);
console.log('Warnings: '+warnings.length);
warnings.slice(0,20).forEach(x=>console.log('WARN '+x));
if(failures.length){
  console.error('Responsive audit failed ('+failures.length+')');
  failures.forEach(x=>console.error('FAIL '+x));
  process.exitCode=1;
} else console.log('PASS: no horizontal page overflow or search/art overlap at tested sizes.');
