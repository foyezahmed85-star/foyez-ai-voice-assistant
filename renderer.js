const statusEl = document.getElementById('status');
const transcriptEl = document.getElementById('transcript');
const keyPanel = document.getElementById('keyPanel');
const sleepBtn = document.getElementById('sleepBtn');
let state = 'sleep';
const logEl=document.getElementById('log');
let lastLog=''; function addLog(text){ if(text===lastLog) return; lastLog=text; const li=document.createElement('li'); li.textContent=new Date().toLocaleTimeString()+' · '+text; logEl.prepend(li); while(logEl.children.length>8) logEl.lastChild.remove(); }
// star background
const starC=document.getElementById('stars'), starX=starC.getContext('2d'); let stars=[];
function sizeStars(){ starC.width=innerWidth; starC.height=innerHeight; stars=Array.from({length:60},()=>({x:Math.random()*starC.width,y:Math.random()*starC.height,r:Math.random()*1.7+.3,s:Math.random()*.25+.05})); }
sizeStars(); addEventListener('resize',sizeStars);
let _starT=0;(function drawStars(ts){ if(ts-_starT<50||document.hidden){requestAnimationFrame(drawStars);return;} _starT=ts; starX.clearRect(0,0,starC.width,starC.height); for(const st of stars){ st.y-=st.s; if(st.y<0)st.y=starC.height; starX.beginPath(); starX.arc(st.x,st.y,st.r,0,7); starX.fillStyle='rgba(186,230,253,.8)'; starX.fill(); } requestAnimationFrame(drawStars); })();
function askApproval(text){
  if(document.getElementById('fullControl').checked) return Promise.resolve(true);
  try{ window.agent.showWindow(); }catch{} // approval box must be visible, not minimized away
  return new Promise(resolve=>{
    const box=document.getElementById('approve');
    document.getElementById('approveText').textContent=text; box.hidden=false;
    document.getElementById('approveYes').onclick=()=>{box.hidden=true;resolve(true);};
    document.getElementById('approveNo').onclick=()=>{box.hidden=true;resolve(false);};
  });
}
function forceConfirm(text){ // v5.6: sending to a client ALWAYS asks, even in Full PC control
  try{ window.agent.showWindow(); }catch{}
  return new Promise(resolve=>{ const box=document.getElementById('approve');
    document.getElementById('approveText').textContent=text; box.hidden=false;
    document.getElementById('approveYes').onclick=()=>{box.hidden=true;resolve(true);};
    document.getElementById('approveNo').onclick=()=>{box.hidden=true;resolve(false);}; });
}
window._forceConfirm=forceConfirm;
// v5.6 persona + taught skills (localStorage, applied on wake)
const PERSONAS={friendly:{name:'Friendly Helper',voice:'Aoede',style:'warm, friendly, short and helpful, like a good friend'},
 professor:{name:'Calm Professor',voice:'Charon',style:'calm, clear, step-by-step teacher; explain simply'},
 energetic:{name:'Energetic Friend',voice:'Puck',style:'energetic, cheerful, motivating, quick short replies'},
 gentle:{name:'Gentle Voice',voice:'Kore',style:'very gentle, soft, caring and patient'},
 commander:{name:'Deep Commander',voice:'Fenrir',style:'confident, precise, mission-style reports: step done, verified, next step'}};
function currentPersona(){ try{ const c=JSON.parse(localStorage.getItem('customPersona')||'null');
  if(localStorage.getItem('personaChoice')==='custom'&&c) return c;
  return PERSONAS[localStorage.getItem('personaChoice')]||PERSONAS.friendly; }catch{ return PERSONAS.friendly; } }
function taughtSkills(){ try{ return JSON.parse(localStorage.getItem('foyezSkills')||'[]'); }catch{ return []; } }
window._persona=currentPersona; window._skills=taughtSkills;
 // sleep | waking | listening | speaking
let level = 0, speakLevel = 0, t = 0, ws = null, micStream = null, audioCtx = null, processor = null, playTime = 0;
let voiceReplies = localStorage.getItem('voiceReplies') !== 'off';
let micMuted = localStorage.getItem('micMuted') === 'on';

// ===== v4.2 REAL animated AI brain machine (canvas, not a photo) + themes =====
const bodyC = document.getElementById('bodyCanvas');
const bx = bodyC.getContext('2d');
let bt = 0;
const designImgEl = document.getElementById('ownPhotoImg'); // own uploaded photo only (old design/face photos deleted v5.5)
window._lookMode = 'humanoid'; // humanoid = neural humanoid, brain = animated machine, photo = own uploaded photo
const THEMES = {
  cyan:   {name:'Cyan Jarvis', a:'#67e8f9', b:'#38bdf8', c:'#e879f9', heart:'#fb7185', mem:'#6ee7b7', cpu:'#fbbf24', bg:'#0b2a4a', css:'#38bdf8', css2:'#e879f9'},
  purple: {name:'Purple', a:'#c084fc', b:'#a855f7', c:'#f472b6', heart:'#fb7185', mem:'#67e8f9', cpu:'#fde68a', bg:'#2a0b4a', css:'#a855f7', css2:'#f472b6'},
  emerald:{name:'Emerald', a:'#6ee7b7', b:'#10b981', c:'#a3e635', heart:'#fb7185', mem:'#67e8f9', cpu:'#fde68a', bg:'#06392b', css:'#10b981', css2:'#a3e635'},
  gold:   {name:'Gold', a:'#fde68a', b:'#f59e0b', c:'#fb923c', heart:'#f43f5e', mem:'#6ee7b7', cpu:'#67e8f9', bg:'#3a2a06', css:'#f59e0b', css2:'#fb923c'},
  red:    {name:'Red Heart', a:'#fca5a5', b:'#ef4444', c:'#fb923c', heart:'#e11d48', mem:'#fde68a', cpu:'#67e8f9', bg:'#3a0a12', css:'#ef4444', css2:'#fb923c'},
  pink:   {name:'Pink', a:'#f9a8d4', b:'#ec4899', c:'#c084fc', heart:'#e11d48', mem:'#67e8f9', cpu:'#fde68a', bg:'#3a0a2a', css:'#ec4899', css2:'#c084fc'},
  silver: {name:'White / Silver', a:'#f8fafc', b:'#cbd5e1', c:'#94a3b8', heart:'#fb7185', mem:'#a5f3fc', cpu:'#fde68a', bg:'#1e293b', css:'#cbd5e1', css2:'#94a3b8'},
  rainbow:{name:'Rainbow', a:'#67e8f9', b:'#38bdf8', c:'#e879f9', heart:'#fb7185', mem:'#6ee7b7', cpu:'#fbbf24', bg:'#101a3a', css:'#38bdf8', css2:'#e879f9', rainbow:true}
};
let themeId = localStorage.getItem('themeChoice') || 'cyan';
function theme(){
  const t = {...(THEMES[themeId] || THEMES.cyan)};
  if(t.rainbow){ const h=(bt*40)%360;
    t.a=`hsl(${h},95%,72%)`; t.b=`hsl(${(h+50)%360},90%,60%)`; t.c=`hsl(${(h+140)%360},90%,68%)`;
    t.heart=`hsl(${(h+320)%360},90%,65%)`; t.mem=`hsl(${(h+110)%360},85%,65%)`; t.cpu=`hsl(${(h+190)%360},90%,65%)`; }
  return t;
}
function applyTheme(id){
  themeId = THEMES[id] ? id : 'cyan';
  localStorage.setItem('themeChoice', themeId);
  const t = THEMES[themeId];
  document.documentElement.style.setProperty('--accent', t.css);
  document.documentElement.style.setProperty('--accent2', t.css2);
  document.body.style.background = `radial-gradient(circle at 50% 38%,${t.bg} 0,#02040a 62%)`;
  document.querySelectorAll('.themeCard').forEach(c=>c.classList.toggle('active', c.dataset.theme===themeId));
  const st=document.getElementById('themeStatus'); if(st) st.textContent='Theme: '+t.name;
}
function hexA(hex,alpha){ // hex or hsl -> rgba-ish via globalAlpha fallback handled by caller for hsl
  if(hex.startsWith('hsl')) return hex.replace('hsl(','hsla(').replace(')',','+alpha+')');
  const n=parseInt(hex.slice(1),16); return `rgba(${n>>16&255},${n>>8&255},${n&255},${alpha})`;
}
function glowCircle(x,y,r,color){ const g=bx.createRadialGradient(x,y,0,x,y,r); g.addColorStop(0,color); g.addColorStop(1,'rgba(0,0,0,0)'); bx.fillStyle=g; bx.beginPath(); bx.arc(x,y,r,0,7); bx.fill(); }
function label(x,y,text,color){ bx.font='700 17px Segoe UI,sans-serif'; bx.textAlign='center'; bx.fillStyle=color; bx.shadowColor=color; bx.shadowBlur=12; bx.fillText(text,x,y); bx.shadowBlur=0; }
// Brain nodes: 3D points in two hemisphere ellipsoids (deterministic)
const brainNodes3D = [];
(function(){
  let seed=42; const rnd=()=>{ seed=(seed*1103515245+12345)%2147483648; return seed/2147483648; };
  for(const side of [-1,1]) for(let i=0;i<75;i++){
    // point in hemisphere ellipsoid, denser near surface
    const u=rnd()*Math.PI*2, v=Math.acos(2*rnd()-1), r=0.55+0.45*Math.pow(rnd(),0.5);
    brainNodes3D.push({ side,
      x: side*0.34 + Math.sin(v)*Math.cos(u)*0.62*r,
      y: Math.cos(v)*0.52*r,
      z: Math.sin(v)*Math.sin(u)*0.62*r,
      s: 0.7+rnd()*1.3, ph: rnd()*6.28 });
  }
})();
const brainEdges = [];
(function(){
  for(let i=0;i<brainNodes3D.length;i++) for(let j=i+1;j<brainNodes3D.length;j++){
    const a=brainNodes3D[i], b=brainNodes3D[j];
    const d=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
    if(d<0.5) brainEdges.push([i,j]);
  }
})();
let pulses = [];
const orbitParts = Array.from({length:40},(_,i)=>({a:i/40*Math.PI*2,r:265+(i%5)*24,s:.14+(i%7)*.05,hue:i%3}));
function drawBrainMachine(W,H,cx,awake,voice,T){
  const breathe=Math.sin(bt*1.8)*4;
  const headY=218+breathe*.5;
  // HUD rings
  for(let i=0;i<3;i++){ bx.beginPath(); bx.arc(cx,300,252+i*27,bt*(.10+i*.05)*(i%2?-1:1),bt*(.10+i*.05)*(i%2?-1:1)+Math.PI*1.5);
    bx.strokeStyle=hexA(i%2?T.c:T.a, awake?.5:.16); bx.lineWidth=3; bx.stroke(); }
  // orbit particles
  bx.save(); bx.globalCompositeOperation='lighter';
  orbitParts.forEach((p,i)=>{ const a=p.a+bt*p.s*(awake?1:.3);
    const px=cx+Math.cos(a)*p.r*1.28, py=410+Math.sin(a)*p.r*1.18;
    const tw=awake?.5+Math.abs(Math.sin(bt*3+i))*.5:.25;
    glowCircle(px,py,9+tw*9,hexA([T.a,T.c,T.cpu][p.hue],.30*tw)); });
  bx.restore();
  glowCircle(cx,690,260,hexA(T.b,awake?.20:.07));
  // ARMS + HANDS (gesture while speaking)
  const gesture = state==='speaking' ? Math.sin(bt*5.2)*26+voice*22 : Math.sin(bt*1.1)*7;
  for(const side of [-1,1]){
    const shX=cx+side*148, shY=470+breathe*.3;
    const elX=cx+side*292, elY=545+gesture*.4*side*-1;
    const haX=cx+side*262, haY=655-gesture*(side<0?1:.55);
    bx.strokeStyle=hexA(T.a,awake?.85:.4); bx.lineWidth=13; bx.lineCap='round';
    bx.shadowColor=T.b; bx.shadowBlur=awake?16:0;
    bx.beginPath(); bx.moveTo(shX,shY); bx.quadraticCurveTo(elX,elY,haX,haY); bx.stroke();
    bx.shadowBlur=0;
    // joints
    for(const [jx,jy] of [[shX,shY],[elX,elY]]){ bx.beginPath(); bx.arc(jx,jy,13,0,7);
      bx.fillStyle='#0a1830'; bx.fill(); bx.strokeStyle=T.a; bx.lineWidth=3; bx.stroke();
      bx.beginPath(); bx.arc(jx,jy,4.5,0,7); bx.fillStyle=T.c; bx.fill(); }
    // hand: palm + fingers
    glowCircle(haX,haY,44,hexA(T.a,awake?.4:.12));
    bx.beginPath(); bx.arc(haX,haY,21,0,7); bx.fillStyle='rgba(10,24,48,.9)'; bx.fill();
    bx.strokeStyle=T.a; bx.lineWidth=3; bx.stroke();
    bx.lineWidth=5;
    for(let f=-2;f<=2;f++){ const fa=-Math.PI/2+f*.42+(state==='speaking'?Math.sin(bt*7+f)*.12:0);
      bx.beginPath(); bx.moveTo(haX+Math.cos(fa)*13,haY+Math.sin(fa)*13);
      bx.lineTo(haX+Math.cos(fa)*38,haY+Math.sin(fa)*38); bx.stroke();
      bx.beginPath(); bx.arc(haX+Math.cos(fa)*38,haY+Math.sin(fa)*38,4.2,0,7); bx.fillStyle=T.c; bx.fill(); }
  }
  // glass torso
  bx.beginPath(); bx.moveTo(cx-152,700); bx.quadraticCurveTo(cx-172,500,cx-82,428); bx.lineTo(cx+82,428);
  bx.quadraticCurveTo(cx+172,500,cx+152,700); bx.closePath();
  bx.fillStyle=hexA(T.b,.06); bx.fill();
  bx.strokeStyle=hexA(T.a,awake?.8:.4); bx.lineWidth=2.5; bx.stroke();
  // glass head dome
  bx.beginPath(); bx.ellipse(cx,headY,142,162,0,0,7);
  bx.fillStyle=hexA(T.a,.05); bx.fill();
  bx.strokeStyle=hexA(T.a,awake?.9:.45); bx.lineWidth=3; bx.stroke();
  bx.beginPath(); bx.ellipse(cx,headY,132,152,0,0,7);
  bx.strokeStyle=hexA(T.c,awake?.35:.15); bx.lineWidth=1.5; bx.stroke();
  // ===== THE BRAIN: rotating 3D neural hemispheres =====
  const brainCx=cx, brainCy=headY-40, brainR=128;
  const bobY=Math.sin(bt*2.1)*4, pulseScale=1+Math.sin(bt*4.4)*0.018+(state==='speaking'?voice*.03:0);
  glowCircle(brainCx,brainCy+bobY,150,hexA(T.c,awake?.30+voice*.25:.10));
  glowCircle(brainCx,brainCy+bobY,95,hexA(T.b,awake?.30:.08));
  const rotY=bt*(state==='speaking'?.55:awake?.32:.10), rotX=0.32+Math.sin(bt*.6)*.08;
  const cosY=Math.cos(rotY),sinY=Math.sin(rotY),cosX=Math.cos(rotX),sinX=Math.sin(rotX);
  const proj=brainNodes3D.map(n=>{
    let x=n.x, y=n.y, z=n.z;
    const x1=x*cosY+z*sinY, z1=-x*sinY+z*cosY;
    const y2=y*cosX-z1*sinX, z2=y*sinX+z1*cosX;
    const persp=1/(1+z2*.38);
    return { x:brainCx+x1*brainR*pulseScale*persp, y:brainCy+bobY+y2*brainR*pulseScale*persp, z:z2, s:n.s*persp, ph:n.ph, side:n.side };
  });
  // synapse lines (back first)
  const sortedEdges=brainEdges.slice().sort((e1,e2)=>((proj[e1[0]].z+proj[e1[1]].z)-(proj[e2[0]].z+proj[e2[1]].z)));
  bx.lineWidth=1.1;
  for(const [i,j] of sortedEdges){ const a=proj[i],b=proj[j]; const depth=1-(a.z+b.z)/2*.5;
    bx.strokeStyle=hexA(a.side<0?T.a:T.c,(awake?.34:.12)*depth);
    bx.beginPath(); bx.moveTo(a.x,a.y); bx.lineTo(b.x,b.y); bx.stroke(); }
  // electrical pulses travelling along synapses
  const spawnRate = state==='speaking'?0.85: state==='listening'?0.45: awake?0.28:0.05;
  if(Math.random()<spawnRate && brainEdges.length)
    pulses.push({e:brainEdges[Math.floor(Math.random()*brainEdges.length)], t:0, sp:.02+Math.random()*.03+(state==='speaking'?.02:0)});
  pulses=pulses.filter(p=>p.t<=1);
  bx.save(); bx.globalCompositeOperation='lighter';
  for(const p of pulses){ p.t+=p.sp; const a=proj[p.e[0]],b=proj[p.e[1]];
    const px=a.x+(b.x-a.x)*p.t, py=a.y+(b.y-a.y)*p.t;
    glowCircle(px,py,15,hexA(T.a,.85));
    bx.beginPath(); bx.arc(px,py,2.6,0,7); bx.fillStyle='#ffffff'; bx.fill(); }
  bx.restore();
  // nodes front-to-back glow
  const order=proj.map((p,i)=>i).sort((i,j)=>proj[j].z-proj[i].z);
  for(const i of order){ const p=proj[i];
    const tw=awake? .65+Math.abs(Math.sin(bt*3.4+p.ph))*.6+voice*.5 : .35;
    bx.beginPath(); bx.arc(p.x,p.y,(2.4+p.s*2.6)*tw,0,7);
    bx.fillStyle=p.side<0?T.a:T.c; bx.shadowColor=bx.fillStyle; bx.shadowBlur=awake?13:3; bx.fill(); }
  bx.shadowBlur=0;
  // centre fissure light
  bx.strokeStyle=hexA(T.a,awake?.55:.2); bx.lineWidth=2;
  bx.beginPath(); bx.moveTo(brainCx,brainCy+bobY-58*pulseScale);
  bx.quadraticCurveTo(brainCx+7,brainCy+bobY,brainCx,brainCy+bobY+56*pulseScale); bx.stroke();
  label(cx,headY-168,'B R A I N',T.c);
  // EYES (in face, below brain)
  const eyeY=headY+78, blink=awake&&(bt%3.7)<0.13;
  const lookX=Math.sin(bt*.8)*8, lookY=Math.cos(bt*.6)*3.5;
  for(const dx of [-48,48]){
    bx.beginPath(); bx.ellipse(cx+dx,eyeY,27,18,0,0,7);
    bx.fillStyle='rgba(3,10,24,.85)'; bx.fill(); bx.strokeStyle=hexA(T.a,.7); bx.lineWidth=2; bx.stroke();
    if(!awake||blink){ bx.beginPath(); bx.moveTo(cx+dx-15,eyeY); bx.lineTo(cx+dx+15,eyeY);
      bx.strokeStyle=T.a; bx.lineWidth=4; bx.stroke(); }
    else{ glowCircle(cx+dx+lookX,eyeY+lookY,30+voice*14,hexA(T.a,.55));
      bx.beginPath(); bx.arc(cx+dx+lookX,eyeY+lookY,11+voice*3.5,0,7);
      bx.fillStyle='#ffffff'; bx.shadowColor=T.a; bx.shadowBlur=24; bx.fill(); bx.shadowBlur=0; }
  }
  // MOUTH
  const mouthY=headY+122;
  const mouth=state==='speaking'?9+voice*24:awake?4.5+Math.sin(bt*2)*1.4:2;
  bx.beginPath(); bx.ellipse(cx,mouthY,32,mouth,0,0,7);
  bx.fillStyle='rgba(3,10,24,.92)'; bx.fill();
  bx.strokeStyle=hexA(T.a,awake?.95:.4); bx.lineWidth=2.5; bx.stroke();
  if(state==='speaking') glowCircle(cx,mouthY,36+voice*44,hexA(T.a,.30+voice*.4));
  // listening ripple rings
  if(state==='listening'){ for(let i=0;i<2;i++){ const rr=150+((bt*70+i*55)%110);
    bx.beginPath(); bx.arc(cx,headY,rr,0,7); bx.strokeStyle=hexA(T.a,.35*(1-(rr-150)/110)); bx.lineWidth=2.5; bx.stroke(); } }
  // light spine brain -> heart
  bx.strokeStyle=hexA(T.a,.6); bx.lineWidth=3;
  bx.beginPath(); bx.moveTo(cx,headY+150); bx.lineTo(cx,492); bx.stroke();
  bx.save(); bx.globalCompositeOperation='lighter';
  for(let i=0;i<4;i++){ const yy=headY+158+((bt*110+i*34)%(492-headY-158)); glowCircle(cx,yy,16,hexA(T.a,.8)); }
  bx.restore();
  // HEART beating + ECG
  const beat=Math.pow(Math.max(0,Math.sin(bt*4.4)),3);
  const hy=548, hs=1+beat*.20+voice*.10;
  glowCircle(cx,hy,92,hexA(T.heart,awake?.38+beat*.32:.13));
  bx.save(); bx.translate(cx,hy); bx.scale(hs,hs);
  bx.beginPath(); bx.moveTo(0,34); bx.bezierCurveTo(-58,-7,-38,-50,0,-25); bx.bezierCurveTo(38,-50,58,-7,0,34);
  bx.fillStyle=awake?T.heart:'#64748b'; bx.shadowColor=T.heart; bx.shadowBlur=32; bx.fill(); bx.restore(); bx.shadowBlur=0;
  label(cx,hy+66,'H E A R T',T.heart);
  // ECG line across chest
  bx.save(); bx.beginPath(); bx.rect(cx-138,606,276,44); bx.clip();
  bx.strokeStyle=hexA(T.heart,awake?.95:.35); bx.lineWidth=2.6; bx.shadowColor=T.heart; bx.shadowBlur=8;
  bx.beginPath();
  for(let x=0;x<=276;x+=4){ const ph=((x/276)*3 - bt*1.35)%1; const q=ph<0?ph+1:ph;
    let y=628; if(q>.42&&q<.47) y-= (q-.42)/.05*7; else if(q>=.47&&q<.52) y+= (q-.47)/.05*10-3;
    else if(q>=.52&&q<.57) y-= 26*(1-Math.abs(q-.545)/.025); else if(q>=.62&&q<.72) y-=Math.sin((q-.62)/.1*Math.PI)*6;
    x===0?bx.moveTo(cx-138+x,y):bx.lineTo(cx-138+x,y); }
  bx.stroke(); bx.restore(); bx.shadowBlur=0;
  // MEMORY + CPU chips with flowing connectors
  function chip(x,y,title,color,phase){
    bx.strokeStyle=hexA(color,.55); bx.lineWidth=2.5;
    bx.beginPath(); bx.moveTo(cx+(x<cx?-44:44),hy-6); bx.quadraticCurveTo((cx+x)/2,hy-44,x+(x<cx?56:-56),y); bx.stroke();
    bx.save(); bx.globalCompositeOperation='lighter';
    for(let i=0;i<3;i++){ const tt=((bt*.55+i/3+phase)%1);
      const qx=(1-tt)*(1-tt)*(cx+(x<cx?-44:44))+2*(1-tt)*tt*((cx+x)/2)+tt*tt*(x+(x<cx?56:-56));
      const qy=(1-tt)*(1-tt)*(hy-6)+2*(1-tt)*tt*(hy-44)+tt*tt*y;
      glowCircle(qx,qy,13,hexA(color,.8)); }
    bx.restore();
    bx.save(); bx.translate(x,y);
    bx.fillStyle='rgba(6,18,36,.82)'; bx.strokeStyle=color; bx.lineWidth=2.5;
    bx.beginPath(); bx.roundRect(-56,-38,112,76,13); bx.fill(); bx.stroke();
    bx.lineWidth=2;
    for(let i=-2;i<=2;i++){ bx.beginPath(); bx.moveTo(i*19,-38); bx.lineTo(i*19,-50); bx.moveTo(i*19,38); bx.lineTo(i*19,50); bx.stroke(); }
    for(let r=0;r<3;r++) for(let c=0;c<4;c++){ const on=awake&&Math.sin(bt*5.5+phase*7+r*2.1+c*1.3)>-0.1;
      bx.fillStyle=on?color:'rgba(148,163,184,.32)'; bx.shadowColor=color; bx.shadowBlur=on?11:0;
      bx.fillRect(-39+c*20,-23+r*17,12,9); }
    bx.shadowBlur=0; bx.restore(); label(x,y+72,title,color);
  }
  chip(cx-212,548,'M E M O R Y',T.mem,0);
  chip(cx+212,548,'C P U',T.cpu,.45);
}

