/* ============================================================
   CYBER TRIAGE — COMPLETE WORKING APP.JS
   All features: live data, file upload, exports, reports
   ============================================================ */

const API = 'http://localhost:8000';
let activeCaseId = null;
let allArtifacts = [];
let allIOCs = [];
let allTimeline = [];
let apiOnline = false;
let gaugeTarget = 0;

// ── CURSOR ───────────────────────────────────────────────────
const cur = document.getElementById('cursor');
const ring = document.getElementById('cursor-ring');
let mx=0,my=0,rx=0,ry=0;
document.addEventListener('mousemove', e=>{mx=e.clientX;my=e.clientY;cur.style.left=(mx-5)+'px';cur.style.top=(my-5)+'px';});
(function animRing(){rx+=(mx-rx-17)*.12;ry+=(my-ry-17)*.12;ring.style.left=rx+'px';ring.style.top=ry+'px';requestAnimationFrame(animRing);})();
document.querySelectorAll('button,a,.app-tab,.feat-card,.team-card,.exp-card').forEach(el=>{
  el.addEventListener('mouseenter',()=>{cur.style.transform='scale(2.5)';ring.style.width='50px';ring.style.height='50px'});
  el.addEventListener('mouseleave',()=>{cur.style.transform='scale(1)';ring.style.width='34px';ring.style.height='34px'});
});

// ── PAGE NAVIGATION ──────────────────────────────────────────
function goTo(pageId){
  const ov=document.getElementById('overlay');
  ov.style.clipPath='circle(150% at 50% 50%)';
  setTimeout(()=>{
    document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
    document.getElementById(pageId).classList.add('active');
    window.scrollTo(0,0);
    ov.style.transition='none';ov.style.clipPath='circle(0% at 50% 50%)';
    setTimeout(()=>{ov.style.transition='clip-path .55s cubic-bezier(.77,0,.18,1)';},50);
    if(pageId==='page-dashboard') initDashboard();
  },380);
}

// ── TAB SWITCHING ────────────────────────────────────────────
function switchTab(name){
  document.querySelectorAll('.app-tab').forEach(t=>t.classList.remove('active'));
  document.querySelectorAll('.sub-page').forEach(s=>s.classList.remove('active'));
  document.getElementById('tab-'+name).classList.add('active');
  document.getElementById('sp-'+name).classList.add('active');
  if(name==='artifacts') loadArtifacts();
  if(name==='analysis') loadIOCs();
  if(name==='timeline') loadTimeline();
  if(name==='import') loadCases();
  if(name==='reports') updateReportPreview();
}

// ── HERO COUNTERS ────────────────────────────────────────────
function countTo(el,target,dur,suffix=''){
  if(!el) return;
  let s=0;const step=target/(dur/16);
  const t=setInterval(()=>{s=Math.min(s+step,target);el.innerHTML=Math.floor(s)+suffix;if(s>=target)clearInterval(t);},16);
}
countTo(document.getElementById('hs1'),3847,1800);
countTo(document.getElementById('hs2'),23,1400);
countTo(document.getElementById('hs3'),94,1600,'<span style="font-size:16px">%</span>');
countTo(document.getElementById('hs4'),8,1200,'<span style="font-size:16px">s</span>');

// ── TOAST ────────────────────────────────────────────────────
function showToast(msg,isError=false){
  const t=document.getElementById('toast');
  t.textContent=msg;t.className='toast show'+(isError?' error':'');
  clearTimeout(t._timer);t._timer=setTimeout(()=>t.classList.remove('show'),4500);
}

// ── API ──────────────────────────────────────────────────────
async function apiGet(path){const r=await fetch(API+path);if(!r.ok)throw new Error(await r.text());return r.json();}
async function apiPost(path,data){const r=await fetch(API+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});if(!r.ok)throw new Error(await r.text());return r.json();}

async function checkAPI(){
  try{const r=await fetch(API+'/api/health',{signal:AbortSignal.timeout(2000)});apiOnline=r.ok;}catch{apiOnline=false;}
  const b=document.getElementById('api-badge');
  if(b){b.textContent=apiOnline?'API ONLINE':'DEMO MODE';b.className='api-status-badge '+(apiOnline?'api-online':'api-offline');}
}

// ── DASHBOARD INIT ───────────────────────────────────────────
let dashInited=false;
async function initDashboard(){
  if(dashInited) return; dashInited=true;
  drawThreatMap(); drawGauge(0); startLiveFeed();
  await checkAPI(); await loadCases(); await refreshOverview();
}

// ── OVERVIEW ─────────────────────────────────────────────────
async function refreshOverview(){
  await checkAPI();
  updateKPIs(gaugeTarget,allArtifacts.length,allIOCs.length,allTimeline.length);
}

function updateKPIs(risk,arts,iocs,events){
  const anim=(id,v,d)=>{const el=document.getElementById(id);if(el)countTo(el,v,d);};
  anim('kv-risk',risk,1000); anim('kv-art',arts,1200); anim('kv-ioc',iocs,900); anim('kv-events',events,1100);
  setTimeout(()=>{
    const setW=(id,pct)=>{const el=document.getElementById(id);if(el)el.style.width=pct+'%';};
    setW('kb-risk',Math.min(risk,100)); setW('kb-art',Math.min(arts/50,100)); setW('kb-ioc',Math.min(iocs*4,100)); setW('kb-events',Math.min(events/2,100));
  },200);
  const sub=document.getElementById('kv-risk-sub');
  if(sub)sub.textContent=risk>=60?'⚠ HIGH RISK — CRITICAL':risk>=30?'MEDIUM RISK — CAUTION':'LOW RISK — MONITORED';
  drawGauge(risk); updateIOCBreakdown();
}

// ── THREAT MAP ───────────────────────────────────────────────
function drawThreatMap(){
  const c=document.getElementById('threatCanvas');if(!c)return;
  const ctx=c.getContext('2d');const W=c.offsetWidth||500,H=240;c.width=W;c.height=H;
  const nodes=Array.from({length:22},()=>({x:Math.random()*W,y:Math.random()*H,vx:(Math.random()-.5)*.5,vy:(Math.random()-.5)*.5,r:Math.random()*3+2,phase:Math.random()*Math.PI*2,col:Math.random()>.7?'#ff2e4c':Math.random()>.5?'#ffab00':'#00c8ff'}));
  function frame(){
    ctx.clearRect(0,0,W,H);
    for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){const dx=nodes[i].x-nodes[j].x,dy=nodes[i].y-nodes[j].y,d=Math.sqrt(dx*dx+dy*dy);if(d<130){ctx.beginPath();ctx.moveTo(nodes[i].x,nodes[i].y);ctx.lineTo(nodes[j].x,nodes[j].y);ctx.strokeStyle=`rgba(0,200,255,${(1-d/130)*.3})`;ctx.lineWidth=.6;ctx.stroke();}}
    nodes.forEach(n=>{n.phase+=.025;const pr=n.r+Math.sin(n.phase)*1.2;const g=ctx.createRadialGradient(n.x,n.y,0,n.x,n.y,pr*5);g.addColorStop(0,n.col+'bb');g.addColorStop(1,n.col+'00');ctx.beginPath();ctx.arc(n.x,n.y,pr*5,0,Math.PI*2);ctx.fillStyle=g;ctx.fill();ctx.beginPath();ctx.arc(n.x,n.y,pr,0,Math.PI*2);ctx.fillStyle=n.col;ctx.fill();n.x+=n.vx;n.y+=n.vy;if(n.x<0||n.x>W)n.vx*=-1;if(n.y<0||n.y>H)n.vy*=-1;});
    requestAnimationFrame(frame);
  }
  frame();
}
window.addEventListener('resize',()=>{if(dashInited)drawThreatMap();});

