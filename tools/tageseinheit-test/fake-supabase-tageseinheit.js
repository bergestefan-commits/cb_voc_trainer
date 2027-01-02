const { chromium } = require('playwright');
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:'u1',role:'authenticated',aud:'authenticated',exp:4102444800,email:'kid@vokabelheft.local'})+'.sig';
const words = ["casa","acqua","pane","latte","vino","caffè","birra","pizza","pasta","mela","uovo","sale","zucchero","burro","carne","pesce","riso","frutta","verdura","formaggio"];
const vocab = words.map((w,i)=>({id:"u1-"+w,deck:"it",unit:"1",en:w,de:"de-"+w,hint:null,sort:i,example:null,example_de:null,owner_account:"a1"}));
const old = new Date(Date.now()-20*86400000).toISOString();
const progress = words.slice(0,8).flatMap(w=>[{user_id:"u1",word_id:"u1-"+w,direction:"recognize",box:2,right_count:3,wrong_count:0,last_seen:old,checks:0}]);
const T = {
  profiles:{id:"u1",username:"kid",display_name:"Kid",role:"kid",account_id:"a1",is_operator:false,avatar:null,theme:null,title:null,daily_minutes:10,consent_at:null},
  decks:[{id:"it",name:"Italienisch",lang:"it-IT",lang_name:"Italienisch",sort:1,owner_account:"a1",visibility:"private",share_status:null}],
  deck_access:[{user_id:"u1",deck_id:"it",new_per_day:null}], vocab, progress,
  learning_paths:{id:"P1",template_id:"T1",target_date:null,tempo:"normal",status:"active",started_at:old,review_templates:[],feedback:null,feedback_at:null,feedback_handled_at:null,feedback_source:null,skipped:[]},
  path_templates:{id:"T1",title:"Testpfad",lang:"it",level:"A1",goal:"reise",steps:[{deck:"it",unit:"1",typ:"vokabeln"}],focus:null,next_id:null,series_id:null},
};
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext(); const pg = await ctx.newPage();
  const errs=[]; pg.on('pageerror',e=>errs.push(e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push('console:'+m.text())});
  await pg.route(/supabase\.co/, async r => {
    const u = new URL(r.request().url()), m = r.request().method();
    const h = {'access-control-allow-origin':'*','access-control-allow-headers':'*','content-type':'application/json'};
    if (m==='OPTIONS') return r.fulfill({status:204,headers:h});
    const one = (r.request().headers()['accept']||'').includes('pgrst.object');
    let body = [];
    if (u.pathname.includes('/rest/v1/rpc/')) { const n=u.pathname.split('/').pop(); body = n==='my_path_units'?{value:null}:n==='my_billing'?{enabled:false}:{ok:true}; }
    else if (u.pathname.includes('/rest/v1/')) {
      const t=u.pathname.split('/').pop(); if (m==='GET'||m==='HEAD') { const d=T[t]; body = d===undefined?[]:(Array.isArray(d)?d:(one?d:[d])); } else body=[];
    } else if (u.pathname.includes('/auth/v1/user')) body={id:'u1',email:'kid@vokabelheft.local',aud:'authenticated'};
    return r.fulfill({status: m==='POST'?201:200, headers:h, body: JSON.stringify(body)});
  });
  await pg.addInitScript(([jwt])=>{ const s={access_token:jwt,refresh_token:'r',token_type:'bearer',expires_in:999999,expires_at:4102444800,user:{id:'u1',aud:'authenticated',email:'kid@vokabelheft.local',app_metadata:{},user_metadata:{}}};
    localStorage.setItem('vh.auth',JSON.stringify(s)); localStorage.setItem('vh.u.u1.helpseen','true'); }, [jwt]);
  await pg.goto('http://localhost:8011/index.html?env=live'); await pg.waitForTimeout(2500);
  console.log('view:', await pg.evaluate(()=>[...document.querySelectorAll('section[id^=view-]')].filter(s=>!s.hidden).map(s=>s.id).join()));
  console.log('pathStart:', await pg.evaluate(()=>{const b=document.getElementById('pathStart');return b?b.textContent+' '+b.disabled:'none'}));
  // Tageseinheit durchspielen
  for (let step=0; step<200; step++) {
    const st = await pg.evaluate(()=>{
      const vis=id=>{const e=document.getElementById(id);return e&&!e.hidden&&e.offsetParent!==null};
      if (vis('view-result')) return 'result'; if (vis('view-session')) return 'session'; if (vis('view-practice')) return 'home'; return 'other'});
    if (st==='home') { const ok = await pg.evaluate(()=>{const b=document.getElementById('pathStart'); if(b&&!b.disabled){b.click();return true}return false}); if(!ok) break; }
    else if (st==='session') {
      await pg.evaluate(async()=>{
        const vis=id=>{const e=document.getElementById(id);return e&&!e.hidden};
        if (vis('next')) return document.getElementById('next').click();
        if (vis('mcBox')) { const c=document.querySelector('#choices button'); const w=S.cards?null:null; 
          const right=[...document.querySelectorAll('#choices button')].find(x=>x.textContent.startsWith('de-')&&document.getElementById('prompt').textContent.includes(x.textContent.slice(3)))||document.querySelector('#choices button'); return right.click(); }
        if (vis('writeForm')) { const p=document.getElementById('prompt').textContent; document.getElementById('answer').value=p.replace('de-',''); return document.getElementById('check').click(); }
      });
    } else if (st==='result') {
      const t = await pg.evaluate(()=>({title:document.getElementById('resultTitle').textContent, again:document.getElementById('again').hidden?'':document.getElementById('again').textContent, feel:document.getElementById('dayFeel').hidden?'':document.getElementById('dayFeel').innerText.replace(/\n+/g,' | ')}));
      console.log('RESULT', JSON.stringify(t));
      if (t.feel) break;
      if (t.again) await pg.evaluate(()=>document.getElementById('again').click()); else break;
    }
    await pg.waitForTimeout(150);
  }
  console.log('S', await pg.evaluate(()=>[...document.querySelectorAll('#view-session *')].filter(e=>e.offsetParent&&e.children.length===0&&e.textContent.trim()).map(e=>e.id+':'+e.textContent.trim().slice(0,30)).join(' | ')));
  await pg.screenshot({path:'/tmp/pw/end.png'});
  // Auswahl treffen
  const clicked = await pg.evaluate(()=>{const b=[...document.querySelectorAll('#dayFeel button')].find(x=>x.textContent==='Zu schwer'); if(b){b.click();return true}return false});
  console.log('clicked', clicked, await pg.evaluate(()=>document.getElementById('dayFeel').innerText.replace(/\n+/g,' | ')));
  console.log('stored', await pg.evaluate(()=>[localStorage.getItem('vh.u.u1.dayfeel'),localStorage.getItem('vh.u.u1.dayfeelhist')]));
  await pg.evaluate(()=>{ localStorage.setItem('vh.u.u1.dayfeel', JSON.stringify({day:"2027-01-01",feel:"hard",path:"P1"})); localStorage.removeItem('vh.u.u1.dayunit'); });
  await pg.reload(); await pg.waitForTimeout(2500);
  console.log('NEXT', await pg.evaluate(()=>{ const i=pathInfo(); const r=unitFreshRun(i); return JSON.stringify({plan:r.plan,feel:r.feel,note:(document.querySelector('#pathBox, body').innerText.match(/Weil es gestern[^.]*\./)||[null])[0]}); }));
  await pg.evaluate(()=>{ unitSave(unitFreshRun(pathInfo())); });
  console.log('consumed', await pg.evaluate(()=>localStorage.getItem('vh.u.u1.dayfeel')));
  console.log('errors', errs.slice(0,8));
  await b.close();
})();