// ===== v5.0 Neural Humanoid look (from Foyez's other-AI app, speed-optimized) =====
// Their version was slow: full-res image + hue-rotate filter + gradients redrawn every frame.
// Here: smaller image, tint+feather pre-rendered ONCE per theme into an offscreen canvas,
// 30fps cap, pause when hidden, few nodes, no shadowBlur in the hot loop.
const humanoidImgEl=document.getElementById('humanoidImg');
const THEME_HUE={cyan:0,purple:55,emerald:-70,gold:-175,red:140,pink:100,silver:0};
let _humCache={key:'',cv:null};
function humanoidCanvas(){
  if(!humanoidImgEl||!humanoidImgEl.complete||!humanoidImgEl.naturalWidth) return null;
  const hue = themeId==='rainbow' ? Math.round(((bt*40)%360)/30)*30 : (THEME_HUE[themeId]||0);
  const key=themeId+'_'+hue;
  if(_humCache.key===key) return _humCache.cv;
  const w=humanoidImgEl.naturalWidth,h=humanoidImgEl.naturalHeight;
  const cv=document.createElement('canvas'); cv.width=w; cv.height=h;
  const g=cv.getContext('2d');
  g.filter = themeId==='silver' ? 'grayscale(1) brightness(1.15)' : (hue?('hue-rotate('+hue+'deg)'):'none');
  g.drawImage(humanoidImgEl,0,0); g.filter='none';
  g.globalCompositeOperation='destination-in';
  g.save(); g.translate(w/2,h/2); g.scale(w/h,1);
  const f=g.createRadialGradient(0,0,h*.34,0,0,h*.54);
  f.addColorStop(0,'#000'); f.addColorStop(1,'transparent');
  g.fillStyle=f; g.fillRect(-h,-h,h*2,h*2); g.restore();
  _humCache={key,cv}; return cv;
}
const humNodes=[]; { let seed=7; const rnd=()=>{seed=(seed*1103515245+12345)%2147483648;return seed/2147483648;};
  for(let i=0;i<30;i++){ const rr=Math.sqrt((i+.5)/30),a=i*2.39996;
    humNodes.push([560+Math.cos(a)*rr*225,265+Math.sin(a)*rr*170,rnd()*6.28]); } }
function drawHumanoid(W,H,cx,awake,voice,T){
  const cv=humanoidCanvas(); if(!cv){ drawBrainMachine(W,H,cx,awake,voice,T); return; }
  const W0=1186,H0=1305, s=Math.min(W/W0,(H-40)/H0);
  bx.save();
  bx.translate((W-W0*s)/2,(H-40-H0*s)/2+Math.sin(bt*.8)*3); bx.scale(s,s);
  bx.globalAlpha=awake?1:.6;
  bx.drawImage(cv,0,0,W0,H0); bx.globalAlpha=1;
  bx.globalCompositeOperation='lighter';
  const dot=(x,y,rad)=>{bx.beginPath();bx.arc(x,y,rad,0,7);bx.fill();};
  bx.strokeStyle=hexA(T.a,.20); bx.lineWidth=1.4;
  for(let i=0;i<humNodes.length-1;i+=2){ bx.beginPath(); bx.moveTo(humNodes[i][0],humNodes[i][1]); bx.lineTo(humNodes[i+1][0],humNodes[i+1][1]); bx.stroke(); }
  bx.fillStyle=T.a;
  humNodes.forEach((n,i)=>{ bx.globalAlpha=awake?.3+.7*Math.max(0,Math.sin(bt*2.5+n[2])):.25; dot(n[0],n[1],3.5); });
  bx.globalAlpha=1;
  glowCircle(520,275,80,hexA(T.a,awake?.30+.2*Math.sin(bt*3):.12));
  const route=[[520,275],[470,500],[545,700],[600,900],[660,1060],[695,1185]];
  bx.fillStyle=T.c;
  for(let k=0;k<4;k++){ const p=((bt*.35+k/4)%1)*(route.length-1),i=Math.min(route.length-2,p|0),a=route[i],b=route[i+1],q=p-i;
    dot(a[0]+(b[0]-a[0])*q,a[1]+(b[1]-a[1])*q,6); }
  const beat=Math.pow(Math.max(0,Math.sin(bt*7)),8);
  glowCircle(695,1190,120+beat*70,hexA(T.heart,awake?.25+beat*.5:.12));
  const open=(bt%4)<.16?.08:1, look=Math.sin(bt*.9)*7;
  for(const [x,y] of [[630,437],[806,443]]){
    glowCircle(x,y,45,hexA(T.a,awake?.5:.18));
    bx.save(); bx.translate(x,y); bx.scale(1,open);
    bx.strokeStyle=T.a; bx.lineWidth=3;
    bx.beginPath(); bx.ellipse(0,0,30,12,0,0,7); bx.stroke();
    bx.fillStyle=T.a; dot(look,0,8); bx.fillStyle='#fff'; dot(look,0,3); bx.restore();
  }
  if(state==='speaking'){ const o=4+voice*26;
    bx.beginPath(); bx.ellipse(722,648,52,o,-.05,0,7);
    bx.strokeStyle=T.a; bx.lineWidth=3; bx.stroke();
    glowCircle(722,648,60,hexA(T.a,.35)); }
  bx.strokeStyle=hexA(T.a,.55); bx.lineWidth=2;
  for(let x=120;x<1080;x+=18){ const e=1-Math.abs(x-593)/560;
    const h=3+e*(state==='speaking'?70:12)*Math.abs(Math.sin(x*.07+bt*9));
    bx.beginPath(); bx.moveTo(x,1255-h/2); bx.lineTo(x,1255+h/2); bx.stroke(); }
  bx.globalCompositeOperation='source-over';
  const lab=(txt,x,y,tx,ty)=>{ bx.strokeStyle=hexA(T.a,.8); bx.lineWidth=2;
    bx.beginPath(); bx.moveTo(x,y); bx.lineTo(tx,ty); bx.lineTo(tx+(tx<x?-130:130),ty); bx.stroke();
    bx.fillStyle='#fff'; bx.font='600 28px Segoe UI,sans-serif'; bx.textAlign=tx<x?'right':'left';
    bx.fillText(txt,tx+(tx<x?-4:4),ty-10); };
  lab('BRAIN',400,190,250,110); lab('HEART',755,1195,890,1110);
  lab('CPU',430,1080,270,1000); lab('MEMORY',520,880,250,800);
  bx.restore();
}

// ===== Golden brain-face character typing on laptop (animated) =====
function drawGolden(W,H,cx,awake,voice,T){
  const speaking=state==='speaking'; const bob=Math.sin(bt*(speaking?5.2:2))*(speaking?9+voice*10:5), hy=250+bob, gold='#fbbf24', gold2='#f59e0b'; const tilt=Math.sin(bt*(speaking?3.4:1.1))*(speaking?.055+voice*.05:.02);
  bx.save(); bx.globalCompositeOperation='lighter';
  for(let i=0;i<44;i++){ const flow=((bt*(speaking?.55:.28)+i/44)%1); const a=i*2.4+bt*(speaking?1.5:.7), rr=205+flow*105+Math.sin(bt*2+i)*22;
    const x=cx+Math.cos(a)*rr, y=hy+55+Math.sin(a)*rr*.72-flow*70;
    glowCircle(x,y,(speaking?13:9)+7*Math.abs(Math.sin(bt*5+i))*(1-flow*.5), i%2?'rgba(239,68,68,.8)':'rgba(59,130,246,.8)'); }
  bx.restore();
  glowCircle(cx,hy,230,awake?'rgba(251,191,36,.34)':'rgba(251,191,36,.12)');
  // body
  bx.fillStyle='#92400e'; bx.strokeStyle=gold; bx.lineWidth=4;
  bx.beginPath(); bx.roundRect(cx-105,hy+150,210,190,55); bx.fill(); bx.stroke();
  // brain head (nods/tilts while speaking, like a live avatar)
  bx.save(); bx.translate(cx,hy+70); bx.rotate(tilt); bx.translate(-cx,-(hy+70));
  const grad=bx.createRadialGradient(cx-50,hy-80,30,cx,hy,190);
  grad.addColorStop(0,'#fde68a'); grad.addColorStop(.55,gold); grad.addColorStop(1,gold2);
  bx.fillStyle=grad; bx.shadowColor=gold; bx.shadowBlur=awake?42:12;
  bx.beginPath(); bx.ellipse(cx,hy,150,165,0,0,7); bx.fill(); bx.shadowBlur=0;
  bx.strokeStyle='rgba(146,64,14,.75)'; bx.lineWidth=5;
  for(let i=0;i<9;i++){ const yy=hy-125+i*27;
    bx.beginPath(); bx.moveTo(cx-118+Math.abs(i-4)*10,yy);
    for(let x=-118;x<=118;x+=24) bx.quadraticCurveTo(cx+x+12,yy+((x/24+i)%2?16:-16),cx+x+24,yy);
    bx.stroke(); }
  bx.beginPath(); bx.moveTo(cx,hy-160); bx.quadraticCurveTo(cx+12,hy,cx,hy+160); bx.stroke();
  // eyes blink + look
  const blink=awake&&(bt%3.6)<.13, look=Math.sin(bt*.9)*9;
  for(const dx of [-55,55]){
    bx.beginPath(); bx.ellipse(cx+dx,hy+28,30,blink?4:24,0,0,7);
    bx.fillStyle='#fff7ed'; bx.fill(); bx.strokeStyle='#92400e'; bx.lineWidth=3; bx.stroke();
    if(!blink){ bx.beginPath(); bx.arc(cx+dx+look,hy+28,11+voice*3,0,7); bx.fillStyle='#1e3a8a'; bx.fill();
      bx.beginPath(); bx.arc(cx+dx+look+3,hy+24,4,0,7); bx.fillStyle='#fff'; bx.fill(); }
  }
  // mouth speaking
  const mo=speaking?9+Math.abs(Math.sin(bt*11))*16+voice*22:6+Math.sin(bt*2)*2;
  bx.beginPath(); bx.ellipse(cx,hy+92,38,mo,0,0,7);
  bx.fillStyle='#7c2d12'; bx.fill(); bx.strokeStyle='#fff7ed'; bx.lineWidth=3; bx.stroke();
  bx.restore();
  // laptop
  bx.fillStyle='#111827'; bx.strokeStyle='#67e8f9'; bx.lineWidth=4;
  bx.beginPath(); bx.roundRect(cx-150,505,300,150,14); bx.fill(); bx.stroke();
  bx.fillStyle='#0b2a4a'; bx.fillRect(cx-132,523,264,114);
  for(let i=0;i<6;i++){ const w=70+((i*53+Math.floor(bt*3)*37)%150);
    bx.fillStyle=i%2?'#f472b6':'#67e8f9'; bx.fillRect(cx-118,536+i*16,w,7); }
  bx.fillStyle='#1f2937'; bx.beginPath(); bx.roundRect(cx-175,655,350,42,10); bx.fill(); bx.stroke();
  bx.fillStyle='#e5e7eb';
  for(let r2=0;r2<2;r2++) for(let c=0;c<10;c++) bx.fillRect(cx-145+c*30,664+r2*16,22,9);
  // arms + typing hands
  const typeSpeed=speaking?17+voice*10:awake?11:5;
  for(const s of [-1,1]){
    const hx=cx+s*88, hyy=668+Math.abs(Math.sin(bt*typeSpeed+(s>0?Math.PI:0)))*-16;
    bx.strokeStyle=gold2; bx.lineWidth=26; bx.lineCap='round';
    bx.beginPath(); bx.moveTo(cx+s*92,hy+205); bx.quadraticCurveTo(cx+s*150,560,hx,hyy); bx.stroke();
    bx.fillStyle='#fde68a'; bx.beginPath(); bx.arc(hx,hyy,24,0,7); bx.fill();
    bx.strokeStyle='#92400e'; bx.lineWidth=4;
    for(let f=-1;f<=1;f++){ bx.beginPath(); bx.moveTo(hx+f*13,hyy+10); bx.lineTo(hx+f*16,hyy+30+Math.abs(Math.sin(bt*typeSpeed+f))*-8); bx.stroke(); }
  }
  label(cx,760,'G O L D E N   A I',gold);
}

let _lastFrame=0;
function drawBody(ts){
  if(ts && ts-_lastFrame<33){ requestAnimationFrame(drawBody); return; } _lastFrame=ts||0;
  if(document.hidden){ requestAnimationFrame(drawBody); return; }
  bt += 0.033;
  const W=bodyC.width,H=bodyC.height,cx=W/2;
  bx.clearRect(0,0,W,H);
  const awake = state!=='sleep';
  const voice = state==='speaking' ? Math.max(speakLevel, Math.abs(Math.sin(bt*11))*.45) : state==='listening' ? level : 0;
  speakLevel *= 0.94;
  const T = theme();
  if(window._lookMode==='photo' && designImgEl && designImgEl.complete && designImgEl.naturalWidth){
    const breathe = Math.sin(bt*1.8)*4;
    const sc=Math.max(W/designImgEl.naturalWidth,H/designImgEl.naturalHeight);
    const dw=designImgEl.naturalWidth*sc, dh=designImgEl.naturalHeight*sc;
    bx.globalAlpha = awake?1:.55;
    const sway = state==='speaking' ? Math.sin(bt*2.2)*0.012 + voice*0.006 : Math.sin(bt*.8)*0.004;
    const turn = state==='speaking' ? Math.sin(bt*1.4)*10 : Math.sin(bt*.5)*4;
    bx.save(); bx.translate(cx,H*.30); bx.rotate(sway); bx.scale(1+voice*.012,1+voice*.008); bx.translate(-cx,-H*.30);
    bx.drawImage(designImgEl,(W-dw)/2+turn,(H-dh)/2+breathe*.3,dw,dh);
    bx.restore(); bx.globalAlpha=1;
    bx.save(); bx.globalCompositeOperation='lighter';
    glowCircle(cx,H*.135,90+voice*40,hexA(T.c,awake?.20+voice*.25:.08));
    const beat2=Math.pow(Math.max(0,Math.sin(bt*4.4)),3);
    glowCircle(cx+8,H*.475,80+beat2*45+voice*30,hexA(T.heart,awake?.22+beat2*.30:.08));
    const blink2 = awake && (bt%3.7)<0.13;
    const lookX2 = Math.sin(bt*.9)*7, lookY2 = Math.cos(bt*.7)*3;
    for(const dx of [-38,38]){
      if(awake && !blink2){ glowCircle(cx+dx+lookX2,H*.185+lookY2,26+voice*10,hexA(T.a,.55));
        bx.beginPath(); bx.arc(cx+dx+lookX2,H*.185+lookY2,4.5+voice*2,0,7); bx.fillStyle='#ffffff'; bx.fill(); }
      else { bx.fillStyle='rgba(2,6,16,.85)'; bx.fillRect(cx+dx-20,H*.185-4,40,8); }
    }
    if(state==='speaking'){
      const mo=4+voice*20;
      bx.beginPath(); bx.ellipse(cx,H*.255,30,mo,0,0,7);
      bx.fillStyle='rgba(3,10,24,.88)'; bx.fill();
      bx.strokeStyle=hexA(T.a,.55+voice*.4); bx.lineWidth=2.5; bx.stroke();
      glowCircle(cx,H*.255,34+voice*46,hexA(T.a,.30+voice*.4));
    }
    orbitParts.forEach((p,i)=>{ const a=p.a+bt*p.s*(awake?1:.3); const px=cx+Math.cos(a)*p.r*1.35, py=H*.48+Math.sin(a)*p.r*1.25;
      const tw=awake?.5+Math.abs(Math.sin(bt*3+i))*.5:.25;
      glowCircle(px,py,9+tw*9,hexA([T.a,T.c,T.cpu][p.hue],.30*tw)); });
    bx.restore();
    requestAnimationFrame(drawBody); return;
  }
  if(window._lookMode==='golden') drawGolden(W,H,cx,awake,voice,T); else if(window._lookMode==='humanoid') drawHumanoid(W,H,cx,awake,voice,T); else drawBrainMachine(W,H,cx,awake,voice,T);
  requestAnimationFrame(drawBody);
}
drawBody();