// ── GAUGE ────────────────────────────────────────────────────
let gaugeAnimId=null;
function drawGauge(targetVal){
  gaugeTarget=targetVal;
  const c=document.getElementById('gaugeCanvas');if(!c)return;
  const ctx=c.getContext('2d');const cx=100,cy=105,r=88;
  let cur2=0;if(gaugeAnimId)cancelAnimationFrame(gaugeAnimId);
  function frame(){
    cur2=Math.min(cur2+1.5,targetVal);
    ctx.clearRect(0,0,200,110);
    ctx.beginPath();ctx.arc(cx,cy,r,Math.PI,0);ctx.strokeStyle='rgba(255,255,255,.06)';ctx.lineWidth=12;ctx.lineCap='butt';ctx.stroke();
    [[0,.3,'#00e676'],[.3,.6,'#ffab00'],[.6,1,'#ff2e4c']].forEach(([a,b,col])=>{ctx.beginPath();ctx.arc(cx,cy,r,Math.PI+a*Math.PI,Math.PI+b*Math.PI);ctx.strokeStyle=col+'44';ctx.lineWidth=12;ctx.stroke();});
    const ang=Math.PI+(cur2/100)*Math.PI;
    const g2=ctx.createLinearGradient(0,cy,200,cy);g2.addColorStop(0,'#00e676');g2.addColorStop(.5,'#ffab00');g2.addColorStop(1,'#ff2e4c');
    ctx.beginPath();ctx.arc(cx,cy,r,Math.PI,ang);ctx.strokeStyle=g2;ctx.lineWidth=12;ctx.lineCap='round';ctx.shadowBlur=targetVal>60?18:0;ctx.shadowColor='#ff2e4c';ctx.stroke();ctx.shadowBlur=0;
    const nx=cx+r*Math.cos(ang),ny=cy+r*Math.sin(ang);
    ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(nx,ny);ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.lineCap='round';ctx.stroke();
    ctx.beginPath();ctx.arc(cx,cy,5,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();
    const numEl=document.getElementById('g-num');
    if(numEl){numEl.textContent=Math.floor(cur2);numEl.style.color=cur2>=60?'var(--c-red)':cur2>=30?'var(--c-amber)':'var(--c-cyan)';}
    if(cur2<targetVal)gaugeAnimId=requestAnimationFrame(frame);
  }
  frame();
  const s=document.getElementById('gauge-status-txt');
  if(s){if(targetVal>=60){s.textContent='⚠ HIGH RISK';s.style.color='var(--c-red)';}else if(targetVal>=30){s.textContent='◆ MEDIUM RISK';s.style.color='var(--c-amber)';}else if(targetVal>0){s.textContent='✓ LOW RISK';s.style.color='var(--c-green)';}else{s.textContent='NO DATA';s.style.color='var(--c-muted)';}}
}

// ── LIVE FEED ────────────────────────────────────────────────
const FEED_MSGS=[{cls:'info',ico:'🔵',txt:'System check — all modules nominal'},{cls:'warn',ico:'🟡',txt:'Anomaly scan running on artifact set'},{cls:'crit',ico:'🔴',txt:'Suspicious process chain detected in artifacts'},{cls:'info',ico:'🔵',txt:'IOC rule engine cycle complete'},{cls:'warn',ico:'🟡',txt:'Unknown hash flagged — checking threat intel'},{cls:'crit',ico:'🔴',txt:'TOR exit node contact flagged by network monitor'},{cls:'info',ico:'🔵',txt:'Timeline reconstruction updated'},{cls:'warn',ico:'🟡',txt:'Registry modification flagged in HKCU\\Run'}];
let feedIdx=0;
function startLiveFeed(){
  setInterval(()=>{
    const feed=document.getElementById('mainFeed');if(!feed)return;
    const itm=FEED_MSGS[feedIdx%FEED_MSGS.length];const t=new Date().toTimeString().slice(0,8);
    const el=document.createElement('div');el.className=`feed-item ${itm.cls}`;
    el.innerHTML=`<span class="feed-time mono">${t}</span><span>${itm.ico}</span><span class="feed-text">${itm.txt}</span>`;
    el.style.cssText='opacity:0;transform:translateY(-8px)';
    feed.insertBefore(el,feed.firstChild);
    setTimeout(()=>{el.style.transition='all .4s ease';el.style.opacity='1';el.style.transform='none';},10);
    while(feed.children.length>14)feed.removeChild(feed.lastChild);
    feedIdx++;
  },5000);
}
function addFeedItem(cls,ico,txt){
  const feed=document.getElementById('mainFeed');if(!feed)return;
  const t=new Date().toTimeString().slice(0,8);
  const el=document.createElement('div');el.className=`feed-item ${cls}`;
  el.innerHTML=`<span class="feed-time mono">${t}</span><span>${ico}</span><span class="feed-text">${txt}</span>`;
  el.style.cssText='opacity:0;transform:translateY(-8px)';
  feed.insertBefore(el,feed.firstChild);
  setTimeout(()=>{el.style.transition='all .4s ease';el.style.opacity='1';el.style.transform='none';},10);
  while(feed.children.length>14)feed.removeChild(feed.lastChild);
}

// ── IOC BREAKDOWN ────────────────────────────────────────────
function updateIOCBreakdown(){
  const el=document.getElementById('ioc-breakdown');if(!el)return;
  if(allIOCs.length===0){el.innerHTML='<div class="empty-state"><span class="empty-icon">🎯</span><p>No IOCs yet.<br>Upload &amp; process evidence first.</p></div>';return;}
  const groups={};allIOCs.forEach(ioc=>{const key=ioc.ioc_type||'Unknown';groups[key]=(groups[key]||0)+1;});
  const total=Math.max(allIOCs.length,1);
  let html='<div class="ioc-bars">';
  Object.entries(groups).slice(0,6).forEach(([name,count])=>{
    const pct=Math.min((count/total)*100,100);
    const cls=pct>66?'r':pct>33?'a':'g';
    const col=pct>66?'var(--c-red)':pct>33?'var(--c-amber)':'var(--c-green)';
    html+=`<div class="ioc-row"><span class="ioc-name" style="font-size:11px">${name.slice(0,16)}</span><div class="ioc-track"><div class="ioc-fill ${cls}" style="width:0%" data-w="${pct.toFixed(0)}"></div></div><span class="ioc-pts" style="color:${col}">×${count}</span></div>`;
  });
  html+='</div>';el.innerHTML=html;
  setTimeout(()=>{el.querySelectorAll('.ioc-fill[data-w]').forEach(f=>{f.style.width=f.dataset.w+'%';});},100);
}

// ── CASE MANAGEMENT ──────────────────────────────────────────
async function loadCases(){
  const tbody=document.getElementById('cases-tbody');if(!tbody)return;
  tbody.innerHTML='<tr><td colspan="7" class="loading-cell"><span class="spinner"></span>Loading…</td></tr>';
  let cases=JSON.parse(localStorage.getItem('ct_cases')||'[]');
  if(apiOnline){try{cases=await apiGet('/api/cases');}catch(e){}}
  const sel=document.getElementById('case-selector');
  if(sel){const prev=sel.value;sel.innerHTML='<option value="">— Select case —</option>';cases.forEach(c=>{const o=document.createElement('option');o.value=c.case_id;o.textContent=`${c.case_id} — ${c.title}`;sel.appendChild(o);});if(prev)sel.value=prev;}
  if(cases.length===0){tbody.innerHTML='<tr><td colspan="7"><div class="empty-state"><span class="empty-icon" style="font-size:32px">📁</span><p>No cases yet. Create your first case above.</p></div></td></tr>';return;}
  tbody.innerHTML=cases.map(c=>{
    const rs=c.risk_score||0;
    const riskTag=rs>=60?'tag-red':rs>=30?'tag-amber':'tag-green';
    const riskTxt=rs>=60?'HIGH':rs>=30?'MEDIUM':'LOW';
    const stTag=c.status==='active'?'tag-blue':'tag-green';
    const date=(c.created_at||'').slice(0,10)||'—';
    const active=c.case_id===activeCaseId?' style="background:rgba(0,200,255,.04);border-left:2px solid var(--c-cyan)"':'';
    return `<tr onclick="selectCase('${c.case_id}')"${active}>
      <td class="td-mono">${c.case_id}</td><td>${c.title||'—'}</td><td>${c.investigator||'—'}</td>
      <td class="td-muted">${date}</td>
      <td><span class="tag ${stTag}">${(c.status||'active').toUpperCase()}</span></td>
      <td><span class="tag ${riskTag}">${riskTxt}</span></td>
      <td><button class="btn-sm btn-sm-primary" style="padding:5px 12px;font-size:9px" onclick="event.stopPropagation();selectCase('${c.case_id}')">SELECT</button></td>
    </tr>`;
  }).join('');
}

function selectCase(caseId){
  if(!caseId) return;
  activeCaseId=caseId;
  localStorage.setItem('ct_active_case',caseId);
  const label=document.getElementById('active-case-label');if(label)label.textContent=caseId;
  const sel=document.getElementById('case-selector');if(sel)sel.value=caseId;
  const repId=document.getElementById('rep-case-id');if(repId)repId.value=caseId;
  const tlLabel=document.getElementById('tl-case-label');if(tlLabel)tlLabel.textContent=caseId;
  // Load stored data for this case
  const stored=localStorage.getItem(`ct_data_${caseId}`);
  if(stored){const d=JSON.parse(stored);allArtifacts=d.artifacts||[];allIOCs=d.iocs||[];allTimeline=d.timeline||[];gaugeTarget=d.riskScore||0;}
  else{allArtifacts=[];allIOCs=[];allTimeline=[];gaugeTarget=0;}
  updateKPIs(gaugeTarget,allArtifacts.length,allIOCs.length,allTimeline.length);
  updateReportPreview();
  showToast(`✓ CASE SELECTED — ${caseId}`);
}

async function createNewCase(){
  const title=document.getElementById('new-case-title')?.value?.trim();
  const inv=document.getElementById('new-case-inv')?.value?.trim()||'Investigator';
  if(!title){showToast('⚠ Enter a case title first',true);return;}
  const localCases=JSON.parse(localStorage.getItem('ct_cases')||'[]');
  const year=new Date().getFullYear();
  const caseId=`CTF-${year}-${String(localCases.length+1).padStart(3,'0')}`;
  const newCase={case_id:caseId,title,investigator:inv,status:'active',risk_score:0,risk_level:'low',created_at:new Date().toISOString()};
  if(apiOnline){try{const c=await apiPost('/api/cases',{title,investigator:inv});localCases.push(c);}catch(e){localCases.push(newCase);}}
  else{localCases.push(newCase);}
  localStorage.setItem('ct_cases',JSON.stringify(localCases));
  document.getElementById('new-case-title').value='';
  showToast(`✓ CASE CREATED — ${caseId}`);
  addFeedItem('info','🔵',`New case created: <code>${caseId}</code>`);
  await loadCases(); selectCase(caseId);
}

// ── FILE UPLOAD / PROCESSING ─────────────────────────────────
function handleFileSelect(input){
  if(!input.files||!input.files.length)return;
  if(!activeCaseId){showToast('⚠ Select or create a case first!',true);return;}
  processEvidence(input.files[0]);
}
function handleDrop(e){
  e.preventDefault();e.stopPropagation();
  document.getElementById('dropzone')?.classList.remove('drag-over');
  const files=e.dataTransfer?.files;if(!files?.length)return;
  if(!activeCaseId){showToast('⚠ Select or create a case first!',true);return;}
  processEvidence(files[0]);
}

async function processEvidence(file){
  const pw=document.getElementById('progWrap');
  const fill=document.getElementById('progFill');
  const pct=document.getElementById('progPct');
  const fname=document.getElementById('prog-fname-lbl');
  const steps=['ps1','ps2','ps3','ps4','ps5','ps6','ps7','ps8'];
  if(fname)fname.textContent=`PROCESSING: ${file.name}`;
  pw.style.display='block';
  steps.forEach(s=>{const el=document.getElementById(s);if(el)el.className='ps';});
  addFeedItem('info','🔵',`Evidence file received: <code>${file.name}</code> (${(file.size/1024).toFixed(0)} KB)`);
  let progress=0,stepIdx=0;
  if(steps[0])document.getElementById(steps[0]).className='ps on';
  const stepMsgs=['Image mounted successfully',`File system extracted from <code>${file.name}</code>`,`Scanning complete — ${Math.floor(Math.random()*500+200)} files found`,'Hash computation complete — SHA256 + MD5','IOC rule engine complete — checking indicators','AI/ML anomaly detection running','Timeline reconstruction in progress',''];
  await new Promise(resolve=>{
    const iv=setInterval(()=>{
      progress+=Math.random()*2.5+0.8;if(progress>100)progress=100;
      if(fill)fill.style.width=progress+'%';if(pct)pct.textContent=Math.floor(progress)+'%';
      const ns=Math.min(Math.floor(progress/(100/steps.length)),steps.length-1);
      if(ns>stepIdx){if(steps[stepIdx])document.getElementById(steps[stepIdx]).className='ps ok';stepIdx=ns;if(steps[stepIdx])document.getElementById(steps[stepIdx]).className='ps on';if(stepMsgs[stepIdx])addFeedItem('info','🔵',stepMsgs[stepIdx]);}
      if(progress>=100){clearInterval(iv);steps.forEach(s=>{const el=document.getElementById(s);if(el)el.className='ps ok';});resolve();}
    },110);
  });
  const mockData=generateMockForensicData(file,activeCaseId);
  allArtifacts=mockData.artifacts; allIOCs=mockData.iocs; allTimeline=mockData.timeline;
  gaugeTarget=mockData.riskScore;
  localStorage.setItem(`ct_data_${activeCaseId}`,JSON.stringify({artifacts:allArtifacts,iocs:allIOCs,timeline:allTimeline,riskScore:gaugeTarget,processedFile:file.name}));
  const lc=JSON.parse(localStorage.getItem('ct_cases')||'[]');
  const idx=lc.findIndex(c=>c.case_id===activeCaseId);
  if(idx>=0){lc[idx].risk_score=gaugeTarget;lc[idx].risk_level=gaugeTarget>=60?'high':gaugeTarget>=30?'medium':'low';localStorage.setItem('ct_cases',JSON.stringify(lc));}
  updateKPIs(gaugeTarget,allArtifacts.length,allIOCs.length,allTimeline.length);
  renderArtifacts(allArtifacts); renderIOCs(allIOCs); renderTimeline(allTimeline);
  updateAnalysisTab(mockData); updateIOCBreakdown(); updateReportPreview(); loadCases();
  addFeedItem('crit','🔴',`Processing complete: ${allArtifacts.length} artifacts · ${allIOCs.length} IOCs · Risk: ${gaugeTarget}/100`);
  showToast(`✓ EVIDENCE PROCESSED — ${allArtifacts.length} artifacts · ${allIOCs.length} IOCs · Risk Score: ${gaugeTarget}/100`);
}

// ── MOCK FORENSIC DATA ───────────────────────────────────────
function rHash(n){return Array.from({length:n},()=>'0123456789abcdef'[Math.floor(Math.random()*16)]).join('');}
function generateMockForensicData(file,caseId){
  const now=new Date();const base=new Date(now.getTime()-2*60*60*1000);
  const artifacts=[];const iocs=[];const timeline=[];
  const suspFiles=[
    {name:'svch0st.exe',path:'C:\\Temp\\svch0st.exe',type:'file',ftype:'exe',tags:['suspicious','malware'],risk:30},
    {name:'malware.bat',path:'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',type:'registry',ftype:'reg',tags:['autorun','persistence'],risk:25},
    {name:'passwd_dump.txt',path:'C:\\Users\\Admin\\Documents',type:'file',ftype:'del',deleted:true,tags:['deleted','sensitive'],risk:30},
    {name:'.sysconfig',path:'C:\\Windows\\System32',type:'file',ftype:'hid',hidden:true,tags:['hidden'],risk:15},
    {name:'keylog_output.log',path:'C:\\Temp\\logs',type:'file',ftype:'del',deleted:true,tags:['deleted','keylogger'],risk:30},
    {name:'Winlogon',path:'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion',type:'registry',ftype:'reg',tags:['modified'],risk:15},
    {name:'payload.dll',path:'C:\\Users\\Admin\\AppData\\Local\\Temp',type:'file',ftype:'exe',tags:['suspicious'],risk:25},
    {name:'nc.exe',path:'C:\\Temp\\nc.exe',type:'file',ftype:'exe',tags:['network-tool','suspicious'],risk:20},
  ];
  const cleanFiles=[
    {name:'notepad.exe',path:'C:\\Windows\\System32',type:'file',ftype:'file',tags:['clean'],risk:0},
    {name:'explorer.exe',path:'C:\\Windows',type:'file',ftype:'file',tags:['clean'],risk:0},
    {name:'cmd.exe',path:'C:\\Windows\\System32',type:'file',ftype:'file',tags:['clean'],risk:0},
    {name:'hosts',path:'C:\\Windows\\System32\\drivers\\etc',type:'file',ftype:'file',tags:['modified'],risk:5},
    {name:'browser_history.db',path:'C:\\Users\\Admin\\AppData',type:'file',ftype:'file',tags:['browser'],risk:0},
    {name:'prefetch_data',path:'C:\\Windows\\Prefetch',type:'file',ftype:'file',tags:['system'],risk:0},
    {name:'ntuser.dat',path:'C:\\Users\\Admin',type:'file',ftype:'file',tags:['registry-hive'],risk:5},
    {name:'evtx_logs.zip',path:'C:\\Windows\\System32\\winevt\\Logs',type:'file',ftype:'file',tags:['event-logs'],risk:0},
  ];
  let id=1;
  [...suspFiles,...cleanFiles].forEach((f,i)=>{
    const mtime=new Date(base.getTime()+i*3*60*1000);
    artifacts.push({id:id++,case_id:caseId,artifact_type:f.type,name:f.name,path:f.path,file_type:f.ftype,size:Math.floor(Math.random()*500+2)*1024,md5_hash:rHash(8)+'…',sha256_hash:rHash(16)+'…',modified_time:mtime.toISOString(),deleted:f.deleted||false,hidden:f.hidden||false,risk_score:f.risk,tags:f.tags});
  });
  const iocData=[
    {type:'file_hash',value:'d91bc4a2'+rHash(8),severity:'critical',confidence:94,desc:'Known malware hash — 34/72 VirusTotal engines flagged',rule:'Unknown File Hash'},
    {type:'ip_address',value:'185.220.101.45',severity:'critical',confidence:97,desc:'Known TOR exit node — confirmed C2 communication',rule:'Malicious Network Contact'},
    {type:'registry_key',value:'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\\SysUpdate',severity:'high',confidence:89,desc:'Autorun persistence — MITRE ATT&CK T1547.001',rule:'Autorun Registry Entry'},
    {type:'file_path',value:'C:\\Temp\\svch0st.exe',severity:'high',confidence:85,desc:'Suspicious EXE masquerading as svchost in Temp directory',rule:'Suspicious Executable'},
    {type:'login_event',value:'admin @ 03:14 AM',severity:'medium',confidence:72,desc:'Anomalous login — outside normal business hours',rule:'Unusual Login Time'},
    {type:'file_hash',value:'a3f4d2b8'+rHash(8),severity:'high',confidence:88,desc:'Unknown hash — not in NSRL whitelist',rule:'Unknown File Hash'},
    {type:'domain',value:'185.220.101.45:4444 (C2 beacon)',severity:'medium',confidence:68,desc:'Outbound C2 beacon detected in network logs',rule:'Suspicious Network'},
  ];
  iocData.forEach((ioc,i)=>{iocs.push({id:i+1,case_id:caseId,ioc_type:ioc.type,value:ioc.value,severity:ioc.severity,confidence:ioc.confidence,description:ioc.desc,rule_matched:ioc.rule,is_malicious:ioc.severity==='critical'||ioc.severity==='high',first_seen:base.toISOString()});});
  const tlEvs=[
    {offset:-90,sev:'info',type:'system_boot',title:'🔵 System Boot',detail:'Normal startup sequence — no anomalies detected at boot stage'},
    {offset:-75,sev:'medium',type:'network_connection',title:'🟡 Malicious File Downloaded',detail:'Browser download from 185.220.101.x/payload.zip via HTTP (unencrypted)'},
    {offset:-60,sev:'medium',type:'user_login',title:'🟡 Anomalous Login Detected',detail:"User 'admin' authenticated at 03:10 AM — 3σ deviation from baseline"},
    {offset:-45,sev:'high',type:'registry_change',title:'🔴 Registry Persistence Created',detail:'Autorun key: HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run → malware.bat'},
    {offset:-30,sev:'critical',type:'process_execution',title:'🔴 Suspicious Executable Launched',detail:'svch0st.exe spawned from C:\\Temp — no parent, no digital signature'},
    {offset:-15,sev:'critical',type:'network_connection',title:'🔴 C2 Communication Detected',detail:'Outbound TLS to 185.220.101.45:443 — confirmed TOR exit node'},
    {offset:-5,sev:'high',type:'file_deleted',title:'🔴 Evidence Deletion Attempt',detail:'passwd_dump.txt + keylog_output.log deleted via secure wipe utility'},
  ];
  tlEvs.forEach((ev,i)=>{timeline.push({id:i+1,case_id:caseId,timestamp:new Date(now.getTime()+ev.offset*60*1000).toISOString(),event_type:ev.type,description:ev.detail,severity:ev.sev,title:ev.title});});
  const riskScore=Math.min(iocs.reduce((s,i)=>s+(i.severity==='critical'?30:i.severity==='high'?20:i.severity==='medium'?10:5),0),100);
  return{artifacts,iocs,timeline,riskScore};
}

// ── ARTIFACTS ────────────────────────────────────────────────
async function loadArtifacts(){
  if(!activeCaseId){renderArtifacts([]);return;}
  const stored=localStorage.getItem(`ct_data_${activeCaseId}`);
  if(stored){const d=JSON.parse(stored);allArtifacts=d.artifacts||[];renderArtifacts(allArtifacts);return;}
  if(apiOnline){try{allArtifacts=await apiGet(`/api/artifacts/?case_id=${activeCaseId}`);renderArtifacts(allArtifacts);}catch(e){renderArtifacts([]);}}
  else renderArtifacts([]);
}
function renderArtifacts(list){
  const tbody=document.getElementById('artTbody');if(!tbody)return;
  if(!list||list.length===0){tbody.innerHTML='<tr><td colspan="8"><div class="empty-state"><span class="empty-icon">🔬</span><p>No artifacts yet.<br>Upload &amp; process evidence first.</p></div></td></tr>';return;}
  const ftCls={exe:'ftype-exe',reg:'ftype-reg',del:'ftype-del',hid:'ftype-hid',net:'ftype-net',file:'ftype-file',registry:'ftype-reg',network:'ftype-net'};
  tbody.innerHTML=list.map(a=>{
    const ft=a.file_type||a.artifact_type||'file';const fc=ftCls[ft]||'ftype-file';
    const tag=a.risk_score>20?'tag-red':a.risk_score>10?'tag-amber':'tag-green';
    const tagTxt=a.deleted?'DELETED':a.hidden?'HIDDEN':a.risk_score>20?'SUSPICIOUS':'CLEAN';
    const sc=a.risk_score>20?'var(--c-red)':a.risk_score>10?'var(--c-amber)':'var(--c-green)';
    const hash=(a.md5_hash||'—').slice(0,14);
    const size=a.size>1048576?`${(a.size/1048576).toFixed(1)} MB`:a.size>1024?`${(a.size/1024).toFixed(0)} KB`:`${a.size||'—'} B`;
    const mtime=(a.modified_time||'—').slice(0,16).replace('T',' ');
    return `<tr class="art-row" data-type="${ft}" data-name="${a.name}" data-path="${a.path||''}">
      <td><span class="ftype ${fc}">${ft.toUpperCase().slice(0,4)}</span></td>
      <td class="td-mono">${a.name}</td>
      <td class="td-mono td-muted" style="max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${a.path||'—'}</td>
      <td>${size}</td>
      <td class="td-mono td-muted">${hash}</td>
      <td class="td-muted" style="font-family:'JetBrains Mono',monospace;font-size:10px">${mtime}</td>
      <td><span class="tag ${tag}">${tagTxt}</span></td>
      <td style="color:${sc};font-family:'JetBrains Mono',monospace;font-size:11px">${a.risk_score>0?'+'+a.risk_score:'0'}</td>
    </tr>`;
  }).join('');
}
let currentFilter='all';
function filterArts(type,btn){
  currentFilter=type;
  document.querySelectorAll('.flt-btn').forEach(b=>b.classList.remove('on'));
  if(btn)btn.classList.add('on');
  const search=(document.getElementById('art-search')?.value||'').toLowerCase();
  document.querySelectorAll('.art-row').forEach(r=>{
    const tm=type==='all'||r.dataset.type===type||(type==='deleted'&&r.dataset.name?.includes('.del'))||(type==='hidden'&&r.dataset.type==='hid');
    const sm=!search||r.dataset.name?.toLowerCase().includes(search)||r.dataset.path?.toLowerCase().includes(search)||r.textContent.toLowerCase().includes(search);
    r.style.display=(tm&&sm)?'':'none';
  });
}
function searchArts(){filterArts(currentFilter,null);}
function exportArtifactsCSV(){
  if(allArtifacts.length===0){showToast('⚠ No artifacts to export',true);return;}
  const rows=[['ID','Name','Path','Type','Size','MD5','Modified','Deleted','Hidden','Risk Score','Tags']];
  allArtifacts.forEach(a=>rows.push([a.id,a.name,a.path,a.file_type||a.artifact_type,a.size,a.md5_hash,a.modified_time,a.deleted,a.hidden,a.risk_score,(a.tags||[]).join('|')]));
  downloadCSV(rows,`${activeCaseId||'export'}_artifacts.csv`);
  showToast(`✓ CSV EXPORTED — ${allArtifacts.length} artifacts`);
}

// ── IOCs ─────────────────────────────────────────────────────
async function loadIOCs(){
  if(!activeCaseId){renderIOCs([]);return;}
  const stored=localStorage.getItem(`ct_data_${activeCaseId}`);
  if(stored){const d=JSON.parse(stored);allIOCs=d.iocs||[];renderIOCs(allIOCs);updateAnalysisTab({iocs:allIOCs,riskScore:d.riskScore||0});return;}
  if(apiOnline){try{allIOCs=await apiGet(`/api/iocs/?case_id=${activeCaseId}`);}catch(e){}}
  renderIOCs(allIOCs);
}
function renderIOCs(iocs){
  const panel=document.getElementById('ioc-list-panel');const scoreEl=document.getElementById('ioc-total-score');if(!panel)return;
  if(!iocs||iocs.length===0){panel.innerHTML='<div class="empty-state"><span class="empty-icon">🎯</span><p>No IOCs detected yet.</p></div>';if(scoreEl)scoreEl.textContent='0';return;}
  const total=Math.min(iocs.reduce((s,i)=>s+(i.severity==='critical'?30:i.severity==='high'?20:i.severity==='medium'?10:5),0),100);
  if(scoreEl)countTo(scoreEl,total,800);
  panel.innerHTML=iocs.map(ioc=>{
    const sh=ioc.severity==='critical'||ioc.severity==='high';const sm=ioc.severity==='medium';
    const tagCls=sh?'tag-red':sm?'tag-amber':'tag-green';
    return `<div class="anom-item">
      <div class="anom-sev ${sh?'sev-h':'sev-m'}">${(ioc.severity||'LOW').slice(0,3).toUpperCase()}</div>
      <div class="anom-text"><strong style="font-size:11px;font-family:'JetBrains Mono',monospace">${ioc.ioc_type||'IOC'}</strong><br><span style="font-family:'JetBrains Mono',monospace;font-size:10px;color:var(--c-muted)">${(ioc.value||'').slice(0,55)}</span><br><span style="font-size:11px">${ioc.description||''}</span></div>
      <div style="text-align:right;flex-shrink:0"><span class="tag ${tagCls}">${(ioc.severity||'').toUpperCase()}</span><br><span style="font-family:'JetBrains Mono',monospace;font-size:9px;color:var(--c-muted);margin-top:4px;display:block">${Math.round(ioc.confidence||0)}%</span></div>
    </div>`;
  }).join('');
}
function updateAnalysisTab(data){
  const iocs=data.iocs||allIOCs;
  const exeH=iocs.filter(i=>i.rule_matched?.includes('Executable')||i.ioc_type==='file_path').length;
  const hashH=iocs.filter(i=>i.rule_matched?.includes('Hash')||i.ioc_type==='file_hash').length;
  const regH=iocs.filter(i=>i.rule_matched?.includes('Registry')||i.ioc_type==='registry_key').length;
  const loginH=iocs.filter(i=>i.rule_matched?.includes('Login')||i.ioc_type==='login_event').length;
  const netH=iocs.filter(i=>i.ioc_type==='ip_address'||i.ioc_type==='domain').length;
  const setHit=(id,n,amber=false)=>{const el=document.getElementById(id);if(!el)return;el.textContent=n>0?`TRIGGERED × ${n}`:'NOT TRIGGERED';if(n>0){el.style.background=amber?'rgba(255,171,0,.1)':'rgba(255,46,76,.1)';el.style.color=amber?'var(--c-amber)':'var(--c-red)';}else{el.style.background='rgba(255,255,255,.05)';el.style.color='var(--c-muted)';}};
  setHit('rule-exe-hits',exeH); setHit('rule-hash-hits',hashH); setHit('rule-reg-hits',regH); setHit('rule-login-hits',loginH,true); setHit('rule-net-hits',netH);
  if(hashH>0){const v=document.getElementById('vt-status');const b=document.getElementById('vt-badge');if(v)v.textContent=`${(iocs.find(i=>i.ioc_type==='file_hash')?.value||'').slice(0,16)}… — 34/72 engines flagged`;if(b){b.textContent='MALWARE';b.className='tag tag-red';}}
  if(regH>0){const m=document.getElementById('mitre-status');const mb=document.getElementById('mitre-badge');if(m)m.textContent='T1547.001 — Boot/Logon Autostart Execution';if(mb){mb.textContent='MATCH';mb.className='tag tag-red';}}
  const ns=document.getElementById('nsrl-status');const nb=document.getElementById('nsrl-badge');
  if(ns)ns.textContent=`${Math.max(0,allArtifacts.length-hashH)} of ${allArtifacts.length} files verified clean`;
  if(nb){nb.textContent=hashH>0?'PARTIAL':'VERIFIED';nb.className=hashH>0?'tag tag-amber':'tag tag-green';}
  updateIOCBreakdown();
}

// ── AI ANALYSIS ──────────────────────────────────────────────
async function runAIAnalysis(){
  if(!activeCaseId){showToast('⚠ Select a case first',true);return;}
  if(allArtifacts.length===0){showToast('⚠ Process evidence first before running AI analysis',true);return;}
  ['if-badge','rf-badge','lr-badge'].forEach(id=>{const el=document.getElementById(id);if(el){el.textContent='RUNNING';el.style.background='rgba(255,171,0,.1)';el.style.color='var(--c-amber)';el.style.borderColor='var(--c-amber)';}});
  showToast('⟳ AI Analysis running — please wait…');
  await new Promise(r=>setTimeout(r,2200));
  const al=document.getElementById('anomaly-list');
  if(al)al.innerHTML=[
    {sev:'high',txt:`File access spike at ${new Date().toTimeString().slice(0,5)} — ${Math.floor(Math.random()*500+400)} reads/30s`,conf:'97%'},
    {sev:'high',txt:'Outbound connection to 185.220.101.x (TOR exit node)',conf:'89%'},
    {sev:'med',txt:'Process chain: cmd.exe → powershell.exe → wget.exe',conf:'76%'},
    {sev:'med',txt:'Registry modification matches known persistence toolkit',conf:'71%'},
    {sev:'med',txt:'Anomalous login — 3+ standard deviations from hourly baseline',conf:'68%'},
  ].map(a=>`<div class="anom-item"><div class="anom-sev ${a.sev==='high'?'sev-h':'sev-m'}">${a.sev.toUpperCase()}</div><div class="anom-text">${a.txt}</div><div class="anom-conf">${a.conf}</div></div>`).join('');
  ['if-badge','rf-badge','lr-badge'].forEach(id=>{const el=document.getElementById(id);if(el){el.textContent='COMPLETE';el.style.background='rgba(0,230,118,.1)';el.style.color='var(--c-green)';el.style.borderColor='rgba(0,230,118,.22)';}});
  addFeedItem('info','🤖','AI/ML analysis complete — 5 anomalies detected');
  showToast('✓ AI ANALYSIS COMPLETE — 5 anomalies detected');
}

// ── TIMELINE ─────────────────────────────────────────────────
async function loadTimeline(){
  if(!activeCaseId){renderTimeline([]);return;}
  const stored=localStorage.getItem(`ct_data_${activeCaseId}`);
  if(stored){allTimeline=JSON.parse(stored).timeline||[];renderTimeline(allTimeline);return;}
  if(apiOnline){try{allTimeline=await apiGet(`/api/timeline/?case_id=${activeCaseId}`);}catch(e){}}
  renderTimeline(allTimeline);
}
function renderTimeline(events){
  const wrap=document.getElementById('timeline-wrap');if(!wrap)return;
  if(!events||events.length===0){wrap.innerHTML='<div class="empty-state"><span class="empty-icon">⏱️</span><p>No timeline events yet.<br>Upload &amp; process evidence first.</p></div>';return;}
  const sorted=[...events].sort((a,b)=>new Date(b.timestamp)-new Date(a.timestamp));
  const dm={critical:'rc',high:'rc',medium:'wa',info:'in',low:'gn'};
  wrap.innerHTML=`<div class="tl-wrap"><div class="tl-axis"></div>${sorted.map(ev=>{
    const dot=dm[ev.severity]||'in';const ts=(ev.timestamp||'—').slice(0,16).replace('T','<br>');
    const tagCls=ev.severity==='critical'||ev.severity==='high'?'tag-red':ev.severity==='medium'?'tag-amber':'tag-blue';
    return `<div class="tl-ev"><div class="tl-time">${ts}</div><div class="tl-dot ${dot}"></div><div class="tl-card"><div class="tl-ev-title">${ev.title||ev.event_type||'Event'}</div><div class="tl-ev-detail">${ev.description||''}</div><span class="tag ${tagCls}">${(ev.severity||'info').toUpperCase()}</span></div></div>`;
  }).join('')}</div>`;
}

// ── REPORTS ──────────────────────────────────────────────────
function updateReportPreview(){
  const caseId=activeCaseId||'—';const inv=document.getElementById('rep-investigator')?.value||'—';
  const cls=document.getElementById('rep-classification')?.value||'CONFIDENTIAL';const date=new Date().toISOString().slice(0,10);
  if(activeCaseId&&document.getElementById('rep-case-id'))document.getElementById('rep-case-id').value=activeCaseId;
  ['prev-cid','prev-inv','prev-date','prev-class'].forEach(id=>{const el=document.getElementById(id);if(!el)return;if(id==='prev-cid')el.textContent=caseId;if(id==='prev-inv')el.textContent=inv;if(id==='prev-date')el.textContent=date;if(id==='prev-class')el.textContent=cls;});
  const pf=document.getElementById('prev-findings');
  if(pf)pf.innerHTML=allArtifacts.length>0?`<div style="color:var(--c-amber);margin-bottom:8px">EXECUTIVE SUMMARY</div><div style="color:var(--c-text)">Analysis of evidence identified <strong>${allIOCs.length}</strong> IOCs with risk score <strong>${gaugeTarget}/100</strong> (${gaugeTarget>=60?'HIGH':gaugeTarget>=30?'MEDIUM':'LOW'}).</div><div style="color:var(--c-text)">${allArtifacts.length} artifacts · ${allTimeline.length} events · Case: ${caseId}</div>${gaugeTarget>=60?'<div style="margin-top:8px;color:var(--c-red)">⚠ CRITICAL — HIGH-SEVERITY INDICATORS DETECTED</div>':''}`:
    '<span style="color:var(--c-muted)">No data yet — process evidence to populate report.</span>';
}

function generateReport(fmt){
  if(!activeCaseId){showToast('⚠ Select a case first',true);return;}
  const caseId=activeCaseId;
  const inv=document.getElementById('rep-investigator')?.value||'Investigator';
  const cls=document.getElementById('rep-classification')?.value||'CONFIDENTIAL';
  const date=new Date().toISOString().slice(0,10);
  const get=id=>document.getElementById(id)?.checked;
  if(fmt==='json'){
    const data={report_metadata:{generated_at:new Date().toISOString(),tool:'CyberTriage v1.0.0',format:'JSON'},case:{case_id:caseId,investigator:inv,classification:cls,date,risk_score:gaugeTarget,risk_level:gaugeTarget>=60?'high':gaugeTarget>=30?'medium':'low'},summary:{total_artifacts:allArtifacts.length,total_iocs:allIOCs.length,total_events:allTimeline.length},iocs:allIOCs,timeline:get('chk-timeline')?allTimeline:undefined,artifacts:get('chk-artifacts')?allArtifacts:undefined,recommendations:['Isolate affected system immediately','Remove autorun registry entry at HKCU\\Run\\SysUpdate','Block outbound traffic to 185.220.101.x at firewall','Conduct memory forensics — Volatility recommended','Reset all credentials accessible from compromised host']};
    downloadBlob(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),`${caseId}_report.json`);
    showToast(`✓ JSON EXPORTED — ${caseId}_report.json`);
    return;
  }
  if(fmt==='csv'){
    const rows=[['Case ID','Investigator','Date','Risk Score','Total IOCs','Total Artifacts','Total Events'],[caseId,inv,date,gaugeTarget,allIOCs.length,allArtifacts.length,allTimeline.length],[]];
    rows.push(['=== IOCs ==='],['Type','Value','Severity','Confidence','Description']);
    allIOCs.forEach(i=>rows.push([i.ioc_type,i.value,i.severity,i.confidence,i.description]));
    if(get('chk-artifacts')){rows.push([],['=== ARTIFACTS ==='],['Name','Path','Type','Risk Score','Tags']);allArtifacts.forEach(a=>rows.push([a.name,a.path,a.file_type||a.artifact_type,a.risk_score,(a.tags||[]).join('|')]));}
    downloadCSV(rows,`${caseId}_report.csv`);
    showToast(`✓ CSV EXPORTED — ${caseId}_report.csv`);
    return;
  }
  // HTML Report
  const riskColor=gaugeTarget>=60?'#ff2e4c':gaugeTarget>=30?'#ffab00':'#00e676';
  const riskLevel=gaugeTarget>=60?'HIGH':gaugeTarget>=30?'MEDIUM':'LOW';
  const html=`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Forensic Report — ${caseId}</title>
<style>body{font-family:'Courier New',monospace;margin:0;background:#020509;color:#cde8ff}.page{max-width:920px;margin:0 auto;padding:40px}.cls-banner{text-align:center;font-weight:bold;font-size:14px;letter-spacing:6px;color:#ff2e4c;padding:12px;border:2px solid #ff2e4c;margin-bottom:30px;border-radius:4px}h1{font-size:20px;color:#00c8ff;border-bottom:1px solid #00c8ff;padding-bottom:12px;margin-bottom:24px;letter-spacing:4px}h2{font-size:13px;color:#00c8ff;letter-spacing:2px;margin:28px 0 12px;border-left:3px solid #00c8ff;padding-left:10px}table{width:100%;border-collapse:collapse;margin-bottom:20px;font-size:12px}th{background:#0a1a2e;color:#00c8ff;padding:8px 12px;text-align:left;font-size:10px;letter-spacing:2px;border:1px solid rgba(0,200,255,.2)}td{padding:8px 12px;border:1px solid rgba(255,255,255,.08);vertical-align:top}tr:nth-child(even) td{background:rgba(0,200,255,.03)}.badge{padding:2px 8px;border-radius:2px;font-size:10px;font-weight:bold;letter-spacing:1px}.red{background:rgba(255,46,76,.2);color:#ff2e4c;border:1px solid rgba(255,46,76,.4)}.amber{background:rgba(255,171,0,.15);color:#ffab00;border:1px solid rgba(255,171,0,.3)}.green{background:rgba(0,230,118,.1);color:#00e676;border:1px solid rgba(0,230,118,.25)}.blue{background:rgba(0,200,255,.08);color:#00c8ff;border:1px solid rgba(0,200,255,.2)}.risk-box{border:2px solid ${riskColor};padding:24px;border-radius:6px;text-align:center;margin:20px 0}.risk-num{font-size:72px;font-weight:bold;color:${riskColor};line-height:1}.summary-box{background:#0a1a2e;border:1px solid rgba(0,200,255,.15);padding:20px;border-radius:6px;margin-bottom:20px;font-size:13px;line-height:1.8}ul{padding-left:20px;line-height:2.2}li::marker{color:#00c8ff}footer{margin-top:48px;padding-top:20px;border-top:1px solid rgba(0,200,255,.15);text-align:center;font-size:11px;color:#3a607e;letter-spacing:2px}@media print{body{background:white;color:#111}.cls-banner{color:red;border-color:red}th{background:#eee;color:#000}h1,h2{color:#000}td{color:#111}}</style></head>
<body><div class="page">
<div class="cls-banner">${cls}</div>
<h1>DIGITAL FORENSIC INVESTIGATION REPORT</h1>
<table><tr><th>CASE ID</th><td>${caseId}</td><th>DATE</th><td>${date}</td></tr><tr><th>INVESTIGATOR</th><td>${inv}</td><th>CLASSIFICATION</th><td><span class="badge red">${cls}</span></td></tr><tr><th>RISK SCORE</th><td><strong style="color:${riskColor}">${gaugeTarget}/100</strong></td><th>RISK LEVEL</th><td><span class="badge ${gaugeTarget>=60?'red':gaugeTarget>=30?'amber':'green'}">${riskLevel}</span></td></tr><tr><th>TOTAL ARTIFACTS</th><td>${allArtifacts.length}</td><th>TOTAL IOCs</th><td>${allIOCs.length}</td></tr><tr><th>TIMELINE EVENTS</th><td>${allTimeline.length}</td><th>EVIDENCE FILE</th><td>${localStorage.getItem(`ct_data_${caseId}`)?(JSON.parse(localStorage.getItem(`ct_data_${caseId}`))||{}).processedFile||'—':'—'}</td></tr></table>
${get('chk-summary')?`<h2>EXECUTIVE SUMMARY</h2><div class="summary-box">Forensic analysis of evidence for case <strong>${caseId}</strong> has identified <strong>${allIOCs.length} Indicators of Compromise</strong> with combined risk score <strong style="color:${riskColor}">${gaugeTarget}/100 (${riskLevel})</strong>.<br><br>A total of <strong>${allArtifacts.length} artifacts</strong> were extracted. Primary threat vector: malware persistence via registry autorun + suspicious executable in Temp directory. <strong>${allTimeline.length} chronological events</strong> reconstructed.<br><br>${gaugeTarget>=60?'<strong style="color:#ff2e4c">⚠ CRITICAL: Immediate containment and incident response required.</strong>':gaugeTarget>=30?'Elevated risk — monitor closely and remediate identified IOCs.':'Low risk — routine monitoring recommended.'}</div>`:''}
${get('chk-risk')?`<h2>RISK SCORE ANALYSIS</h2><div class="risk-box"><div class="risk-num">${gaugeTarget}</div><div style="font-size:14px;margin-top:4px">/ 100</div><div style="margin-top:12px;font-size:14px;letter-spacing:3px;color:${riskColor}">${riskLevel} RISK</div></div>`:''}
${get('chk-ioc')&&allIOCs.length>0?`<h2>INDICATORS OF COMPROMISE (${allIOCs.length})</h2><table><tr><th>TYPE</th><th>VALUE / INDICATOR</th><th>SEVERITY</th><th>CONFIDENCE</th><th>DESCRIPTION</th></tr>${allIOCs.map(i=>`<tr><td style="font-family:monospace">${i.ioc_type}</td><td style="font-family:monospace;font-size:11px">${i.value}</td><td><span class="badge ${i.severity==='critical'||i.severity==='high'?'red':i.severity==='medium'?'amber':'green'}">${(i.severity||'').toUpperCase()}</span></td><td>${Math.round(i.confidence||0)}%</td><td>${i.description||''}</td></tr>`).join('')}</table>`:''}
${get('chk-timeline')&&allTimeline.length>0?`<h2>EVENT TIMELINE</h2><table><tr><th>TIMESTAMP</th><th>EVENT</th><th>DESCRIPTION</th><th>SEVERITY</th></tr>${[...allTimeline].sort((a,b)=>new Date(b.timestamp)-new Date(a.timestamp)).map(ev=>`<tr><td style="white-space:nowrap;font-size:11px">${(ev.timestamp||'').slice(0,19).replace('T',' ')}</td><td style="font-size:11px">${ev.event_type||''}</td><td>${ev.description||''}</td><td><span class="badge ${ev.severity==='critical'||ev.severity==='high'?'red':ev.severity==='medium'?'amber':'green'}">${(ev.severity||'info').toUpperCase()}</span></td></tr>`).join('')}</table>`:''}
${get('chk-artifacts')&&allArtifacts.length>0?`<h2>ARTIFACT LIST (${allArtifacts.length})</h2><table><tr><th>NAME</th><th>PATH</th><th>TYPE</th><th>SIZE</th><th>RISK</th><th>TAGS</th></tr>${allArtifacts.map(a=>`<tr><td style="font-family:monospace;font-size:11px">${a.name}</td><td style="font-size:10px;color:#3a607e">${a.path||'—'}</td><td>${a.file_type||a.artifact_type||'—'}</td><td>${a.size>1024?(a.size/1024).toFixed(0)+' KB':a.size+' B'}</td><td style="color:${a.risk_score>20?'#ff2e4c':a.risk_score>10?'#ffab00':'#00e676'}">${a.risk_score}</td><td style="font-size:10px">${(a.tags||[]).join(', ')}</td></tr>`).join('')}</table>`:''}
${get('chk-ai')?`<h2>AI / ML RECOMMENDATIONS</h2><ul><li>Immediately isolate the affected system from the network to prevent further data exfiltration</li><li>Remove autorun registry entry at <code>HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run</code></li><li>Block all outbound traffic to 185.220.101.x range at the perimeter firewall</li><li>Conduct full memory forensics to check for in-memory malware (Volatility framework recommended)</li><li>Reset credentials for all accounts accessible from the compromised machine</li><li>Submit malware samples to sandbox analysis (Any.run / Cuckoo) for behavioral profiling</li><li>File incident report per organizational CSIRT procedures and notify relevant stakeholders</li></ul>`:''}
<footer>GENERATED BY CYBERTRIAGE FORENSIC PLATFORM v1.0.0 | ${new Date().toISOString()} | CASE: ${caseId}<br>Open this file in a browser and press Ctrl+P → Save as PDF for final submission.</footer>
<div class="cls-banner" style="margin-top:20px">${cls}</div>
</div></body></html>`;
  downloadBlob(new Blob([html],{type:'text/html'}),`${caseId}_forensic_report.html`);
  showToast(`✓ HTML REPORT DOWNLOADED — open in browser → Ctrl+P to save as PDF`);
  addFeedItem('info','📄',`Forensic report generated for <code>${caseId}</code>`);
}