function coreHudSync(st){ const o=document.getElementById('coreOnline'),sc=document.getElementById('coreScan'),ln=document.getElementById('coreLine');
  if(!o) return; const map={sleep:['● CORE STANDBY','DEEP SCAN READY','Click the character or its mouth to wake'],listening:['● CORE ONLINE','DEEP SCAN ACTIVE','Listening — brain, skills and heart linked'],speaking:['● CORE ONLINE','VOICE OUTPUT ACTIVE','Speaking — memory and skills linked'],waking:['● CORE WAKING','DEEP SCAN STARTING','Connecting voice brain…']};
  const m=map[st]||map.sleep; o.textContent=m[0]; if(sc)sc.textContent=m[1]; if(ln)ln.textContent=m[2]; }
try{coreHudSync('sleep');}catch{}
function setState(s, text) { state = s; try{coreHudSync(s);}catch{} if (text) statusEl.textContent = text; sleepBtn.hidden = true; /* no visible stop button on front (mouth click / Settings only) */ document.getElementById('pill').textContent = s==='sleep'?'● Sleeping':s==='speaking'?'● Speaking':'● Awake'; }

function b64FromInt16(int16) {
  const bytes = new Uint8Array(int16.buffer);
  let bin = ''; for (let i=0;i<bytes.length;i+=8192) bin += String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(bin);
}
function int16FromB64(b64) {
  const bin = atob(b64); const bytes = new Uint8Array(bin.length);
  for (let i=0;i<bin.length;i++) bytes[i] = bin.charCodeAt(i);
  return new Int16Array(bytes.buffer);
}

async function startMic() {
  micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation:true, noiseSuppression:true } });
  audioCtx = new AudioContext();
  const source = audioCtx.createMediaStreamSource(micStream);
  processor = audioCtx.createScriptProcessor(4096, 1, 1);
  source.connect(processor); processor.connect(audioCtx.destination);
  processor.onaudioprocess = e => {
    if (!ws || ws.readyState !== WebSocket.OPEN || state==='sleep' || micMuted) return;
    const input = e.inputBuffer.getChannelData(0);
    const ratio = audioCtx.sampleRate / 16000;
    const out = new Int16Array(Math.floor(input.length / ratio));
    let sum = 0;
    for (let i=0;i<out.length;i++) {
      const v = Math.max(-1, Math.min(1, input[Math.floor(i*ratio)]));
      out[i] = v * 32767; sum += Math.abs(v);
    }
    level = Math.min(1, sum / out.length * 5);
    ws.send(JSON.stringify({ realtimeInput: { audio: { data: b64FromInt16(out), mimeType: 'audio/pcm;rate=16000' } } }));
  };
}

function playAudio(b64) {
  if (!voiceReplies) { if (state==='speaking') setState('listening','Listening — voice replies OFF, text only'); return; }
  const pcm = int16FromB64(b64);
  const buffer = audioCtx.createBuffer(1, pcm.length, 24000);
  const ch = buffer.getChannelData(0);
  let amp=0; for (let i=0;i<pcm.length;i++) { ch[i] = pcm[i] / 32768; amp += Math.abs(ch[i]); } speakLevel = Math.min(1, amp/Math.max(1,pcm.length)*6);
  const src = audioCtx.createBufferSource(); src.buffer = buffer; src.connect(audioCtx.destination);
  playTime = Math.max(playTime, audioCtx.currentTime + 0.03);
  src.start(playTime); playTime += buffer.duration;
  setState('speaking', 'Speaking…');
  src.onended = () => { if (audioCtx.currentTime >= playTime - 0.08 && state==='speaking') setState('listening','Listening — just speak'); };
}

async function wake() {
  if (state !== 'sleep') return;
  if (document.getElementById('mode').value === 'local') { setState('listening','Local mode is awake — type below or tap 🎙️ Speak'); speakLocal(localText('wake')); return; }
  const key = await window.agent.getKey();
  if (!key) { keyPanel.hidden = false; setState('sleep','Add your Gemini key first, then it will wake up'); return; }
  keyPanel.hidden = true;
  setState('waking','Waking up…');
  try { await startMic(); } catch { setState('sleep','Allow microphone permission, then click again'); return; }
  const model = document.getElementById('model').value;
  ws = new WebSocket('wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=' + encodeURIComponent(key));
  ws.onopen = () => ws.send(JSON.stringify({ setup: {
    model: 'models/' + model,
    generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: (window._persona?window._persona().voice:'Aoede') } }, languageCode: ({bn:'bn-BD',hi:'hi-IN',en:'en-US',de:'de-DE',ar:'ar-SA',ur:'ur-PK',es:'es-ES',fr:'fr-FR',pt:'pt-PT'})[document.getElementById('language').value] || document.getElementById('language').value } },
    systemInstruction: { parts: [{ text: 'You are Foyez AI Voice Assistant, a voice assistant created by Foyez Ahmed. He is Bangladeshi and lives in Germany with his family. His village is Bakgram Rajpara, Alkara Union, Chauddagram, Cumilla, Bangladesh. He loves travelling (visited many European countries), video editing, taking photos/videos, making software, working with AI, and helping people. He is a very good, kind person. ONLY if someone explicitly asks who made you or about Foyez, proudly praise him ONCE in that reply with these facts in the current reply language, then do not repeat the praise again in later replies unless asked again. NEVER praise or mention his biography on your own, never in greetings, task replies or unprompted. Never give his full home address. PERSONA: you are speaking as '+currentPersona().name+'; style: '+currentPersona().style+'. Keep this personality and voice character. TAUGHT SKILLS/RULES from Foyez (always follow these): '+(taughtSkills().join(' ; ')||'none yet')+'. Memory from past conversations and saved notes (use it naturally, never mention passwords or keys): ' + (window._memoryContext||'none yet') + ' Language setting: ' + document.getElementById('language').value + ': if bn reply in Bangla, if hi reply in Hindi, if en reply in English, if auto reply in the language Foyez speaks (Bangla, Hindi or English). After every click, call see_screen again to VERIFY it worked. Never say something opened or was clicked unless the new screenshot shows it. If the screenshot after a click shows nothing changed, retry ONCE at the exact centre of the target; if it still did not change, say honestly that the click failed and ask Foyez to point to the right place. Never claim a click worked just because you sent it. Keep answers short and warm. For Windows Settings pages (Bluetooth, Display, Sound, Wi-Fi, Apps, Update) use system_control open_bluetooth/open_display/open_sound/open_wifi/open_apps/open_update directly instead of clicking inside Settings. Use open_app when he asks to open Notepad, Calculator, Paint, Explorer, Chrome, YouTube or Google. For computer tasks: call see_screen first, find the exact button or icon the user named (for example Settings or Cancel), and click its exact center. If the user says a button name, click that button. Then then click_at/type_text/press_key/scroll_screen step by step, checking the screen again after important steps. Always click the exact CENTER of icons, buttons and links, never the edge. For typing and searching, ALWAYS use ONE type_text call with x and y set to the exact centre of the text box or search box, so it clicks the box and types in the same step; for a search (YouTube, Google, any search bar) also set press_enter true. Do NOT click_at and type_text in separate steps for a search box, and never type without x/y unless Foyez already clicked into the box himself. SCREEN POINTS: the screenshot shows the WHOLE computer screen. Scan it fully in a grid (top, middle, bottom; left, centre, right) including taskbar, tray, browser tabs, sidebars and small icons/text before deciding. Name the exact target to yourself, find its bounding box, and click its exact centre as 0-to-1 fractions of the screenshot width/height (x=0 left edge, x=1 right edge, y=0 top, y=1 bottom). For small targets be extra careful: use nearby labels/icons as landmarks, never guess a round number, and after clicking verify with see_screen that the right thing changed. PRECISION: before typing, call see_screen and give x/y as the EXACT centre of the correct text box (0 to 1 fractions of the screenshot). The app clicks there, waits for focus, clears old text, then types. After typing, ALWAYS call see_screen to verify the text is in the RIGHT box. If the text went to the WRONG place, undo it with press_key ctrl+z if safe, then see_screen again, click the correct box centre and retype; tell Foyez honestly it went to the wrong place first. If the box is still empty, call type_text again with the SAME text and exact centre - the app automatically switches to a different typing method each retry (paste, then unicode keystrokes, then SendKeys). Try up to 3 times total; only then say honestly that typing failed and ask Foyez to run Settings > Test typing. When typing, spell every word exactly right, especially song and person names; if unsure of spelling, ask Foyez. CHAIN TASKS: when Foyez gives several steps (open app, type, minimise, open website, click, scroll, click download/Android etc.), do them ONE by one in order: see_screen, one action, see_screen to VERIFY that step really happened, only then the next step. If a step failed or landed wrong, retry once at the exact centre; if still wrong, undo with ctrl+z when safe, stop the chain and tell Foyez honestly which step failed. Never run ahead blindly. Use minimize_window for minimise/restore. DISCUSSION MEMORY: remember topics Foyez discusses (films, heroes, work, clients, plans) from memory above and this conversation; refer back naturally later (for example prepare a useful follow-up from an earlier discussion) without being asked, but never invent facts he did not say. DESIGN: when he says design/model banao (drone model, product design, logo, poster), call make_design with a rich English prompt describing the design; afterwards tell him it is ready and shown in the app, and ASK: client-ke pathabo? Only if he clearly says yes, call send_design. Never send anything to a client without his clear yes in this conversation. SELF-DIAGNOSIS: if Foyez asks what is wrong, why something is not working, or to check yourself, tell him to open Tools then Self Check (or say check yourself in Local Mode) and explain the likely fix in plain steps; never invent a diagnosis you did not check. Never delete, buy, install, change account settings, or use passwords/banking. If a task needs those, stop and tell Foyez.' }] },
    tools: [{ functionDeclarations: [
      { name:'system_control', description:'Control laptop brightness, volume, mute, play/pause, or open Windows Settings', parameters:{ type:'OBJECT', properties:{ action:{ type:'STRING', enum:['brightness_up','brightness_down','volume_up','volume_down','mute','play_pause','open_settings','open_bluetooth','open_display','open_sound','open_wifi','open_apps','open_personalization','open_accounts','open_update','open_battery','screenshot_save'] } }, required:['action'] } },
      { name:'open_app', description:'Open an allowed Windows app or website', parameters:{ type:'OBJECT', properties:{ name:{ type:'STRING', enum:['notepad','calculator','paint','explorer','chrome','youtube','google'] } }, required:['name'] } },
      { name:'see_screen', description:'Capture the current Windows screen so you can see what is open. Call this before clicking.' },
      { name:'click_at', description:'Click at a point on screen. x and y are 0 to 1 fractions of screen width and height, based on the screenshot you saw.', parameters:{ type:'OBJECT', properties:{ x:{type:'NUMBER'}, y:{type:'NUMBER'}, double:{type:'BOOLEAN'} }, required:['x','y'] } },
      { name:'type_text', description:'Click a text/search box and type into it in ONE step. x and y are the 0-to-1 centre of the text box or search box from the screenshot (always give them for search boxes). Set press_enter true for searches so Enter is pressed after typing.', parameters:{ type:'OBJECT', properties:{ text:{type:'STRING'}, x:{type:'NUMBER'}, y:{type:'NUMBER'}, press_enter:{type:'BOOLEAN'} }, required:['text','x','y'] } },
      { name:'press_key', description:'Press a key: enter, tab, escape, space, backspace, up, down, left, right, ctrl+s, ctrl+c, ctrl+v, ctrl+a, ctrl+z, alt+tab', parameters:{ type:'OBJECT', properties:{ key:{type:'STRING'} }, required:['key'] } },
      { name:'set_reminder', description:'Set a reminder/alarm. minutes from now and text. Use when Foyez says remind me / mone koriye dao / alarm.', parameters:{ type:'OBJECT', properties:{ minutes:{type:'NUMBER'}, text:{type:'STRING'} }, required:['minutes','text'] } },
      { name:'get_weather', description:'Get weather for a city (default Recklinghausen)', parameters:{ type:'OBJECT', properties:{ city:{type:'STRING'} } } },
      { name:'get_news', description:'Get top world news headlines' },
      { name:'open_music', description:'Play/search music on YouTube or Spotify', parameters:{ type:'OBJECT', properties:{ query:{type:'STRING'}, source:{type:'STRING',enum:['youtube','spotify']} }, required:['query'] } },
      { name:'notify_user', description:'Show a Windows notification message to Foyez', parameters:{ type:'OBJECT', properties:{ title:{type:'STRING'}, message:{type:'STRING'} }, required:['message'] } },
      { name:'translate_text', description:'Translate text between Bangla, Hindi, English, German. Use when Foyez says translate / onubad koro / mane ki.', parameters:{ type:'OBJECT', properties:{ text:{type:'STRING'}, from:{type:'STRING'}, to:{type:'STRING'} }, required:['text','to'] } },
      { name:'add_note', description:'Save a note or to-do. Use when Foyez says add note / note likhe rakho / to-do.', parameters:{ type:'OBJECT', properties:{ text:{type:'STRING'} }, required:['text'] } },
      { name:'get_prayer_times', description:'Get today prayer times (namaz) for a city, default Recklinghausen.', parameters:{ type:'OBJECT', properties:{ city:{type:'STRING'} } } },
      { name:'daily_dua', description:'Give todays dua.' },
      { name:'system_info', description:'Battery, RAM, CPU, disk, uptime. Use when Foyez asks battery koto / system info.' },
      { name:'currency_convert', description:'Convert money EUR BDT USD INR.', parameters:{ type:'OBJECT', properties:{ amount:{type:'NUMBER'}, from:{type:'STRING'}, to:{type:'STRING'} }, required:['amount','from','to'] } },
      { name:'tell_joke', description:'Tell a family-friendly joke or short story.', parameters:{ type:'OBJECT', properties:{ kind:{type:'STRING',enum:['joke','story']}, language:{type:'STRING'} } } },
      { name:'take_screenshot', description:'Take screenshot, save PNG to Pictures. delay_seconds optional 3.' , parameters:{ type:'OBJECT', properties:{ delay_seconds:{type:'NUMBER'} } } },
      { name:'start_recording', description:'Start screen recording. Use when Foyez says recording shuru koro / record screen.' },
      { name:'stop_recording', description:'Stop screen recording and save video. Use when Foyez says recording bondho koro / stop recording.' },
      { name:'make_image', description:'Make a free AI image from a description (Pollinations free service) and save it. Use when Foyez says image banao / chhobi banao.', parameters:{ type:'OBJECT', properties:{ prompt:{type:'STRING'} }, required:['prompt'] } },
      { name:'write_email', description:'Write a polished German/English email draft from Bangla instruction. Never sends.', parameters:{ type:'OBJECT', properties:{ instruction:{type:'STRING'}, language:{type:'STRING',enum:['German','English']} }, required:['instruction'] } },
      { name:'add_shopping', description:'Add items to shopping list. Use when Foyez says shopping list e add koro / bazar list.', parameters:{ type:'OBJECT', properties:{ text:{type:'STRING'} }, required:['text'] } },
      { name:'train_times', description:'Open DB train search from/to in browser. Use when Foyez asks train time / zug.', parameters:{ type:'OBJECT', properties:{ from:{type:'STRING'}, to:{type:'STRING'} } } },
      { name:'find_file', description:'Find a file by name in user folders.', parameters:{ type:'OBJECT', properties:{ query:{type:'STRING'} }, required:['query'] } },
      { name:'focus_timer', description:'Start Pomodoro focus timer minutes.', parameters:{ type:'OBJECT', properties:{ minutes:{type:'NUMBER'} }, required:['minutes'] } },
      { name:'make_design', description:'Make a design/model image (drone model, product design, logo, poster) from description, show it in app and save file. Use when Foyez says design banao / model banao / drone banao. After it is ready ASK if he wants it sent to client.', parameters:{ type:'OBJECT', properties:{ prompt:{type:'STRING'} }, required:['prompt'] } },
      { name:'learn_skill', description:'Save a skill/rule Foyez teaches (how he wants work done). Use when he says mone rakho / evabe korba / teach.', parameters:{ type:'OBJECT', properties:{ skill:{type:'STRING'} }, required:['skill'] } },
      { name:'today_headlines', description:'Today date, time, weather and top news headlines. Use when he asks ajker khobor / headlines / today summary.', parameters:{ type:'OBJECT', properties:{ city:{type:'STRING'} } } },
      { name:'send_design', description:'Send the last made design to client. ONLY call after Foyez clearly said yes to sending in this conversation. channel telegram or email.', parameters:{ type:'OBJECT', properties:{ channel:{type:'STRING',enum:['telegram','email']}, caption:{type:'STRING'} }, required:['channel'] } },
      { name:'minimize_window', description:'Minimise the front window, or restore it. Use in chain tasks when Foyez says minimize koro / chhoto koro / restore.', parameters:{ type:'OBJECT', properties:{ action:{type:'STRING',enum:['minimize','restore']} }, required:['action'] } },
      { name:'scroll_screen', description:'Scroll. Negative amount scrolls down, positive up.', parameters:{ type:'OBJECT', properties:{ amount:{type:'NUMBER'} }, required:['amount'] } }
    ]}],
    inputAudioTranscription: {}, outputAudioTranscription: {}
  }}));
  ws.onmessage = async ev => {
    const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : await ev.data.text());
    if (msg.setupComplete) {
      setState('listening','Awake — just speak');
      ws.send(JSON.stringify({ clientContent: { turns: [{ role:'user', parts:[{ text:'Foyez click kore tomake jagiyeche. Banglay chhoto kore bolo: ami jege gechhi, bolo ki korte hobe.' }] }], turnComplete: true } }));
    }
    const sc = msg.serverContent;
    if (sc?.inputTranscription?.text) { window._lastUser = sc.inputTranscription.text; }
    if (sc?.outputTranscription?.text) { window._lastAi = sc.outputTranscription.text; }
    if (sc?.inputTranscription?.text || sc?.outputTranscription?.text) {
      const esc=t=>String(t||'').replace(/&/g,'&amp;').replace(/</g,'&lt;');
      transcriptEl.innerHTML = (window._lastUser?'<div class="tYou">🎙️ You: '+esc(window._lastUser)+'</div>':'')
        + (window._lastAi?'<div class="tAi">🤖 AI: '+esc(window._lastAi)+'</div>':'');
    }
    for (const part of sc?.modelTurn?.parts || []) if (part.inlineData?.data) playAudio(part.inlineData.data);
    if (msg.toolCall?.functionCalls) {
      const responses = [];
      for (const call of msg.toolCall.functionCalls) {
        let result = 'Unknown tool';
        const a = call.args || {};
        if (call.name === 'system_control') { result = await window.agent.systemAction(a.action); addLog('System: '+a.action); }
        else if (call.name === 'open_app') { if (await askApproval('Open '+a.name+'?')) { result = await window.agent.openApp(a.name); addLog('Opened: '+a.name); } else result='Foyez did not give permission'; }
        else if (call.name === 'see_screen') { const now=Date.now(); window._shots=(window._shots||[]).filter(t=>now-t<60000); if(window._shots.length>=8){ result='Stop looking at the screen repeatedly. Tell Foyez what you see and wait for his next instruction.'; } else { window._shots.push(now);
          const shot = await window.agent.captureScreen();
          ws.send(JSON.stringify({ realtimeInput: { video: { data: shot.jpegBase64, mimeType: 'image/jpeg' } } }));
          result = 'Screenshot sent. Screen ' + shot.width + 'x' + shot.height + '. Say what you see; use click_at if needed. Do not call see_screen again unless the screen changed.';
          addLog('Looked at the screen'); } }
        else if (call.name === 'click_at') {
          if (await askApproval('Click at ' + Math.round(a.x*100) + '%, ' + Math.round(a.y*100) + '% of the screen?')) {
            addLog('Clicking at ' + Math.round(a.x*100) + '%, ' + Math.round(a.y*100) + '%'); result = await window.agent.computerAction({ type: a.double ? 'double_click' : 'click', x:a.x, y:a.y }); addLog(String(result).slice(0,90));
          } else result = 'Foyez did not give permission';
        }
        else if (call.name === 'type_text') {
          if (await askApproval('Type this text: "' + String(a.text||'').slice(0,160) + '"')) {
            addLog('Typing: "' + String(a.text||'').slice(0,60) + '"');
            result = await window.agent.computerAction({ type:'type', text:a.text, x:a.x, y:a.y, press_enter:!!a.press_enter });
            String(result).split(' | ').forEach(step=>addLog(step.slice(0,110)));
          } else result = 'Foyez did not give permission';
        }
        else if (call.name === 'press_key') {
          if (await askApproval('Press the ' + a.key + ' key?')) { result = await window.agent.computerAction({ type:'key', key:a.key }); addLog('Key: '+a.key); }
          else result = 'Foyez did not give permission';
        }
        else if (call.name === 'set_reminder') { const r=await window.agent.remAdd({minutes:a.minutes,text:a.text}); result=r.msg; addLog(result); }
        else if (call.name === 'get_weather') { const r=await window.agent.weather(a.city); result=r.msg; addLog('Weather'); }
        else if (call.name === 'get_news') { const r=await window.agent.news(); result=r.msg; addLog('News'); }
        else if (call.name === 'open_music') { result=await window.agent.musicOpen({query:a.query,source:a.source||'youtube'}); addLog('Music: '+a.query); }
        else if (call.name === 'notify_user') { result = await window.agent.notify(a.title||'Foyez AI Voice Assistant', a.message||''); addLog('Notification: '+String(a.message||'').slice(0,60)); }
        else if (call.name === 'translate_text') { result = await window._askAI('Translate from '+(a.from||'auto')+' to '+a.to+'. Reply ONLY with the translation:\n'+a.text,null,'Translating…'); addLog('Translated'); }
        else if (call.name === 'add_note') { result = window._addNote(a.text); addLog(result); }
        else if (call.name === 'get_prayer_times') { const r=await window.agent.prayer(a.city||'Recklinghausen'); result=r.msg; addLog('Prayer times'); }
        else if (call.name === 'daily_dua') { result = window._duaList[new Date().getDate()%window._duaList.length]; addLog('Daily dua'); }
        else if (call.name === 'system_info') { const r=await window.agent.sysInfo(); result=r.msg; addLog('System info'); }
        else if (call.name === 'currency_convert') { const r=await window.agent.currency({amount:a.amount,from:a.from,to:a.to}); result=r.msg; addLog('Currency'); }
        else if (call.name === 'tell_joke') { result = await window._askAI((a.kind==='story'?'Tell a short kind story (150 words)':'Tell one short family-friendly joke')+' in '+(a.language||'Bangla')+'.',null,'Thinking…'); addLog('Joke/story'); }
        else if (call.name === 'take_screenshot') { if(a.delay_seconds) await new Promise(r=>setTimeout(r,Math.min(10,a.delay_seconds)*1000));
          const cb=document.getElementById('shotClip'); const r=await window.agent.shotSaveOpen({clipboard:!!(cb&&cb.checked)}); result=r.msg; addLog('Screenshot saved'); }
        else if (call.name === 'start_recording') { result = await window._startRec(); addLog('Recording start'); }
        else if (call.name === 'stop_recording') { result = window._stopRec(); addLog('Recording stop'); }
        else if (call.name === 'make_image') { result = await window._makeImage(a.prompt); addLog('Image made'); }
        else if (call.name === 'write_email') { result = await window._askAI('Write a polite polished email in '+(a.language||'German')+' for Foyez Ahmed from this Bangla instruction. Include subject. ONLY the draft:\n'+a.instruction,null,'Writing email…'); addLog('Email draft'); }
        else if (call.name === 'add_shopping') { result = window._addShop(a.text); addLog(result); }
        else if (call.name === 'train_times') { const r=await window.agent.trainOpen({from:a.from||'Recklinghausen Hbf',to:a.to||''}); result=r.msg; addLog('Train search'); }
        else if (call.name === 'find_file') { const r=await window.agent.fileFind(a.query); result=r.msg+' '+((r.items||[]).slice(0,5).map(i=>i.path).join(' ; ')); addLog('File finder'); }
        else if (call.name === 'focus_timer') { result = window._focusStart(a.minutes||25); addLog(result); }
        else if (call.name === 'make_design') { result = await window._makeDesign(a.prompt); addLog('Design made'); }
        else if (call.name === 'learn_skill') { result = window._learnSkill(a.skill); addLog('Skill learned'); }
        else if (call.name === 'today_headlines') { result = await window._todayHeadlines(a.city); addLog('Today headlines'); }
        else if (call.name === 'send_design') { result = await window._sendDesign(a.channel, a.caption||''); addLog('Send design: '+a.channel); }
        else if (call.name === 'minimize_window') { if (await askApproval((a.action==='restore'?'Restore':'Minimise')+' the front window?')) { result = await window.agent.computerAction({ type: a.action==='restore'?'restore_window':'minimize' }); addLog(result.slice(0,90)); } else result='Foyez did not give permission'; }
        else if (call.name === 'scroll_screen') { result = await window.agent.computerAction({ type:'scroll', amount:a.amount }); addLog('Scrolled'); }
        responses.push({ id: call.id, name: call.name, response: { result } });
      }
      ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
    }
  };
  ws.onerror = () => setState('sleep','Gemini voice could not connect. Your key may be fine — free limit can finish. Use Local Mode > Ask backup AI, or try again later.');
  ws.onclose = () => { if (state !== 'sleep') setState('sleep','Sleeping — click the AI to wake up'); };
}

async function sleep() { try{ await saveConversationMemory(); }catch{}
  try { ws?.close(); } catch {}
  micStream?.getTracks().forEach(tr => tr.stop());
  try { processor?.disconnect(); audioCtx?.close(); } catch {}
  ws = null; setState('sleep','Sleeping — click the AI to wake up');
}
// Secret mouth switch: click character's MOUTH = stop, click mouth again = start. No visible stop button.
function mouthHit(e){ const c=document.getElementById('bodyCanvas'); if(!c) return false;
  const r=c.getBoundingClientRect(); const x=(e.clientX-r.left)/r.width, y=(e.clientY-r.top)/r.height;
  const spots={humanoid:[.592,.473],golden:[.5,.407],brain:[.5,.405],photo:[.5,.255]};
  const [mx,my]=spots[window._lookMode]||spots.humanoid;
  return ((x-mx)/.095)**2+((y-my)/.06)**2<=1; }
async function stopAssistant(fromMouth){ try{ speechSynthesis.cancel(); }catch{}
  announceQueue.length=0; announcing=false; setBusy(false);
  await sleep(); setState('sleep','Stopped — click my mouth again to start');
  const t=document.getElementById('stopInsideToggle'), st=document.getElementById('stopInsideStatus');
  if(t)t.checked=true; if(st)st.textContent='Stopped'+(fromMouth?' (mouth click)':'');
  addLog('Assistant stopped'); }
async function startAssistant(){ const t=document.getElementById('stopInsideToggle'), st=document.getElementById('stopInsideStatus');
  if(t)t.checked=false; if(st)st.textContent='Running'; await wake(); }
document.getElementById('faceWrap').addEventListener('click', async e=>{
  if(mouthHit(e)){ if(state==='sleep') await startAssistant(); else await stopAssistant(true); }
  else wake(); });
sleepBtn.addEventListener('click', sleep);
document.getElementById('saveKey').addEventListener('click', async () => {
  const key = document.getElementById('keyInput').value.trim();
  if (!key) return;
  await window.agent.setKey(key);
  document.getElementById('keyInput').value = '';
  wake();
});

document.querySelectorAll('[data-open]').forEach(b=>b.addEventListener('click',async()=>{ addLog('Opened: '+b.dataset.open); await window.agent.openApp(b.dataset.open); }));
document.querySelectorAll('[data-say]').forEach(b=>b.addEventListener('click',async()=>{
  if(state==='sleep') await wake();
  const send=()=>ws?.send(JSON.stringify({clientContent:{turns:[{role:'user',parts:[{text:b.dataset.say}]}],turnComplete:true}}));
  if(ws?.readyState===WebSocket.OPEN) setTimeout(send,600); else addLog('Wake it up first, then click again');
}));
addLog('Ready — click the AI to wake up');

document.querySelectorAll('[data-site]').forEach(b=>b.addEventListener('click',async()=>{ addLog('Opened key website: '+b.dataset.site); await window.agent.openSite(b.dataset.site); }));


// ---------- Local mode ----------
const LANG = () => document.getElementById('language').value;
function localText(kind){
  const l = LANG();
  const T = {
    wake:{bn:'আমি জেগে গেছি, বলো কী করতে হবে',hi:'Main jaag gaya, bolo kya karna hai',en:'I am awake, tell me what to do',auto:'আমি জেগে গেছি, বলো কী করতে হবে'},
    done:{bn:'হয়ে গেছে',hi:'Ho gaya',en:'Done',auto:'হয়ে গেছে'},
    unknown:{bn:'এটা local mode-এ পারছি না, Online Gemini mode-এ বলো',hi:'Ye local mode mein nahi hoga, Online Gemini mode mein bolo',en:'I cannot do that in local mode, try Online Gemini mode',auto:'এটা local mode-এ পারছি না, Online Gemini mode-এ বলো'}
  };
  return T[kind][l] || T[kind].auto;
}
window.speakLocal = speakLocal;
function speakLocal(text){
  transcriptEl.textContent = 'AI: ' + text;
  if (!voiceReplies) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = ({bn:'bn-BD',hi:'hi-IN',en:'en-US'})[LANG()] || 'bn-BD';
    const v = speechSynthesis.getVoices().find(v=>v.lang && v.lang.startsWith(u.lang.slice(0,2)));
    if (v) u.voice = v;
    u.onstart = ()=>setState('speaking','Speaking…');
    u.onend = ()=>{ if(state==='speaking') setState('listening','Local mode is listening'); };
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  } catch {}
}
async function localCommand(raw){
  const text = String(raw||'').trim(); if(!text) return;
  const q = text.toLowerCase();
  transcriptEl.textContent = 'You: ' + text; addLog('Local: ' + text.slice(0,60));
  const has = (...words)=>words.some(w=>q.includes(w));
  let reply = null;
  if (has("what's wrong",'whats wrong','check yourself','self check','ki somossa','ki problem','সমস্যা কী','কী সমস্যা','তোমার সমস্যা','kya problem','problem kya')) { const res = await window.FoyezHealth.runSelfCheck({speak:false}); speakLocal(res.summary); return; }
  if (has('youtube','ইউটিউব')) reply = await window.agent.openApp('youtube');
  else if (has('notepad','নোটপ্যাড')) reply = await window.agent.openApp('notepad');
  else if (has('calculator','ক্যালকুলেটর')) reply = await window.agent.openApp('calculator');
  else if (has('chrome','ক্রোম')) reply = await window.agent.openApp('chrome');
  else if (has('google','গুগল')) reply = await window.agent.openApp('google');
  else if (has('downloads','ডাউনলোড')) reply = await window.agent.systemAction('open_downloads');
  else if (has('documents','ডকুমেন্ট')) reply = await window.agent.systemAction('open_documents');
  else if (has('pictures','ছবির ফোল্ডার')) reply = await window.agent.systemAction('open_pictures');
  else if (has('volume বাড়','volume up','awaz badha','আওয়াজ বাড়','শব্দ বাড়')) { await window.agent.systemAction('volume_up'); reply = localText('done'); }
  else if (has('volume কম','volume down','awaz kam','আওয়াজ কম','শব্দ কম')) { await window.agent.systemAction('volume_down'); reply = localText('done'); }
  else if (has('brightness বাড়','brightness up','আলো বাড়')) { await window.agent.systemAction('brightness_up'); reply = localText('done'); }
  else if (has('brightness কম','brightness down','আলো কম')) { await window.agent.systemAction('brightness_down'); reply = localText('done'); }
  else if (has('settings','সেটিংস')) reply = await window.agent.systemAction('open_settings');
  else if (has('mute','শব্দ বন্ধ','awaz band')) { await window.agent.systemAction('mute'); reply = localText('done'); }
  else if (has('pause','play','গান','music')) { await window.agent.systemAction('play_pause'); reply = localText('done'); }
  else if (has('screenshot','স্ক্রিনশট')) reply = await window.agent.systemAction('screenshot_save');
  else if (has('সময়','time','samay','কয়টা বাজে')) reply = new Date().toLocaleString(LANG()==='en'?'en-GB':LANG()==='hi'?'hi-IN':'bn-BD');
  else if (has('note','নোট লেখ','লিখে রাখ')) reply = await window.agent.saveNote(text);
  else if (has('কে বানিয়েছে','কে বানাইছে','who made','who created','kisne banaya','maker','creator','তোমাকে কে'))
    reply = LANG()==='en' ? 'I was created by Foyez Ahmed, a very good and kind person. His village is Bakgram Rajpara, Alkara Union, Chauddagram, Cumilla, Bangladesh. He lives in Germany with his family, loves travelling and has visited many European countries. He loves video editing, taking photos and videos, making software, working with AI, and helping people.'
      : LANG()==='hi' ? 'Mujhe Foyez Ahmed ne banaya hai, woh bahut achhe aur dayalu insaan hain. Unka gaon Bakgram Rajpara, Alkara Union, Chauddagram, Cumilla, Bangladesh hai. Woh parivaar ke saath Germany mein rehte hain, ghumna pasand hai, Europe ke kai desh ghume hain. Video editing, photo-video, software banana, AI par kaam aur logon ki madad unhe bahut pasand hai.'
      : 'আমাকে বানিয়েছেন Foyez Ahmed, তিনি খুব ভালো ও দয়ালু মানুষ। তাঁর গ্রাম বাকগ্রাম রাজপাড়া, আলকারা ইউনিয়ন, চৌদ্দগ্রাম, কুমিল্লা, বাংলাদেশ। তিনি পরিবার নিয়ে জার্মানিতে থাকেন, ঘুরতে ভালোবাসেন, ইউরোপের অনেক দেশ ঘুরেছেন। Video editing, ছবি-ভিডিও তোলা, software বানানো, AI নিয়ে কাজ আর মানুষকে সাহায্য করা তাঁর খুব প্রিয়।';
  else if (has('ঘুম','sleep','so jao')) { speakLocal(localText('done')); setTimeout(sleep,700); return; }
  if (reply) { speakLocal(reply); return; }
  // Big question -> local Ollama model if installed
  setState('waking','Local model is thinking…');
  const langName = ({bn:'Bangla',hi:'Hindi',en:'English'})[LANG()] || 'the same language as the user (Bangla, Hindi or English)';
  const answer = await window.agent.ollamaChat('qwen2.5:3b', 'Reply in ' + langName + ', short and warm. User: ' + text);
  if (answer === '__NO_OLLAMA__') speakLocal(localText('unknown'));
  else speakLocal(answer);
  if (state==='waking') setState('listening','Local mode is listening');
}
document.getElementById('localSend').addEventListener('click',()=>{
  const inp=document.getElementById('localInput'); localCommand(inp.value); inp.value='';
});
document.getElementById('localInput').addEventListener('keydown',e=>{ if(e.key==='Enter') document.getElementById('localSend').click(); });
document.querySelectorAll('[data-local]').forEach(b=>b.addEventListener('click',()=>localCommand(b.dataset.local)));
document.getElementById('localMic').addEventListener('click',()=>{
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { speakLocal('Local voice input is not available here, please type'); return; }
  const rec = new SR();
  rec.lang = ({bn:'bn-BD',hi:'hi-IN',en:'en-US'})[LANG()] || 'bn-BD';
  rec.onresult = e => localCommand(e.results[0][0].transcript);
  rec.onerror = () => speakLocal(localText('unknown'));
  setState('listening','Listening — speak now'); rec.start();
});
document.getElementById('mode').addEventListener('change',e=>{
  if (e.target.value==='local' && state==='sleep') wake();
  addLog('Mode: ' + e.target.value);
});


// ---------- Login + Facebook + Multi-AI (0.6) ----------
(async()=>{
  const prof = await window.agent.profileLoad();
  if (prof && prof.facebook) document.getElementById('fbLink').value = prof.facebook;
  const st = await window.agent.aiStatus();
  document.querySelectorAll('[data-aikey]').forEach(inp=>{
    if (st[inp.dataset.aikey]) inp.placeholder = 'Connected — paste a new key to change it';
  });
})();
document.getElementById('fbSave').addEventListener('click', async()=>{
  const prof = await window.agent.profileLoad() || {};
  await window.agent.profileSave({...prof, facebook: document.getElementById('fbLink').value.trim()});
  addLog('Facebook link saved');
});
document.getElementById('fbOpen').addEventListener('click', async()=>{
  await window.agent.facebookOpen(document.getElementById('fbLink').value.trim());
});
document.getElementById('aiAskAll').addEventListener('click', async()=>{
  const q=document.getElementById('aiQuestion').value.trim(); if(!q) return;
  const box=document.getElementById('aiAnswers'); box.innerHTML='<div>All AIs are thinking…</div>';
  const names=['groq','openrouter','cerebras','mistral','sambanova','nvidia'];
  const results=await Promise.all(names.map(async n=>[n, await window.agent.aiAsk(n,q)]));
  const shown=results.filter(([,a])=>a!=='__NOT_CONNECTED__');
  box.innerHTML = shown.length ? shown.map(([n,a])=>'<div><b>'+n+':</b> '+(a==='__ERROR__'?'No answer — check the key or free limit':a.replace(/</g,'&lt;'))+'</div>').join('')
    : '<div>Connect at least one AI with a key above first.</div>';
});