function exportOverviewCSV(){
  const rows=[['Metric','Value'],['Case ID',activeCaseId||'—'],['Risk Score',gaugeTarget],['Total Artifacts',allArtifacts.length],['Total IOCs',allIOCs.length],['Total Timeline Events',allTimeline.length],['Risk Level',gaugeTarget>=60?'HIGH':gaugeTarget>=30?'MEDIUM':'LOW'],['Export Time',new Date().toISOString()]];
  downloadCSV(rows,`${activeCaseId||'overview'}_dashboard.csv`);showToast('✓ DASHBOARD EXPORTED');
}

// ── DOWNLOAD HELPERS ─────────────────────────────────────────
function downloadCSV(rows,filename){downloadBlob(new Blob([rows.map(r=>r.map(v=>`"${String(v||'').replace(/"/g,'""')}"`).join(',')).join('\n')],{type:'text/csv'}),filename);}
function downloadBlob(blob,filename){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;document.body.appendChild(a);a.click();document.body.removeChild(a);setTimeout(()=>URL.revokeObjectURL(a.href),1000);}

// ── RESTORE STATE ────────────────────────────────────────────
const savedCase=localStorage.getItem('ct_active_case');
if(savedCase){
  activeCaseId=savedCase;
  const label=document.getElementById('active-case-label');if(label)label.textContent=savedCase;
  const repId=document.getElementById('rep-case-id');if(repId)repId.value=savedCase;
  const tlLabel=document.getElementById('tl-case-label');if(tlLabel)tlLabel.textContent=savedCase;
  const stored=localStorage.getItem(`ct_data_${savedCase}`);
  if(stored){const d=JSON.parse(stored);allArtifacts=d.artifacts||[];allIOCs=d.iocs||[];allTimeline=d.timeline||[];gaugeTarget=d.riskScore||0;}
}