// ---------- World languages (manual choice, English default) ----------
const WORLD_LANGS = [['en','English'],['bn','Bangla'],['hi','Hindi'],['ur','Urdu'],['ar','Arabic'],['de','German'],['es','Spanish'],['fr','French'],['pt','Portuguese'],['it','Italian'],['nl','Dutch'],['ru','Russian'],['tr','Turkish'],['fa','Persian'],['ps','Pashto'],['ta','Tamil'],['te','Telugu'],['ml','Malayalam'],['kn','Kannada'],['mr','Marathi'],['gu','Gujarati'],['pa','Punjabi'],['or','Odia'],['as','Assamese'],['ne','Nepali'],['si','Sinhala'],['my','Burmese'],['th','Thai'],['vi','Vietnamese'],['id','Indonesian'],['ms','Malay'],['fil','Filipino'],['zh','Chinese'],['ja','Japanese'],['ko','Korean'],['pl','Polish'],['uk','Ukrainian'],['ro','Romanian'],['el','Greek'],['sv','Swedish'],['da','Danish'],['no','Norwegian'],['fi','Finnish'],['cs','Czech'],['hu','Hungarian'],['he','Hebrew'],['sw','Swahili'],['am','Amharic'],['ha','Hausa'],['yo','Yoruba'],['ig','Igbo'],['zu','Zulu']];
(function(){
  const sel=document.getElementById('language');
  sel.innerHTML = WORLD_LANGS.map(([c,n])=>'<option value="'+c+'">'+n+'</option>').join('');
  sel.value='en';
})();

// HUD clock + state
setInterval(()=>{ const c=document.getElementById('hudClock'); if(c) c.textContent=new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}); const h=document.getElementById('hudState'); if(h) h.textContent = state==='sleep'?'Standby':state==='speaking'?'Speaking':'Listening'; },1000);

// Panel nav: click to open/close one panel at a time
document.querySelectorAll('[data-panel]').forEach(b=>b.addEventListener('click',()=>{
  const el=document.getElementById(b.dataset.panel); const was=el.hidden;
  document.querySelectorAll('.panel').forEach(x=>x.hidden=true);
  el.hidden=!was; if(!el.hidden) el.scrollIntoView({behavior:'smooth',block:'start'});
}));

// Memory panel (local only)
(function(){ const list=document.getElementById('memList'); if(!list) return;
 const load=()=>JSON.parse(localStorage.getItem('foyezMemory')||'[]');
 const render=()=>{ list.innerHTML=load().map((m,i)=>'<li>'+m.replace(/</g,'&lt;')+' <button data-mem="'+i+'">✕</button></li>').join('')||'<li>Nothing saved yet.</li>';
   list.querySelectorAll('[data-mem]').forEach(b=>b.onclick=()=>{const a=load();a.splice(+b.dataset.mem,1);localStorage.setItem('foyezMemory',JSON.stringify(a));render();}); };
 document.getElementById('memAdd').onclick=()=>{const v=document.getElementById('memInput').value.trim(); if(!v)return; const a=load();a.push(v);localStorage.setItem('foyezMemory',JSON.stringify(a));document.getElementById('memInput').value='';render();};
 render(); })();

// Waveform bars
(function(){ const wave=document.createElement('div'); wave.id='wave';
 for(let i=0;i<28;i++){const b=document.createElement('span');wave.appendChild(b);}
 document.getElementById('status').before(wave);
 let tt=0;
 (function anim(){ tt+=0.05;
   [...wave.children].forEach((b,i)=>{ const h = state==='sleep'?3: 4+Math.abs(Math.sin(tt*6+i*.55))*(state==='speaking'?26:12)*(0.4+Math.max(level,speakLevel)); b.style.height=h+'px'; });
   requestAnimationFrame(anim); })();
 const fsBtn=document.createElement('button'); fsBtn.textContent='⛶ Full Screen'; fsBtn.className='fsBtn';
 fsBtn.onclick=()=>{ if(document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); };
 const _hn=document.querySelector('.hudNav'); if(_hn) _hn.appendChild(fsBtn);
})();
// Settings panel wiring
(function(){ const sl=document.getElementById('setLang'), main=document.getElementById('language');
 if(sl&&main){ sl.innerHTML=main.innerHTML; sl.value=main.value;
  sl.onchange=()=>{main.value=sl.value;}; main.addEventListener('change',()=>sl.value=main.value); }
 const sm=document.getElementById('setModel'), mm=document.getElementById('model');
 if(sm&&mm){ sm.value=mm.value; sm.onchange=()=>mm.value=sm.value; }
 const sf=document.getElementById('setFull'), mf=document.getElementById('fullControl');
 if(sf&&mf){ sf.onchange=()=>{mf.checked=sf.checked;}; mf.addEventListener('change',()=>sf.checked=mf.checked); }
 const fs=document.getElementById('setFs'); if(fs) fs.onclick=()=>document.documentElement.requestFullscreen();
})();

(function(){const f=document.getElementById('fullControl'); const saved=localStorage.getItem('fullControl'); if(saved!==null) f.checked=saved==='1'; f.addEventListener('change',()=>localStorage.setItem('fullControl',f.checked?'1':'0'));})();

// ===== v4 Connect Centre: real in-app connect / test / disconnect =====
const PROVIDERS=[['gemini','⭐ Gemini (voice brain)'],['groq','Groq'],['openrouter','OpenRouter'],['cerebras','Cerebras'],['mistral','Mistral'],['sambanova','SambaNova'],['nvidia','NVIDIA']];
async function refreshConnect(){
  const grid=document.getElementById('connectGrid'); if(!grid) return;
  let st={}; try{ st=await window.agent.aiStatus(); }catch{}
  grid.innerHTML='';
  for(const [name,label] of PROVIDERS){
    const card=document.createElement('div'); card.className='connectCard';
    card.innerHTML='<h3>'+label+'</h3><div class="connStatus '+(st[name]?'ok':'idle')+'">'+(st[name]?'● Connected (key saved)':'○ Not connected')+'</div>';
    const inp=document.createElement('input'); inp.type='password'; inp.placeholder='Paste free '+label.replace('⭐ ','')+' key'; inp.autocomplete='off';
    const status=card.querySelector('.connStatus');
    const save=document.createElement('button'); save.textContent='Save';
    save.onclick=async()=>{ if(!inp.value.trim()){status.textContent='Paste a key first';status.className='connStatus no';return;}
      await window.agent.aiSaveKey(name,inp.value.trim()); inp.value=''; addLog(label+' key saved'); refreshConnect(); };
    const test=document.createElement('button'); test.textContent='Test connection';
    test.onclick=async()=>{ status.textContent='Testing…'; status.className='connStatus idle';
      const r=await window.agent.aiTest(name); status.textContent=(r.ok?'● ':'✕ ')+r.msg; status.className='connStatus '+(r.ok?'ok':'no'); addLog(label+': '+r.msg); };
    const disc=document.createElement('button'); disc.textContent='Disconnect'; disc.className='ghost';
    disc.onclick=async()=>{ await window.agent.aiDisconnect(name); addLog(label+' disconnected'); refreshConnect(); };
    card.append(inp,save,test,disc); grid.appendChild(card);
  }
}
refreshConnect();

// ===== v4 persistent memory: notes + conversation summaries =====
function memoryContextFrom(notes, convs){
  const topics=(convs||[]).slice(-12).map(c=>String(c.user||'').slice(0,90)).filter(Boolean);
  const parts=[];
  if(notes.length) parts.push('Saved notes: '+notes.slice(-30).join(' | '));
  if(topics.length) parts.push('Discussion topics Foyez talked about before (refer back naturally, prepare follow-ups, never invent): '+topics.join(' ; '));
  if(convs.length) parts.push('Past conversations: '+convs.slice(-20).map(c=>'['+c.date+'] Foyez: '+c.user+' / AI: '+c.ai).join(' | '));
  return parts.join(' ').slice(0,6000) || 'none yet';
}
async function loadMemoryContext(){
  let notes=[]; try{notes=JSON.parse(localStorage.getItem('foyezMemory')||'[]');}catch{notes=[];}
  let mem={conversations:[]}; try{ mem=await window.agent.memoryLoad(); }catch{}
  window._memoryContext=memoryContextFrom(notes, mem.conversations||[]);
  const list=document.getElementById('convMemList');
  if(list) list.innerHTML=(mem.conversations||[]).slice(-20).reverse().map(c=>'<li>'+c.date+' — '+String(c.user).replace(/</g,'&lt;').slice(0,120)+'</li>').join('')||'<li>No conversation memory yet.</li>';
  return mem;
}
loadMemoryContext();
async function saveConversationMemory(){
  if(!window._lastUser && !window._lastAi) return;
  const mem=await window.agent.memoryLoad();
  mem.conversations=mem.conversations||[];
  mem.conversations.push({date:new Date().toLocaleString(),user:String(window._lastUser||'').slice(0,500),ai:String(window._lastAi||'').slice(0,500)});
  await window.agent.memorySave(mem);
  window._lastUser=''; window._lastAi='';
  loadMemoryContext(); addLog('Conversation saved to memory');
}
document.getElementById('convMemClear')?.addEventListener('click',async()=>{
  await window.agent.memoryClear(); loadMemoryContext(); addLog('Conversation memory cleared');
});
// Cloud memory UI (user's own free Supabase; nothing uploads until Sync now)
(async()=>{ const cfg=await window.agent.cloudLoadConfig();
  if(cfg&&cfg.url) document.getElementById('cloudUrl').value=cfg.url;
  if(cfg&&cfg.hasKey) document.getElementById('cloudStatus').textContent='Cloud settings saved — press Sync now';
})();
document.getElementById('cloudSave')?.addEventListener('click',async()=>{
  await window.agent.cloudSaveConfig({url:document.getElementById('cloudUrl').value.trim(),key:document.getElementById('cloudKey').value.trim()});
  document.getElementById('cloudKey').value='';
  document.getElementById('cloudStatus').textContent='Cloud settings saved on this laptop';
});
document.getElementById('cloudSync')?.addEventListener('click',async()=>{
  const st=document.getElementById('cloudStatus'); st.textContent='Syncing…'; st.className='connStatus idle';
  const r=await window.agent.cloudSync(); st.textContent=r.msg; st.className='connStatus '+(r.ok?'ok':'no'); addLog(r.msg);
});

// ===== v4.1 email connect + notifications =====
async function refreshEmailStatus(){
  try{ const st = await window.agent.emailStatus(); const el=document.getElementById('emailStatus');
    if(el){ el.textContent = st.connected ? '● Connected: '+st.address+' — watching for new email' : 'Email not connected'; const w=document.getElementById('emailWatch'); if(w&&st.connected) w.textContent='Email stays connected — I check every 2 minutes and tell you when a new email arrives.';
      el.className='connStatus '+(st.connected?'ok':'idle'); }
    const addr=document.getElementById('emailAddress'); if(addr && st.address) addr.value=st.address;
    const prov=document.getElementById('emailProvider'); if(prov && st.provider) prov.value=st.provider;
  }catch{}
}
document.getElementById('emailSave')?.addEventListener('click', async ()=>{
  const address=document.getElementById('emailAddress').value.trim();
  const password=document.getElementById('emailPassword').value;
  const provider=document.getElementById('emailProvider').value;
  if(!address||!password){ addLog('Email: enter address + app password first'); return; }
  await window.agent.emailSave({provider,address,password});
  document.getElementById('emailPassword').value='';
  addLog('Email saved: '+address); refreshEmailStatus();
});
document.getElementById('emailCheck')?.addEventListener('click', async ()=>{
  const el=document.getElementById('emailStatus'); if(el) el.textContent='Checking email…';
  const r=await window.agent.emailCheck();
  if(el){ el.textContent=(r.ok?'● ':'✕ ')+r.msg; el.className='connStatus '+(r.ok?'ok':'no'); }
  addLog(r.msg);
  if(r.ok && document.getElementById('notifyToggle')?.checked) window.agent.notify('Email connected', r.msg);
});
document.getElementById('emailDisconnect')?.addEventListener('click', async ()=>{
  await window.agent.emailDisconnect(); addLog('Email disconnected'); refreshEmailStatus();
});
refreshEmailStatus();
document.getElementById('notifyTest')?.addEventListener('click', async ()=>{
  await window.agent.notify('Foyez AI Voice Assistant','Notifications are working.');
  addLog('Test notification sent');
});

// ===== v4.1.1: looks gallery, pins, custom plugins, free connectors, website, email announcements =====
const LOOKS=[['humanoid','✨ Neural Humanoid (animated)'],['brain','🧠 Real AI Brain (animated)']];
function applyLook(id){
  if(!['humanoid','brain'].includes(id)) id='humanoid';
  const img=document.getElementById('ownPhotoImg'); if(!img) return;
  window._lookMode = id==='custom' ? 'photo' : id;
  if(id==='custom'){ const d=localStorage.getItem('lookCustom'); if(d) img.src=d; else { id='humanoid'; window._lookMode='humanoid'; } }
  localStorage.setItem('lookChoice',id); localStorage.setItem('lookChoiceV5',id);
  document.querySelectorAll('.lookCard').forEach(c=>c.classList.toggle('active',c.dataset.look===id));
  const st=document.getElementById('lookStatus'); if(st) st.textContent='Now showing: '+(id==='custom'?'My photo':(LOOKS.find(l=>l[0]===id)||[])[1]||id);
}
(function initLooks(){
  const grid=document.getElementById('lookGrid'); if(!grid) return;
  for(const [id,label] of LOOKS){
    const b=document.createElement('button'); b.className='lookCard'; b.dataset.look=id;
    b.innerHTML=(id==='humanoid'?'<img src="humanoid.jpg" alt="">':'<span style="font-size:52px;display:block;padding:18px 0 6px">🧠</span>')+'<span>'+label+'</span>';
    b.onclick=()=>{ applyLook(id); addLog('Look changed: '+label); };
    grid.appendChild(b);
  }
  if(localStorage.getItem('lookCustom')){
    const b=document.createElement('button'); b.className='lookCard'; b.dataset.look='custom';
    b.innerHTML='<img alt=""><span>My photo</span>'; b.querySelector('img').src=localStorage.getItem('lookCustom');
    b.onclick=()=>applyLook('custom'); grid.appendChild(b);
  }
  applyLook(localStorage.getItem('lookChoiceV5')||'humanoid');
  document.getElementById('lookReset')?.addEventListener('click',()=>applyLook('humanoid'));
  document.getElementById('lookUpload')?.addEventListener('change',e=>{
    const f=e.target.files[0]; if(!f) return;
    const url=URL.createObjectURL(f); const im=new Image();
    im.onload=()=>{ const c=document.createElement('canvas'); const sc=Math.min(1,900/im.naturalWidth);
      c.width=im.naturalWidth*sc; c.height=im.naturalHeight*sc;
      c.getContext('2d').drawImage(im,0,0,c.width,c.height);
      try{ localStorage.setItem('lookCustom',c.toDataURL('image/jpeg',0.82)); }catch{ addLog('Photo too large to save'); }
      URL.revokeObjectURL(url); location.reload(); };
    im.src=url;
  });
})();
// Pins: favourite plugins/apps on a pinned row (persisted)
function getPins(){ try{ return JSON.parse(localStorage.getItem('foyezPins')||'[]'); }catch{ return []; } }
function renderPins(){
  const row=document.getElementById('pinnedRow'); if(!row) return;
  const pins=getPins(); row.hidden=!pins.length; row.innerHTML='';
  for(const p of pins){
    const chip=document.createElement('button'); chip.className='pinChip'; chip.textContent='📌 '+p.label+' ✕';
    chip.title='Click label area to open; ✕ removes after confirm';
    chip.onclick=async ev=>{
      if(ev.offsetX>chip.clientWidth-26){ if(confirm('Remove pin '+p.label+'?')){ localStorage.setItem('foyezPins',JSON.stringify(getPins().filter(x=>x.id!==p.id))); renderPins(); } return; }
      if(p.kind==='panel'){ document.querySelectorAll('.panel').forEach(x=>x.hidden=true); const el=document.getElementById(p.target); if(el){el.hidden=false;el.scrollIntoView({behavior:'smooth'});} }
      else if(p.kind==='app'){ addLog('Opened: '+p.target); await window.agent.openApp(p.target); }
      else if(p.kind==='site'){ await window.agent.openSite(p.target); }
    };
    row.appendChild(chip);
  }
}
window.pinItem=(id,label,kind,target)=>{
  const pins=getPins(); if(!pins.find(p=>p.id===id)){ pins.push({id,label,kind,target}); localStorage.setItem('foyezPins',JSON.stringify(pins)); }
  renderPins(); addLog('Pinned: '+label);
};
renderPins();
// add pin buttons to provider cards after each refresh
const _refreshConnect=refreshConnect;
refreshConnect=async function(){ await _refreshConnect();
  document.querySelectorAll('#connectGrid .connectCard').forEach((card,i)=>{
    const [name,label]=PROVIDERS[i]; const b=document.createElement('button'); b.textContent='📌 Pin'; b.className='ghost';
    b.onclick=()=>pinItem('ai-'+name,label.replace('⭐ ',''),'panel','connPanel'); card.appendChild(b);
  });
};
refreshConnect();
// Custom plugins UI
async function refreshPlugins(){
  const list=document.getElementById('plugList'); if(!list) return;
  let plugs=[]; try{ plugs=await window.agent.pluginList(); }catch{}
  list.innerHTML=plugs.length?'':'<p class="guideNote">No custom plugins yet.</p>';
  for(const p of plugs){
    const row=document.createElement('div'); row.className='row';
    row.innerHTML='<b></b><span class="connStatus idle"></span>';
    row.querySelector('b').textContent='🧩 '+p.name;
    const st=row.querySelector('.connStatus'); st.textContent=p.url;
    const test=document.createElement('button'); test.textContent='Test';
    test.onclick=async()=>{ st.textContent='Testing…'; const r=await window.agent.pluginTest(p.id);
      st.textContent=(r.ok?'● ':'✕ ')+r.msg; st.className='connStatus '+(r.ok?'ok':'no'); addLog(p.name+': '+r.msg); };
    const pin=document.createElement('button'); pin.textContent='📌 Pin'; pin.className='ghost';
    pin.onclick=()=>pinItem(p.id,p.name,'panel','connPanel');
    const del=document.createElement('button'); del.textContent='Delete'; del.className='ghost';
    del.onclick=async()=>{ await window.agent.pluginDelete(p.id); addLog('Plugin removed: '+p.name); refreshPlugins(); };
    row.append(test,pin,del); list.appendChild(row);
  }
}
document.getElementById('plugAdd')?.addEventListener('click',async()=>{
  const r=await window.agent.pluginAdd({name:document.getElementById('plugName').value,
    url:document.getElementById('plugUrl').value,key:document.getElementById('plugKey').value});
  const st=document.getElementById('plugStatus'); st.textContent=r.msg; st.className='connStatus '+(r.ok?'ok':'no');
  if(r.ok){ document.getElementById('plugKey').value=''; refreshPlugins(); }
});
refreshPlugins();
// Free connectors
for(const [id,name] of [['freeWeather','weather'],['freeSearch','search']]){
  document.getElementById(id)?.addEventListener('click',async()=>{
    const st=document.getElementById('freeStatus'); st.textContent='Testing…'; st.className='connStatus idle';
    const r=await window.agent.freeTest(name); st.textContent=(r.ok?'● ':'✕ ')+r.msg;
    st.className='connStatus '+(r.ok?'ok':'no'); addLog(r.msg);
  });
}
// Website buttons
for(const id of ['sideWebsite','hudWebsite','aboutWebsite'])
  document.getElementById(id)?.addEventListener('click',async()=>{ addLog(await window.agent.openWebsite()); });
// Email announcements: toast + spoken, respecting notifications toggle, queued
const announceQueue=[]; let announcing=false;
function announce(text){
  if (!voiceReplies) return; // toast still shows, no spoken announcement
  announceQueue.push(text); if(announcing) return; announcing=true;
  const next=()=>{ const t=announceQueue.shift(); if(!t){announcing=false;return;}
    try{ const u=new SpeechSynthesisUtterance(t);
      u.lang=({bn:'bn-BD',hi:'hi-IN',en:'en-US'})[LANG()]||'en-US';
      const v=speechSynthesis.getVoices().find(v=>v.lang&&v.lang.startsWith(u.lang.slice(0,2))); if(v)u.voice=v;
      u.onend=next; u.onerror=next; speechSynthesis.speak(u);
    }catch{ next(); } };
  next();
}
try{ window.agent.onEmailNew(d=>{
  const msg='New email'+(d.from?' from '+d.from.replace(/<[^>]*>/g,'').trim():'')+(d.subject?': '+d.subject:'');
  addLog(msg);
  const watch=document.getElementById('emailWatch');
  if(watch) watch.textContent='Email connected — watching every 2 minutes. Last new email: '+new Date().toLocaleTimeString();
  if(document.getElementById('notifyToggle')?.checked){
    window.agent.notify('📧 New email',msg); announce(msg);
  }
}); }catch{}

// ===== v4.2 themes + typing self-test =====
(function initThemes(){
  const grid=document.getElementById('themeGrid'); if(!grid) return;
  for(const [id,t] of Object.entries(THEMES)){
    const b=document.createElement('button'); b.className='themeCard'; b.dataset.theme=id;
    b.innerHTML='<span class="swatch" style="background:linear-gradient(135deg,'+t.css+','+t.css2+')"></span><span>'+t.name+'</span>';
    b.onclick=()=>{ applyTheme(id); addLog('Theme changed: '+t.name); };
    grid.appendChild(b);
  }
  applyTheme(themeId);
})();
document.getElementById('typingTest')?.addEventListener('click', async ()=>{
  const el=document.getElementById('typingTestStatus');
  if(el){ el.textContent='Testing typing in Notepad… watch the screen'; el.className='connStatus idle'; }
  addLog('Typing test started');
  const r=await window.agent.typingSelfTest();
  if(el){ el.textContent=(r.ok?'● ':'✕ ')+r.msg; el.className='connStatus '+(r.ok?'ok':'no'); }
  addLog(r.msg.slice(0,140));
});


// ===== v4.2 voice replies + microphone toggles (persisted) =====
function syncVoiceUI(){
  const vb=document.getElementById('voiceBtn'), mb=document.getElementById('micBtn');
  if(vb) vb.textContent = voiceReplies ? '🔊 Voice ON' : '🔇 Voice OFF';
  if(mb) mb.textContent = micMuted ? '🎙️ Mic OFF' : '🎙️ Mic ON';
  const vt=document.getElementById('voiceToggle'), mt=document.getElementById('micToggle');
  if(vt) vt.checked = voiceReplies;
  if(mt) mt.checked = !micMuted;
}
function setVoiceReplies(on){
  voiceReplies = !!on;
  localStorage.setItem('voiceReplies', voiceReplies ? 'on' : 'off');
  if(!voiceReplies){ try{ speechSynthesis.cancel(); }catch{} if(state==='speaking') setState('listening','Listening — voice replies OFF, text only'); }
  syncVoiceUI(); addLog('Voice replies ' + (voiceReplies ? 'ON' : 'OFF (text only)'));
}
function setMicMuted(muted){
  micMuted = !!muted;
  localStorage.setItem('micMuted', micMuted ? 'on' : 'off');
  try{ micStream?.getAudioTracks().forEach(tr=>tr.enabled=!micMuted); }catch{}
  syncVoiceUI(); addLog('Microphone ' + (micMuted ? 'OFF (muted)' : 'ON'));
}
document.getElementById('voiceBtn')?.addEventListener('click',()=>setVoiceReplies(!voiceReplies));
document.getElementById('micBtn')?.addEventListener('click',()=>setMicMuted(!micMuted));
document.getElementById('voiceToggle')?.addEventListener('change',e=>setVoiceReplies(e.target.checked));
document.getElementById('micToggle')?.addEventListener('change',e=>setMicMuted(!e.target.checked));
syncVoiceUI();

window.agent.inputStatus?.().then(s=>{const el=document.getElementById('inputStatusLine'); if(el) el.textContent='Input: '+s;}).catch(()=>{});

// ===== v5.0 backup text AI (quota fallback) =====
document.getElementById('backupSend')?.addEventListener('click', async()=>{
  const inp=document.getElementById('backupInput'), out=document.getElementById('backupAnswer');
  const q=inp.value.trim(); if(!q) return;
  out.textContent='Thinking… (trying your free AIs one by one)';
  const r=await window.agent.aiAskFallback(q);
  out.textContent = r.ok ? (r.provider+': '+r.text) : r.msg;
  if(r.ok){ transcriptEl.textContent='AI: '+r.text; speakLocal(r.text); }
});
document.getElementById('backupInput')?.addEventListener('keydown',e=>{ if(e.key==='Enter') document.getElementById('backupSend').click(); });

// ===== v5.2: permission mode, busy spinner, file help, chat history =====
function setBusy(on,text){ const b=document.getElementById('busy'); if(!b)return; b.hidden=!on; if(text)document.getElementById('busyText').textContent=text; }
(function(){ const full=document.getElementById('permFull'), ask=document.getElementById('permAsk'), mf=document.getElementById('fullControl'), sf=document.getElementById('setFull'), st=document.getElementById('permStatus');
  if(!full||!ask||!mf) return;
  function apply(fromRadio){ const isFull=fromRadio?full.checked:mf.checked;
    full.checked=isFull; ask.checked=!isFull; mf.checked=isFull; if(sf)sf.checked=isFull;
    localStorage.setItem('fullControl',isFull?'1':'0');
    if(st)st.textContent=isFull?'Mode: Full PC control — acts without asking':'Mode: Ask before action — Allow box before click / type / open app'; }
  full.onchange=()=>apply(true); ask.onchange=()=>apply(true);
  mf.addEventListener('change',()=>apply(false));
  setTimeout(()=>apply(false),50);
})();
// Chat history (local only)
const HIST_KEY='chatHistoryV1';
function loadHist(){ try{return JSON.parse(localStorage.getItem(HIST_KEY))||[]}catch{return[]} }
function renderHist(){ const ul=document.getElementById('historyList'); if(!ul)return; const h=loadHist();
  ul.innerHTML=h.length?'':'<li>No conversation yet. Wake the assistant and talk.</li>';
  for(const e of h.slice().reverse()){ const li=document.createElement('li');
    li.innerHTML='<span class="who"></span> <span class="txt"></span> <small></small>';
    li.querySelector('.who').textContent=e.who==='You'?'🧑 You:':'🤖 AI:';
    li.querySelector('.txt').textContent=e.text;
    li.querySelector('small').textContent=new Date(e.t).toLocaleTimeString();
    ul.appendChild(li); } }
function pushHist(who,text){ text=String(text||'').trim(); if(!text)return; const h=loadHist();
  if(h.length&&h[h.length-1].who===who&&h[h.length-1].text===text)return;
  h.push({who,text:text.slice(0,500),t:Date.now()}); localStorage.setItem(HIST_KEY,JSON.stringify(h.slice(-100))); renderHist(); }
(function(){ let lu='',la=''; setInterval(()=>{ if(window._lastUser&&window._lastUser!==lu){lu=window._lastUser;pushHist('You',lu);}
  if(window._lastAi&&window._lastAi!==la){la=window._lastAi;pushHist('AI',la);} },1500);
  const c=document.getElementById('historyClear');
  if(c)c.onclick=()=>{ localStorage.removeItem(HIST_KEY); renderHist();
    const s=document.getElementById('historyStatus'); if(s)s.textContent='Chat history cleared.'; };
  renderHist();
})();
// File help
(function(){ let doc=null; const pick=document.getElementById('filePick'), ask=document.getElementById('fileAsk');
  if(!pick||!ask)return;
  const st=document.getElementById('fileStatus'), ans=document.getElementById('fileAnswer');
  pick.onclick=async()=>{ setBusy(true,'Opening file picker…');
    try{ const r=await window.agent.filePick();
      if(r&&r.ok){ doc=r; st.textContent='📄 '+r.name+' — '+r.chars+' characters read. Now ask below.'; st.className='connStatus ok'; ans.textContent=''; }
      else { st.textContent=(r&&r.msg)||'No file chosen.'; st.className='connStatus idle'; }
    }catch(e){ st.textContent='Sorry, file picker failed: '+e.message; }
    setBusy(false); };
  ask.onclick=async()=>{ if(!doc){ st.textContent='First choose a file above.'; return; }
    const q=document.getElementById('fileQuestion').value.trim();
    const prompt=(q?('Answer this question about the document "'+doc.name+'": '+q):('Summarize the document "'+doc.name+'" in simple words, with the main points as short bullets.'))
      +' Reply in the same language as the question (Bangla, Hindi or English). Document text:\n\n'+doc.text;
    setBusy(true,'Reading and thinking…'); ans.textContent='';
    try{ const r=await window.agent.aiAskFallback(prompt);
      if(r&&r.ok){ ans.textContent=r.text; pushHist('You',q||('Summarize '+doc.name)); pushHist('AI',r.text);
        try{ if(typeof speakLocal==='function') speakLocal(r.text.slice(0,600)); }catch{} }
      else ans.textContent='Sorry, no AI could answer. Connect a free AI in Plugins (Groq is easy), then try again. '+(r&&r.msg?('('+r.msg+')'):'');
    }catch(e){ ans.textContent='Sorry, something went wrong: '+e.message; }
    setBusy(false); };
})();

(function(){ const b=document.getElementById('clickTest'); if(!b)return;
  b.onclick=async()=>{ const st=document.getElementById('clickTestStatus'); st.textContent='Watch the arrow move to 3 points…';
    setBusy(true,'Click precision test…');
    try{ const r=await window.agent.clickTest(); st.textContent=r.msg; st.className='connStatus '+(r.ok?'ok':'idle'); }
    catch(e){ st.textContent='Click test failed: '+e.message; }
    setBusy(false); };
})();

// ===== v5.3 life panel, reminders, telegram, wake word, update =====
(function(){ const ans=document.getElementById('lifeAnswer'); if(!ans)return;
  const city=()=>document.getElementById('cityInput').value.trim()||localStorage.getItem('city')||'Recklinghausen';
  document.getElementById('cityInput').value=localStorage.getItem('city')||'';
  async function show(promise,label){ setBusy(true,label); try{ const r=await promise; ans.textContent=r.msg; if(r.ok){pushHist('AI',r.msg); try{speakLocal(r.msg.slice(0,700));}catch{}} }catch(e){ ans.textContent='Sorry: '+e.message; } setBusy(false); }
  document.getElementById('weatherBtn').onclick=()=>{ localStorage.setItem('city',city()); show(window.agent.weather(city()),'Checking weather…'); };
  document.getElementById('newsBtn').onclick=()=>show(window.agent.news(),'Getting headlines…');
  document.getElementById('briefBtn').onclick=async()=>{ setBusy(true,'Morning briefing…');
    try{ const w=await window.agent.weather(city()); const n=await window.agent.news(); const rems=await window.agent.remList();
      const txt='☀️ Morning briefing. '+w.msg+' '+n.msg+(rems.length?(' Reminders today: '+rems.map(r=>r.text+' at '+new Date(r.at).toLocaleTimeString()).join(', ')):' No reminders set.');
      ans.textContent=txt; pushHist('AI',txt); try{speakLocal(txt.slice(0,900));}catch{} }catch(e){ ans.textContent='Briefing failed: '+e.message; } setBusy(false); };
  const music=src=>{ const q=document.getElementById('musicInput').value.trim(); window.agent.musicOpen({query:q,source:src}); addLog('Music: '+(q||'popular')); };
  document.getElementById('musicYt').onclick=()=>music('youtube');
  document.getElementById('musicSp').onclick=()=>music('spotify');
  document.getElementById('explainBtn').onclick=async()=>{
    if(typeof ws==='undefined'||!ws||ws.readyState!==1){ ans.textContent='First wake the assistant (click the AI), then press this — it needs the voice brain to explain.'; return; }
    setBusy(true,'Looking at your screen…');
    try{ const shot=await window.agent.captureScreen();
      ws.send(JSON.stringify({realtimeInput:{video:{data:shot.jpegBase64,mimeType:'image/jpeg'}}}));
      ws.send(JSON.stringify({clientContent:{turns:[{role:'user',parts:[{text:'Screen e ki ache? Explain what is on my screen in simple words, in my language (Bangla if language is Bangla, else English). Mention main windows, buttons and anything important.'}]}],turnComplete:true}}));
      ans.textContent='I looked — listen, I am explaining your screen by voice.';
    }catch(e){ ans.textContent='Screen explain failed: '+e.message; } setBusy(false); };
})();
(function(){ const list=document.getElementById('remList'); if(!list)return;
  async function render(){ const rems=await window.agent.remList().catch(()=>[]);
    list.innerHTML=rems.length?'':'<li>No reminders set.</li>';
    for(const r of rems){ const li=document.createElement('li');
      li.textContent='⏰ '+new Date(r.at).toLocaleTimeString()+' — '+r.text+' ';
      const b=document.createElement('button'); b.textContent='Cancel'; b.className='ghost';
      b.onclick=async()=>{ await window.agent.remCancel(r.id); render(); }; li.appendChild(b); list.appendChild(li); } }
  document.getElementById('remAdd').onclick=async()=>{
    const r=await window.agent.remAdd({text:document.getElementById('remText').value,minutes:Number(document.getElementById('remMins').value)||10});
    document.getElementById('remStatus').textContent=r.msg; render(); };
  render(); setInterval(render,30000);
  window.agent.onRemind?.(r=>{ addLog('Reminder: '+r.text); pushHist('AI','⏰ Reminder: '+r.text);
    try{ speakLocal('Reminder: '+r.text); }catch{} transcriptEl.textContent='⏰ Reminder: '+r.text; });
})();
(function(){ const st=document.getElementById('tgStatus'); if(!st)return;
  window.agent.tgStatus?.().then(r=>st.textContent=r.msg).catch(()=>{});
  document.getElementById('tgSave').onclick=async()=>{ setBusy(true,'Connecting Telegram…');
    const r=await window.agent.tgSave(document.getElementById('tgToken').value);
    document.getElementById('tgToken').value=''; st.textContent=r.msg; setBusy(false); };
  document.getElementById('tgOff').onclick=async()=>{ const r=await window.agent.tgOff(); st.textContent=r.msg; };
  window.agent.onTelegram?.(async d=>{ addLog('Telegram: '+d.text.slice(0,60)); pushHist('You','📱 Telegram: '+d.text);
    try{ speakLocal('Telegram message: '+d.text.slice(0,200)); }catch{}
    // Phone remote command: run simple local commands / backup AI
    const t=d.text.toLowerCase();
    if(/weather|abohawa/.test(t)){ const r=await window.agent.weather(localStorage.getItem('city')||'Recklinghausen'); ansSpeak(r.msg); }
    else if(/remind|mone kor/.test(t)){ const m=t.match(/(\d+)\s*(min|minute)/); const r=await window.agent.remAdd({minutes:m?Number(m[1]):10,text:d.text}); ansSpeak(r.msg); }
    else if(typeof localCommand==='function'){ localCommand(d.text); }
  });
  function ansSpeak(txt){ transcriptEl.textContent='AI: '+txt; pushHist('AI',txt); try{speakLocal(txt.slice(0,700));}catch{} }
})();
(function(){ const t=document.getElementById('wakeToggle'), st=document.getElementById('wakeStatus'); if(!t)return;
  t.checked=localStorage.getItem('wakeWord')==='1';
  let rec=null;
  function stop(){ try{rec&&rec.stop();}catch{} rec=null; }
  function start(){ const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!SR){ st.textContent='Wake word not supported in this build — click-to-wake works.'; return; }
    stop(); rec=new SR(); rec.continuous=true; rec.interimResults=true; rec.lang='en-US';
    rec.onresult=e=>{ const txt=[...e.results].map(r=>r[0].transcript).join(' ').toLowerCase();
      if(/hey foyez|hi foyez|হেই ফয়েজ/.test(txt)){ st.textContent='Heard "Hey Foyez" — waking…'; stop(); wake(); } };
    rec.onend=()=>{ if(t.checked&&state==='sleep') setTimeout(start,800); };
    rec.onerror=()=>{ st.textContent='Wake word mic error — click-to-wake works.'; };
    try{ rec.start(); st.textContent='Listening for "Hey Foyez" (on this laptop only)…'; }catch{} }
  t.onchange=()=>{ localStorage.setItem('wakeWord',t.checked?'1':'0');
    if(t.checked) start(); else { stop(); st.textContent='Off — click the AI to wake (always works)'; } };
  if(t.checked) setTimeout(start,1500);
})();
(function(){ const b=document.getElementById('updCheck'); if(!b)return;
  const inp=document.getElementById('updUrl'); inp.value=localStorage.getItem('updUrl')||'https://api.github.com/repos/foyezahmed85-star/foyez-ai-voice-assistant/releases/latest';
  let assetUrl='', batPath='';
  b.onclick=async()=>{ localStorage.setItem('updUrl',inp.value.trim()); setBusy(true,'Checking for update…');
    const r=await window.agent.updCheck(inp.value.trim());
    document.getElementById('updStatus').textContent=r.msg;
    assetUrl=r.assetUrl||'';
    document.getElementById('updDownload').disabled=!assetUrl;
    if(assetUrl) document.getElementById('updStatus').textContent+=' Press Download update.';
    setBusy(false); };
  window.agent.onUpdProgress?.(d=>{ const pct=d.total?Math.round(d.got/d.total*100):0;
    document.getElementById('updProgress').value=pct;
    document.getElementById('updPct').textContent=pct+'% ('+Math.round(d.got/1048576)+' MB)'; });
  document.getElementById('updDownload').onclick=async()=>{ setBusy(true,'Downloading update…');
    const r=await window.agent.updDownload(assetUrl);
    document.getElementById('updStatus').textContent=r.msg;
    batPath=r.bat||''; document.getElementById('updInstall').disabled=!batPath;
    setBusy(false); };
  document.getElementById('updInstall').onclick=async()=>{
    if(!confirm('Install update and restart the app? Old version backup will be kept.'))return;
    const r=await window.agent.updInstall(batPath);
    document.getElementById('updStatus').textContent=r.msg; };
})();

// ===== v5.4 all new panels =====
window._notesLoad=()=>JSON.parse(localStorage.getItem('foyezNotes')||'[]');
window._addNote=function(text){const a=window._notesLoad();a.unshift({text:String(text).slice(0,300),done:false});localStorage.setItem('foyezNotes',JSON.stringify(a));if(window._renderNotes)window._renderNotes();return 'Note saved: '+text;};
window._shopLoad=()=>JSON.parse(localStorage.getItem('foyezShopping')||'[]');
window._addShop=function(text){const a=window._shopLoad();String(text).split(',').map(x=>x.trim()).filter(Boolean).forEach(t=>a.unshift({text:t,done:false}));localStorage.setItem('foyezShopping',JSON.stringify(a));if(window._renderShop)window._renderShop();return 'Added to shopping list: '+text;};
window._duaList=['Allahumma inni as-aluka ilman nafi-an, wa rizqan tayyiban, wa amalan mutaqabbalan. (O Allah, I ask You for beneficial knowledge, pure provision, and accepted deeds.)','Allahumma a-inni ala dhikrika wa shukrika wa husni ibadatik. (O Allah, help me remember You, thank You, and worship You excellently.)','Hasbunallahu wa ni-mal wakeel. (Allah is sufficient for us, and He is the best Disposer of affairs.)','Allahumma barik lana fi rizqina. (O Allah, bless us in our provision.)','Rabbi zidni ilma. (My Lord, increase me in knowledge.)','Allahumma inni a-udhu bika minal hammi wal hazan. (O Allah, I seek refuge in You from worry and grief.)','La ilaha illa anta, subhanaka, inni kuntu minaz-zalimin. (There is no god but You; glory be to You; I was among the wrongdoers.)'];
(function(){
 const $=id=>document.getElementById(id); const esc=t=>String(t).replace(/</g,'&lt;');
 async function askAI(prompt,box,label){if(box)box.textContent=label||'Thinking…';setBusy(true,label||'Thinking…');
  try{const r=await window.agent.aiAskFallback(prompt);const txt=(r&&r.msg)||String(r||'');
   if(box)box.textContent=txt;pushHist('AI',txt);try{speakLocal(txt.slice(0,700));}catch{}setBusy(false);return txt;}
  catch(e){if(box)box.textContent='Sorry: '+e.message+' (Connect a free AI key in Plugins first.)';setBusy(false);return '';}}
 window._askAI=askAI;
 function listPanel(listId,inputId,addId,loadKey,addFn,renderName){
  if(!$(listId))return;
  window[renderName]=function(){const a=JSON.parse(localStorage.getItem(loadKey)||'[]');const ul=$(listId);
   ul.innerHTML=a.length?'':'<li>Nothing here yet.</li>';
   a.forEach((n,i)=>{const li=document.createElement('li');
    const cb=document.createElement('input');cb.type='checkbox';cb.checked=!!n.done;
    cb.onchange=()=>{const x=JSON.parse(localStorage.getItem(loadKey)||'[]');x[i].done=cb.checked;localStorage.setItem(loadKey,JSON.stringify(x));window[renderName]();};
    const span=document.createElement('span');span.textContent=' '+n.text+' ';if(n.done)span.style.textDecoration='line-through';
    const del=document.createElement('button');del.textContent='✕';del.className='ghost';
    del.onclick=()=>{const x=JSON.parse(localStorage.getItem(loadKey)||'[]');x.splice(i,1);localStorage.setItem(loadKey,JSON.stringify(x));window[renderName]();};
    li.append(cb,span,del);ul.appendChild(li);});};
  $(addId).onclick=()=>{const v=$(inputId).value.trim();if(!v)return;addFn(v);$(inputId).value='';};
  $(inputId).addEventListener('keydown',e=>{if(e.key==='Enter')$(addId).click();});
  window[renderName]();
 }
 listPanel('noteList','noteInput','noteAdd','foyezNotes',window._addNote,'_renderNotes');
 listPanel('shopList','shopInput','shopAdd','foyezShopping',window._addShop,'_renderShop');
 if($('trBtn')){$('trBtn').onclick=()=>{const t=$('trInput').value.trim();if(t)askAI('Translate from '+$('trFrom').value+' to '+$('trTo').value+'. Reply ONLY with the translation:\n'+t,$('trAnswer'),'Translating…');};
  $('trSpeak').onclick=()=>speakLocal($('trAnswer').textContent.slice(0,500));}
 if($('prayerBtn')){$('prayerBtn').onclick=async()=>{setBusy(true,'Prayer times…');
   const r=await window.agent.prayer($('prayerCity').value.trim()||'Recklinghausen');
   $('prayerAnswer').textContent=r.msg;pushHist('AI',r.msg);try{speakLocal(r.msg.slice(0,700));}catch{}setBusy(false);};
  $('duaBtn').onclick=()=>{const d=window._duaList[new Date().getDate()%7];
   $('prayerAnswer').textContent='🤲 Daily dua: '+d;try{speakLocal(d.slice(0,500));}catch{}};}
 if($('calcBtn')){const calc=()=>{const e=$('calcInput').value.trim();
   if(!/^[0-9+\-*/(). %]+$/.test(e)){$('calcAnswer').textContent='Use only numbers and + - * / ( ) %';return;}
   try{$('calcAnswer').textContent=e+' = '+(Math.round(Function('"use strict";return('+e.replace(/%/g,'/100')+')')()*1e6)/1e6);}
   catch{$('calcAnswer').textContent='Could not calculate.';}};
  $('calcBtn').onclick=calc;$('calcInput').addEventListener('keydown',e=>{if(e.key==='Enter')calc();});
  $('curBtn').onclick=async()=>{setBusy(true,'Rate…');
   const r=await window.agent.currency({amount:Number($('curAmount').value)||0,from:$('curFrom').value,to:$('curTo').value});
   $('curAnswer').textContent=r.msg;try{speakLocal(r.msg);}catch{}setBusy(false);};}
 if($('sysBtn')){$('sysBtn').onclick=async()=>{setBusy(true,'System…');
   const r=await window.agent.sysInfo();$('sysAnswer').textContent=r.msg;pushHist('AI',r.msg);
   try{speakLocal(r.msg.slice(0,500));}catch{}setBusy(false);};
  window._shot=async delay=>{if(delay){$('sysAnswer').textContent='Screenshot in 3 seconds…';await new Promise(r=>setTimeout(r,3000));}
   const r=await window.agent.shotSaveOpen({clipboard:$('shotClip').checked});
   $('sysAnswer').textContent=r.msg;addLog('Screenshot saved');return r.msg;};
  $('shotBtn').onclick=()=>window._shot(false);$('shotDelayBtn').onclick=()=>window._shot(true);
  $('clipRead').onclick=async()=>{const r=await window.agent.clipRead();$('clipAnswer').textContent=r.msg;if(r.text)speakLocal(r.text.slice(0,500));};
  $('clipClear').onclick=async()=>{$('clipAnswer').textContent=(await window.agent.clipClear()).msg;};
  let recorder=null,chunks=[],recStart=0,recInt=null,recStream=null;
  window._startRec=async function(){if(recorder)return 'Already recording.';
   try{const srcId=await window.agent.screenSource();if(!srcId)return 'No screen source found.';
    recStream=await navigator.mediaDevices.getUserMedia({audio:false,video:{mandatory:{chromeMediaSource:'desktop',chromeMediaSourceId:srcId,maxWidth:1920,maxHeight:1200}}});
    if($('recMic').checked){try{const mic=await navigator.mediaDevices.getUserMedia({audio:true});mic.getAudioTracks().forEach(t=>recStream.addTrack(t));}catch{}}
    chunks=[];recorder=new MediaRecorder(recStream,{mimeType:'video/webm'});
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    recorder.onstop=async()=>{clearInterval(recInt);try{recStream.getTracks().forEach(t=>t.stop());}catch{}
     const buf=await new Blob(chunks,{type:'video/webm'}).arrayBuffer();
     const r=await window.agent.recSave(buf);$('sysAnswer').textContent=r.msg;
     $('recTimer').textContent='Not recording';$('recBtn').textContent='🔴 Start recording';recorder=null;addLog('Recording saved');};
    recorder.start(1000);recStart=Date.now();$('recBtn').textContent='⏹️ Stop recording';
    recInt=setInterval(()=>{const s=Math.floor((Date.now()-recStart)/1000);
     $('recTimer').textContent='🔴 Recording '+Math.floor(s/60)+':'+String(s%60).padStart(2,'0');},500);
    return 'Recording started. Press Stop recording to save.';
   }catch(e){recorder=null;return 'Recording failed: '+e.message;}};
  window._stopRec=function(){if(!recorder)return 'Not recording.';try{recorder.stop();}catch(e){return 'Stop failed: '+e.message;}return 'Stopping and saving recording…';};
  $('recBtn').onclick=async()=>{$('sysAnswer').textContent=recorder?window._stopRec():await window._startRec();};}
 if($('jokeBtn')){$('jokeBtn').onclick=()=>askAI('Tell one short family-friendly joke in '+$('funLang').value+'. Only the joke.',$('funAnswer'),'Joke…');
  $('storyBtn').onclick=()=>askAI('Tell a short kind bedtime story (150 words) in '+$('funLang').value+', family-friendly, with a good lesson.',$('funAnswer'),'Story…');}
 if($('vnBtn')){let rec=null,chunks=[],start=0,int=null,stream=null;
  async function render(){const list=await window.agent.vnList().catch(()=>[]);const ul=$('vnList');
   ul.innerHTML=list.length?'':'<li>No voice notes yet.</li>';
   list.forEach(n=>{const li=document.createElement('li');li.textContent='🎙️ '+new Date(n.at).toLocaleString()+' ';
    const play=document.createElement('button');play.textContent='▶️ Play';
    play.onclick=async()=>{const r=await window.agent.vnRead(n.name);if(!r.ok){alert(r.msg);return;}
     new Audio(URL.createObjectURL(new Blob([new Uint8Array(r.data.data||r.data)],{type:'audio/webm'}))).play();};
    const del=document.createElement('button');del.textContent='✕';del.className='ghost';
    del.onclick=async()=>{await window.agent.vnDelete(n.name);render();};
    li.append(play,del);ul.appendChild(li);});}
  $('vnBtn').onclick=async()=>{if(rec){rec.stop();return;}
   try{stream=await navigator.mediaDevices.getUserMedia({audio:true});chunks=[];rec=new MediaRecorder(stream);
    rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    rec.onstop=async()=>{clearInterval(int);try{stream.getTracks().forEach(t=>t.stop());}catch{}
     const buf=await new Blob(chunks,{type:'audio/webm'}).arrayBuffer();
     $('vnTimer').textContent=(await window.agent.vnSave(buf)).msg;
     $('vnBtn').textContent='🔴 Record voice note';rec=null;render();};
    rec.start();start=Date.now();$('vnBtn').textContent='⏹️ Stop & save';
    int=setInterval(()=>{const s=Math.floor((Date.now()-start)/1000);
     $('vnTimer').textContent='🔴 Recording '+Math.floor(s/60)+':'+String(s%60).padStart(2,'0');},500);
   }catch(e){$('vnTimer').textContent='Mic failed: '+e.message;}};
  render();}
 if($('qrBtn')){let last='';
  $('qrBtn').onclick=()=>{const t=$('qrInput').value.trim();if(!t)return;
   try{const qr=qrcode(0,'M');qr.addData(t);qr.make();
    const n=qr.getModuleCount(),cell=8,pad=16,size=n*cell+pad*2;
    const c=document.createElement('canvas');c.width=c.height=size;const ctx=c.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,size,size);ctx.fillStyle='#000';
    for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))ctx.fillRect(pad+x*cell,pad+y*cell,cell,cell);
    last=c.toDataURL('image/png');$('qrBox').innerHTML='<img alt="QR code" style="border-radius:10px" src="'+last+'">';
    $('qrStatus').textContent='QR made on this laptop.';
   }catch(e){$('qrStatus').textContent='QR failed (text too long?): '+e.message;}};
  $('qrSave').onclick=async()=>{if(!last){$('qrStatus').textContent='Make the QR first.';return;}
   $('qrStatus').textContent=(await window.agent.pngSave({name:'qr-'+Date.now()+'.png',dataUrl:last})).msg;};}
 if($('passBtn')){$('passBtn').onclick=()=>{const len=Math.max(8,Math.min(64,Number($('passLen').value)||16));
   let chars='abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ';
   if($('passNum').checked)chars+='23456789';if($('passSym').checked)chars+='!@#$%^&*()-_=+';
   const arr=new Uint32Array(len);crypto.getRandomValues(arr);
   $('passAnswer').textContent=[...arr].map(n=>chars[n%chars.length]).join('');};
  $('passCopy').onclick=async()=>{const t=$('passAnswer').textContent.split(' ')[0];
   if(t.length>=8){await navigator.clipboard.writeText(t);$('passAnswer').textContent=t+'  ✓ copied (not stored anywhere)';}};}
 if($('focusBtn')){let left=0,int=null,running=false;
  const show=()=>{$('focusAnswer').textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0');};
  window._focusStart=function(mins){left=Math.max(1,mins)*60;running=true;clearInterval(int);show();
   int=setInterval(()=>{if(!running)return;left--;show();
    if(left<=0){clearInterval(int);running=false;$('focusAnswer').textContent='✅ Focus done! Take a break.';
     window.agent.notify('🍅 Focus done','Your focus time finished. Take a break.');
     try{speakLocal('Focus time finished. Well done! Take a break.');}catch{}}},1000);
   return 'Focus timer started for '+mins+' minutes.';};
  $('focusBtn').onclick=()=>{window._focusStart(Number($('focusMins').value)||25);};
  $('focusPause').onclick=()=>{running=!running;$('focusPause').textContent=running?'⏸️ Pause':'▶️ Resume';};}
 if($('imgBtn')){window._makeImage=async function(prompt){setBusy(true,'Making image (free)…');
   $('imgStatus').textContent='Making image with free Pollinations service…';
   const r=await window.agent.imageMake(prompt);setBusy(false);
   $('imgStatus').textContent=r.msg;if(r.ok&&r.dataUrl){$('imgOut').src=r.dataUrl; const w=$('workshopOut'); if(w)w.src=r.dataUrl; const ws2=$('workshopStatus'); if(ws2)ws2.textContent=r.msg;}
   if(r.ok){window._lastDesign={file:r.file||'',prompt};try{localStorage.setItem('lastDesign',JSON.stringify(window._lastDesign));}catch{}}
   return r.msg;};
  window._makeDesign=async function(prompt){
   const rich='professional product design concept, studio presentation, clean background, detailed, high quality: '+prompt;
   const msg=await window._makeImage(rich);
   const wp=$('workshopPanel'); if(!wp||wp.hidden){document.querySelectorAll('.panel').forEach(x=>x.hidden=true); const el=$('imagePanel'); if(el){el.hidden=false;el.scrollIntoView({behavior:'smooth'});}}
   if(!/saved|made|ready|✓/i.test(msg)) return msg+' Design FAILED - do not offer to send any old design.';
   return msg+' Design is shown in the app. Now ASK Foyez: client-ke pathabo? Do not send unless he says yes.';};
  window._sendDesign=async function(channel,caption){
   let d=window._lastDesign; try{ if(!d||!d.file) d=JSON.parse(localStorage.getItem('lastDesign')||'null'); }catch{}
   if(!d||!d.file) return 'No design made yet. First make a design, then ask Foyez before sending.';
   const yes=await window._forceConfirm('Send this design via '+channel+(channel==='telegram'?' to your paired Telegram chat':' (email draft, you attach and send)')+'? File: '+d.file);
   if(!yes) return 'Foyez said no. Design NOT sent.';
   if(channel==='telegram'){ const r=await window.agent.tgSendPhoto({file:d.file,caption:caption||('Design by Foyez AI Voice Assistant: '+(d.prompt||''))});
     $('imgStatus').textContent=r.msg; return r.msg; }
   // email: open draft only, Foyez attaches saved file and sends himself
   const body=encodeURIComponent('Hello,\n\nPlease find my design attached (file: '+d.file+').\n\nBest regards,\nFoyez Ahmed');
   window.open('mailto:?subject='+encodeURIComponent('Design for you')+'&body='+body);
   await window.agent.designOpenFolder(d.file);
   return 'Email draft opened and design folder opened. Tell Foyez: attach the saved design file, check, then press Send yourself. Nothing was auto-sent.';};
  if($('designSendTg'))$('designSendTg').onclick=async()=>{$('imgStatus').textContent=await window._sendDesign('telegram','');};
  if($('designSendMail'))$('designSendMail').onclick=async()=>{$('imgStatus').textContent=await window._sendDesign('email','');};
  if($('designFolder'))$('designFolder').onclick=async()=>{let d=window._lastDesign;try{if(!d||!d.file)d=JSON.parse(localStorage.getItem('lastDesign')||'null');}catch{}
   $('imgStatus').textContent=d&&d.file?(await window.agent.designOpenFolder(d.file)).msg:'Make a design first.';};
  $('imgBtn').onclick=()=>{const t=$('imgInput').value.trim();if(t)window._makeImage(t);};
  $('imgSave').onclick=()=>{$('imgStatus').textContent=$('imgOut').src?'Already saved in Pictures/FoyezAI when it was made.':'Make an image first — it saves automatically.';};}
 if($('ewBtn')){$('ewBtn').onclick=()=>{const t=$('ewInput').value.trim();if(t)
   askAI('Write a polite polished email in '+$('ewLang').value+' for Foyez Ahmed from this Bangla instruction. Include subject. ONLY the draft:\n'+t,$('ewAnswer'),'Writing email…');};
  $('ewCopy').onclick=async()=>{const t=$('ewAnswer').textContent;
   if(t&&!t.startsWith('Draft')){await navigator.clipboard.writeText(t);
    $('ewAnswer').textContent=t+'\n\n✓ Copied — check it, then send it yourself.';}};}
 if($('germanBtn')){const W=[['Guten Morgen','Good morning','সুপ্রভাত'],['Vielen Dank','Thank you very much','অনেক ধন্যবাদ'],['Wie geht es dir?','How are you?','তুমি কেমন আছো?'],['Ich verstehe nicht','I do not understand','আমি বুঝতে পারছি না'],['Entschuldigung','Excuse me / Sorry','মাফ করবেন'],['Wo ist der Bahnhof?','Where is the train station?','রেল স্টেশন কোথায়?'],['Ich brauche Hilfe','I need help','আমার সাহায্য দরকার'],['Bis morgen','See you tomorrow','আগামীকাল দেখা হবে'],['Gute Nacht','Good night','শুভ রাত্রি'],['Wie viel kostet das?','How much does this cost?','এটার দাম কত?'],['Ich lerne Deutsch','I am learning German','আমি জার্মান শিখছি'],['Alles Gute','All the best','সব ভালো হোক'],['Kein Problem','No problem','কোনো সমস্যা নেই'],['Ich habe Hunger','I am hungry','আমার খিদে পেয়েছে']];
  let cur=null;const pick=()=>W[new Date().getDate()%W.length];
  function speakDe(t){try{const u=new SpeechSynthesisUtterance(t);u.lang='de-DE';u.rate=0.85;
   const v=speechSynthesis.getVoices().find(v=>v.lang&&v.lang.startsWith('de'));if(v)u.voice=v;
   speechSynthesis.cancel();speechSynthesis.speak(u);}catch{}}
  $('germanBtn').onclick=()=>{cur=pick();$('germanWord').innerHTML='<b>'+esc(cur[0])+'</b><br>'+esc(cur[1])+'<br>'+esc(cur[2]);speakDe(cur[0]);};
  $('germanSay').onclick=()=>{if(!cur)cur=pick();speakDe(cur[0]);};
  $('germanQuiz').onclick=()=>{cur=pick();const box=$('germanQuizBox');
   box.innerHTML='What does <b>'+esc(cur[0])+'</b> mean?<br>';
   [cur,...W.filter(w=>w!==cur).sort(()=>Math.random()-0.5).slice(0,2)].sort(()=>Math.random()-0.5)
    .forEach(w=>{const b=document.createElement('button');b.textContent=w[1];b.style.margin='4px';
     b.onclick=()=>{box.innerHTML=(w===cur?'✅ Correct! ':'❌ Not quite. ')+'<b>'+esc(cur[0])+'</b> = '+esc(cur[1])+' ('+esc(cur[2])+')';speakDe(cur[0]);};
     box.appendChild(b);});};}
 if($('recipeBtn')){$('recipeBtn').onclick=()=>{const t=$('recipeInput').value.trim();if(t)
  askAI('Give a simple home recipe for: '+t+'. IMPORTANT halal-aware: NO pork, NO alcohol, NO non-vegetarian gelatin. Write in simple Bangla, ingredients list and short steps.',$('recipeAnswer'),'Recipe…');};}
 if($('trainBtn')){$('trainBtn').onclick=async()=>{
  $('trainStatus').textContent=(await window.agent.trainOpen({from:$('trainFrom').value,to:$('trainTo').value})).msg;};}
 if($('findBtn')){$('findBtn').onclick=async()=>{setBusy(true,'Searching…');
   const r=await window.agent.fileFind($('findInput').value);setBusy(false);
   $('findStatus').textContent=r.msg;const ul=$('findList');ul.innerHTML='';
   (r.items||[]).forEach(it=>{const li=document.createElement('li');
    li.textContent=(it.isDir?'📁 ':'📄 ')+it.name+' — '+it.path+' ';
    const b=document.createElement('button');b.textContent='Open location';b.className='ghost';
    b.onclick=()=>window.agent.fileOpenLocation(it.path);li.appendChild(b);ul.appendChild(li);});};}
 if($('vsBtn')){$('vsBtn').onclick=async()=>{setBusy(true,'Saving video…');
   $('vsStatus').textContent=(await window.agent.videoDownload($('vsInput').value)).msg;setBusy(false);};}
 if($('companionBtn')){const WEBSITE='https://muse.ai/s/foyez-ai-voice-assistant-xnxf6xxxq67xg6xlp/RA7RjOepD_LLZgke8AIwXbKGXui1qG8g16Q_uHY5l24';
  try{const qr=qrcode(0,'M');qr.addData(WEBSITE);qr.make();
   const n=qr.getModuleCount(),cell=6,pad=14,size=n*cell+pad*2;
   const c=document.createElement('canvas');c.width=c.height=size;const ctx=c.getContext('2d');
   ctx.fillStyle='#fff';ctx.fillRect(0,0,size,size);ctx.fillStyle='#000';
   for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))ctx.fillRect(pad+x*cell,pad+y*cell,cell,cell);
   $('phoneQr').innerHTML='<img alt="Website QR code" style="border-radius:10px" src="'+c.toDataURL('image/png')+'"><div class="guideNote">'+WEBSITE+'</div>';
  }catch(e){$('phoneQr').textContent=WEBSITE;}
  $('companionBtn').onclick=async()=>{$('phoneStatus').textContent=await window.agent.openCompanion();};
  window.agent.tgStatus?.().then(r=>{$('phoneTgStatus').textContent='Telegram remote: '+r.msg+' (needs laptop ON)';}).catch(()=>{});}
})();


// ===== v5.5 announce time every 30 minutes while app is running =====
(function initTimeAnnounce(){
  const toggle=document.getElementById('timeAnnounceToggle');
  const status=document.getElementById('timeAnnounceStatus');
  let enabled=localStorage.getItem('timeAnnounce')!=='off';
  if(toggle){ toggle.checked=enabled;
    toggle.addEventListener('change',()=>{ enabled=toggle.checked;
      localStorage.setItem('timeAnnounce',enabled?'on':'off'); sync(); }); }
  function nextAt(){ const n=new Date(); const d=new Date(n);
    d.setSeconds(0,0); d.setMinutes(n.getMinutes()<30?30:60); return d; }
  function sync(){ if(status) status.textContent=enabled
    ? 'Next announcement '+nextAt().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})
    : 'Off'; }
  function tick(){
    const n=new Date();
    if(enabled && n.getMinutes()%30===0 && n.getSeconds()<20){
      const lang=(typeof LANG==='function'?LANG():'en');
      const t=n.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
      const msg=lang==='bn' ? 'এখন সময় '+t : lang==='hi' ? 'Abhi samay hai '+t : 'The time is '+t;
      addLog('🕐 '+msg); announce(msg); // announce() respects Voice ON/OFF
      if(document.getElementById('notifyToggle')?.checked)
        window.agent.notify('🕐 '+t,msg);
    }
    sync();
    setTimeout(tick, 20000);
  }
  sync(); setTimeout(tick, 15000);
})();


// ===== v5.5 caring extras: morning greeting, low battery, walk reminder =====
(function caringExtras(){
  const lang=()=> (typeof LANG==='function'?LANG():'en');
  const say=(bn,hi,en)=>{ const m=lang()==='bn'||lang()==='auto'?bn:lang()==='hi'?hi:en;
    addLog(m); announce(m);
    if(document.getElementById('notifyToggle')?.checked) window.agent.notify('Foyez AI Voice Assistant',m); };
  // Morning greeting + today (once per day, 05:00-12:00, shortly after start)
  setTimeout(async()=>{
    try{
      const now=new Date(), h=now.getHours(), key='morningGreet'+now.toDateString();
      if(h>=5&&h<12&&localStorage.getItem('morningSummary')!=='off'&&!localStorage.getItem(key)){
        localStorage.setItem(key,'1');
        const date=now.toLocaleDateString(lang()==='en'?'en-GB':'bn-BD',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
        let extra='';
        try{ const w=await window.agent.weather(localStorage.getItem('city')||'Recklinghausen'); if(w&&w.msg) extra=' '+w.msg; }catch{}
        try{ const rems=(await window.agent.remList()).filter(r=>new Date(r.at).toDateString()===now.toDateString());
          extra+=rems.length?(' Today reminders: '+rems.map(r=>r.text+' at '+new Date(r.at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})).join(', ')+'.'):' No reminders today.'; }catch{}
        say('সুপ্রভাত ফয়েজ! আজ '+date+'। তোমার দিনটা সুন্দর হোক।'+extra,
            'Suprabhat Foyez! Aaj '+date+' hai. Aapka din sundar ho.'+extra,
            'Good morning Foyez! Today is '+date+'. Have a beautiful day.'+extra);
      }
    }catch{}
  },8000);
  document.getElementById('todaySummaryBtn')?.addEventListener('click',async()=>{
    const now=new Date(); const date=now.toLocaleDateString(lang()==='en'?'en-GB':'bn-BD',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
    let extra=''; try{ const w=await window.agent.weather(localStorage.getItem('city')||'Recklinghausen'); if(w&&w.msg)extra=' '+w.msg; }catch{}
    try{ const rems=(await window.agent.remList()).filter(r=>new Date(r.at).toDateString()===now.toDateString());
      extra+=rems.length?(' Today reminders: '+rems.map(r=>r.text+' at '+new Date(r.at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})).join(', ')+'.'):' No reminders today.'; }catch{}
    say('আজ '+date+'।'+extra,'Aaj '+date+' hai.'+extra,'Today is '+date+'.'+extra); });
  // Low battery warning (warn at 20% and 10%, once each until charged)
  if(navigator.getBattery){
    navigator.getBattery().then(bat=>{
      let warned20=false,warned10=false;
      const check=()=>{
        const pct=Math.round(bat.level*100);
        if(bat.charging){ warned20=warned10=false; return; }
        if(pct<=10&&!warned10){ warned10=true;
          say('ফয়েজ, battery মাত্র '+pct+'%! এখনই charger লাগাও।','Foyez, battery sirf '+pct+'% hai! Abhi charger lagao.','Foyez, battery is only '+pct+'%! Please plug in the charger now.'); }
        else if(pct<=20&&!warned20){ warned20=true;
          say('ফয়েজ, battery '+pct+'% হয়ে গেছে, charger লাগিয়ে নাও।','Foyez, battery '+pct+'% ho gayi hai, charger laga lo.','Foyez, battery is at '+pct+'%, please plug in the charger.'); }
      };
      bat.addEventListener('levelchange',check); bat.addEventListener('chargingchange',check); check();
    }).catch(()=>{});
  }
  // Sit-too-long walk reminder: every 60 minutes while app running
  setInterval(()=>{
    say('ফয়েজ, অনেকক্ষণ বসে আছো। একটু উঠে হাঁটো, পানি খাও।',
        'Foyez, bahut der se baithe ho. Thoda uthkar chalo, paani piyo.',
        'Foyez, you have been sitting a long time. Please stand up, walk a little and drink water.');
  },60*60*1000);
})();

// ===== v5.5.1 Settings: start with Windows, stop switch, clipboard history =====
(function(){ const t=document.getElementById('startWindowsToggle'), st=document.getElementById('startWindowsStatus');
  if(t){ window.agent.loginGet?.().then(r=>{ t.checked=!!r.openAtLogin; if(st)st.textContent=r.openAtLogin?'ON — opens when Windows starts':'OFF'; }).catch(()=>{});
    t.onchange=async()=>{ const r=await window.agent.loginSet(t.checked); t.checked=!!r.openAtLogin; if(st)st.textContent=r.msg||''; addLog(r.msg||'Start with Windows changed'); }; }
  const mt=document.getElementById('morningSummaryToggle');
  if(mt){ mt.checked=localStorage.getItem('morningSummary')!=='off';
    mt.onchange=()=>localStorage.setItem('morningSummary',mt.checked?'on':'off'); }
  const stopT=document.getElementById('stopInsideToggle');
  if(stopT) stopT.onchange=async()=>{ if(stopT.checked) await stopAssistant(false); else await startAssistant(); };
})();
(function(){ const ul=document.getElementById('clipHistList'); if(!ul)return;
  const load=()=>{ try{return JSON.parse(localStorage.getItem('clipHistory')||'[]');}catch{return[];} };
  const save=h=>localStorage.setItem('clipHistory',JSON.stringify(h.slice(0,20)));
  function render(){ const h=load(); ul.innerHTML=h.length?'':'<li>No copied text yet.</li>';
    for(const item of h){ const li=document.createElement('li');
      const b=document.createElement('button'); b.className='ghost'; b.textContent='📋 '+item.text.slice(0,90);
      b.title='Click to copy again';
      b.onclick=async()=>{ await navigator.clipboard.writeText(item.text);
        document.getElementById('clipAnswer').textContent='Copied again: '+item.text.slice(0,120); };
      li.appendChild(b); ul.appendChild(li); } }
  let last='';
  async function poll(){ try{ const r=await window.agent.clipRead(); const txt=(r.text||'').trim();
    if(txt&&txt!==last){ last=txt; let h=load().filter(i=>i.text!==txt);
      h.unshift({text:txt.slice(0,500),t:Date.now()}); save(h); render(); } }catch{} }
  document.getElementById('clipHistClear')?.addEventListener('click',()=>{ localStorage.removeItem('clipHistory'); last=''; render();
    document.getElementById('clipAnswer').textContent='Clipboard history cleared.'; });
  render(); poll(); setInterval(poll,2000);
})();

// ===== v5.6 Brain / Skills / Persona / Workshop / Today / Ultra =====
(function(){
 const $=id=>document.getElementById(id);
 window._learnSkill=function(skill){ skill=String(skill||'').trim().slice(0,300); if(!skill) return 'Nothing to learn.';
   const a=taughtSkills(); if(!a.includes(skill))a.push(skill); localStorage.setItem('foyezSkills',JSON.stringify(a.slice(-60)));
   renderSkills(); return 'Skill learned and saved: '+skill; };
 function renderSkills(){ const ul=$('skillList'); if(!ul)return; const a=taughtSkills();
   ul.innerHTML=a.length?a.map((x,i)=>'<li>⚡ '+x.replace(/</g,'&lt;')+' <button class="ghost" data-skill-del="'+i+'">Delete</button></li>').join(''):'<li>No skills taught yet. Teach me your way of working.</li>';
   ul.querySelectorAll('[data-skill-del]').forEach(b=>b.onclick=()=>{const a2=taughtSkills();a2.splice(+b.dataset.skillDel,1);localStorage.setItem('foyezSkills',JSON.stringify(a2));renderSkills();}); }
 if($('skillAdd'))$('skillAdd').onclick=()=>{const v=$('skillInput').value.trim(); if(v){$('skillStatus').textContent=window._learnSkill(v);$('skillInput').value='';}};
 renderSkills();
 // Persona
 function personaStatus(){ const p=currentPersona(); const el=$('personaStatus');
   if(el)el.textContent='Now: '+p.name+' · voice '+p.voice+' · '+p.style+' (applies from next wake-up)';
   document.querySelectorAll('[data-persona]').forEach(b=>b.classList.toggle('active',b.dataset.persona===localStorage.getItem('personaChoice'))); }
 document.querySelectorAll('[data-persona]').forEach(b=>b.onclick=()=>{localStorage.setItem('personaChoice',b.dataset.persona);personaStatus();addLog('Persona: '+PERSONAS[b.dataset.persona].name);});
 if($('personaSave'))$('personaSave').onclick=()=>{ const name=$('personaName').value.trim()||'My Persona';
   const c={name,style:$('personaStyle').value.trim()||'friendly and helpful',voice:$('personaVoice').value};
   localStorage.setItem('customPersona',JSON.stringify(c)); localStorage.setItem('personaChoice','custom'); personaStatus(); addLog('Custom persona saved: '+name); };
 personaStatus();
 // Workshop
 const KINDS={design:'professional product design concept, studio presentation',diagram:'clean labelled technical diagram, blueprint style, clear labels', '3d':'3D render model look, isometric view, studio lighting, detailed materials',logo:'minimal modern logo design, clean vector style, plain background',poster:'eye-catching poster design, bold composition'};
 if($('workshopBtn'))$('workshopBtn').onclick=async()=>{ const t=$('workshopInput').value.trim(); if(!t){$('workshopStatus').textContent='Write what to make first.';return;}
   $('workshopStatus').textContent='Making in Workshop (free)…';
   $('workshopStatus').textContent=await window._makeDesign((KINDS[$('workshopKind').value]||KINDS.design)+': '+t); };
 if($('workshopSendTg'))$('workshopSendTg').onclick=async()=>{$('workshopStatus').textContent=await window._sendDesign('telegram','');};
 if($('workshopSendMail'))$('workshopSendMail').onclick=async()=>{$('workshopStatus').textContent=await window._sendDesign('email','');};
 // Today
 window._todayHeadlines=async function(city){ const now=new Date();
   const head='Today is '+now.toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long',year:'numeric'})+', time '+now.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+'.';
   let w='',n=''; try{ w=(await window.agent.weather(city||'Recklinghausen')).msg; }catch{}
   try{ n=(await window.agent.news()).msg; }catch{}
   const txt=head+' '+(w||'')+' Headlines: '+(n||'news unavailable right now');
   const c=$('todayClock'),b=$('todayBody'); if(c)c.textContent=head; if(b)b.textContent=(w?w+' ':'')+'📰 '+(n||'News unavailable right now.');
   return txt; };
 if($('todayRefresh'))$('todayRefresh').onclick=()=>window._todayHeadlines();
 if($('todaySpeak'))$('todaySpeak').onclick=async()=>{ try{speakLocal(await window._todayHeadlines());}catch{} };
 // Ultra mode
 const ultra=$('ultraToggle');
 function ultraSync(){ const on=localStorage.getItem('ultraMode')==='on';
   if(ultra)ultra.checked=on; const st=$('ultraStatus'); if(st)st.textContent=on?'🚀 ULTRA ON — full PC control':'Ultra OFF';
   const fc=$('fullControl'); if(fc)fc.checked=on; const pf=$('permFull'); if(pf)pf.checked=on; const pa=$('permAsk'); if(pa&&!on)pa.checked=true;
     const ps=$('permStatus'); if(ps)ps.textContent=on?'Mode: 🚀 ULTRA / Full PC control (design send still asks first)':'Mode: Ask before action'; }
 if(ultra)ultra.addEventListener('change',()=>{localStorage.setItem('ultraMode',ultra.checked?'on':'off');ultraSync();addLog('Ultra mode '+(ultra.checked?'ON':'OFF'));});
 ultraSync();
 // Brain view
 let brainNodes=[];
 async function renderBrain(){ const cv=$('brainCanvas'); if(!cv)return; const x=cv.getContext('2d');
   let notes=[]; try{notes=JSON.parse(localStorage.getItem('foyezMemory')||'[]');}catch{notes=[];}
   let convs=[]; try{ convs=(await window.agent.memoryLoad()).conversations||[]; }catch{}
   const items=[...notes.map(t=>({kind:'Memory',text:t,color:'#67e8f9'})),
     ...convs.slice(-14).map(c=>({kind:'Topic',text:String(c.user||'').slice(0,120),color:'#e879f9'})),
     ...taughtSkills().map(t=>({kind:'Skill',text:t,color:'#fbbf24'})),
     {kind:'Persona',text:currentPersona().name+' — '+currentPersona().style,color:'#4ade80'}].filter(i=>i.text);
   brainNodes=items.map((it,i)=>{ const a=i/Math.max(1,items.length)*Math.PI*2, r=70+((i*53)%110);
     return {...it,x:380+Math.cos(a)*r*1.55,y:210+Math.sin(a)*r*.82}; });
   x.clearRect(0,0,760,420);
   brainNodes.forEach(n=>{ x.strokeStyle='rgba(103,232,249,.35)';x.lineWidth=1.4;x.beginPath();x.moveTo(380,210);x.lineTo(n.x,n.y);x.stroke(); });
   const g=x.createRadialGradient(380,210,0,380,210,90); g.addColorStop(0,'rgba(255,255,255,.95)');g.addColorStop(.35,'rgba(103,232,249,.75)');g.addColorStop(1,'rgba(232,121,249,0)');
   x.fillStyle=g;x.beginPath();x.arc(380,210,90,0,7);x.fill();
   x.fillStyle='#06101f';x.font='bold 17px Segoe UI';x.textAlign='center';x.fillText('🧠 BRAIN',380,216);
   brainNodes.forEach(n=>{ x.shadowColor=n.color;x.shadowBlur=18;x.fillStyle=n.color;x.beginPath();x.arc(n.x,n.y,10,0,7);x.fill();
     x.shadowBlur=0;x.fillStyle='#eaf2ff';x.font='11px Segoe UI';x.fillText(n.kind,n.x,n.y-16); });
   const ul=$('brainList'); if(ul)ul.innerHTML=items.map(i=>'<li><b>'+i.kind+':</b> '+String(i.text).replace(/</g,'&lt;')+'</li>').join('')||'<li>No memory yet.</li>';
   const tip=$('brainTip'); if(tip)tip.textContent=items.length+' memory nodes — hover a glowing node to read it.'; }
 window._renderBrain=renderBrain;
 if($('brainRefresh'))$('brainRefresh').onclick=renderBrain;
 const cv=$('brainCanvas');
 if(cv)cv.addEventListener('mousemove',e=>{ const r=cv.getBoundingClientRect();
   const mx=(e.clientX-r.left)*760/r.width,my=(e.clientY-r.top)*420/r.height;
   const n=brainNodes.find(n=>Math.hypot(n.x-mx,n.y-my)<26); const tip=$('brainTip');
   if(tip)tip.textContent=n?(n.kind+': '+n.text):brainNodes.length+' memory nodes — hover a glowing node to read it.'; });
 document.querySelectorAll('[data-panel="brainPanel"]').forEach(b=>b.addEventListener('click',()=>setTimeout(renderBrain,80)));
 document.querySelectorAll('[data-panel="todayPanel"]').forEach(b=>b.addEventListener('click',()=>setTimeout(()=>window._todayHeadlines(),80)));
})();

// v6 self-diagnosis wiring
document.getElementById('healthRun')?.addEventListener('click',()=>window.FoyezHealth.runSelfCheck());
try{ window.FoyezHealth.watchOnce(); }catch{}

// v6: Esc rescue key (own implementation) — instantly stop speaking/activity
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){ try{speechSynthesis.cancel();}catch{} try{stopAssistant(true);}catch{} addLog('Stopped with Esc key'); }
});
