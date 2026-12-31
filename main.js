/* =====================================================================
   MOONSILVER: THE LONG NIGHT OF HOLLOWMERE
   Single-file Three.js action game. No external assets: every texture,
   model, sound and effect is generated in code.
   ===================================================================== */
const $=id=>document.getElementById(id);
const TAU=Math.PI*2;
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const lerp=(a,b,t)=>a+(b-a)*t;
const damp=(a,b,k,dt)=>a+(b-a)*(1-Math.exp(-k*dt));
const rnd=(a=0,b=1)=>a+Math.random()*(b-a);
const pick=a=>a[(Math.random()*a.length)|0];
const angDiff=(a,b)=>{let d=(b-a)%TAU;if(d>Math.PI)d-=TAU;if(d<-Math.PI)d+=TAU;return d};
const eIn=t=>t*t, eOut=t=>1-(1-t)*(1-t), eIO=t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;
const mulberry=a=>()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};

let viaMap=true;
async function loadThree(){
  try{return await import('three')}catch(e){console.warn('import map failed',e);viaMap=false}
  for(const u of ['https://unpkg.com/three@0.165.0/build/three.module.js','https://cdn.jsdelivr.net/npm/three@0.165.0/build/three.module.js']){
    try{return await import(u)}catch(e){console.warn(e)}
  }
  throw new Error('Could not load the 3D engine. Check your connection and reload.');
}
async function loadFx(){
  if(!viaMap)return null;
  try{
    const m=await Promise.all([
      import('three/addons/postprocessing/EffectComposer.js'),
      import('three/addons/postprocessing/RenderPass.js'),
      import('three/addons/postprocessing/UnrealBloomPass.js'),
      import('three/addons/postprocessing/OutputPass.js'),
      import('three/addons/postprocessing/ShaderPass.js'),
      import('three/addons/shaders/FXAAShader.js'),
      import('three/addons/environments/RoomEnvironment.js')]);
    return {EffectComposer:m[0].EffectComposer,RenderPass:m[1].RenderPass,UnrealBloomPass:m[2].UnrealBloomPass,
      OutputPass:m[3].OutputPass,ShaderPass:m[4].ShaderPass,FXAAShader:m[5].FXAAShader,RoomEnvironment:m[6].RoomEnvironment};
  }catch(e){console.warn('Post-processing unavailable, using plain rendering',e);return null}
}

try{
const THREE=await loadThree();
const FX=await loadFx();
const V3=THREE.Vector3;

/* ---------------------------------------------------------------------
   AUDIO — synthesized with WebAudio (no files)
   --------------------------------------------------------------------- */
const Snd=(()=>{
  let ctx=null,master=null,nbuf=null,muted=false,active=0;const MAXV=18,lastAt={},GAP={hit:.05,swing:.07,land:.12,jump:.08,shoot:.06,spawn:.08,die:.1,hurt:.1,dash:.1,pickup:.04,warn:.12,kick:.1,skid:.11,scrape:.15};
  const now=()=>ctx.currentTime;
  function init(){
    if(ctx)return;
    try{
      const AC=window.AudioContext||window.webkitAudioContext;try{ctx=new AC({latencyHint:'playback'})}catch(_){ctx=new AC()}
      master=ctx.createGain();master.gain.value=.5;
      const comp=ctx.createDynamicsCompressor();comp.threshold.value=-22;comp.knee.value=20;comp.ratio.value=4;comp.attack.value=.004;comp.release.value=.2;
      const lim=ctx.createDynamicsCompressor();lim.threshold.value=-3;lim.knee.value=0;lim.ratio.value=20;lim.attack.value=.001;lim.release.value=.08;
      master.connect(comp);comp.connect(lim);lim.connect(ctx.destination);
      const len=Math.floor(ctx.sampleRate*1.6);nbuf=ctx.createBuffer(1,len,ctx.sampleRate);
      const d=nbuf.getChannelData(0);for(let i=0;i<len;i++)d[i]=Math.random()*2-1;
      drone();
    }catch(e){ctx=null}
  }
  function resume(){if(ctx&&ctx.state==='suspended')ctx.resume()}
  function noise(t,dur,type,f0,f1,q,vol){
    if(active>=MAXV)return;active++;
    const s=ctx.createBufferSource();s.buffer=nbuf;s.onended=()=>{active--};
    const f=ctx.createBiquadFilter();f.type=type;f.Q.value=q;
    f.frequency.setValueAtTime(f0,t);f.frequency.exponentialRampToValueAtTime(Math.max(30,f1),t+dur);
    const g=ctx.createGain();g.gain.setValueAtTime(.0001,t);
    g.gain.exponentialRampToValueAtTime(vol,t+Math.min(.02,dur*.3));g.gain.exponentialRampToValueAtTime(.0001,t+dur);
    s.connect(f);f.connect(g);g.connect(master);s.start(t,Math.random()*Math.max(0,1.45-dur));s.stop(t+dur+.05);
  }
  function tone(t,dur,type,f0,f1,vol,det=0){
    if(active>=MAXV)return;active++;
    const o=ctx.createOscillator();o.onended=()=>{active--};o.type=type;o.detune.value=det;
    o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(Math.max(25,f1),t+dur);
    const g=ctx.createGain();g.gain.setValueAtTime(.0001,t);
    g.gain.exponentialRampToValueAtTime(vol,t+Math.min(.015,dur*.3));g.gain.exponentialRampToValueAtTime(.0001,t+dur);
    o.connect(g);g.connect(master);o.start(t);o.stop(t+dur+.05);
  }
  function drone(){
    const g=ctx.createGain();g.gain.value=.045;g.connect(master);
    for(const [f,d] of [[55,0],[82.4,6],[110.3,-8]]){
      const o=ctx.createOscillator();o.type='sine';o.frequency.value=f;o.detune.value=d;o.connect(g);o.start();
    }
    const lfo=ctx.createOscillator(),lg=ctx.createGain();lfo.frequency.value=.08;lg.gain.value=.02;lfo.connect(lg);lg.connect(g.gain);lfo.start();
  }
  const S={
    swing(h){const t=now();noise(t,h?.24:.15,'bandpass',h?500:900,h?1800:3400,1.3,h?.3:.22)},
    hit(h){const t=now(),j=1+(Math.random()-.5)*.16;noise(t,.18,'lowpass',3200*j,160,.8,h?.5:.36);tone(t,.2,'sine',(h?170:140)*j,45,h?.6:.45);noise(t,.06,'bandpass',2600*j,900,.9,h?.42:.3);tone(t,.14,'triangle',(h?330:270)*j,90,h?.34:.24);tone(t+.012,.1,'sawtooth',(h?200:240)*j,(h?120:150)*j,.1);
      tone(t,.07,'square',1900,800,.04)},
    kick(){const t=now();tone(t,.24,'sine',120,38,.8);noise(t,.1,'lowpass',2000,200,.8,.4)},
    dash(){const t=now();noise(t,.26,'highpass',500,4200,.7,.2)},
    skid(a){const t=now(),k=Math.max(.2,Math.min(1,a||.6));noise(t,.16,'bandpass',700+900*k,380+300*k,1.4,.07+.08*k)},
    scrape(){const t=now();noise(t,.22,'lowpass',2600,300,.9,.34);tone(t,.12,'sine',110,48,.3)},
    jump(){const t=now();tone(t,.14,'triangle',230,460,.1)},
    land(){const t=now();tone(t,.1,'sine',90,40,.3)},
    hurt(){const t=now();tone(t,.3,'sawtooth',230,55,.28);noise(t,.22,'lowpass',2400,200,.7,.45)},
    pulse(){const t=now();tone(t,.7,'sine',95,28,.9);noise(t,.6,'bandpass',300,3600,.9,.5);
      for(let i=0;i<4;i++)tone(t+i*.03,.5,'sine',700+i*330,1400+i*500,.04)},
    die(){const t=now();for(let k=0;k<4;k++)tone(t+k*.03,.28,'sine',rnd(1800,5200),rnd(900,2400),.05);
      noise(t,.35,'highpass',4200,900,.7,.28);tone(t,.3,'sine',130,50,.5)},
    perfect(){const t=now();tone(t,.4,'sine',784,784,.2);tone(t+.06,.5,'sine',1175,1175,.14);tone(t+.12,.6,'sine',1568,1568,.1)},
    pickup(){const t=now();[520,660,880].forEach((f,i)=>tone(t+i*.07,.2,'sine',f,f,.12))},
    spawn(){const t=now();tone(t,.55,'sine',180,960,.1);noise(t,.5,'bandpass',300,3000,1,.12)},
    barrier(){const t=now();tone(t,.5,'sine',55,140,.55);noise(t,.45,'bandpass',200,1600,1,.2)},
    open(){const t=now();tone(t,.6,'sine',140,55,.4);tone(t+.1,.5,'sine',523,784,.09)},
    boss(){const t=now();tone(t,1.3,'sawtooth',72,38,.34);tone(t,1.3,'sawtooth',108,57,.22,12);noise(t,1.2,'lowpass',900,90,.8,.4)},
    warn(){const t=now();tone(t,.1,'square',620,620,.035)},
    shoot(){const t=now();tone(t,.2,'sine',1000,320,.16);noise(t,.15,'bandpass',2400,800,1.5,.1)},
    select(){const t=now();tone(t,.08,'triangle',660,880,.09)},
    boon(){const t=now();[440,554,659,880].forEach((f,i)=>tone(t+i*.06,.4,'sine',f,f,.1))},
    win(){const t=now();[392,523,659,784,1047].forEach((f,i)=>tone(t+i*.12,1.1,'sine',f,f,.12))},
  };
  return {init,resume,get muted(){return muted},set muted(v){muted=v;if(master)master.gain.value=v?0:.5;if(typeof Music!=='undefined')Music.setMuted(v)},
    play(n,a){if(!ctx||muted)return;const t=ctx.currentTime,g=GAP[n]||0;if(g&&t-(lastAt[n]||-9)<g)return;lastAt[n]=t;try{S[n](a)}catch(e){}}};
})();

/* Theme music — loops under SFX at a typical game BGM level */
const Music=(()=>{
  let audio=null,started=false;
  const VOL=0.28; // sits under combat SFX (master SFX ~0.6)
  function ensure(){
    if(audio)return audio;
    audio=new Audio('theme-music.mp3');
    audio.loop=true;
    audio.volume=VOL;
    audio.preload='auto';
    return audio;
  }
  function start(){
    const a=ensure();
    if(Snd.muted){try{a.pause()}catch(_){}return}
    a.volume=VOL;
    const p=a.play();
    if(p&&p.catch)p.catch(()=>{});
    started=true;
  }
  function setMuted(m){
    if(!audio)return;
    if(m){try{audio.pause()}catch(_){}}
    else if(started){audio.volume=VOL;audio.play().catch(()=>{})}
  }
  return {start,setMuted,ensure,rate:r=>{if(audio)audio.playbackRate=r}};
})();

/* ---------------------------------------------------------------------
   RENDERER, SCENE, POST
   --------------------------------------------------------------------- */
let canvas=$('view');const fxc=$('fx'),fx2d=fxc.getContext('2d');
const coarse=matchMedia('(pointer:coarse)').matches;
let Q=coarse?1:2;                       // 2 = full, 1 = balanced, 0 = light
async function makeRenderer(){
  const tries=[
    {antialias:true,powerPreference:'high-performance'},
    {antialias:false,powerPreference:'default'},
    {antialias:false,powerPreference:'low-power',stencil:false},
    {antialias:false,powerPreference:'default',stencil:false,depth:true,premultipliedAlpha:false}
  ];
  let err=null;
  for(let round=0;round<3;round++){
    for(const opt of tries){
      try{return new THREE.WebGLRenderer(Object.assign({canvas},opt))}
      catch(e){
        err=e;console.warn('WebGL attempt failed',e);
        const n=document.createElement('canvas');n.id=canvas.id;n.className=canvas.className;
        canvas.parentNode.replaceChild(n,canvas);canvas=n;
      }
    }
    await new Promise(r=>setTimeout(r,600));
  }
  throw err;
}
const renderer=await makeRenderer();
let glLost=false;
const glBar=document.createElement('div');
glBar.style.cssText='position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:80;padding:10px 16px;background:rgba(8,10,20,.94);border:1px solid #ffb347;border-radius:8px;color:#ffe2b8;font:700 15px var(--ui);display:none;text-align:center';
glBar.textContent='Graphics were interrupted by your phone. Recovering… tap here to reload if it stays stuck.';
glBar.onclick=()=>location.reload();document.body.appendChild(glBar);
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();glLost=true;glBar.style.display='block'},false);
canvas.addEventListener('webglcontextrestored',()=>{
  glLost=false;glBar.style.display='none';
  try{if(FX){const pm=new THREE.PMREMGenerator(renderer);scene.environment=pm.fromScene(new FX.RoomEnvironment(),.04).texture}}catch(_){}
},false);
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.02;
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;

const scene=new THREE.Scene();
scene.background=new THREE.Color('#05060b');
scene.fog=new THREE.FogExp2('#070a15',0.016);
const camera=new THREE.PerspectiveCamera(44,1,.3,240);
camera.position.set(0,9.5,-6);

let composer=null,bloomPass=null,fxaaPass=null,gradePass=null;
if(FX){
  try{
    const pmrem=new THREE.PMREMGenerator(renderer);
    scene.environment=pmrem.fromScene(new FX.RoomEnvironment(),.04).texture;
    scene.environmentIntensity=.42;
    composer=new FX.EffectComposer(renderer);
    composer.addPass(new FX.RenderPass(scene,camera));
    bloomPass=new FX.UnrealBloomPass(new THREE.Vector2(256,256),.34,.45,.9);
    composer.addPass(bloomPass);
    composer.addPass(new FX.OutputPass());
    fxaaPass=new FX.ShaderPass(FX.FXAAShader);
    composer.addPass(fxaaPass);
    gradePass=new FX.ShaderPass({
      uniforms:{tDiffuse:{value:null},uTime:{value:0},uAb:{value:0},uHurt:{value:0}},
      vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader:`uniform sampler2D tDiffuse;uniform float uTime,uAb,uHurt;varying vec2 vUv;
        float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
        void main(){
          vec2 c=vUv-.5;vec2 off=c*uAb*(.4+dot(c,c)*2.);
          vec3 col=vec3(texture2D(tDiffuse,vUv-off).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,vUv+off).b);
          vec2 px=fwidth(vUv);
          vec3 bl=(texture2D(tDiffuse,vUv+vec2(px.x,0.)).rgb+texture2D(tDiffuse,vUv-vec2(px.x,0.)).rgb+texture2D(tDiffuse,vUv+vec2(0.,px.y)).rgb+texture2D(tDiffuse,vUv-vec2(0.,px.y)).rgb)*.25;
          col+=(col-bl)*.5;
          float l=dot(col,vec3(.299,.587,.114));
          col=mix(vec3(l),col,1.1);
          col=mix(col,col*col*(3.-2.*col),.45);
          col=mix(col,col*vec3(.93,1.0,1.09),1.-smoothstep(0.,.5,l));
          col=mix(col,col*vec3(1.08,1.0,.92),smoothstep(.45,1.,l));
          float v=1.-smoothstep(.25,.95,length(c)*1.25);
          col*=mix(.58,1.,v);
          col=mix(col,col*vec3(1.45,.3,.3),uHurt*smoothstep(.2,.9,length(c)*1.4));
          col+=(h(vUv*vec2(1731.,911.)+uTime)-.5)*.035;
          if(any(isnan(col))||any(isinf(col)))col=vec3(0.);gl_FragColor=vec4(max(col,0.),1.);}`
    });
    composer.addPass(gradePass);
  }catch(e){console.warn('composer init failed',e);composer=null}
}

/* ---- procedural textures ---- */
const mkCanvas=(w,h=w)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
const aniso=Math.min(8,renderer.capabilities.getMaxAnisotropy?renderer.capabilities.getMaxAnisotropy():1);
function texFrom(c,srgb=true){
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=aniso;
  if(srgb)t.colorSpace=THREE.SRGBColorSpace;return t;
}
function drawBricks(s,seed,bump){
  const c=mkCanvas(s),g=c.getContext('2d'),r=mulberry(seed);
  const rows=4,per=2,bw=s/per,bh=s/rows,m=s*.013;
  g.fillStyle=bump?'#000':'#090b12';g.fillRect(0,0,s,s);
  const col=[];for(let y=0;y<rows;y++){col[y]=[];for(let x=0;x<per;x++)col[y][x]={v:r(),t:r()}}
  for(let y=0;y<rows;y++){
    const off=(y%2)*bw/2;
    for(let x=-1;x<=per;x++){
      const cc=col[y][((x%per)+per)%per],bx=x*bw+off,by=y*bh;
      if(bump){const l=130+cc.v*110|0;g.fillStyle=`rgb(${l},${l},${l})`}
      else{const l=46+cc.v*32|0;g.fillStyle=`rgb(${l+(cc.t*10|0)},${l+5},${l+17})`}
      g.fillRect(bx+m,by+m,bw-2*m,bh-2*m);
      for(let i=0;i<46;i++){
        g.fillStyle=`rgba(0,0,0,${r()*.2})`;
        g.fillRect(bx+m+r()*(bw-2*m),by+m+r()*(bh-2*m),1+r()*4,1+r()*4);
      }
      if(!bump){
        g.fillStyle='rgba(190,205,255,.09)';g.fillRect(bx+m,by+m,bw-2*m,2);
        g.fillStyle='rgba(0,0,0,.28)';g.fillRect(bx+m,by+bh-m-3,bw-2*m,3);
        if(r()<.18){g.strokeStyle='rgba(0,0,0,.5)';g.lineWidth=1.5;g.beginPath();
          let px=bx+m+r()*(bw-2*m),py=by+m;g.moveTo(px,py);
          for(let k=0;k<4;k++){px+=r()*16-8;py+=bh/5;g.lineTo(px,py)}g.stroke()}
        if(r()<.1){g.fillStyle='rgba(120,90,220,.07)';g.fillRect(bx+m,by+m,bw-2*m,bh-2*m)}
      }
    }
  }
  return c;
}
function drawFloor(s,seed,bump){
  const c=mkCanvas(s),g=c.getContext('2d'),r=mulberry(seed),rows=8,bh=s/rows,bw=s/4;
  g.fillStyle=bump?'#000':'#14110d';g.fillRect(0,0,s,s);
  for(let y=0;y<rows;y++){const off=(y%2)*bw/2;
    for(let x=-1;x<5;x++){
      const v=r(),bx=x*bw+off,by=y*bh,m=s*.007+r()*2,j=r()*3;
      if(bump){const l=130+v*110|0;g.fillStyle=`rgb(${l},${l},${l})`}
      else{const l=78+v*38|0;g.fillStyle=`rgb(${l+8},${l},${l-14})`}
      g.beginPath();g.roundRect(bx+m,by+m,bw-2*m-j,bh-2*m,5+r()*5);g.fill();
      if(!bump){
        for(let i=0;i<40;i++){g.fillStyle=`rgba(${r()<.5?0:230},${r()<.5?0:220},${r()<.5?0:200},${r()*.07})`;g.fillRect(bx+r()*bw,by+r()*bh,1+r()*4,1+r()*2)}
        if(r()<.3){g.fillStyle='rgba(60,90,40,.18)';g.fillRect(bx+m,by+bh-m-4,bw-2*m,4)}
      }
    }
  }
  return c;
}
function drawRunes(){
  const w=256,h=512,c=mkCanvas(w,h),g=c.getContext('2d');
  g.fillStyle='#000';g.fillRect(0,0,w,h);
  g.strokeStyle='#8fd3ff';g.lineWidth=3;g.shadowColor='#8fd3ff';g.shadowBlur=10;
  for(const x of [52,204]){g.beginPath();g.moveTo(x,0);g.lineTo(x,h);g.stroke()}
  g.lineWidth=2;g.globalAlpha=.7;
  for(const x of [66,190]){g.beginPath();g.moveTo(x,0);g.lineTo(x,h);g.stroke()}
  g.globalAlpha=1;g.lineWidth=3;
  // central diamond with a crack through it (the mirror)
  g.beginPath();g.moveTo(128,150);g.lineTo(176,256);g.lineTo(128,362);g.lineTo(80,256);g.closePath();g.stroke();
  g.beginPath();g.moveTo(104,200);g.lineTo(136,246);g.lineTo(118,290);g.lineTo(152,330);g.stroke();
  g.lineWidth=2;
  for(let i=0;i<5;i++){const y=20+i*26;g.beginPath();g.moveTo(52,y);g.lineTo(66,y+10);g.lineTo(52,y+20);g.stroke();
    g.beginPath();g.moveTo(204,y);g.lineTo(190,y+10);g.lineTo(204,y+20);g.stroke()}
  for(let i=0;i<5;i++){const y=392+i*26;g.beginPath();g.moveTo(52,y);g.lineTo(66,y+10);g.lineTo(52,y+20);g.stroke();
    g.beginPath();g.moveTo(204,y);g.lineTo(190,y+10);g.lineTo(204,y+20);g.stroke()}
  return c;
}
function drawBanner(){
  const w=128,h=320,c=mkCanvas(w,h),g=c.getContext('2d');
  const gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,'#3b1630');gr.addColorStop(1,'#1a0c22');
  g.fillStyle=gr;g.beginPath();g.moveTo(0,0);g.lineTo(w,0);g.lineTo(w,h-34);g.lineTo(w/2,h);g.lineTo(0,h-34);g.closePath();g.fill();
  g.strokeStyle='#c8a85a';g.lineWidth=3;g.beginPath();g.moveTo(8,8);g.lineTo(w-8,8);g.lineTo(w-8,h-46);g.lineTo(w/2,h-14);g.lineTo(8,h-46);g.closePath();g.stroke();
  g.strokeStyle='#e8d7a0';g.lineWidth=2.5;
  g.beginPath();g.moveTo(64,80);g.lineTo(98,150);g.lineTo(64,220);g.lineTo(30,150);g.closePath();g.stroke();
  g.strokeStyle='#ff6a8a';g.beginPath();g.moveTo(52,110);g.lineTo(70,150);g.lineTo(58,176);g.lineTo(76,200);g.stroke();
  g.fillStyle='rgba(0,0,0,.25)';for(let i=0;i<60;i++)g.fillRect(Math.random()*w,Math.random()*h,1,10+Math.random()*30);
  return c;
}
function drawMirror(){
  const s=256,c=mkCanvas(s),g=c.getContext('2d'),r=mulberry(11);
  const gr=g.createLinearGradient(0,0,s,s);gr.addColorStop(0,'#c9d8ee');gr.addColorStop(.5,'#8aa0c0');gr.addColorStop(1,'#d8e4f6');
  g.fillStyle=gr;g.fillRect(0,0,s,s);
  g.strokeStyle='rgba(20,30,50,.55)';g.lineWidth=1.3;
  for(let k=0;k<7;k++){g.beginPath();let x=s*.5+r()*40-20,y=s*.5+r()*40-20;g.moveTo(x,y);
    const a=r()*TAU;for(let i=0;i<7;i++){x+=Math.cos(a+r()-.5)*28;y+=Math.sin(a+r()-.5)*28;g.lineTo(x,y)}g.stroke()}
  return c;
}
function drawBarrier(){
  const s=256,c=mkCanvas(s),g=c.getContext('2d');
  g.fillStyle='#000';g.fillRect(0,0,s,s);
  for(let x=0;x<s;x+=8){g.fillStyle=`rgba(255,255,255,${.04+((x*7)%13)/13*.16})`;g.fillRect(x,0,3,s)}
  g.strokeStyle='rgba(255,255,255,.35)';g.lineWidth=1.5;
  for(let y=0;y<s;y+=32){for(let x=0;x<s;x+=36){g.beginPath();
    for(let k=0;k<6;k++){const a=k/6*TAU+Math.PI/6;const px=x+(y/32%2?18:0)+Math.cos(a)*16,py=y+Math.sin(a)*16;k?g.lineTo(px,py):g.moveTo(px,py)}g.closePath();g.stroke()}}
  return c;
}
function drawRing(){
  const s=128,c=mkCanvas(s),g=c.getContext('2d');
  const gr=g.createRadialGradient(64,64,0,64,64,64);
  gr.addColorStop(0,'rgba(255,255,255,.0)');gr.addColorStop(.55,'rgba(255,255,255,.07)');
  gr.addColorStop(.82,'rgba(255,255,255,.28)');gr.addColorStop(.9,'rgba(255,255,255,.95)');gr.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle=gr;g.fillRect(0,0,s,s);return c;
}
function drawPortal(){
  const s=256,c=mkCanvas(s),g=c.getContext('2d');
  g.fillStyle='#000';g.fillRect(0,0,s,s);
  const gr=g.createRadialGradient(128,128,0,128,128,128);gr.addColorStop(0,'rgba(255,255,255,.95)');gr.addColorStop(.35,'rgba(181,140,255,.6)');gr.addColorStop(1,'rgba(40,20,120,0)');
  g.fillStyle=gr;g.fillRect(0,0,s,s);
  g.lineWidth=3;
  for(let k=0;k<14;k++){g.strokeStyle=`rgba(200,220,255,${.15+Math.random()*.35})`;g.beginPath();
    for(let t=0;t<40;t++){const a=k/14*TAU+t*.08,rr=8+t*3;const x=128+Math.cos(a)*rr,y=128+Math.sin(a)*rr;t?g.lineTo(x,y):g.moveTo(x,y)}g.stroke()}
  return c;
}
const T={
  brick:texFrom(drawBricks(512,3,false)),brickB:texFrom(drawBricks(512,3,true),false),
  floor:texFrom(drawFloor(512,5,false)),floorB:texFrom(drawFloor(512,5,true),false),
  runes:texFrom(drawRunes()),banner:texFrom(drawBanner()),mirror:texFrom(drawMirror()),
  barrier:texFrom(drawBarrier()),ring:texFrom(drawRing()),portal:texFrom(drawPortal())
};
T.banner.wrapS=T.banner.wrapT=THREE.ClampToEdgeWrapping;

/* ---------------------------------------------------------------------
   PARTICLES (one draw call) + pooled glow lights
   --------------------------------------------------------------------- */
const MAXP=1000;
const P_pos=new Float32Array(MAXP*3),P_col=new Float32Array(MAXP*4),P_siz=new Float32Array(MAXP);
const P_vel=new Float32Array(MAXP*3),P_life=new Float32Array(MAXP),P_max=new Float32Array(MAXP);
const P_s0=new Float32Array(MAXP),P_s1=new Float32Array(MAXP),P_g=new Float32Array(MAXP),P_dr=new Float32Array(MAXP);
const P_c0=new Float32Array(MAXP*3),P_a=new Float32Array(MAXP);
let pHead=0;
const pGeo=new THREE.BufferGeometry();
pGeo.setAttribute('position',new THREE.BufferAttribute(P_pos,3).setUsage(THREE.DynamicDrawUsage));
pGeo.setAttribute('aCol',new THREE.BufferAttribute(P_col,4).setUsage(THREE.DynamicDrawUsage));
pGeo.setAttribute('aSize',new THREE.BufferAttribute(P_siz,1).setUsage(THREE.DynamicDrawUsage));
const pMat=new THREE.ShaderMaterial({
  transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{uScale:{value:600}},
  vertexShader:`attribute vec4 aCol;attribute float aSize;varying vec4 vC;uniform float uScale;
    void main(){vC=aCol;vec4 mv=modelViewMatrix*vec4(position,1.0);gl_PointSize=aSize*uScale/max(.1,-mv.z);gl_Position=projectionMatrix*mv;}`,
  fragmentShader:`varying vec4 vC;void main(){float r=length(gl_PointCoord-.5)*2.;float a=smoothstep(1.,0.,r);a*=a;gl_FragColor=vec4(vC.rgb,vC.a*a);}`
});
const pPoints=new THREE.Points(pGeo,pMat);pPoints.frustumCulled=false;pPoints.renderOrder=5;scene.add(pPoints);
function emit(x,y,z,vx,vy,vz,life,s0,s1,r,g,b,a,grav=0,drag=0){
  const i=pHead;pHead=(pHead+1)%MAXP;const j=i*3;
  P_pos[j]=x;P_pos[j+1]=y;P_pos[j+2]=z;P_vel[j]=vx;P_vel[j+1]=vy;P_vel[j+2]=vz;
  P_life[i]=life;P_max[i]=life;P_s0[i]=s0;P_s1[i]=s1;P_c0[j]=r;P_c0[j+1]=g;P_c0[j+2]=b;P_a[i]=a;P_g[i]=grav;P_dr[i]=drag;
}
function updateParticles(dt){
  for(let i=0;i<MAXP;i++){
    let l=P_life[i];
    if(l<=0){P_siz[i]=0;continue}
    l-=dt;P_life[i]=l;
    if(l<=0){P_siz[i]=0;P_col[i*4+3]=0;continue}
    const j=i*3,k=1-l/P_max[i],dr=Math.exp(-P_dr[i]*dt);
    P_vel[j]*=dr;P_vel[j+1]=P_vel[j+1]*dr-P_g[i]*dt;P_vel[j+2]*=dr;
    P_pos[j]+=P_vel[j]*dt;P_pos[j+1]+=P_vel[j+1]*dt;P_pos[j+2]+=P_vel[j+2]*dt;
    P_siz[i]=P_s0[i]+(P_s1[i]-P_s0[i])*k;
    const f=(k<.1?k/.1:1)*(1-k);
    P_col[i*4]=P_c0[j];P_col[i*4+1]=P_c0[j+1];P_col[i*4+2]=P_c0[j+2];P_col[i*4+3]=P_a[i]*f;
  }
  pGeo.attributes.position.needsUpdate=true;pGeo.attributes.aCol.needsUpdate=true;pGeo.attributes.aSize.needsUpdate=true;
}
const hex=h=>[((h>>16)&255)/255,((h>>8)&255)/255,(h&255)/255];
function sparks(p,dx,dz,n,color,spd=9,size=.16){
  const [r,g,b]=hex(color);
  for(let i=0;i<n;i++){
    const a=rnd(0,TAU),u=rnd(-.2,1),s=spd*rnd(.35,1);
    emit(p.x,p.y,p.z,Math.cos(a)*s*.55+dx*s*.7,u*s*.8+2,Math.sin(a)*s*.55+dz*s*.7,rnd(.25,.6),size,size*.2,r,g,b,1,22,1.5);
  }
}
function burst(p,n,color,spd=5,size=.5,life=.7,up=1){
  const [r,g,b]=hex(color);
  for(let i=0;i<n;i++){const a=rnd(0,TAU),e=rnd(-.3,1),s=spd*rnd(.3,1);
    emit(p.x,p.y,p.z,Math.cos(a)*s,e*s*up,Math.sin(a)*s,life*rnd(.6,1),size,size*.15,r,g,b,.9,2,1.8)}
}
function dust(x,z,n,spread=1.2,col=[.55,.58,.7]){
  for(let i=0;i<n;i++){const a=rnd(0,TAU),s=rnd(.5,2.6)*spread;
    emit(x,.1,z,Math.cos(a)*s,rnd(.2,1.1),Math.sin(a)*s,rnd(.4,.8),.5,1.6,col[0],col[1],col[2],.28,-.4,2.4)}
}
const flashLight=new THREE.PointLight(0xffffff,0,16,2);scene.add(flashLight);
let flashI=0;
function lightFlash(x,y,z,color,intensity){flashLight.color.setHex(color);flashLight.position.set(x,y,z);flashI=Math.max(flashI,intensity)}

/* shared flat FX meshes: expanding rings, slash crescents */
const ringFxGeo=new THREE.RingGeometry(.9,1,56);ringFxGeo.rotateX(-Math.PI/2);
const fxRings=[];
for(let i=0;i<8;i++){
  const m=new THREE.Mesh(ringFxGeo,new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
  m.visible=false;m.renderOrder=4;scene.add(m);fxRings.push({m,t:0,dur:1,r0:0,r1:1,a:1});
}
function ringFx(x,z,r0,r1,dur,color,a=.9,y=.08){
  const o=fxRings.find(q=>!q.m.visible)||fxRings[0];
  o.t=0;o.dur=dur;o.r0=r0;o.r1=r1;o.a=a;o.m.position.set(x,y,z);o.m.material.color.setHex(color);o.m.visible=true;
}
const crescent=new THREE.Shape();crescent.moveTo(-1,0);crescent.quadraticCurveTo(0,1.2,1,0);crescent.quadraticCurveTo(0,.6,-1,0);
const crescGeo=new THREE.ShapeGeometry(crescent);
const fxSlash=[];
for(let i=0;i<6;i++){
  const m=new THREE.Mesh(crescGeo,new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
  m.visible=false;m.renderOrder=6;scene.add(m);fxSlash.push({m,t:0,dur:.18,s:2});
}
function slashMark(p,roll,size,color){
  const o=fxSlash.find(q=>!q.m.visible)||fxSlash[0];
  o.t=0;o.s=size;o.m.position.copy(p);o.m.lookAt(camera.position);o.m.rotateZ(roll);
  o.m.material.color.setHex(color);o.m.visible=true;
}
function updateFlatFx(dt){
  for(const o of fxRings){if(!o.m.visible)continue;o.t+=dt;const k=o.t/o.dur;
    if(k>=1){o.m.visible=false;continue}
    const r=lerp(o.r0,o.r1,eOut(k));o.m.scale.set(r,1,r);o.m.material.opacity=o.a*(1-k)}
  for(const o of fxSlash){if(!o.m.visible)continue;o.t+=dt;const k=o.t/o.dur;
    if(k>=1){o.m.visible=false;continue}
    const s=o.s*(.7+eOut(k)*.5);o.m.scale.set(s,s*.8,s);o.m.material.opacity=(1-k)*(1-k)}
}

/* ---------------------------------------------------------------------
   MATERIALS
   --------------------------------------------------------------------- */
const MAT={
  wall:new THREE.MeshStandardMaterial({map:T.brick,bumpMap:T.brickB,bumpScale:2.4,roughness:.93,metalness:.02,color:0xffffff}),
  floor:new THREE.MeshStandardMaterial({map:T.floor,bumpMap:T.floorB,bumpScale:1.6,roughness:.5,metalness:.15,color:0xffffff}),
  stone:new THREE.MeshStandardMaterial({map:T.brick,bumpMap:T.brickB,bumpScale:2,roughness:.85,metalness:.04,color:0xe4eaf8}),
  dark:new THREE.MeshStandardMaterial({color:0x0c0e16,roughness:1,metalness:0}),
  wood:new THREE.MeshStandardMaterial({color:0x2d2018,roughness:.9}),
  iron:new THREE.MeshStandardMaterial({color:0x4a5260,roughness:.45,metalness:.85}),
  runes:new THREE.MeshBasicMaterial({map:T.runes,transparent:true,opacity:.55,blending:THREE.AdditiveBlending,depthWrite:false,color:0x9fd8ff}),
  banner:new THREE.MeshStandardMaterial({map:T.banner,roughness:.95,side:THREE.DoubleSide}),
  mirror:new THREE.MeshStandardMaterial({map:T.mirror,color:0xb8c6e0,metalness:1,roughness:.1,envMapIntensity:1.6}),
  frame:new THREE.MeshStandardMaterial({color:0x6e5a32,roughness:.45,metalness:.8}),
  flame:new THREE.MeshBasicMaterial({color:new THREE.Color(3,1.5,.5)}),
  portal:new THREE.MeshBasicMaterial({map:T.portal,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,color:new THREE.Color(1.4,1.3,1.8)}),
};

/* geometry helpers */
function planeGeo(w,h,tile){const g=new THREE.PlaneGeometry(w,h),uv=g.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*w/tile,uv.getY(i)*h/tile);return g}
function boxGeo(w,h,d,tile=3){const g=new THREE.BoxGeometry(w,h,d),uv=g.attributes.uv;
  const dims=[[d,h],[d,h],[w,d],[w,d],[w,h],[w,h]];
  for(let f=0;f<6;f++)for(let i=0;i<4;i++){const k=f*4+i;uv.setXY(k,uv.getX(k)*dims[f][0]/tile,uv.getY(k)*dims[f][1]/tile)}
  return g}
function mergeGeos(list){
  const ps=[],ns=[],us=[];
  for(const g0 of list){const g=g0.index?g0.toNonIndexed():g0;ps.push(g.attributes.position.array);ns.push(g.attributes.normal.array);us.push(g.attributes.uv.array)}
  const cat=(arrs)=>{let n=0;for(const a of arrs)n+=a.length;const o=new Float32Array(n);let k=0;for(const a of arrs){o.set(a,k);k+=a.length}return o};
  const out=new THREE.BufferGeometry();
  out.setAttribute('position',new THREE.BufferAttribute(cat(ps),3));
  out.setAttribute('normal',new THREE.BufferAttribute(cat(ns),3));
  out.setAttribute('uv',new THREE.BufferAttribute(cat(us),2));
  return out;
}
function part(geo,x,y,z,rx=0,ry=0,rz=0,sx=1,sy=1,sz=1){
  const g=geo.clone();const m=new THREE.Matrix4().compose(new V3(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz)),new V3(sx,sy,sz));
  g.applyMatrix4(m);return g;
}

function drawYellowBricks(){
  const c=mkCanvas(256),g=c.getContext('2d'),r=mulberry(77);
  g.fillStyle='#4a3608';g.fillRect(0,0,256,256);
  for(let y=0;y<8;y++)for(let x=-1;x<4;x++){
    const ox=(y%2)*32,l=44+r()*14;
    g.fillStyle=`hsl(${42+r()*8},${80+r()*15}%,${l}%)`;
    g.beginPath();g.roundRect(x*64+ox+2,y*32+2,60,28,5);g.fill();
    g.fillStyle='rgba(255,240,150,.25)';g.fillRect(x*64+ox+6,y*32+5,40,3);
    g.fillStyle='rgba(60,40,0,.25)';g.fillRect(x*64+ox+4,y*32+24,54,4);
  }
  return c;
}
const T_YB=texFrom(drawYellowBricks());T_YB.wrapS=T_YB.wrapT=THREE.RepeatWrapping;
const MAT_YB=new THREE.MeshStandardMaterial({map:T_YB,emissiveMap:T_YB,emissive:0xffffff,emissiveIntensity:.1,roughness:.92,metalness:.02});
MAT_YB.onBeforeCompile=sh=>{const tone='dot(diffuseColor.rgb,vec3(.3,.6,.1))';
  sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\ndiffuseColor.rgb=vec3(.11,.17,.32)*'+tone+';')
    .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance=diffuseColor.rgb*.07;')};

/* ---------------------------------------------------------------------
   THE DUNGEON — every descent has its own map: rooms, corridors, loops
   The map is a grid. Walls are real: everything that moves is resolved
   against the grid in small steps, so nothing can pass through a wall.
   --------------------------------------------------------------------- */
const torches=[];          // {x,y,z,big,lit}
const obstacles=[];        // {x,z,hw,hd,h} low cover you can jump onto
/*GEN-BEGIN*/
const G=2,SS=18,WALL_H=11;           // G = world units per grid cell, SS = slot size in cells
function maxDisjoint(edges,s,t,n){
  const cap=Array.from({length:n},()=>new Int8Array(n));
  for(const e of edges){cap[e.a][e.b]+=1;cap[e.b][e.a]+=1}
  let flow=0;
  for(;;){
    const prev=new Array(n).fill(-1);prev[s]=s;const q=[s];
    while(q.length&&prev[t]<0){const u=q.shift();for(let v=0;v<n;v++)if(prev[v]<0&&cap[u][v]>0){prev[v]=u;q.push(v)}}
    if(prev[t]<0)break;
    for(let v=t;v!==s;v=prev[v]){cap[prev[v]][v]--;cap[v][prev[v]]++}
    flow++;
  }
  return flow;
}
function bfsPath(edges,s,t,n){
  const adj=Array.from({length:n},()=>[]);
  edges.forEach((e,i)=>{adj[e.a].push([e.b,i]);adj[e.b].push([e.a,i])});
  const prev=new Array(n).fill(-1),pe=new Array(n).fill(-1),depth=new Array(n).fill(-1);depth[s]=0;const q=[s];
  while(q.length){const u=q.shift();for(const [v,i] of adj[u])if(depth[v]<0){depth[v]=depth[u]+1;prev[v]=u;pe[v]=i;q.push(v)}}
  const rooms=[],eds=[];
  if(depth[t]>=0)for(let v=t;v!==s;v=prev[v]){rooms.push(v);eds.push(pe[v])}
  rooms.push(s);rooms.reverse();eds.reverse();
  return {rooms,eds,depth,reach:depth[t]>=0};
}
function genLayout(cfg,seed){
  const rnd=mulberry(seed),ri=(a,b)=>a+Math.floor(rnd()*(b-a+1));
  const shuf=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
  const pat=cfg.pat.map(s=>s.replace(/\s/g,''));
  const NR=pat.length,NC=Math.max(...pat.map(s=>s.length));
  const ss=cfg.ss||SS,rs=cfg.rs||[9,12],bsz=cfg.bs||14,stsz=cfg.st||12,big2=ss>20;
  const GW=NC*ss,GH=NR*ss;
  const open=new Uint8Array(GW*GH),rid=new Int16Array(GW*GH).fill(-1),cor=new Int16Array(GW*GH),shared=new Uint8Array(GW*GH),noFloor=new Uint8Array(GW*GH);
  const rooms=[],slot={};
  for(let i=0;i<NR;i++)for(let sc=0;sc<pat[i].length;sc++){
    const ch=pat[i][sc];if(ch==='.')continue;
    const sr=NR-1-i,boss=ch==='B',start=ch==='S';
    const w=boss?bsz:start?stsz:ri(rs[0],rs[1]),h=boss?bsz:start?stsz:ri(rs[0],rs[1]);
    const x0=sc*ss+((ss-w)>>1),y0=sr*ss+((ss-h)>>1);
    let cut=0;
    if(boss)cut=big2?4:3;else if(!start){const q=rnd();if(q<.3&&w>=10&&h>=10)cut=big2?3:2;else if(q<.5&&w>=12&&h>=12)cut=big2?4:3}
    const r={id:rooms.length,sc,sr,x0,y0,x1:x0+w-1,y1:y0+h-1,w,h,role:boss?'boss':start?'start':'c',cx:sc*ss+ss/2,cy:sr*ss+ss/2,cut,doors:[],items:[]};
    rooms.push(r);slot[sc+','+sr]=r;
    for(let y=r.y0;y<=r.y1;y++)for(let x=r.x0;x<=r.x1;x++){
      if(cut&&(x-r.x0<cut||r.x1-x<cut)&&(y-r.y0<cut||r.y1-y<cut))continue;
      open[y*GW+x]=1;rid[y*GW+x]=r.id;
    }
  }
  const n=rooms.length,S=rooms.find(r=>r.role==='start').id,B=rooms.find(r=>r.role==='boss').id;
  // candidate corridors: neighbours, plus straight chords across empty slots
  const cand=[];
  for(const a of rooms)for(const [dx,dy] of [[1,0],[0,1]]){
    let sc=a.sc+dx,sr=a.sr+dy,d=1;
    while(sc<NC&&sr<NR&&!slot[sc+','+sr]){sc+=dx;sr+=dy;d++}
    const b=slot[sc+','+sr];if(!b||d>3)continue;
    if((a.id===S&&b.id===B)||(a.id===B&&b.id===S))continue;
    cand.push({a:a.id,b:b.id,d,axis:dx?'h':'v'});
  }
  const par=Array.from({length:n},(_,i)=>i),find=x=>par[x]===x?x:(par[x]=find(par[x]));
  const touchB=e=>e.a===B||e.b===B;
  const sorted=cand.filter(e=>!touchB(e)).map(e=>({e,w:(e.d>1?6:0)+rnd()*3})).sort((p,q)=>p.w-q.w).map(p=>p.e);
  const chosen=[],rest=[];
  for(const e of sorted){const a=find(e.a),b=find(e.b);if(a!==b){par[a]=b;chosen.push(e)}else rest.push(e)}
  // the Great Mirror is a destination, never a thoroughfare: several doors lead in, none lead through
  const bossEdges=shuf(cand.filter(touchB));
  bossEdges.slice(0,Math.max(2,cfg.entrances||2)).forEach(e=>chosen.push(e));
  const extras=[];
  shuf(rest);rest.sort((p,q)=>(q.d>1)-(p.d>1));
  for(const e of rest){
    if(extras.length>=cfg.loops&&maxDisjoint(chosen,S,B,n)>=cfg.paths)break;
    chosen.push(e);extras.push(e);
  }
  const main=bfsPath(chosen,S,B,n);
  main.eds.forEach(i=>chosen[i].main=true);
  // carve corridors
  chosen.forEach((e,k)=>{
    const A=rooms[e.a],Bm=rooms[e.b];
    const big=Math.min(A.w,A.h,Bm.w,Bm.h)>=10&&!A.cut&&!Bm.cut;
    e.off=big?ri(-1,1):0;e.k=k;e.cells=[];
    if(e.axis==='h'){
      e.lane=A.cy+e.off;const xa=Math.min(A.cx,Bm.cx),xb=Math.max(A.cx,Bm.cx);
      for(let x=xa;x<=xb;x++)for(let y=e.lane-1;y<=e.lane+1;y++)mark(x,y,k,e);
    }else{
      e.lane=A.cx+e.off;const ya=Math.min(A.cy,Bm.cy),yb=Math.max(A.cy,Bm.cy);
      for(let y=ya;y<=yb;y++)for(let x=e.lane-1;x<=e.lane+1;x++)mark(x,y,k,e);
    }
  });
  function mark(x,y,k,e){
    const i=y*GW+x;
    if(rid[i]>=0&&open[i])return;
    if(open[i]&&cor[i]&&cor[i]!==k+1)shared[i]=1;
    open[i]=1;cor[i]=k+1;e.cells.push(i);
  }
  // corridor-only centre line range
  for(const e of chosen){
    const lo=[],pts=[];
    if(e.axis==='h'){for(let x=0;x<GW;x++){const i=e.lane*GW+x;if(cor[i]===e.k+1&&rid[i]<0)pts.push(x)}}
    else{for(let y=0;y<GH;y++){const i=y*GW+e.lane;if(cor[i]===e.k+1&&rid[i]<0)pts.push(y)}}
    e.i0=pts[0];e.i1=pts[pts.length-1];e.len=pts.length;
    e.clean=e.cells.every(i=>!shared[i]);
  }
  // doors: corridor cells that touch a room interior
  for(const r of rooms){
    const groups={};
    for(let y=r.y0;y<=r.y1;y++)for(let x=r.x0;x<=r.x1;x++){
      if(rid[y*GW+x]!==r.id)continue;
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=GW||ny>=GH)continue;
        const j=ny*GW+nx;
        if(open[j]&&rid[j]<0&&cor[j]){
          const k=cor[j]-1;const g=groups[k]||(groups[k]={edge:k,cells:[],dir:{dx:-dx,dy:-dy}});
          if(!g.cells.some(c=>c.gx===nx&&c.gy===ny))g.cells.push({gx:nx,gy:ny});
        }
      }
    }
    r.doors=Object.values(groups);
  }
  // roles
  const others=rooms.filter(r=>r.role==='c');
  const deg=new Array(n).fill(0);for(const e of chosen){deg[e.a]++;deg[e.b]++}
  const dep=main.depth;
  const byVault=others.slice().sort((p,q)=>(deg[p.id]<=2?0:1)-(deg[q.id]<=2?0:1)+(rnd()-.5)*.8);
  const vaults=byVault.slice(0,cfg.vaults);vaults.forEach(r=>r.role='vault');
  const left=shuf(others.filter(r=>r.role==='c'));
  left.slice(0,cfg.shrines).forEach(r=>r.role='shrine');
  const combat=others.filter(r=>r.role==='c').sort((p,q)=>dep[p.id]-dep[q.id]);
  combat.forEach((r,i)=>{r.role='combat';r.encIdx=Math.min(5,Math.floor(i*6/combat.length))});
  // fragments: vaults first, then spread out
  const dist=(p,q)=>Math.hypot(p.cx-q.cx,p.cy-q.cy);
  const frag=vaults.slice(0,cfg.need);
  const pool=others.filter(r=>!frag.includes(r));
  while(frag.length<cfg.need&&pool.length){
    let best=-1,bd=-1;
    pool.forEach((r,i)=>{const d=Math.min(dist(r,rooms[S]),...frag.map(f=>dist(r,f)));if(d>bd){bd=d;best=i}});
    frag.push(pool.splice(best,1)[0]);
  }
  frag.forEach(r=>r.relic=true);
  // special rooms
  const pickRooms=(k,filter)=>shuf(others.filter(filter)).slice(0,k);
  pickRooms(cfg.dark||0,r=>true).forEach(r=>r.dark=true);
  pickRooms(cfg.flood||0,r=>true).forEach(r=>r.flood=true);
  if(cfg.floodBoss)rooms[B].flood=true;
  pickRooms(cfg.ambush||0,r=>r.role==='shrine'&&r.relic).forEach(r=>r.ambush=true);
  pickRooms(cfg.roomVent||0,r=>r.role==='combat').forEach(r=>r.vents=true);
  pickRooms(cfg.beltRoom||0,r=>r.role==='combat'&&!r.vents).forEach(r=>r.belts=true);
  // tele pairs
  const tele=[];
  const tcand=others.filter(r=>r.role!=='vault');
  for(let p=0;p<(cfg.tele||0);p++){
    let best=null;
    for(let t=0;t<40;t++){
      const a=tcand[Math.floor(rnd()*tcand.length)],b=tcand[Math.floor(rnd()*tcand.length)];
      if(a===b||a.padA||b.padA||a.pad||b.pad)continue;
      const d=bfsPath(chosen,a.id,b.id,n).depth[b.id];
      if(d>=3){best=[a,b];break}
    }
    if(best){best[0].pad=p+1;best[1].pad=p+1;tele.push({pair:p+1,a:best[0].id,b:best[1].id})}
  }
  // edge features go on loop edges only, never blocking the safe routes
  const feats=[];
  const fl=(cfg.edge||[]).slice();
  const okEdge=e=>e.clean&&e.a!==S&&e.b!==S&&e.a!==B&&e.b!==B;
  const cands=shuf(extras.filter(e=>e.clean)).concat(shuf(chosen.filter(e=>!extras.includes(e)&&okEdge(e))));
  const plainOf=(skip)=>chosen.filter(e=>!skip.includes(e));
  const blocked=[];
  for(const f of fl){
    const need=f==='crumble'?6:5,blocking=f==='secret';
    const ix=cands.findIndex(e=>e.len>=need&&(f==='secret'||f==='crumble'||okEdge(e)||extras.includes(e))&&!(blocking&&e.main));
    if(ix<0)continue;
    const e=cands[ix];
    if(blocking){const pl=plainOf(blocked.concat([e]));if(maxDisjoint(pl,S,B,n)<Math.min(2,cfg.paths))continue;const dd=bfsPath(pl.filter(q=>!touchB(q)),S,B,n).depth;if(dd.some((d,i)=>i!==B&&d<0))continue}
    cands.splice(ix,1);
    if(blocking)blocked.push(e);
    e.feat=f;feats.push({edge:e.k,type:f});
  }
  return {ss,GW,GH,open,rid,cor,shared,noFloor,rooms,edges:chosen,S,B,main,feats,tele,n,cfg,
    safePaths:maxDisjoint(plainOf(blocked),S,B,n),allPaths:maxDisjoint(chosen,S,B,n)};
}
/*GEN-END*/

const MAPS=[
 {pat:['##B#','####','####','#S#.'],need:4,loops:5,paths:2,vaults:2,shrines:2,edge:['secret','vent'],tele:2,seed:101},
 {pat:['#B##','#..#','#..#','S###'],need:4,loops:4,paths:2,vaults:2,shrines:2,edge:['vent','vent'],roomVent:3,seed:202},
 {pat:['..B#','####','#..#','#S#.'],need:5,loops:5,paths:2,vaults:2,shrines:1,edge:['gate','gate'],dark:3,seed:303},
 {pat:['B##.','#..#','#.##','#S#.'],need:5,loops:5,paths:2,vaults:1,shrines:1,edge:['crumble','crumble','gate'],tele:1,seed:404},
 {pat:['#B#.','###.','#.##','S###'],need:5,loops:3,paths:2,vaults:2,shrines:2,edge:['gate','secret','gate'],flood:0,floodBoss:false,seed:507},
 {pat:['.B#.','####','#.##','##S#'],need:5,loops:3,paths:2,vaults:2,shrines:1,edge:['belt','belt','vent','secret'],beltRoom:2,seed:606},
 {pat:['#B##','####','##.#','S##.'],need:5,loops:4,paths:2,vaults:2,shrines:3,edge:['secret','secret','gate'],dark:5,ambush:2,seed:751},
 {pat:['##B#','#..#','####','S#.#'],need:5,loops:4,paths:2,vaults:2,shrines:2,edge:['gate','crumble','belt','vent'],tele:1,roomVent:2,beltRoom:1,seed:808},
];

let LAY=null,rooms=[],OX=0,OZ=0,GW=1,GH=1,dyn=new Uint8Array(1),worldGroup=null,floodMask=null,hiddenMask=null;
const cellX=gx=>OX-(gx+.5)*G, cellZ=gy=>OZ+(gy+.5)*G;
const gxOf=x=>Math.floor((OX-x)/G), gyOf=z=>Math.floor((z-OZ)/G);
function blockedCell(gx,gy){if(gx<0||gy<0||gx>=GW||gy>=GH)return true;const i=gy*GW+gx;return !LAY.open[i]||dyn[i]>0}
function blockedAt(x,z){return blockedCell(gxOf(x),gyOf(z))}
function resolveGrid(pos,r){
  for(let it=0;it<4;it++){
    let moved=false;
    const gx0=gxOf(pos.x+r),gx1=gxOf(pos.x-r),gy0=gyOf(pos.z-r),gy1=gyOf(pos.z+r);
    for(let gy=gy0;gy<=gy1;gy++)for(let gx=gx0;gx<=gx1;gx++){
      if(!blockedCell(gx,gy))continue;
      const minx=OX-(gx+1)*G,maxx=OX-gx*G,minz=OZ+gy*G,maxz=OZ+(gy+1)*G;
      const cx=clamp(pos.x,minx,maxx),cz=clamp(pos.z,minz,maxz);
      const dx=pos.x-cx,dz=pos.z-cz,d2=dx*dx+dz*dz;
      if(d2<r*r){
        if(d2>1e-8){const d=Math.sqrt(d2),k=(r-d)/d;pos.x+=dx*k;pos.z+=dz*k}
        else{
          const l=pos.x-minx,rr=maxx-pos.x,b=pos.z-minz,t=maxz-pos.z,m=Math.min(l,rr,b,t);
          if(m===l)pos.x=minx-r;else if(m===rr)pos.x=maxx+r;else if(m===b)pos.z=minz-r;else pos.z=maxz+r;
        }
        moved=true;
      }
    }
    if(!moved)break;
  }
}
// move in small steps so even a dash or a big knockback can never skip over a wall
function slide(pos,dx,dz,r){
  const n=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))/.4)),sx=dx/n,sz=dz/n;
  for(let i=0;i<n;i++){pos.x+=sx;pos.z+=sz;resolveGrid(pos,r)}
}
function snapOpen(pos,r=.5){
  if(blockedAt(pos.x,pos.z)){
    const g0x=gxOf(pos.x),g0y=gyOf(pos.z);
    outer:for(let rad=1;rad<10;rad++)for(let dy=-rad;dy<=rad;dy++)for(let dx=-rad;dx<=rad;dx++){
      if(Math.max(Math.abs(dx),Math.abs(dy))!==rad)continue;
      if(!blockedCell(g0x+dx,g0y+dy)){pos.x=cellX(g0x+dx);pos.z=cellZ(g0y+dy);break outer}
    }
  }
  resolveGrid(pos,r);
}
function rayOpen(x,z,dx,dz,dist){          // furthest open point along a direction
  let t=0;const l=Math.hypot(dx,dz)||1;dx/=l;dz/=l;
  while(t<dist&&!blockedAt(x+dx*(t+.5),z+dz*(t+.5)))t+=.5;
  return Math.max(0,t-.4);
}
const clear3=(gx,gy)=>{for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){const x=gx+a,y=gy+b;if(x<0||y<0||x>=GW||y>=GH||!LAY.open[y*GW+x]||LAY.rid[y*GW+x]<0)return false}return true};
const roomAtPos=(x,z)=>{const gx=gxOf(x),gy=gyOf(z);if(gx<0||gy<0||gx>=GW||gy>=GH)return null;const id=LAY.rid[gy*GW+gx];return id>=0?rooms[id]:null};
const rp=(r,fx,fz)=>({x:r.wx-fx*r.w*G,z:r.wz+fz*r.h*G});
function spot(r,list){for(const [fx,fz] of list){const p=rp(r,fx,fz);if(clear3(gxOf(p.x),gyOf(p.z)))return p}return null}      // fx: +right on screen, fz: +up on screen
const setDyn=(cells,v)=>{for(const c of cells)dyn[c.gy*GW+c.gx]=v};
const inFlood=(x,z)=>{if(!floodMask)return false;const gx=gxOf(x),gy=gyOf(z);return gx>=0&&gy>=0&&gx<GW&&gy<GH&&floodMask[gy*GW+gx]>0};

/* ---- extra textures & materials ---- */
function drawCrack(){const s=256,c=mkCanvas(s),g=c.getContext('2d'),r=mulberry(9);g.fillStyle='#000';g.fillRect(0,0,s,s);g.strokeStyle='#fff';g.lineWidth=3;
  for(let k=0;k<8;k++){let x=r()*s,y=r()*s;g.beginPath();g.moveTo(x,y);for(let i=0;i<9;i++){x+=r()*52-26;y+=r()*52-26;g.lineTo(x,y)}g.stroke()}return c}
function drawBelt(){const c=mkCanvas(128),g=c.getContext('2d');g.fillStyle='#1c1612';g.fillRect(0,0,128,128);g.strokeStyle='rgba(255,170,70,.9)';g.lineWidth=10;g.lineJoin='round';
  for(let k=0;k<2;k++){g.beginPath();g.moveTo(14+k*64,24);g.lineTo(50+k*64,64);g.lineTo(14+k*64,104);g.stroke()}return c}
function drawNoise(s,contrast,grain){const c=mkCanvas(s),g=c.getContext('2d'),r=mulberry(grain*97+3),img=g.createImageData(s,s);
  for(let i=0;i<s*s;i++){const v=128+(r()-.5)*255*contrast;img.data[i*4]=img.data[i*4+1]=img.data[i*4+2]=v;img.data[i*4+3]=255}
  g.putImageData(img,0,0);return c}
T.crack=texFrom(drawCrack());T.belt=texFrom(drawBelt());
T.skinB=texFrom(drawNoise(128,.5,1),false);T.leatherB=texFrom(drawNoise(128,.95,2),false);
function drawRingMat(){const n=1024,c=mkCanvas(n),g=c.getContext('2d');
  g.fillStyle='#16294f';g.fillRect(0,0,n,n);
  for(let i=0;i<n;i+=64){g.fillStyle=(i/64)%2?'rgba(255,255,255,.035)':'rgba(0,0,0,.05)';g.fillRect(i,0,64,n)}
  g.strokeStyle='#e8ecff';g.lineWidth=14;g.strokeRect(46,46,n-92,n-92);
  g.strokeStyle='#c9302c';g.lineWidth=26;g.strokeRect(14,14,n-28,n-28);
  g.strokeStyle='rgba(232,236,255,.85)';g.lineWidth=12;g.beginPath();g.arc(n/2,n/2,300,0,Math.PI*2);g.stroke();
  g.fillStyle='rgba(201,48,44,.9)';g.beginPath();g.arc(n/2,n/2,236,0,Math.PI*2);g.fill();
  g.fillStyle='#f4f1e8';g.font='900 120px Cinzel,Georgia,serif';g.textAlign='center';g.textBaseline='middle';g.fillText('NIGHT',n/2,n/2-62);g.fillText('MARE',n/2,n/2+62);
  return c}
T.ringmat=texFrom(drawRingMat());
MAT.secret=new THREE.MeshStandardMaterial({map:T.brick,bumpMap:T.brickB,bumpScale:2,roughness:.9,color:0xffffff,emissive:0x66ccff,emissiveMap:T.crack,emissiveIntensity:.9});
MAT.tile=new THREE.MeshStandardMaterial({map:T.floor,bumpMap:T.floorB,bumpScale:1.2,roughness:.55,metalness:.1});
MAT.water=new THREE.MeshStandardMaterial({color:0x2a7fb0,transparent:true,opacity:.5,roughness:.1,metalness:.6,depthWrite:false});
MAT.beltM=new THREE.MeshBasicMaterial({map:T.belt,transparent:true,opacity:.85});
MAT.floor.vertexColors=true;
MAT.ringMat=new THREE.MeshStandardMaterial({map:T.ringmat,roughness:.62,metalness:.04});
MAT.apron=new THREE.MeshStandardMaterial({color:0x0e1220,roughness:.95});
/* walls that stand between the camera and the hero are cut down, so you always see yourself */
const CUT={cam:new THREE.Vector2(),end:new THREE.Vector2()};
MAT.wall.side=THREE.DoubleSide;
MAT.wall.onBeforeCompile=sh=>{
  sh.uniforms.uCam={value:CUT.cam};sh.uniforms.uEnd={value:CUT.end};
  // The cut-away is done per pixel (discard everything above a cap height). Moving vertices instead stretched the big
  // wall faces into huge slanted sheets right in front of the lens.
  sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vWP;')
    .replace('#include <begin_vertex>','#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.0)).xyz;');
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform vec2 uCam;uniform vec2 uEnd;varying vec3 vWP;')
    .replace('#include <map_fragment>',`#include <map_fragment>
    {vec2 cell=floor((vWP.xz+9.)/18.);float h=fract(sin(dot(cell,vec2(12.9898,78.233)))*43758.5453);
     vec3 tint=h<.25?vec3(.72,.82,1.12):h<.5?vec3(1.1,.9,.78):h<.75?vec3(.78,1.,.9):vec3(.95,.84,1.08);
     diffuseColor.rgb*=tint;
     float patchy=sin(vWP.x*.71+sin(vWP.z*.43)*2.)*sin(vWP.z*.67+vWP.y*.9);
     diffuseColor.rgb*=.86+.22*patchy;
     float moss=(1.-smoothstep(.2,2.2,vWP.y+patchy*.8));
     diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.5,.85,.55),moss);}`)
    .replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
    {vec2 wp=vWP.xz;vec2 ab=uEnd-uCam;float L=max(dot(ab,ab),.0001);float tt=clamp(dot(wp-uCam,ab)/L,0.,1.);
     float dd=length(wp-(uCam+ab*tt));float kk=1.-smoothstep(1.9,3.2,dd);
     float capL=mix(100.,max(.9,2.1-1.4*tt),kk);
     float dc=length(wp-uCam);
     float capN=mix(100.,mix(0.,2.1,smoothstep(.8,2.0,dc)),1.-smoothstep(1.8,2.6,dc));
     if(vWP.y>min(capL,capN))discard;}`)
    .replace('#include <dithering_fragment>','#include <dithering_fragment>\n    if(!gl_FrontFacing)gl_FragColor=vec4(diffuseColor.rgb*.4,1.0);');   // the inside of a cut wall reads as dark solid stone
};
const barMats=[];             // door-seal materials (recoloured per theme)
function geoFrom(P,N,U,C){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(P),3));g.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(N),3));g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(U),2));if(C)g.setAttribute('color',new THREE.BufferAttribute(new Float32Array(C),3));return g}
function pushQuad(P,N,U,C,a,b,c,d,n,ua,ub,uc,ud,col){
  for(const v of [a,b,d,b,c,d]){P.push(v[0],v[1],v[2]);N.push(n[0],n[1],n[2])}
  for(const u of [ua,ub,ud,ub,uc,ud])U.push(u[0],u[1]);
  if(C)for(let i=0;i<6;i++)C.push(col[0],col[1],col[2]);
}
function disposeWorld(){
  if(worldGroup){
    scene.remove(worldGroup);
    worldGroup.traverse(o=>{if(o.geometry&&!o.userData.keepGeo)o.geometry.dispose();if(o.material&&o.userData.ownMat)o.material.dispose()});
    worldGroup=null;
  }
  torches.length=0;obstacles.length=0;barMats.length=0;
}
const FT={tele:[],vent:[],gate:[],crumble:[],belt:[],secret:[],lastSafe:{x:0,z:0,t:0}};
let MM=null;                 // minimap state

function ringLayout(){
  const N=36,R=20,x0=8,y0=8;
  const open=new Uint8Array(N*N),rid=new Int16Array(N*N).fill(-1);
  for(let y=y0;y<y0+R;y++)for(let x=x0;x<x0+R;x++){open[y*N+x]=1;rid[y*N+x]=0}
  const room={id:0,sc:0,sr:0,x0,y0,x1:x0+R-1,y1:y0+R-1,w:R,h:R,role:'shrine',cx:N/2,cy:N/2,cut:0,doors:[],items:[],ring:true};
  return {ss:N,GW:N,GH:N,open,rid,cor:new Int16Array(N*N),shared:new Uint8Array(N*N),noFloor:new Uint8Array(N*N),rooms:[room],edges:[],S:0,B:0,
    main:{rooms:[0],eds:[],depth:[0],reach:true},feats:[],tele:[],n:1,cfg:{need:0},safePaths:1,allPaths:1,ring:true};
}
function buildRingDecor(add,r){
  const xmin=OX-(r.x1+1)*G,xmax=OX-r.x0*G,zmin=OZ+r.y0*G,zmax=OZ+(r.y1+1)*G;
  // the mat
  {const f=new THREE.Mesh(new THREE.PlaneGeometry(xmax-xmin,zmax-zmin),MAT.ringMat);f.rotation.x=-Math.PI/2;f.position.set((xmin+xmax)/2,.01,(zmin+zmax)/2);f.receiveShadow=true;add(f)}
  // the apron and the dark hall around it
  {const f=new THREE.Mesh(new THREE.PlaneGeometry(xmax-xmin+22,zmax-zmin+22),MAT.apron);f.rotation.x=-Math.PI/2;f.position.set((xmin+xmax)/2,-.02,(zmin+zmax)/2);f.receiveShadow=true;add(f)}
  // posts, turnbuckle pads and three ropes a side
  const steel=new THREE.MeshStandardMaterial({color:0x9aa2b4,roughness:.35,metalness:.85}),padM=new THREE.MeshStandardMaterial({color:0xc9302c,roughness:.7});
  const ropeMats=[0xd33a35,0xf1f1f5,0xd33a35].map(c=>new THREE.MeshStandardMaterial({color:c,roughness:.5}));
  const ins=.16,corners=[[xmin+ins,zmin+ins],[xmax-ins,zmin+ins],[xmax-ins,zmax-ins],[xmin+ins,zmax-ins]];
  for(const [x,z] of corners){
    const post=new THREE.Mesh(new THREE.CylinderGeometry(.2,.22,3,12),steel);post.position.set(x,1.5,z);post.castShadow=true;add(post);
    for(const y of [.95,1.55,2.15]){const pd=new THREE.Mesh(new THREE.BoxGeometry(.55,.4,.55),padM);pd.position.set(x,y,z);add(pd)}
  }
  [.95,1.55,2.15].forEach((y,i)=>{
    for(let k=0;k<4;k++){
      const a=corners[k],b=corners[(k+1)%4],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
      const rope=new THREE.Mesh(new THREE.CylinderGeometry(.07,.07,len,8),ropeMats[i]);
      rope.position.set((a[0]+b[0])/2,y,(a[1]+b[1])/2);
      if(Math.abs(b[0]-a[0])>Math.abs(b[1]-a[1]))rope.rotation.z=Math.PI/2;else rope.rotation.x=Math.PI/2;
      rope.castShadow=true;add(rope);
    }
  });
  // the crowd: dark figures in tiers, far enough to never matter
  const WR2=mulberry(4242),crowd=[],cx=(xmin+xmax)/2,cz=(zmin+zmax)/2,hx=(xmax-xmin)/2,hz=(zmax-zmin)/2;
  for(let tier=0;tier<4;tier++){
    const off=9+tier*2.6,y=tier*.55;
    const nx=Math.floor((hx+off)*2/1.3),nz=Math.floor((hz+off)*2/1.3);
    const ring=[];
    for(let i=0;i<nx;i++){ring.push([cx-hx-off+i*1.3,cz-hz-off],[cx-hx-off+i*1.3,cz+hz+off])}
    for(let i=1;i<nz-1;i++){ring.push([cx-hx-off,cz-hz-off+i*1.3],[cx+hx+off,cz-hz-off+i*1.3])}
    for(const p of ring)if(WR2()<.8)crowd.push([p[0]+(WR2()-.5)*.5,y,p[1]+(WR2()-.5)*.5,.75+WR2()*.35]);
  }
  if(crowd.length){
    const geo=new THREE.CapsuleGeometry(.28,.8,3,8),mat=new THREE.MeshStandardMaterial({color:0x1a1d2c,roughness:1}),im=new THREE.InstancedMesh(geo,mat,crowd.length),m4=new THREE.Matrix4(),col=new THREE.Color();
    crowd.forEach((c,i)=>{m4.makeTranslation(c[0],c[1]+.9*c[3],c[2]);m4.scale(new V3(1,c[3],1));im.setMatrixAt(i,m4);col.setHSL(WR2()*.12+.58,.25,.06+WR2()*.07);im.setColorAt(i,col)});
    im.frustumCulled=false;add(im);
  }
  // hot white lights at the four corners, like the lights over a real ring
  for(const [x,z] of corners)torches.push({x:x+(x<cx?-1:1)*1.5,y:7,z:z+(z<cz?-1:1)*1.5,big:true,lit:true});
}
function buildWorld(li){
  disposeWorld();
  FT.tele=[];FT.vent=[];FT.gate=[];FT.crumble=[];FT.belt=[];FT.secret=[];
  const m=(NET.started&&NET.mode!=='dm'?MPMAP:MAPS)[li];
  const RINGMODE=NET.started&&NET.mode==='dm';
  LAY=RINGMODE?ringLayout():genLayout(m,NET.started?m.seed:DAILY||RUNSEED||m.seed);const RING=!!LAY.ring;GW=LAY.GW;GH=LAY.GH;rooms=LAY.rooms;dyn=new Uint8Array(GW*GH);
  const sr=rooms[LAY.S];
  OX=((sr.x0+sr.x1+1)/2)*G;OZ=10-((sr.y0+sr.y1+1)/2)*G;       // start room centre sits at world (0,10)
  const WR=mulberry(m.seed*31+7),wr=(a,b)=>a+WR()*(b-a);
  const SHR=['Shrine of Hours','The Quiet Chapel','Lantern Room',"Mourner's Alcove"];
  let vi=0,si=0;
  for(const r of rooms){
    r.wx=OX-((r.x0+r.x1+1)/2)*G;r.wz=OZ+((r.y0+r.y1+1)/2)*G;
    r.state='idle';r.items=[];r.seen=false;r.cleared=false;r.relicTaken=false;r.hasRelic=!!r.relic;r.locked=r.role==='boss';r.litN=0;r.braz=[];
    r.fights=r.role==='combat'||r.role==='vault'||r.role==='boss';
    r.hw=r.w*G/2;r.hd=r.h*G/2;
    for(const d of r.doors){d.target=0;d.a=0;d.secret=null;d.mesh=null;d.edgeObj=LAY.edges[d.edge]}
    if(r.role==='combat'){const def=LV.enc[r.encIdx];r.encDef={name:def[0],spawn:def[1].slice()};r.name=def[0]}
    else if(r.role==='vault'){r.name=HALL_NAMES[vi++%HALL_NAMES.length];r.roster=hallRoster(li,vi)}
    else if(r.role==='shrine'){r.name=SHR[si++%SHR.length];r.roster=hallRoster(li,1)}
    else if(r.role==='boss')r.name='The Great Mirror';
    else r.name='The Entrance';
  }
  assignMissions(li);
  worldGroup=new THREE.Group();scene.add(worldGroup);
  const add=(mesh,own)=>{mesh.userData.ownMat=!!own;worldGroup.add(mesh);return mesh};
  floodMask=new Uint8Array(GW*GH);hiddenMask=new Uint8Array(GW*GH);

  /* ---------- features that change the floor must come first ---------- */
  for(const e of LAY.edges){
    if(!e.feat)continue;
    const ax=e.axis,cl=idx=>ax==='h'?{gx:idx,gy:e.lane}:{gx:e.lane,gy:idx};
    const ptw=idx=>{const c=cl(idx);return {x:cellX(c.gx),z:cellZ(c.gy)}};
    if(e.feat==='crumble'){
      const cnt=Math.floor((e.len-2)/3);
      for(let t=0;t<cnt;t++){
        const s=e.i0+1+t*3,cells=[];
        for(let a=0;a<3;a++)for(let l=-1;l<=1;l++){const c=ax==='h'?{gx:s+a,gy:e.lane+l}:{gx:e.lane+l,gy:s+a};cells.push(c);LAY.noFloor[c.gy*GW+c.gx]=1}
        const p=ptw(s+1);
        FT.crumble.push({cells,x:p.x,z:p.z,hx:ax==='h'?3:3,hz:3,state:0,t:0,stand:0,mesh:null,pit:false});
      }
    }else if(e.feat==='gate'){
      const mid=(e.i0+e.i1)>>1,cells=[];
      for(let l=-1;l<=1;l++)cells.push(ax==='h'?{gx:mid,gy:e.lane+l}:{gx:e.lane+l,gy:mid});
      const p=ptw(mid);FT.gate.push({cells,x:p.x,z:p.z,ax,t0:WR()*8,a:1,mesh:null,closed:false});
    }else if(e.feat==='vent'){
      for(const f of [.33,.66]){const p=ptw(Math.round(e.i0+(e.i1-e.i0)*f));FT.vent.push({x:p.x,z:p.z,t:WR()*4.6,hit:false,mesh:null,glow:null})}
    }else if(e.feat==='belt'){
      const s=WR()<.5?1:-1,i0=e.i0+1,i1=e.i1-1;
      const a=ptw(i0),b=ptw(i1);
      const rect={x0:Math.min(a.x,b.x)-(ax==='h'?G/2:3*G/2),x1:Math.max(a.x,b.x)+(ax==='h'?G/2:3*G/2),z0:Math.min(a.z,b.z)-(ax==='h'?3*G/2:G/2),z1:Math.max(a.z,b.z)+(ax==='h'?3*G/2:G/2)};
      FT.belt.push({rect,dir:ax==='h'?{x:-s,z:0}:{x:0,z:s},len:Math.abs(i1-i0)+1,ax});
    }else if(e.feat==='secret'){
      const end=WR()<.5?rooms[e.a]:rooms[e.b],d=end.doors.find(q=>q.edge===e.k);
      if(d){
        let sx=0,sz=0;for(const c of d.cells){sx+=cellX(c.gx);sz+=cellZ(c.gy)}
        sx/=d.cells.length;sz/=d.cells.length;
        const alongX=Math.abs(d.dir.dx)===1;      // door sits in a wall that faces ±x(grid) → slab runs along z
        FT.secret.push({d,cells:d.cells,x:sx,z:sz,w:alongX?G:3*G,l:alongX?3*G:G,opened:false,mesh:null,edge:e});
        for(const c of e.cells)hiddenMask[c]=1;
      }
    }
  }
  for(const r of rooms){
    if(r.vents){for(const sx of [-1,1]){const p=spot(r,[[sx*.3,.22],[sx*.22,.2],[sx*.15,.28]]);if(p)FT.vent.push({x:p.x,z:p.z,t:WR()*4.6,hit:false,mesh:null,glow:null})}}
    if(r.belts){
      [[.2,-1],[-.2,1]].forEach(([fz,s])=>{const c=rp(r,0,fz),hw=r.w*G*.36;
        FT.belt.push({rect:{x0:c.x-hw,x1:c.x+hw,z0:c.z-3,z1:c.z+3},dir:{x:s,z:0},len:hw*2/G,ax:'h',room:r})});
    }
    if(r.flood){for(let y=r.y0;y<=r.y1;y++)for(let x=r.x0;x<=r.x1;x++)if(LAY.rid[y*GW+x]===r.id)floodMask[y*GW+x]=1}
  }

  /* ---------- floor ---------- */
  if(!RING){
    const P=[],N=[],U=[],C=[];
    const tint={start:[.95,1,1.1],combat:[1,.97,.97],vault:[1.15,1,.72],shrine:[.78,1.1,1],boss:[1,.72,.8]};
    for(let gy=0;gy<GH;gy++)for(let gx=0;gx<GW;gx++){
      const i=gy*GW+gx;if(!LAY.open[i]||LAY.noFloor[i])continue;
      const id=LAY.rid[i],c=id>=0?(tint[rooms[id].role]||[1,1,1]):[.84,.88,.96];
      const x1=OX-gx*G,x0=x1-G,z0=OZ+gy*G,z1=z0+G;
      pushQuad(P,N,U,C,[x0,0,z0],[x0,0,z1],[x1,0,z1],[x1,0,z0],[0,1,0],[x0/4,z0/4],[x0/4,z1/4],[x1/4,z1/4],[x1/4,z0/4],c);
    }
    const f=new THREE.Mesh(geoFrom(P,N,U,C),MAT.floor);f.receiveShadow=true;f.frustumCulled=false;add(f);
  }
  /* ---------- walls: only the faces you can ever see ---------- */
  if(!RING){
    const P=[],N=[],U=[],H=isVillage()?3.4:WALL_H,roofs=[];
    const dirs=[[1,0],[-1,0],[0,1],[0,-1]];
    for(let gy=0;gy<GH;gy++)for(let gx=0;gx<GW;gx++){
      if(LAY.open[gy*GW+gx])continue;
      let any=false;
      for(const [dx,dy] of dirs){
        const nx=gx+dx,ny=gy+dy;if(nx<0||ny<0||nx>=GW||ny>=GH||!LAY.open[ny*GW+nx])continue;
        any=true;
        const wdx=-dx,wdz=dy,cx=cellX(gx),cz=cellZ(gy),fx=cx+wdx*G/2,fz=cz+wdz*G/2;
        const ddx=wdz,ddz=-wdx,ax=fx-ddx*G/2,az=fz-ddz*G/2,bx=fx+ddx*G/2,bz=fz+ddz*G/2;
        const t0=(ax*ddx+az*ddz)/4,t1=t0+G/4;
        pushQuad(P,N,U,null,[ax,0,az],[bx,0,bz],[bx,H,bz],[ax,H,az],[wdx,0,wdz],[t0,0],[t1,0],[t1,H/4],[t0,H/4]);
      }
      if(any&&isVillage()){roofs.push([cellX(gx),cellZ(gy)])}
      else if(any){const x1=OX-gx*G,x0=x1-G,z0=OZ+gy*G,z1=z0+G;
        pushQuad(P,N,U,null,[x0,H,z0],[x0,H,z1],[x1,H,z1],[x1,H,z0],[0,1,0],[x0/4,z0/4],[x0/4,z1/4],[x1/4,z1/4],[x1/4,z0/4])}
    }
    const w=new THREE.Mesh(geoFrom(P,N,U),isVillage()?houseMat():MAT.wall);w.frustumCulled=false;add(w);
    if(roofs.length){const col=new THREE.Color(),m=new THREE.Object3D(),std=()=>new THREE.MeshStandardMaterial({color:0xffffff,roughness:.9,flatShading:true});
      const lists={up:[],gable:[],hip:[],flat:[],chim:[]},paint=[0xf2e2c4,0xd8a890,0xb8c8b0,0xc8b8d8,0xe8c878,0xa8c0d0],tiles=[0x8e3b30,0x34456a,0x6a4a30,0x3f5e50,0x7a3050];
      roofs.forEach(([x,z],i)=>{const h=Math.abs(Math.sin(x*12.9+z*78.2))*997%1,up=h>.62?1.3+h:0,top=H+up,turn=h>.5?Math.PI/2:0,t=tiles[i*7%5];
        if(up)lists.up.push([x,H+up/2,z,G*.94,up,G*.94,0,paint[i*5%6]]);
        const k=(i*3+Math.floor(h*9))%5;
        if(k<2)lists.gable.push([x,top+.55,z,1,1,1,turn,t]);else if(k<4)lists.hip.push([x,top+.8,z,1,.7+h,1,Math.PI/4,t]);else lists.flat.push([x,top+.15,z,G*1.02,.3,G*1.02,0,0x8a8078]);
        if(i%3===0)lists.chim.push([x+G*.22,top+1,z+G*.18,.4,1.4,.4,0,0x6e4438])});
      const gable=new THREE.CylinderGeometry(G*.66,G*.66,G*1.04,3);gable.rotateZ(Math.PI/2);gable.rotateX(-Math.PI/2);gable.scale(1,.62,1);
      const geo={up:new THREE.BoxGeometry(1,1,1),gable,hip:new THREE.ConeGeometry(G*.72,1.7,4),flat:new THREE.BoxGeometry(1,1,1),chim:new THREE.BoxGeometry(1,1,1)};
      for(const key in lists){const L=lists[key];if(!L.length)continue;const im=new THREE.InstancedMesh(geo[key],std(),L.length);
        L.forEach(([x,y,z,sx,sy,sz,ry,c],i)=>{m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.rotation.set(0,ry,0);m.updateMatrix();im.setMatrixAt(i,m.matrix);im.setColorAt(i,col.setHex(c))});im.frustumCulled=false;add(im)}}
  }
  /* ---------- the yellow brick road marks the plain way to the Great Mirror ---------- */
  if(!RING){
    const P=[],N=[],U=[],W=2.2,pts=[];
    const rs=LAY.main.rooms;
    for(let i=0;i<rs.length;i++){
      const A=rooms[rs[i]];pts.push([A.wx,A.wz]);
      if(i+1<rs.length){
        const B=rooms[rs[i+1]],e=LAY.edges[LAY.main.eds[i]];
        if(e.axis==='h'){const z=cellZ(e.lane);pts.push([A.wx,z],[B.wx,z])}else{const x=cellX(e.lane);pts.push([x,A.wz],[x,B.wz])}
      }
    }
    for(let i=0;i+1<pts.length;i++){
      const p=pts[i],q=pts[i+1];if(Math.abs(p[0]-q[0])<.01&&Math.abs(p[1]-q[1])<.01)continue;
      const x0=Math.min(p[0],q[0])-W/2,x1=Math.max(p[0],q[0])+W/2,z0=Math.min(p[1],q[1])-W/2,z1=Math.max(p[1],q[1])+W/2;
      pushQuad(P,N,U,null,[x0,.035,z0],[x0,.035,z1],[x1,.035,z1],[x1,.035,z0],[0,1,0],[x0/4,z0/4],[x0/4,z1/4],[x1/4,z1/4],[x1/4,z0/4]);
    }
    const y=new THREE.Mesh(geoFrom(P,N,U),MAT_YB);y.receiveShadow=true;y.frustumCulled=false;add(y);
  }
  /* ---------- water ---------- */
  {
    const P=[],N=[],U=[];
    for(let gy=0;gy<GH;gy++)for(let gx=0;gx<GW;gx++){if(!floodMask[gy*GW+gx])continue;
      const x1=OX-gx*G,x0=x1-G,z0=OZ+gy*G,z1=z0+G;
      pushQuad(P,N,U,null,[x0,.14,z0],[x0,.14,z1],[x1,.14,z1],[x1,.14,z0],[0,1,0],[0,0],[0,1],[1,1],[1,0])}
    if(P.length){const wm=new THREE.Mesh(geoFrom(P,N,U),MAT.water);wm.renderOrder=2;wm.frustumCulled=false;add(wm)}
  }
  /* ---------- room decals, braziers, wall torches, banners, mirrors ---------- */
  const roleCol={start:0x8fd3ff,combat:0xff7d96,vault:0xffd36b,shrine:0x7dffc0,boss:0xff4d6a};
  const decG=new THREE.PlaneGeometry(1,1);decG.rotateX(-Math.PI/2);
  for(const r of (RING?[]:rooms)){
    const mm=new THREE.Mesh(decG,new THREE.MeshBasicMaterial({map:T.ring,color:roleCol[r.role],transparent:true,opacity:.42,blending:THREE.AdditiveBlending,depthWrite:false}));
    const s=Math.min(r.w,r.h)*G*.62;mm.scale.set(s,1,s);mm.position.set(r.wx,.05,r.wz);mm.renderOrder=1;add(mm,true);
  }
  const brz=[];   // braziers
  const cand=[[.3,.3],[-.3,.3],[.3,-.3],[-.3,-.3],[.2,.4],[-.2,.4],[.2,-.4],[-.2,-.4],[.4,.1],[-.4,.1]];
  for(const r of (RING?[]:rooms)){
    let n=0;
    for(const [fx,fz] of cand){
      if(n>=4)break;
      const p=rp(r,fx,fz),gx=gxOf(p.x),gy=gyOf(p.z);
      if(!clear3(gx,gy))continue;
      const tn={x:p.x,y:1.95,z:p.z,big:true,lit:!r.dark,room:r};torches.push(tn);r.braz.push(tn);brz.push(tn);n++;
    }
  }
  if(brz.length){
    const base=new THREE.InstancedMesh(new THREE.CylinderGeometry(.35,.5,1.2,8),MAT.iron,brz.length),bowl=new THREE.InstancedMesh(new THREE.CylinderGeometry(.7,.4,.5,10),MAT.iron,brz.length),
      fl=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.3,1),MAT.flame,brz.length),mt=new THREE.Matrix4();
    brz.forEach((b,i)=>{mt.makeTranslation(b.x,.6,b.z);base.setMatrixAt(i,mt);mt.makeTranslation(b.x,1.45,b.z);bowl.setMatrixAt(i,mt);
      mt.makeTranslation(b.x,1.85,b.z);if(!b.lit)mt.scale(new V3(0,0,0));fl.setMatrixAt(i,mt);b.bi=i});
    base.frustumCulled=bowl.frustumCulled=fl.frustumCulled=false;add(base);add(bowl);add(fl);worldGroup.userData.flames=fl;
  }
  if(!RING){
    const tl=[];
    for(const e of LAY.edges){
      let k=0;
      for(let idx=e.i0+2;idx<=e.i1-2;idx+=7,k++){
        const sd=(k+e.k)%2?1:-1;
        if(e.axis==='h'){tl.push({x:cellX(idx),z:cellZ(e.lane)+sd*(1.5*G-.35)})}else{tl.push({x:cellX(e.lane)+sd*(1.5*G-.35),z:cellZ(idx)})}
      }
    }
    if(tl.length){
      const brGeo=mergeGeos([part(boxGeo(.14,.7,.14,2),0,0,0),part(boxGeo(.4,.12,.4,2),0,.4,0)]);
      const b=new THREE.InstancedMesh(brGeo,MAT.wood,tl.length),c=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.17,1),MAT.flame,tl.length),mt=new THREE.Matrix4();
      tl.forEach((t,i)=>{mt.makeTranslation(t.x,3.3,t.z);b.setMatrixAt(i,mt);mt.makeTranslation(t.x,3.95,t.z);c.setMatrixAt(i,mt);torches.push({x:t.x,y:3.95,z:t.z,big:false,lit:true})});
      b.frustumCulled=c.frustumCulled=false;add(b);add(c);
    }
  }
  if(!RING){
    const bn=[],mr=[],eul=new THREE.Euler(),q=new THREE.Quaternion(),one=new V3(1,1,1);let ci=0;
    const sides=[[0,1,0,-1],[0,-1,0,1],[1,0,-1,0],[-1,0,1,0]];     // [gridDx,gridDy, normal into room (grid)]
    for(const r of rooms){
      const cxg=(r.x0+r.x1)>>1,cyg=(r.y0+r.y1)>>1;
      for(const off of [-4,4])for(const [sx,sy] of sides){
        let gx,gy;
        if(sy!==0){gx=cxg+off;gy=sy>0?r.y1+1:r.y0-1}else{gy=cyg+off;gx=sx>0?r.x1+1:r.x0-1}
        if(gx<0||gy<0||gx>=GW||gy>=GH||LAY.open[gy*GW+gx])continue;
        const ix=gx-sx,iy=gy-sy;if(!LAY.open[iy*GW+ix])continue;
        const wdx=sx,wdz=-sy;                                    // from wall toward room, world
        const px=cellX(gx)+wdx*(G/2-.1),pz=cellZ(gy)+wdz*(G/2-.1);
        q.setFromEuler(eul.set(0,Math.atan2(wdx,wdz),0));
        const isMir=(ci++%2)===1;
        (isMir?mr:bn).push(new THREE.Matrix4().compose(new V3(px,isMir?4.6:6.2,pz),q,one));
      }
    }
    if(bn.length&&!isVillage()){const b=new THREE.InstancedMesh(new THREE.PlaneGeometry(1.7,4.6),MAT.banner,bn.length);bn.forEach((m4,i)=>b.setMatrixAt(i,m4));b.frustumCulled=false;add(b)}
    if(mr.length&&!isVillage()){const b=new THREE.InstancedMesh(new THREE.PlaneGeometry(2.6,6),MAT.mirror,mr.length);mr.forEach((m4,i)=>b.setMatrixAt(i,m4));b.frustumCulled=false;add(b)}
  }
  /* ---------- cover blocks you can fight around (and jump onto) ---------- */
  for(const r of rooms){
    if(r.role!=='combat'&&r.role!=='vault')continue;
    for(const sx of [-1,1]){
      const p=rp(r,sx*.3,0),w=wr(1.8,2.4),d=wr(1.8,2.4),h=wr(1.05,1.5);
      if(!clear3(gxOf(p.x),gyOf(p.z)))continue;
      const b=new THREE.Mesh(boxGeo(w,h,d,2.5),MAT.stone);b.position.set(p.x,h/2,p.z);b.castShadow=true;b.receiveShadow=true;add(b);
      const cp=new THREE.Mesh(boxGeo(w+.2,.14,d+.2,2),MAT.stone);cp.position.set(p.x,h+.07,p.z);add(cp);
      obstacles.push({x:p.x,z:p.z,hw:w/2+.1,hd:d/2+.1,h:h+.14});
    }
  }
  /* ---------- the Great Mirror: the one destination every route leads to ---------- */
  if(!RING){
    const r=rooms[LAY.B],zN=OZ+(r.y1+1)*G-1.4,gate=mergeGeos([part(boxGeo(2.2,13,2.2,3),-5,6.5,0),part(boxGeo(2.2,13,2.2,3),5,6.5,0),part(boxGeo(12.4,2.4,2.2,3),0,12,0),part(boxGeo(1.2,1.2,2.4,3),-5,.6,0),part(boxGeo(1.2,1.2,2.4,3),5,.6,0)]);
    const g=new THREE.Mesh(gate,MAT.stone);g.position.set(r.wx,0,zN);g.castShadow=true;add(g);
    const portal=new THREE.Mesh(new THREE.PlaneGeometry(8,10.5),MAT.portal);portal.position.set(r.wx,5.7,zN-.4);portal.renderOrder=2;add(portal);
    scene.userData.portal=portal;
    torches.push({x:r.wx-5.4,y:8,z:zN-2,big:true,lit:true},{x:r.wx+5.4,y:8,z:zN-2,big:true,lit:true});
  }
  if(RING)buildRingDecor(add,rooms[0]);
  /* ---------- door seals ---------- */
  const barG=new THREE.PlaneGeometry(G*3+.4,8);
  for(const r of rooms)for(const d of r.doors){
    const mat=new THREE.MeshBasicMaterial({map:T.barrier,color:new THREE.Color(.5,.9,1.6),transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide});
    mat.userData.gold=false;barMats.push(mat);
    const mesh=new THREE.Mesh(barG,mat);mesh.userData.keepGeo=true;
    let sx=0,sz=0;for(const c of d.cells){sx+=cellX(c.gx);sz+=cellZ(c.gy)}
    mesh.position.set(sx/d.cells.length,4,sz/d.cells.length);
    mesh.rotation.y=Math.abs(d.dir.dx)===1?Math.PI/2:0;mesh.visible=false;mesh.renderOrder=3;add(mesh,true);d.mesh=mesh;d.mat=mat;
  }
  /* ---------- features: meshes ---------- */
  for(const s of FT.secret){
    const mesh=new THREE.Mesh(boxGeo(s.w,WALL_H,s.l,4),MAT.secret);mesh.position.set(s.x,WALL_H/2,s.z);add(mesh);s.mesh=mesh;
    setDyn(s.cells,1);s.d.secret=s;
  }
  for(const g of FT.gate){
    const bars=[];for(let k=-3;k<=3;k++)bars.push(part(boxGeo(.22,5.4,.22,2),k*.9,2.7,0));
    bars.push(part(boxGeo(6.4,.4,.4,2),0,5.2,0),part(boxGeo(6.4,.3,.3,2),0,1.2,0));
    const mesh=new THREE.Mesh(mergeGeos(bars),MAT.iron);mesh.position.set(g.x,0,g.z);mesh.rotation.y=g.ax==='h'?Math.PI/2:0;mesh.castShadow=true;add(mesh);g.mesh=mesh;
  }
  for(const c of FT.crumble){
    const mesh=new THREE.Mesh(boxGeo(3*G-.04,.5,3*G-.04,3),MAT.tile);mesh.position.set(c.x,-.25,c.z);mesh.receiveShadow=true;add(mesh);c.mesh=mesh;
  }
  for(const v of FT.vent){
    const g=new THREE.Group();g.position.set(v.x,.06,v.z);
    const disc=new THREE.Mesh(new THREE.CircleGeometry(1.6,20),new THREE.MeshBasicMaterial({color:new THREE.Color(.5,.12,.04),transparent:true,opacity:.9}));disc.rotation.x=-Math.PI/2;g.add(disc);
    const ring=new THREE.Mesh(new THREE.RingGeometry(1.5,1.75,24),new THREE.MeshBasicMaterial({color:new THREE.Color(2,.8,.2),transparent:true,opacity:.7,blending:THREE.AdditiveBlending,depthWrite:false}));ring.rotation.x=-Math.PI/2;ring.position.y=.01;g.add(ring);
    add(g,true);v.mesh=disc;v.glow=ring;
  }
  for(const b of FT.belt){
    const tx=T.belt.clone();tx.needsUpdate=true;tx.wrapS=tx.wrapT=THREE.RepeatWrapping;
    const mat=MAT.beltM.clone();mat.map=tx;
    const lenW=Math.abs(b.dir.x)>0?(b.rect.x1-b.rect.x0):(b.rect.z1-b.rect.z0),widW=Math.abs(b.dir.x)>0?(b.rect.z1-b.rect.z0):(b.rect.x1-b.rect.x0);
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(lenW,widW),mat);mesh.geometry.rotateX(-Math.PI/2);
    tx.repeat.set(lenW/4,widW/4);
    mesh.position.set((b.rect.x0+b.rect.x1)/2,.06,(b.rect.z0+b.rect.z1)/2);mesh.rotation.y=Math.atan2(-b.dir.z,b.dir.x);mesh.renderOrder=1;
    add(mesh,true);b.mesh=mesh;b.tx=tx;
  }
  for(const tp of LAY.tele){
    const cols=[0xc59bff,0x7dffc0,0xffb36b];const col=cols[(tp.pair-1)%3];
    tp.pads=[tp.a,tp.b].map(id=>{
      const r=rooms[id],p=spot(r,[[0,.3],[0,.24],[.14,.2],[-.14,.2]])||rp(r,0,0),g=new THREE.Group();g.position.set(p.x,.07,p.z);
      const disc=new THREE.Mesh(new THREE.CircleGeometry(1.5,24),new THREE.MeshBasicMaterial({map:T.portal,color:new THREE.Color(1.6,1.6,1.6).multiplyScalar(1),transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
      disc.rotation.x=-Math.PI/2;disc.material.color.setHex(col);g.add(disc);
      const beam=new THREE.Mesh(new THREE.CylinderGeometry(.9,.9,7,12,1,true),new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:.16,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
      beam.position.y=3.5;g.add(beam);add(g,true);
      return {x:p.x,z:p.z,disc,beam,room:r};
    });
    tp.cd=0;tp.col=col;
  }
  buildItems(li,wr);
  // reset per-level run state
  relicsHeld=0;relicsNeeded=LAY.cfg.need;bossKilled=false;enc=null;encIdx=0;curRoom=null;
  if(P)P.surgeT=0;
  mmInit();
  discoverRoom(rooms[LAY.S]);
}

/* ---- level themes: every descent has its own light, fog and colour ---- */
const THEMES=[
  {bg:'#05060b',fog:'#070a15',fogD:.016,hemiSky:0x7f98d0,hemiGround:0x20202e,key:0xb4c6f5,torch:0xffa458,flame:[1,.52,.15],ember:[1,.8,.4],flameMat:[3,1.5,.5],tint:0xffffff,stoneTint:0xe4eaf8,rune:0x9fd8ff,barrier:[.5,.9,1.6],portal:[1.4,1.3,1.8],dust:[.7,.8,1]},
  {bg:'#0a0403',fog:'#150806',fogD:.017,hemiSky:0xd08a66,hemiGround:0x2a1410,key:0xffcfa8,torch:0xff7a30,flame:[1,.38,.08],ember:[1,.65,.25],flameMat:[3.4,1.2,.3],tint:0xffd8bc,stoneTint:0xffe0c8,rune:0xff9a50,barrier:[1.6,.8,.4],portal:[1.8,1.2,.6],dust:[1,.65,.35]},
  {bg:'#04100a',fog:'#06120d',fogD:.018,hemiSky:0x70d8a8,hemiGround:0x142018,key:0xbaffd8,torch:0x7dff9a,flame:[.4,1,.5],ember:[.7,1,.6],flameMat:[1,3,1.2],tint:0xd0ffe4,stoneTint:0xd8ffe8,rune:0x7dffb0,barrier:[.5,1.6,.9],portal:[.9,1.8,1.1],dust:[.6,1,.7]},
  {bg:'#07040f',fog:'#0b0618',fogD:.019,hemiSky:0xa078e0,hemiGround:0x1a1230,key:0xd4bcff,torch:0xc080ff,flame:[.8,.4,1],ember:[.9,.6,1],flameMat:[2.4,1,3.2],tint:0xe4d8ff,stoneTint:0xe8dcff,rune:0xd09bff,barrier:[1.2,.6,1.8],portal:[1.6,1.2,2.2],dust:[.85,.65,1]},
  {bg:'#02080f',fog:'#041420',fogD:.02,hemiSky:0x4aa0d0,hemiGround:0x0a1a28,key:0x9ad8ff,torch:0x4ac8ff,flame:[.2,.7,1],ember:[.5,.9,1],flameMat:[.6,1.8,3],tint:0xc8e8ff,stoneTint:0xc0e0ff,rune:0x4ac8ff,barrier:[.3,1,1.7],portal:[.6,1.4,2],dust:[.5,.8,1]},
  {bg:'#100202',fog:'#200505',fogD:.02,hemiSky:0xff4a30,hemiGround:0x300808,key:0xff9a80,torch:0xff3010,flame:[1,.2,.05],ember:[1,.4,.1],flameMat:[4,.8,.2],tint:0xffb0a0,stoneTint:0xff9080,rune:0xff3a20,barrier:[1.8,.4,.3],portal:[2,.6,.4],dust:[1,.4,.2]},
  {bg:'#0a0a0c',fog:'#121214',fogD:.022,hemiSky:0xb0b0c0,hemiGround:0x202024,key:0xddddE8,torch:0xe8e8ff,flame:[.9,.9,1],ember:[1,1,1],flameMat:[2.5,2.5,3],tint:0xe0e0ee,stoneTint:0xe8e8f4,rune:0xe0e0ff,barrier:[1,1,1.6],portal:[1.6,1.6,2],dust:[.9,.9,1]},
  {bg:'#050001',fog:'#0c0006',fogD:.024,hemiSky:0xff2060,hemiGround:0x20000c,key:0xff8aa8,torch:0xff1850,flame:[1,.1,.3],ember:[1,.3,.5],flameMat:[3.5,.4,1],tint:0xffa0b8,stoneTint:0xffb0c8,rune:0xff2060,barrier:[1.8,.3,.6],portal:[2,.4,.8],dust:[1,.3,.5]}
];
let TH=THEMES[0];
function applyTheme(t){
  TH=t;
  scene.background.set(t.bg);scene.fog.color.set(t.fog);scene.fog.density=t.fogD;
  hemi.color.setHex(t.hemiSky);hemi.groundColor.setHex(t.hemiGround);key.color.setHex(t.key);
  for(const o of torchLights)o.l.color.setHex(t.torch);
  MAT.flame.color.setRGB(t.flameMat[0],t.flameMat[1],t.flameMat[2]);
  MAT.wall.color.setHex(t.tint);MAT.floor.color.setHex(t.tint);MAT.stone.color.setHex(t.stoneTint);
  MAT.runes.color.setHex(t.rune);MAT.portal.color.setRGB(t.portal[0],t.portal[1],t.portal[2]);
  for(const b of barMats){const c=b.userData.gold?[2,1.5,.4]:t.barrier;b.color.setRGB(c[0],c[1],c[2])}
  MAT.tile.color.setHex(t.tint);
}

/* ---- lighting: moonlight + pooled torch lights that follow the action ---- */
const hemi=new THREE.HemisphereLight(0x7f98d0,0x20202e,.95);scene.add(hemi);
const key=new THREE.DirectionalLight(0xb4c6f5,2.3);key.castShadow=true;
key.shadow.camera.near=1;key.shadow.camera.far=60;key.shadow.camera.left=-20;key.shadow.camera.right=20;key.shadow.camera.top=20;key.shadow.camera.bottom=-20;
key.shadow.camera.updateProjectionMatrix();key.shadow.bias=-.0005;key.shadow.normalBias=.04;scene.add(key);scene.add(key.target);
const torchLights=[];
for(let i=0;i<4;i++){const l=new THREE.PointLight(0xffa458,46,22,2);scene.add(l);torchLights.push({l,base:85,tx:0,ty:3,tz:0})}
const heroLight=new THREE.PointLight(0x8fd3ff,12,10,2);scene.add(heroLight);
const rim=new THREE.DirectionalLight(0x7aa0ff,1.25);scene.add(rim);scene.add(rim.target);
const focus=new V3(0,0,6);
let lightClock=0;
function assignTorchLights(){
  const c=[];
  for(const t of torches){if(!t.lit)continue;const dx=t.x-focus.x,dz=t.z-focus.z,d=dx*dx+dz*dz;if(d<1100)c.push({t,d})}
  c.sort((a,b)=>a.d-b.d);
  torchLights.forEach((o,i)=>{const s=c[i];if(!s){o.base=0;return}o.tx=s.t.x;o.ty=s.t.y+.2;o.tz=s.t.z;o.base=s.t.big?120:85});
}
function updateLights(dt,t){
  rim.position.set(focus.x-5,14,focus.z+12);rim.target.position.set(focus.x,1,focus.z);
  lightClock-=dt;if(lightClock<=0){lightClock=.2;assignTorchLights()}
  torchLights.forEach((o,i)=>{
    o.l.position.x=damp(o.l.position.x,o.tx,10,dt);o.l.position.y=damp(o.l.position.y,o.ty,10,dt);o.l.position.z=damp(o.l.position.z,o.tz,10,dt);
    o.l.intensity=o.base*(.88+Math.sin(t*9+i*2.3)*.07+Math.sin(t*23+i)*.05);
  });
  key.position.set(focus.x+6,18,focus.z-8);key.target.position.set(focus.x,0,focus.z+3);
  heroLight.position.set(focus.x,3.2,focus.z-1);
  flashI=damp(flashI,0,11,dt);flashLight.intensity=flashI;
}
function emitTorchFire(dt,t){
  for(const tc of torches){
    if(!tc.lit)continue;{const dx=tc.x-focus.x,dz=tc.z-focus.z;if(dx*dx+dz*dz>1700)continue}
    const rate=tc.big?55:38;let n=dt*rate;
    while(n>0){if(Math.random()<n){
      const sz=tc.big?.75:.5;
      emit(tc.x+rnd(-.1,.1),tc.y+rnd(-.05,.15),tc.z+rnd(-.1,.1),rnd(-.25,.25),rnd(1.1,2.2),rnd(-.25,.25),rnd(.35,.7),sz,.08,TH.flame[0],TH.flame[1],TH.flame[2],.85,-.5,.6);
      if(Math.random()<.2)emit(tc.x,tc.y+.2,tc.z,rnd(-.6,.6),rnd(1.4,2.8),rnd(-.6,.6),rnd(1.2,2.2),.07,.03,TH.ember[0],TH.ember[1],TH.ember[2],1,-.3,.4);
    }n-=1}
  }
}
let dustClock=0;
function emitDust(dt){
  dustClock-=dt;if(dustClock>0)return;dustClock=.09;
  emit(focus.x+rnd(-12,12),rnd(.5,9),focus.z+rnd(-8,26),rnd(-.15,.15),rnd(-.05,.12),rnd(-.15,.15),rnd(4,7),.07,.05,TH.dust[0],TH.dust[1],TH.dust[2],.28,0,0);
}

/* ---------------------------------------------------------------------
   CHARACTERS — jointed rigs, authored poses, sword trails
   Facing is local +Z. The sword hand is on the character's right (-X).
   --------------------------------------------------------------------- */
const STY={
  // --- playable avatars ---
  wanderer:{gow:1,hero:true,mhair:'short',mhairCol:'#4a3020',scarf:'#a63a2a',bulk:1,pd:1.1,plate:1,cloth:'#2f4a6e',dark:'#1a2230',armor:'#6b4a2c',skin:'#f0d0ba',hood:'#1b2538',cape:'#5a6470',glow:0x8fd3ff,glowAmt:0,eye:0x4a6a8a,scale:.96,blade:'steel',bladeEm:0x5ab4ff,sword:1,ring:0x6fc6ff},
  warden:  {gow:1,hero:true,beard:'#120d0a',braidBeard:1,mhair:'bald',fur:'#4a3a2c',bulk:1.35,pd:1.7,plate:1,cloth:'#3a2c24',dark:'#1a130f',armor:'#b8894a',skin:'#3f281d',hood:'#2a2018',cape:'#8a2a18',glow:0xffa24a,glowAmt:0,eye:0x2a1a10,scale:1.12,blade:'steel',bladeEm:0xff9a3c,sword:1,ring:0xffa24a},
  shade:   {gow:1,hero:true,bulk:.78,pd:.88,cloth:'#1f2d27',dark:'#0c1210',armor:'#2f3f38',skin:'#6e4632',hood:'#16221d',cape:'#1f5a42',glow:0x5dffb0,glowAmt:0,eye:0x3a2418,scale:.86,blade:'steel',bladeEm:0x4dffb0,sword:1,ring:0x5dffb0,fem:1,hair:'#0e0a09',hairStyle:'pony',skirt:'short',hoodUp:1,bareArms:1},
  seer:    {gow:1,hero:true,bulk:.84,pd:.98,cloth:'#5a3a7a',dark:'#1e1230',armor:'#c9a23c',skin:'#9c6b4a',hood:'#2c1d45',cape:'#7a4bc4',glow:0xc59bff,glowAmt:0,eye:0x2a1a14,scale:.90,blade:'steel',bladeEm:0xc59bff,sword:1,ring:0xc59bff,fem:1,hair:'#14101a',hairStyle:'long',skirt:'long'},
  titan:{gow:1,helm:1,hero:true,bulk:1.55,pd:1.9,plate:1,cloth:'#2e2220',dark:'#150c12',armor:'#5a5f68',skin:'#b07650',hood:'#201018',cape:'#7a1620',glow:0xff5a4a,glowAmt:0,eye:0x3a2a1a,scale:1.28,blade:'steel',bladeEm:0xff6a3c,sword:1,ring:0xff6a50},
  phantom:{gow:1,mhair:'topknot',mhairCol:'#15100e',hero:true,bulk:.88,pd:1.0,cloth:'#2a5a66',dark:'#0a181e',armor:'#d8dfe4',skin:'#f4dccb',hood:'#102830',cape:'#e8e6df',glow:0x5ad8ff,glowAmt:0,eye:0x4a8a70,scale:.94,blade:'steel',bladeEm:0x5ad8ff,sword:1,ring:0x5ad8ff,skirt:'mid'},
  // --- enemies ---
  demon:{bulk:1.15,horns:1,cloth:'#3a0c10',dark:'#160405',armor:'#7a1018',skin:'#8a2020',hood:'#240608',cape:'#5a0a10',glow:0xff2a2a,glowAmt:.5,eye:0xffe060,scale:1.08,blade:'crimson',ring:0xff2a2a,shards:2},
  archdemon:{bulk:1.6,pd:1.9,plate:1,horns:2.2,wings:1.3,cloth:'#3a0808',dark:'#120203',armor:'#9a1a10',skin:'#8a2010',hood:'#200404',cape:'#6a0a08',glow:0xff3010,glowAmt:.6,eye:0xffe070,scale:1.7,blade:'steel',bladeEm:0xff3010,sword:1.5,ring:0xff3010,shards:3},
  fearDark:{bulk:1.5,pd:1.3,horns:1.4,cloth:'#060609',dark:'#020203',armor:'#15151f',skin:'#0c0c12',hood:'#030305',cape:'#0a0a10',glow:0x6a0a30,glowAmt:.5,eye:0xff2040,scale:1.65,blade:'heavy',ring:0xff2040,shards:0},
  fearDrown:{wings:.9,cloth:'#0e3a52',dark:'#041420',armor:'#2a8ab0',skin:'#7ab8c8',hood:'#0a2a3c',cape:'#0a4a6a',glow:0x4ac8ff,glowAmt:.55,eye:0xd8f8ff,scale:1.1,blade:'spectral',ring:0x4ac8ff,shards:5},
  fearAlone:{bulk:.8,cloth:'#c8c8d4',dark:'#44444e',armor:'#e8e8f2',skin:'#f0f0f6',hood:'#a0a0b0',cape:'#8a8a9a',glow:0xdcdcff,glowAmt:.35,eye:0x303040,scale:1.2,blade:'crimson',ring:0xdcdcff,shards:3},
  fearForget:{bulk:1.2,horns:.8,cloth:'#e0e0ea',dark:'#50505c',armor:'#f4f4fc',skin:'#f4f4fa',hood:'#b8b8c8',cape:'#9090a8',glow:0xffffff,glowAmt:.5,eye:0x202030,scale:1.45,blade:'spectral',ring:0xffffff,shards:6},
  bossDrown:{bulk:1.3,plate:1,helm:1,wings:1.1,cloth:'#0e3a52',dark:'#041420',armor:'#4ac8ff',skin:'#a6d8e8',hood:'#0a2a3c',cape:'#0a5a8a',glow:0x4ac8ff,glowAmt:.5,eye:0xc8f4ff,scale:1.75,blade:'steel',bladeEm:0x4ac8ff,sword:1.5,ring:0x4ac8ff,shards:6},
  bossHell:{bulk:1.7,pd:2,plate:1,horns:2.4,wings:1.5,cloth:'#3a0808',dark:'#120203',armor:'#9a1a10',skin:'#8a2010',hood:'#200404',cape:'#7a0a08',glow:0xff3010,glowAmt:.6,eye:0xffe070,scale:1.95,blade:'steel',bladeEm:0xff3010,sword:1.65,ring:0xff3010,shards:6},
  bossHollow:{bulk:1.5,horns:1.6,plate:1,cloth:'#d8d8e4',dark:'#40404c',armor:'#f0f0fa',skin:'#e8e8f0',hood:'#b0b0c4',cape:'#6a6a8a',glow:0xe0e0ff,glowAmt:.5,eye:0x101018,scale:1.9,blade:'mirror',sword:1.6,ring:0xe0e0ff,shards:8},
  bossThrone:{bulk:1.9,pd:2.4,plate:1,helm:1,horns:3,wings:1.8,cloth:'#1a0008',dark:'#080002',armor:'#40101c',skin:'#6a2030',hood:'#10000a',cape:'#5a0018',glow:0xff1850,glowAmt:.6,eye:0xffe0a0,scale:2.15,blade:'mirror',sword:1.85,ring:0xff1850,shards:8},
  caster:{cloth:'#1e3a44',dark:'#0e1c22',armor:'#4fa9b8',skin:'#a6d0d8',hood:'#102830',cape:'#1d6a7a',glow:0x59f0ff,glowAmt:.3,eye:0xc8ffff,scale:.95,blade:'spectral',ring:0x59f0ff,shards:4},
  bossEmber:{cloth:'#2a1410',dark:'#120807',armor:'#3a2a28',skin:'#8a5a40',hood:'#1a0e0c',cape:'#a8300f',glow:0xff7a30,glowAmt:.6,eye:0xffd070,scale:1.5,blade:'steel',bladeEm:0xff6a20,sword:1.4,ring:0xff7a30,shards:5},
  bossGloam:{cloth:'#cfd8c4',dark:'#3c4a3c',armor:'#e8efdc',skin:'#dfe8d2',hood:'#9aa88e',cape:'#2f6a3a',glow:0x7dff9a,glowAmt:.35,eye:0x9dffb0,scale:1.5,blade:'steel',bladeEm:0x7dff9a,sword:1.4,ring:0x7dff9a,shards:6},
  echo:  {bulk:1.18,pd:1.35,plate:1,cloth:'#3d2b63',dark:'#1d1433',armor:'#6a55a0',skin:'#9a86c0',hood:'#221a3f',cape:'#3b2370',glow:0xb58cff,glowAmt:.28,eye:0xe6d0ff,scale:1.08,blade:'spectral',ring:0xb58cff,shards:3},
  bulwark:{bulk:1.22,pd:1.4,plate:1,cloth:'#3a3d44',dark:'#1b1d22',armor:'#a08a54',skin:'#b0b4ba',hood:'#26282e',cape:'#5a4a2a',glow:0xffd37a,glowAmt:.22,eye:0xfff0c0,scale:1.14,blade:'spectral',ring:0xffd37a,shards:2},
  gorilla:{bulk:1.9,pd:2.4,cloth:'#2b2622',dark:'#14100e',armor:'#3a322c',skin:'#332c27',hood:'#1c1815',cape:'#1c1815',glow:0xffa060,glowAmt:.05,eye:0xff8a3a,scale:1.5,blade:'spectral',ring:0xff9a50,shards:0,noSword:1,noCape:1},
  gunner:{cloth:'#4a3626',dark:'#1e140c',armor:'#8a6a3a',skin:'#b8906e',hood:'#2a1c10',cape:'#5a3c20',glow:0xffa040,glowAmt:.08,eye:0xffd090,scale:1,blade:'spectral',ring:0xffa040,shards:0,noSword:1,noCape:1},
  duelist:{cloth:'#5c2437',dark:'#2a0f1a',armor:'#9a3b55',skin:'#c08aa0',hood:'#33101c',cape:'#7a1c3a',glow:0xff5d8a,glowAmt:.3,eye:0xffc0d2,scale:.95,blade:'crimson',ring:0xff5d8a,shards:3},
  brute: {cloth:'#3b3238',dark:'#1d181c',armor:'#7a6a70',skin:'#b09aa0',hood:'#2a2226',cape:'#4a2a22',glow:0xff9a4a,glowAmt:.22,eye:0xffd0a0,scale:1.28,blade:'heavy',ring:0xffa24a,shards:2},
  boss:  {cloth:'#d6d2e6',dark:'#58587a',armor:'#eceaf8',skin:'#efe8f5',hood:'#b8b2d4',cape:'#8a1d3a',glow:0xff3355,glowAmt:.35,eye:0xff4060,scale:1.5,blade:'mirror',ring:0xff4060,shards:6},
};

/* ---- pose vocabulary (joint angles in radians) ---- */
const NAMES=['bodyY','lean','hipYaw','hipRoll','chLean','chYaw','chRoll','headX','headY',
  'rShX','rShZ','rShY','rElX','rWrX','rWrZ','lShX','lShZ','lShY','lElX',
  'rHipX','rHipZ','rKnX','lHipX','lHipZ','lKnX','rAnkX','lAnkX'];
const IX={};NAMES.forEach((n,i)=>IX[n]=i);const NJ=NAMES.length;
const IDLE_O={bodyY:0,lean:.07,hipYaw:0,hipRoll:0,chLean:.03,chYaw:-.2,chRoll:0,headX:0,headY:.2,
  rShX:-.7,rShZ:.3,rShY:0,rElX:-1.2,rWrX:.55,rWrZ:0,lShX:-.45,lShZ:.4,lShY:0,lElX:-1.35,
  rHipX:.22,rHipZ:.08,rKnX:.35,lHipX:-.22,lHipZ:.08,lKnX:.3,rAnkX:0,lAnkX:0};
const IDLE=NAMES.map(n=>IDLE_O[n]);
const mk=o=>{const a=IDLE.slice();for(const k in o)a[IX[k]]=o[k];return a};

// Right-to-left horizontal slash
const W_RL=mk({lean:.02,hipYaw:-.5,chYaw:-.95,chRoll:-.08,headY:.9,bodyY:-.05,
  rShX:-1.2,rShZ:1.1,rElX:-.5,rWrX:1.2,rWrZ:-.1,lShX:-.3,lShZ:.9,lElX:-.5,
  rHipX:.55,rHipZ:.12,rKnX:.5,lHipX:-.5,lKnX:.35});
const S_RL=mk({lean:.3,hipYaw:.5,chYaw:1.0,chRoll:.06,headY:-.9,bodyY:-.12,
  rShX:-1.3,rShZ:-.45,rElX:-.3,rWrX:1.3,rWrZ:.1,lShX:.35,lShZ:.7,lElX:-.9,
  rHipX:.6,rKnX:.3,lHipX:-.75,lKnX:.55});
// Left-to-right backhand
const W_LR=mk({lean:.1,hipYaw:.5,chYaw:.95,headY:-.9,bodyY:-.05,
  rShX:-1.25,rShZ:-.4,rElX:-.45,rWrX:1.3,rWrZ:.1,lShX:.2,lShZ:.8,lElX:-.8,
  rHipX:.5,rKnX:.4,lHipX:-.5,lKnX:.35});
const S_LR=mk({lean:.3,hipYaw:-.5,chYaw:-1.0,headY:.9,bodyY:-.12,
  rShX:-1.4,rShZ:1.3,rElX:-.4,rWrX:1.25,rWrZ:-.1,lShX:-.4,lShZ:.6,lElX:-1,
  rHipX:-.7,rKnX:.5,lHipX:.55,lKnX:.3});
// Overhead chop
const W_OH=mk({lean:-.28,chLean:-.3,headX:-.3,
  rShX:-2.8,rShZ:.2,rElX:-.4,rWrX:1.6,lShX:-2.5,lShZ:.35,lElX:-.6,
  rHipX:.45,rKnX:.7,lHipX:-.25,lKnX:.4});
const S_OH=mk({lean:.45,chLean:.25,bodyY:-.2,headX:.3,
  rShX:-1.3,rShZ:.1,rElX:-.25,rWrX:1.1,lShX:-1.2,lShZ:.2,lElX:-.25,
  rHipX:.8,rKnX:.3,lHipX:-1.0,lKnX:.7});
// Thrust
const W_TH=mk({lean:.25,chYaw:.1,hipYaw:-.3,headY:.2,bodyY:-.1,
  rShX:-.25,rShZ:.35,rElX:-1.7,rWrX:1.4,lShX:-.3,lShZ:.9,lElX:-.8,
  rHipX:.65,rKnX:.7,lHipX:-.5,lKnX:.35});
const S_TH=mk({lean:.35,chYaw:.3,hipYaw:.05,headY:-.2,bodyY:-.2,
  rShX:-1.55,rShZ:.05,rElX:-.1,rWrX:1.3,lShX:.3,lShZ:.8,lElX:-.9,
  rHipX:.85,rKnX:.1,lHipX:-1.0,lKnX:.7});
// Front kick (right leg)
const W_KK=mk({lean:-.12,chLean:-.1,bodyY:-.04,rHipX:.6,rKnX:1.2,rShX:-.5,rShZ:.9,rElX:-.5,lShX:-.5,lShZ:.9,lElX:-.5,lHipX:-.1,lKnX:.4});
const S_KK=mk({lean:-.35,chLean:-.2,bodyY:-.06,rHipX:-1.55,rKnX:.15,rAnkX:-.4,lHipX:.1,lKnX:.45,rShX:-.2,rShZ:1.1,rElX:-.3,lShX:-.3,lShZ:1.1,lElX:-.3});
// 360 spin (boss)
const C_SP=mk({lean:.35,bodyY:-.2,rShX:-.3,rShZ:1.4,rElX:-.2,rWrX:1.45,lShX:-.3,lShZ:1.4,lElX:-.2,rHipX:.4,rHipZ:.4,rKnX:.7,lHipX:-.4,lHipZ:.4,lKnX:.7});
const S_SP=mk({lean:.3,bodyY:-.12,rShX:0,rShZ:1.5,rElX:-.1,rWrX:1.5,lShX:0,lShZ:1.5,lElX:-.1,rHipX:.3,rHipZ:.35,rKnX:.5,lHipX:-.3,lHipZ:.35,lKnX:.5});
// Cast: both arms thrust forward, channelling
const W_CA=mk({lean:-.08,chLean:-.1,chYaw:-.1,headX:-.1,rShX:-1.1,rShZ:.5,rElX:-.9,rWrX:1.1,lShX:-1.3,lShZ:.6,lElX:-.8,rHipX:.3,rKnX:.5,lHipX:-.3,lKnX:.4});
const S_CA=mk({lean:.18,chLean:.1,chYaw:.15,bodyY:-.08,rShX:-1.5,rShZ:.1,rElX:-.1,rWrX:1.4,lShX:-1.5,lShZ:.2,lElX:-.1,rHipX:.5,rKnX:.3,lHipX:-.6,lKnX:.5});
// Shatter (pulse): arms thrown wide
const W_PU=mk({lean:.2,bodyY:-.2,rShX:-.3,rShZ:.3,rElX:-1.4,rWrX:.4,lShX:-.3,lShZ:.3,lElX:-1.4,rHipX:.3,rKnX:.7,lHipX:-.3,lKnX:.7});
const S_PU=mk({lean:-.2,chLean:-.2,bodyY:.04,headX:-.3,rShX:-.4,rShZ:1.6,rElX:-.2,rWrX:1.3,lShX:-.4,lShZ:1.6,lElX:-.2,rHipZ:.2,lHipZ:.2});
const HURT=mk({lean:-.4,chLean:-.25,headX:-.35,bodyY:-.05,rShX:-.2,rShZ:.95,rElX:-.5,rWrX:.3,lShX:-.1,lShZ:.9,lElX:-.5,rHipX:.3,rKnX:.3,lHipX:-.4,lKnX:.3});
const DEAD=mk({lean:0,chLean:0,chYaw:0,headX:-.2,headY:0,rShX:.1,rShZ:1.0,rElX:-.2,rWrX:.2,lShX:.1,lShZ:1.0,lElX:-.2,rHipX:0,rHipZ:.2,rKnX:.15,lHipX:0,lHipZ:.2,lKnX:.2});
// Locomotion extras
const AIR=mk({lean:.12,chYaw:-.1,rShX:-1.1,rShZ:.8,rElX:-.5,rWrX:.8,lShX:-.8,lShZ:1.0,lElX:-.4,rHipX:-.75,rKnX:1.0,lHipX:.1,lKnX:.6});
const DASHP=mk({lean:.85,chLean:.1,chYaw:-.3,bodyY:-.14,headY:.3,rShX:.5,rShZ:.15,rElX:-.25,rWrX:1.45,lShX:-1.5,lShZ:.3,lElX:-.3,rHipX:.95,rKnX:.15,lHipX:-1.1,lKnX:.55});
// Slide: reclined, feet first. The body group is tipped back about the feet in animateFighter;
// this pose brings the torso up out of that lie, stretches the lead leg and tucks the trailing one.
const SLV={tiltExp:3,liftLead:2,lift:.16};   // slide visual tuning
const SLIDEP=mk({bodyY:-.04,lean:.08,chLean:.5,chYaw:0,chRoll:0,headX:.45,headY:0,
  rShX:.55,rShZ:.8,rElX:-.35,rWrX:.6,rWrZ:0,lShX:.45,lShZ:.9,lElX:-.25,
  rHipX:-.14,rHipZ:.06,rKnX:.12,lHipX:-.45,lHipZ:.1,lKnX:1.5,rAnkX:-.3,lAnkX:-.3});
const RUNP=new Array(NJ).fill(0);

// Attack timelines: [u, pose, ease]. u runs 0 → 1 across the attack.
const POSES={
  slashRL:[[0,IDLE],[.3,W_RL,'io'],[.58,S_RL,'io'],[.7,S_RL,'lin'],[1,IDLE,'io']],
  slashLR:[[0,IDLE],[.3,W_LR,'io'],[.58,S_LR,'io'],[.7,S_LR,'lin'],[1,IDLE,'io']],
  overhead:[[0,IDLE],[.42,W_OH,'io'],[.64,S_OH,'in'],[.78,S_OH,'lin'],[1,IDLE,'io']],
  thrust:[[0,IDLE],[.4,W_TH,'io'],[.6,S_TH,'in'],[.74,S_TH,'lin'],[1,IDLE,'io']],
  kick:[[0,IDLE],[.3,W_KK,'io'],[.52,S_KK,'in'],[.68,S_KK,'lin'],[1,IDLE,'io']],
  spin:[[0,IDLE],[.26,C_SP,'io'],[.34,S_SP,'out'],[.88,S_SP,'lin'],[1,IDLE,'io']],
  pulse:[[0,IDLE],[.3,W_PU,'io'],[.42,S_PU,'in'],[.8,S_PU,'lin'],[1,IDLE,'io']],
  cast:[[0,IDLE],[.45,W_CA,'io'],[.56,S_CA,'in'],[.78,S_CA,'lin'],[1,IDLE,'io']],
  hurt:[[0,IDLE],[.14,HURT,'out'],[.5,HURT,'lin'],[1,IDLE,'io']],
  dead:[[0,HURT],[.35,DEAD,'out'],[1,DEAD,'lin']],
};
function samplePose(keys,u,out){
  const n=keys.length;
  if(u<=keys[0][0]){const p=keys[0][1];for(let j=0;j<NJ;j++)out[j]=p[j];return}
  for(let i=1;i<n;i++){
    if(u<=keys[i][0]){
      const u0=keys[i-1][0],p0=keys[i-1][1],u1=keys[i][0],p1=keys[i][1],ez=keys[i][2];
      let k=(u-u0)/(u1-u0||1);k=ez==='in'?eIn(k):ez==='out'?eOut(k):ez==='lin'?k:eIO(k);
      for(let j=0;j<NJ;j++)out[j]=p0[j]+(p1[j]-p0[j])*k;
      return;
    }
  }
  const p=keys[n-1][1];for(let j=0;j<NJ;j++)out[j]=p[j];
}

/* ---- shared geometry ---- */
const bladeShape=new THREE.Shape();
(function(){const w=.085,L=.95;bladeShape.moveTo(-w/2,0);bladeShape.lineTo(w/2,0);bladeShape.lineTo(w*.46,L*.8);bladeShape.lineTo(0,L);bladeShape.lineTo(-w*.46,L*.8);bladeShape.closePath()})();
const bladeGeo=new THREE.ExtrudeGeometry(bladeShape,{depth:.014,bevelEnabled:true,bevelThickness:.007,bevelSize:.005,bevelSegments:1,steps:1});
bladeGeo.translate(0,.12,-.007);
const BLADE_SHAPES={
  katana:{hw:t=>.024*(1-.2*t),c:.075,d:.012},
  broad:{hw:t=>.088*(1-.42*t),c:0,d:.022},
  rapier:{hw:t=>.015*(1-.45*t),c:0,d:.01},
  scimitar:{hw:t=>.045+.04*Math.sin(Math.PI*Math.min(1,t*1.05)),c:.17,d:.014},
  serrated:{hw:(t,i)=>.05*(1-.28*t)+(i%2?.02:0),c:0,d:.016},
  flame:{hw:t=>.058*(1-.3*t)+.022*Math.sin(t*26),c:.035,d:.016},
  great:{hw:t=>.074,c:0,d:.024}
};
const _bladeCache={};
function bladeFor(shape){
  const D=BLADE_SHAPES[shape];if(!D)return bladeGeo;
  if(_bladeCache[shape])return _bladeCache[shape];
  const L=.95,N=28,R=[],Lf=[];
  for(let i=0;i<=N;i++){const t=i/N,x=D.c*t*t,tp=t>.86?Math.max(.03,(1-t)/.14):1,w=Math.max(.002,D.hw(t,i)*tp);R.push([x+w,L*t]);Lf.push([x-w,L*t])}
  const sh=new THREE.Shape();sh.moveTo(Lf[0][0],0);for(const q of R)sh.lineTo(q[0],q[1]);for(let i=N;i>=0;i--)sh.lineTo(Lf[i][0],Lf[i][1]);
  const g=new THREE.ExtrudeGeometry(sh,{depth:D.d,bevelEnabled:true,bevelThickness:.006,bevelSize:.004,bevelSegments:1,steps:1});
  g.translate(0,.12,-D.d/2);return _bladeCache[shape]=g;
}
const _guardCache={};
function guardFor(shape){
  if(!shape)return GS.guard;if(_guardCache[shape])return _guardCache[shape];
  let g=GS.guard;
  if(shape==='katana')g=new THREE.CylinderGeometry(.075,.075,.024,14);
  else if(shape==='rapier'){g=new THREE.TorusGeometry(.085,.012,6,16);g.rotateX(Math.PI/2)}
  else if(shape==='broad')g=new THREE.BoxGeometry(.4,.05,.07);
  else if(shape==='great')g=new THREE.BoxGeometry(.46,.05,.08);
  else if(shape==='scimitar')g=new THREE.BoxGeometry(.17,.035,.05);
  else if(shape==='serrated')g=new THREE.BoxGeometry(.36,.03,.05);
  return _guardCache[shape]=g;
}
function rbox(w=1,h=1,d=1){const g=new THREE.BoxGeometry(1,1,1,6,6,6),p=g.attributes.position,n=g.attributes.normal,v=new V3(),c=new V3(),R=.24,k=.5-R;
  for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);c.set(clamp(v.x,-k,k),clamp(v.y,-k,k),clamp(v.z,-k,k));v.sub(c).normalize();n.setXYZ(i,v.x,v.y,v.z);v.multiplyScalar(R).add(c);p.setXYZ(i,v.x,v.y,v.z)}
  return g.scale(w,h,d)}
const lathe=(pts,depth=1)=>{const g=new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(p=>new THREE.Vector2(p[0],p[1]))).getPoints(36),28);g.scale(1,1,depth);g.computeVertexNormals();return g};
function headGeo(){const g=new THREE.SphereGeometry(1,32,24),p=g.attributes.position;
  for(let i=0;i<p.count;i++){const y=p.getY(i);if(y<0){const k=1-.34*y*y;p.setX(i,p.getX(i)*k);p.setZ(i,p.getZ(i)*(p.getZ(i)>0?1-.08*y*y:k))}}
  g.computeVertexNormals();return g}
const GS={head:headGeo(),
  torso:lathe([[.001,-.3],[.12,-.27],[.128,-.14],[.142,0],[.182,.13],[.19,.2],[.15,.27],[.07,.31],[.001,.32]],.92),sph:new THREE.SphereGeometry(1,22,16),box:rbox(),tor:new THREE.TorusGeometry(.105,.016,8,20),
  upper:lathe([[.001,-.16],[.042,-.14],[.052,-.05],[.069,.05],[.064,.12],[.001,.165]]),fore:lathe([[.001,-.15],[.032,-.135],[.038,-.08],[.059,.04],[.052,.11],[.001,.145]]),fist:new THREE.SphereGeometry(.052,14,10),
  thigh:lathe([[.001,-.23],[.055,-.21],[.064,-.1],[.092,.07],[.09,.18],[.001,.235]]),shin:lathe([[.001,-.22],[.04,-.2],[.044,-.1],[.073,.07],[.06,.17],[.001,.215]]),
  capeA:new THREE.BoxGeometry(.4,.5,.03),capeB:new THREE.BoxGeometry(.44,.5,.03),
  grip:new THREE.CylinderGeometry(.02,.02,.26,6),guard:new THREE.BoxGeometry(.3,.04,.06),
  shard:new THREE.OctahedronGeometry(.11),
};
for(const [g,a,b] of [[GS.capeA,.62,.9],[GS.capeB,.9,1.18]]){const p=g.attributes.position;for(let i=0;i<p.count;i++)p.setX(i,p.getX(i)*(p.getY(i)>0?a:b));g.computeVertexNormals()}   // capes flare instead of hanging as slabs
GS.cap=new THREE.CapsuleGeometry(.05,.22,3,8);GS.horn=new THREE.ConeGeometry(.045,.32,6);GS.horn.translate(0,.16,0);GS.wing=new THREE.BoxGeometry(.9,.7,.015);
const ringGeo=new THREE.PlaneGeometry(2.6,2.6);ringGeo.rotateX(-Math.PI/2);

function makeRig(st){
  const root=new THREE.Group(),body=new THREE.Group();const sway=new THREE.Group();root.add(sway);sway.add(body);
  const phase=Math.random()*6.3;
  const breathe=()=>{const t=performance.now()/1000+phase,b=Math.sin(t*2.4);sway.scale.set(1-b*.008,1+b*.016,1-b*.008);sway.rotation.z=Math.sin(t*1.2)*.018};
  const mats=[];
  const mkMat=(color,o={})=>{
    const m=new THREE.MeshStandardMaterial(Object.assign({color,roughness:.7,metalness:.1},o));
    m.userData.em=m.emissive.clone();m.userData.ei=m.emissiveIntensity;mats.push(m);return m};
  const gl={emissive:st.glow,emissiveIntensity:st.glowAmt};
  const cloth=mkMat(st.cloth,Object.assign({roughness:.85},gl)),dark=mkMat(st.dark,{roughness:.9}),
        armor=mkMat(st.armor,Object.assign({roughness:.36,metalness:.8},gl)),hood=mkMat(st.hood,{roughness:.9}),
        cape=mkMat(st.cape,{roughness:.95,side:THREE.DoubleSide});
  const leather=st.gow?mkMat('#3a2a1e',{roughness:.78,bumpMap:T.leatherB,bumpScale:1.2}):null,gold=st.gow?mkMat('#b28a3c',{roughness:.32,metalness:.85}):null;
  const M=(geo,mat,parent,x=0,y=0,z=0,sx=1,sy=1,sz=1,cast=false)=>{
    const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.castShadow=cast;m.receiveShadow=true;m.onBeforeRender=breathe;parent.add(m);return m};
  const J=(parent,x,y,z,order)=>{const g=new THREE.Group();g.position.set(x,y,z);if(order)g.rotation.order=order;parent.add(g);return g};

  const bk=st.bulk||1,pd=st.pd||1;
  const hips=J(body,0,1.0,0,'YXZ');
  M(GS.box,dark,hips,0,-.02,0,.34,.2,.22,true);M(GS.box,dark,hips,0,.1,0,.36*bk,.06,.24*bk);M(GS.box,armor,hips,0,.1,.125*bk,.07,.07,.02);
  M(GS.box,cloth,hips,0,-.22,.1,.24,.4,.04);
  if(st.fem){
    const sl=st.skirt==='long'?.84:st.skirt==='short'?.34:.52,sk0='sk'+sl;
    const sg=GS[sk0]||(GS[sk0]=new THREE.CylinderGeometry(.2*bk+.04,.2+sl*.3,sl,16,1,true));
    const sk=new THREE.Mesh(sg,mkMat(st.cloth,Object.assign({roughness:.85,side:THREE.DoubleSide},gl)));sk.position.set(0,-.06-sl/2,0);sk.castShadow=true;hips.add(sk);
    M(GS.box,armor,hips,0,-.06,0,.4*bk+.04,.05,.28*bk+.04);
  }
  const chest=J(hips,0,.12,0,'YXZ');
  M(GS.torso,cloth,chest,0,.2,0,(st.fem?1.04:1.25)*bk,1,.85*bk,true);if(st.fem){M(GS.sph,cloth,chest,-.07,.3,.1,.075,.07,.065,true);M(GS.sph,cloth,chest,.07,.3,.1,.075,.07,.065,true);M(GS.sph,cloth,hips,0,0,0,.2,.12,.14,true)}if(st.plate){M(GS.box,armor,chest,0,.3,.1*bk,.34*bk,.3,.1,true);M(GS.box,armor,chest,0,.04,.09*bk,.28*bk,.12,.08)}
  M(GS.sph,armor,chest,0,.3,.07,.22,.16,.14,true);
  if(st.gow){
    for(const s of[-1,1])M(GS.sph,cloth,chest,s*.12*bk,.47,0,.1*bk,.055,.085*bk);
    const strap=J(chest,0,.26,0,'XYZ');strap.rotation.z=.62;M(GS.box,leather,strap,0,0,.12*bk+.01,.055,.66,.02);M(GS.box,gold,chest,.12,.4,.135*bk,.05,.05,.015);
    if(st.fur){const fm=mkMat(st.fur,{roughness:1,bumpMap:T.leatherB,bumpScale:2.4});
      for(let i=0;i<10;i++){const a=i/10*Math.PI*2;M(GS.sph,fm,chest,Math.sin(a)*.2*bk,.5,Math.cos(a)*.13*bk-.01,.1,.07,.1)}
      M(GS.sph,fm,chest,-.28*bk,.5,0,.15,.08,.14);M(GS.sph,fm,chest,.28*bk,.5,0,.15,.08,.14)}
    M(GS.box,leather,hips,0,.1,0,.42*bk,.09,.28*bk);M(GS.box,gold,hips,0,.1,.15*bk,.09,.09,.02);
    if(!st.fem)for(const s of[-1,1]){M(GS.box,leather,hips,s*.14,-.1,.1,.11,.26,.03);M(GS.box,armor,hips,s*.14,-.07,.117,.09,.1,.015)}
  }
  const head=J(chest,0,.55,0,'YXZ');
  const skinM=mkMat(st.skin,st.gow?{roughness:.5,metalness:0,bumpMap:T.skinB,bumpScale:.9,emissive:0x2a0e06,emissiveIntensity:.1}:{roughness:.6,metalness:0});M(GS.head,skinM,head,0,.16,0,.122,.148,.128,true);M(GS.box,skinM,chest,0,.5,0,.07*bk,.1,.07*bk);M(GS.box,skinM,head,0,.15,.13,.025,.05,.03);M(GS.box,dark,head,0,.2,.12,.15,.018,.03);
  const hair=[];
  if(!st.fem&&!st.gow){M(GS.sph,hood,head,0,.185,-.025,.158,.165,.16,true);M(GS.sph,dark,head,0,.16,.07,.1,.11,.08)}
  else{
    const hairM=mkMat(st.hair||'#2a1a14',{roughness:.55,metalness:st.hero?.05:.25});
    M(GS.sph,hairM,head,0,.2,-.035,.15,.15,.15,true);M(GS.box,hairM,head,0,.27,.09,.14,.035,.07);
    M(GS.box,hairM,head,-.118,.15,.02,.035,.15,.12);M(GS.box,hairM,head,.118,.15,.02,.035,.15,.12);
    M(GS.box,mkMat('#b04058',{roughness:.5}),head,0,.105,.138,.04,.014,.012);
    M(GS.box,dark,head,-.058,.19,.15,.05,.01,.01);M(GS.box,dark,head,.058,.19,.15,.05,.01,.01);
    if(st.hairStyle==='pony'){const hg=J(head,0,.25,-.14,'XYZ');M(GS.cap,hairM,hg,0,-.15,0,1,1,1,true);const h2=J(hg,0,-.3,0,'XYZ');M(GS.cap,hairM,h2,0,-.15,0,.85,1,.85);hair.push({g:hg,b:.55,k:.6},{g:h2,b:.3,k:.5})}
    else if(st.hairStyle==='long'){const hg=J(head,0,.28,-.12,'XYZ');M(GS.box,hairM,hg,0,-.32,0,.3,.64,.07,true);const h2=J(hg,0,-.64,0,'XYZ');M(GS.box,hairM,h2,0,-.18,0,.26,.4,.06);hair.push({g:hg,b:.25,k:.35},{g:h2,b:.15,k:.45});M(GS.box,hairM,head,-.15,0,.03,.06,.38,.07);M(GS.box,hairM,head,.15,0,.03,.06,.38,.07)}
    else{M(GS.sph,hairM,head,0,.12,-.05,.165,.13,.15,true);hair.push({g:J(head,0,.2,-.13,'XYZ'),b:0,k:.1})}
  }
  const eyeMat=new THREE.MeshBasicMaterial({color:new THREE.Color(st.eye).multiplyScalar(st.hero?1:2.2)});     // heroes: natural eyes, nothing glowing
  if(!st.gow)M(GS.box,eyeMat,head,0,.17,.152,.13,.022,.012);
  else{
    const browM=mkMat(st.beard||st.hair||st.dark,{roughness:.8}),white=mkMat('#ece7dc',{roughness:.3});
    for(const s of[-1,1]){
      const b=M(GS.box,browM,head,s*.058,.207,.14,.07,.022,.03);b.rotation.z=-s*(st.fem?.12:.3);
      M(GS.sph,white,head,s*.056,.172,.122,.027,.015,.015);
      M(GS.sph,eyeMat,head,s*.056,.172,.134,.012,.012,.007);
      M(GS.sph,skinM,head,s*.07,.125,.108,.04,.03,.03);
    }
    M(GS.sph,skinM,head,0,.07,.06,.1,.07,.09);
    M(GS.sph,skinM,head,0,-.03,-.012,.052,.085,.055);
    for(const s of[-1,1]){M(GS.sph,skinM,head,s*.123,.15,0,.014,.032,.022);M(GS.box,browM,head,s*.056,.194,.141,.05,.006,.006)}
    M(GS.box,skinM,head,0,.15,.14,.017,.05,.02);M(GS.sph,skinM,head,0,.124,.152,.023,.017,.021);
    M(GS.box,mkMat(st.fem?'#b04058':'#9a5a4c',{roughness:.5}),head,0,.103,.139,.045,.011,.01);
    if(!st.fem){
      const bm=mkMat(st.beard||'#2a1e16',{roughness:.9,bumpMap:T.leatherB,bumpScale:1.6});
      const hm2=st.mhairCol?mkMat(st.mhairCol,{roughness:.8}):bm;
      if(st.mhair==='topknot'){M(GS.sph,hm2,head,0,.215,-.02,.138,.08,.14);const kn=M(GS.sph,hm2,head,0,.31,-.07,.06,.06,.06,true)}
      else if(st.mhair==='short')M(GS.sph,hm2,head,0,.215,-.02,.138,.085,.14);
      else if(st.mhair==='mohawk')M(GS.box,hm2,head,0,.285,-.02,.045,.07,.21,true);
      else if(st.mhair==='slick')M(GS.sph,hm2,head,0,.205,-.045,.146,.095,.155);
      else if(st.mhair==='long'){M(GS.sph,hm2,head,0,.205,-.03,.15,.1,.15);M(GS.box,hm2,head,0,.0,-.12,.27,.5,.07,true)}
      if(st.beard){
        M(GS.sph,bm,head,0,.04,.07,.108,.1,.096,true);M(GS.sph,bm,head,0,.088,.13,.07,.026,.028);
        M(GS.box,bm,head,-.115,.115,.02,.026,.11,.1);M(GS.box,bm,head,.115,.115,.02,.026,.11,.1);
        if(st.braidBeard){const bg=J(head,0,-.02,.1,'XYZ');M(GS.cap,bm,bg,0,-.1,0,.8,.9,.8,true);const b2=J(bg,0,-.22,0,'XYZ');M(GS.cap,bm,b2,0,-.1,0,.6,.7,.6);hair.push({g:bg,b:.12,k:.2},{g:b2,b:.08,k:.25})}
      }
      if(st.paint){const pm=mkMat(st.paint,{roughness:.6});M(GS.box,pm,head,-.058,.2,.141,.028,.19,.004)}
      const sc=M(GS.box,mkMat('#7a3d36',{roughness:.7}),head,.07,.2,.138,.006,.075,.003);sc.rotation.z=.4;
    }
  }
  if(st.hoodUp){M(GS.sph,hood,head,0,.19,-.05,.17,.165,.16,true);M(GS.sph,hood,chest,0,.5,-.03,.2*bk,.1,.17*bk,true)}       // a cowl: covers the back of the head and the neck, the face stays clear
  if(st.scarf){const sm=mkMat(st.scarf,{roughness:.9});M(GS.box,sm,chest,0,.5,0,.21*bk,.07,.17*bk,true);M(GS.box,sm,chest,.09*bk,.34,.11*bk,.07,.22,.03)}
  if(st.helm){M(GS.sph,armor,head,0,.19,-.005,.145,.15,.15,true);M(GS.box,dark,head,0,.16,.12,.15,.05,.05);M(GS.box,cape,head,0,.36,-.02,.03,.11,.2)}
  if(st.horns){const hm=mkMat('#d8cdb8',{roughness:.5});for(const s of[-1,1]){const h=new THREE.Mesh(GS.horn,hm);h.position.set(s*.12,.33,0);h.rotation.z=-s*.55;h.scale.setScalar(st.horns);head.add(h)}}
  if(st.wings){for(const s of[-1,1]){const w=new THREE.Mesh(GS.wing,cape);w.position.set(s*.5,.3,-.2);w.rotation.set(.1,s*.7,s*.5);w.scale.setScalar(st.wings);chest.add(w)}}
  const arms=[],legs=[];
  for(const s of[-1,1]){
    const sh=J(chest,s*(.27+(bk-1)*.1),.42,0,'XZY');
    M(GS.sph,armor,sh,0,.03,0,.105*pd,.085*pd,.105*pd,true);
    if(st.gow){M(GS.sph,armor,sh,0,.0,0,.13*pd,.075*pd,.13*pd,true);const rim=new THREE.Mesh(GS.tor,armor);rim.position.set(0,-.035,0);rim.rotation.x=Math.PI/2;rim.scale.setScalar(pd*1.12);sh.add(rim);M(GS.box,leather,sh,0,-.2,0,.15*bk,.04,.15*bk)}
    M(GS.upper,st.bareArms?skinM:cloth,sh,0,-.17,0,bk,1,bk,true);
    const el=J(sh,0,-.32,0,'XZY');
    M(GS.fore,armor,el,0,-.15,0,bk*1.1,1,bk*1.1,true);M(GS.sph,armor,el,0,0,0,.05*bk,.05,.05*bk);M(GS.sph,cloth,sh,0,-.01,0,.082*bk,.078,.082*bk,true);
    if(st.gow){M(GS.box,leather,el,0,-.05,0,.15*bk,.05,.15*bk);M(GS.box,leather,el,0,-.27,0,.12*bk,.06,.12*bk);M(GS.box,gold,el,0,-.16,.058*bk,.04,.05,.012)}
    const hd=J(el,0,-.3,0,'XYZ');
    M(GS.fist,dark,hd,0,0,0,bk,bk,bk);
    if(st.gow){M(GS.sph,armor,hd,0,.045,0,.07*bk,.05*bk,.07*bk);for(let f=0;f<4;f++)M(GS.box,skinM,hd,(f-1.5)*.017*bk,-.045,.018,.013*bk,.05,.015*bk);M(GS.box,skinM,hd,.045*bk,-.02,.02,.014*bk,.04,.015*bk)}
    arms.push({sh,el,hd});
  }
  for(const s of[-1,1]){
    const lg=J(hips,s*.1,-.05,0,'XZY');
    M(GS.thigh,cloth,lg,0,-.2,0,bk,1,bk,true);
    const kn=J(lg,0,-.42,0,'XYZ');
    M(GS.shin,dark,kn,0,-.2,0,bk,1,bk,true);M(GS.sph,dark,kn,0,0,0,.064*bk,.064,.064*bk);M(GS.sph,cloth,lg,0,0,0,.088*bk,.085,.088*bk);
    if(st.gow){M(GS.sph,dark,kn,0,-.1,-.035,.058*bk,.1,.065*bk);M(GS.box,armor,kn,0,-.2,.045,.1*bk,.3,.09*bk);M(GS.sph,armor,kn,0,.02,.04,.075*bk,.06*bk,.06*bk);M(GS.box,leather,kn,0,-.35,0,.13*bk,.04,.13*bk);M(GS.box,leather,lg,0,-.25,0,.18*bk,.04,.18*bk)}
    const an=J(kn,0,-.43,0,'XYZ');
    M(GS.box,armor,an,0,-.04,.05,.12*bk,.09,.27);
    legs.push({lg,kn,an});
  }
  const capeA=J(chest,0,.46,-.14,'XYZ');M(GS.capeA,cape,capeA,0,-.25,0,1,1,1,true);
  const capeB=J(capeA,0,-.5,0,'XYZ');M(GS.capeB,cape,capeB,0,-.25,0,1,1,1,true);

  // --- sword, held in the right hand ---
  const sword=new THREE.Group();
  let bladeMat;
  if(st.blade==='steel'){bladeMat=new THREE.MeshStandardMaterial({color:0xdde6f2,metalness:1,roughness:.18,emissive:st.bladeEm||0x5ab4ff,emissiveIntensity:.35})}
  else if(st.blade==='bronze'){bladeMat=new THREE.MeshStandardMaterial({color:0xc9a05a,metalness:.95,roughness:.28,emissive:st.bladeEm||0xff9a3c,emissiveIntensity:.45})}
  else if(st.blade==='dragon'){bladeMat=new THREE.MeshStandardMaterial({color:0xff6a3c,metalness:.55,roughness:.22,emissive:0xff3010,emissiveIntensity:1.1})}
  else if(st.blade==='viper'){bladeMat=new THREE.MeshStandardMaterial({color:0x7dffc0,metalness:.35,roughness:.25,emissive:0x2aff9a,emissiveIntensity:1.2,transparent:true,opacity:.95})}
  else if(st.blade==='crystal'){bladeMat=new THREE.MeshStandardMaterial({color:0xe8d6ff,metalness:.15,roughness:.12,emissive:0xc59bff,emissiveIntensity:1.4,transparent:true,opacity:.9})}
  else if(st.blade==='mirror'){bladeMat=new THREE.MeshStandardMaterial({color:0xffffff,metalness:1,roughness:.06,emissive:0xff2a4a,emissiveIntensity:.9})}
  else{const c=st.glow;bladeMat=new THREE.MeshStandardMaterial({color:c,metalness:.2,roughness:.3,emissive:c,emissiveIntensity:1.5,transparent:true,opacity:.92})}
  bladeMat.userData.em=bladeMat.emissive.clone();bladeMat.userData.ei=bladeMat.emissiveIntensity;
  const bl=new THREE.Mesh(bladeFor(st.shape),bladeMat);bl.castShadow=false;sword.add(bl);
  // elemental ornaments
  if(st.blade==='dragon'){
    const wingMat=new THREE.MeshStandardMaterial({color:0xff3a18,emissive:0xff2a00,emissiveIntensity:.8,metalness:.3,roughness:.4,side:THREE.DoubleSide});
    for(const side of[-1,1]){
      const wing=new THREE.Mesh(new THREE.ConeGeometry(.12,.55,5),wingMat);
      wing.position.set(side*.16,.55,0);wing.rotation.z=side*1.1;wing.rotation.x=.3;sword.add(wing);
    }
    const eye=new THREE.Mesh(new THREE.SphereGeometry(.04,6,6),new THREE.MeshBasicMaterial({color:0xffe080}));
    eye.position.set(0,.72,0.02);sword.add(eye);
  }else if(st.blade==='fire'){
    const flameMat=new THREE.MeshStandardMaterial({color:0xff6020,emissive:0xff3000,emissiveIntensity:1.4,transparent:true,opacity:.9});
    for(let k=0;k<4;k++){
      const fl=new THREE.Mesh(new THREE.ConeGeometry(.05,.22+k*.04,5),flameMat);
      fl.position.set((k%2?1:-1)*.06,.4+k*.14,0.02);fl.rotation.z=(k%2?1:-1)*.4;sword.add(fl);
    }
  }else if(st.blade==='crystal'){
    const shardMat=new THREE.MeshStandardMaterial({color:0xf0e0ff,emissive:0xc59bff,emissiveIntensity:1.2,transparent:true,opacity:.85});
    for(let i=0;i<3;i++){
      const sh=new THREE.Mesh(new THREE.OctahedronGeometry(.06+i*.01,0),shardMat);
      sh.position.set((i-1)*.07,.35+i*.18,0.02);sword.add(sh);
    }
  }else if(st.blade==='viper'){
    const fang=new THREE.Mesh(new THREE.ConeGeometry(.035,.2,5),new THREE.MeshStandardMaterial({color:0xb8ffe0,emissive:0x5dffb0,emissiveIntensity:1}));
    fang.position.set(0,.95,0);sword.add(fang);
  }else if(st.blade==='bronze'){
    const riv=new THREE.Mesh(new THREE.BoxGeometry(.12,.04,.04),new THREE.MeshStandardMaterial({color:0x8a6030,metalness:1,roughness:.3}));
    riv.position.set(0,.4,0);sword.add(riv);
  }
  const guardMat=new THREE.MeshStandardMaterial({color:st.blade==='bronze'?0x8a6030:st.blade==='dragon'||st.blade==='fire'?0x4a1510:st.blade==='crystal'?0x6a4a9a:(st.blade==='steel'&&st.hero)?0xc7a85a:0x2a2438,metalness:.85,roughness:.35});
  const gd=new THREE.Mesh(guardFor(st.shape),guardMat);gd.position.y=.1;sword.add(gd);
  const gp=new THREE.Mesh(GS.grip,mkMat(st.blade==='dragon'?'#3a1010':st.blade==='crystal'?'#2a1a40':'#241a14',{roughness:.9}));gp.position.y=-.03;sword.add(gp);
  if(st.shape==='spear'||st.shape==='hammer'||st.shape==='bow'){
    bl.visible=gd.visible=false;
    const add=(geo,mat,x,y,rz=0)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,0);m.rotation.z=rz;sword.add(m)};
    if(st.shape==='spear'){add(new THREE.CylinderGeometry(.028,.028,1.9,8),guardMat,0,.3);add(new THREE.ConeGeometry(.09,.36,6),bladeMat,0,1.4)}
    else if(st.shape==='hammer'){add(new THREE.CylinderGeometry(.04,.04,1.1,8),guardMat,0,.45);add(new THREE.BoxGeometry(.62,.32,.32),bladeMat,0,1.05)}
    else{for(const s of[-1,1]){const m=new THREE.Mesh(new THREE.CylinderGeometry(.018,.038,.66,6),bladeMat);m.position.set(0,s*.29,-.12);m.rotation.x=-s*.4;sword.add(m)}
      const str=new THREE.Mesh(new THREE.CylinderGeometry(.005,.005,1.16,4),guardMat);str.position.set(0,0,-.25);sword.add(str)}
  }
  const swordLen=st.sword||(st.blade==='heavy'?1.35:st.blade==='mirror'?1.25:1);
  sword.scale.setScalar(swordLen);
  sword.rotation.x=Math.PI/2;
  arms[st.shape==='bow'?1:0].hd.add(sword);
  const tip=new THREE.Object3D();tip.position.set(0,.12+.95,0);sword.add(tip);
  const mid=new THREE.Object3D();mid.position.set(0,.12+.22,0);sword.add(mid);

  // ground ring (also the telegraph glow)
  const ringMat=new THREE.MeshBasicMaterial({map:T.ring,color:st.ring,transparent:true,opacity:.55,blending:THREE.AdditiveBlending,depthWrite:false});
  const ring=new THREE.Mesh(ringGeo,ringMat);ring.position.y=.04;ring.renderOrder=1;root.add(ring);

  // orbiting mirror shards
  const shards=[];
  if(st.shards){
    const sm=new THREE.MeshStandardMaterial({color:0xe4ecff,metalness:1,roughness:.05,emissive:st.glow,emissiveIntensity:.5});
    for(let i=0;i<st.shards;i++){
      const m=new THREE.Mesh(GS.shard,sm);m.scale.set(.7,1.5,.3);root.add(m);
      shards.push({m,a:i/st.shards*TAU,r:.75+(i%2)*.18,h:1.0+(i%3)*.38,s:1.4+i*.17});
    }
  }
  if(st.noSword)sword.visible=false;if(st.noCape)capeA.visible=false;      // gorillas fight bare-handed, gunners wear no cape
  return {root,body,hips,chest,head,capeA,capeB,arms,legs,sword,tip,mid,mats,bladeMat,ring,ringMat,shards,eyeMat,swordLen,hair};
}

const _a1=new V3();
function applyPose(r,p){
  r.hips.position.y=1.0+p[0];
  r.hips.rotation.set(p[1],p[2],p[3]);
  r.chest.rotation.set(p[4],p[5],p[6]);
  r.head.rotation.set(p[7],p[8],0);
  const a0=r.arms[0],a1=r.arms[1];
  a0.sh.rotation.set(p[9],p[11],-p[10]);a0.el.rotation.x=p[12];a0.hd.rotation.set(p[13],0,p[14]);
  a1.sh.rotation.set(p[15],p[17],p[16]);a1.el.rotation.x=p[18];
  const l0=r.legs[0],l1=r.legs[1];
  l0.lg.rotation.set(p[19],0,-p[20]);l0.kn.rotation.x=p[21];l0.an.rotation.x=p[25]-(p[19]+p[21])*.55;
  l1.lg.rotation.set(p[22],0,p[23]);l1.kn.rotation.x=p[24];l1.an.rotation.x=p[26]-(p[22]+p[24])*.55;
}

/* ---- sword trail ribbon ---- */
class Trail{
  constructor(color,n=16){
    this.n=n;this.pts=[];this.col=new THREE.Color(color);this.life=.22;
    const pos=new Float32Array(n*2*3),col=new Float32Array(n*2*3),idx=[];
    for(let i=0;i<n-1;i++){const a=i*2;idx.push(a,a+1,a+2,a+1,a+3,a+2)}
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.BufferAttribute(pos,3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color',new THREE.BufferAttribute(col,3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    this.pos=pos;this.cols=col;this.geo=g;
    this.mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
    this.mesh.frustumCulled=false;this.mesh.renderOrder=7;this.mesh.visible=false;scene.add(this.mesh);
  }
  setColor(c){this.col.setHex(c)}
  push(tip,base){
    this.pts.unshift({tx:tip.x,ty:tip.y,tz:tip.z,bx:base.x,by:base.y,bz:base.z,age:0});
    if(this.pts.length>this.n)this.pts.pop();
  }
  update(dt){
    const P=this.pts;
    for(const p of P)p.age+=dt;
    while(P.length&&P[P.length-1].age>this.life)P.pop();
    if(!P.length){this.mesh.visible=false;return}
    this.mesh.visible=true;
    for(let i=0;i<this.n;i++){
      const p=P[Math.min(i,P.length-1)],valid=i<P.length;
      const f=valid?Math.pow(1-p.age/this.life,1.6)*(1-i/this.n*.5):0;
      const o=i*6;
      this.pos[o]=p.tx;this.pos[o+1]=p.ty;this.pos[o+2]=p.tz;this.pos[o+3]=p.bx;this.pos[o+4]=p.by;this.pos[o+5]=p.bz;
      this.cols[o]=this.col.r*f;this.cols[o+1]=this.col.g*f;this.cols[o+2]=this.col.b*f;
      this.cols[o+3]=this.col.r*f*.35;this.cols[o+4]=this.col.g*f*.35;this.cols[o+5]=this.col.b*f*.35;
    }
    this.geo.attributes.position.needsUpdate=true;this.geo.attributes.color.needsUpdate=true;
  }
  clear(){this.pts.length=0;this.mesh.visible=false}
}

/* ---- fighter: shared state + animation driver for hero and echoes ---- */
const sectorCache={};
function sectorGeo(arc){
  const k=Math.round(arc*100);
  if(!sectorCache[k]){const g=arc>=6.2?new THREE.CircleGeometry(1,40):new THREE.CircleGeometry(1,28,Math.PI/2-arc/2,arc);g.rotateX(Math.PI/2);sectorCache[k]=g}
  return sectorCache[k];
}
function makeFighter(styleName,styleOver){const f=makeFighterBase(styleName,styleOver);drawFoe(f);if(!f.st.hero)addHands(f);if(MODELS.ready)tryAttach(f);return f}
function makeFighterBase(styleName,styleOver){
  const st=Object.assign({},STY[styleName],styleOver||{});const rig=makeRig(st);scene.add(rig.root);
  const f={styleName,st,rig,pos:new V3(),vel:new V3(),y:0,vy:0,yaw:0,yawT:0,hp:100,maxHp:100,time:rnd(0,10),phase:0,
    run:0,air:0,dashK:0,spd:0,dashing:false,pose:new Float32Array(NJ),pl:new Float32Array(NJ),pa:new Float32Array(NJ),pa2:new Float32Array(NJ),snap:new Float32Array(NJ),snapW:0,snapDur:.1,
    act:null,flash:0,dead:false,fall:0,scale:st.scale,grow:1,glow:0,
    trail:new Trail(st.glow,16),tele:null,lastTip:new V3(),lastMid:new V3(),trailOn:false};
  f.pose.set(IDLE);
  if(!st.hero){
    const fill=new THREE.Mesh(sectorGeo(1.6),new THREE.MeshBasicMaterial({color:0xff2a50,transparent:true,opacity:.0,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
    const edge=new THREE.Mesh(sectorGeo(1.6),new THREE.MeshBasicMaterial({color:0xff5070,transparent:true,opacity:.0,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
    fill.position.y=.05;edge.position.y=.045;fill.renderOrder=2;edge.renderOrder=2;fill.visible=edge.visible=false;scene.add(fill);scene.add(edge);
    f.tele={fill,edge,arc:1.6};
  }
  return f;
}
// Amber zones = body-height strikes (slashes, claws, thrusts): slide under them. Red zones = overhead slams, rings and spins: jump or dash.
const TELE_RED={fill:0xff2a50,edge:0xff5070},TELE_AMBER={fill:0xffa030,edge:0xffc27a};
function setTele(f,arc,reach,fillK,A){
  const t=f.tele;if(!t)return;
  const kind=(A&&canDuck(A))?'amber':'red';
  if(t.kind!==kind){const c=kind==='amber'?TELE_AMBER:TELE_RED;t.fill.material.color.setHex(c.fill);t.edge.material.color.setHex(c.edge);t.kind=kind}
  if(Math.abs(t.arc-arc)>.01){t.fill.geometry=sectorGeo(arc);t.edge.geometry=sectorGeo(arc);t.arc=arc}
  t.fill.visible=t.edge.visible=true;
  const y=f.yaw;
  t.fill.position.set(f.pos.x,.05,f.pos.z);t.edge.position.set(f.pos.x,.045,f.pos.z);
  t.fill.rotation.y=y;t.edge.rotation.y=y;
  const s=Math.max(.01,reach*fillK);t.fill.scale.set(s,1,s);t.edge.scale.set(reach,1,reach);
  // the outline flares in the last stretch before the strike, so you can time a slide or dash to it
  t.fill.material.opacity=.18+.4*fillK;t.edge.material.opacity=.22+.5*clamp((fillK-.7)/.3,0,1);
}
function hideTele(f){if(f.tele){f.tele.fill.visible=false;f.tele.edge.visible=false}}

function startAct(f,pose,dur,A=null,snap=.07){
  for(let j=0;j<NJ;j++)f.snap[j]=f.pose[j];f.snapW=1;f.snapDur=snap;
  f.act={keys:POSES[pose],t:0,dur,A,hit:new Set(),lunged:false,fired:false,name:pose};
}
function endAct(f){
  for(let j=0;j<NJ;j++)f.snap[j]=f.pose[j];f.snapW=1;f.snapDur=.16;f.act=null;f.trailOn=false;hideTele(f);
}

const tmpV=new V3(),tmpV2=new V3();
function animateFighter(f,dt,dead=false){animateFighterBase(f,dt,dead);if(f.model){modelRetarget(f);modelFlash(f)}}
function animateFighterBase(f,dt,dead=false){
  const r=f.rig;
  f.time+=dt;
  // blend inputs
  f.run=damp(f.run,clamp(f.spd/7,0,1),12,dt);
  f.air=damp(f.air,f.y-groundAt(f.pos.x,f.pos.z,f.y)>.1?1:0,14,dt);
  f.dashK=damp(f.dashK,f.dashing?1:0,18,dt);
  f.slideK=damp(f.slideK||0,(f.sliding&&!f.dead)?1:0,f.sliding?15:9,dt);   // never stack the slide tilt on a death fall
  f.hurtK=Math.max(0,(f.hurtK||0)-dt*4.2);
  f.phase+=dt*(5.5+f.spd*.9)*(f.run>.05?1:0)*(f.back?-1:1);   // backing up plays the steps in reverse
  // locomotion pose
  const pl=f.pl,t=f.time,br=Math.sin(t*2.1);
  for(let i=0;i<NJ;i++)pl[i]=IDLE[i];
  pl[0]+=br*.012;pl[4]+=br*.018;pl[9]+=br*.03;pl[15]+=br*.03;pl[12]-=br*.03;
  if(f.run>.01){
    const s=Math.sin(f.phase),c=Math.cos(f.phase),R=RUNP;
    for(let i=0;i<NJ;i++)R[i]=IDLE[i];
    R[0]=-.09*s*s;R[1]=.24;R[2]=s*.3;R[4]=.05;R[5]=-s*.28-.12;R[6]=s*.1;R[8]=-R[5]*.5+.1;
    R[9]=-.45+s*.6;R[10]=.22;R[12]=-.95-.5*Math.max(0,-s);R[13]=.55;
    R[15]=-.3-s*.95;R[16]=.22;R[18]=-.8-.65*Math.max(0,s);
    R[19]=-s*.95-.06;R[21]=.14+1.35*Math.max(0,c)*Math.max(0,c);R[20]=.05;
    R[22]=s*.95-.06;R[24]=.14+1.35*Math.max(0,-c)*Math.max(0,-c);R[23]=.05;
    for(let i=0;i<NJ;i++)pl[i]+=(R[i]-pl[i])*f.run;
  }
  if(f.air>.01){const k=f.air;for(let i=0;i<NJ;i++)pl[i]+=(AIR[i]-pl[i])*k;pl[1]+=clamp(-f.vy*.02,-.15,.1)*k}
  if(f.dashK>.01){for(let i=0;i<NJ;i++)pl[i]+=(DASHP[i]-pl[i])*f.dashK}
  if(f.slideK>.01){const k=eIO(f.slideK<1?f.slideK:1);for(let i=0;i<NJ;i++)pl[i]+=(SLIDEP[i]-pl[i])*k}
  // being hit: a quick flinch in the locomotion pose (attack poses keep playing, you stay in control)
  if(f.hurtK>.01&&f.slideK<.5){const k=Math.min(1,f.hurtK)*.8*(1-f.slideK*2);for(let i=0;i<NJ;i++)pl[i]+=(HURT[i]-pl[i])*k}
  const kind=f.sw&&f.sw.kind;
  if(kind){
    const set=(o,k)=>{for(const i in o)pl[i]+=(o[i]-pl[i])*k},calm=(1-f.air)*(1-f.dashK)*(1-(f.slideK||0));
    if(kind==='spear')set({9:-.35,10:.12,12:-1.25,13:1.35,15:-1.05,16:-.28,18:-.75,5:-.3,8:.28},calm);
    if(kind==='hammer')set({9:-.75,10:.18,12:-1.95,13:.15,15:-.7,16:-.3,18:-1.15,4:-.08},calm);
    if(kind==='bow'){
      f.shotK=Math.max(0,(f.shotK||0)-dt*5);f.aimK=damp(f.aimK||0,(bowHeld&&f===P)||f.shotK>0?1:0,14,dt);
      set({15:-.35,16:.18,18:-.35,9:.05,10:.2,12:-.35},calm);
      set({15:-1.55,16:-.05,18:-.04,9:-1.45+f.shotK*.25,10:.45+f.shotK*.35,12:-2.25+f.shotK*.5,5:-.45,8:.42,4:-.04-f.shotK*.12},f.aimK);
    }
  }
  // action pose
  let out=pl;
  if(f.act){
    const a=f.act;
    const u=a.t/a.dur;
    samplePose(a.keys,Math.min(u,1),f.pa);
    out=f.pa;
    if(kind==='spear'){out[15]=out[9]*.85;out[16]=-.3;out[18]=-.55}             // second hand stays on the shaft
    if(kind==='hammer'){out[15]=out[9];out[16]=-.32;out[18]=out[12]-.15}
  }
  // crossfade from last frame's pose at every transition
  const pose=f.pose;
  const ease=1-Math.exp(-(f.act?34:28)*dt);
  let w=0;if(f.snapW>0){f.snapW=Math.max(0,f.snapW-dt/f.snapDur);w=eIO(f.snapW)}
  for(let i=0;i<NJ;i++)pose[i]+=(out[i]+(f.snap[i]-out[i])*w-pose[i])*ease;
  {const turn=Math.atan2(Math.sin(f.yaw-(f.lastYaw??f.yaw)),Math.cos(f.yaw-(f.lastYaw??f.yaw)))/Math.max(dt,.008);f.lastYaw=f.yaw;
   f.lean=damp(f.lean||0,clamp(-turn*.035,-.22,.22)*f.run,8,dt)}
  // root transform
  r.root.position.set(f.pos.x,f.y,f.pos.z);
  r.root.rotation.y=f.yaw+(f.slideYaw||0);
  {const s0=f.scale*f.grow,sq=f.hitSq||0;if(sq>.002)r.root.scale.set(s0*(1+sq*.5),s0*(1-sq),s0*(1+sq*.5));else r.root.scale.setScalar(s0)}
  r.body.rotation.x=-f.fall*1.5;r.body.rotation.z=f.lean||0;r.body.position.y=f.fall*.16;
  {
    // the slide lives here (not after the fact) so the skinned model picks it up in modelRetarget
    const k=f.slideK||0;
    f.slideRoll=damp(f.slideRoll||0,clamp(-(f.slideTurn||0)*.1,-.38,.38),9,dt);
    r.body.rotation.z=f.slideRoll*k;
    if(f.hurtK>.01)r.body.rotation.x-=Math.min(1,f.hurtK)*(f.hurtDir||0)*.16;      // torso rocks away from the blow
    if(k>.002){
      const sr=f.slV?clamp(Math.hypot(f.slV.x,f.slV.z)/Math.max(1,f.slideV0||1),0,1):.7;
      const ek=eIO(k<1?k:1),tk=Math.pow(ek,SLV.tiltExp),lk=Math.min(1,ek*SLV.liftLead);
      // the legs reach their pose first, the torso tips back after, and the body is lifted early,
      // so the soles never dip under the floor mid-transition (verified frame by frame against the rig)
      r.body.rotation.x-=tk*(.8+.2*sr)+k*(f.slideJolt||0)*.24;     // leans further back at speed, rocks on impact
      r.body.position.y+=lk*SLV.lift;
    }
  }
  // ---- human weight: lean into acceleration and turns, hips and shoulders counter-rotate, bob, landing squash,
  //      and a wind-up / follow-through on every swing. Layered on the pose, so every character benefits.
  {
    if(f.lnA===undefined){f.lnA=0;f.lnZ=0;f.spdP=f.spd;f.yawP=f.yaw;f.landK=0;f.jumpK=0;f.actLn=0;f.actTw=0}
    const dts=Math.max(dt,.0001),acc=(f.spd-f.spdP)/dts;f.spdP=f.spd;
    const yr=angDiff(f.yawP,f.yaw)/dts;f.yawP=f.yaw;
    f.lnA=damp(f.lnA,clamp(acc*.0045,-.1,.13),9,dt);
    f.lnZ=damp(f.lnZ,clamp(-yr*.014*f.run,-.2,.2),8,dt);
    f.landK=Math.max(0,f.landK-dt*5.5);f.jumpK=Math.max(0,f.jumpK-dt*7);
    let tx=0,tw=0,ty=0;
    if(!f.dead){
      const sl=1-Math.min(1,(f.slideK||0)*1.5),air=f.air;
      tx+=(f.run*.09+f.lnA)*sl;                                   // forward lean while running
      r.body.rotation.z+=f.lnZ*sl;                                // bank into turns
      tw+=Math.sin(f.phase)*.1*f.run*sl;                          // shoulders counter-rotate against the hips
      ty+=Math.abs(Math.sin(f.phase))*.045*f.run*sl*(1-air);     // each stride lifts the body
      tx+=f.landK*.2;ty-=f.landK*.2;                              // landing: knees give
      tx-=f.jumpK*.08;ty+=f.jumpK*.04;                            // take-off: chest opens
      if(air>.3)tx+=clamp(-f.vy*.008,-.08,.07)*air;               // rising: lean back, falling: lean in
      if(f.act&&f.act.A&&!f.act.A.pulse){
        const a=f.act,A=a.A,u=a.t/a.dur;let tl=0,twist=0;
        const side=(a.name==='slashLR'?-1:a.name==='slashRL'?1:0);
        if(u<A.h0){const k=eIO(Math.min(1,u/A.h0));tl=-.13*k;twist=-side*.22*k}           // wind-up: coil back
        else if(u<A.h1){const k=eIO((u-A.h0)/Math.max(.01,A.h1-A.h0));tl=-.13+.38*k;twist=-side*.22+side*.5*k}   // strike: drive through
        else{const k=eIO(Math.min(1,(u-A.h1)/Math.max(.01,1-A.h1)));tl=.25*(1-k);twist=side*.28*(1-k)}          // follow-through settles
        f.actLn=damp(f.actLn,tl,26,dt);f.actTw=damp(f.actTw,twist,26,dt);
      }else{f.actLn=damp(f.actLn,0,12,dt);f.actTw=damp(f.actTw,0,12,dt)}
      tx+=f.actLn;tw+=f.actTw;ty-=Math.abs(f.actLn)*.1;
    }
    r.body.rotation.x+=tx;r.body.rotation.y=tw;r.body.position.y+=ty;
  }
  // sub-sample the swing so fast strikes leave a smooth ribbon
  if(f.trailOn&&f.act&&f.act.A){
    const a=f.act,u1=Math.min(1,a.t/a.dur),u0=Math.max(0,(a.t-dt)/a.dur);
    for(let s=1;s<=3;s++){
      samplePose(a.keys,u0+(u1-u0)*s/4,f.pa2);applyPose(r,f.pa2);r.root.updateMatrixWorld(true);
      r.tip.getWorldPosition(tmpV);r.mid.getWorldPosition(tmpV2);f.trail.push(tmpV,tmpV2);
    }
  }
  applyPose(r,pose);
  // cape: streams backward with speed, ripples at rest
  const sp=clamp(f.spd*.05,0,.55);
  r.capeA.rotation.x=.12+sp+Math.sin(t*2.6)*.03+(f.air>.5?.25:0);
  r.capeB.rotation.x=.1+sp*.9+Math.sin(t*3.4+1)*.06;
  r.capeA.rotation.z=Math.sin(t*1.7)*.03;
  if(r.hair)for(const h of r.hair){h.g.rotation.x=h.b+sp*h.k+Math.sin(t*2.4+h.k*5)*.05;h.g.rotation.z=Math.sin(t*1.6+h.k*3)*.05}
  // shards orbit
  for(const s of r.shards){
    s.a+=dt*s.s;
    s.m.position.set(Math.cos(s.a)*s.r,s.h+Math.sin(s.a*1.7)*.12,Math.sin(s.a)*s.r);
    s.m.rotation.set(s.a*.5,s.a,s.a*.3);
  }
  // ring
  r.ring.rotation.y=t*.6;
  // hit flash + telegraph glow
  const fl=f.flash;
  for(const m of r.mats){const e=m.userData.em;m.emissive.setRGB(e.r+(1-e.r)*fl,e.g+(1-e.g)*fl,e.b+(1-e.b)*fl);m.emissiveIntensity=m.userData.ei+fl*1.4}
  const bm=r.bladeMat,be=bm.userData.em,g=f.glow;
  bm.emissive.setRGB(be.r+(1-be.r)*g,be.g*(1-g*.9),be.b*(1-g*.9));
  bm.emissiveIntensity=bm.userData.ei+g*2.2;
  r.root.updateMatrixWorld(true);
  // trail sampling
  r.tip.getWorldPosition(f.lastTip);r.mid.getWorldPosition(f.lastMid);
  if(f.trailOn)f.trail.push(f.lastTip,f.lastMid);
  f.trail.update(dt);
  return pose;
}
function destroyFighter(f){if(f&&f.model)disposeModel(f);destroyFighterBase(f)}
function destroyFighterBase(f){
  scene.remove(f.rig.root);scene.remove(f.trail.mesh);
  if(f.tele){scene.remove(f.tele.fill);scene.remove(f.tele.edge)}
  f.trail.geo.dispose();
  for(const m of f.rig.mats)m.dispose();
}

/* ---------------------------------------------------------------------
   GAME STATE
   --------------------------------------------------------------------- */
let state='menu';                 // menu | play | paused | dead | won
const camKick={x:0,z:0};                  // a short push of the camera along the direction of a blow
let simT=0,hitStop=0,slowT=0,shake=0,hurtA=0,flashA=0,fovKick=0,abr=0;
let kills=0,combo=0,comboT=0,maxCombo=0,perfects=0,runT=0,endTimer=-1,endWin=false,comboPop=false;
const enemies=[],orbs=[],shocks=[],floaters=[];
let encIdx=0,enc=null,tokensUsed=0;
const SPEED=9.6,DASH_V=27,DASH_T=.26,DASH_CD=.7,GRAV=38,JUMP=13.5,JUMP2=15.5,PULSE_CD=9,LUNGE_K=9,DRAG=9;
const pad={x:0,y:0,prev:[],pd:''},keys={},joy={x:0,y:0},buf={atk:0,kick:0,dash:0,jump:0,pulse:0,slide:0,med:0};
const W={x:0,z:0,m:0,sx:0,sy:0};
let camYaw=0,camYawT=0,camManual=0,camSnapNow=true;      // over-the-shoulder camera heading (0 = looking along +z)
const camSnap=()=>{camSnapNow=true};
const _v=new V3();

/* ---- attack data. u = normalised time; hit window is [h0,h1] ---- */
const ATK={
  // hero
  p1:{pose:'slashRL',dur:.38,h0:.34,h1:.54,reach:2.1,arc:2.5,dmg:14,stun:.3,kb:6,lunge:1.7,lungeU:.24,chain:.56,trail:0x9be0ff},
  p2:{pose:'slashLR',dur:.38,h0:.34,h1:.54,reach:2.1,arc:2.5,dmg:16,stun:.3,kb:6,lunge:1.7,lungeU:.24,chain:.56,trail:0x9be0ff},
  p3:{pose:'overhead',dur:.68,h0:.47,h1:.63,reach:2.5,arc:3.0,dmg:34,stun:1.0,kb:12,lunge:2.3,lungeU:.34,chain:.86,heavy:true,trail:0xffe39a,shock:{r:4.6,dmg:12,speed:15,team:'p'}},
  kick:{pose:'kick',dur:.42,h0:.36,h1:.58,reach:1.8,arc:1.7,dmg:12,stun:.9,kb:15,lunge:1.0,lungeU:.22,chain:.7,heavy:true,trail:0xffb36b},
  pulse:{pose:'pulse',dur:.72,h0:.4,h1:.5,reach:0,arc:0,dmg:0,lunge:0,lungeU:9,chain:2,pulse:true},
  fin:{pose:'overhead',dur:.66,h0:.46,h1:.58,reach:0,arc:0,dmg:0,lunge:0,lungeU:9,chain:2,fin:true,heavy:true},
  wrath:{pose:'pulse',dur:.5,h0:.45,h1:.5,reach:0,arc:0,dmg:0,lunge:0,lungeU:9,chain:2},
  shadow:{pose:'slashRL',dur:.42,h0:.12,h1:.26,reach:3.4,arc:3.6,dmg:46,stun:1.8,kb:2,lunge:0,lungeU:9,chain:.6,heavy:true,backstab:true,key:'shadow'},
  // echoes
  e_slash1:{pose:'slashRL',dur:.95,h0:.40,h1:.62,reach:2.0,arc:2.2,dmg:15,lunge:2.3,lungeU:.3,kbP:7},
  e_slash2:{pose:'slashLR',dur:.66,h0:.40,h1:.62,reach:2.0,arc:2.2,dmg:16,lunge:1.8,lungeU:.28,kbP:7},
  e_thrust:{pose:'thrust',dur:.85,h0:.50,h1:.68,reach:2.7,arc:.8,dmg:15,lunge:3.4,lungeU:.42,kbP:8},
  e_slam:{pose:'overhead',dur:1.5,h0:.56,h1:.72,reach:2.4,arc:2.6,dmg:30,lunge:1.4,lungeU:.45,kbP:12,shock:{r:4,dmg:14,speed:11,team:'e'}},
  // the Reflection
  b_c1:{pose:'slashRL',dur:.7,h0:.40,h1:.62,reach:2.4,arc:2.4,dmg:13,lunge:2.6,lungeU:.3,kbP:8},
  b_c2:{pose:'slashLR',dur:.6,h0:.40,h1:.62,reach:2.4,arc:2.4,dmg:13,lunge:2.2,lungeU:.28,kbP:8},
  b_c3:{pose:'overhead',dur:1.05,h0:.55,h1:.72,reach:2.8,arc:2.8,dmg:22,lunge:2.2,lungeU:.45,kbP:12,shock:{r:3,dmg:12,speed:12,team:'e'}},
  b_dash:{pose:'thrust',dur:.95,h0:.50,h1:.70,reach:3.0,arc:.9,dmg:16,lunge:11,lungeU:.36,kbP:10},
  b_shock:{pose:'overhead',dur:1.6,h0:.55,h1:.72,reach:2.6,arc:2.8,dmg:18,lunge:0,lungeU:.4,kbP:10,shock:{r:8,dmg:18,speed:10,team:'e',center:true}},
  e_mortar:{pose:'cast',dur:1.4,h0:.6,h1:.62,reach:0,arc:0,dmg:0,lunge:0,lungeU:9,mortar:{r:2.5,dmg:16,delay:1.15}},
  e_cast:{pose:'cast',dur:1.2,h0:.56,h1:.58,reach:0,arc:0,dmg:0,lunge:0,lungeU:9,proj:{speed:12.5,dmg:13}},
  e_claw:{pose:'slashRL',dur:.52,h0:.38,h1:.6,reach:1.9,arc:2.2,dmg:11,lunge:2.6,lungeU:.3,kbP:6},
  e_fire:{pose:'cast',dur:1.0,h0:.56,h1:.58,reach:0,arc:0,dmg:0,lunge:0,lungeU:9,proj:{speed:14,dmg:15}},
  e_hell:{pose:'overhead',dur:1.3,h0:.5,h1:.7,reach:2.6,arc:2.8,dmg:24,lunge:1.6,lungeU:.45,kbP:12,shock:{r:5,dmg:16,speed:12,team:'e'}},
  b_call:{pose:'pulse',dur:1.5,h0:.5,h1:.55,reach:0,arc:0,dmg:0,lunge:0,lungeU:9,call:true},
  b_spin:{pose:'spin',dur:1.7,h0:.34,h1:.88,reach:3.2,arc:6.4,dmg:18,lunge:0,lungeU:.3,kbP:11,spin:true},
};
for(const k in ATK)ATK[k].key=k;

const CFG={
  echo:{style:'echo',hp:115,speed:6.4,poise:30,armor:false,orbit:5.6,engage:2.7,cd:[.8,1.7],turn:7,atks:['e_slash1+e_slash2','e_slash1+e_slash2+e_thrust','e_thrust+e_slash2']},
  shield:{style:'bulwark',hp:170,speed:5.2,poise:70,armor:false,guard:true,orbit:4.6,engage:2.6,cd:[1,1.9],turn:3.2,atks:['e_slash1','e_thrust','e_slash1+e_thrust']},
  gorilla:{style:'gorilla',hp:210,speed:6.6,poise:80,armor:true,orbit:3.4,engage:2.9,cd:[.9,1.8],turn:6,atks:['e_claw+e_claw','e_slam','b_dash','e_claw+b_dash']},
  gunner:{style:'gunner',hp:85,speed:.05,poise:30,armor:false,ranged:true,post:true,orbit:30,engage:30,cd:[2.4,3.4],turn:9,atks:['e_mortar']},
  duelist:{style:'duelist',hp:70,speed:8.6,poise:18,armor:false,orbit:6.8,engage:3.4,cd:[.7,1.5],turn:8,atks:['e_thrust','e_thrust+e_slash1','e_slash1+e_slash2']},
  caster:{style:'caster',hp:60,speed:5.6,poise:14,armor:false,ranged:true,orbit:9.5,engage:9.5,cd:[1.3,2.3],turn:7,atks:['e_cast','e_cast+e_cast']},
  brute:{style:'brute',hp:260,speed:4,poise:90,armor:true,orbit:5.2,engage:3,cd:[1.4,2.4],turn:3.8,atks:['e_slam','e_slam+e_slash1']},
  imp:{style:'demon',hp:95,speed:9,poise:22,armor:false,orbit:6.4,engage:3.2,cd:[.6,1.3],turn:9,atks:['e_claw+e_claw','e_thrust+e_claw','e_claw+e_claw+e_thrust']},
  fiend:{style:'archdemon',hp:430,speed:4.8,poise:130,armor:true,orbit:5.6,engage:3.6,cd:[1.2,2.1],turn:4.5,atks:['e_hell','e_slam+e_slash1','e_hell']},
  fdark:{style:'fearDark',hp:330,speed:4.6,poise:110,armor:true,orbit:5.4,engage:3.2,cd:[1.2,2.1],turn:4.5,atks:['e_slam','e_slam+e_slash1'],title:'The Thing in the Dark',fear:'the dark'},
  fdrown:{style:'fearDrown',hp:90,speed:5.8,poise:16,armor:false,ranged:true,orbit:9.5,engage:9.5,cd:[1,1.9],turn:8,atks:['e_fire','e_fire+e_fire'],title:'The Drowning',fear:'deep water'},
  falone:{style:'fearAlone',hp:120,speed:9.8,poise:24,armor:false,orbit:6.6,engage:3.3,cd:[.6,1.3],turn:9,atks:['e_claw+e_claw+e_thrust','e_thrust+e_claw'],title:'The Empty Chair',fear:'being left behind'},
  fforget:{style:'fearForget',hp:200,speed:6.2,poise:60,armor:true,orbit:6,engage:3.6,cd:[1,1.9],turn:6,atks:['e_fire','e_slash1+e_slash2','e_hell'],title:'The Forgetting',fear:'being forgotten'},
  boss:{style:'boss',hp:520,speed:6.2,poise:95,armor:true,boss:true,orbit:5.6,engage:3.4,cd:[.5,1.1],turn:7,atks:[]},
};
function maxAttackers(){return (enemies.some(e=>e.cfg.boss&&e.state==='live')?1:2)*(NET.started?NET.n:1)}

/* ---- world helpers ---- */
function resolveObs(pos,y,r){
  for(const o of obstacles){
    if(y>=o.h-.3)continue;
    const dx=pos.x-o.x,dz=pos.z-o.z,px=o.hw+r,pz=o.hd+r;
    if(Math.abs(dx)<px&&Math.abs(dz)<pz){
      const ox=px-Math.abs(dx),oz=pz-Math.abs(dz);
      if(ox<oz)pos.x+=(dx>=0?1:-1)*ox;else pos.z+=(dz>=0?1:-1)*oz;
    }
  }
}
function groundAt(x,z,y){
  let g=0;
  for(const o of obstacles)if(Math.abs(x-o.x)<o.hw+.05&&Math.abs(z-o.z)<o.hd+.05&&y>=o.h-.35&&o.h>g)g=o.h;
  return g;
}
const onFloor=f=>f.y-groundAt(f.pos.x,f.pos.z,f.y)<=.06&&(f.vy||0)<=.01;
function holdAct(f,dt){if(f.act)f.act.t=Math.min(f.act.t+dt,f.act.dur*.999)}
function turnToward(f,target,maxStep){const d=angDiff(f.yaw,target);f.yaw+=clamp(d,-maxStep,maxStep)}
function floater(x,y,z,txt,color,size=1){floaters.push({x,y,z,txt,color,size,t:0,life:.9,vx:rnd(-.6,.6)})}

/* ---- avatars ---- */
const AV=[
  {id:'wanderer',name:'The Wanderer',style:'wanderer',
   blurb:'A lean traveler. Average height. Skill: Shatter.',
   perk:'Skill — Shatter: a shockwave that breaks the guard of everything around you. Crowd breaker: it dazes everything it hits.',
   ability:'pulse',abilityName:'Shatter',
   hp:100,speed:9.6,dmg:1,atk:1,dashCD:.7,pulseCD:9,pulseDmg:28,pulseR:9.5,armor:1,crit:0,kbRes:1,poiseMul:1,dodgeCD:4},
  {id:'warden',name:'The Warden',style:'warden',
   blurb:'Broad shoulders and bronze plate. Skill: Chain Hook.',
   perk:'Skill — Chain Hook: a chain yanks the enemy you aim at into your blade (casters first). Heavy foes drag YOU to them.',
   ability:'chain',abilityName:'Chain Hook',
   hp:100,speed:9.6,dmg:1,atk:1,dashCD:.7,pulseCD:8,pulseDmg:28,pulseR:9.5,armor:1,crit:0,kbRes:1,poiseMul:1,dodgeCD:4},
  {id:'shade',name:'The Shade',style:'shade',
   blurb:'A lithe huntress. Quiet steps, sharp instincts. Skill: Shadow Strike.',
   perk:'Skill — Shadow Strike: vanish and reappear behind your prey for a brutal backstab that staggers it. Refreshes your dash.',
   ability:'shadow',abilityName:'Shadow Strike',
   hp:95,speed:10.1,dmg:1,atk:1.05,dashCD:.65,pulseCD:9,pulseDmg:28,pulseR:9.5,armor:.95,crit:.04,kbRes:.95,poiseMul:1,dodgeCD:3.5},
  {id:'titan',name:'The Titan',style:'titan',
   blurb:'A helmed juggernaut in blackened plate. Skill: Wrath.',
   perk:'Skill — Wrath: 7 seconds of fury. +50% damage, heal as you hit, nothing makes you flinch. Ends in a ground slam.',
   ability:'wrath',abilityName:'Wrath',
   hp:100,speed:9.6,dmg:1,atk:1,dashCD:.7,pulseCD:18,pulseDmg:28,pulseR:9.5,armor:1,crit:0,kbRes:1,poiseMul:1,dodgeCD:4},
  {id:'seer',name:'The Seer',style:'seer',
   blurb:'A crystal-touched oracle. She sees through every illusion. Skill: Ice Clone.',
   perk:'Skill — Ice Clone: plant a frozen double as bait. When anything strikes it, it shatters and freezes the crowd around it.',
   ability:'afterimage',abilityName:'Ice Clone',
   hp:92,speed:9.8,dmg:1,atk:1,dashCD:.7,pulseCD:10,pulseDmg:30,pulseR:10,armor:.92,crit:.06,kbRes:.9,poiseMul:1,dodgeCD:3.8},
  {id:'phantom',name:'The Phantom',style:'phantom',
   blurb:'A spectral swordsman with a topknot. Lean and swift. Skill: Mirror Step.',
   perk:'Skill — Mirror Step: send a clone ahead, tap again to swap places. Slip past a guard or out of a bad spot.',
   ability:'swapclone',abilityName:'Mirror Step',
   hp:96,speed:10,dmg:1,atk:1.05,dashCD:.65,pulseCD:9,pulseDmg:28,pulseR:9.5,armor:.96,crit:.03,kbRes:.95,poiseMul:1,dodgeCD:3.6},
];
/* ---- outfits: every character can change clothes ---- */
const OUTFITS=[
  {name:'Signature',over:{}},
  {name:'Ashen',over:{cloth:'#34363c',dark:'#15161a',armor:'#6a6e78',hood:'#202228',cape:'#3a3c44',scarf:'#8a8e98',mhair:'mohawk',hairStyle:'bob'}},
  {name:'Crimson Guard',over:{cloth:'#5a1620',dark:'#220a0e',armor:'#c9a23c',hood:'#3a0d14',cape:'#a01c2e',plate:1,scarf:'#e8d6a0',mhair:'slick',hairStyle:'pony'}},
  {name:'Frost',over:{cloth:'#a8c4dc',dark:'#34465a',armor:'#e8f2fa',hood:'#5a7a98',cape:'#dceaf6',plate:1,scarf:'#7ec8ff',mhair:'slick',hairStyle:'long'}},
  {name:'Wayfarer',over:{cloth:'#5a4630',dark:'#2a1e12',armor:'#7a5a34',hood:'#3a2a1a',cape:'#6a7a4a',plate:0,bareArms:1,scarf:'#c8b078',mhair:'long',hairStyle:'long'}},
  {name:'Royal',over:{cloth:'#2a1a50',dark:'#120a28',armor:'#e0b84a',hood:'#1c1038',cape:'#6a2ab0',plate:1,mhair:'slick',hairStyle:'pony'}},
  {name:'Shadowbound',over:{cloth:'#101014',dark:'#050507',armor:'#2a2a34',hood:'#0a0a0e',cape:'#1a0a24',scarf:'#7a1630',mhair:'long',hairStyle:'bob'}},
];
const outfitIdx=i=>{const o=(save.outfits||{})[AV[i].id]|0;return o>=0&&o<OUTFITS.length?o:0};
const outfitOver=i=>(OUTFITS[outfitIdx(i)]||OUTFITS[0]).over;
/* ---- swords: picked separately from the character ---- */
const SWORD_LIST=[
  {id:'mirage',name:"Lanternsteel",desc:"Clean blue steel from the first forge. Balanced cuts, the all-rounder.",
   blade:'steel',bladeEm:0x5ab4ff,sword:1,glow:0x8fd3ff,
   swordDmg:1,swordAtk:1,swordReach:1,swordCrit:0},
  {id:'bulwark',cost:150,need:2,name:"Oathwall",desc:"Heavier hits, longer reach, slower swings. The bronze bulk of the old gate-wardens.",
   blade:'bronze',shape:'broad',bladeEm:0xff9a3c,sword:1.28,glow:0xffa24a,
   swordDmg:1.28,swordAtk:1.18,swordReach:1.2,swordCrit:0},
  {id:'viper',cost:80,need:1,name:"Serpent's Tooth",desc:"Lightning-fast strikes, lighter hits, chance to crit. Green as the old serpent.",
   blade:'viper',shape:'rapier',bladeEm:0x4dffb0,sword:1,glow:0x5dffb0,
   swordDmg:.88,swordAtk:.72,swordReach:.95,swordCrit:.16},
  {id:'drake',cost:600,need:5,name:"Wyrmbrand",desc:"Dragon-forged furnace blade. Power over finesse.",
   blade:'dragon',shape:'flame',bladeEm:0xff6a3c,sword:1.3,glow:0xff5a4a,
   swordDmg:1.22,swordAtk:1.08,swordReach:1.12,swordCrit:.04},
  {id:'moon',cost:260,need:3,name:"Moonglass",desc:"Crystal edge. Long reach and clean power.",
   blade:'crystal',bladeEm:0xe0c0ff,sword:1.12,glow:0xc59bff,
   swordDmg:1.08,swordAtk:.95,swordReach:1.15,swordCrit:.06},
  {id:'ember',cost:400,need:4,name:"Ashfall",desc:"A living flame edge. Fallen echoes burn away in a killing blaze.",
   blade:'fire',bladeEm:0xff6020,sword:1.15,glow:0xff7030,
   swordDmg:1.12,swordAtk:1.02,swordReach:1.05,swordCrit:.05,killFx:'burn'},
  {id:'void',cost:900,need:6,name:"The Unmaking",desc:"An edge cut from the unmade. Long, heavy and cruel.",
   blade:'crystal',shape:'serrated',bladeEm:0x9a5aff,sword:1.38,glow:0x9a5aff,
   swordDmg:1.4,swordAtk:1.1,swordReach:1.22,swordCrit:.08},
  {id:'night',cost:1400,need:7,name:"Dawnbringer",desc:"Forged from the Seventh Fear's own silver, turned against it. The strongest blade in the dark.",
   blade:'dragon',shape:'great',bladeEm:0xffe39a,sword:1.5,glow:0xffe39a,
   swordDmg:1.6,swordAtk:1.0,swordReach:1.28,swordCrit:.1},
  {id:'kitsune',cost:200,need:3,name:"The Moon's Whisper",desc:"A slender curved blade, silent as moonlight. Very quick, deadly crits.",
   blade:'steel',shape:'katana',bladeEm:0xff8ac8,sword:1.1,glow:0xff8ac8,
   swordDmg:.92,swordAtk:.78,swordReach:1.05,swordCrit:.2},
  {id:'dune',cost:350,need:4,name:"Sunsong",desc:"A wide curved sabre that sings of the sun the dark forgot. Balanced, with a wicked arc.",
   blade:'bronze',shape:'scimitar',bladeEm:0xffd36b,sword:1.1,glow:0xffd36b,
   swordDmg:1.12,swordAtk:.95,swordReach:1.08,swordCrit:.08},
];
const SWORDS=SWORD_LIST.concat([
  {id:'spear',cost:150,need:1,name:"Moonpike",desc:"A long thrusting spear. Keeps enemies away, but only hits what is in front.",kind:'spear',shape:'spear',blade:'steel',bladeEm:0x9be0ff,sword:1,glow:0x9be0ff,swordDmg:1,swordAtk:1.05,swordReach:1.6,swordCrit:.05},
  {id:'hammer',cost:350,need:3,name:"Gravebell",desc:"A slow, huge war hammer. Wide swings that throw foes back and leave them dazed.",kind:'hammer',shape:'hammer',blade:'bronze',bladeEm:0xffa24a,sword:1,glow:0xffa24a,swordDmg:1.7,swordAtk:1.5,swordReach:1.05,swordCrit:0},
  {id:'bow',cost:750,need:5,name:"Starfall Bow",desc:"Hold Sword to fire a stream of moon arrows with auto-aim. Light damage per arrow.",kind:'bow',shape:'bow',blade:'steel',bladeEm:0xc9f0ff,sword:1,glow:0xc9f0ff,swordDmg:.42,swordAtk:1,swordReach:1,swordCrit:.06},
]);
{const price={viper:[80,1],kitsune:[250,2],moon:[500,4],night:[1400,7]};
  for(const w of SWORDS){if(price[w.id])[w.cost,w.need]=price[w.id];if(['bulwark','drake','ember','void','dune'].includes(w.id))w.gone=true}}


/* ---- boons: picked between fights, kept for the whole run ---- */
const BOONS={
  vitality:{name:"Ember of the Hearth",desc:'+25 max health, and heal 25 now.',c:'#ff8aa0',apply:s=>{s.maxHp+=25},now:()=>{P.hp=Math.min(P.S.maxHp,P.hp+25)}},
  edge:{name:"Whetstone of the Moon",desc:'+15% damage.',c:'#ffb36b',apply:s=>{s.dmg*=1.15}},
  fleet:{name:"Roadwalker's Stride",desc:'+10% move speed.',c:'#6df0a8',apply:s=>{s.speed*=1.1}},
  phase:{name:"Shadowwoven Cloak",desc:'The dash recharges 25% faster.',c:'#c59bff',apply:s=>{s.dashCD*=.75}},
  leech:{name:"Drinker of Echoes",desc:'Heal 4 health whenever you sever an echo.',c:'#7dffc0',apply:s=>{s.leech+=4}},
  aftershock:{name:"Moonquake",desc:'Shatter is 25% wider and recharges 20% faster.',c:'#8fd3ff',apply:s=>{s.pulseR*=1.25;s.pulseCD*=.8}},
  ironskin:{name:"Gatewarden's Mantle",desc:'Take 12% less damage.',c:'#c0c8d8',apply:s=>{s.armor*=.88}},
  fatal:{name:"Hunter's Moon",desc:'+12% chance to strike critically for double damage.',c:'#ffd36b',apply:s=>{s.crit+=.12}},
  riposte:{name:"Moonlit Grace",desc:'Perfect dodges heal 10 health.',c:'#8fd3ff',apply:s=>{s.dodgeHeal+=10}},
  momentum:{name:"Gathering Storm",desc:'Each hit in your chain adds 2% damage, up to 30%.',c:'#ff7d96',apply:s=>{s.momentum=1}},
  crusher:{name:"Giantfall",desc:'The heavy third hit deals 40% more damage.',c:'#ffe39a',apply:s=>{s.finisher*=1.4}},
};
const STORY=[
 n=>`Before the first dawn, the Moon forged a mirror from her own silver, so that sleepers might look upon their dreams and wake unafraid. But fear is older than the Moon. It crept into the glass, and the glass learned to drink.\n\nNine nights ago it drank Hollowmere whole. The bell fell silent and the sleepers cannot wake. The old songs speak of one who walks the dark with a lantern and a blade, and does not sleep. They call that one the Wanderer.\n\nIt is you, ${n.y}. Eight chambers lie below, one for every fear the glass has swallowed. Each Echo you cut returns a stolen memory and sheds Moonsilver, the Moon's own metal. At the bottom waits the Great Mirror. Break it, and the Moon's gift is hers again.`,
 n=>`The First Fear was Wrath, born when the first hand struck the first hearth. The Mirror keeps it here, banked in iron, still burning.\n\nThe Echoes carry what the old tales call ember-steel: wrath given a blade. But Moonsilver is the Moon's own, ${n.y}. Every coin you take is silver the Mirror cannot forge. Spend it on a blade of your own.`,
 n=>`The Second Fear was Silence: every word the world swallowed instead of speaking. The old tellers say unsaid words never die. They go down to the Gloam and wait.\n\nHere the Mirror has turned them to bone, and the bone to soldiers who only walk. Keep the shards close, ${n.y}. In every myth, the way is found by what was broken.`,
 n=>`The Third Fear was Doubt, and it has no floor. The songs say a hero crossing this hall is met by their own face, and that every hero who answered it was lost.\n\nDo not answer, ${n.y}. Walk past the one who wears your face. Those who stayed to argue with it are still here.`,
 n=>`The Fourth Fear was Grief, and the world's grief wept itself into a sea. Beneath these arches a bell tolls once for every night Hollowmere has slept, and the tide keeps the count.\n\nThe Echoes bear silver the water cannot rust. Do not tarry, ${n.y}. In every telling, the drowned are the ones who stopped moving.`,
 n=>`The Fifth Fear was Guilt, the debt every heart carries and cannot repay. The Mirror does not let it rest. It forges it.\n\nEvery coin of Moonsilver you freed above runs down these channels as liquid light, and Malgrath, who was a smith once and chose to serve the glass, beats it into blades for the Echoes. A hoard left unspent arms the enemy.\n\nBreak the forge, ${n.y}, or be cut by your own coin.`,
 n=>`The Sixth Fear has no name, for the Mirror took even that. The old tellers call it only the Quiet: the dread of being alone, of being forgotten, of the dark that waits without a sound.\n\nThese halls were hollowed by it. No lantern has burned here for an age. The throne is near, ${n.y}. Carry your light, and do not set it down.`,
 n=>`The Seventh Fear is Fear itself, the oldest thing the Moon ever raised a mirror against. It sits the throne in a crown of Moonsilver and speaks with the voice of every sleeper at once, and it tells you to turn back.\n\nThe tales are plain about this hour, ${n.y}. It is no king. It is the dread Hollowmere has paid for ages, and it holds only what the sleepers lend it.\n\nBehind the throne stands the Great Mirror. Strike true, and the Moon's gift is hers again, and the dawn may rise.`];
const MEM=n=>[`A memory slips loose and rises like a spark: the smell of bread at first light.`,`Another spark: children racing a dog down to the river, in a summer no one counted.`,`A lullaby, sung to a child by someone who has since forgotten they could sing.`,`A lantern set in a window, so that any traveler might find the road.`,`Laughter around a long table, everyone speaking at once.`,`A name said aloud like good news. Somewhere, a sleeper stirs.`,`The last door. Beyond it, the Great Mirror, and a town on the edge of waking.`];
const nm=()=>({y:(save.you||'').trim()||'Wanderer'});
let storyGo=null;
let boons=[],levelBoons=[],dmgTaken=0;
/* ---- skill tracking: what hurt you, and how well you played ---- */
const dmgBy={slash:0,slam:0,ring:0,bolt:0,shell:0,blast:0,hazard:0};
const RS={fin:0,slips:0};                       // finishers landed, slides that slipped under a strike
let hitTag='hazard';
function hurtT(tag,a,b,c){hitTag=tag;hurtPlayer(a,b,c)}
function resetRunStats(){for(const k in dmgBy)dmgBy[k]=0;RS.fin=RS.slips=0;hitTag='hazard'}
const projs=[];

/* ---- levels ---- */
const ECHO_BASE=Object.assign({},STY.echo);
const LEVELS=[
  {name:'The Moonglass Stair',sub:'The first hall, where the glass cracked. Echoes with shards for blades.',hp:1,dmg:1,theme:0,echo:null,surprise:'mirror_flash',
   enc:[['The First Reflection',['echo','echo','echo']],['Twin Edges',['echo','shield','duelist','echo']],['The Iron Echo',['brute','echo','echo','echo']],
        ['Shattered Glass',['duelist','duelist','echo','echo','echo']],['Weight of the Past',['brute','duelist','shield','echo','echo']],['The Last Hall',['brute','brute','duelist','echo','echo']]],
   boss:{name:'The Cracked Reflection',style:'boss',hp:620,speed:6.2,spin:true}},
  {name:'The Vault of Wrath',sub:'The First Fear. Heat without light. Echoes carry ember-steel.',hp:1.15,dmg:1.1,theme:1,surprise:'ember_rain',
   echo:{cloth:'#5c2c1a',dark:'#2a130b',armor:'#b0602c',hood:'#331a10',cape:'#8a3414',glow:0xff7a30,eye:0xffd0a0,ring:0xff7a30},
   enc:[['Kindling',['imp','imp','shield','echo']],['Spark and Shadow',['caster','shield','echo','echo','imp']],['Twin Anvils',['brute','brute','imp']],
        ['Crossfire',['caster','duelist','imp','echo','echo']],['The Furnace',['brute','caster','caster','imp','imp']],['Molten Gate',['fiend','imp','imp','echo','echo']]],
   boss:{name:'Ashen Wrath',style:'bossEmber',hp:780,speed:6.9,spin:true,dashBias:true}},
  {name:'The Catacombs of Silence',sub:'The Second Fear. Unsaid words, turned to bone.',hp:1.3,dmg:1.2,theme:2,surprise:'shadow_pulse',
   echo:{cloth:'#1d4a34',dark:'#0d2218',armor:'#4f9a6a',hood:'#10301f',cape:'#1f6a45',glow:0x7dff9a,eye:0xd8ffe0,ring:0x7dff9a},
   enc:[['Bonewalk',['shield','echo','echo','echo','echo']],['Whispers',['caster','caster','echo','echo','falone']],['Three Knives',['duelist','duelist','shield','echo','echo']],
        ['The Ossuary',['fdark','caster','caster','echo']],['Swarm',['echo','echo','echo','echo','duelist','duelist','imp']],['Crypt Gate',['fdark','brute','caster','caster','falone']]],
   boss:{name:'The Voiceless Warden',style:'bossGloam',hp:920,speed:6.4,call:true,spin:true}},
  {name:'The Atrium of Doubt',sub:'The Third Fear. The floor is a promise the Mirror breaks.',hp:1.5,dmg:1.3,theme:3,surprise:'void_pull',
   echo:{cloth:'#2a1a4a',dark:'#120a24',armor:'#7a58c0',hood:'#1a1030',cape:'#4a2a8a',glow:0xd09bff,eye:0xf0dcff,ring:0xd09bff},
   enc:[['No Echo',['duelist','duelist','caster','fforget','echo']],['Pressure',['brute','shield','duelist','echo','echo']],['Choir',['caster','caster','fdrown','echo','echo','echo']],
        ['Knife Rain',['brute','duelist','duelist','caster','falone','imp']],['Wall of Iron',['fiend','brute','caster','caster','echo']],['Last Mirror',['fforget','brute','duelist','duelist','caster','echo','echo']]],
   boss:{name:'The Face That Answers',style:'bossMirror',hp:1080,speed:6.8,call:true,spin:true,aggr:true}},
  {name:'Hollowmere Village',sub:'Out under the moon at last. The town sleeps, and something walks its streets.',hp:1.7,dmg:1.45,theme:4,surprise:'flood_slow',
   echo:{cloth:'#12405a',dark:'#06182a',armor:'#3a9ac4',hood:'#0a2a40',cape:'#0a5a8a',glow:0x4ac8ff,eye:0xd8f8ff,ring:0x4ac8ff},
   enc:[['First Tide',['shield','echo','echo','echo','echo','echo']],['Undertow',['fdrown','fdrown','echo','echo','echo']],['Black Water',['fdrown','fdrown','fdrown','falone','echo','echo']],
        ['Drowned Choir',['caster','caster','fdrown','fforget','echo','echo','echo']],['The Deep End',['fdark','fdark','fdrown','echo','echo','echo']],['Flood Gate',['fiend','fdrown','fdrown','duelist','echo','echo','echo']]],
   boss:{name:'The Bell-Drowned King',style:'bossDrown',hp:1300,speed:6.6,call:true,spin:true,aggr:true}},
  {name:'The Forge of Guilt',sub:'The Fifth Fear. Where the Mirror forges blades from the coins you free.',hp:1.95,dmg:1.6,theme:5,surprise:'ember_rain',
   echo:{cloth:'#4a1010',dark:'#200606',armor:'#c03020',hood:'#2a0808',cape:'#8a1408',glow:0xff3010,eye:0xffe070,ring:0xff3010},
   enc:[['Cinders',['imp','imp','imp','imp','echo','echo']],['Hammer and Tongs',['fiend','imp','imp','echo','echo']],['Choke on Smoke',['fdark','imp','imp','caster','caster','echo']],
        ['Red Hands',['imp','imp','imp','falone','falone','echo','echo']],['Twin Fiends',['fiend','fiend','imp','echo','echo','echo']],['The Anvil Gate',['fiend','fdark','brute','imp','imp','caster','echo']]],
   boss:{name:'Malgrath, the Forgemaster',style:'bossHell',hp:1500,speed:6.8,call:true,spin:true,aggr:true,dashBias:true}},
  {name:'The Halls of the Quiet',sub:'The Sixth Fear. Nothing here makes a sound.',hp:2.2,dmg:1.75,theme:6,surprise:'shadow_pulse',
   echo:{cloth:'#3a3a48',dark:'#16161e',armor:'#a8a8c0',hood:'#22222c',cape:'#4a4a62',glow:0xe0e0ff,eye:0x101018,ring:0xe0e0ff},
   enc:[['Empty Rooms',['falone','falone','falone','echo','echo','echo','echo']],['Names Unspoken',['fforget','fforget','falone','echo','echo','echo']],['Lights Out',['fdark','fdark','fdark','echo','echo','echo']],
        ['Cold Water',['fdrown','fdrown','fdrown','fforget','falone','echo','echo']],['All Four Fears',['fdark','fdrown','falone','fforget','echo','echo','echo','echo']],['The Last Door',['fiend','fdark','fforget','falone','fdrown','echo','echo','echo']]],
   boss:{name:'The Quiet',style:'bossHollow',hp:1700,speed:7,call:true,spin:true,aggr:true}},
  {name:'The Throne of the Seventh Fear',sub:'Fear itself. The Great Mirror stands behind the throne.',hp:2.5,dmg:1.9,theme:7,surprise:'throne_quake',
   echo:{cloth:'#3a0818',dark:'#14030a',armor:'#c01840',hood:'#240510',cape:'#7a0a28',glow:0xff1850,eye:0xffe0a0,ring:0xff1850},
   enc:[['The Gathering',['echo','echo','echo','echo','echo','echo','imp','imp']],['Court of Demons',['fiend','imp','imp','imp','echo','echo','echo']],['Fear Incarnate',['fdark','fdrown','falone','fforget','imp','imp','echo','echo']],
        ['Royal Guard',['fiend','fiend','fdark','brute','echo','echo','echo']],['No Mercy',['fiend','fdark','fdark','fforget','falone','fdrown','imp','imp','echo']],['The Final Stair',['fiend','fiend','fdark','fforget','fdrown','falone','imp','imp','echo','echo']]],
   boss:{name:'The Seventh Fear',style:'bossThrone',hp:2100,speed:7.2,call:true,spin:true,aggr:true,dashBias:true}},
];
let levelIdx=0,LV=LEVELS[0],ENC=[];
/* ---- daily descent, chain, seals ---- */
let DAILY=0,lastChain=0,hemiBase=0,seals=null,seenEnc=0;const wisps=[];
const today=()=>+new Date().toISOString().slice(0,10).replace(/-/g,'');
const drand=k=>DAILY&&!NET.started?mulberry(DAILY*31+k):Math.random;
const has=(a,b)=>boons.includes(a)&&boons.includes(b);
const DUOS=[['edge','fatal','Silver Harvest: kills shed extra coins'],['leech','momentum','Blood Tide: kills hold your chain longer'],['phase','riposte','Moon Dancer: perfect dodges add 5 chain'],['crusher','aftershock','World Breaker: heavy kills burst outward']];
function onKill(e,o){
  wisps.push({x:e.pos.x,y:1.2,z:e.pos.z,t:0});
  if(o.remote)return;
  if(has('leech','momentum'))comboT=4;
  if(has('edge','fatal'))earnCoins(2,e.pos.x,e.pos.z);
  if(has('crusher','aftershock')&&o.heavy){ringFx(e.pos.x,e.pos.z,.3,4,.4,0xffe39a,1);for(const n of enemies)if(n!==e&&n.state!=='dead'&&Math.hypot(n.pos.x-e.pos.x,n.pos.z-e.pos.z)<4)damageEnemy(n,30,{dx:0,dz:0})}
  if(!NET.started&&enemies.every(n=>n===e||n.state==='dead'))slowT=Math.max(slowT,.9);
}
function moonTick(dt){
  if(lastChain>=10&&!combo){toast('Chain of '+lastChain+' lost','#ff8aa0');Snd.play('hurt')}
  lastChain=combo;Music.rate(1+Math.min(combo,30)*.004);
  heroLight.intensity=12+Math.min(combo,30)*.9;
  hemi.intensity=hemiBase+Math.min(encIdx,8)*.1;
  for(let i=wisps.length-1;i>=0;i--){const w=wisps[i];w.t+=dt;const k=1-Math.exp(-w.t*w.t*8*dt);
    w.x=lerp(w.x,P.pos.x,k);w.z=lerp(w.z,P.pos.z,k);w.y=lerp(w.y,1.2,k)+(w.t<.4?dt*3:0);
    emit(w.x,w.y,w.z,0,.3,0,.35,.45,.05,.6,.85,1,.9);
    if(w.t>.4&&Math.hypot(w.x-P.pos.x,w.z-P.pos.z)<.5||w.t>3)wisps.splice(i,1)}
  if(NET.started)return;
  if(encIdx>seenEnc){seenEnc=encIdx;if(encIdx===1){
    const at=[[-3,0],[0,3],[3,0]].map(([x,z])=>{const p=new V3(P.pos.x+x,0,P.pos.z+z);snapOpen(p,.6);return p});
    const r=drand(7),order=[0,1,2].sort(()=>r()-.5);
    seals={at,order,step:0,t:0,on:-1,beat:-1};toast('Moon Seals: step on them in the order they flash','#ffe39a')}}
  if(!seals)return;
  seals.t+=dt;const beat=Math.floor(seals.t/.6);
  if(!seals.m)seals.m=seals.at.map(p=>{const m=new THREE.Mesh(new THREE.CircleGeometry(.95,32),new THREE.MeshBasicMaterial({color:0x4a7ad0,transparent:true,opacity:.55,depthWrite:false}));m.rotation.x=-Math.PI/2;m.position.set(p.x,.09,p.z);scene.add(m);return m});
  seals.m.forEach((m,i)=>{const lit=i===seals.order[beat%5],done=seals.order.indexOf(i)<seals.step;m.material.color.setHex(lit?0xffd86a:done?0x5fe0a0:0x4a7ad0);m.material.opacity=lit?.95:.55});
  if(beat!==seals.beat){seals.beat=beat;const p=seals.at[seals.order[beat%5]];
    for(const q of seals.at)ringFx(q.x,q.z,.8,.9,.7,0x4a6a99,.7);
    if(p)ringFx(p.x,p.z,.1,1.2,.5,0xffe39a,1)}
  const on=seals.at.findIndex(p=>Math.hypot(p.x-P.pos.x,p.z-P.pos.z)<1);
  if(on>=0&&on!==seals.on){
    if(on===seals.order[seals.step]){seals.step++;Snd.play('pickup');
      if(seals.step===3){earnCoins(30,P.pos.x,P.pos.z);P.hp=P.maxHp;toast('Tomb treasure claimed','#ffe39a');dropSeals();return}}
    else{seals.step=0;hurtPlayer(12);toast('A trap! Watch the order again','#ff8aa0')}}
  seals.on=on;
}
const arrows=[];let bowHeld=false,bowCD=0;
/* ---- replays: a fresh layout, a night twist and two contracts once a level has been beaten ---- */
let RUNSEED=0,TWIST=0,contracts=[];
const TWISTS=['',' Treasure Night: Moonsilver x1.5.',' Glass Moon: you hit 40% harder, and so do they.',' Wild Stone: the boulder rolls much faster.'];
const CONTRACTS=[['reach a chain of 8',()=>maxCombo>=8],['take under 90 damage',()=>dmgTaken<90],['finish within 7 minutes',()=>runT<420],['make 3 perfect dodges',()=>perfects>=3],['reach a chain of 15',()=>maxCombo>=15]];
function rollRun(li){
  const replay=!NET.started&&!DAILY&&!!save.best[li];
  RUNSEED=replay?1+Math.floor(Math.random()*2e9):0;TWIST=replay?1+Math.floor(Math.random()*3):0;
  contracts=replay?CONTRACTS.slice().sort(()=>Math.random()-.5).slice(0,2):[];
}
function runBrief(){return contracts.length?TWISTS[TWIST]+' Contracts (+25 each): '+contracts.map(c=>c[0]).join('; ')+'.':''}
const xhair=document.createElement('div');xhair.id='xhair';$('app').appendChild(xhair);
const _xv=new V3(),_tg=new V3();let headshots=0;
function aimRay(){            // what the screen centre is pointing at: a foe's body, its head, or open space
  camera.getWorldDirection(_xv);const c=camera.position,h2=_xv.x*_xv.x+_xv.z*_xv.z||1;let best=null,bt=40;
  for(const e of DM()?Object.values(NET.rp):enemies){if(e.state==='dead')continue;
    const t=((e.pos.x-c.x)*_xv.x+(e.pos.z-c.z)*_xv.z)/h2,sc=e.scale||1,y=c.y+_xv.y*t-(e.y||0);
    if(t>2&&t<bt&&y>0&&y<2.3*sc&&Math.hypot(c.x+_xv.x*t-e.pos.x,c.z+_xv.z*t-e.pos.z)<.55*sc){bt=t;best={e,head:y>1.55*sc}}}
  _tg.copy(c).addScaledVector(_xv,best?bt:25);return best;
}
function fireBow(){
  if(bowCD>0||P.stun>0||P.dead||P.sliding||P.dashT>0)return;bowCD=.24;P.shotK=1;P.aimT=.8;
  P.yaw=P.yawT=camYaw;                                             // turn at once to where you are looking
  const lv=save.aim??1;
  if(!aimRay()&&lv){let best=null,bd=lv>1?.28:.12;
    for(const e of DM()?Object.values(NET.rp):enemies){if(e.state==='dead'||Math.hypot(e.pos.x-P.pos.x,e.pos.z-P.pos.z)>22)continue;
      _xv.set(e.pos.x,(e.y||0)+1.1*(e.scale||1),e.pos.z).project(camera);const d=Math.hypot(_xv.x*camera.aspect,_xv.y);if(_xv.z<1&&d<bd){bd=d;best=e}}
    if(best){_tg.set(best.pos.x,(best.y||0)+1.1*(best.scale||1),best.pos.z);P.yaw=P.yawT=Math.atan2(best.pos.x-P.pos.x,best.pos.z-P.pos.z)}}
  const m=new THREE.Mesh(new THREE.BoxGeometry(.07,.07,.9),new THREE.MeshBasicMaterial({color:0xc9f0ff}));
  m.position.set(P.pos.x,P.y+1.35,P.pos.z);const v=_tg.clone().sub(m.position).normalize();m.lookAt(_tg);scene.add(m);
  arrows.push({m,v,life:.9});Snd.play('swing',false);
}
function bowTick(dt){
  const bow=P.sw&&P.sw.kind==='bow',on=bow&&state==='play'&&!document.querySelector('.screen.on');
  xhair.style.display=on?'block':'none';
  if(on){const h=aimRay();xhair.classList.toggle('lock',!!h);xhair.classList.toggle('head',!!(h&&h.head))}
  bowCD-=dt;if(on&&bowHeld)fireBow();
  for(let i=arrows.length-1;i>=0;i--){const a=arrows[i];a.life-=dt;let dead=a.life<=0;
    for(let k=0;k<5&&!dead;k++){          // small steps so arrows never skip past a target
      const p=a.m.position;p.addScaledVector(a.v,dt*6.4);
      if(p.y<0||blockedAt(p.x,p.z)){dead=true;break}
      const e=(DM()?Object.values(NET.rp):enemies).find(n=>{const sc=n.scale||1,y=p.y-(n.y||0);return n.state!=='dead'&&y>0&&y<2.3*sc&&Math.hypot(n.pos.x-p.x,n.pos.z-p.z)<.6*sc});
      if(!e)continue;
      const head=p.y-(e.y||0)>1.55*(e.scale||1),o={dx:a.v.x,dz:a.v.z,kb:1.2,stun:.06},dmg=14*P.S.dmg*(head?2:1);
      const hit=DM()?pvpHit(e,dmg,o):damageEnemy(e,dmg,o);dead=true;
      if(head&&hit!==false){headshots++;if(!NET.started)earnCoins(2,p.x,p.z);toast('HEADSHOT','#ffd36b')}
    }
    if(dead){sparks(a.m.position,0,0,6,0xc9f0ff,4,.1);scene.remove(a.m);a.m.geometry.dispose();a.m.material.dispose();arrows.splice(i,1)}
  }
}
{const hold=v=>()=>{bowHeld=v};const b=$('bAtk');b.addEventListener('pointerdown',hold(true));
  for(const n of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(n,hold(false));
  addEventListener('keydown',e=>{if(e.code==='KeyJ')bowHeld=true});addEventListener('keyup',e=>{if(e.code==='KeyJ')bowHeld=false});addEventListener('blur',hold(false))}
function dropSeals(){if(seals&&seals.m)for(const m of seals.m){scene.remove(m);m.geometry.dispose();m.material.dispose()}seals=null}
/* level 1 landmarks and special rooms (solo) */
let decor=null,rooms1=null;
function buildDecor(){
  FLOW=false;
  if(decor){think=null;scene.remove(decor);decor.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}});decor=null;rooms1=null}
  if(NET.started)return;
  const start=rooms[LAY.main.rooms[0]],skip=[start,rooms[LAY.main.rooms[1]],rooms[LAY.B]];
  const free=rooms.filter(r=>!skip.includes(r)).sort((a,b)=>Math.hypot(a.wx-start.wx,a.wz-start.wz)-Math.hypot(b.wx-start.wx,b.wz-start.wz));
  if(free.length<3)return;
  if(RUNSEED)free.sort(()=>Math.random()-.5);decor=new THREE.Group();scene.add(decor);
  const put=(geo,color,x,y,z,glow=0,parent=decor)=>{const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:glow,roughness:.8,flatShading:true}));m.position.set(x,y,z);m.castShadow=true;parent.add(m);return m};
  const box=(w,h,d)=>new THREE.BoxGeometry(w,h,d),cyl=(a,b,h)=>new THREE.CylinderGeometry(a,b,h,9);
  const list=setFlow(free),[A,B,C]=list;buildThink(list);
  if(levelIdx===0)return;                       // nothing extra while the player is still learning
  // 1 moon pool under a dead tree: heals
  put(cyl(2.3,2.5,.16),0x3f8fd8,A.wx,.1,A.wz,.55);
  put(cyl(.18,.45,4),0x2a2430,A.wx+2.9,2,A.wz+1);
  for(const [dx,y,a] of [[2.3,3.4,.9],[3.5,3.9,-.8],[2.6,4.3,.4]])put(cyl(.05,.12,1.7),0x2a2430,A.wx+dx,y,A.wz+1).rotation.z=a;
  // 2 boulder run past a fallen statue
  const rock=put(new THREE.IcosahedronGeometry(.95,1),0x8a7f76,B.wx,.95,B.wz);
  put(box(1,3.2,.9),0x6f7688,B.wx-3.6,.55,B.wz+3.6).rotation.z=1.45;put(new THREE.DodecahedronGeometry(.6),0x6f7688,B.wx-1.4,.5,B.wz+3.9);
  // 3 broken mirror and a lever that raises a treasure chest
  for(const [dx,h,a] of [[-.9,3.4,.1],[.2,2.5,-.14],[1.1,1.6,.3]])put(box(.8,h,.12),0x9fd0ff,C.wx+dx,h/2,C.wz+3.8,.4).rotation.z=a;
  const arm=put(box(.18,1.5,.18),0xffc35a,C.wx-3,.8,C.wz,.3);arm.rotation.z=.6;put(box(.8,.3,.8),0x444a5a,C.wx-3,.15,C.wz);
  const chest=new THREE.Group();chest.position.set(C.wx+2.5,-1.2,C.wz);decor.add(chest);
  put(box(1.3,.8,.9),0x7a4a22,0,.4,0,0,chest);put(box(1.36,.2,.96),0xffd86a,0,.88,0,.5,chest);
  rooms1={A,B,C,rock,arm,chest,heal:40,pulled:false,paid:false,t:0,told:new Set()};
}
function decorTick(dt){
  const d=rooms1;if(!d)return;d.t+=dt;
  const near=(x,z,r)=>Math.hypot(P.pos.x-x,P.pos.z-z)<r;
  for(const [r,text] of [[d.A,'Moon Pool: stand in the water to heal'],[d.B,'Boulder run: jump it or wait'],[d.C,'Broken Mirror: find the lever']])
    if(!d.told.has(r)&&near(r.wx,r.wz,6)){d.told.add(r);toast(text,'#8fd3ff')}
  if(d.heal>0&&P.hp<P.maxHp&&P.y<.3&&near(d.A.wx,d.A.wz,2.3)){const h=Math.min(d.heal,dt*9,P.maxHp-P.hp);P.hp+=h;d.heal-=h}
  const x=d.B.wx+Math.sin(d.t*((TWIST===3?2.6:1.5)+levelIdx*.12))*4;d.rock.position.x=x;d.rock.rotation.z=-x/.95;
  if(P.y<1.1&&near(x,d.B.wz,1.35))hurtPlayer(14);
  if(!d.pulled&&near(d.C.wx-3,d.C.wz,1.3)){d.pulled=true;d.arm.rotation.z=-.6;Snd.play('pickup');toast('Something rises…','#ffe39a')}
  if(d.pulled){d.chest.position.y=Math.min(0,d.chest.position.y+dt*.8);
    if(!d.paid&&d.chest.position.y>=0&&near(d.chest.position.x,d.chest.position.z,1.5)){d.paid=true;earnCoins(25,P.pos.x,P.pos.z);toast('Treasure claimed','#ffe39a')}}
}
/* ---- thinking: trick enemies and puzzle rooms (solo) ---- */
let think=null,foeN=0,hintT=0;
const flat=(r,color,op,x,z)=>{const m=new THREE.Mesh(new THREE.CircleGeometry(r,32),new THREE.MeshBasicMaterial({color,transparent:true,opacity:op,depthWrite:false}));m.rotation.x=-Math.PI/2;m.position.set(x,.1,z);decor.add(m);return m};
const inMoon=e=>think&&think.moon.some(p=>Math.hypot(e.pos.x-p[0],e.pos.z-p[1])<3);
function hint(t){if(hintT<=0){hintT=4;toast(t,'#ffe39a')}}
function tricked(e,o){          // true when the hit fails
  if(!think)return false;
  if(e.trick==='knight'&&!e.act&&o&&(o.dx*Math.sin(e.yaw)+o.dz*Math.cos(e.yaw))<-.35){hint('Mirror Knight: strike its back, or while it swings');Snd.play('select');return true}
  if(e.trick==='shade'&&!inMoon(e)){hint('Shade: lure it into a circle of moonlight');return true}
  return false;
}
/* finished-looking props for the puzzle rooms */
const std=(color,o={})=>new THREE.MeshStandardMaterial(Object.assign({color,roughness:.55,metalness:.2},o));
function prop(parent,geo,mat,x=0,y=0,z=0){const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;parent.add(m);return m}
const group=(x,z,parent=decor)=>{const g=new THREE.Group();g.position.set(x,0,z);parent.add(g);return g};
function plinth(x,z,r){const g=group(x,z);prop(g,new THREE.CylinderGeometry(r,r*1.18,.22,16),std(0x565d72,{roughness:.9}),0,.11);prop(g,new THREE.TorusGeometry(r*.96,.035,8,32),std(0xc9a85a,{metalness:.8,roughness:.3}),0,.23).rotation.x=Math.PI/2;return g}
function mirrorProp(x,z){
  plinth(x,z,.85);const g=group(x,z),silver=std(0xb9c4d8,{metalness:.9,roughness:.25});
  prop(g,new THREE.CircleGeometry(.72,48),std(0x9fc8ff,{metalness:1,roughness:.04,emissive:0x1d3f6e,side:THREE.DoubleSide}),0,1.25).scale.y=1.3;
  prop(g,new THREE.TorusGeometry(.76,.09,12,48),silver,0,1.25).scale.y=1.3;
  prop(g,new THREE.OctahedronGeometry(.14),std(0xffe39a,{emissive:0xffc35a,emissiveIntensity:.8}),0,2.36);
  for(const s of[-1,1])prop(g,new THREE.CylinderGeometry(.05,.08,1.3,10),silver,s*.86,.85);
  return g;
}
function beamProp(){const glow=(r,color,opacity)=>{const geo=new THREE.CylinderGeometry(r,r,1,12,1,true);geo.rotateX(Math.PI/2);return new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color,transparent:true,opacity,blending:THREE.AdditiveBlending,depthWrite:false}))};
  const m=glow(.035,0xe8f4ff,.9);m.add(glow(.14,0x5f9bff,.22));decor.add(m);return m}
function leverProp(x,z,color){
  const base=plinth(x,z,.5),g=group(x,z),gem=std(color,{emissive:color,emissiveIntensity:.7,roughness:.2});
  prop(base,new THREE.BoxGeometry(.5,.3,.34),std(0x3b4152),0,.36);prop(base,new THREE.OctahedronGeometry(.15),gem,0,.38,-.22).scale.z=.35;   // carved symbol
  prop(g,new THREE.CylinderGeometry(.045,.06,1,10),std(0x8a6a3a,{metalness:.7,roughness:.35}),0,.95);prop(g,new THREE.SphereGeometry(.14,16,12),gem,0,1.5);
  return g;
}
function chestProp(x,z,color){
  const g=group(x,z),wood=std(color,{roughness:.7}),gold=std(0xd9b45a,{metalness:.85,roughness:.3});
  prop(g,new THREE.BoxGeometry(1.3,.6,.85),wood,0,.3);
  const lid=group(0,0,g);lid.position.set(0,.6,-.425);
  const top=prop(lid,new THREE.CylinderGeometry(.425,.425,1.3,20,1,false,0,Math.PI),wood,0,0,.425);top.rotation.z=Math.PI/2;
  for(const bx of[-.5,.5]){prop(g,new THREE.BoxGeometry(.09,.63,.89),gold,bx,.31);const b=prop(lid,new THREE.TorusGeometry(.43,.035,8,24,Math.PI),gold,bx,0,.425);b.rotation.y=Math.PI/2}
  prop(g,new THREE.BoxGeometry(.18,.22,.08),gold,0,.5,.45);
  g.userData={lid,open:false};return g;
}
function solved(x,z,color){ringFx(x,z,.4,4,.8,color,1);for(let i=0;i<3;i++)sparks({x,y:.8+i*.5,z},0,0,14,color,5,.12);Snd.play('pickup')}
function frameRoom(r,color){          // corner pillars, a back arch and two banners in the puzzle's colour
  const stone=std(0x7b8299,{roughness:.92,metalness:.05}),trim=std(0xc9a85a,{metalness:.8,roughness:.3}),cloth=std(color,{roughness:.95,side:THREE.DoubleSide,emissive:color,emissiveIntensity:.12});
  for(const sx of[-1,1])for(const sz of[-1,1]){const g=group(r.wx+sx*6,r.wz+sz*6);
    prop(g,new THREE.BoxGeometry(1.2,.35,1.2),stone,0,.17);prop(g,new THREE.CylinderGeometry(.38,.46,4.4,12),stone,0,2.55);
    prop(g,new THREE.BoxGeometry(1.1,.3,1.1),stone,0,4.9);prop(g,new THREE.TorusGeometry(.45,.05,8,24),trim,0,.6).rotation.x=Math.PI/2}
  const a=group(r.wx,r.wz+6);
  prop(a,new THREE.TorusGeometry(6,.3,10,48,Math.PI),stone,0,4.9).scale.y=.38;
  prop(a,new THREE.OctahedronGeometry(.42),trim,0,7.2);
  for(const s of[-1,1]){const b=group(s*3.4,0,a);
    prop(b,new THREE.CylinderGeometry(.05,.05,1.5,8),trim,0,5.7).rotation.z=Math.PI/2;
    prop(b,new THREE.PlaneGeometry(1.25,2.4),cloth,0,4.45);prop(b,new THREE.ConeGeometry(.62,.55,3),cloth,0,3.0).rotation.x=Math.PI;b.children[2].scale.z=.05;
    prop(b,new THREE.CircleGeometry(.28,24),trim,0,4.65,-.02)}
}
function buildThink(free){
  const g=(geo,color,x,y,z,glow=.3)=>{const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:glow,roughness:.6}));m.position.set(x,y,z);decor.add(m);return m};
  const box=(w,h,d)=>new THREE.BoxGeometry(w,h,d);
  foeN=0;think={moon:(levelIdx>=5?rooms:[]).filter(r=>r!==rooms[LAY.main.rooms[0]]).map(r=>{flat(3,0x8fb8ff,.2,r.wx-2,r.wz-2);const rim=new THREE.Mesh(new THREE.RingGeometry(2.82,3,48),new THREE.MeshBasicMaterial({color:0xcfe6ff,transparent:true,opacity:.75,depthWrite:false}));rim.rotation.x=-Math.PI/2;rim.position.set(r.wx-2,.12,r.wz-2);decor.add(rim);return [r.wx-2,r.wz-2]})};
  const [,,,D,E,F]=free;[[D,0x274a8a],[E,0x8a3a2a],[F,0x2f6a48]].forEach(([r,c])=>r&&frameRoom(r,c));
  if(D){          // mirror puzzle: turn each mirror until the moonbeam moves on
    const pts=[[-5,-4],[-5,3],[3,3],[3,-3],[-1,-3]].map(([x,z])=>[D.wx+x,D.wz+z]);
    g(new THREE.SphereGeometry(.24),0xcfe6ff,pts[0][0],1.2,pts[0][1],.35);
    const mir=[1,2,3].map(i=>{const m=mirrorProp(pts[i][0],pts[i][1]);return {m,turn:1+Math.floor(Math.random()*3),on:false}});
    const beam=[0,1,2,3].map(beamProp);plinth(pts[0][0],pts[0][1],.6);plinth(pts[4][0],pts[4][1],.7);
    think.mir={D,pts,mir,beam,gem:g(new THREE.OctahedronGeometry(.6),0x445577,pts[4][0],1.2,pts[4][1]),done:false};
  }
  if(E&&levelIdx>=1){          // riddle: the carving gives the order
    const names=['what burns','what guides sailors','what silver is named for'],col=[0xff8a3a,0xffffff,0x6fa8ff];
    const order=[0,1,2].sort(()=>Math.random()-.5);
    think.rid={E,order,step:0,on:-1,done:false,clue:'Carving: first '+names[order[0]]+', then '+names[order[1]]+', last '+names[order[2]],
      lev:[0,1,2].map(i=>({x:E.wx-3+i*3,z:E.wz+3.5,m:leverProp(E.wx-3+i*3,E.wz+3.5,col[i])}))};
  }
  if(F&&levelIdx>=3)think.pick={F,done:false,a:chestProp(F.wx-2.5,F.wz,0x2f7a50),b:chestProp(F.wx+2.5,F.wz,0x8a4a22)};
}
function thinkTick(dt){
  const t=think;if(!t)return;hintT-=dt;
  const near=(x,z,r)=>Math.hypot(P.pos.x-x,P.pos.z-z)<r;
  for(const e of enemies){
    if(e.trick===undefined&&e.state==='live'){const k=++foeN%4;e.trick=e.maxHp<250&&k===2&&levelIdx>=3?'knight':e.maxHp<250&&k===0&&levelIdx>=5?'shade':'';
      if(e.trick){const m=new THREE.Mesh(e.trick==='knight'?new THREE.CircleGeometry(.42,20):new THREE.TorusGeometry(.5,.06,8,24),new THREE.MeshBasicMaterial({color:e.trick==='knight'?0xcfe6ff:0x8a4cff,side:THREE.DoubleSide}));
        if(e.trick==='knight')m.position.set(0,1.15,.55);else{m.position.y=2.35;m.rotation.x=Math.PI/2}e.rig.root.add(m);e.mark=m}}
    if(rooms1&&e.state==='live'&&Math.hypot(e.pos.x-rooms1.rock.position.x,e.pos.z-rooms1.B.wz)<1.4&&!(e.rockT>performance.now())){e.rockT=performance.now()+1500;const k=e.trick;e.trick='';damageEnemy(e,60,{dx:0,dz:0});e.trick=k}
  }
  const q=t.mir;
  if(q){let lit=!0;
    q.mir.forEach((v,i)=>{const p=q.pts[i+1],on=near(p[0],p[1],1.5);if(on&&!v.on&&!q.done){v.turn=(v.turn+1)%4;Snd.play('select')}v.on=on;
      const a=q.pts[i+1],b=q.pts[i+2];v.aim=Math.atan2(b[0]-a[0],b[1]-a[1])+v.turn*Math.PI/2;v.m.rotation.y+=angDiff(v.m.rotation.y,v.aim)*(1-Math.exp(-10*dt))});
    q.gem.rotation.y+=dt*(q.done?3:.7);
    q.beam.forEach((m,i)=>{const a=q.pts[i];let b=q.pts[i+1];m.visible=lit;
      if(i>0){const v=q.mir[i-1];if(v.turn){const an=v.aim;b=[a[0]+Math.sin(an)*1.6,a[1]+Math.cos(an)*1.6];if(lit){lit=!1}}}
      m.position.set((a[0]+b[0])/2,1.2,(a[1]+b[1])/2);m.scale.z=Math.hypot(b[0]-a[0],b[1]-a[1]);m.rotation.y=Math.atan2(b[0]-a[0],b[1]-a[1])});
    if(!q.done&&q.mir.every(v=>!v.turn)){q.done=true;keyDone('M');solved(q.pts[4][0],q.pts[4][1],0xffe39a);q.gem.material.color.setHex(0xffe39a);q.gem.material.emissive.setHex(0xffe39a);earnCoins(40,P.pos.x,P.pos.z);toast('The moonlight seal breaks','#ffe39a')}
    if(!q.told&&near(q.D.wx,q.D.wz,6)){q.told=1;toast('Guide the moonlight to the gem: step to a mirror to turn it','#8fd3ff')}
  }
  const r=t.rid;
  if(r&&!r.done){
    if(!r.told&&near(r.E.wx,r.E.wz,6)){r.told=1;toast(r.clue,'#ffe39a')}
    const on=r.lev.findIndex(l=>near(l.x,l.z,1));
    if(on>=0&&on!==r.on){if(on===r.order[r.step]){r.step++;r.lev[on].m.rotation.z=.7;Snd.play('pickup');if(r.step===3){r.done=true;keyDone('R');solved(r.E.wx,r.E.wz+3.5,0xffe39a);earnCoins(40,P.pos.x,P.pos.z);toast('Riddle solved','#ffe39a')}}
      else{r.step=0;for(const l of r.lev)l.m.rotation.z=0;hurtPlayer(15);toast(r.clue,'#ff8aa0')}}
    r.on=on;
  }
  const c=t.pick;
  if(c)for(const m of [c.a,c.b]){const l=m.userData.lid;l.rotation.x+=((m.userData.open?-1.9:0)-l.rotation.x)*(1-Math.exp(-7*dt))}
  if(c&&!c.done){
    if(!c.told&&near(c.F.wx,c.F.wz,6)){c.told=1;toast('Choose one. Green heals fully. Gold pays 60 but bites','#8fd3ff')}
    for(const [m,gold] of [[c.a,false],[c.b,true]])if(near(m.position.x,m.position.z,1.3)&&!c.done){c.done=true;(gold?c.a:c.b).visible=false;m.userData.open=true;solved(m.position.x,m.position.z,gold?0xffd86a:0x5fe0a0);
      if(gold){earnCoins(60,P.pos.x,P.pos.z);hurtPlayer(30)}else P.hp=P.maxHp;Snd.play('pickup')}
  }
}
/* every level is a short story: three rooms in a set order, then the boss.
   d duel, s skirmish, p pair, M mirror puzzle, R riddle, B boulder run. The puzzles in the plan open the boss door. */
const PLANS=['dMs','sRB','MdR','BpR','dMp','RBM','MRd','dMR'],STYLE={s:0,d:1,p:2};
let FLOW=false,flowSlots=[],plan='',needKeys=new Set();
function setFlow(free){
  const rs=LAY.main.rooms;plan=PLANS[levelIdx]||'';needKeys=new Set([...plan].filter(c=>c==='M'||c==='R'));
  const slots=rs.slice(1).filter(i=>i!==LAY.B).slice(0,3).map(i=>rooms[i]);
  for(const r of free){if(slots.length>=3)break;if(!slots.includes(r))slots.push(r)}       // short main paths borrow the nearest side rooms
  FLOW=!NET.started&&!DAILY&&!!plan&&slots.length===3;
  if(!FLOW)return free;
  flowSlots=slots;const at={};[...plan].forEach((c,i)=>{if(c in STYLE)return;const r=slots[i];at[c]=r;r.state='cleared';r.cleared=true;r.fights=false});
  const used=slots,rest=free.filter(r=>!used.includes(r)),take=c=>at[c]||rest.shift();
  relicsNeeded=0;uiNodes();
  const names={d:'a duel',s:'a skirmish',p:'two hunters',M:'the moon mirrors',R:'the three levers',B:'the boulder hall'};
  setTimeout(()=>toast('Ahead: '+[...plan].map(c=>names[c]).join(', then ')+', then the boss','#8fd3ff'),1200);
  return [rest.shift(),take('B'),rest.shift(),take('M'),take('R'),rest.shift()];
}
function fightStyle(r){
  if(!FLOW)return encIdx%3;
  const c=plan[flowSlots.indexOf(r)];return c in STYLE?STYLE[c]:encIdx%3;
}
function keyDone(k){
  if(!FLOW||!needKeys.delete(k))return;
  if(!needKeys.size){unlockGate();if(levelIdx!==2){setTimeout(()=>toast('The boss door is open','#ffe39a'),2500);return}setTimeout(()=>{if(state!=='play'&&state!=='card')return;
    explain('chase','The hall is collapsing','The last seal is broken. Run along the road to the Mirror before the collapse reaches you. Jump the fallen blocks, weave past the walls, and dash or slide for speed.',startChase)},1800)}
  else setTimeout(()=>toast('One seal broken. Another puzzle remains','#ffe39a'),2500);
}
/* ---- level 5 is outdoors: a moonlit village of the old world ---- */
function isVillage(){return levelIdx===4}
let village=null,_house=null;
function houseMat(){
  if(_house)return _house;
  const draw=glow=>{const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');
    const r=(col,a,b,w,h)=>{x.fillStyle=col;x.fillRect(a,b,w,h)};
    r(glow?'#000':'#b9ab92',0,0,256,256);
    if(!glow){for(let i=0;i<500;i++)r('rgba(60,45,30,.12)',Math.random()*256,Math.random()*256,3,3);
      r('#6f6a66',0,226,256,30);for(const a of[0,122,246])r('#4a3524',a,0,10,226);for(const b of[38,128,222])r('#4a3524',0,b,256,9);
      x.strokeStyle='#4a3524';x.lineWidth=8;x.beginPath();x.moveTo(132,128);x.lineTo(246,222);x.stroke()}
    r(glow?'#ffb95a':'#ffd48a',40,62,52,54);r(glow?'#000':'#3a2a1c',63,62,6,54);r(glow?'#000':'#3a2a1c',40,86,52,6);
    if(!glow){r('#3f2c1c',164,150,52,76);r('#c9a85a',204,188,6,6)}
    const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;return t};
  return _house=new THREE.MeshStandardMaterial({map:draw(false),emissiveMap:draw(true),emissive:0xffffff,emissiveIntensity:.75,roughness:.92,side:THREE.DoubleSide});
}
let _skyMesh=null;
/* ---- villains in the same drawn style ---- */
function drawFoe(f){
  if(f.st.hero)return;let head=null;const body=[];
  f.rig.root.traverse(o=>{if(!o.isMesh)return;if(o.geometry===GS.head)head=o.parent;if(o.castShadow&&o.material&&o.material.isMeshStandardMaterial)body.push(o)});
  for(const m of body){if(!m.material.userData.toon){m.material.userData.toon=true;flatShade(m.material)}ink(m)}
  if(!head)return;const n=Math.random()*3|0;
  const face=new THREE.Mesh(new THREE.SphereGeometry(1,28,18,Math.PI/2-.95,1.9,.9,1.5),new THREE.MeshBasicMaterial({map:faceTex({id:'foe'+n,eye:['#ff3b4a','#c04aff','#ffb020'][n],eyeH:.5,frown:28,brow:22,browC:'#1a0c14',smile:-18}),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4}));
  face.position.y=.16;face.scale.set(.132,.156,.14);head.add(face);
  const horn=new THREE.MeshStandardMaterial({color:['#e8dcc0','#2a1830','#7a1f2a'][n]});flatShade(horn);
  for(const s of n===1?[-1,0,1]:[-1,1]){const h=new THREE.Mesh(new THREE.ConeGeometry(.038,n===2?.26:.18,7),horn);h.position.set(s*.085,.31,0);h.rotation.z=-s*(n===0?.75:.3);h.castShadow=true;head.add(h);ink(h,1.14)}
}
/* ---- driving the carriage, with weight ---- */
let riding=null;
const rideBtn=document.createElement('button');rideBtn.className='cta';rideBtn.style.cssText='position:absolute;left:50%;top:64px;transform:translateX(-50%);z-index:45;display:none';$('app').appendChild(rideBtn);
function toggleRide(){
  if(riding){const c=riding;riding=null;c.v=0;c.ob={x:c.g.position.x,z:c.g.position.z,hw:1.1,hd:1.1,h:2.4};obstacles.push(c.ob);
    const a=c.g.rotation.y;for(const s of[2.2,-2.2]){const x=c.g.position.x+Math.cos(a)*s,z=c.g.position.z-Math.sin(a)*s;if(!blockedAt(x,z)){P.pos.set(x,0,z);break}}P.y=0;return}
  const c=nearCart();if(!c)return;riding=c;const i=obstacles.indexOf(c.ob);if(i>=0)obstacles.splice(i,1);
  c.head=c.g.rotation.y;toast('Joystick drives. Ease off before sharp turns','#ffe39a');
}
const nearCart=()=>village&&village.userData.carts.find(c=>Math.hypot(P.pos.x-c.g.position.x,P.pos.z-c.g.position.z)<3.4);
rideBtn.addEventListener('pointerdown',e=>{e.preventDefault();toggleRide()});addEventListener('keydown',e=>{if(e.code==='KeyE'&&state==='play')toggleRide()});
function rideTick(dt){
  const can=state==='play'&&!NET.started&&(riding||nearCart());rideBtn.style.display=can?'':'none';if(can)rideBtn.textContent=riding?'Get down':'Drive';
  if(!village){riding=null;return}
  for(const c of village.userData.carts){
    const g=c.g,me=c===riding;let turn=0;
    if(me){
      const want=W.m>.15?Math.min(1,W.m)*11:0;c.v+=clamp(want-c.v,-9*dt,4.5*dt);
      if(W.m>.15){const d=angDiff(c.head,Math.atan2(W.x,W.z));turn=clamp(d*3,-1.9,1.9)*Math.min(1,c.v/3);c.head+=turn*dt}
      // momentum: the cart keeps sliding its old way for a moment, more the faster you go
      const grip=1-Math.exp(-(7-Math.min(5,c.v*.5))*dt);c.vx+=(Math.sin(c.head)*c.v-c.vx)*grip;c.vz+=(Math.cos(c.head)*c.v-c.vz)*grip;
      const nx=g.position.x+c.vx*dt,nz=g.position.z+c.vz*dt,fx=Math.sin(c.head)*2.6,fz=Math.cos(c.head)*2.6;
      if(blockedAt(nx,nz)||blockedAt(nx+fx,nz+fz)&&!blockedAt(g.position.x+fx,g.position.z+fz)){if(c.v>4&&save.shake)fovKick=Math.max(fovKick,5);c.roll.v+=(c.v*.25)*(Math.random()<.5?-1:1);c.vx*=-.35;c.vz*=-.35;c.v*=-.2}
      else{g.position.x=nx;g.position.z=nz}
      g.rotation.y=c.head;P.pos.set(g.position.x,0,g.position.z);P.y=1.75;P.vy=0;P.vel.set(0,0,0);P.yaw=P.yawT=c.head;
      for(const e of enemies)if(c.v>4&&e.state==='live'&&Math.hypot(e.pos.x-g.position.x-fx,e.pos.z-g.position.z-fz)<1.6&&!(e.ranT>performance.now())){e.ranT=performance.now()+900;damageEnemy(e,c.v*5,{dx:Math.sin(c.head),dz:Math.cos(c.head),kb:12,stun:.8,heavy:true})}
    }
    // body roll is a damped spring pushed outward by the turn
    const r=c.roll;r.v+=(-turn*(me?c.v:0)*.9-r.a*38-r.v*5)*dt;r.a=clamp(r.a+r.v*dt,-.35,.35);c.body.rotation.z=r.a;c.body.position.y=me&&c.v>1?Math.abs(Math.sin(village.userData.t*c.v*1.7))*.035:0;
    for(const w of c.wheels)w.rotation.z-=(me?c.v:0)*dt/.55;
  }
}
/* ---- shared world dressing: textures, grass and rocks ---- */
let windU={value:0},_wood=null,_sky=null,dressing=null;
function woodTex(){
  if(_wood)return _wood;const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');
  for(let i=0;i<8;i++){x.fillStyle=['#8a5a33','#7b4e2b','#95633a','#83542f'][i%4];x.fillRect(i*32,0,32,256);x.fillStyle='rgba(30,15,5,.6)';x.fillRect(i*32,0,2,256)}
  for(let i=0;i<240;i++){x.fillStyle=Math.random()<.5?'rgba(40,20,8,.28)':'rgba(255,215,160,.14)';x.fillRect(Math.random()*256,Math.random()*256,1.5,10+Math.random()*40)}
  _wood=new THREE.CanvasTexture(c);_wood.colorSpace=THREE.SRGBColorSpace;return _wood;
}
function skyTex(){
  if(_sky)return _sky;const c=document.createElement('canvas');c.width=1024;c.height=512;const x=c.getContext('2d'),g=x.createLinearGradient(0,0,0,300);
  g.addColorStop(0,'#41589c');g.addColorStop(.5,'#8f7fb4');g.addColorStop(.78,'#f29a7a');g.addColorStop(1,'#ffd9a0');x.fillStyle=g;x.fillRect(0,0,1024,512);
  for(let i=0;i<70;i++){const cx=Math.random()*1024,cy=70+Math.random()*180,w=30+Math.random()*90;
    for(let k=0;k<9;k++){x.fillStyle=cy>170?'rgba(255,170,130,.16)':'rgba(245,190,200,.13)';x.beginPath();x.ellipse(cx+(Math.random()-.5)*w*1.6,cy+(Math.random()-.5)*14,w*.55,7+Math.random()*13,0,0,7);x.fill()}}
  _sky=new THREE.CanvasTexture(c);_sky.colorSpace=THREE.SRGBColorSpace;return _sky;
}
function buildDressing(){
  if(dressing){scene.remove(dressing);dressing=null}
  dressing=new THREE.Group();scene.add(dressing);
  const open=isVillage(),m=new THREE.Matrix4(),q=new THREE.Quaternion(),col=new THREE.Color();
  const blade=new THREE.ConeGeometry(.05,.5,3);blade.translate(0,.25,0);
  const grass=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1});
  grass.onBeforeCompile=sh=>{sh.uniforms.uWind=windU;sh.vertexShader='uniform float uWind;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfloat ph=instanceMatrix[3].x*.7+instanceMatrix[3].z*.5;\ntransformed.x+=sin(uWind*2.2+ph)*position.y*position.y*.55;')};
  const tufts=[],rocks=[],spread=open?5:2;
  for(const r of rooms)for(const sx of[-1,1])for(const sz of[-1,1]){
    for(let k=0;k<spread;k++){const x=r.wx+sx*(4.4+Math.random()*2),z=r.wz+sz*(4.4+Math.random()*2);if(!blockedAt(x,z))for(let j=0;j<9;j++)tufts.push([x+Math.random()*.7-.35,z+Math.random()*.7-.35])}
    const x=r.wx+sx*(5+Math.random()*1.5),z=r.wz+sz*(3.6+Math.random()*2);if(!blockedAt(x,z))rocks.push([x,z],[x+.4,z+.25])}
  const g=new THREE.InstancedMesh(blade,grass,tufts.length||1);
  tufts.forEach(([x,z],i)=>{const s=.6+Math.random()*.8;q.setFromEuler(new THREE.Euler((Math.random()-.5)*.5,Math.random()*6,(Math.random()-.5)*.5));m.compose(new V3(x,0,z),q,new V3(s,s,s));g.setMatrixAt(i,m);g.setColorAt(i,col.setHSL(open?.2+Math.random()*.08:.3,open?.5:.3,open?.3+Math.random()*.18:.2))});
  const rg=new THREE.IcosahedronGeometry(.3,1),p=rg.attributes.position;for(let i=0;i<p.count;i++){const k=1+Math.sin(p.getX(i)*31+p.getY(i)*17+p.getZ(i)*23)*.18;p.setXYZ(i,p.getX(i)*k,p.getY(i)*k*.7,p.getZ(i)*k)}rg.computeVertexNormals();
  const s=new THREE.InstancedMesh(rg,new THREE.MeshStandardMaterial({color:open?0x9a8c7c:0x6c6a74,roughness:.95,flatShading:true}),rocks.length||1);
  rocks.forEach(([x,z],i)=>{const k=.5+Math.random();q.setFromEuler(new THREE.Euler(Math.random(),Math.random()*6,0));m.compose(new V3(x,.12*k,z),q,new V3(k,k,k));s.setMatrixAt(i,m)});
  for(const o of[g,s]){o.frustumCulled=false;o.receiveShadow=true;dressing.add(o)}
}
/* ---- proper hands: palm, curled fingers and a thumb ---- */
function addHands(f){
  const elbows=[];f.rig.root.traverse(o=>{if(o.isMesh&&o.geometry===GS.fore)elbows.push(o.parent)});
  for(const e of elbows)for(const hd of e.children){if(!hd.isGroup)continue;
    const old=hd.children.find(c=>c.isMesh&&c.geometry===GS.sph);if(!old)continue;old.visible=false;
    const part=(w,h,d,x,y,z,rx=0)=>{const m=new THREE.Mesh(rbox(w,h,d),old.material);m.position.set(old.position.x+x,old.position.y+y,old.position.z+z);m.rotation.x=rx;m.castShadow=true;hd.add(m);ink(m,1.12)};
    part(.085,.08,.05,0,0,0);for(let i=0;i<4;i++){const x=-.032+i*.0215;part(.02,.055,.022,x,-.052,.008,-.35);part(.019,.035,.021,x,-.078,.035,-1.3)}part(.026,.062,.026,.052,-.015,.028,-.6)}
}
/* ---- each dungeon level has its own stone and its own things ---- */
const DUNGEONS=[[0xaebde0,'crystal',0x8fd3ff],[0xe0a890,'fire',0xff7a30],[0xd8d0b8,'bone',0xe8e0c8],[0x9ed0b0,'vine',0x4f9a4a],[0,'',0],[0xc8a0a0,'forge',0xff9a3a],[0xb0a8d8,'candle',0xffd48a],[0xd090c0,'crystal',0xd060ff]];
function dungeonProps(){
  const [tint,kind,c]=DUNGEONS[levelIdx]||DUNGEONS[0];if(!kind)return;MAT.wall.color.set(tint);
  const std=(col,o={})=>new THREE.MeshStandardMaterial(Object.assign({color:col,roughness:.85,flatShading:true},o));
  const stone=std(0x8a8798),dark=std(0x34303c),glow=std(c,{emissive:c,emissiveIntensity:kind==='bone'||kind==='vine'?.12:.9}),cloth=std(new THREE.Color(c).multiplyScalar(.45),{side:THREE.DoubleSide});
  const put=(g,geo,m,x,y,z)=>{const o=new THREE.Mesh(geo,m);o.position.set(x,y,z);o.castShadow=true;g.add(o);return o};
  const cyl=(a,b,h,n=10)=>new THREE.CylinderGeometry(a,b,h,n),cone=(r,h,n=6)=>new THREE.ConeGeometry(r,h,n),ball=r=>new THREE.IcosahedronGeometry(r,1);
  rooms.forEach((r,i)=>{
    const ringM=new THREE.Mesh(new THREE.RingGeometry(3.4,3.9,i%3===0?4:i%3===1?8:48),new THREE.MeshBasicMaterial({color:c,transparent:true,opacity:.22,depthWrite:false}));ringM.rotation.x=-Math.PI/2;ringM.position.set(r.wx,.05,r.wz);dressing.add(ringM);
    for(const sx of[-1,1])for(const sz of[-1,1]){const x=r.wx+sx*6.3,z=r.wz+sz*6.3;if(blockedAt(x,z))continue;const g=new THREE.Group();g.position.set(x,0,z);dressing.add(g);
      if((i+(sx>0)+(sz>0))%2){put(g,cyl(.55,.65,.3),stone,0,.15,0);put(g,cyl(.3,.36,3.4),stone,0,2,0);put(g,cyl(.55,.36,.35),stone,0,3.85,0);const b=put(g,new THREE.PlaneGeometry(.8,1.7),cloth,-sx*.4,2.6,0);b.rotation.y=Math.PI/2;put(g,new THREE.OctahedronGeometry(.16),glow,-sx*.43,2.8,0)}
      else if(kind==='crystal')for(let k=0;k<5;k++){const m=put(g,new THREE.OctahedronGeometry(.22),glow,Math.sin(k*2.4)*.45,.3+(k%3)*.18,Math.cos(k*2.4)*.45);m.scale.y=2.6-k*.3;m.rotation.z=Math.sin(k)*.4}
      else if(kind==='fire'||kind==='forge'){put(g,cyl(.55,.4,.6,8),dark,0,.3,0);for(let k=0;k<6;k++)put(g,ball(.16),glow,Math.sin(k)*.25,.66,Math.cos(k*1.7)*.25);if(kind==='forge'){put(g,new THREE.BoxGeometry(.9,.28,.36),dark,-sx*1.1,.75,0);put(g,cyl(.16,.26,.6),dark,-sx*1.1,.3,0)}}
      else if(kind==='bone'){for(let k=0;k<7;k++){const m=put(g,cyl(.05,.05,.7,6),glow,Math.sin(k*3)*.4,.08+k*.04,Math.cos(k*2)*.4);m.rotation.set(1.5,k,0)}for(let k=0;k<3;k++){put(g,ball(.19),glow,k*.3-.3,.35+(k===1?.25:0),.1);put(g,ball(.05),dark,k*.3-.36,.38+(k===1?.25:0),.27);put(g,ball(.05),dark,k*.3-.24,.38+(k===1?.25:0),.27)}}
      else if(kind==='vine'){put(g,cyl(.1,.22,2.2,7),std(0x5a4632),0,1.1,0);for(let k=0;k<14;k++)put(g,ball(.2+.12*(k%3)),glow,Math.sin(k*2.4)*.55,.4+k*.17,Math.cos(k*2.4)*.55).scale.y=.45}
      else for(let k=0;k<7;k++){const h=.25+(k%3)*.22,px=Math.sin(k*2.4)*.45,pz=Math.cos(k*2.4)*.45;put(g,cyl(.07,.08,h,8),std(0xe8ddc8),px,h/2,pz);put(g,cone(.045,.14),glow,px,h+.08,pz)}
    }
  });
}
/* ---- stonework that differs by level, and corridors that make you weave ---- */
const _stone={};
function stoneTex(style){
  if(_stone[style])return _stone[style];
  const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d'),R=n=>Math.random()*n;
  x.fillStyle='#4a4650';x.fillRect(0,0,256,256);
  const block=(a,b,w,h,r)=>{const v=150+R(70)|0;x.fillStyle=`rgb(${v},${v},${v+6})`;x.beginPath();x.roundRect(a+2,b+2,w-4,h-4,r);x.fill();x.fillStyle='rgba(255,255,255,.22)';x.fillRect(a+6,b+4,w-12,3);x.fillStyle='rgba(0,0,0,.25)';x.fillRect(a+6,b+h-7,w-12,3)};
  if(style===0)for(let j=0;j<3;j++)for(let i=-1;i<2;i++)block(i*128+(j%2)*64+64,j*85.4,128,85.4,8);          // great ashlar blocks
  else if(style===1)for(let j=0;j<5;j++){let a=-R(30);while(a<256){const w=34+R(46);block(a,j*51.2,w,51.2,20);a+=w}}   // rounded field stone
  else for(let i=0;i<4;i++){const o=i%2*40;for(let j=-1;j<3;j++)block(i*64,j*120+o,64,120,4)}                   // tall carved pillars
  for(let i=0;i<500;i++){x.fillStyle=R(1)<.5?'rgba(0,0,0,.18)':'rgba(255,255,255,.1)';x.fillRect(R(256),R(256),2,2)}
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;return _stone[style]=t;
}
let _brick=null;
function corridorTwists(){
  if(!_brick)_brick=MAT.wall.map;
  const style=[-1,1,0,2,-1,2,1,0][levelIdx];MAT.wall.map=style<0||style===undefined?_brick:stoneTex(style);MAT.wall.needsUpdate=true;
  if(NET.started)return;
  const stone=new THREE.MeshStandardMaterial({color:DUNGEONS[levelIdx][0]||0xd8c0a0,map:stoneTex(1),roughness:.95});
  const put=(geo,x,y,z,ry=0)=>{const m=new THREE.Mesh(geo,stone);m.position.set(x,y,z);m.rotation.y=ry;m.castShadow=m.receiveShadow=true;dressing.add(m);return m};
  const done=[];
  for(const a of rooms)for(const b of rooms){
    const dx=b.wx-a.wx,dz=b.wz-a.wz,len=Math.hypot(dx,dz);
    if(len<24||len>48||(Math.abs(dx)>4&&Math.abs(dz)>4)||(Math.abs(dx)>Math.abs(dz)?dx<0:dz<0))continue;
    const ux=dx/len,uz=dz/len,px=-uz,pz=ux,mx=(a.wx+b.wx)/2,mz=(a.wz+b.wz)/2;
    if(blockedAt(mx,mz)||done.some(d=>Math.hypot(d[0]-mx,d[1]-mz)<4))continue;
    const reach=s=>{let t=0;while(t<9&&!blockedAt(mx+px*s*t,mz+pz*s*t))t+=.25;return t},l=reach(1),r=reach(-1),w=l+r;
    if(w>8||w<3.2)continue;done.push([mx,mz]);
    const ry=Math.atan2(ux,uz),cx=mx+px*(l-r)/2,cz=mz+pz*(l-r)/2;
    // an arch overhead, then a buttress from each side, one after the other
    const arch=put(new THREE.TorusGeometry(w/2,.28,8,24,Math.PI),cx,2.9,cz,ry);arch.scale.y=.6;
    for(const [side,along] of[[1,-2.4],[-1,2.4]]){const edge=(side>0?l:r),deep=w*.36,x=mx+ux*along+px*side*(edge-deep/2),z=mz+uz*along+pz*side*(edge-deep/2);
      put(new THREE.BoxGeometry(deep,2.2,.9),x,1.1,z,ry);put(new THREE.BoxGeometry(deep+.2,.25,1.1),x,2.3,z,ry);
      obstacles.push({x,z,hw:Math.abs(px)*deep/2+Math.abs(ux)*.45,hd:Math.abs(pz)*deep/2+Math.abs(uz)*.45,h:2.4})}
  }
  return done.length;
}
/* ---- first-time explanations: the game waits until the player has read ---- */
const card=document.createElement('div');card.style.cssText='position:absolute;inset:0;z-index:60;display:none;align-items:center;justify-content:center;background:rgba(4,5,12,.6)';$('app').appendChild(card);
let cardDone=null;
function explain(key,title,text,then){
  save.seen=save.seen||{};
  if(save.seen[key]||state!=='play'){if(then&&state==='play')then();return false}
  save.seen[key]=1;writeSave();state='card';cardDone=then||null;bowHeld=false;
  card.innerHTML='<div class="mbox" style="max-width:min(440px,86vw);text-align:center"><h2>'+title+'</h2><p class="sub">'+text+'</p><button class="cta" id="cardOk">Got it</button></div>';
  card.style.display='flex';$('cardOk').onclick=()=>{card.style.display='none';state='play';const f=cardDone;cardDone=null;if(f)f()};return true;
}
function explainTick(){
  const near=(x,z,r=7)=>Math.hypot(P.pos.x-x,P.pos.z-z)<r,d=rooms1,t=think;
  if(t&&t.mir&&!t.mir.done&&near(t.mir.D.wx,t.mir.D.wz))explain('mirror','Moon mirrors','Walk up to a mirror to turn it. Keep turning until the light reaches the gem.');
  else if(t&&t.rid&&!t.rid.done&&near(t.rid.E.wx,t.rid.E.wz))explain('riddle','Three levers','Read the carving at the top of the screen. It names the order to pull them. A wrong lever hurts.');
  else if(t&&t.pick&&!t.pick.done&&near(t.pick.F.wx,t.pick.F.wz))explain('chests','Choose one chest','Green heals you fully. Red pays more Moonsilver but costs health.');
  else if(d&&near(d.B.wx,d.B.wz))explain('boulder','Rolling boulder','Jump over it or wait for it to pass. It crushes enemies too.');
  else if(village&&village.userData.carts&&nearCart())explain('cart','A carriage','Tap Drive, then steer with the joystick. Slow down for sharp turns. Tap Get down to leave.');
  else{const e=enemies.find(n=>n.trick&&n.state==='live'&&near(n.pos.x,n.pos.z,9));
    if(e)explain(e.trick,e.trick==='knight'?'Mirror Knight':'Shade',e.trick==='knight'?'Its shield blocks the front. Strike its back, or hit while it swings.':'You can only hurt it inside a circle of moonlight. Lure it there.')}
}
/* ---- the chase: break the last seal and the hall comes down behind you ---- */
let chase=null;
function endChase(){
  if(!chase)return;scene.remove(chase.wall);for(const o of chase.rubble){const i=obstacles.indexOf(o.ob);if(i>=0)obstacles.splice(i,1);scene.remove(o.m)}chase=null;
}
function startChase(){
  endChase();const rs=LAY.main.rooms;let k=0,bd=1e9;
  rs.forEach((id,i)=>{const d=Math.hypot(rooms[id].wx-P.pos.x,rooms[id].wz-P.pos.z);if(d<bd){bd=d;k=i}});
  const pts=[[P.pos.x,P.pos.z],...rs.slice(k).map(id=>[rooms[id].wx,rooms[id].wz])],at=[0];
  for(let i=1;i<pts.length;i++)at[i]=at[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]);
  const wall=new THREE.Group(),glow=new THREE.MeshBasicMaterial({color:0x9a4cff,transparent:true,opacity:.5,side:THREE.DoubleSide,depthWrite:false}),shard=new THREE.MeshBasicMaterial({color:0xe0ccff});
  const sheet=new THREE.Mesh(new THREE.PlaneGeometry(9,6),glow);sheet.position.y=3;wall.add(sheet);
  for(let i=0;i<46;i++){const m=new THREE.Mesh(new THREE.OctahedronGeometry(.15+Math.random()*.4),shard);m.position.set(Math.random()*9-4.5,Math.random()*5,Math.random()*1.6-.8);m.scale.y=2;wall.add(m)}
  scene.add(wall);
  const rubble=[];                      // low fallen blocks to jump or steer round
  for(let i=2;i<pts.length;i++){const [ax,az]=pts[i-1],[bx,bz]=pts[i],s=i%2?1.3:-1.3,dx=bx-ax,dz=bz-az,l=Math.hypot(dx,dz)||1,x=ax+dx*.28-dz/l*s,z=az+dz*.28+dx/l*s;
    if(blockedAt(x,z))continue;const m=new THREE.Mesh(rbox(2,.7,1),new THREE.MeshStandardMaterial({color:0x8a8494,map:stoneTex(1),roughness:.95}));
    m.position.set(x,.35,z);m.rotation.y=Math.atan2(dx,dz);scene.add(m);const ob={x,z,hw:Math.abs(dz/l)+.45,hd:Math.abs(dx/l)+.45,h:.7};obstacles.push(ob);rubble.push({m,ob})}
  chase={pts,at,wall,rubble,front:-16,far:0,t:0,hit:0};
  toast('RUN! Follow the road to the Mirror','#ff8aa0');Snd.play('open');
}
function chaseTick(dt){
  const c=chase;if(!c)return;c.t+=dt;c.hit-=dt;
  const B=rooms[LAY.B];
  if(Math.hypot(P.pos.x-B.wx,P.pos.z-B.wz)<11){endChase();earnCoins(40,P.pos.x,P.pos.z);toast('You escaped the collapse','#7dffc0');return}
  let best=1e9,prog=0;
  for(let i=1;i<c.pts.length;i++){const [ax,az]=c.pts[i-1],[bx,bz]=c.pts[i],dx=bx-ax,dz=bz-az,l2=dx*dx+dz*dz||1,u=clamp(((P.pos.x-ax)*dx+(P.pos.z-az)*dz)/l2,0,1),d=Math.hypot(P.pos.x-ax-dx*u,P.pos.z-az-dz*u);
    if(d<best){best=d;prog=c.at[i-1]+u*Math.sqrt(l2)}}
  c.far=Math.max(c.far,prog);
  c.front+=dt*(c.t<2?1.5:3.9)*(c.far-c.front>22?1.6:1);           // slow to start, catches up if you are far ahead
  if(c.front>=prog-.8&&c.hit<=0){c.hit=1.5;hurtPlayer(18);c.front=prog-10;toast('It caught you. Keep running!','#ff8aa0')}
  const f=clamp(c.front,0,c.at[c.at.length-1]);let i=1;while(i<c.pts.length-1&&c.at[i]<f)i++;
  const [ax,az]=c.pts[i-1],[bx,bz]=c.pts[i],seg=c.at[i]-c.at[i-1]||1,u=(f-c.at[i-1])/seg;
  c.wall.position.set(ax+(bx-ax)*u,0,az+(bz-az)*u);c.wall.rotation.y=Math.atan2(bx-ax,bz-az);c.wall.visible=c.front>-2;
  c.wall.children.forEach((m,n)=>{if(n){m.rotation.x+=dt*(2+n%3);m.position.y=(m.position.y+dt*(1+n%4))%5}});
  if(Math.random()<dt*30)emit(P.pos.x+Math.random()*10-5,5,P.pos.z+Math.random()*10-5,0,-6,0,.9,.18,.05,.6,.5,.75,.8);
  if(save.shake&&Math.random()<dt*3)fovKick=Math.max(fovKick,2);
}
function buildVillage(){
  if(village){scene.remove(village);village=null}
  buildDressing();
  if(!isVillage()){dungeonProps();window.__bends=corridorTwists();return}
  applyTheme(Object.assign({},THEMES[LV.theme],{bg:'#c98f86',fog:'#d9a08a',fogD:.008,tint:0xe8d6c4,hemiSky:0xc4d2ff,hemiGround:0x8a6440,key:0xffc890,torch:0xffb060}));hemiBase=hemi.intensity;
  village=new THREE.Group();scene.add(village);
  village.userData={carts:[],heads:[],tails:[],sway:[],barrels:[],t:0};const life=village.userData;
  const cache={},mat=(c,o)=>cache[c]||(cache[c]=new THREE.MeshStandardMaterial(Object.assign({color:c,roughness:.75},o)));
  const wood=mat(0xc8a078,{map:woodTex()}),dark=mat(0x2c211a),iron=mat(0x4a4a52,{metalness:.7,roughness:.4}),gold=mat(0xd6ae55,{metalness:.8,roughness:.3}),lamp=mat(0xffd48a,{emissive:0xffb050,emissiveIntensity:1.1});
  const put=(g,geo,m,x=0,y=0,z=0)=>{const o=new THREE.Mesh(geo,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;g.add(o);return o};
  const box=(w,h,d)=>rbox(w,h,d),cyl=(a,b,h,n=14)=>new THREE.CylinderGeometry(a,b,h,n),ball=r=>new THREE.SphereGeometry(r,18,12),at=(x,z,p=village)=>{const g=new THREE.Group();g.position.set(x,0,z);p.add(g);return g};
  const sky=_skyMesh=new THREE.Mesh(new THREE.SphereGeometry(150,32,16),new THREE.MeshBasicMaterial({map:skyTex(),side:THREE.BackSide,fog:false,depthWrite:false}));sky.renderOrder=-10;village.add(sky);
  put(sky,ball(7),new THREE.MeshBasicMaterial({color:0xfff0c0,fog:false}),20,20,140);
  const horse=(g,n)=>{const c=[0x7a4a2a,0x2e241f,0xb08660,0xd8cfc2][n%4],hide=mat(c,{roughness:.6}),hair=mat(n%4===3?0x8a8078:0x1c1410);
    const body=put(g,lathe([[.001,-.78],[.27,-.68],[.37,-.42],[.31,0],[.38,.36],[.33,.62],[.14,.78],[.001,.8]]),hide,0,1.2,0);body.rotation.x=Math.PI/2;
    for(const [x,z] of[[-.2,.48],[.2,.48],[-.2,-.52],[.2,-.52]]){put(g,lathe([[.001,-.3],[.07,-.26],[.1,0],[.17,.24],[.001,.3]]),hide,x,.88,z);put(g,cyl(.055,.045,.46),hide,x,.4,z+.02);put(g,ball(.07),hide,x,.62,z);put(g,cyl(.07,.095,.14),dark,x,.08,z+.03)}
    for(const s of[-1,1]){put(g,ball(.23),hide,s*.17,1.16,.46).scale.set(.8,1.25,1);put(g,ball(.26),hide,s*.16,1.2,-.5).scale.set(.85,1.2,1.05)}
    const neck=new THREE.Group();neck.position.set(0,1.38,.55);g.add(neck);life.heads.push(neck);
    put(neck,lathe([[.001,-.4],[.23,-.3],[.17,0],[.12,.34],[.001,.42]],.7),hide,0,.26,.2).rotation.x=.62;
    const skull=put(neck,lathe([[.001,-.32],[.075,-.28],[.085,-.08],[.15,.14],[.11,.24],[.001,.27]],.85),hide,0,.56,.55);skull.rotation.x=-1.05;
    put(neck,ball(.1),hide,0,.44,.77).scale.set(.95,.85,1.15);for(const x of[-.045,.045])put(neck,ball(.018),dark,x,.45,.89);
    for(const x of[-.1,.1])put(neck,cyl(.012,.012,.85),dark,x,.3,.42).rotation.x=.85;put(neck,new THREE.TorusGeometry(.105,.018,6,18),dark,0,.48,.72).rotation.x=.55;
    for(const x of[-.09,.09]){put(neck,new THREE.ConeGeometry(.055,.19,8),hide,x,.82,.36);put(neck,ball(.028),dark,x*1.5,.64,.5)}
    for(let i=0;i<7;i++)put(neck,box(.045,.2,.11),hair,0,.72-i*.1,.28-i*.085).rotation.x=.62;
    const tail=new THREE.Group();tail.position.set(0,1.36,-.74);g.add(tail);life.tails.push(tail);put(tail,lathe([[.001,-.5],[.07,-.34],[.11,-.08],[.05,.08],[.001,.1]],.6),hair,0,-.3,-.14).rotation.x=.4;
    put(g,box(.66,.1,.55),mat(0x9c2f2f),0,1.53,-.02);put(g,box(.4,.14,.34),mat(0x5a3418),0,1.6,-.02)};
  const wheel=(g,x,z,r)=>{const hub=new THREE.Group();hub.position.set(x,r,z);hub.rotation.y=Math.PI/2;g.add(hub);const w=new THREE.Group();hub.add(w);(g.userData.wheels=g.userData.wheels||[]).push(w);put(w,new THREE.TorusGeometry(r-.05,.065,10,32),wood);put(w,new THREE.TorusGeometry(r,.025,8,32),iron);
    for(let i=0;i<6;i++)put(w,box(.05,r*1.85,.05),wood).rotation.z=i*Math.PI/6;put(w,cyl(.11,.11,.18),iron).rotation.x=Math.PI/2};
  const carriage=(x,z,n)=>{const g=at(x,z),paint=mat([0x7a1f2a,0x1f3f5c,0x2f5a3a][n%3],{roughness:.35,metalness:.25});
    put(g,box(1.5,.75,1.9),paint,0,1.2,0);put(g,box(1.4,.75,1.45),paint,0,1.85,-.1);put(g,lathe([[.001,.3],[.4,.24],[.74,.08],[.82,0],[.001,0]],1.25),dark,0,2.22,-.1);
    for(const s of[-1,1]){put(g,box(.04,.46,.6),mat(0xffcf8a,{emissive:0xc87830,emissiveIntensity:.6}),s*.71,1.9,-.1);put(g,box(.05,.08,1.96),gold,s*.75,1.52,0);put(g,box(.13,.19,.13),lamp,s*.78,1.72,.72);wheel(g,s*.86,-.66,.62);wheel(g,s*.86,.72,.46);put(g,box(.07,.07,1.8),wood,s*.5,.95,1.85)}
    put(g,box(1.3,.1,.45),wood,0,1.62,.9);const body=new THREE.Group();for(const o of g.children.slice())if(o.isMesh&&o.position.y>1.1)body.add(o);g.add(body);
    const h=new THREE.Group();h.position.set(0,0,2.5);g.add(h);horse(h,n);const ob={x,z:z+.7,hw:1,hd:2.4,h:2.4};obstacles.push(ob);
    life.carts.push({g,body,wheels:g.userData.wheels,ob,v:0,vx:0,vz:0,head:0,roll:{a:0,v:0}})};
  const leaves=[0x5f8a3a,0x7a9a42,0xc07a30,0x4a7a3c].map(c=>mat(c,{roughness:.95,flatShading:true})),clump=new THREE.IcosahedronGeometry(1,1);
  const tree=(x,z,n)=>{const g=at(x,z),crown=new THREE.Group();put(g,cyl(.14,.3,2.6,9),wood,0,1.3,0);g.add(crown);crown.position.y=2.3;life.sway.push([crown,.035]);
    [[0,.9,0,1],[.65,.55,.2,.65],[-.6,.5,-.15,.7],[.1,1.65,-.1,.65],[-.25,.7,.6,.55]].forEach(([a,b,c,r])=>put(crown,clump,leaves[n%4],a,b,c).scale.set(r,r*.85,r))};
  const post=(x,z)=>{const g=at(x,z);put(g,cyl(.05,.11,3),iron,0,1.5,0);const l=new THREE.Group();l.position.y=3.4;g.add(l);life.sway.push([l,.12]);put(l,box(.3,.4,.3),lamp,0,-.22,0);put(l,new THREE.ConeGeometry(.3,.24,6),iron,0,.08,0)};
  const barrel=(x,z)=>{const g=at(x,z);put(g,lathe([[.001,-.45],[.3,-.44],[.39,-.15],[.39,.15],[.3,.44],[.001,.45]]),wood,0,.45,0);for(const y of[.18,.72])put(g,new THREE.TorusGeometry(.36,.028,6,24),iron,0,y,0).rotation.x=Math.PI/2;life.barrels.push({g,vx:0,vz:0})};
  rooms.forEach((r,i)=>{const kind=i%4,patch=put(village,new THREE.CircleGeometry(kind===2?5.5:6.5,kind===1?4:40),mat([0x8a6a48,0x9a5a48,0x5c7a3a,0xb8ac98][kind]),r.wx,.03+i*.0005,r.wz);patch.rotation.x=-Math.PI/2;patch.castShadow=false;
    if(kind===2){const f=at(r.wx-4.5,r.wz);put(f,cyl(1.3,1.45,.55,20),mat(0xb8b0a4),0,.27);put(f,cyl(1.12,1.12,.06,20),mat(0x4aa8e0,{emissive:0x14405c,roughness:.15}),0,.56);put(f,cyl(.16,.28,1.5),mat(0xb8b0a4),0,1.1);put(f,ball(.3),mat(0xb8b0a4),0,1.95);obstacles.push({x:r.wx-4.5,z:r.wz,hw:1.3,hd:1.3,h:1})}});
  rooms.forEach((r,i)=>{barrel(r.wx-3,r.wz-3.6);post(r.wx-5.2,r.wz-5.2);post(r.wx+5.2,r.wz+5.2);
    if(i%3===0)carriage(r.wx+4.6,r.wz-4,i/3|0);else{tree(r.wx+5,r.wz-5,i);if(i%3===1){const g=at(r.wx-4.8,r.wz+4.8);put(g,box(2,.85,1),wood,0,.43,0);const cloth=mat(i%2?0xb03a32:0x2f6fa0,{side:THREE.DoubleSide});put(g,box(2.4,.07,1.5),cloth,0,2.05,.05).rotation.x=.2;for(const s of[-1,1])put(g,cyl(.045,.045,2),wood,s,1,0);
      for(let k=0;k<12;k++)put(g,ball(.12),mat([0xd0702a,0xb0302c,0x8ab040][k%3],{roughness:.45}),-.75+(k%6)*.3,.95,k<6?-.2:.22);barrel(r.wx-3.4,r.wz+4.6)}}});
}
function villageTick(dt){
  windU.value+=dt;
  if(village&&_skyMesh)_skyMesh.position.set(P.pos.x,0,P.pos.z);
  if(!village||!isVillage())return;const L=village.userData;L.t+=dt;
  const gust=Math.sin(L.t*.7)+Math.sin(L.t*1.9)*.5;
  L.heads.forEach((h,i)=>{h.rotation.x=Math.sin(L.t*.9+i*2)*.1+Math.max(0,Math.sin(L.t*.23+i))*.45;h.rotation.y=Math.sin(L.t*.6+i)*.12});
  L.tails.forEach((h,i)=>{h.rotation.z=Math.sin(L.t*2.6+i)*.35;h.rotation.x=gust*.08});
  L.sway.forEach(([o,a],i)=>{o.rotation.z=a*(gust*.6+Math.sin(L.t*2+i)*.35)});
  if(Math.random()<dt*14)emit(P.pos.x-9+Math.random()*12,.4+Math.random()*3.5,P.pos.z-6+Math.random()*16,2.2+gust,-.35,.3,3,.11,.08,.75,.5,.2,.9);   // leaves on the wind
  for(const b of L.barrels){const p=b.g.position,dx=p.x-P.pos.x,dz=p.z-P.pos.z,d=Math.hypot(dx,dz);
    if(d<.95&&P.y<1){const push=(P.sliding||P.dashT>0?9:P.act?7:2.5);b.vx+=dx/(d||1)*push*dt*8;b.vz+=dz/(d||1)*push*dt*8}
    const nx=p.x+b.vx*dt,nz=p.z+b.vz*dt;
    if(blockedAt(nx,p.z))b.vx*=-.5;else p.x=nx;
    if(blockedAt(p.x,nz))b.vz*=-.5;else p.z=nz;
    b.g.rotation.x+=b.vz*dt*1.4;b.g.rotation.z-=b.vx*dt*1.4;const k=Math.exp(-2.2*dt);b.vx*=k;b.vz*=k;
    if(Math.hypot(b.vx,b.vz)<.6){b.g.rotation.x*=k;b.g.rotation.z*=k}}
}
/* ---- hand-drawn look: first tried on the Wanderer only ---- */
const inkMat=new THREE.MeshBasicMaterial({color:0x120a18,side:THREE.BackSide});
function ink(m,k=1.09){k=1+(k-1)*.68;const o=new THREE.Mesh(m.geometry,inkMat);o.scale.setScalar(k);o.userData.inked=true;m.add(o)}
function flatShade(mat){mat.onBeforeCompile=sh=>{sh.fragmentShader=sh.fragmentShader.replace('#include <opaque_fragment>',`{float l=dot(outgoingLight,vec3(.299,.587,.114));
  float band=l<.12?.11:l<.3?.24:l<.65?.48:.8;
  float rim=pow(1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),3.);outgoingLight+=vec3(.42,.55,.95)*step(.45,rim)*.22; outgoingLight*=mix(1.,band/max(l,.001),.52);}\n#include <opaque_fragment>`)};mat.customProgramCacheKey=()=>'toon';mat.roughness=1;mat.metalness=0;mat.needsUpdate=true}
let _faces={};
function faceTex(C){
  const key=C.id;if(_faces[key])return _faces[key];
  const c=document.createElement('canvas');c.width=c.height=512;const x=c.getContext('2d');
  const oval=(a,b,rx,ry,col)=>{x.fillStyle=col;x.beginPath();x.ellipse(a,b,rx,ry,0,0,7);x.fill()};
  const line=(p,w,col='#24141e')=>{x.strokeStyle=col;x.lineWidth=w;x.lineCap='round';x.beginPath();x.moveTo(p[0],p[1]);x.quadraticCurveTo(p[2],p[3],p[4],p[5]);x.stroke()};
  const h=C.eyeH||1;
  for(const s of[-1,1]){const cx=256+s*86,q=cx-s*5;
    oval(cx,268,48,52*h,'#fff');oval(q,272,31,44*h,C.eye);oval(q,272,14,21*h,'#0c0e20');oval(q-12,272-20*h,10,12*h,'#fff');oval(q+11,272+22*h,5,5*h,'#fff');
    line([cx-54,268-32*h,cx,268-76*h,cx+54,268-32*h],16);line([cx-30,270+54*h,cx,270+60*h,cx+28,270+52*h],5);
    line([256+s*40,178+(C.frown||0),256+s*92,152,256+s*146,172-(C.frown||0)],C.brow||13,C.browC||'#3a2a30');
    if(C.blush)oval(256+s*138,346,34,13,'rgba(255,105,120,.35)')}
  line([252,334,264,356,250,360],5,'#a8604e');line([222,398,256,398+(C.smile??20),292,394],9);
  if(C.scar)line([320,190,350,270,342,350],8,'#b4524a');
  if(C.mask){x.fillStyle=C.mask;x.beginPath();x.moveTo(60,338);x.quadraticCurveTo(256,300,452,338);x.lineTo(452,512);x.lineTo(60,512);x.fill();line([120,400,256,430,392,400],6,'#00000055')}
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return _faces[key]=t;
}
const LOOKS={
 wanderer:{eye:'#2f7fe0',skin:'#ffd2ac',blush:1,top:'#22386f',arm:'#22386f',fore:'#e8e2d0',leg:'#3a3f55',boot:'#6a3f24',wide:1},
 warden:{eye:'#3c8a4a',skin:'#e8b088',frown:14,brow:18,smile:2,eyeH:.72,scar:1,top:'#2f6b46',arm:'#8b95a8',fore:'#aab4c6',leg:'#2c3a34',boot:'#7c8598',wide:1.2},
 shade:{eye:'#a866ff',skin:'#d9b4a0',mask:'#2b1d45',eyeH:.62,frown:18,top:'#2b1d45',arm:'#d9b4a0',fore:'#4a3570',leg:'#1d1630',boot:'#2b1d45',wide:.88},
 titan:{eye:'#c8641e',skin:'#d99a6c',frown:24,brow:24,browC:'#a8321c',eyeH:.6,smile:0,top:'#d99a6c',arm:'#d99a6c',fore:'#d99a6c',leg:'#5a3d28',boot:'#3c2a1c',wide:1.38},
 seer:{eye:'#20b8b0',skin:'#f4cdb4',blush:1,smile:14,top:'#146a72',arm:'#146a72',fore:'#f4cdb4',leg:'#146a72',boot:'#d9b45a',wide:.92},
 phantom:{eye:'#e03a4a',skin:'#efd9d0',eyeH:.75,frown:8,smile:30,top:'#17151f',arm:'#17151f',fore:'#b3263a',leg:'#17151f',boot:'#0e0d14',wide:.95}};
function drawHero(f,id){
  const C=LOOKS[id];if(!C)return;C.id=id;
  const found={};f.rig.root.traverse(o=>{if(o.isMesh)for(const k of['head','torso','upper','fore','thigh','shin'])if(o.geometry===GS[k])(found[k]=found[k]||[]).push(o)});
  if(!found.head||!found.torso||!found.thigh)return;
  const head=found.head[0].parent,chest=found.torso[0].parent,shoulders=found.upper.map(m=>m.parent),elbows=found.fore.map(m=>m.parent),hips=found.thigh.map(m=>m.parent),knees=found.shin.map(m=>m.parent),pelvis=hips[0].parent;
  const cache={},toon=c=>{if(!cache[c]){cache[c]=new THREE.MeshStandardMaterial({color:c,emissive:c,emissiveIntensity:.14,side:THREE.DoubleSide});flatShade(cache[c])}return cache[c]};
  const add=(p,geo,col,x=0,y=0,z=0,o=1.08)=>{const m=new THREE.Mesh(geo,toon(col));m.position.set(x,y,z);m.castShadow=true;p.add(m);if(o)ink(m,o);return m};
  const ball=r=>new THREE.SphereGeometry(r,18,12),cyl=(a,b,h,open)=>new THREE.CylinderGeometry(a,b,h,18,1,!!open),cone=(r,h,n=6)=>new THREE.ConeGeometry(r,h,n),ring=(r,t)=>{const g=new THREE.TorusGeometry(r,t,8,28);g.rotateX(Math.PI/2);return g},box=(w,h,d)=>rbox(w,h,d);
  // strip the old costume (cape, leather, gear); the weapon lives in the hand and stays
  const keep=new Set([head,...shoulders]);
  for(const c of chest.children)if(!keep.has(c)&&c!==found.torso[0])c.visible=false;
  for(const g of[pelvis,...shoulders,...elbows,...hips,...knees])for(const c of g.children)if(c.isMesh)c.visible=false;
  for(const k of knees)for(const a of k.children)if(a.isGroup){for(const c of a.children)if(c.isMesh)c.visible=false;const b=add(a,box(.14,.11,.26),C.boot,0,-.03,.05);b.userData.boot=1}
  for(const c of head.children)if(c.geometry!==GS.head)c.visible=false;
  const paint=(list,col)=>{for(const m of list){m.visible=true;m.material=toon(col);ink(m,1.1)}};
  paint(found.torso,C.top);paint(found.upper,C.arm);paint(found.fore,C.fore);paint(found.thigh,C.leg);paint(found.shin,C.leg);
  const torso=found.torso[0],ty=torso.position.y;torso.scale.x*=C.wide;torso.scale.z*=Math.sqrt(C.wide);
  for(const s of shoulders)s.position.x*=Math.max(.95,C.wide*.94);
  for(const k of knees)add(k,cyl(.082,.068,.2),C.boot,0,-.28,0);
  add(chest,cyl(.05,.06,.14),C.skin,0,ty+.32,0,0);
  const belt=(col,buckle)=>{add(pelvis,cyl(.16*C.wide,.165*C.wide,.075),col,0,.05,0);add(pelvis,box(.085,.065,.03),buckle,0,.05,.165*C.wide)};
  const skirt=(top,bot,len,col,trim)=>{add(pelvis,cyl(top,bot,len,true),col,0,.04-len/2,0,0);add(pelvis,ring(bot,.014),trim,0,.04-len,0,0)};
  // head and face
  head.scale.setScalar(1.34);const skull=found.head[0];skull.material=toon(C.skin);ink(skull,1.08);
  {const g=new THREE.SphereGeometry(1,40,28,Math.PI/2-1,2,.8,1.75),p=g.attributes.position;
    for(let i=0;i<p.count;i++){const y=p.getY(i);if(y<0){const k=1-.34*y*y;p.setX(i,p.getX(i)*k);p.setZ(i,p.getZ(i)*(p.getZ(i)>0?1-.08*y*y:k))}}
    const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({map:faceTex(C),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4}));m.position.y=.16;m.scale.set(.125,.151,.132);head.add(m)}
  const cap=(col,tilt,th=1.2)=>{const m=add(head,new THREE.SphereGeometry(1,32,18,0,Math.PI*2,0,th),col,0,.18,-.008,0);m.scale.set(.137,.163,.147);m.rotation.x=tilt;return m};
  const spike=(col,x,y,z,dx,dy,dz,len,r=.045)=>{const d=new V3(dx,dy,dz).normalize(),m=add(head,cone(r,len),col,x+d.x*len*.4,y+d.y*len*.4,z+d.z*len*.4,1.13);m.quaternion.setFromUnitVectors(new V3(0,1,0),d);return m};
  const flow=[];
  if(id==='wanderer'){const H='#e4ecff';cap(H,-.55,1.5);
    for(const [x,y,z,dx,dy,dz,l] of[[0,.31,0,.1,1,-.2,.17],[.07,.3,.02,.7,.8,0,.16],[-.07,.3,.02,-.7,.8,0,.16],[.12,.23,-.03,1,.3,-.3,.14],[-.12,.23,-.03,-1,.3,-.3,.14],[0,.27,-.11,0,.5,-1,.17],[.08,.19,-.11,.6,0,-1,.16],[-.08,.19,-.11,-.6,0,-1,.16],[0,.13,-.12,0,-.5,-1,.14]])spike(H,x,y,z,dx,dy,dz,l,.055);
    for(const [x,dx,l] of[[-.09,-.5,.11],[-.045,-.2,.13],[0,.05,.11],[.045,.3,.13],[.09,.55,.11]])spike(H,x,.3,.085,dx,-.5,.55,l,.042);
    add(chest,ring(.085,.04),'#d8434f',0,ty+.31,0);for(const s of[-1,1]){const g=new THREE.Group();g.position.set(s*.035,ty+.31,-.09);chest.add(g);add(g,box(.07,.02,.4),'#d8434f',0,0,-.19);flow.push(g)}
    skirt(.165,.23,.24,C.top,'#d9b45a');belt('#6a3f24','#ffd86a');for(const x of[-.05,.05])for(const y of[.12,0,-.12])add(chest,ball(.018),'#ffd86a',x,ty+y,.17,0);for(const e of elbows)add(e,cyl(.066,.05,.12),'#6a3f24',0,-.22,0)}
  if(id==='warden'){cap('#3a2618',-.3,1.15);add(head,ring(.136,.022),'#2f8a55',0,.245,0);
    for(const s of shoulders){const d=add(s,new THREE.SphereGeometry(.14,20,12,0,6.3,0,1.65),'#aab4c6',0,-.01,0);add(s,ring(.135,.018),'#d9b45a',0,-.02,0,0)}
    add(chest,box(.34,.27,.1),'#aab4c6',0,ty+.08,.135);add(chest,new THREE.OctahedronGeometry(.06),'#3fd07a',0,ty+.09,.2);add(chest,ring(.11,.04),'#8b95a8',0,ty+.29,0);
    for(const [x,z,ry] of[[0,.19,0],[.2,0,1.57],[-.2,0,1.57],[0,-.18,0]]){const p=add(pelvis,box(.19,.28,.035),'#2f6b46',x,-.1,z);p.rotation.y=ry;add(p,box(.2,.04,.045),'#d9b45a',0,-.12,0,0)}belt('#4a3524','#d9b45a')}
  if(id==='shade'){const hood=add(head,new THREE.SphereGeometry(.17,28,20,Math.PI*.82,Math.PI*1.36),'#3a2860',0,.19,-.012,1.06);hood.scale.set(1,1.08,1.05);spike('#3a2860',0,.32,-.07,0,.6,-1,.17,.08);
    for(const x of[-.06,-.01,.05])spike('#181026',x,.295,.095,-.5,-.7,.35,.1,.03);
    add(chest,ring(.1,.045),'#3a2860',0,ty+.29,0);for(const s of[-1,1]){const b=add(chest,box(.05,.5,.03),'#8a5ad0',0,ty,.165);b.rotation.z=s*.6}
    for(const e of elbows)for(let i=0;i<4;i++)add(e,ring(.058,.012),'#b9a6d8',0,-.07-i*.045,0,0);
    for(const x of[-.09,.09])add(pelvis,box(.13,.36,.025),C.top,x,-.17,.13);belt('#8a5ad0','#2b1d45');const d=add(pelvis,box(.04,.3,.04),'#cfd6e6',.2,-.06,0);d.rotation.z=.5;add(d,box(.06,.1,.06),'#3a2860',0,.18,0)}
  if(id==='titan'){const R='#c4421f';for(const [x,y,z,l,r] of[[0,.075,.1,.2,.075],[-.065,.085,.085,.16,.055],[.065,.085,.085,.16,.055],[-.105,.12,.05,.11,.04],[.105,.12,.05,.11,.04]])spike(R,x,y,z,x*1.5,-1,.3,l,r);
    for(const s of[-1,1]){spike(R,s*.015,.118,.138,s,-.4,.2,.1,.025);add(head,ball(.028),C.skin,s*.13,.17,0)}add(head,ring(.12,.016),'#d9b45a',0,.262,0);
    for(let i=0;i<14;i++){const a=i/14*6.283;add(chest,ball(.072),i%2?'#e8dcc0':'#cbb894',Math.sin(a)*.2,ty+.23,Math.cos(a)*.15)}
    const st=add(chest,box(.08,.56,.04),'#4a3020',0,ty,.2);st.rotation.z=.7;for(let i=0;i<9;i++){const a=i/9*6.283,p=add(pelvis,box(.085,.3,.03),i%2?'#6a4428':'#4a3020',Math.sin(a)*.21,-.12,Math.cos(a)*.19);p.rotation.y=a}
    belt('#3c2a1c','#ffd86a');for(const s of shoulders)s.scale.setScalar(1.22);for(const e of elbows)add(e,cyl(.085,.065,.15),'#6a4428',0,-.21,0)}
  if(id==='seer'){const H='#f2f0ff';cap(H,-.5,1.55);const d=add(head,cyl(.125,.19,.5,true),H,0,-.04,-.045,0);d.scale.z=.6;
    for(const s of[-1,1]){const l=add(head,new THREE.CapsuleGeometry(.033,.26,4,10),H,s*.125,.07,.06);l.rotation.z=s*.12;spike(H,s*.05,.315,.09,s*1.2,-.5,.4,.14,.05)}
    add(head,ring(.14,.012),'#d9b45a',0,.262,0,0);add(head,new THREE.OctahedronGeometry(.032),'#40e8d8',0,.265,.14);
    skirt(.155,.3,.66,'#146a72','#d9b45a');add(pelvis,box(.09,.6,.02),'#e8d8a8',0,-.28,.235,0).rotation.x=-.2;belt('#d9b45a','#40e8d8');
    add(chest,ring(.1,.028),'#d9b45a',0,ty+.28,0);for(const e of elbows){add(e,cyl(.06,.12,.24,true),'#146a72',0,-.13,0,0);add(e,ring(.12,.012),'#d9b45a',0,-.25,0,0)}}
  if(id==='phantom'){const H='#14101c';cap(H,-.6,1.45);for(const [x,l] of[[-.07,.19],[-.02,.22],[.04,.2],[.09,.16]])spike(H,x,.31,.03,.35,.25,-1,l,.055);spike('#e8e8f4',.05,.31,.085,.9,-.55,.45,.2,.035);
    const m=add(head,new THREE.SphereGeometry(1,20,16,Math.PI/2,1,1.05,.75),'#f6f2ea',0,.16,0,0);m.scale.set(.133,.16,.14);add(head,ball(.02),'#e03a4a',.056,.185,.14,0);
    for(const s of[-1,1]){const t=add(pelvis,box(.15,.55,.025),'#17151f',s*.1,-.24,-.13);t.rotation.z=s*.12;t.rotation.x=.14;const c=add(chest,cone(.07,.2,4),'#b3263a',s*.1,ty+.33,-.02);c.rotation.z=-s*.55;
      for(let i=0;i<3;i++)add(chest,ball(.017),'#ffd86a',s*.055,ty+.12-i*.1,.165,0)}
    add(chest,box(.07,.26,.03),'#f6f2ea',0,ty+.08,.165,0);add(chest,new THREE.OctahedronGeometry(.035),'#e03a4a',0,ty+.21,.19);belt('#b3263a','#ffd86a');for(const s of shoulders)add(s,ball(.085),'#b3263a',0,0,0)}
  if(flow.length)skull.onBeforeRender=()=>{const t=performance.now()/1000,run=f.run||0;flow.forEach((g,i)=>{g.rotation.x=-.7+run*.65+Math.sin(t*(3+run*6)+i*2)*.14;g.rotation.y=(i?-.25:.25)+Math.sin(t*2.3+i)*.12})};
}
function nextGoal(win){
  const g=[];const c=SWORDS.filter((w,i)=>!w.gone&&!isOwned(i)&&w.cost>(save.coins||0)).map(w=>w.cost).sort((a,b)=>a-b)[0];
  if(c)g.push(Math.ceil(c-save.coins)+' Moonsilver to your next sword');
  if(win&&dmgTaken>70)g.push('take '+Math.ceil(dmgTaken-70)+' less damage for 3 stars');
  else if(win&&runT>480)g.push(Math.ceil(runT-480)+' seconds faster for 3 stars');
  return g.length?'  Next goal: '+g.join(', or ')+'.':'';
}
function shareBtn(score){
  let b=$('share');if(!b){b=document.createElement('button');b.id='share';b.className='ghostbtn';$('retry').after(b)}
  b.style.display=DAILY&&!NET.started?'':'none';b.textContent='Share';
  b.onclick=()=>{const text='Moonsilver Daily '+DAILY+': '+score+' points, best chain '+maxCombo+'. '+location.href;
    if(navigator.share)navigator.share({text}).catch(()=>{});else navigator.clipboard.writeText(text).then(()=>b.textContent='Copied')};
}
const invHex=c=>'#'+(0xffffff^parseInt(c.slice(1),16)).toString(16).padStart(6,'0');
function mirrorOf(st){
  return {cloth:invHex(st.cloth),dark:invHex(st.dark),armor:invHex(st.armor),skin:invHex(st.skin),hood:invHex(st.hood),cape:'#8a1d3a',
    glow:0xff3355,glowAmt:.4,eye:0xff4060,scale:1.5,blade:'steel',bladeEm:0xff2a4a,sword:1.35,ring:0xff4060,shards:6,fem:st.fem,hair:st.hair?invHex(st.hair):undefined,hairStyle:st.hairStyle,skirt:st.skirt,gow:st.gow,mhair:st.mhair};
}

/* ---- ROOMS: fragments, fights, seals, hazards, the map ----
   Every route ends at the same door: the Great Mirror. It stays sealed until
   you hold every fragment. Fragments are scattered through the rooms; fight
   rooms seal behind you and open when cleared. */
let relicsHeld=0,relicsNeeded=0,bossKilled=false,curRoom=null,darkK=0;
T.barrier.repeat.set(3,2);
const RELIC_LABELS=['Memory shard','Warm echo','Lost name','Door key','Heart fragment','Mirror tooth','Night thread','Quiet vow','Last light'];
const HALL_NAMES=['Hall of Whispers','Hall of Embers','Hall of Mirrors','Hall of the Twin','Hall of Ash','Hall of Echoes','Hall of the Gate'];
const ITEM_DEF={
  relic:{col:[3,2.2,.5],hex:0xffe39a},
  boon:{col:[1.8,.9,3],hex:0xc59bff},
  heal:{col:[.7,3,1.7],hex:0x7dffc0},
  surge:{col:[3,2.2,.6],hex:0xffd36b},
  med:{col:[3,.5,.5],hex:0xff6a6a},
};
const OBJ_TEXT=(n,m)=>`\n\nShards of the cracked Mirror lie in rooms across this chamber. Gather them all to open the Great Mirror, the door down to the next level.\n\nCut Echoes for Moonsilver and spend it on better swords. Every route reaches the same door. The map (top left) is drawn the way you see the world: up is ahead.`;
const surgeWrap=$('surgeWrap'),surgeTxt=$('surgeT');
const MAP_INTRO=[
  'Mirror gates link far rooms: step into a glowing mirror. Cracked walls hide shortcuts. Strike them.',
  'Fire vents erupt in a rhythm. Watch the glow, then jump or dash through. Cracked walls hide shortcuts.',
  'Iron gates slam shut on a beat. Some rooms are black: light their braziers by walking up to them.',
  'Floors over the void crumble behind you. Keep moving, or dash across. Rifts link distant rooms.',
  'You are out in Hollowmere village. Sluice gates open and close. Cracked walls hide a way through. Walk up to a carriage to drive it.',
  'Forge conveyors drag you along. Vents erupt. Cracked walls hide shortcuts.',
  'The Halls of the Quiet are dark. Light the braziers. Some fragments are trapped, and walls are not what they seem.',
  'The throne rebuilds itself: gates, vents, conveyors, crumbling floors and a rift between rooms.'];

function pickUnownedBoon(except){
  const pool=Object.keys(BOONS).filter(id=>!boons.includes(id)&&id!==except);
  return pool.length?pool[drand(boons.length+pool.length*13)()*pool.length|0]:null;
}
function hallRoster(levelI,idx){
  const pool=[...new Set(LEVELS[levelI].enc.flatMap(c=>c[1]))].filter(t=>CFG[t]&&!CFG[t].boss);
  const light=pool.filter(t=>CFG[t].hp<250),heavy=pool.filter(t=>CFG[t].hp>=250);
  const r=drand(100+levelI*10+idx),from=a=>a[r()*a.length|0];
  const L=()=>from(light.length?light:pool),Hv=()=>from(heavy.length?heavy:pool);
  if(idx<=1)return [{t:L(),tier:0},{t:L(),tier:0},{t:L(),tier:1}];
  if(idx===2)return [{t:L(),tier:0},{t:L(),tier:0},{t:L(),tier:1},{t:L(),tier:1}];
  return [{t:Hv(),tier:2},{t:L(),tier:0},{t:L(),tier:0},{t:L(),tier:1}];
}
function applyTier(e,tier){
  e.tier=tier;
  const M=tier>1?{hp:3.2,dmg:1.3,sc:1.28,sp:1}:{hp:1.9,dmg:1.2,sc:1.12,sp:1.06};
  e.hp=e.maxHp=Math.round(e.hp*M.hp);e.dmgMul=M.dmg;e.scale*=M.sc;e.speedMul=M.sp;
  if(tier>1){e.cfg=Object.assign({},e.cfg,{armor:true,poise:(e.cfg.poise||30)*2.2});e.poise=e.cfg.poise}
  else e.poise=Math.round((e.poise||20)*1.4);
  e.rig.ringMat.color.setHex(0xffd36b);
  const crown=new THREE.Mesh(new THREE.OctahedronGeometry(tier>1?.16:.11,0),new THREE.MeshBasicMaterial({color:new THREE.Color(3,2.3,.6)}));
  crown.scale.set(1,1.5,1);crown.position.set(0,.62,0);e.rig.head.add(crown);e.crown=crown;
}
function buildItems(li,wr){
  const BS=[[0,-.3],[0,-.24],[.14,-.2],[-.14,-.2]],SS_=[[.28,-.3],[.22,-.2],[.3,-.1],[.2,-.28]],HS=[[-.28,-.3],[-.22,-.2],[-.3,-.1],[-.2,-.28]];
  const mk=(r,kind,p,label,desc,id)=>{
    if(!p)return null;
    const d=ITEM_DEF[kind],big=kind==='relic';
    const ped=new THREE.Mesh(boxGeo(big?1.3:1,big?.7:.5,big?1.3:1,2),MAT.stone);ped.position.set(p.x,big?.35:.25,p.z);worldGroup.add(ped);
    const geo=kind==='relic'?new THREE.OctahedronGeometry(.36,0):kind==='boon'?new THREE.IcosahedronGeometry(.3,0):kind==='heal'?new THREE.SphereGeometry(.26,12,10):kind==='med'?new THREE.BoxGeometry(.5,.36,.34):new THREE.TetrahedronGeometry(.34,0);
    const mat=new THREE.MeshBasicMaterial({color:new THREE.Color(d.col[0],d.col[1],d.col[2])});
    const orb=new THREE.Mesh(geo,mat);orb.userData.ownMat=true;orb.position.set(p.x,big?1.5:1.2,p.z);worldGroup.add(orb);
    const bub=new THREE.Mesh(new THREE.SphereGeometry(.66,14,10),new THREE.MeshBasicMaterial({color:0xaabbcc,transparent:true,opacity:.22,blending:THREE.AdditiveBlending,depthWrite:false}));
    bub.userData.ownMat=true;bub.position.copy(orb.position);worldGroup.add(bub);
    const it={kind,x:p.x,z:p.z,y:orb.position.y,orb,bub,mat,base:d.col.slice(),taken:false,unsealed:r.role==='shrine'&&r.mission!=='trapdoor',id,label,desc,trap:false};
    r.items.push(it);return it;
  };
  for(const r of rooms){
    if(r.role==='start'||r.role==='boss')continue;
    r.label=RELIC_LABELS[(li+r.id)%RELIC_LABELS.length];
    if(r.ring){
      [[.36,.36,'heal'],[-.36,.36,'med'],[.36,-.36,'med'],[-.36,-.36,'heal']].forEach(([fx,fz,kd])=>mk(r,kd,rp(r,fx,fz),kd==='heal'?'Warm Light':'Medkit',kd==='heal'?'Restore some health':'Heals half your health. Press H, L1 or the + button'));
      continue;
    }
    if(r.hasRelic){
      const it=mk(r,'relic',spot(r,[[0,0],[0,.08],[.08,0],[0,-.08]])||rp(r,0,0),r.label+' fragment','Needed to open the Great Mirror');
      if(it&&r.ambush){it.trap=true;it.desc='Something guards this. Brace yourself.'}
    }
    if(r.role==='vault'){
      const bid=pickUnownedBoon();if(bid)mk(r,'boon',spot(r,BS),BOONS[bid].name,BOONS[bid].desc,bid);
      mk(r,'surge',spot(r,SS_),'Nightmare Surge','+35% damage and +15% speed for 25s');
      mk(r,'med',spot(r,HS),'Medkit','Heals half your health. Press H, L1 or the + button');
    }else if(r.role==='shrine'){
      const bid=pickUnownedBoon();if(bid)mk(r,'boon',spot(r,BS),BOONS[bid].name,BOONS[bid].desc,bid);
      mk(r,'heal',spot(r,HS),'Warm Light','Restore 45% of your health');
      mk(r,'med',spot(r,SS_),'Medkit','Heals half your health. Press H, L1 or the + button');
    }else if(r.role==='combat'){
      if(wr()<.55)mk(r,'heal',spot(r,BS),'Warm Light','Restore 45% of your health');
      if(wr()<.3)mk(r,'surge',spot(r,SS_),'Nightmare Surge','+35% damage and +15% speed for 25s');
      if(wr()<.3)mk(r,'med',spot(r,HS),'Medkit','Heals half your health. Press H, L1 or the + button');
    }
  }
}
function grantBoon(id){
  boons.push(id);recalcStats();if(BOONS[id].now)BOONS[id].now();
  toast(BOONS[id].name,BOONS[id].c);
}
function takeItem(r,it,by){
  const mine=NET.role==='off'||by===undefined||by===NET.me;
  it.taken=true;worldGroup.remove(it.orb);worldGroup.remove(it.bub);
  burst(_v.set(it.x,1.3,it.z),26,ITEM_DEF[it.kind].hex,5,.5,.7);Snd.play('pickup');
  if(it.kind==='relic'){
    r.relicTaken=true;relicsHeld++;mmRoomChanged(r);if(mine)earnCoins(8+levelIdx*2,P.pos.x,P.pos.z);
    toast(r.label+' taken','#ffb347');floater(P.pos.x,2.2,P.pos.z,'+1 fragment','#ffb347',1.2);
    uiNodesRefresh();
    if(FLOW)showTip('A memory shard. The puzzles ahead open the boss door.',3000);
    else if(relicsHeld>=relicsNeeded){toast('All fragments claimed','#7dffc0');unlockGate()}
    else showTip((relicsNeeded-relicsHeld)+' fragment'+(relicsNeeded-relicsHeld>1?'s':'')+' still hidden in the rooms.',3000);
    if(it.trap&&NET.role!=='client')startAmbush(r);
  }else if(!mine){
    // somebody else's pickup: it simply disappears for us
  }else if(it.kind==='boon'){
    const id=it.id&&!boons.includes(it.id)?it.id:pickUnownedBoon();
    if(id)grantBoon(id);else{P.hp=Math.min(P.S.maxHp,P.hp+P.S.maxHp*.2);toast('Nothing left to learn','#c59bff')}
  }else if(it.kind==='med'){
    P.med=Math.min(MED_MAX,(P.med||0)+1);toast('Medkit +1','#ff8a8a');
  }else if(it.kind==='heal'){
    const h=Math.round(P.S.maxHp*(DM()?.3:.45));P.hp=Math.min(P.S.maxHp,P.hp+h);
    floater(P.pos.x,2.3,P.pos.z,'+'+h,'#7dffc0',1.3);toast('Warm Light','#7dffc0');
  }else if(it.kind==='surge'){
    P.surgeT=25;toast('Nightmare Surge','#ffd36b');
  }
}

/* ---- seals, gate, fights ---- */
function sealRoom(r,on,gold,quiet){
  for(const d of r.doors){
    if(d.secret&&!d.secret.opened)continue;
    setDyn(d.cells,on?1:0);d.target=on?1:0;d.mat.userData.gold=!!gold;
    const c=gold?[2,1.5,.4]:(typeof TH!=='undefined'?TH.barrier:[.5,.9,1.6]);d.mat.color.setRGB(c[0],c[1],c[2]);
  }
  if(on&&!quiet)Snd.play('barrier');
}
function unlockGate(){
  const b=rooms[LAY.B];if(!b.locked)return;
  b.locked=false;sealRoom(b,false);mmRoomChanged(b);
  toast('The Great Mirror is open','#ffe39a');Snd.play('open');
  showTip(FLOW?'Follow the glowing room on the map to the Great Mirror.':'Every fragment is yours. Follow the glowing room on the map to the Great Mirror.',4600);
}
function farFromDoors(r,min=3.3,pp=P.pos){
  for(const d of r.doors)for(const c of d.cells)if(Math.hypot(pp.x-cellX(c.gx),pp.z-cellZ(c.gy))<min)return false;
  return true;
}
function spawnPoint(r,boss){
  if(boss){const p=rp(r,0,.3);return {x:p.x,z:p.z}}
  let best=null;
  for(let t=0;t<40;t++){
    const p=rp(r,rnd(-.38,.38),rnd(-.38,.38));
    if(roomAtPos(p.x,p.z)!==r)continue;
    let ok=true;
    for(const [ox,oz] of [[1,1],[1,-1],[-1,1],[-1,-1]])if(blockedAt(p.x+ox*1.2,p.z+oz*1.2))ok=false;
    if(!ok)continue;
    for(const o of obstacles)if(Math.abs(p.x-o.x)<o.hw+1&&Math.abs(p.z-o.z)<o.hd+1)ok=false;
    if(!ok)continue;
    if(enemies.some(o=>Math.hypot(o.pos.x-p.x,o.pos.z-p.z)<3))continue;
    best=p;
    if(t>=24||Math.hypot(p.x-P.pos.x,p.z-P.pos.z)>=8)break;
  }
  return best||{x:r.wx,z:r.wz};
}
function announceFight(r,boss,gather){
  if(!gather)sealRoom(r,true);
  if(boss){showChamber('Final chamber',LV.boss.name);Snd.play('boss')}
  else if(r.role==='combat'){showChamber('Chamber '+(encIdx+1)+' of '+(ENC.length-1),r.name);if(encIdx===0)tipOnce(2,'Three swings: the third is heavy and leaves the enemy dazed. Hold Sword to keep the combo going, and swing as an enemy strikes to parry it.')}
  else{toast(r.name,'#ffb347');showTip(r.roster&&r.roster.some(m=>m.tier>1)?'A guardian stands over this room. Break it to claim what lies here.':'The doors seal behind you. Defeat the echoes. The stronger ones wear a gold crown.',3400)}
  if(gather)toast('Everyone get inside. The doors seal soon.','#ffd36b');
  else if(!boss)Snd.play('barrier');
}
/* ---------------------------------------------------------------------
   ENCOUNTER MODIFIERS: from the second chamber of a level on, most fights carry one twist, announced
   when the doors seal. Same enemies, different problem:
     Swift      enemies are 25% faster                         -> kite, slide, spend your dash well
     Ironbound  tougher and harder to stagger                  -> break them with heavy blows / skills
     Frenzied   they attack far more often                     -> pressure; slip under what you can
     Volatile   they explode shortly after dying               -> finish them AWAY from you, near others
     Surge      YOUR skill recharges twice as fast             -> a reward: lean on your skill
   --------------------------------------------------------------------- */
const MODS={
  swift:{name:'Swift',desc:'Echoes move 25% faster',col:'#7dffb0',ring:0x7dffb0,fn:e=>{e.speedMul=(e.speedMul||1)*1.25}},
  iron:{name:'Ironbound',desc:'Tougher, harder to stagger',col:'#c9d4e0',ring:0xc9d4e0,fn:e=>{e.hp=e.maxHp=Math.round(e.hp*1.4);e.poise=Math.round((e.poise||20)*1.6);e.scale*=1.05}},
  frenzy:{name:'Frenzied',desc:'Echoes attack far more often',col:'#ff8a4a',ring:0xff8a4a,fn:e=>{const c=e.cfg.cd;if(c)e.cfg=Object.assign({},e.cfg,{cd:[c[0]*.62,c[1]*.62]})}},
  volatile:{name:'Volatile',desc:'Echoes explode shortly after dying',col:'#ff4060',ring:0xff4060,fn:e=>{e.mod='volatile'}},
  surge:{name:'Surge',desc:'Your skill recharges twice as fast',col:'#8fd3ff',fn:null},
};
const MOD_KEYS=['swift','iron','frenzy','volatile','surge'];
function pickMod(idx,lvl){                       // deterministic per chamber; the first chamber of a level is always clean
  if(idx<1)return null;
  const h=(lvl*31+idx*17+3)%10;
  return h<6?MOD_KEYS[h%5]:null;
}
function applyMod(e,key){
  const m=MODS[key];if(!m||!m.fn||!e||e.cfg.boss)return;
  m.fn(e);e.modKey=key;
  if(m.ring&&e.rig.ringMat)e.rig.ringMat.color.setHex(m.ring);
}
const volBlasts=[];
function tickVolatile(dt){
  for(let i=volBlasts.length-1;i>=0;i--){
    const b=volBlasts[i];b.t-=dt;
    if(b.t>0)continue;
    volBlasts.splice(i,1);
    burst(_v.set(b.x,.8,b.z),46,0xff4060,9,.6,.8,.4);lightFlash(b.x,1.5,b.z,0xff4060,120);shake=Math.min(1,shake+.35);Snd.play('pulse');
    for(const en of enemies){
      if(en.state!=='live')continue;
      const dx=en.pos.x-b.x,dz=en.pos.z-b.z,d=Math.hypot(dx,dz);
      if(d<b.r)damageEnemy(en,22,{dx:dx/(d||1),dz:dz/(d||1),stun:1.2,kb:10,heavy:true,color:0xff4060,noWrath:true,noGuard:true});
    }
    const pd=Math.hypot(P.pos.x-b.x,P.pos.z-b.z);
    if(pd<b.r&&P.y<1&&!P.dead&&P.iframes<=0)hurtT('blast',16,{x:b.x,z:b.z},9);
  }
}
/* ---------------------------------------------------------------------
   MISSIONS. The fragments that open the Great Mirror are no longer just "clear the room":
   each relic room is a different JOB, chosen per level (MISSION_PLAN):
     gorillas  Gorilla Den   a pack of bare-handed brutes: charge, pound, maul
     cannons   Cannon Yard   gunners on cannon posts lob telegraphed shells; silence every cannon
     siege     Last Stand    endless waves; survive until the doors open
     classic   a regular fight
   --------------------------------------------------------------------- */
const MISSIONS={
  gorillas:{name:'Gorilla Den',obj:'Take down the gorillas'},
  cannons:{name:'Cannon Yard',obj:'Silence every cannon'},
  siege:{name:'Last Stand',obj:'Survive until the doors open'},
  trapdoor:{name:'Trapdoor Hall',obj:'Cross the floor to the glowing pad'},
};
const MISSION_PLAN=[
  ['classic','gorillas','classic','classic'],
  ['cannons','classic','gorillas','siege'],
  ['siege','gorillas','classic','cannons'],
  ['cannons','siege','classic','gorillas'],
  ['gorillas','cannons','siege','classic'],
  ['cannons','gorillas','siege','cannons'],
  ['siege','cannons','gorillas','siege'],
  ['gorillas','cannons','siege','cannons'],
];
const missionStat={shellHits:0,falls:0,trials:0,missions:0};
function missionRoster(m,li){
  if(m==='gorillas')return Array(2+(li>=3?1:0)+(li>=6?1:0)).fill('gorilla');
  if(m==='cannons')return [...Array(2+(li>=3?1:0)+(li>=6?1:0)).fill('gunner'),'echo','echo'];
  if(m==='siege')return ['echo','echo','duelist'];
  return null;
}
function assignMissions(li){
  if(DM()){for(const r of rooms)r.mission=null;return}                  // deathmatch arenas never get missions
  const plan=MISSION_PLAN[li]||[];
  const rr=rooms.filter(r=>r.hasRelic).sort((a,b)=>a.id-b.id);
  // shrines (no fight) hold a trapdoor trial; fight rooms take the level's special missions in order.
  // If a level opens with a 'classic' slot the first fight room stays a warm-up; extra rooms are regular fights.
  const wanted=plan.filter(m=>m!=='classic');let f=0;
  rr.forEach((r,i)=>{
    r.mission=null;
    if(r.role==='shrine'){r.mission='trapdoor';r.name=MISSIONS.trapdoor.name;return}
    const warm=plan[0]==='classic'&&f===0;f++;
    const m=warm?'classic':wanted.shift();
    if(!m||m==='classic'||!MISSIONS[m])return;
    const roster=missionRoster(m,li);
    if(r.role==='combat'&&r.encDef){r.encDef.spawn=roster.slice();r.encDef.name=MISSIONS[m].name}
    else if(r.role==='vault')r.roster=roster.map(t=>({t,tier:0}));
    else return;
    r.mission=m;r.name=MISSIONS[m].name;
  });
}
const SIEGE_POOL=['echo','echo','duelist','imp','shield','brute'];
function siegeTick(dt){
  if(!enc||enc.siegeT===undefined)return;
  if(enc.siegeDone){                       // keep cutting down stragglers (ones still spawning in can't be hurt yet)
    enc.q.length=0;
    for(const e of enemies)if(e.state==='live')damageEnemy(e,99999,{dx:0,dz:1,stun:.3,kb:.01,noWrath:true,noGuard:true,heavy:true,color:0xffb36b});
    return;
  }
  enc.siegeT-=dt;
  const live=enemies.filter(e=>e.state==='live'||e.state==='spawn').length;
  if(enc.siegeT>0){
    if(!enc.q.length&&live<4+Math.floor(levelIdx/2)){
      const pool=SIEGE_POOL.slice(0,Math.min(SIEGE_POOL.length,3+Math.floor(levelIdx/2)+Math.floor((enc.siegeMax-enc.siegeT)/25)));
      enc.q.push({t:pool[Math.floor(Math.random()*pool.length)],tier:0});
    }
  }else{
    enc.siegeDone=true;enc.q.length=0;
    toast('You held out','#7dffc0');missionStat.missions++;
  }
}
/* ---------------------------------------------------------------------
   TRAPDOOR HALL. The floor is a grid of slabs. Each one drops away on its own repeating beat:
   closed -> it flashes red (the warning) -> it opens -> it closes again. Step on an open one and you
   fall: -10 HP and back to the door. Only a JUMP carries you over an open one. The beat is the same every
   cycle, so you can read it, learn it and get through. Reaching the altar unseals what it guards.
   Faster beats, shorter warnings and bigger floors on deeper levels.
   --------------------------------------------------------------------- */
function trialParams(li){return {P:Math.max(2.2,3.4-.15*li),f:.38+.03*li,warn:Math.max(.45,.8-.04*li),T:1.9,cols:5+Math.floor(li/3),rows:6+Math.floor(li/3)}}
function tileState(tile,t,p){
  const u=(t+tile.ph)%p.P,od=p.f*p.P;
  if(u<od)return 'open';
  if(u>=p.P-p.warn)return 'warn';
  return 'closed';
}
function buildTrial(r){
  const p=trialParams(levelIdx),tr={p,t:0,tiles:[],done:false,falls:0,start:{x:P.pos.x,z:P.pos.z},goal:null};
  // the goal pad is on the FAR side of the room from the door you came in by, so you have to cross the whole floor
  {let gx=r.wx-(tr.start.x-r.wx)*.8,gz=r.wz-(tr.start.z-r.wz)*.8;
   gx=clamp(gx,r.wx-(r.hw-2.8),r.wx+(r.hw-2.8));gz=clamp(gz,r.wz-(r.hd-2.8),r.wz+(r.hd-2.8));
   const q={x:gx,z:gz};if(blockedAt(gx,gz))snapOpen(q,.8);tr.goal={x:q.x,z:q.z}}
  const slab=new THREE.MeshStandardMaterial({color:0x6a6470,roughness:.8,metalness:.2,emissive:0xff3a2a,emissiveIntensity:0});
  const voidM=new THREE.MeshBasicMaterial({color:0x040208}),rimM=new THREE.MeshBasicMaterial({color:0xff4a30});
  const g=new THREE.Group();
  for(let i=0;i<p.cols;i++)for(let j=0;j<p.rows;j++){
    const x=r.wx+(i-(p.cols-1)/2)*p.T,z=r.wz+(j-(p.rows-1)/2)*p.T;
    if(Math.hypot(x-tr.goal.x,z-tr.goal.z)<2.6||Math.hypot(x-tr.start.x,z-tr.start.z)<2.4)continue;     // safe pads at the door and the altar
    if(r.items.some(it=>Math.hypot(x-it.x,z-it.z)<1.5)||blockedAt(x,z))continue;
    const h=((i*73856093)^(j*19349663)^(levelIdx*83492791))>>>0;
    const mat=slab.clone();
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(p.T-.12,.14,p.T-.12),mat);mesh.position.set(x,.07,z);
    const rim=new THREE.Mesh(new THREE.PlaneGeometry(p.T,p.T),rimM);rim.rotation.x=-Math.PI/2;rim.position.set(x,.012,z);rim.visible=false;
    const vd=new THREE.Mesh(new THREE.PlaneGeometry(p.T-.25,p.T-.25),voidM);vd.rotation.x=-Math.PI/2;vd.position.set(x,.02,z);vd.visible=false;
    g.add(mesh);g.add(rim);g.add(vd);
    // rows share most of their timing and are offset like a travelling wave (with a little jitter), so gaps line up into real windows
    const ph=(((j*.37+((h%1000)/1000-.5)*.2)%1)+1)%1*p.P;
    tr.tiles.push({x,z,i,j,ph,mesh,mat,rim,vd,state:'closed'});
  }
  const pad=new THREE.Mesh(new THREE.RingGeometry(.9,1.3,32),new THREE.MeshBasicMaterial({color:0x7dffc0}));pad.rotation.x=-Math.PI/2;pad.position.set(tr.goal.x,.035,tr.goal.z);g.add(pad);tr.pad=pad;
  worldGroup.add(g);tr.group=g;r.trial=tr;return tr;
}
function trialTick(dt){
  const r=curRoom;
  if(state!=='play'||!r||r.mission!=='trapdoor'||P.dead||DM())return;
  let tr=r.trial;
  if(!tr){if(Math.hypot(P.pos.x-r.wx,P.pos.z-r.wz)<Math.max(r.hw,r.hd))tr=buildTrial(r);else return}
  if(tr.done)return;
  tr.t+=dt;
  const h=P.y<.35;                       // only being in the air saves you: a jump (a dash still drops you if it passes over an open slab)
  for(const tile of tr.tiles){
    const st=tileState(tile,tr.t,tr.p);
    if(st!==tile.state){tile.state=st;const open=st==='open';tile.mesh.visible=!open;tile.rim.visible=open;tile.vd.visible=open}
    tile.mat.emissiveIntensity=st==='warn'?.5+.5*Math.sin(tr.t*18):0;
    if(st==='open'&&h&&Math.abs(P.pos.x-tile.x)<tr.p.T/2+.05&&Math.abs(P.pos.z-tile.z)<tr.p.T/2+.05){     // edge to edge: no safe seams between slabs
      // you fell
      P.hp=Math.max(1,P.hp-10);tr.falls++;missionStat.falls++;
      burst(_v.set(P.pos.x,.2,P.pos.z),24,0x333333,4,.5,.6);floater(P.pos.x,2.2,P.pos.z,'Fell!','#ff8a6a',1.1);Snd.play('hit',true);shake=Math.min(1,shake+.25);flashA=Math.max(flashA,.25);
      P.pos.x=tr.start.x;P.pos.z=tr.start.z;P.vel.set(0,0,0);P.mom.x=P.mom.z=0;P.iframes=Math.max(P.iframes,.9);P.sliding=false;
      tipOnce(1024,'Slabs flash red, then drop. Jump over open ones, or wait for the beat.');
      break;
    }
  }
  if(Math.hypot(P.pos.x-tr.goal.x,P.pos.z-tr.goal.z)<2.2&&P.y<.5){
    tr.done=true;missionStat.trials++;
    for(const tile of tr.tiles){tile.mesh.visible=true;tile.rim.visible=false;tile.vd.visible=false;tile.mat.emissiveIntensity=0}
    if(tr.pad)tr.pad.visible=false;
    for(const it of r.items)it.unsealed=true;
    toast('Trial complete'+(tr.falls?' · falls: '+tr.falls:' · no falls!'),tr.falls?'#7dffc0':'#ffd36b');ringFx(tr.goal.x,tr.goal.z,.3,4,.6,0x7dffc0,1);
  }
}
// the objective line under the chamber banner
const missionEl=document.createElement('div');missionEl.id='mission';
missionEl.style.cssText='position:absolute;top:calc(env(safe-area-inset-top,0px) + 76px);left:50%;transform:translateX(-50%);padding:6px 14px;background:rgba(10,8,16,.62);border:1px solid #ffb36b66;border-radius:10px;color:#ffe2b8;font:600 13px system-ui,sans-serif;z-index:6;pointer-events:none;display:none;white-space:nowrap';
document.getElementById('app').appendChild(missionEl);
function missionText(){
  if(state==='play'&&curRoom&&curRoom.mission==='trapdoor'&&curRoom.trial&&!curRoom.trial.done)return MISSIONS.trapdoor.name+' · reach the glowing pad · falls: '+curRoom.trial.falls;
  if(state!=='play'||!enc||!enc.mission)return '';
  const M=MISSIONS[enc.mission];if(!M)return '';
  const live=enemies.filter(e=>e.state==='live'||e.state==='spawn');
  if(enc.mission==='siege'){const t=Math.max(0,enc.siegeT||0);return M.name+' · survive '+Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')}
  if(enc.mission==='gorillas'){const n=live.filter(e=>e.cfg.style==='gorilla').length+enc.q.filter(m=>m.t==='gorilla').length;return M.name+' · gorillas left: '+n}
  if(enc.mission==='cannons'){const n=live.filter(e=>e.cfg.style==='gunner').length+enc.q.filter(m=>m.t==='gunner').length;return M.name+' · cannons left: '+n}
  return '';
}
function missionHudUpdate(){const t=missionText();if(t!==missionEl._t){missionEl._t=t;missionEl.textContent=t;missionEl.style.display=t?'':'none'}}
function startRoomFight(r){
  r.state='fight';
  const boss=r.role==='boss';
  let q=boss?[{t:'boss'}]:r.role==='combat'?r.encDef.spawn.map(t=>({t})):r.roster.map(m=>({t:m.t,tier:m.tier}));
  q=scaleQ(q,boss);
  enc={room:r,def:r.encDef||null,q,qT:.8,boss,hall:r.role!=='combat'&&!boss};
  enc.mission=(!boss&&r.mission&&!DM())?r.mission:null;
  if(enc.mission==='siege'){enc.siegeMax=enc.siegeT=Math.min(90,40+levelIdx*6)}
  enc.mod=(!boss&&r.role==='combat'&&!enc.mission&&!DM()&&NET.role!=='client')?pickMod(r.encIdx!==undefined?r.encIdx:encIdx,levelIdx):null;
  const gather=NET.started&&NET.mode!=='dm'&&NET.n>1;
  if(gather){enc.gather=7;enc.gather0=7}
  announceFight(r,boss,gather);
  if(enc.mod){const m=MODS[enc.mod];setTimeout(()=>toast(m.name+': '+m.desc,m.col),1700)}
  if(enc.mission){const mk=enc.mission,e0=enc;setTimeout(()=>{if(enc===e0)toast('MISSION: '+MISSIONS[mk].obj,'#ffb36b')},1700)}
  if(NET.role==='host'&&NET.started){toAll('fight',{r:r.id,boss,hall:enc.hall,g:gather?1:0});if(boss&&!gather){toAll('nore',{});NH.nore()}}
}
/* in co-op a fight only locks once everyone is inside; stragglers are pulled in */
function sealFight(){
  const r=enc.room;
  for(const T of [P,...Object.values(NET.rp)]){
    if(T.perm||roomAtPos(T.pos.x,T.pos.z)===r)continue;
    const p=spawnPoint(r,false);
    if(T===P){P.pos.x=p.x;P.pos.z=p.z;snapOpen(P.pos,.5);P.vel.set(0,0,0);camSnap();ringFx(P.pos.x,P.pos.z,.4,3,.4,0xffd36b,1)}
    else{toPeer(T.id,'pull',{x:r2(p.x),z:r2(p.z)});T.pos.x=T.tx=p.x;T.pos.z=T.tz=p.z}
  }
  sealRoom(r,true);toAll('seal',{r:r.id});Snd.play('barrier');
  if(enc.boss){toAll('nore',{});NH.nore()}
  enc.gather=0;enc.qT=.7;
}
function startAmbush(r){
  if(r.state!=='idle'||enc)return;
  r.state='fight';
  enc={room:r,def:null,q:scaleQ(r.roster.map(m=>({t:m.t,tier:m.tier})),false),qT:.7,boss:false,hall:true};
  const gather=NET.started&&NET.mode!=='dm'&&NET.n>1;
  if(gather){enc.gather=4;enc.gather0=4}else sealRoom(r,true);
  toast('Ambush!','#ff4060');showTip(gather?'The fragment was bait. Get inside, the doors seal soon.':'The fragment was bait. The doors sealed.',3000);
  if(NET.role==='host'&&NET.started)toAll('fight',{r:r.id,boss:false,hall:true,g:gather?1:0});
}
function updateEnc(dt){
  tickVolatile(dt);tickMortars(dt);siegeTick(dt);trialTick(dt);
  if(state!=='play'||endWin||!enc||NET.role==='client')return;
  if(enc.mod==='surge'&&P.pulseCD>0)P.pulseCD=Math.max(0,P.pulseCD-dt);          // Surge: skills recharge twice as fast
  if(enc.gather>0){
    enc.gather-=dt;
    let allIn=true;
    for(const T of [P,...Object.values(NET.rp)]){if(T.perm)continue;if(roomAtPos(T.pos.x,T.pos.z)!==enc.room){allIn=false;break}}
    if((allIn&&enc.gather0-enc.gather>.8)||enc.gather<=0)sealFight();
    return;
  }
  if(!enc.shaped&&enc.q.length){enc.shaped=true;
    if(!NET.started&&!enc.boss){const style=fightStyle(enc.room);
      if(style===1){const big=enc.q.slice().sort((a,b)=>((CFG[b.t]||{}).hp||0)-((CFG[a.t]||{}).hp||0))[0];enc.q.length=0;enc.q.push({...big,tier:1});toast('A duel. Watch its swing, then strike','#ffe39a')}
      else{enc.q.splice(style===0?3:2);toast(style===0?'A short skirmish':'Only two, but be careful','#8fd3ff')}}}
  enc.qT-=dt;
  if(enc.q.length&&enc.qT<=0){
    let alive=0;for(const e of enemies)if(e.state==='live'||e.state==='spawn')alive++;
    if(alive<maxAlive()){
      const m=enc.q.shift();enc.qT=NET.started?.3:(enc.hall?.2:.5);
      const p=spawnPoint(enc.room,enc.boss&&m.t==='boss');
      const ne=spawnEnemy(m.t,p.x,p.z,m.tier,enc.room);
      if(m.t==='gunner')placeGunner(ne,enc.room);
      if(enc.mod)applyMod(ne,enc.mod);
    }else enc.qT=.25;
  }
  if(!enc.q.length&&!enemies.some(e=>e.state==='live'||e.state==='spawn'))endEnc();
}
function endEnc(){
  const r=enc.room;
  applyClear(r);
  if(NET.role==='host'&&NET.started)toAll('clear',{r:r.id});
}
function applyClear(r){
  r.state='cleared';r.cleared=true;sealRoom(r,false);mmRoomChanged(r);
  for(const it of r.items)it.unsealed=true;
  Snd.play('open');
  if(r.role==='combat'){
    toast('The doors open','#8fd3ff');showTip(MEM(nm())[Math.min(encIdx,6)]);
    dropOrb(r.wx,r.wz-3,22);
    encIdx++;
    if(encIdx===2||encIdx===4||encIdx===6){if(NET.role==='host'&&NET.started)toAll('offer',{});offerBoons()}
  }else{
    toast(r.name+' cleared','#ffd36b');showTip('The seals break. Take what you need.',3200);
    burst(_v.set(r.wx,1.2,r.wz),40,0xffd36b,8,.6,.9);ringFx(r.wx,r.wz,.5,6,.6,0xffd36b,.9);
  }
  if(enc&&enc.room===r)enc=null;tokensUsed=0;
}
function discoverRoom(r){
  if(!r||r.seen)return;
  r.seen=true;mmRoomSeen(r);
  if(state==='play'&&!r.ring&&r.role!=='combat'&&r.role!=='start'&&r.role!=='boss')showChamber(r.role==='vault'?'Guarded vault':'Quiet room',r.name);
}
function updateDark(dt,here){
  let target=0;
  if(here&&here.dark&&here.braz.length){
    for(const b of here.braz)if(!b.lit&&Math.hypot(P.pos.x-b.x,P.pos.z-b.z)<2.6)lightBrazier(b);
    const n=here.braz.filter(b=>b.lit).length;target=1-(n/here.braz.length)*.88;
  }
  darkK=damp(darkK,target,3,dt);
  hemi.intensity=(.95+Math.min(encIdx,8)*.1)*(1-.72*darkK);key.intensity=2.3*(1-.8*darkK);scene.fog.density=TH.fogD*(1+.8*darkK);
  heroLight.intensity=12+darkK*30+Math.min(combo,30)*.9;
}
function lightBrazier(b){
  b.lit=true;const fl=worldGroup.userData.flames;
  if(fl){const mt=new THREE.Matrix4();mt.makeTranslation(b.x,1.85,b.z);fl.setMatrixAt(b.bi,mt);fl.instanceMatrix.needsUpdate=true}
  burst(_v.set(b.x,1.8,b.z),22,0xffa458,5,.5,.7);Snd.play('pickup');
  if(b.room.braz.every(q=>q.lit))toast('Light returns','#ffd36b');
}
function updateBarriers(dt,t){
  for(const r of rooms)for(const d of r.doors){
    if(d.secret&&!d.secret.opened){d.mesh.visible=false;continue}
    d.a=damp(d.a,d.target,6,dt);
    const vis=d.a>.02;d.mesh.visible=vis;
    if(vis)d.mat.opacity=d.a*(.5+Math.sin(t*5)*.1);
  }
  T.barrier.offset.y=-t*.25;
}
function updateDoors(){}

/* ---- hazards & surprises ---- */
function breakSecret(s,remote){
  if(s.opened)return;
  if(!remote&&NET.started){const i=FT.secret.indexOf(s);if(NET.role==='host')toAll('sec',{i});else toHost('sec',{i})}
  s.opened=true;setDyn(s.cells,0);worldGroup.remove(s.mesh);
  burst(_v.set(s.x,2,s.z),60,0xbfd6ff,10,.8,1);sparks(_v.set(s.x,1.5,s.z),0,0,30,0xffffff,12,.2);
  shake=Math.min(1,shake+.6);Snd.play('open');Snd.play('hit');
  toast('A hidden way opens','#8fd3ff');
  for(let i=0;i<hiddenMask.length;i++)if(hiddenMask[i]&&s.edge.cells.includes(i))hiddenMask[i]=0;
  s.edge.hidden=false;mmDirty();
}
function hitSecrets(x,z,reach){
  for(const s of FT.secret)if(!s.opened&&Math.hypot(s.x-x,s.z-z)<=reach+2.2)breakSecret(s);
}
function teleportTo(pad,tp){
  const f=P;
  ringFx(f.pos.x,f.pos.z,.4,3,.4,tp.col,1);burst(_v.set(f.pos.x,1.2,f.pos.z),30,tp.col,7,.5,.7);
  const q=rp(pad.room,0,.1);f.pos.x=q.x;f.pos.z=q.z;f.y=0;f.vy=0;f.vel.set(0,0,0);snapOpen(f.pos,.5);
  f.hist=[];camSnap();
  ringFx(f.pos.x,f.pos.z,.4,3,.4,tp.col,1);burst(_v.set(f.pos.x,1.2,f.pos.z),30,tp.col,7,.5,.7);
  tp.cd=1.8;flashA=.5;fovKick=-4;Snd.play('dash');Snd.play('perfect');toast('Mirror gate','#c59bff');
  discoverRoom(pad.room);
}
function updateFeatures(dt){
  const playing=state==='play';
  for(const tp of LAY.tele){
    tp.cd=Math.max(0,tp.cd-dt);
    for(const pd of tp.pads){pd.disc.rotation.z+=dt*1.2;pd.beam.material.opacity=.14+Math.sin(simT*3)*.04}
    if(playing&&!enc&&tp.cd<=0&&P.y<1.2&&!P.dead)
      for(let i=0;i<2;i++){const a=tp.pads[i];if(Math.hypot(P.pos.x-a.x,P.pos.z-a.z)<1.35){teleportTo(tp.pads[1-i],tp);break}}
  }
  for(const v of FT.vent){
    if(Math.abs(v.x-P.pos.x)>70||Math.abs(v.z-P.pos.z)>70)continue;
    v.t+=dt;const ph=v.t%4.6,st=ph<3?0:ph<3.9?1:2;
    if(st===0){v.mesh.material.color.setRGB(.5,.12,.04);v.glow.material.opacity=.35;v.hit=false}
    else if(st===1){const k=(ph-3)/.9;v.mesh.material.color.setRGB(.5+k*1.6,.12+k*.4,.04);v.glow.material.opacity=.5+k*.5;if(Math.random()<dt*24)emit(v.x+rnd(-1,1),.2,v.z+rnd(-1,1),0,rnd(.8,2),0,.5,.2,.03,1,.5,.1,.8,0,0)}
    else{
      v.mesh.material.color.setRGB(3,1.2,.3);v.glow.material.opacity=1;
      for(let i=0;i<2;i++)emit(v.x+rnd(-1.2,1.2),.2,v.z+rnd(-1.2,1.2),rnd(-.6,.6),rnd(5,9),rnd(-.6,.6),.5,.7,.1,1,.45,.1,.85,-.5,.4);
      if(playing&&!v.hit&&P.y<.9&&P.iframes<=0&&!P.dead&&Math.hypot(P.pos.x-v.x,P.pos.z-v.z)<1.7){v.hit=true;hurtT('hazard',9+LV.dmg*5,{x:v.x,z:v.z},5);toast('Fire vent','#ff7a30')}
    }
  }
  for(const g of FT.gate){
    const open=((simT+g.t0)%8)<5.2;let want=open?1:0;
    if(!open){
      let near=Math.hypot(P.pos.x-g.x,P.pos.z-g.z)<3.7;
      for(const e of enemies)if(Math.hypot(e.pos.x-g.x,e.pos.z-g.z)<3.7)near=true;
      if(near&&!g.closed)want=1;
    }
    g.a=damp(g.a,want,5,dt);g.mesh.position.y=g.a*5.6;
    const nc=g.a<.35;
    if(nc!==g.closed){g.closed=nc;setDyn(g.cells,nc?1:0);if(Math.hypot(P.pos.x-g.x,P.pos.z-g.z)<22)Snd.play(nc?'barrier':'open')}
  }
  let nearPit=false,fell=false,onAny=false;
  for(const c of FT.crumble){
    const on=playing&&P.y<.4&&Math.abs(P.pos.x-c.x)<3&&Math.abs(P.pos.z-c.z)<3;
    if(c.state>0&&Math.abs(P.pos.x-c.x)<4.2&&Math.abs(P.pos.z-c.z)<4.2)nearPit=true;
    if(Math.abs(P.pos.x-c.x)<3.9&&Math.abs(P.pos.z-c.z)<3.9)onAny=true;
    if(c.state===0){
      if(on)c.stand+=dt;else c.stand=Math.max(0,c.stand-dt*.5);
      if(c.stand>.4){c.state=1;c.t=0;Snd.play('land')}
    }else if(c.state===1){
      c.t+=dt;c.mesh.position.set(c.x+rnd(-.07,.07),-.25,c.z+rnd(-.07,.07));
      if(Math.random()<dt*30)emit(c.x+rnd(-2.5,2.5),.1,c.z+rnd(-2.5,2.5),0,rnd(.5,1.5),0,.5,.4,.1,.5,.5,.6,.5,0,0);
      if(c.t>.55){c.state=2;c.t=0;c.mesh.visible=false;dust(c.x,c.z,16,2)}
    }else{
      c.t+=dt;
      if(c.t>6.5){c.state=0;c.stand=0;c.mesh.visible=true;c.mesh.position.set(c.x,-.25,c.z);ringFx(c.x,c.z,.5,3.5,.4,0x8fd3ff,.6)}
      else if(playing&&P.y<=.12&&P.dashT<=0&&!P.dead&&Math.abs(P.pos.x-c.x)<2.9&&Math.abs(P.pos.z-c.z)<2.9)fell=true;
    }
  }
  if(fell){
    hurtPlayer(8+LV.dmg*5,null,0);
    if(!P.dead){P.pos.x=FT.lastSafe.x;P.pos.z=FT.lastSafe.z;P.vel.set(0,0,0);P.iframes=1.1;toast('Into the void','#b58cff')}
  }else if(playing&&!nearPit&&!onAny&&P.y<.2&&!P.dead){FT.lastSafe.x=P.pos.x;FT.lastSafe.z=P.pos.z}
  for(const b of FT.belt){
    b.tx.offset.x-=dt*1.4;
    const r=b.rect;
    const ap=e=>{if(e.pos.x>r.x0&&e.pos.x<r.x1&&e.pos.z>r.z0&&e.pos.z<r.z1&&e.y<.4){e.vel.x+=b.dir.x*70*dt;e.vel.z+=b.dir.z*70*dt}};
    if(playing&&!P.dead)ap(P);
    for(const e of enemies)if(e.state==='live')ap(e);
  }
  if(FT.secret.length){
    MAT.secret.emissiveIntensity=.55+.35*Math.sin(simT*2.5);
    if(playing)for(const s of FT.secret)if(!s.opened&&Math.hypot(s.x-P.pos.x,s.z-P.pos.z)<7)tipOnce(64,'This wall is cracked. Strike it to break through.');
  }
}
function updateRooms(dt){
  const playing=state==='play',here=playing?roomAtPos(P.pos.x,P.pos.z):null;
  if(playing){
    if(here!==curRoom){curRoom=here;if(here)discoverRoom(here)}
    mmDiscoverNear(P.pos.x,P.pos.z);
    if(NET.role!=='client'&&!enc)for(const T of hostTargets()){const rr=roomAtPos(T.pos.x,T.pos.z);if(rr&&rr.state==='idle'&&rr.fights&&!rr.locked&&farFromDoors(rr,3.3,T.pos)){startRoomFight(rr);break}}
  }
  updateDark(dt,here);
  updateFeatures(dt);
  for(const r of rooms){
    for(const it of r.items){
      if(it.taken)continue;
      it.orb.rotation.y+=dt*1.8;it.orb.position.y=it.y+Math.sin(simT*2.4+it.x)*.1;it.bub.position.y=it.orb.position.y;
      const k=it.unsealed?1:.28;it.mat.color.setRGB(it.base[0]*k,it.base[1]*k,it.base[2]*k);it.bub.visible=!it.unsealed;
      if(it.unsealed&&Math.random()<dt*10)emit(it.x+rnd(-.3,.3),it.orb.position.y+rnd(-.2,.3),it.z+rnd(-.3,.3),0,rnd(.2,.8),0,.7,.16,.02,it.base[0]*.5,it.base[1]*.5,it.base[2]*.5,.8,0,0);
      if(playing&&it.unsealed&&r.state!=='fight'&&!P.dead&&Math.hypot(P.pos.x-it.x,P.pos.z-it.z)<1.7)tryTake(r,it);
      if(it.pendT>0)it.pendT-=dt;
    }
  }
  for(const e of enemies)if(e.crown){e.crown.rotation.y+=dt*3;e.crown.position.y=.62+Math.sin(simT*3+e.pos.x)*.03}
  if(P.surgeT>0&&Math.random()<dt*22)emit(P.pos.x+rnd(-.4,.4),.2,P.pos.z+rnd(-.4,.4),0,rnd(.8,1.8),0,.6,.2,.02,1,.8,.25,.8,0,0);
  if(surgeWrap){const on=P.surgeT>0;if(surgeWrap.style.display!==(on?'':'none'))surgeWrap.style.display=on?'':'none';if(on)surgeTxt.textContent=Math.ceil(P.surgeT)}
}
function drawRoomLabels(g,s){
  g.textAlign='center';g.lineJoin='round';
  for(const r of rooms)for(const it of r.items){
    if(it.taken)continue;
    const d=Math.hypot(P.pos.x-it.x,P.pos.z-it.z);if(d>13)continue;
    const p=toScreen(it.x,it.y+1.25,it.z);if(!p)continue;
    const col=hexCss(ITEM_DEF[it.kind].hex);
    g.globalAlpha=clamp(1.5-d/13,.35,1);
    g.font=`800 ${Math.round(16*s)}px "Barlow Condensed",Arial,sans-serif`;g.lineWidth=4*s;g.strokeStyle='rgba(0,0,0,.85)';
    g.strokeText(it.label,p.x,p.y);g.fillStyle=col;g.fillText(it.label,p.x,p.y);
    g.font=`600 ${Math.round(12*s)}px "Barlow Condensed",Arial,sans-serif`;
    const sub=it.unsealed?it.desc:'Sealed. Defeat the echoes.';
    g.strokeText(sub,p.x,p.y+15*s);g.fillStyle='#d8dcec';g.fillText(sub,p.x,p.y+15*s);
  }
  const b=rooms[LAY.B];
  if(b.locked)for(const d of b.doors){
    let x=0,z=0;for(const c of d.cells){x+=cellX(c.gx);z+=cellZ(c.gy)}x/=d.cells.length;z/=d.cells.length;
    const dd=Math.hypot(P.pos.x-x,P.pos.z-z);if(dd>16)continue;
    const p=toScreen(x,6.2,z);if(!p)continue;
    g.globalAlpha=clamp(1.6-dd/16,.4,1);g.font=`800 ${Math.round(17*s)}px "Barlow Condensed",Arial,sans-serif`;g.lineWidth=4*s;g.strokeStyle='rgba(0,0,0,.85)';
    const t=FLOW?'Sealed: solve the puzzles on the main path':'Sealed: '+(relicsNeeded-relicsHeld)+' fragment'+(relicsNeeded-relicsHeld>1?'s':'')+' missing';
    g.strokeText(t,p.x,p.y);g.fillStyle='#ffd36b';g.fillText(t,p.x,p.y);
  }
  g.globalAlpha=1;
}
function tryFinishRun(){return relicsHeld>=relicsNeeded}

/* ---- the map in the corner: up is ahead, right is right ---- */
function mmSizeCss(){
  if(!MM)return;
  const px=MM.big?Math.min(innerHeight*.78,innerWidth*.6,460):Math.min(150,innerHeight*.34);
  MM.c.style.width=px+'px';MM.c.style.height=(px*GH/GW)+'px';
}
function mmInit(){
  const c=$('minimap');if(!c)return;
  const big=MM?MM.big:false;
  c.width=GW*3;c.height=GH*3;
  const off=document.createElement('canvas');off.width=GW;off.height=GH;
  MM={c,g:c.getContext('2d'),off,og:off.getContext('2d'),seen:new Uint8Array(GW*GH),dirty:true,big};
  MM.img=MM.og.createImageData(GW,GH);
  mmSizeCss();
}
function mmDirty(){if(MM)MM.dirty=true}
function mmRoomChanged(){mmDirty()}
function mmRoomSeen(r){
  if(!MM)return;
  for(let y=r.y0-1;y<=r.y1+1;y++)for(let x=r.x0-1;x<=r.x1+1;x++){if(x<0||y<0||x>=GW||y>=GH)continue;const i=y*GW+x;if(LAY.rid[i]===r.id)MM.seen[i]=1}
  for(const d of r.doors)for(const c of d.cells)MM.seen[c.gy*GW+c.gx]=1;
  MM.dirty=true;
}
function mmDiscoverNear(x,z){
  if(!MM)return;
  const cx=gxOf(x),cy=gyOf(z),R=6;
  for(let dy=-R;dy<=R;dy++)for(let dx=-R;dx<=R;dx++){
    if(dx*dx+dy*dy>R*R)continue;const gx=cx+dx,gy=cy+dy;if(gx<0||gy<0||gx>=GW||gy>=GH)continue;
    const i=gy*GW+gx;if(LAY.open[i]&&!MM.seen[i]){MM.seen[i]=1;MM.dirty=true}
  }
}
function mmFlush(){
  const d=MM.img.data;
  for(let gy=0;gy<GH;gy++)for(let gx=0;gx<GW;gx++){
    const i=gy*GW+gx,p=((GH-1-gy)*GW+gx)*4;
    let a=0,c=[0,0,0];
    if(LAY.open[i]&&!(hiddenMask[i]&&!MM.seen[i])){
      const id=LAY.rid[i],seen=MM.seen[i];
      if(id>=0){const r=rooms[id];
        c=r.role==='boss'?[255,77,106]:r.role==='vault'?[255,200,90]:r.role==='shrine'?[125,255,192]:r.role==='start'?[143,211,255]:r.cleared?[110,200,160]:[181,140,255];
        a=seen?200:60;
      }else{c=[143,211,255];a=seen?140:30}
    }
    d[p]=c[0];d[p+1]=c[1];d[p+2]=c[2];d[p+3]=a;
  }
  MM.og.putImageData(MM.img,0,0);MM.dirty=false;
}
function drawMinimap(){
  if(!MM||!P||!LAY)return;
  if(MM.dirty)mmFlush();
  const g=MM.g,W=MM.c.width,H=MM.c.height,s=W/GW,u=s/3;
  g.clearRect(0,0,W,H);g.fillStyle='rgba(6,8,16,.88)';g.fillRect(0,0,W,H);
  g.imageSmoothingEnabled=false;g.drawImage(MM.off,0,0,W,H);
  const X=x=>(OX-x)/G*s,Y=z=>H-(z-OZ)/G*s,pul=.5+.5*Math.sin(simT*5);
  if(curRoom){g.strokeStyle='rgba(255,255,255,.55)';g.lineWidth=1.5*u;g.strokeRect(X(curRoom.wx+curRoom.hw),Y(curRoom.wz+curRoom.hd),curRoom.w*s,curRoom.h*s)}
  const b=rooms[LAY.B];
  if(!LAY.ring){g.fillStyle=b.locked?'rgba(255,211,107,.9)':`rgba(255,77,106,${.6+pul*.4})`;
  g.fillRect(X(b.wx)-4*u,Y(b.wz)-4*u,8*u,8*u);
  if(!b.locked){g.strokeStyle='#ff4d6a';g.lineWidth=2*u;g.strokeRect(X(b.wx+b.hw),Y(b.wz+b.hd),b.w*s,b.h*s)}}
  for(const tp of LAY.tele)for(const pd of tp.pads){
    g.strokeStyle=hexCss(tp.col);g.lineWidth=1.6*u;g.beginPath();g.arc(X(pd.x),Y(pd.z),4*u,0,TAU);g.stroke();
  }
  for(const r of rooms){
    if(!r.hasRelic||r.relicTaken)continue;
    const it=r.items.find(q=>q.kind==='relic');if(!it)continue;
    const x=X(it.x),y=Y(it.z),k=(4.5+pul*1.2)*u;
    g.fillStyle='#ffd36b';g.beginPath();g.moveTo(x,y-k);g.lineTo(x+k,y);g.lineTo(x,y+k);g.lineTo(x-k,y);g.closePath();g.fill();
    g.strokeStyle='rgba(0,0,0,.7)';g.lineWidth=1*u;g.stroke();
  }
  const px=X(P.pos.x),py=Y(P.pos.z),fx=-Math.sin(P.yaw),fy=-Math.cos(P.yaw),L=8*u;
  g.fillStyle='#ece6d6';g.strokeStyle='#05060b';g.lineWidth=1.4*u;g.beginPath();
  g.moveTo(px+fx*L,py+fy*L);g.lineTo(px+(-fx*.5+fy*.75)*L*.8,py+(-fy*.5-fx*.75)*L*.8);g.lineTo(px-fx*L*.2,py-fy*L*.2);g.lineTo(px+(-fx*.5-fy*.75)*L*.8,py+(-fy*.5+fx*.75)*L*.8);g.closePath();g.fill();g.stroke();
  g.fillStyle='rgba(200,210,240,.8)';g.font=`700 ${Math.round(11*u*1.4)}px "Barlow Condensed",Arial,sans-serif`;g.textAlign='left';g.fillText('▲ ahead',4*u,12*u*1.3);
}
function uiNodes(){
  el.nodes.innerHTML='';
  for(let i=0;i<relicsNeeded;i++){const n=document.createElement('div');n.className='node hall'+(i<relicsHeld?' got':'');n.dataset.h=i;n.style.left=((i+1)/(relicsNeeded+1)*100)+'%';el.nodes.appendChild(n)}
  const b=document.createElement('div');b.className='node boss'+(bossKilled?' done':'');b.style.left='100%';el.nodes.appendChild(b);
}
function uiNodesRefresh(){[...el.nodes.children].forEach(n=>{if(n.dataset&&n.dataset.h!==undefined)n.classList.toggle('got',+n.dataset.h<relicsHeld);else n.classList.toggle('done',bossKilled)})}

/* =====================================================================
   CO-OP: 2 to 4 players on the same Wi-Fi.
   The host runs every enemy and every room. Everyone else moves and
   fights locally and reports their hits to the host. There is no server:
   players connect with a one-time code (WebRTC), copied or shared once.
   ===================================================================== */
const NET={seq:0,qIn:0,qOut:0,dropped:0,relayed:false,rtt:0,tPing:0,mvx:0,mvz:0,px:0,pz:0,role:'off',me:0,n:1,mult:1,peers:{},players:{},rp:{},eid:0,eById:{},started:false,over:false,paused:false,choosing:false,flow:false,
  tSt:0,tSnap:0,prx:[],revT:0,revId:-1,lvl:0,stage:'idle',code:'',pending:null,msg:'',mkLink:null,wipeT:0};
const DOWN_TIME=26,REVIVE_TIME=2.4,MP_SEEDS=[1101, 1202, 1303, 1404, 1507, 1608, 1751, 1808];
const MPMAP=MAPS.map((m,i)=>Object.assign({},m,{ss:26,rs:[13,18],bs:22,st:16,need:m.need+1,loops:m.loops+1,seed:MP_SEEDS[i]}));
const r2=v=>Math.round(v*100)/100;
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const mpMult=n=>n<=1?1:n*1.5;

/* ---- one-time codes ---- */
const b64e=u8=>{let s='';for(let i=0;i<u8.length;i+=0x8000)s+=String.fromCharCode.apply(null,u8.subarray(i,i+0x8000));return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')};
const b64d=s=>{s=s.replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u};
async function zipU8(u8,compress){const t=compress?new CompressionStream('deflate-raw'):new DecompressionStream('deflate-raw'),w=t.writable.getWriter();w.write(u8);w.close();return new Uint8Array(await new Response(t.readable).arrayBuffer())}
async function packDesc(d){const cc=compactDesc(d);if(cc)return cc;const raw=new TextEncoder().encode(JSON.stringify({t:d.type,s:d.sdp}));return typeof CompressionStream==='undefined'?'r'+b64e(raw):'z'+b64e(await zipU8(raw,true))}
async function unpackDesc(code){code=String(code).replace(/\s+/g,'');if(code[0]==='c')return expandDesc(code);const u=b64d(code.slice(1)),raw=code[0]==='z'?await zipU8(u,false):u,j=JSON.parse(new TextDecoder().decode(raw));return {type:j.t,sdp:j.s}}
/* ---- QR codes: a short, compact connection code drawn as a QR image (works with no internet) ---- */
/* Tiny QR encoder (byte mode, ECC level M). Based on the standard QR algorithm; verified by decoding. */
/* QR encoder lives in js/qr.js (loaded before this file as window.QRM) */
/* compact connection codes: keep only what a LAN data channel needs, so the QR stays small */
const SU={actpass:'p',active:'a',passive:'s'},SUR={p:'actpass',a:'active',s:'passive'};
function compactDesc(d){
  try{
    const L=d.sdp.split(/\r?\n/),g=p=>{const l=L.find(x=>x.startsWith(p));return l?l.slice(p.length).trim():null};
    const uf=g('a=ice-ufrag:'),pw=g('a=ice-pwd:'),fp=g('a=fingerprint:sha-256 '),su=SU[g('a=setup:')];
    if(!uf||!pw||!fp||!su)return null;
    const cands=[];
    for(const l of L){
      if(!l.startsWith('a=candidate:'))continue;
      const p=l.slice(12).trim().split(/\s+/);
      if(p.length<8||p[2].toLowerCase()!=='udp'||p[1]!=='1'||p[6]!=='typ'||p[7]!=='host')continue;
      cands.push([p[0],Number(p[3]).toString(36),p[4],p[5]].join(','));
    }
    if(!cands.length)return null;
    cands.sort((a,b)=>(a.split(',')[2].includes(':')?1:0)-(b.split(',')[2].includes(':')?1:0));
    const fpb=b64e(Uint8Array.from(fp.split(':').map(h=>parseInt(h,16))));
    return 'c'+[d.type==='offer'?'o':'a',uf,pw,fpb,su,cands.slice(0,3).join(';')].join('|');
  }catch(_){return null}
}
function expandDesc(code){
  const [t,uf,pw,fpb,su,cs]=code.slice(1).split('|');
  const fp=Array.from(b64d(fpb)).map(b=>b.toString(16).padStart(2,'0').toUpperCase()).join(':');
  const lines=['v=0','o=- 4611731400430051336 2 IN IP4 127.0.0.1','s=-','t=0 0','a=group:BUNDLE 0','a=msid-semantic: WMS',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel','c=IN IP4 0.0.0.0','a=ice-ufrag:'+uf,'a=ice-pwd:'+pw,'a=fingerprint:sha-256 '+fp,
    'a=setup:'+SUR[su],'a=mid:0','a=sctp-port:5000','a=max-message-size:262144'];
  for(const c of cs.split(';')){const [f,pr,ad,po]=c.split(',');lines.push('a=candidate:'+f+' 1 udp '+parseInt(pr,36)+' '+ad+' '+po+' typ host')}
  lines.push('a=end-of-candidates');
  return {type:t==='o'?'offer':'answer',sdp:lines.join('\r\n')+'\r\n'};
}

function waitIce(pc,ms=2500){return new Promise(res=>{
  if(pc.iceGatheringState==='complete')return res();
  const t=setTimeout(done,ms);function done(){clearTimeout(t);res()}
  pc.addEventListener('icegatheringstatechange',()=>{if(pc.iceGatheringState==='complete')done()});
  pc.addEventListener('icecandidate',e=>{if(!e.candidate)done()});
})}

/* ---- camera scanner: the phone's built-in QR detector when it has one, otherwise the jsQR library ---- */
let jsQRp=null;
function loadJsQR(){
  return jsQRp||(jsQRp=new Promise((res,rej)=>{
    if(window.jsQR)return res(window.jsQR);
    const urls=['lib/jsQR.js','https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js'];
    const next=i=>{
      if(window.jsQR)return res(window.jsQR);
      if(i>=urls.length){jsQRp=null;return rej(new Error('scanner'))}
      const sc=document.createElement('script');sc.src=urls[i];sc.onload=()=>window.jsQR?res(window.jsQR):next(i+1);sc.onerror=()=>next(i+1);document.head.appendChild(sc);
    };
    next(0);
  }));
}
const looksLikeCode=v=>typeof v==='string'&&(/^c[oa]\|/.test(v)||/^[zr][A-Za-z0-9_-]{40,}$/.test(v.replace(/\s+/g,'')));
function scanQR(title){
  return new Promise(async resolve=>{
    const ov=document.createElement('div');ov.id='scanOv';
    ov.innerHTML='<video playsinline muted></video><div class="scanframe"></div><p class="scanmsg"></p><button class="ghostbtn" id="scanX">Cancel</button>';
    document.body.appendChild(ov);
    const vid=ov.querySelector('video'),msg=ov.querySelector('.scanmsg');msg.textContent=title;
    let stream=null,stop=false,det=null,jq=null;
    const done=v=>{if(stop)return;stop=true;try{stream&&stream.getTracks().forEach(t=>t.stop())}catch(_){}ov.remove();resolve(v)};
    ov.querySelector('#scanX').onclick=()=>done(null);
    if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){msg.textContent='The camera needs a secure page (https). Use the text code instead.';return}
    try{stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280}},audio:false})}
    catch(e){msg.textContent='Could not open the camera. Allow camera access, or use the text code instead.';return}
    if(stop){stream.getTracks().forEach(t=>t.stop());return}
    vid.srcObject=stream;try{await vid.play()}catch(_){}
    if('BarcodeDetector' in window){try{det=new BarcodeDetector({formats:['qr_code']})}catch(_){det=null}}
    if(!det){try{jq=await loadJsQR()}catch(_){msg.textContent='The scanner could not load. Connect to the internet once, or use the text code.';return}}
    const cv=document.createElement('canvas'),cx=cv.getContext('2d',{willReadFrequently:true});
    const tick=async()=>{
      if(stop)return;
      if(vid.readyState>=2&&vid.videoWidth){
        try{
          let val=null;
          if(det){const r=await det.detect(vid);if(r.length)val=r[0].rawValue}
          else if(jq){const w=Math.min(720,vid.videoWidth),h=Math.round(w*vid.videoHeight/vid.videoWidth);cv.width=w;cv.height=h;cx.drawImage(vid,0,0,w,h);const im=cx.getImageData(0,0,w,h),c=jq(im.data,w,h,{inversionAttempts:'dontInvert'});if(c&&c.data)val=c.data}
          if(val){if(looksLikeCode(val))return done(val);msg.textContent='That is not a game code. Try again.'}
        }catch(_){}
      }
      setTimeout(tick,det?120:140);
    };
    tick();
  });
}
const qrFits=t=>{try{QRM.encode(t);return true}catch(_){return false}};
class Link{
  constructor(host){this.host=host;this.pc=new RTCPeerConnection({iceServers:[]});this.open=false;this.dead=false;this.onmsg=null;this.onopen=null;this.onclose=null;
    this.pc.addEventListener('connectionstatechange',()=>{const s=this.pc.connectionState;if(s==='failed'||s==='closed'||s==='disconnected')this.drop()});
    if(host){this.ch=this.pc.createDataChannel('g');this.wire()}else this.pc.ondatachannel=e=>{this.ch=e.channel;this.wire()}}
  wire(){const c=this.ch;c.onopen=()=>{this.open=true;this.onopen&&this.onopen()};c.onmessage=e=>{let m;try{m=JSON.parse(e.data)}catch(_){return}this.onmsg&&this.onmsg(m)};c.onclose=()=>this.drop()}
  drop(){if(this.dead)return;this.dead=true;this.open=false;this.onclose&&this.onclose()}
  send(m){if(this.open&&this.ch&&this.ch.readyState==='open'){try{this.ch.send(JSON.stringify(m))}catch(_){}}}
  sendHot(m){if(this.ch&&this.ch.bufferedAmount>48000)return;this.send(m)}
  close(){try{this.pc.close()}catch(_){}this.drop()}
  async makeOffer(){await this.pc.setLocalDescription(await this.pc.createOffer());await waitIce(this.pc);return packDesc(this.pc.localDescription)}
  async makeAnswer(code){await this.pc.setRemoteDescription(await unpackDesc(code));await this.pc.setLocalDescription(await this.pc.createAnswer());await waitIce(this.pc);return packDesc(this.pc.localDescription)}
  async finish(code){await this.pc.setRemoteDescription(await unpackDesc(code))}
}
NET.mkLink=host=>new Link(host);

/* ---- 4-digit rooms: a free public matchmaker introduces the phones, then they talk directly ---- */
const PEER_PREFIX='snx-';
/* same Wi-Fi means a direct line. No relay servers: a relay can add seconds of delay. */
const PEER_OPTS={config:{iceServers:[{urls:'stun:stun.l.google.com:19302'}]}};
function checkRelay(link){
  try{const pc=link.conn.peerConnection;if(!pc||!pc.getStats)return;
    pc.getStats().then(rs=>{let sel=null;const c={};rs.forEach(r=>{c[r.id]=r;if(r.type==='candidate-pair'&&(r.nominated||r.selected)&&r.state==='succeeded')sel=r});
      if(sel){const a=c[sel.localCandidateId],b=c[sel.remoteCandidateId];NET.relayed=!!((a&&a.candidateType==='relay')||(b&&b.candidateType==='relay'))}}).catch(()=>{})}catch(_){}
}
function loadPeerJS(){
  return new Promise((res,rej)=>{
    if(window.Peer)return res();
    const urls=['lib/peerjs.min.js','https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js','https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js'];
    let i=0;
    const next=()=>{
      if(i>=urls.length)return rej(new Error('offline'));
      const sc=document.createElement('script');sc.src=urls[i++];
      sc.onload=()=>window.Peer?res():next();sc.onerror=next;document.head.appendChild(sc);
    };
    next();setTimeout(()=>rej(new Error('timeout')),12000);
  });
}
class PeerLink{
  constructor(conn){
    this.conn=conn;this.pid=conn.peer;this.fast=null;this.open=!!conn.open;this.dead=false;this.onmsg=null;this.onopen=null;this.onclose=null;
    conn.on('open',()=>{this.open=true;this.onopen&&this.onopen();checkRelay(this)});
    conn.on('data',m=>{if(m&&typeof m==='object'&&this.onmsg)this.onmsg(m)});
    conn.on('close',()=>this.drop());conn.on('error',()=>this.drop());
  }
  drop(){if(this.dead)return;this.dead=true;this.open=false;this.onclose&&this.onclose()}
  send(m){if(this.open&&!this.dead){try{this.conn.send(m)}catch(_){}}}
  /* movement and snapshots use a second, unordered channel and are dropped when the line is busy,
     so a slow moment never turns into a growing queue of old positions */
  attachFast(c){
    this.fast=c;
    c.on('data',m=>{if(m&&typeof m==='object'&&this.onmsg)this.onmsg(m)});
    c.on('close',()=>{if(this.fast===c)this.fast=null});c.on('error',()=>{});
  }
  sendHot(m){
    if(this.dead||!this.open)return;
    const c=(this.fast&&this.fast.open)?this.fast:this.conn,dc=c.dataChannel;
    if(dc&&dc.bufferedAmount>48000){NET.dropped++;return}
    try{c.send(m)}catch(_){}
  }
  close(){try{this.conn.close()}catch(_){}try{this.fast&&this.fast.close()}catch(_){}this.drop()}
}
async function hostRoom(){
  NET.failed=false;NET.roomCode='';NET.msg='Opening your room…';renderLobby();
  try{await loadPeerJS()}
  catch(e){NET.msg='Could not reach the matchmaking service. Check your internet, or use QR codes.';NET.failed=true;return renderLobby()}
  const attempt=n=>{
    const code=NET.quick?'q'+(1+n%3):String(1000+Math.floor(Math.random()*9000));
    const peer=new Peer(PEER_PREFIX+code,PEER_OPTS);NET.peer=peer;
    peer.on('open',()=>{if(NET.role!=='host')return;NET.roomCode=code;NET.msg='';renderLobby()});
    peer.on('error',err=>{
      if(err.type==='unavailable-id'&&n<8){try{peer.destroy()}catch(_){}attempt(n+1);return}
      if(NET.role==='host'&&!NET.roomCode){NET.msg='Could not open a room ('+err.type+'). Try again, or use QR codes.';NET.failed=true;renderLobby()}
    });
    peer.on('connection',acceptPeerConn);
    peer.on('disconnected',()=>{try{peer.reconnect()}catch(_){}});
  };
  attempt(0);
}
function acceptPeerConn(conn){
  if(conn.metadata&&conn.metadata.fast){const l=Object.values(NET.peers).find(x=>x.pid===conn.peer);if(l)l.attachFast(conn);else try{conn.close()}catch(_){}return}
  if(NET.role!=='host'||NET.started){try{conn.close()}catch(_){}return}
  const slot=[1,2,3].find(i=>!NET.players[i]&&!NET.peers[i]);
  const link=new PeerLink(conn);
  if(!slot){link.onopen=()=>{link.send({k:'full',d:{}});setTimeout(()=>link.close(),400)};if(link.open)link.onopen();return}
  NET.peers[slot]=link;
  link.onmsg=m=>onNetMsg(slot,m);
  link.onclose=()=>netLost(slot);
}
async function clientJoinRoom(code){
  NET.failed=false;NET.lastCode=code;NET.stage='making';NET.msg='';renderLobby();
  try{await loadPeerJS()}
  catch(e){NET.stage='enter';NET.failed=true;NET.msg='Could not reach the matchmaking service. Check your internet, or use QR codes.';return renderLobby()}
  let done=false;
  const peer=new Peer(PEER_OPTS);NET.peer=peer;
  const fail=m=>{if(done)return;done=true;NET.stage='enter';NET.failed=true;NET.msg=m;delete NET.peers[0];try{peer.destroy()}catch(_){}NET.peer=null;if(NET.quick)return quickMatch(NET.quick+1);renderLobby()};
  peer.on('error',err=>fail(err.type==='peer-unavailable'?'No room with that code. Check the digits.':'Connection problem ('+err.type+'). Try again.'));
  peer.on('open',()=>{
    const conn=peer.connect(PEER_PREFIX+code,{reliable:true,serialization:'json'});
    const link=new PeerLink(conn);NET.peers[0]=link;
    link.onmsg=m=>onNetMsg(0,m);
    link.onopen=()=>{done=true;toHost('hi',myInfo());try{link.attachFast(peer.connect(PEER_PREFIX+code,{reliable:false,serialization:'json',label:'fast',metadata:{fast:1}}))}catch(_){}};
    link.onclose=()=>{if(NET.role==='client'&&done)netLost(0)};
    setTimeout(()=>fail('Could not connect. Both phones need internet for the code to work. Try again.'),14000);
  });
}


/* ---- messaging ---- */
const toPeer=(id,k,d)=>{const l=NET.peers[id];if(l)l.send({k,d})};
const toAll=(k,d,except)=>{for(const id in NET.peers)if(+id!==except)toPeer(id,k,d)};
const toHost=(k,d)=>toPeer(0,k,d);
const toPeerHot=(id,k,d)=>{const l=NET.peers[id];if(l)(l.sendHot?l.sendHot:l.send).call(l,{k,d})};
const toAllHot=(k,d,except)=>{for(const id in NET.peers)if(+id!==except)toPeerHot(id,k,d)};
const toHostHot=(k,d)=>toPeerHot(0,k,d);
const NH={};
function onNetMsg(from,m){const h=NH[m.k];if(h)h(m.d,from)}
const myInfo=()=>({name:(nm().y||'Player').slice(0,14),av:avIdx,sw:swIdx,of:outfitIdx(avIdx)});
const playerCount=()=>Object.keys(NET.players).length;
function copyText(t){
  try{if(navigator.clipboard&&navigator.clipboard.writeText)return navigator.clipboard.writeText(t).then(()=>true,()=>false)}catch(_){}
  try{const a=document.createElement('textarea');a.value=t;document.body.appendChild(a);a.select();document.execCommand('copy');a.remove();return Promise.resolve(true)}catch(_){return Promise.resolve(false)}
}

/* ---- lobby: host ---- */
function showCoop(){NET.flow=false;setupMenu('title');state='menu';showScreen('coop')}
const TEAM=['Moon','Ember'],TEAMC=['#8fd3ff','#ff9a5a'];
const teamOf=i=>NET.teams&&NET.mode==='dm'&&NET.players[i]?NET.players[i].team|0:-1;
// Browsers hide a phone's local address until camera access is allowed, and hidden addresses often fail on a hotspot.
// Asking first (the scanner needs the camera anyway) puts the real address into the code.
async function askCamera(){try{(await navigator.mediaDevices.getUserMedia({video:true})).getTracks().forEach(t=>t.stop())}catch(_){}}
async function offlineHost(){await askCamera();hostOpen(true);NET.manual=true;hostInvite()}
async function offlineJoin(){await askCamera();joinOpen();NET.manualJoin=true;NET.stage='enter';renderLobby();lbAction('scaninvite')}
function quickMatch(n=1){
  if(n===1){joinOpen();NET.quick=1}else NET.quick=n;
  if(NET.quick>3){hostOpen();NET.quick=1;return}
  clientJoinRoom('q'+NET.quick);
}
function hostOpen(off){
  leaveCoop(true);NET.quick=0;NET.teams=false;
  NET.role='host';NET.me=0;NET.mode='coop';NET.players={0:Object.assign({id:0},myInfo())};NET.peers={};NET.lvl=Math.min(save.unlocked,levelIdx||0);NET.stage='idle';NET.msg='';
  showScreen('lobby');renderLobby();if(!off)setTimeout(hostRoom)
}
async function hostInvite(){
  const slot=[1,2,3].find(i=>!NET.players[i]&&!(NET.pending&&NET.pending.slot===i));
  if(!slot){NET.msg='The room is full.';return renderLobby()}
  try{
    NET.stage='making';NET.msg='';renderLobby();
    const link=NET.mkLink(true);NET.pending={slot,link};
    NET.code=await link.makeOffer();NET.stage='offer';
  }catch(e){NET.stage='idle';NET.pending=null;NET.msg='This browser could not start a connection ('+(e&&e.message||e)+').'}
  renderLobby();
}
async function hostConnect(reply){
  const pe=NET.pending;if(!pe)return;
  try{
    NET.stage='wait';NET.msg='Connecting…';renderLobby();
    const link=pe.link,slot=pe.slot;
    link.onmsg=m=>onNetMsg(slot,m);
    link.onclose=()=>netLost(slot);
    await link.finish(reply);
    NET.peers[slot]=link;
    setTimeout(()=>{if(NET.pending===pe&&!link.open){NET.msg='No connection. Make sure you are on the same Wi-Fi and try a new invite.';NET.stage='idle';NET.pending=null;delete NET.peers[slot];try{link.close()}catch(_){}renderLobby()}},14000);
  }catch(e){NET.stage='offer';NET.msg='That code did not work. Scan their code again.';renderLobby()}
}
function hostCancel(){if(NET.pending){try{NET.pending.link.close()}catch(_){}}NET.pending=null;NET.stage='idle';NET.msg='';renderLobby()}
function sendLobby(){toAll('lobby',{players:NET.players,lvl:NET.lvl,mode:NET.mode,teams:NET.teams});if(el.lobby.classList.contains('on'))renderLobby()}
NH.hi=(d,from)=>{
  if(NET.role!=='host'||NET.started)return;
  NET.players[from]=Object.assign({id:from,team:from%2},d);NET.pending=null;NET.stage='idle';NET.msg=(d.name||'A player')+' joined.';
  toPeer(from,'welcome',{id:from});sendLobby();Snd.play('pickup');
};
function netLost(id){
  if(NET.role==='host'){
    const p=NET.players[id];delete NET.players[id];delete NET.peers[id];
    const r=NET.rp[id];if(r){destroyFighter(r);delete NET.rp[id]}
    if(NET.started){toast((p?p.name:'A player')+' left','#ff8aa0');NET.n=playerCount()}
    else{NET.msg=(p?p.name:'A player')+' left.';sendLobby()}
  }else if(NET.role==='client'){
    toast('The host left','#ff8aa0');leaveCoop();
  }
}
function leaveCoop(silent){
  for(const id in NET.peers){try{NET.peers[id].close()}catch(_){}}
  if(NET.peer){try{NET.peer.destroy()}catch(_){}NET.peer=null}
  if(NET.pending){try{NET.pending.link.close()}catch(_){}}
  for(const id in NET.rp)try{destroyFighter(NET.rp[id])}catch(_){}
  const was=NET.role!=='off';
  document.body.classList.remove('dm');
  Object.assign(NET,{seq:0,qIn:0,qOut:0,dropped:0,relayed:false,rtt:0,tPing:0,mvx:0,mvz:0,px:0,pz:0,roomCode:'',manual:false,manualJoin:false,peer:null,mode:'coop',score:{},feed:[],winner:null,role:'off',me:0,n:1,mult:1,peers:{},players:{},rp:{},eid:0,eById:{},started:false,over:false,paused:false,choosing:false,prx:[],revT:0,revId:-1,stage:'idle',code:'',pending:null,msg:''});
  if(was&&!silent)toMenu();
}

/* ---- lobby: guest ---- */
function joinOpen(){
  leaveCoop(true);NET.quick=0;NET.role='client';NET.players={};NET.stage='enter';NET.msg='';showScreen('lobby');renderLobby();
}
async function clientJoin(code){
  try{
    NET.stage='making';NET.msg='';renderLobby();
    const link=NET.mkLink(false);NET.peers[0]=link;
    link.onmsg=m=>onNetMsg(0,m);
    link.onopen=()=>{toHost('hi',myInfo())};
    link.onclose=()=>{if(NET.role==='client')netLost(0)};
    NET.code=await link.makeAnswer(code);NET.stage='reply';NET.msg='';
  }catch(e){NET.stage='enter';NET.peers={};NET.msg='That code did not work. Scan the host code again.'}
  renderLobby();
}
NH.welcome=d=>{NET.me=d.id;NET.stage='in';renderLobby()};
NH.full=()=>{NET.msg='That room is full.';NET.stage='enter';delete NET.peers[0];if(NET.peer){try{NET.peer.destroy()}catch(_){}NET.peer=null}if(NET.quick)return quickMatch(NET.quick+1);renderLobby()};
NH.lobby=d=>{NET.players=d.players;NET.lvl=d.lvl;NET.mode=d.mode||'coop';NET.teams=d.teams;if(NET.stage!=='in')NET.stage='in';renderLobby()};
NH.start=d=>{NET.teams=d.teams;NET.players=d.players;NET.n=d.n;NET.mode=d.mode||'coop';mpStart(d.li)};

function lbPlayers(){
  return [0,1,2,3].map(i=>{const p=NET.players[i];
    return `<div class="pl${p?' on':''}"><span>${i+1}</span><b>${p?esc(p.name)+(i===NET.me?' (you)':''):'Open'}</b><em>${p&&AV[p.av]?esc(AV[p.av].name):''}</em>${p&&teamOf(i)>=0?`<button class="ghostbtn" data-a="team${i}" style="color:${TEAMC[teamOf(i)]}"${NET.role==='host'?'':' disabled'}>${TEAM[teamOf(i)]}</button>`:''}</div>`}).join('');
}
function renderLobby(){
  const b=$('lbBox');if(!b)return;
  const host=NET.role==='host',cnt=playerCount();
  let h=`<h2>${host?'Your party':'Join a party'}</h2>`;
  if(host||NET.stage==='in')h+=`<div class="plist">${lbPlayers()}</div>`;
  let body='';
  if(host){
    if(NET.roomCode&&!NET.manual)body+=`<p class="sub">Room code</p><div class="roomcode">${NET.roomCode}</div><p class="sub dim">Friends tap Co-op, then Join a game, and type this code.</p>`;
    else if(!NET.manual)body+=`<p class="sub">${esc(NET.msg||'Opening your room…')}</p>`;
    if(NET.manual){
      const txt=NET.showText||(NET.code&&!qrFits(NET.code));
      if(NET.stage==='idle'&&cnt<4)body+=`<p class="sub">No-internet mode. Add players one at a time with QR codes. Everyone must be on the same Wi-Fi or hotspot.</p><div class="btns"><button class="ghostbtn" data-a="invite">Add a player</button></div>`;
      else if(NET.stage==='making')body+=`<p class="sub">Making a code…</p>`;
      else if(NET.stage==='offer')body+=`<p class="sub"><b>1.</b> The new player taps Co-op, then Join nearby, and scans this.</p>${qrFits(NET.code)?'<canvas class="qr" id="lbQR"></canvas>':''}
        <p class="sub"><b>2.</b> Then scan the code on their screen.</p>
        <div class="btns"><button class="cta" data-a="scanreply">Scan their code</button><button class="ghostbtn" data-a="cancel">Cancel</button></div>
        <div class="btns small"><button class="linkbtn" data-a="txt">${txt?'Hide the text code':'Cannot scan? Use a text code'}</button></div>
        ${txt?`<textarea class="code" id="lbCode" readonly>${NET.code}</textarea><div class="btns small"><button class="ghostbtn" data-a="copy">Copy</button><button class="ghostbtn" data-a="share">Share</button></div><textarea class="code" id="lbIn" placeholder="Paste their reply code"></textarea><div class="btns"><button class="cta" data-a="connect">Connect</button></div>`:''}`;
      else if(NET.stage==='wait')body+=`<p class="sub">Connecting…</p>`;
    }
    if(NET.stage==='idle'){
      const lv=LEVELS[NET.lvl];
      body+=`<div class="btns small"><button class="ghostbtn" data-a="mode">Mode: ${NET.mode==='dm'?'Deathmatch':'Co-op'}</button>${NET.mode==='dm'?`<button class="ghostbtn" data-a="teams">${NET.teams?'Teams: Moon vs Ember':'Free for all'}</button>`:''}</div><p class="sub dim">${NET.mode==='dm'?'Everyone fights everyone. First to '+NET.target+' wins. Stamina, blocks and parries decide fights.':'Fight the nightmares together. Revive each other.'}</p>
        <div class="lvrow"><button class="ghostbtn" data-a="lvl-">◀</button><span>Level ${NET.lvl+1}<br><b>${esc(lv.name)}</b></span><button class="ghostbtn" data-a="lvl+">▶</button></div>
        <div class="btns"><button class="cta" data-a="start"${cnt<2?' disabled':''}>Start mission</button></div>`;
      if(cnt<2)body+=`<p class="sub dim">Waiting for another player to join…</p>`;
      body+=`<div class="btns small"><button class="linkbtn" data-a="manual">${NET.manual?'Back to the 4-digit code':'No internet? Use QR codes instead'}</button></div>`;
    }
  }else{
    if(NET.stage==='enter'&&!NET.manualJoin)body+=`<p class="sub">Type the 4-digit room code from the host.</p><input class="codein" id="lbCodeIn" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="0000" autocomplete="off"><div class="btns"><button class="cta" data-a="joinroom">Join</button></div>
      <div class="btns small"><button class="linkbtn" data-a="manualjoin">No internet? Use QR codes instead</button></div>`;
    else if(NET.stage==='enter')body+=`<p class="sub">No-internet mode. Scan the QR code on the host's screen.</p><div class="btns"><button class="cta" data-a="scaninvite">Scan the host's code</button></div>
      <div class="btns small"><button class="linkbtn" data-a="txt">${NET.showText?'Hide the text box':'Cannot scan? Paste a text code'}</button><button class="linkbtn" data-a="manualjoin">Back to the 4-digit code</button></div>
      ${NET.showText?'<textarea class="code" id="lbIn" placeholder="Paste invite code"></textarea><div class="btns"><button class="cta" data-a="join">Join</button></div>':''}`;
    else if(NET.stage==='making')body+=`<p class="sub">Connecting…</p>`;
    else if(NET.stage==='reply'){const txt=NET.showText||!qrFits(NET.code);body+=`<p class="sub">Show this to the host so they can scan it. You will join as soon as they do.</p>${qrFits(NET.code)?'<canvas class="qr" id="lbQR"></canvas>':''}
      <div class="btns small"><button class="linkbtn" data-a="txt">${txt?'Hide the text code':'Cannot scan? Use a text code'}</button></div>
      ${txt?`<textarea class="code" id="lbCode" readonly>${NET.code}</textarea><div class="btns small"><button class="ghostbtn" data-a="copy">Copy</button><button class="ghostbtn" data-a="share">Share</button></div>`:''}`}
    else if(NET.stage==='in')body+=`<p class="sub">You are in. Mode: <b>${NET.mode==='dm'?'Deathmatch':'Co-op'}</b>. Waiting for the host to start…</p><div class="lvrow"><span>Level ${NET.lvl+1}<br><b>${esc(LEVELS[NET.lvl]?LEVELS[NET.lvl].name:'')}</b></span></div>`;
  }
  h+=body;
  if(NET.msg&&(NET.roomCode||!host||NET.manual))h+=`<p class="sub msg">${esc(NET.msg)}</p>`;
  if(NET.failed&&!NET.manual&&!(NET.manualJoin&&!host)&&(host?!NET.roomCode:NET.stage==='enter'))h+=`<div class="btns"><button class="cta" data-a="retry">Try again</button><button class="ghostbtn" data-a="${host?'manual':'manualjoin'}">Use QR codes</button></div>`;
  h+=`<div class="btns"><button class="linkbtn" data-a="leave">Leave</button></div>`;
  b.innerHTML=h;
  const qc=$('lbQR');if(qc&&NET.code){try{QRM.draw(qc,NET.code,320)}catch(_){qc.remove()}}
}
async function lbAction(a){
  if(/^team\d$/.test(a)){const p=NET.players[a[4]];if(p)p.team=1-(p.team|0);sendLobby();return renderLobby()}
  if(a==='teams'){NET.teams=!NET.teams;for(const i in NET.players)NET.players[i].team??=i%2;sendLobby();return renderLobby()}
  if(a==='invite'){NET.showText=false;return hostInvite()}
  if(a==='txt'){NET.showText=!NET.showText;return renderLobby()}
  if(a==='scanreply'){const v=await scanQR('Scan the code on the other phone');if(v)return hostConnect(v);return}
  if(a==='scaninvite'){const v=await scanQR("Scan the code on the host's screen");if(v)return clientJoin(v);return}
  if(a==='retry'){NET.failed=false;NET.msg='';if(NET.role==='host')return hostRoom();if(NET.lastCode)return clientJoinRoom(NET.lastCode);return renderLobby()}
  if(a==='manual'){NET.failed=false;NET.manual=!NET.manual;NET.msg='';return renderLobby()}
  if(a==='manualjoin'){NET.failed=false;NET.manualJoin=!NET.manualJoin;NET.msg='';return renderLobby()}
  if(a==='joinroom'){const v=($('lbCodeIn').value||'').trim();if(/^\d{4}$/.test(v))return clientJoinRoom(v);NET.msg='Type the 4 digits first.';return renderLobby()}
  if(a==='cancel')return hostCancel();
  if(a==='connect'){const v=$('lbIn').value.trim();if(v)return hostConnect(v);NET.msg='Paste the reply code first.';return renderLobby()}
  if(a==='join'){const v=$('lbIn').value.trim();if(v)return clientJoin(v);NET.msg='Paste the invite code first.';return renderLobby()}
  if(a==='copy'){const ok=await copyText(NET.code);NET.msg=ok?'Copied.':'Press and hold the code to copy it.';return renderLobby()}
  if(a==='share'){
    try{if(navigator.share){await navigator.share({text:NET.code});return}}catch(_){}
    const ok=await copyText(NET.code);NET.msg=ok?'Copied.':'Press and hold the code to copy it.';return renderLobby();
  }
  if(a==='lvl-'||a==='lvl+'){NET.lvl=clamp(NET.lvl+(a==='lvl+'?1:-1),0,Math.min(save.unlocked,LEVELS.length-1));sendLobby();return renderLobby()}
  if(a==='mode'){NET.mode=NET.mode==='dm'?'coop':'dm';sendLobby();return renderLobby()}
  if(a==='start')return netStart(NET.lvl);
  if(a==='leave'){const was=NET.role!=='off';leaveCoop(true);if(was)toMenu();return}
}
function initCoop(){
  $('coopBtn').onclick=()=>{tryFullscreen();NET.flow=true;toAvatars();$('avGo').textContent='Continue to co-op'};
  $('coopHost').onclick=()=>hostOpen();$('coopJoin').onclick=joinOpen;$('offHost').onclick=offlineHost;$('offJoin').onclick=offlineJoin;$('quick').onclick=()=>quickMatch();$('coopBack').onclick=()=>setupMenu('title');
  $('lobby').addEventListener('input',e=>{if(e.target&&e.target.id==='lbCodeIn'&&/^\d{4}$/.test(e.target.value))lbAction('joinroom')});
  $('lobby').addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(b&&!b.disabled)lbAction(b.dataset.a)});
  if(typeof RTCPeerConnection==='undefined'){$('coopHost').disabled=true;$('coopJoin').disabled=true;$('coopNote').textContent='This browser does not support co-op connections.'}
}

/* ---- starting a mission ---- */
function netStart(li){
  if(NET.role!=='host')return;
  NET.n=playerCount();
  if(NET.teams&&NET.mode==='dm'&&new Set(Object.keys(NET.players).map(teamOf)).size<2){NET.msg='Put at least one player on each team.';return renderLobby()}
  toAll('start',{li,n:NET.n,players:NET.players,mode:NET.mode,teams:NET.teams});
  mpStart(li);
}
function makePuppet(id,info){
  const av=AV[info.av]||AV[0],sw=SWORDS[info.sw]||SWORDS[0];
  const f=makeFighter(av.style,Object.assign({blade:sw.blade,bladeEm:sw.bladeEm,sword:sw.sword,shape:sw.shape},(OUTFITS[info.of|0]||OUTFITS[0]).over));
  Object.assign(f,{id,name:info.name||('Player '+(id+1)),isRemote:true,av,sw,down:false,downT:0,iframes:0,dashT:0,hitI:0,ia:0,da:0,tx:0,tz:6,ty:0,tyaw:0,sspd:0,spose:'',sdur:.5,sat:0,pkey:'',fresh:false});
  f.pos.set(0,0,6);f.hp=100;f.maxHp=100;if(!f.scale)f.scale=1;f.state='live';f.guardMesh=makeGuard(f);
  return f;
}
const START_SPOTS=[[-2.4,4],[2.4,4],[-5,2],[5,2]];
function mpStart(li){
  Object.assign(NET,{started:true,over:false,mult:mpMult(NET.n),eid:0,eById:{},prx:[],revT:0,revId:-1,paused:false,choosing:false,tSt:0,tSnap:0,wipeT:0});
  for(const id in NET.rp)try{destroyFighter(NET.rp[id])}catch(_){}
  NET.rp={};
  boons=[];levelBoons=[];
  startRun(li,'retry');
  const ids=Object.keys(NET.players).map(Number).sort();
  for(const id of ids){
    const sp=START_SPOTS[id]||[0,4];
    if(id===NET.me){P.pos.set(sp[0],0,sp[1]);camSnap()}
    else{const r=makePuppet(id,NET.players[id]);r.pos.set(sp[0],0,sp[1]);r.tx=sp[0];r.tz=sp[1];NET.rp[id]=r}
  }
  P.down=false;P.perm=false;
  NET.score={};NET.feed=[];NET.winner=null;
  document.body.classList.toggle('dm',NET.mode==='dm');
  if(NET.mode==='dm'){
    dmPrepWorld();dmInit();
    const ids2=Object.keys(NET.players).map(Number).sort();
    const cs=[[-.32,-.32],[.32,.32],[.32,-.32],[-.32,.32]][ids2.indexOf(NET.me)%4],q=rp(rooms[0],cs[0],cs[1]);
    P.pos.set(q.x,0,q.z);snapOpen(P.pos,.5);P.yaw=P.yawT=Math.atan2(rooms[0].wx-q.x,rooms[0].wz-q.z);camSnap();P.spawnProt=2;P.iframes=2;
    showTip('Deathmatch. First to '+NET.target+' wins. K or X to slide, Space to dash. Every move costs stamina.',7000);
    return;
  }
  showTip(NET.n+' players. The enemies scale with your party. If someone falls, stand next to them to revive them. There is no reviving in the final fight.',6500);
}

/* ---- state sync ---- */
const flagsOf=f=>(f.dead?1:0)|(f.down?2:0)|(f.dashing?4:0)|(f.iframes>0?8:0)|(f.airSafe?16:0)|(f.perm?32:0)|(f.blocking?64:0)|(f.sliding?128:0);
const myArr=()=>[r2(P.pos.x),r2(P.pos.z),r2(P.y),r2(P.yaw),Math.round(P.hp),Math.round(P.maxHp),flagsOf(P),r2(P.spd||0),P.act?P.act.name:'',P.act?r2(P.act.t):0,P.act?r2(P.act.dur):0,r2(P.downT||0),r2(NET.mvx||0),r2(NET.mvz||0)];
function setRemote(r,a){
  r.tx=a[0];r.tz=a[1];r.ty=a[2];r.tyaw=a[3];r.hp=a[4];r.maxHp=a[5];
  const fl=a[6];r.dead=!!(fl&1);r.down=!!(fl&2);r.da=(fl&4)?1:0;r.ia=(fl&8)?1:0;r.perm=!!(fl&32);r.bl=!!(fl&64);r.sl=!!(fl&128);
  r.sspd=a[7];r.spose=a[8];r.sat=a[9];r.sdur=a[10];r.downT=a[11];r.vx=a[12]||0;r.vz=a[13]||0;r.age=0;r.fresh=true;
  const e2=(r.tx-r.pos.x)**2+(r.tz-r.pos.z)**2;if(e2>64){r.pos.x=r.tx;r.pos.z=r.tz}
}
NH.st=(d,from)=>{const r=NET.rp[from];if(!r||NET.role!=='host')return;if(d.q<=(r.qIn||0))return;r.qIn=d.q;setRemote(r,d.a)};
function buildSnap(){
  const pl=[[0].concat(myArr())];
  for(const id in NET.rp){const r=NET.rp[id];pl.push([+id,r2(r.tx),r2(r.tz),r2(r.ty),r2(r.tyaw),Math.round(r.hp),Math.round(r.maxHp),flagsOf(r),r2(r.sspd),r.spose,r2(r.sat),r2(r.sdur),r2(r.downT),r2(r.vx||0),r2(r.vz||0)])}
  const es=[];
  for(const e of enemies){
    if(!e.nid)continue;
    const A=e.act&&e.act.A;
    es.push([e.nid,r2(e.pos.x),r2(e.pos.z),r2(e.y),r2(e.yaw),Math.round(e.hp),e.state==='spawn'?0:e.state==='live'?1:2,A?(e.curAtk||''):'',e.act?e.act.name:'',e.act?r2(e.act.t):0,e.act?r2(e.act.dur):0,r2(e.spd||0)]);
  }
  return {q:++NET.seq,t:r2(simT),p:pl,e:es,pr:projs.map(p=>[r2(p.x),r2(p.y),r2(p.z),r2(p.vx),r2(p.vz),p.col||0])};
}
NH.snap=d=>{
  if(NET.role!=='client'||!NET.started)return;
  if(d.q<=NET.qIn)return;NET.qIn=d.q;
  simT+=(d.t-simT)*.3;
  for(const a of d.p){if(a[0]===NET.me)continue;const r=NET.rp[a[0]];if(r)setRemote(r,a.slice(1))}
  for(const a of d.e){
    const e=NET.eById[a[0]];if(!e)continue;
    e.tx=a[1];e.tz=a[2];e.ty=a[3];e.tyaw=a[4];e.shp=a[5];e.sak=a[7];e.spose=a[8];e.sat=a[9];e.sdur=a[10];e.sspd=a[11];e.fresh=true;
  }
  NET.prx=d.pr;
};
function updatePuppet(r,dt){
  const k=Math.min(1,dt*14);
  r.age=(r.age||0)+dt;
  if(r.age<.3){r.tx+=(r.vx||0)*dt;r.tz+=(r.vz||0)*dt}      // keep moving while the next packet is on its way
  r.pos.x+=(r.tx-r.pos.x)*k;r.pos.z+=(r.tz-r.pos.z)*k;
  const ny=r.y+(r.ty-r.y)*k;r.vy=(ny-r.y)/Math.max(dt,.001);r.y=ny;
  r.yaw+=angDiff(r.yaw,r.tyaw)*Math.min(1,dt*14);r.yawT=r.yaw;
  r.spd=damp(r.spd,r.sspd,10,dt);
  r.hitI=Math.max(0,r.hitI-dt);r.iframes=Math.max(r.hitI,r.ia?.1:0);r.dashT=r.da?1:0;r.dashing=!!r.da;
  r.flash=Math.max(0,r.flash-dt*5);
  const key=r.spose||'';
  if(key!==r.pkey){r.pkey=key;if(key&&POSES[key])startAct(r,key,r.sdur||.4,null,.06);else if(r.act)endAct(r)}
  if(r.act){r.act.t=Math.min(r.act.dur,r.act.t+dt);if(r.fresh&&Math.abs(r.act.t-r.sat)>.12)r.act.t=r.sat}
  r.fresh=false;
  r.fall=damp(r.fall,(r.down||r.dead)?1:0,10,dt);
  r.state=r.dead?'dead':'live';r.sliding=r.sl;
  animateFighter(r,dt,r.dead);
  dmPose(r);
}
/* enemies on a guest's screen: the host decides everything, we just draw it */
function updateProxyLive(e,dt){
  e.flash=Math.max(0,e.flash-dt*5);e.hitSq=(e.hitSq||0)*Math.exp(-14*dt);e.glow=Math.max(0,(e.glow||0)-dt*5);
  if(e.tx===undefined){animateFighter(e,dt);return}
  const k=Math.min(1,dt*16);
  e.pos.x+=(e.tx-e.pos.x)*k;e.pos.z+=(e.tz-e.pos.z)*k;e.y+=(e.ty-e.y)*k;
  e.yaw+=angDiff(e.yaw,e.tyaw)*Math.min(1,dt*14);e.yawT=e.yaw;
  e.hp=e.shp;e.spd=damp(e.spd,e.sspd,10,dt);
  const key=e.sak?('A:'+e.sak):(e.spose?('P:'+e.spose):'');
  if(key!==e.pkey){
    e.pkey=key;
    if(e.sak&&ATK[e.sak]){const A=ATK[e.sak];startAct(e,A.pose,A.dur,A,.08);e.trail.setColor(e.st.glow)}
    else if(e.spose&&POSES[e.spose])startAct(e,e.spose,e.sdur||.4,null,.06);
    else if(e.act)endAct(e);
  }
  if(e.act){e.act.t=Math.min(e.act.dur*.999,e.act.t+dt);if(e.fresh&&Math.abs(e.act.t-e.sat)>.1)e.act.t=e.sat}
  e.fresh=false;
  const a=e.act,A=a&&a.A;
  if(A){const u=a.t/a.dur;if(u<A.h0)setTele(e,A.arc,A.reach,clamp(u/A.h0,0,1),A);else hideTele(e);e.trailOn=!A.pulse&&!A.call&&!A.proj&&u>=A.h0-.16&&u<=A.h1+.12}
  else{hideTele(e);e.trailOn=false}
  animateFighter(e,dt);
}
function netProjFx(dt){
  for(const p of NET.prx){
    p[0]+=p[3]*dt;p[2]+=p[4]*dt;
    const c=hex(p[5]||0xff6040);
    emit(p[0],p[1],p[2],rnd(-.4,.4),rnd(-.4,.4),rnd(-.4,.4),.35,.4,.05,c[0],c[1],c[2],.7,0,0);
  }
}
NH.sp=d=>{
  if(NET.role!=='client'||!NET.started)return;
  const e=spawnEnemy(d.t,d.x,d.z,d.tier,d.r>=0?rooms[d.r]:null);
  e.net=true;e.nid=d.n;e.hp=d.hp;e.maxHp=d.mh;e.shp=d.hp;NET.eById[d.n]=e;
};
NH.ek=d=>{
  const e=NET.eById[d.n];if(!e||e.state==='dead')return;
  e.hp=0;killEnemy(e,{dx:d.dx||0,dz:d.dz||0});
};
NH.dmg=(d,from)=>{
  if(NET.role!=='host')return;
  const e=NET.eById[d.n];if(!e||e.state!=='live')return;
  d.o.remote=true;damageEnemy(e,d.d,d.o);
};
function netDmg(e,dmg,o){
  toHost('dmg',{n:e.nid,d:Math.round(dmg*10)/10,o:{dx:o.dx,dz:o.dz,stun:o.stun,kb:o.kb,heavy:o.heavy,crit:o.crit,launch:o.launch,poiseMul:o.poiseMul,color:o.color}});
}
NH.sh=d=>{
  if(NET.role!=='client')return;
  ringFx(d.x,d.z,.4,d.max,d.max/d.speed,d.col,.95);burst(_v.set(d.x,.3,d.z),26,d.col,5,.5,.6,.4);lightFlash(d.x,1,d.z,d.col,70);
  shocks.push({x:d.x,z:d.z,r:.4,max:d.max,speed:d.speed,dmg:0,team:'v',hit:new Set(),col:d.col});
};
NH.ping=(d,from)=>toPeerHot(from,'pong',d);
NH.pong=d=>{const r=performance.now()-d.t;NET.rtt=NET.rtt?NET.rtt*.6+r*.4:r};
NH.hurt=d=>{if(!NET.started)return;hurtPlayer(d.d,d.s?{x:d.x,z:d.z}:null,d.k)};
NH.pd=()=>{if(NET.started&&!P.dead)perfectDodge(null)};
function netHurt(T,dmg,src,kb){
  if(T.hitI>0)return;
  T.hitI=.75;T.iframes=.75;
  toPeer(T.id,'hurt',{d:dmg,s:src?1:0,x:src?r2(src.x):0,z:src?r2(src.z):0,k:kb||6});
}
/* rooms, items and secrets are shared */
NH.fight=d=>{
  if(NET.role!=='client'||!NET.started)return;
  const r=rooms[d.r];r.state='fight';enc={room:r,def:r.encDef||null,q:[],qT:0,boss:d.boss,hall:d.hall,gather:d.g?1:0};announceFight(r,d.boss,!!d.g);
};
NH.seal=d=>{if(NET.role!=='client'||!NET.started)return;sealRoom(rooms[d.r],true);if(enc)enc.gather=0;Snd.play('barrier')};
NH.pull=d=>{if(!NET.started||P.perm)return;P.pos.x=d.x;P.pos.z=d.z;snapOpen(P.pos,.5);P.vel.set(0,0,0);camSnap();ringFx(P.pos.x,P.pos.z,.4,3,.4,0xffd36b,1);toast('Pulled into the fight','#ffd36b')};
NH.clear=d=>{if(NET.role==='client'&&NET.started)applyClear(rooms[d.r])};
NH.item=d=>{const r=rooms[d.r],it=r&&r.items[d.i];if(it&&!it.taken&&NET.started)takeItem(r,it,d.by)};
NH.take=(d,from)=>{
  if(NET.role!=='host')return;
  const r=rooms[d.r],it=r&&r.items[d.i];
  if(!it||it.taken||!it.unsealed||r.state==='fight')return;
  toAll('item',{r:d.r,i:d.i,by:from});takeItem(r,it,from);
};
function tryTake(r,it){
  if(NET.role==='off'||!NET.started){takeItem(r,it);return}
  if(NET.role==='host'){toAll('item',{r:r.id,i:r.items.indexOf(it),by:0});takeItem(r,it,0);return}
  if(it.pendT>0)return;it.pendT=1;toHost('take',{r:r.id,i:r.items.indexOf(it)});
}
NH.sec=(d,from)=>{
  const s=FT.secret[d.i];if(s&&!s.opened)breakSecret(s,true);
  if(NET.role==='host')toAll('sec',d,from);
};
NH.nore=()=>{if(P.down){P.down=false;P.perm=true;toast('No revival in the final fight','#ff8aa0')}};
NH.over=()=>{if(!NET.started||NET.over)return;NET.over=true;state='dead';endWin=false;endTimer=1.6};
NH.revive=()=>{
  if(!P.down)return;
  P.down=false;P.dead=false;P.perm=false;P.fall=0;P.hp=Math.round(P.maxHp*.5);P.iframes=2.2;
  if(P.act)endAct(P);startAct(P,'hurt',.4,null,.1);
  toast('You are back up','#7dffc0');Snd.play('boon');ringFx(P.pos.x,P.pos.z,.4,4,.6,0x7dffc0,1);burst(_v.set(P.pos.x,1.2,P.pos.z),30,0x7dffc0,6,.5,.8);
};
NH.rv=(d,from)=>{if(NET.role!=='host')return;if(d.to===0)NH.revive();else toPeer(d.to,'revive',{})};
NH.offer=()=>{if(NET.started)offerBoons()};
NH.leave=()=>{};

/* ---- down, revive, spectate, wipe ---- */
const aliveOthers=()=>Object.values(NET.rp).some(r=>!r.dead&&!r.down);
function coopDown(){
  const f=P,boss=!!(enc&&enc.boss);
  f.dead=true;f.dashing=false;endSlide(f,true);if(f.act)endAct(f);startAct(f,'dead',.7,null,.05);
  burst(_v.set(f.pos.x,1.2,f.pos.z),40,0x8fd3ff,6,.6,.9);slowT=.4;
  if(!boss&&aliveOthers()){f.down=true;f.downT=DOWN_TIME;f.perm=false;toast('You are down. A teammate can revive you.','#ff8aa0')}
  else{f.down=false;f.perm=true;toast(boss?'No revival in the final fight':'You are out','#ff8aa0')}
}
function specTarget(){
  const l=Object.values(NET.rp);return l.find(r=>!r.dead&&!r.down)||l.find(r=>!r.dead)||l[0]||null;
}
function netTick(dt){
  // real time, not game time: a hit-stop or slow-motion must never pause the connection
  NET.tSt+=dt;NET.tSnap+=dt;NET.tPing+=dt;
  const hz=1/(NET.mode==='dm'?25:15);
  NET.mvx=damp(NET.mvx,(P.pos.x-NET.px)/Math.max(dt,.001),12,dt);NET.mvz=damp(NET.mvz,(P.pos.z-NET.pz)/Math.max(dt,.001),12,dt);NET.px=P.pos.x;NET.pz=P.pos.z;
  if(Math.hypot(NET.mvx,NET.mvz)>30){NET.mvx=NET.mvz=0}
  for(const id in NET.rp)updatePuppet(NET.rp[id],dt);
  if(NET.tPing>=2){NET.tPing=0;const t=performance.now();if(NET.role==='client')toHostHot('ping',{t});else toAllHot('ping',{t})}
  if(NET.role==='client'){
    if(NET.tSt>=hz){NET.tSt=0;toHostHot('st',{q:++NET.qOut,a:myArr()})}
    netProjFx(dt);
  }else if(NET.role==='host'){
    if(NET.tSnap>=hz){NET.tSnap=0;toAllHot('snap',buildSnap())}
  }
  // my own bleed-out
  if(P.down){P.downT-=dt;if(P.downT<=0){P.down=false;P.perm=true;toast('You bled out','#ff8aa0')}}
  // reviving a teammate: stand next to them
  if(!P.dead){
    let best=null;
    for(const id in NET.rp){const r=NET.rp[id];if(r.down&&Math.hypot(r.pos.x-P.pos.x,r.pos.z-P.pos.z)<2.7)best=r}
    if(best){
      NET.revT=(NET.revId===best.id?NET.revT:0)+dt;NET.revId=best.id;
      if(Math.random()<dt*25)emit(best.pos.x+rnd(-.5,.5),.3,best.pos.z+rnd(-.5,.5),0,rnd(.6,1.6),0,.6,.2,.03,.4,1,.7,.8,0,0);
      if(NET.revT>=REVIVE_TIME){NET.revT=0;if(NET.role==='host')toPeer(best.id,'revive',{});else toHost('rv',{to:best.id})}
    }else{NET.revT=0;NET.revId=-1}
  }
  if(DM())dmTick(dt);
  if(NET.role==='host'&&!NET.over&&state==='play'&&NET.mode!=='dm'){
    const alive=(!P.dead&&!P.down?1:0)+Object.values(NET.rp).filter(r=>!r.dead&&!r.down).length;
    if(alive===0){NET.wipeT+=dt;if(NET.wipeT>1.2){NET.over=true;toAll('over',{});state='dead';endWin=false;endTimer=1.6}}else NET.wipeT=0;
  }
}
/* the host aims every enemy at the nearest living player */
function hostTargets(){
  const l=[];if(!P.dead&&!P.down)l.push(P);
  for(const id in NET.rp){const r=NET.rp[id];if(!r.dead&&!r.down)l.push(r)}
  return l;
}
function updateEnemies(dt){
  if(NET.role==='host'&&NET.started){
    const real=P,T=hostTargets();
    try{
      for(let i=enemies.length-1;i>=0;i--){
        const e=enemies[i];let best=real,bd=1e9;
        for(const t of T){const d=(t.pos.x-e.pos.x)**2+(t.pos.z-e.pos.z)**2;if(d<bd){bd=d;best=t}}
        P=best;updateEnemy(e,dt);
      }
    }finally{P=real}
    return;
  }
  for(let i=enemies.length-1;i>=0;i--)updateEnemy(enemies[i],dt);
}
const hitTargets=()=>(NET.role==='host'&&NET.started)?hostTargets():[P];
function maxAlive(){return NET.role==='host'&&NET.started?8+4*(NET.n-1):99}
function scaleQ(q,boss){
  if(NET.role!=='host'||!NET.started)return q;
  const m=NET.mult,out=[];
  if(boss){out.push(...q);const extra=Math.round((m-1)*1.2);for(let i=0;i<extra;i++)out.push({t:'echo'});return out}
  const whole=Math.floor(m);
  for(let k=0;k<whole;k++)out.push(...q);
  const frac=m-whole;for(let i=0;i<Math.round(q.length*frac);i++)out.push(q[i]);
  return out;
}
function lbAfterEnd(){
  if(!NET.started){$('retry').style.display='';$('menu2').textContent='Main menu';return}
  const host=NET.role==='host';
  el.next.style.display=(host&&endWin&&levelIdx<LEVELS.length-1)?'':'none';
  $('retry').style.display=host?'':'none';
  $('retry').textContent=endWin?'Replay level':'Try again';
  $('menu2').textContent='Leave party';
  if(NET.mode==='dm'){const w=NET.winner;const ids=Object.keys(NET.players).map(Number).sort((a,b)=>(NET.score[b]||0)-(NET.score[a]||0));el.endMsg.textContent=(teamOf(w)>=0?'Team '+TEAM[teamOf(w)]+' wins. ':w===NET.me?'You win. ':(NET.players[w]?NET.players[w].name+' wins. ':''))+ids.map(i=>NET.players[i].name+' '+(NET.score[i]||0)).join('  ·  ')+(host?'':'  Waiting for the host…');el.next.style.display='none';$('retry').textContent='Rematch'}
  else if(!host)el.endMsg.textContent=(endWin?'Well fought. ':'')+'Waiting for the host to choose what happens next.';
  else if(!endWin)el.endMsg.textContent='Your party fell in chamber '+Math.min(encIdx+1,ENC.length)+'. Try again together.';
}
/* names and revive rings above teammates */
function drawTeam(g,s){
  if(!NET.started)return;
  g.textAlign='left';g.font=`700 ${Math.round(12*s)}px "Barlow Condensed",Arial,sans-serif`;
  {const ms=Math.round(NET.rtt||0),col=!NET.rtt?'#9aa2bd':ms<90?'#7dffc0':ms<180?'#ffd36b':'#ff8aa0';g.fillStyle=col;g.fillText((NET.rtt?'ping '+ms+' ms':'ping ...')+(NET.relayed?'  RELAYED, expect lag':''),14*s,fxc.height-14*s)}
  g.textAlign='center';g.lineJoin='round';
  for(const id in NET.rp){
    const r=NET.rp[id],p=toScreen(r.pos.x,r.y+2.7,r.pos.z);if(!p)continue;
    g.font=`800 ${Math.round(15*s)}px "Barlow Condensed",Arial,sans-serif`;g.lineWidth=4*s;g.strokeStyle='rgba(0,0,0,.85)';
    g.strokeText(r.name,p.x,p.y-8*s);g.fillStyle=NET.mode==='dm'?'#ff9aa8':r.down?'#ff8aa0':'#bfe6ff';g.fillText(r.name,p.x,p.y-8*s);
    const w=54*s,h=5*s,x=p.x-w/2,y=p.y;
    g.fillStyle='rgba(5,6,12,.78)';g.fillRect(x-1.5*s,y-1.5*s,w+3*s,h+3*s);
    g.fillStyle=NET.mode==='dm'?'#ff6a82':r.down?'#ff5a78':'#7dffc0';g.fillRect(x,y,w*clamp(r.hp/Math.max(1,r.maxHp),0,1),h);
    if(r.down){
      g.font=`800 ${Math.round(17*s)}px "Barlow Condensed",Arial,sans-serif`;
      const t=NET.revId===r.id?'Reviving '+Math.round(clamp(NET.revT/REVIVE_TIME,0,1)*100)+'%':'DOWN '+Math.max(0,Math.ceil(r.downT))+'s';
      g.strokeText(t,p.x,p.y+22*s);g.fillStyle='#ffd36b';g.fillText(t,p.x,p.y+22*s);
    }else if(r.dead){g.font=`700 ${Math.round(13*s)}px "Barlow Condensed",Arial,sans-serif`;g.fillStyle='#8a90a8';g.fillText('out',p.x,p.y+18*s)}
  }
  const cx=fxc.width/2;
  if(enc&&enc.gather>0&&NET.mode!=='dm'){g.font=`900 ${Math.round(24*s)}px "Barlow Condensed",Arial,sans-serif`;g.lineWidth=5*s;g.strokeStyle='rgba(0,0,0,.85)';const tt='Get inside: the doors seal'+(NET.role==='host'?' in '+Math.max(1,Math.ceil(enc.gather)):' soon');g.strokeText(tt,fxc.width/2,fxc.height*.22);g.fillStyle='#ffd36b';g.fillText(tt,fxc.width/2,fxc.height*.22)}
  if(NET.mode==='dm')return;
  if(P.down){
    g.font=`900 ${Math.round(34*s)}px "Barlow Condensed",Arial,sans-serif`;g.lineWidth=6*s;g.strokeStyle='rgba(0,0,0,.85)';
    g.strokeText('YOU ARE DOWN',cx,fxc.height*.3);g.fillStyle='#ff8aa0';g.fillText('YOU ARE DOWN',cx,fxc.height*.3);
    g.font=`700 ${Math.round(20*s)}px "Barlow Condensed",Arial,sans-serif`;const t='A teammate can revive you: '+Math.max(0,Math.ceil(P.downT))+'s';
    g.strokeText(t,cx,fxc.height*.3+30*s);g.fillStyle='#ffd36b';g.fillText(t,cx,fxc.height*.3+30*s);
  }else if(P.dead){
    g.font=`800 ${Math.round(24*s)}px "Barlow Condensed",Arial,sans-serif`;g.lineWidth=5*s;g.strokeStyle='rgba(0,0,0,.85)';
    const t=specTarget()?'Watching '+specTarget().name:'You are out';g.strokeText(t,cx,fxc.height*.3);g.fillStyle='#bfe6ff';g.fillText(t,cx,fxc.height*.3);
  }
  // roster, under the map
  const top=(74+(MM&&!MM.big?150:150)+26)*s;
  g.textAlign='left';g.font=`700 ${Math.round(14*s)}px "Barlow Condensed",Arial,sans-serif`;
  let i=0;
  for(const id in NET.rp){
    const r=NET.rp[id],y=top+i*20*s;i++;
    g.fillStyle='rgba(5,6,12,.7)';g.fillRect(14*s,y-12*s,150*s,16*s);
    g.fillStyle=r.down?'#ff5a78':r.dead?'#555b70':'#7dffc0';g.fillRect(14*s,y-12*s,150*s*clamp(r.hp/Math.max(1,r.maxHp),0,1),16*s);
    g.fillStyle='#fff';g.strokeStyle='rgba(0,0,0,.8)';g.lineWidth=3*s;g.strokeText(r.name,20*s,y);g.fillText(r.name,20*s,y);
  }
  g.textAlign='center';
}

/* =====================================================================
   DEATHMATCH: 2 to 4 players, every player for themselves.
   Built so that reading your opponent beats mashing the Sword button:
   every action costs stamina, missed swings leave you open, a raised
   guard takes most of a hit, and a guard raised at the last moment
   parries and staggers the attacker. Movement is fast and slippery:
   sprint, slide, slide-hop and air-strafe, so swings can be missed.
   ===================================================================== */
const DM=()=>NET.started&&NET.mode==='dm';
const FOES_OFF=[];
const foes=()=>DM()?enemies.concat(Object.values(NET.rp)):enemies;
const PVP_DMG=1.15,SLIDE_T=.62,KILL_TARGET=10,RESPAWN_T=3.4;
const DM_COST={atk:11,atk3:17,kick:13,dash:18,jump:6,jump2:10,pulse:24,slide:12};
/* body types: who is built like a wall, who is built like a knife */
const DM_BODY={
  wanderer:{hp:100,spd:1,sta:100,reg:1,pz:1},
  warden:{hp:124,spd:.95,sta:106,reg:.94,pz:1.35},
  titan:{hp:148,spd:.9,sta:112,reg:.88,pz:1.7},
  shade:{hp:88,spd:1.1,sta:98,reg:1.16,pz:.85},
  seer:{hp:90,spd:1.04,sta:96,reg:1.1,pz:.85},
  phantom:{hp:92,spd:1.08,sta:104,reg:1.1,pz:.92},
};
const bodyOf=f=>DM_BODY[(f.av&&f.av.id)||'wanderer']||DM_BODY.wanderer;
NET.mode='coop';NET.score={};NET.target=KILL_TARGET;NET.feed=[];

function ensureMove(f){
  if(f.slideCD!==undefined&&f.mom!==undefined&&f.staMax!==undefined&&f.slV!==undefined)return;
  const d={slV:{x:0,z:0},slideV0:1,slideRec:0,slideDrag:0,slideJolt:0,slideW:0,slideYaw:0,slideTurn:0,slideRoll:0,slideK:0,slideWallT:0,slideSkidT:0,hop:false,
    mom:{x:0,z:0},slideDir:{x:0,z:1},slideT:0,sliding:false,spr:0,landT:1,slideCD:0,slideHit:null,blocking:false,blockT:0,staMax:100,sta:100,staWait:0,tired:0,whiffT:0,blockCD:0,spawnProt:0,staFlash:0};
  for(const k in d)if(f[k]===undefined)f[k]=d[k];
}
/* ---------------------------------------------------------------------
   THE SLIDE. A skid with real momentum, not a dash:
   - it starts from the speed you were running (a sprint makes a longer skid)
   - ground friction (constant + speed-dependent) bleeds the speed; it ends when you've nearly stopped
   - grip is low: the velocity swings toward the stick at a limited rate and scrubs speed doing it
   - walls scrub and bounce it, jumping out carries the speed (slide-hop)
   - hits are IMPULSES: they add to the slide's velocity, so head-on blows kill the skid, shoves from
     behind speed it up, side blows deflect it and spin the body (see slideImpact)
   --------------------------------------------------------------------- */
const SLIDE_FRIC=10.5,SLIDE_VISC=.95,SLIDE_TURN=3.1,SLIDE_END=.42,SLIDE_MIN=.2,SLIDE_MAX=1.6,SLIDE_REC=.24;
const slideSpeed=f=>f.slV?Math.hypot(f.slV.x,f.slV.z):0;
const slideRatio=f=>f.sliding?clamp(slideSpeed(f)/Math.max(1,f.slideV0),0,1.3):0;
const slideRecMul=f=>f.slideRec>0?1-.42*(f.slideRec/SLIDE_REC):1;
function endSlide(f,carry){
  if(!f.sliding)return;
  f.sliding=false;f.slideRec=SLIDE_REC;
  const sp=slideSpeed(f);
  // whatever cancelled the slide (an attack, a hit) keeps drifting on the leftover speed
  if(carry&&sp>2){f.vel.x+=f.slV.x*.9;f.vel.z+=f.slV.z*.9}
  if(sp>4)dust(f.pos.x,f.pos.z,4,.8);
}
function slidePhysics(f,dt,w){
  const v=f.slV,bs=DM()?bodyOf(f).spd:1,base=f.S.speed*bs;
  let sp=Math.hypot(v.x,v.z),turn=0;
  // steering: low grip, limited turn rate, scrubs speed
  if(sp>.5&&w.m>.2){
    const h=Math.atan2(v.x,v.z),want=Math.atan2(w.x,w.z),dA=angDiff(h,want);
    const rate=SLIDE_TURN*(.55+.45*Math.min(1,sp/(base*1.5)))*w.m;
    turn=clamp(dA,-rate*dt,rate*dt);
    const c=Math.cos(turn),sn=Math.sin(turn),x=v.x,z=v.z;
    v.x=x*c+z*sn;v.z=z*c-x*sn;
    const sc=1-Math.min(.3,Math.abs(turn)*.32);v.x*=sc;v.z*=sc;
  }
  // friction; pulling against the slide bites harder, and a stumble (head-on hit) briefly adds drag
  sp=Math.hypot(v.x,v.z);
  let fr=(SLIDE_FRIC+SLIDE_VISC*sp)*(1+f.slideDrag*1.3);
  if(sp>.5&&w.m>.2&&(w.x*v.x+w.z*v.z)/sp<-.3)fr*=1.45;
  const ns=Math.max(0,sp-fr*dt);
  if(sp>1e-4){const k=ns/sp;v.x*=k;v.z*=k}
  f.slideDrag=Math.max(0,f.slideDrag-dt*4.2);
  // visual state: lean into the turn, jolts and impact spin spring back
  f.slideTurn=damp(f.slideTurn,turn/Math.max(dt,1e-3),10,dt);
  f.slideJolt=Math.max(0,f.slideJolt-dt*3.4);
  f.slideW+=(-f.slideYaw*90-f.slideW*11)*dt;f.slideYaw=clamp(f.slideYaw+f.slideW*dt,-1.5,1.5);
  const sp2=Math.hypot(v.x,v.z);
  if(sp2>.01){f.slideDir.x=v.x/sp2;f.slideDir.z=v.z/sp2}
  // dust + skid sound scale with speed
  f.slideSkidT-=dt;
  if(sp2>4&&f.slideSkidT<=0){
    f.slideSkidT=.05+.06*(1-Math.min(1,sp2/20));
    const ux=v.x/sp2,uz=v.z/sp2;
    dust(f.pos.x-ux*.7,f.pos.z-uz*.7,1+(sp2>12?1:0),.55);
    if(Math.random()<.5)Snd.play('skid',sp2/20);
  }
}
function actFree(f){                                             // no action, or one you can break out of (wind-up / recovery)
  const a=f.act;if(!a)return true;const A=a.A;if(!A)return true;if(A.pulse)return false;
  const u=a.t/a.dur;return u<A.h0||u>=A.h1;
}
function slideCore(f,dt,stunned,w){
  ensureMove(f);
  const grounded=onFloor(f);
  f.slideCD=Math.max(0,f.slideCD-dt);f.slideRec=Math.max(0,f.slideRec-dt);f.slideWallT=Math.max(0,f.slideWallT-dt);
  if(!f.sliding){
    // when not sliding, the impact spin still settles
    f.slideW+=(-f.slideYaw*90-f.slideW*11)*dt;f.slideYaw=clamp(f.slideYaw+f.slideW*dt,-1.5,1.5);
    f.slideTurn=damp(f.slideTurn,0,10,dt);f.slideJolt=Math.max(0,f.slideJolt-dt*3.4);
  }
  if(f.slideQ>0){f.slideQ-=dt;if(grounded){f.slideQ=0;buf.slide=.1}}
  if(buf.slide>0&&!grounded&&!stunned&&!f.sliding){buf.slide=0;f.slideQ=1;f.vy=Math.min(f.vy,-16)}
  if(buf.slide>0){
    buf.slide=0;
    const bs=DM()?bodyOf(f).spd:1,base=f.S.speed*bs,mspd=Math.hypot(f.mom.x,f.mom.z);
    let dx=w.x,dz=w.z,has=w.m>.2;
    if(!has&&mspd>4){dx=f.mom.x/mspd;dz=f.mom.z/mspd;has=true}      // let go of the stick and still slide the way you were running
    if(grounded&&has&&!stunned&&!f.sliding&&f.dashT<=0&&!f.blocking&&(actFree(f)||(f.act&&f.act.A&&!f.act.A.pulse))&&f.slideCD<=0&&(!DM()||dmAfford(f,'slide'))){
      const along=Math.max(0,f.mom.x*dx+f.mom.z*dz);
      const v0=Math.min(base*2.5,Math.max(base*2.05,along*1.3+base*.6));   // a sprint carries into a longer skid
      if(f.act)endAct(f);
      f.sliding=true;f.slideT=0;f.slideCD=DM()?0:.5;f.slideHit=new Set();
      f.slideDir.x=dx;f.slideDir.z=dz;f.slV.x=dx*v0;f.slV.z=dz*v0;f.slideV0=v0;
      f.slideTurn=0;f.slideJolt=0;f.slideDrag=0;f.slideSkidT=0;f.slideRec=0;
      f.yawT=Math.atan2(dx,dz);
      if(DM()){f.sta=Math.max(0,f.sta-DM_COST.slide);f.staWait=.6}
      f.iframes=Math.max(f.iframes,.14);Snd.play('dash');dust(f.pos.x,f.pos.z,10,1.2);if(save.shake)fovKick=Math.max(fovKick,2.5);
      if(!DM()&&enc)tipOnce(256,'Slide while fast to slip under amber strikes. Red strikes need a jump or dash.');
    }
  }
  if(f.sliding){
    f.slideT+=dt;
    if(f.act||f.dashT>0||stunned)endSlide(f,true);
    else{
      slidePhysics(f,dt,w);
      if(Math.random()<dt*22)dust(f.pos.x,f.pos.z,2,.7);
      if(f===P&&save.shake)fovKick=Math.max(fovKick,4*slideRatio(f));
      const sp=slideSpeed(f),base=f.S.speed*(DM()?bodyOf(f).spd:1);
      if((f.slideT>=SLIDE_MIN&&sp<base*SLIDE_END)||f.slideT>SLIDE_MAX)endSlide(f,false);
      else if(!DM()){
        // plow through Echoes: damage and knockback scale with speed, and the heavier they are the more it costs you
        const ux=f.slV.x/(sp||1),uz=f.slV.z/(sp||1);
        for(const e of enemies){
          if(e.state!=='live'||f.slideHit.has(e))continue;
          const dx=e.pos.x-f.pos.x,dz=e.pos.z-f.pos.z,es=e.scale||1,rr=1.05+.6*es;
          if(dx*dx+dz*dz<rr*rr&&Math.abs(e.y-f.y)<1.6&&dx*ux+dz*uz>-.2){
            const mass=e.cfg&&e.cfg.boss?3:Math.pow(es,1.5);
            f.slideHit.add(e);
            damageEnemy(e,9*(f.S.dmg||1)*(.55+.45*clamp(sp/(base*2),0,1)),{dx:ux,dz:uz,stun:1.1,kb:(7+sp*.22)/mass,heavy:false});
            // momentum transfer: you slow down, and get deflected off whatever you hit
            const dl=Math.hypot(dx,dz)||1,nx=-dx/dl,nz=-dz/dl,nd=nx*ux+nz*uz;
            const lx=nx-ux*nd,lz=nz-uz*nd,sc=1-clamp(.12+.12*mass,.12,.5);
            f.slV.x=f.slV.x*sc+lx*sp*.2*Math.min(1.5,mass);f.slV.z=f.slV.z*sc+lz*sp*.2*Math.min(1.5,mass);
            f.slideJolt=Math.max(f.slideJolt,.4+.15*Math.min(2,mass));
            f.slideW+=(ux*dz-uz*dx>0?1:-1)*-1.6*Math.min(1.5,mass);
          }
        }
      }
    }
  }
}
/* an incoming hit while sliding is an impulse on the slide's velocity. Relative to the way you're sliding:
   head-on  -> the skid collapses (and you stumble, extra drag)
   behind   -> you're shoved along, faster
   sideways -> the path bends and the body spins around */
function slideImpact(f,src,kb,dmg){
  if(!f.sliding||!f.slV)return;
  const v=f.slV,sp0=Math.hypot(v.x,v.z),ux=sp0>.1?v.x/sp0:Math.sin(f.yaw),uz=sp0>.1?v.z/sp0:Math.cos(f.yaw);
  const sx=(src&&src.x!==undefined)?src.x:f.pos.x+Math.sin(f.yaw),sz=(src&&src.z!==undefined)?src.z:f.pos.z+Math.cos(f.yaw);
  let dx=f.pos.x-sx,dz=f.pos.z-sz;const dl=Math.hypot(dx,dz)||1;dx/=dl;dz/=dl;
  const J=(kb||6)*.8*(1+Math.min(.5,(dmg||0)/60));
  const along=dx*ux+dz*uz,side=ux*dz-uz*dx;                     // along<0: head-on; side: which flank got hit
  v.x+=dx*J;v.z+=dz*J;
  const base=f.S.speed*(DM()?bodyOf(f).spd:1),cap=base*3,sp1=Math.hypot(v.x,v.z);
  if(sp1>cap){v.x*=cap/sp1;v.z*=cap/sp1}
  f.slideW+=clamp(-side*J*.55,-6,6);
  f.slideJolt=Math.min(1,Math.max(f.slideJolt,.45+.5*clamp(J/12,0,1)));
  if(along<-.3)f.slideDrag=Math.max(f.slideDrag,1.1*-along);
  f.flash=Math.max(f.flash||0,.7);
  sparks(_v.set(f.pos.x,.2,f.pos.z),-dx,-dz,8,0xffc27a,6);
  shake=Math.min(1,shake+.12);
}
/* a blow that lands on a standing/running player: white flash, flinch pose, torso recoil and a short shove.
   Nothing here removes control: no stun, no frozen frames, dash/jump/attack all still work instantly. */
function hitReact(f,src,kb,dmg){
  if(f.wrathT>0){f.flash=Math.max(f.flash||0,.4);return}                  // Wrath: nothing makes you flinch
  const heavy=clamp((dmg||0)/(f.maxHp||100)*4+(kb||0)/16,.35,1);
  f.flash=Math.max(f.flash||0,.55+.35*heavy);
  f.hurtK=Math.max(f.hurtK||0,.55+.45*heavy);
  const sx=(src&&src.x!==undefined)?src.x:f.pos.x+Math.sin(f.yaw),sz=(src&&src.z!==undefined)?src.z:f.pos.z+Math.cos(f.yaw);
  let dx=f.pos.x-sx,dz=f.pos.z-sz;const dl=Math.hypot(dx,dz);
  if(dl>.05){dx/=dl;dz/=dl}else{dx=-Math.sin(f.yaw);dz=-Math.cos(f.yaw)}
  // recoil direction relative to where we face: hit from the front rocks us back, from behind pitches us forward
  f.hurtDir=clamp(-(dx*Math.sin(f.yaw)+dz*Math.cos(f.yaw))*1.0,-1,1);
  if(f.dashT>0||DM())return;                                           // a dash can't be shoved; deathmatch balance is untouched
  const mid=f.act&&f.act.A&&f.act.t/f.act.dur>=f.act.A.h0&&f.act.t/f.act.dur<=f.act.A.h1;   // don't knock the sword out of the swing
  const J=clamp((kb||6)*1.15,3,15)*(mid?.45:1)*.65;
  f.vel.x+=dx*J;f.vel.z+=dz*J;
}
function slideWall(f,px,pz,ix,iz){
  const ax=f.pos.x-px,az=f.pos.z-pz,il=Math.hypot(ix,iz);
  if(il<1e-4)return;
  const bx=ix-ax,bz=iz-az,bl=Math.hypot(bx,bz);
  if(bl<il*.25||bl<.012)return;
  const nx=-bx/bl,nz=-bz/bl,vn=f.slV.x*nx+f.slV.z*nz;            // wall normal, and how fast we hit it
  if(vn>=0)return;
  f.slV.x-=(1+.18)*vn*nx;f.slV.z-=(1+.18)*vn*nz;                  // slight bounce
  f.slV.x*=.9;f.slV.z*=.9;                                       // and the wall scrubs the rest
  const hit=-vn;
  if(hit>6&&f.slideWallT<=0){
    f.slideWallT=.25;f.slideJolt=Math.max(f.slideJolt,clamp(hit/18,.3,.9));
    const side=f.slV.x*nz-f.slV.z*nx;f.slideW+=clamp(side*.12,-2.5,2.5);
    sparks(_v.set(f.pos.x-nx*.45,.4,f.pos.z-nz*.45),nx,nz,6,0xffc27a,5);
    dust(f.pos.x,f.pos.z,3,.7);Snd.play('scrape');shake=Math.min(1,shake+clamp(hit/60,.05,.25));
  }
}
function dmInit(){
  const f=P,b=bodyOf(f);
  f.S.maxHp=Math.round((f.S.maxHp||100)*b.hp/100);f.maxHp=f.S.maxHp;f.hp=f.maxHp;
  Object.assign(f,{staMax:b.sta,sta:b.sta,staWait:0,tired:0,whiffT:0,blockCD:0,blocking:false,blockT:0,sliding:false,slideT:0,slideDir:{x:0,z:1},slV:{x:0,z:0},slideV0:1,slideRec:0,slideDrag:0,slideJolt:0,slideW:0,slideYaw:0,slideTurn:0,hop:false,spr:0,landed:false,
    respT:0,spawnProt:0,lastAtk:-1,lastAtkT:-99,mom:{x:0,z:0},landT:1,staFlash:0});
  if(!f.guardMesh)f.guardMesh=makeGuard(f);
}
function makeGuard(f){
  const g=new THREE.Group();
  const disc=new THREE.Mesh(new THREE.CircleGeometry(.85,24),new THREE.MeshBasicMaterial({color:new THREE.Color(.35,.8,1.6),transparent:true,opacity:.28,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
  const ring=new THREE.Mesh(new THREE.RingGeometry(.78,.9,28),new THREE.MeshBasicMaterial({color:new THREE.Color(.6,1.2,2),transparent:true,opacity:.8,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
  g.add(disc);g.add(ring);g.position.set(0,1.25,.95);g.visible=false;f.rig.root.add(g);return g;
}
function dmAfford(f,k){
  if(!DM())return true;
  if(f.tired>0)return k==='jump'||k==='jump2';
  if((k==='atk'||k==='atk3'||k==='kick'||k==='pulse')&&f.whiffT>0)return false;
  return f.sta>=DM_COST[k];
}
function dmSpend(k){
  if(!DM())return;
  const f=P;f.sta=Math.max(0,f.sta-DM_COST[k]);f.staWait=.65;
  if(f.sta<=0){f.tired=1.05;f.staFlash=1;floater(f.pos.x,2.4,f.pos.z,'Exhausted','#ff8aa0',1.1)}
}
function dmSpeed(f){
  const b=bodyOf(f);
  let m=1.2*b.spd;
  if(f.blocking)m*=.5;
  else if(f.tired>0)m*=.78;
  else if(f.spr>.45)m*=1.2;
  return m;
}
function dmTakeoff(f){
  ensureMove(f);
  if(!DM()&&!f.sliding)return;
  const sprinting=f.spr>.45||f.sliding;
  if(f.sliding){f.mom.x=f.slV.x*1.12;f.mom.z=f.slV.z*1.12;f.hop=true;endSlide(f,false);f.slideRec=0;f.staFlash=0}
  else if(sprinting){const k=f.landT<.14?1.16:1.1;f.mom.x*=k;f.mom.z*=k}
  const cap=f.S.speed*bodyOf(f).spd*2.5,l=Math.hypot(f.mom.x,f.mom.z);
  if(l>cap){f.mom.x*=cap/l;f.mom.z*=cap/l}
}
function dmMove(f,mx,mz,w,dt){
  ensureMove(f);
  if(f.sliding){
    // velocity comes from the slide physics; the body faces where it is going unless a hit is shoving it backwards
    const sp=slideSpeed(f);
    if(sp>1.5){const fx=Math.sin(f.yaw),fz=Math.cos(f.yaw);if((f.slV.x*fx+f.slV.z*fz)/sp>-.35)f.yawT=Math.atan2(f.slV.x,f.slV.z)}
    f.mom.x=f.slV.x;f.mom.z=f.slV.z;
    return [f.slV.x,f.slV.z];
  }
  // vy>0 counts as airborne: a jump sets vy before height changes, so without it the takeoff frame is
  // treated as grounded and wipes the momentum dmTakeoff just stored (slide-hop / sprint-jump boost)
  const air=f.y>.05||f.vy>0;
  if(!air)f.hop=false;
  if(!DM()&&!(air&&f.hop)){f.mom.x=mx;f.mom.z=mz;return [mx,mz]}       // (slide-hops keep their speed in the air in every mode)
  if(air){
    const rate=w.m>.1?2.4:1.1;
    f.mom.x+=(mx-f.mom.x)*Math.min(1,dt*rate);f.mom.z+=(mz-f.mom.z)*Math.min(1,dt*rate);
    return [f.mom.x,f.mom.z];
  }
  f.mom.x=mx;f.mom.z=mz;
  return [mx,mz];
}
function dmUpdate(f,dt,stunned,w){
  f.sinceHit=(f.sinceHit||0)+dt;
  if(f.sinceHit>5&&f.hp<f.maxHp&&!f.dead)f.hp=Math.min(f.maxHp,f.hp+16*dt);          // health comes back after a few quiet seconds
  f.landT+=dt;f.staFlash=Math.max(0,f.staFlash-dt*2.2);
  f.tired=Math.max(0,f.tired-dt);f.whiffT=Math.max(0,f.whiffT-dt);f.blockCD=Math.max(0,f.blockCD-dt);f.spawnProt=Math.max(0,f.spawnProt-dt);
  f.staWait=Math.max(0,f.staWait-dt);
  if(f.staWait<=0&&!f.blocking&&f.tired<=0){const b=bodyOf(f);f.sta=Math.min(f.staMax,f.sta+26*b.reg*(f.act?.45:1)*(f.sliding?.3:1)*dt)}
  else if(f.tired>0){f.sta=Math.min(f.staMax,f.sta+9*dt)}
  // sprint builds while you run in the open
  const grounded=onFloor(f);
  if(w.m>.5&&!f.act&&grounded&&!f.blocking&&!stunned)f.spr+=dt;else if(w.m<.2||f.act||f.blocking)f.spr=0;
  // the buffered actions only fire if you can pay for them
  if(buf.atk>0&&!dmAfford(f,'atk')){buf.atk=0;f.staFlash=1}
  if(buf.dash>0&&!dmAfford(f,'dash')){buf.dash=0;f.staFlash=1}
  if(buf.pulse>0&&!dmAfford(f,'pulse')){buf.pulse=0;f.staFlash=1}
  if(buf.jump>0&&!dmAfford(f,(f.y<=.02||f.coyote>0)?'jump':'jump2')){buf.jump=0;f.staFlash=1}
}
function dmPose(f){
  const r=f.rig;if(!r)return;
  if(f.guardMesh)f.guardMesh.visible=!!f.blocking||!!f.bl;
}

/* ---- landing a hit on somebody: we only say what we did, they decide what it meant ---- */
function pvpHit(e,dmg,o){
  if(e.state!=='live'||(teamOf(NET.me)>=0&&teamOf(NET.me)===teamOf(e.id)))return false;
  const hx=e.pos.x,hy=e.y+1.25,hz=e.pos.z;
  sparks(_v.set(hx,hy,hz),o.dx,o.dz,10,0xff8a9a,8);Snd.play('hit',!!o.heavy);addHitMarker(e,false);
  P.landed=true;
  const d=Math.round(dmg*PVP_DMG*10)/10;
  const msg={d,dx:o.dx,dz:o.dz,kb:o.kb||5,hv:!!o.heavy,st:o.stun||.3,la:!!o.launch,lo:!!(P.act&&P.act.A&&P.act.A.key==='kick'),sx:r2(P.pos.x),sz:r2(P.pos.z)};
  if(NET.role==='host'){if(e.id===0)pvpReceive(Object.assign({f:0},msg));else toPeer(e.id,'pvp',Object.assign({f:0},msg,{}))}
  else toHost('pvpr',Object.assign({to:e.id},msg));
  return true;
}
NH.pvpr=(d,from)=>{
  if(NET.role!=='host')return;
  const m=Object.assign({},d,{f:from});delete m.to;
  if(d.to===0)pvpReceive(m);else toPeer(d.to,'pvp',m);
};
NH.pvp=d=>{if(DM())pvpReceive(d)};
function pvpReply(to,r){
  const m={r,x:r2(P.pos.x),z:r2(P.pos.z),f:NET.me};
  if(to===NET.me)return;
  if(NET.role==='host')toPeer(to,'pvpres',m);else toHost('pvpres',Object.assign(m,{to}));
}
NH.pvpres=(d,from)=>{
  if(d.to!==undefined&&NET.role==='host'&&d.to!==0){toPeer(d.to,'pvpres',{r:d.r,x:d.x,z:d.z,f:from});return}
  const f=P;
  if(d.r==='miss'){floater(d.x,2.4,d.z,'Dodged','#bfe6ff',1.1)}
};
function pvpReceive(d){
  const f=P;
  if(f.dead||NET.over)return;
  if(NET.paused||NET.choosing){pvpReply(d.f,'miss');return}
  if(f.spawnProt>0||f.iframes>0||(f.sliding&&!d.lo&&slideRatio(f)>.38)){pvpReply(d.f,'miss');return}
  const b=bodyOf(f);
  f.lastAtk=d.f;f.lastAtkT=simT;
  let dmg=d.d,kb=(d.kb||5)/b.pz;
  pvpReply(d.f,'hit');
  hurtPlayer(dmg,{x:d.sx,z:d.sz},kb);
}
function dmDie(){
  const f=P;
  f.dead=true;f.dashing=false;f.blocking=false;f.sliding=false;if(f.guardMesh)f.guardMesh.visible=false;if(f.act)endAct(f);startAct(f,'dead',.7,null,.05);
  burst(_v.set(f.pos.x,1.2,f.pos.z),44,0xff8a9a,7,.6,.9);slowT=.35;f.respT=RESPAWN_T;
  const killer=(simT-f.lastAtkT<8)?f.lastAtk:-1;
  if(NET.role==='host')dmScore(killer,NET.me);else toHost('dmk',{k:killer});
}
NH.dmk=(d,from)=>{if(NET.role==='host')dmScore(d.k,from)};
function dmScore(k,v){
  if(NET.over)return;
  if(k>=0&&k!==v&&NET.players[k])NET.score[k]=(NET.score[k]||0)+1;
  const msg={s:NET.score,f:[k,v]};
  toAll('score',msg);NH.score(msg);
  const t=teamOf(k),total=t<0?NET.score[k]||0:Object.keys(NET.players).reduce((s,i)=>s+(teamOf(i)===t?NET.score[i]||0:0),0);
  if(k>=0&&total>=NET.target){NET.over=true;toAll('mend',{w:k});NH.mend({w:k})}
}
const pname=id=>id===NET.me?'You':(NET.players[id]?NET.players[id].name:'Someone');
NH.score=d=>{
  NET.score=d.s;
  const k=d.f[0],v=d.f[1];
  NET.feed.unshift({t:simT,txt:(k>=0&&k!==v?pname(k)+'  ▸  ':'')+pname(v)+(k>=0&&k!==v?'':' fell')});
  NET.feed.length=Math.min(NET.feed.length,4);
  if(k===NET.me&&v!==NET.me){toast('Kill','#7dffc0');Snd.play('perfect');earnCoins(6,P.pos.x,P.pos.z);const vp=NET.rp[v];if(vp)addHitMarker(vp,true)}
};
NH.mend=d=>{
  NET.over=true;NET.winner=d.w;
  if(d.w===NET.me){endWin=true;endTimer=2.2}else{state='dead';endWin=false;endTimer=1.8}
};
function dmSpawnPoint(avoid){
  let best=null,bd=-1;
  const others=Object.values(NET.rp).filter(r=>!r.dead);
  for(let t=0;t<60;t++){
    const r=rooms[(Math.random()*rooms.length)|0];
    const p=rp(r,rnd(-.25,.25),rnd(-.25,.25));
    if(roomAtPos(p.x,p.z)!==r||!clear3(gxOf(p.x),gyOf(p.z)))continue;
    let d=1e9;for(const o of others)d=Math.min(d,Math.hypot(o.pos.x-p.x,o.pos.z-p.z));
    d+=rnd(0,14);
    if(d>bd){bd=d;best=p}
  }
  return best||{x:0,z:6};
}
function dmRespawn(){
  const f=P,p=dmSpawnPoint();
  f.pos.x=p.x;f.pos.z=p.z;f.y=0;f.vy=0;f.vel.set(0,0,0);f.dead=false;f.fall=0;if(f.act)endAct(f);
  f.hp=f.maxHp;f.sta=f.staMax;f.tired=0;f.whiffT=0;f.spawnProt=2.2;f.iframes=2.2;f.stun=0;f.mom.x=f.mom.z=0;
  camSnap();
  ringFx(f.pos.x,f.pos.z,.3,3.5,.5,0x8fd3ff,1);burst(_v.set(f.pos.x,1.2,f.pos.z),24,0x8fd3ff,5,.5,.8);
}
function dmPrepWorld(){
  for(const r of rooms){
    r.fights=false;r.locked=false;r.state='cleared';r.cleared=true;
    for(const it of r.items){
      if(it.kind==='heal'||it.kind==='med'){it.unsealed=true;it.rt=0}
      else{it.taken=true;it.orb.visible=false;it.bub.visible=false;worldGroup.remove(it.orb);worldGroup.remove(it.bub)}
    }
    r.hasRelic=false;
  }
  sealRoom(rooms[LAY.B],false,false,true);
  for(const r of rooms)for(const d of r.doors){d.target=0;d.a=0;if(!(d.secret&&!d.secret.opened))setDyn(d.cells,0)}
  document.body.classList.add('dm');
}
function dmTick(dt){
  // heal pads come back
  for(const r of rooms)for(const it of r.items)if((it.kind==='heal'||it.kind==='med')&&it.taken){
    it.rt=(it.rt||0)+dt;
    if(it.rt>24){it.taken=false;it.rt=0;it.unsealed=true;worldGroup.add(it.orb);worldGroup.add(it.bub);it.orb.visible=true;it.bub.visible=true;ringFx(it.x,it.z,.3,2,.4,0x7dffc0,.8)}
  }
  if(P.dead&&!NET.over){P.respT-=dt;if(P.respT<=0)dmRespawn()}
  NET.feed=NET.feed.filter(x=>simT-x.t<7);
}
function drawDM(g,s){
  if(!DM())return;
  const W=fxc.width,Hh=fxc.height;
  g.textAlign='center';g.lineJoin='round';
  // stamina
  const bw=Math.min(300*s,W*.34),bh=9*s,bx=W/2-bw/2,by=Hh-(84*s);
  const f=P;
  g.fillStyle='rgba(5,6,12,.7)';g.fillRect(bx-2*s,by-2*s,bw+4*s,bh+4*s);
  const pct=clamp(f.sta/Math.max(1,f.staMax),0,1);
  g.fillStyle=f.tired>0||f.staFlash>0?'#ff5a78':'#ffd36b';g.fillRect(bx,by,bw*pct,bh);
  g.font=`700 ${Math.round(11*s)}px "Barlow Condensed",Arial,sans-serif`;g.fillStyle='rgba(255,255,255,.7)';g.fillText(f.tired>0?'EXHAUSTED':'STAMINA',W/2,by-5*s);
  // scoreboard
  const ids=Object.keys(NET.players).map(Number).sort((a,b)=>(NET.score[b]||0)-(NET.score[a]||0));
  let x=W/2-ids.length*62*s,y=62*s;
  g.font=`800 ${Math.round(15*s)}px "Barlow Condensed",Arial,sans-serif`;
  ids.forEach((id,i)=>{
    const cx=W/2+(i-(ids.length-1)/2)*124*s;
    g.fillStyle=id===NET.me?'rgba(255,211,107,.18)':'rgba(5,6,12,.55)';g.fillRect(cx-58*s,y-14*s,116*s,20*s);
    g.lineWidth=3*s;g.strokeStyle='rgba(0,0,0,.8)';
    const nm=(NET.players[id].name||'?').slice(0,9)+'  '+(NET.score[id]||0);
    g.strokeText(nm,cx,y);g.fillStyle=id===NET.me?'#ffe39a':'#e6ebff';g.fillText(nm,cx,y);
  });
  g.font=`600 ${Math.round(11*s)}px "Barlow Condensed",Arial,sans-serif`;g.fillStyle='rgba(200,208,235,.7)';g.fillText('first to '+NET.target,W/2,y+16*s);
  // kill feed
  g.textAlign='right';g.font=`700 ${Math.round(15*s)}px "Barlow Condensed",Arial,sans-serif`;
  NET.feed.forEach((e,i)=>{g.strokeStyle='rgba(0,0,0,.85)';g.lineWidth=3*s;g.strokeText(e.txt,W-16*s,(96+i*20)*s);g.fillStyle='#ffd0d8';g.fillText(e.txt,W-16*s,(96+i*20)*s)});
  g.textAlign='center';
  if(f.dead&&!NET.over){
    g.font=`900 ${Math.round(34*s)}px "Barlow Condensed",Arial,sans-serif`;g.lineWidth=6*s;g.strokeStyle='rgba(0,0,0,.85)';
    g.strokeText('Respawning in '+Math.max(0,Math.ceil(f.respT)),W/2,Hh*.32);g.fillStyle='#ff8aa0';g.fillText('Respawning in '+Math.max(0,Math.ceil(f.respT)),W/2,Hh*.32);
  }
}

function clampEnemy(e){resolveGrid(e.pos,.55)}
function loadLevel(i){
  levelIdx=i;LV=LEVELS[i];
  Object.assign(STY.echo,ECHO_BASE,LV.echo||{},ECHO_ARMS[i]);
  if(LV.boss.style==='bossMirror')STY.bossMirror=mirrorOf(STY[P.av.style]);
  buildWorld(i);
  ENC=rooms.filter(r=>r.role==='combat').map(r=>r.encDef);
  ENC.push({name:LV.boss.name,spawn:['boss'],boss:true});
  applyTheme(THEMES[LV.theme]);
  sealRoom(rooms[LAY.B],true,true,true);
  applyTheme(THEMES[LV.theme]);hemiBase=hemi.intensity;
}

/* ---- the hero ---- */
let P=null;
function equipSword(){return SWORDS[swIdx]||SWORDS[0]}
function recalcStats(){
  const av=P.av,sw=equipSword();
  const s={maxHp:av.hp,speed:av.speed,
    dmg:(av.dmg||1)*(sw.swordDmg||1),
    atk:(av.atk||1)*(sw.swordAtk||1),
    dashCD:av.dashCD,pulseCD:av.pulseCD,pulseDmg:av.pulseDmg,pulseR:av.pulseR,
    armor:av.armor,crit:(av.crit||0)+(sw.swordCrit||0),kbRes:av.kbRes,
    reachMul:sw.swordReach||1,leech:0,dodgeHeal:0,momentum:0,finisher:1};
  for(const id of boons)BOONS[id].apply(s);
  P.S=s;P.maxHp=s.maxHp;P.hp=Math.min(P.hp,s.maxHp);
}
function buildPlayer(idx){
  const av=AV[idx],sw=equipSword(),old=P;
  const pos=old?old.pos.clone():new V3(0,0,6),yaw=old?old.yaw:0;
  if(old)destroyFighter(old);
  P=makeFighter(av.style,Object.assign({blade:sw.blade,bladeEm:sw.bladeEm,sword:sw.sword,shape:sw.shape},outfitOver(idx)));
  drawHero(P,av.id);addHands(P);
  Object.assign(P,{av,sw,dashT:0,dashCD:0,iframes:0,stun:0,pulseCD:0,stage:0,comboWin:0,jumps:0,coyote:0,
    dashDir:new V3(0,0,1),target:null,dead:false,wasAir:false,wasAirPrev:false,trailCol:sw.glow||STY[av.style].glow,hist:[],timeWarp:0});
  P.hp=av.hp;
  P.pos.copy(pos);P.yaw=P.yawT=yaw;
  recalcStats();P.hp=P.maxHp;
}

/* RUN: movement speed used to scale with how far the stick was pushed, so you had to hold it at the very edge to run.
   With Run on, ANY push is full speed, and letting go of the stick keeps you running the same way (relative to the
   camera) until you tap Run again. (No hands-free running inside a Trapdoor Hall, where you need to stop.) */
let runOn=false;const runLast={sx:0,sy:1};
function setRun(v){runOn=!!v;runRef=null;if(!runOn){runHist.length=0;runLast.wx=undefined}const b=document.getElementById('bRun');if(b){b.classList.toggle('on',runOn);b.setAttribute('aria-pressed',runOn?'true':'false')}}
function toggleRun(){setRun(!runOn);if(runOn&&runLast.wx===undefined){runLast.wx=Math.sin(camYaw);runLast.wz=Math.cos(camYaw)}if(typeof toast==='function')toast(runOn?'Run on':'Run off',runOn?'#8fd3ff':'#bbb')}
const runHist=[];                       // recent stick headings (world space), so a sloppy thumb-lift can't change the run direction
let runRef=null,runRefT=0;               // world heading (radians) that auto-run is going along
function wishVec(){
  if(runOn&&(state!=='play'||(P&&P.dead)))setRun(false);
  const ix=clamp(joy.x+pad.x+(keys.right?1:0)-(keys.left?1:0),-1,1),iy=clamp(joy.y+pad.y+(keys.down?1:0)-(keys.up?1:0),-1,1);
  const l=Math.hypot(ix,iy);
  const handsFree=runOn&&!(curRoom&&curRoom.mission==='trapdoor');
  const now=performance.now();
  if(l<.1&&!handsFree){W.x=0;W.z=0;W.m=0;W.sx=0;W.sy=0;runHist.length=0}
  else{
    const sy=Math.sin(camYaw),cy=Math.cos(camYaw);
    let lx,ly,m;
    if(l<.1){
      // stick released while running: keep going the way you were heading, in WORLD space
      let h=null;for(let i=runHist.length-1;i>=0;i--){if(now-runHist[i].t>=140){h=runHist[i];break}}
      if(!h&&runHist.length)h=runHist[0];
      if(h){runLast.wx=h.wx;runLast.wz=h.wz}
      if(runLast.wx===undefined){runLast.wx=Math.sin(camYaw);runLast.wz=Math.cos(camYaw)}
      W.x=runLast.wx;W.z=runLast.wz;W.m=1;
      W.sx=-(W.x*cy-W.z*sy);W.sy=W.x*sy+W.z*cy;
      runRef=Math.atan2(W.x,W.z);runRefT=now;
    }else{
      lx=ix/l;ly=-iy/l;
      let wx=ly*sy-lx*cy,wz=ly*cy+lx*sy;
      if(runOn&&l>=.55){
        // swipe the stick somewhere else (sideways-back, backwards, the other way) and auto-run lets go;
        // a slow steer is fine, the reference heading follows it
        const ang=Math.atan2(wx,wz);
        if(runRef===null){runRef=ang;runRefT=now}
        const d=angDiff(runRef,ang);
        if(Math.abs(d)>.95){setRun(false);joyS.latched=true}
        else{runRef+=d*Math.min(1,(now-runRefT)/1000*5);runRefT=now}
      }
      m=runOn?1:Math.min(1,l);
      W.x=wx;W.z=wz;W.m=m;W.sx=lx;W.sy=ly;
      if(runOn){runLast.sx=lx;runLast.sy=ly;runLast.wx=wx;runLast.wz=wz;runHist.push({t:now,wx,wz});while(runHist.length>40||(runHist.length&&now-runHist[0].t>600))runHist.shift()}
    }
  }
  return W;
}
let lockE=null,lockT=0,padAtk=false;
function validLock(){return lockE&&lockE.state==='live'&&lockT>0&&!P.dead}
function bestTarget(ax,az,maxD){
  if(validLock()&&Math.hypot(lockE.pos.x-P.pos.x,lockE.pos.z-P.pos.z)<maxD*1.5)return lockE;      // a tapped enemy stays your target
  let best=null,bs=1e9;
  for(const e of foes()){
    if(e.state!=='live')continue;
    const dx=e.pos.x-P.pos.x,dz=e.pos.z-P.pos.z,d=Math.hypot(dx,dz);
    if(d>maxD)continue;
    const dot=(dx*ax+dz*az)/(d||1);
    if(dot<.15&&d>2.6)continue;
    const sc=d*(1.5-dot);
    if(sc<bs){bs=sc;best=e}
  }
  return best;
}
let _hapT=0;
function haptic(p){                                   // short tactile ticks on impact; skipped where the phone or browser has no vibration
  if(save.haptics===false||!navigator.vibrate)return;
  const n=performance.now();if(n-_hapT<45)return;_hapT=n;
  try{navigator.vibrate(p)}catch(_){}
}
function playerAttack(k){
  const base=ATK[k],f=P,w=wishVec();
  const rm=f.S.reachMul||1;
  const A=Object.assign({},base,{reach:(base.reach||3)*rm,arc:(base.arc||2)*Math.min(1.15,rm)});
  let ax=Math.sin(camYaw),az=Math.cos(camYaw);              // attack where you are looking
  f.aimT=.8;
  let t=null;
  {const lv=save.aim??1;if(lv){t=bestTarget(ax,az,(lv>1?8:4.5)*rm);
    if(t&&((t.pos.x-f.pos.x)*ax+(t.pos.z-f.pos.z)*az)<(lv>1?.6:.9)*Math.hypot(t.pos.x-f.pos.x,t.pos.z-f.pos.z))t=null}}
  if(t&&((t.pos.x-f.pos.x)*ax+(t.pos.z-f.pos.z)*az)<.9*Math.hypot(t.pos.x-f.pos.x,t.pos.z-f.pos.z))t=null;   // a light nudge only, onto a foe almost dead ahead
  if(t){ax=t.pos.x-f.pos.x;az=t.pos.z-f.pos.z;const l=Math.hypot(ax,az)||1;ax/=l;az/=l}
  f.yaw=f.yawT=Math.atan2(ax,az);
  const kind=f.sw&&f.sw.kind;
  if(kind==='bow'&&k!=='kick'){fireBow();return}                 // the bow fires from bowTick, along the crosshair
  if(kind==='spear'&&k!=='kick'){A.pose='thrust';A.arc*=.4}
  if(kind==='hammer'&&k!=='kick'){A.arc*=1.25;A.kb*=1.8;A.stun*=1.5;A.heavy=true}
  startAct(f,A.pose,A.dur*f.S.atk,A,.05);
  f.trail.setColor(A.heavy?0xffe39a:f.trailCol);
  Snd.play('swing',!!A.heavy);
  dmSpend(k==='kick'?'kick':k==='p3'?'atk3':'atk');
}
function startDash(){
  const f=P,w=wishVec();
  if(f.act)endAct(f);
  if(w.m>.1)f.dashDir.set(w.x,0,w.z);else f.dashDir.set(Math.sin(f.yaw),0,Math.cos(f.yaw));
  f.yaw=f.yawT=Math.atan2(f.dashDir.x,f.dashDir.z);
  f.dashT=DASH_T;f.dashCD=f.S.dashCD*(DM()?.62:1);f.iframes=Math.max(f.iframes,DASH_T+.07);f.dashing=true;
  fovKick=5;Snd.play('dash');dust(f.pos.x,f.pos.z,8,1);dmSpend('dash');
}
const afterimages=[];
function doPulseStart(){
  const f=P,ab=(f.av&&f.av.ability)||'pulse';
  dmSpend('pulse');
  if(f.act)endAct(f);
  if(ab==='swapclone'){doSwapClone();return}
  f.pulseCD=f.S.pulseCD;
  if(ab==='chain'){doChainHook();return}
  if(ab==='shadow'){doShadowStrike();return}
  if(ab==='wrath'){doWrath();return}
  if(ab==='afterimage'){doAfterimage();return}
  f.iframes=Math.max(f.iframes,.6);
  startAct(f,'pulse',ATK.pulse.dur,ATK.pulse,.05);
}
function pulseBlast(){
  const f=P,S=f.S,R=S.pulseR,col=f.trailCol;
  hitSecrets(f.pos.x,f.pos.z,R);
  ringFx(f.pos.x,f.pos.z,.5,R+.5,.55,col,1);ringFx(f.pos.x,f.pos.z,.3,R*.72,.4,0xffffff,.8,.12);
  burst(_v.set(f.pos.x,1,f.pos.z),70,col,13,.7,.8,.5);
  lightFlash(f.pos.x,2,f.pos.z,col,160);
  shake=Math.min(1,shake+.7);flashA=.55;fovKick=-4;Snd.play('pulse');
  for(const e of foes()){
    if(e.state!=='live')continue;
    const dx=e.pos.x-f.pos.x,dz=e.pos.z-f.pos.z,d=Math.hypot(dx,dz);
    if(d>R+.3)continue;
    damageEnemy(e,S.pulseDmg*(S.dmg>1?1+(S.dmg-1)*.5:1),{dx:dx/(d||1),dz:dz/(d||1),stun:1.6,kb:18,heavy:true,launch:true,color:col});
  }
}
/* ---------------------------------------------------------------------
   THE COMBAT LOOP these skills feed:  break an enemy's guard / stagger it  ->  FINISH it.
   A heavy blow (3rd hit, kick) or any skill leaves an enemy DAZED (glowing, shown by a FINISH prompt).
   Press attack next to a dazed enemy and the hero executes it: it dies (bosses lose a big chunk),
   you heal, and your skill recharges faster. Skills are tools for creating those openings:
     Wanderer  Shatter       breaks everyone around you at once          (crowds)
     Warden    Chain Hook    hauls a caster in, or hauls you to a brute   (ranged / heavies)
     Shade     Shadow Strike blinks behind one enemy and backstabs it     (single target burst)
     Titan     Wrath         fury: bigger hits, life-steal, no flinching  (sustained brawl)
     Seer      Ice Clone     a trap: lure enemies into it                 (positioning)
     Phantom   Mirror Step   swap places with a clone                     (escape / flank)
   --------------------------------------------------------------------- */
function aimDir(f){const w=wishVec();return w.m>.3?{x:w.x,z:w.z}:{x:Math.sin(f.yaw),z:Math.cos(f.yaw)}}
function chainTarget(f,range,arc){
  const a=aimDir(f);let best=null,bs=-1e9;
  for(const e of foes()){
    if(e.state!=='live')continue;
    const dx=e.pos.x-f.pos.x,dz=e.pos.z-f.pos.z,d=Math.hypot(dx,dz);
    if(d<1.8||d>range)continue;
    const ang=Math.acos(clamp((dx*a.x+dz*a.z)/d,-1,1));if(ang>arc)continue;
    const sc=(e.cfg&&e.cfg.ranged?8:0)-d*.25-ang*3;         // casters first, then whatever you are pointing at
    if(sc>bs){bs=sc;best=e}
  }
  return best;
}
function chainFx(x0,z0,x1,z1,col){
  const n=14;for(let i=0;i<=n;i++){const t=i/n;burst(_v.set(x0+(x1-x0)*t,1.2+Math.sin(t*Math.PI)*.4,z0+(z1-z0)*t),2,col,2,.3,.4)}
}
function doChainHook(){
  const f=P,col=0xffb36b,t=chainTarget(f,17,.62);
  if(!t){
    const a=aimDir(f);chainFx(f.pos.x,f.pos.z,f.pos.x+a.x*11,f.pos.z+a.z*11,col);
    toast('Nothing to hook','#ffb36b');f.pulseCD=Math.min(f.pulseCD,2.5);Snd.play('swing');return;
  }
  const dx=t.pos.x-f.pos.x,dz=t.pos.z-f.pos.z,d=Math.hypot(dx,dz),ux=dx/d,uz=dz/d;
  f.yaw=f.yawT=Math.atan2(ux,uz);f.target=t;
  chainFx(f.pos.x,f.pos.z,t.pos.x,t.pos.z,col);ringFx(t.pos.x,t.pos.z,.3,2.4,.4,col,1);
  Snd.play('dash');Snd.play('hit',true);shake=Math.min(1,shake+.25);
  const dmg=14*f.S.dmg;
  if(t.isRemote){damageEnemy(t,dmg,{dx:ux,dz:uz,stun:1.2,kb:8,heavy:true,color:col});return}
  const heavy=t.cfg.boss||t.cfg.hp>=250;
  if(heavy){
    // too big to move: the chain drags YOU to it, i-framed, and the blow staggers it
    const v=Math.min(95,(d-2)*9.2);f.vel.x=ux*v;f.vel.z=uz*v;f.iframes=Math.max(f.iframes,.5);   // hero friction is 9/s: v/9 = distance covered
    damageEnemy(t,dmg,{dx:ux,dz:uz,stun:.9,kb:.01,heavy:true,color:col});   // (kb:0 would fall back to the default shove)
    toast('Hooked','#ffb36b');
  }else{
    // haul it in: it lands at your feet, dazed
    damageEnemy(t,dmg,{dx:-ux,dz:-uz,stun:1.6,kb:Math.max(2,(d-2)*2.8),heavy:true,color:col});   // enemy friction is ~10/s
    toast('Yanked','#ffb36b');
  }
}
function doShadowStrike(){
  const f=P,col=0xc9a0ff,a=aimDir(f);let t=null,bs=-1e9;
  for(const e of foes()){
    if(e.state!=='live')continue;
    const dx=e.pos.x-f.pos.x,dz=e.pos.z-f.pos.z,d=Math.hypot(dx,dz);
    if(d>13)continue;
    const ang=Math.acos(clamp((dx*a.x+dz*a.z)/(d||1),-1,1));
    const sc=-d*.3-(ang>1.1?4:ang)*2;
    if(sc>bs){bs=sc;t=e}
  }
  if(!t){toast('No prey','#c9a0ff');f.pulseCD=Math.min(f.pulseCD,2);return}
  const fx=Math.sin(t.yaw),fz=Math.cos(t.yaw);
  let nx=t.pos.x,nz=t.pos.z;
  for(const [sx,sz] of [[-fx,-fz],[-fz,fx],[fz,-fx],[fx,fz]]){          // behind it, else a flank, else in front
    const x=t.pos.x+sx*1.7,z=t.pos.z+sz*1.7;
    if(!blockedAt(x,z)){nx=x;nz=z;break}
  }
  burst(_v.set(f.pos.x,1.1,f.pos.z),30,col,6,.5,.7);ringFx(f.pos.x,f.pos.z,.3,2.2,.35,col,.9);
  f.pos.x=nx;f.pos.z=nz;f.y=t.y||0;f.vy=0;f.vel.set(0,0,0);
  burst(_v.set(nx,1.1,nz),40,col,8,.5,.8);ringFx(nx,nz,.3,2.8,.4,col,1);lightFlash(nx,1.5,nz,col,120);
  f.iframes=Math.max(f.iframes,.6);f.dashCD=0;f.target=t;
  f.yaw=f.yawT=Math.atan2(t.pos.x-nx,t.pos.z-nz);
  startAct(f,'slashRL',ATK.shadow.dur,ATK.shadow,.04);
  Snd.play('dash');Snd.play('swing',true);shake=Math.min(1,shake+.3);flashA=.3;
}
function doWrath(){
  const f=P,col=0xff3a3a;
  f.wrathT=f.wrathMax=7;f.wrathTrail=f.trailCol;f.trailCol=col;
  f.iframes=Math.max(f.iframes,.5);
  ringFx(f.pos.x,f.pos.z,.5,8,.6,col,1);ringFx(f.pos.x,f.pos.z,.3,4.5,.45,0xffd0a0,.8,.1);
  burst(_v.set(f.pos.x,1,f.pos.z),70,col,12,.8,.8,.5);lightFlash(f.pos.x,2,f.pos.z,col,200);
  shake=Math.min(1,shake+.6);flashA=.5;fovKick=-4;Snd.play('pulse');toast('WRATH','#ff5a4a');
  startAct(f,'pulse',ATK.wrath.dur,ATK.wrath,.05);
}
function wrathTick(f,dt){
  if(!(f.wrathT>0))return;
  f.wrathT-=dt;
  if(Math.random()<dt*14)burst(_v.set(f.pos.x+rnd(-.5,.5),rnd(.2,1.8),f.pos.z+rnd(-.5,.5)),1,0xff4a2a,3,.5,.5);
  if(f.wrathT<=0){
    f.wrathT=0;f.trailCol=f.wrathTrail||f.trailCol;
    // the fury breaks: a ground slam that staggers everything close
    const R=5.5;ringFx(f.pos.x,f.pos.z,.4,R+.5,.5,0xff3a3a,1);burst(_v.set(f.pos.x,.6,f.pos.z),50,0xff5a3a,10,.6,.7);
    lightFlash(f.pos.x,1.5,f.pos.z,0xff3a3a,140);shake=Math.min(1,shake+.5);Snd.play('pulse');
    for(const e of foes()){
      if(e.state!=='live')continue;
      const dx=e.pos.x-f.pos.x,dz=e.pos.z-f.pos.z,d=Math.hypot(dx,dz);if(d>R)continue;
      damageEnemy(e,26*f.S.dmg,{dx:dx/(d||1),dz:dz/(d||1),stun:1.4,kb:14,heavy:true,launch:true,color:0xff5a3a,noWrath:true});
    }
  }
}
/* ----- Finisher ----- */
function finisherTarget(){
  return null;                                       // finishers are removed: Attack always just attacks
  const f=P;let best=null,bd=1e9;
  const rm=f.S.reachMul||1,fx=Math.sin(f.yaw),fz=Math.cos(f.yaw);
  for(const e of enemies){
    if(e.state!=='live'||!e.dazed||!(e.stunT>.3))continue;
    const dx=e.pos.x-f.pos.x,dz=e.pos.z-f.pos.z,d=Math.hypot(dx,dz);
    if(d>9*rm||Math.abs(e.y-f.y)>1.6)continue;                     // heavy blows launch enemies away: the executioner closes the gap
    if(d>2.5&&rayOpen(f.pos.x,f.pos.z,dx/d,dz/d,d)<d-1.2)continue;   // ...but never through a wall
    if(d>1.6&&(dx*fx+dz*fz)/d<.1)continue;
    if(d<bd){bd=d;best=e}
  }
  return best;
}
function doFinisher(e){
  const f=P;
  if(f.act)endAct(f);
  const dx=e.pos.x-f.pos.x,dz=e.pos.z-f.pos.z,d=Math.hypot(dx,dz)||1,ux=dx/d,uz=dz/d;
  const tx=e.pos.x-ux*1.5,tz=e.pos.z-uz*1.5;
  f.yaw=f.yawT=Math.atan2(ux,uz);f.vel.set(0,0,0);f.target=e;
  if(d>1.7&&!blockedAt(tx,tz)){const v=(d-1.5)*DRAG*1.15;f.vel.x=ux*v;f.vel.z=uz*v}       // a quick lunge across the gap, not a teleport
  f.iframes=Math.max(f.iframes,.9);f.finTarget=e;
  e.stunT=Math.max(e.stunT,.9);                                      // held still for the execution
  startAct(f,'overhead',ATK.fin.dur,ATK.fin,.05);
  Snd.play('swing',true);slowT=Math.max(slowT,.22);fovKick=-4;
  floater(e.pos.x,e.y+2.6*e.scale,e.pos.z,'FINISH','#ff5a5a',1.3);
}
function finisherStrike(f){
  const e=f.finTarget;f.finTarget=null;
  if(!e||e.state!=='live')return;
  const dx=e.pos.x-f.pos.x,dz=e.pos.z-f.pos.z,d=Math.hypot(dx,dz)||1,boss=!!e.cfg.boss;
  const dmg=boss?Math.max(70,e.maxHp*.14):e.hp+999;
  damageEnemy(e,dmg,{dx:dx/d,dz:dz/d,stun:2,kb:boss?14:9,heavy:true,launch:!boss,color:0xff5a5a,fin:true});
  slowT=Math.max(slowT,.28);fovKick=Math.max(fovKick,5);
  RS.fin++;f.hp=Math.min(f.maxHp,f.hp+f.maxHp*.07);f.pulseCD=Math.max(0,f.pulseCD-3);
  floater(f.pos.x,2.4,f.pos.z,'+'+Math.round(f.maxHp*.07),'#8dffb0',1);
  burst(_v.set(e.pos.x,1.2,e.pos.z),60,0xff5a5a,12,.7,.8,.4);ringFx(e.pos.x,e.pos.z,.3,4,.4,0xff5a5a,1);
  shake=Math.min(1,shake+.45);flashA=Math.max(flashA,.22);hitStop=Math.max(hitStop,.14);
}
// lock-on reticle
function drawFinishPrompts(g,s){
  if(state!=='play'||DM())return;
  const near=finisherTarget();
  if(validLock()){const p=toScreen(lockE.pos.x,lockE.y+1.3*lockE.scale,lockE.pos.z);if(p){const r=(26+4*Math.sin(simT*8))*(s||1);g.save();g.translate(p.x,p.y);g.strokeStyle='#ffe39a';g.lineWidth=2.4*(s||1);g.shadowColor='#ffe39a';g.shadowBlur=10;g.beginPath();for(let i=0;i<4;i++){const a=i*Math.PI/2+simT*1.6;g.moveTo(Math.cos(a)*(r-7)*1,Math.sin(a)*(r-7));g.lineTo(Math.cos(a)*(r+4),Math.sin(a)*(r+4))}g.stroke();g.beginPath();g.arc(0,0,r-9,0,Math.PI*2);g.stroke();g.restore()}}
}
function doRewind(){
  const f=P,hist=f.hist||[];
  let target=null;
  for(let i=0;i<hist.length;i++){if(simT-hist[i].t>=2.85){target=hist[i];break}}
  if(!target&&hist.length)target=hist[0];
  if(!target){toast('No past to return to','#8fd3ff');f.pulseCD=Math.min(f.pulseCD,2);return}
  burst(_v.set(f.pos.x,1.2,f.pos.z),24,0x8fd3ff,5,.4,.7);
  f.pos.x=target.x;f.pos.z=target.z;f.y=target.y||0;f.vy=0;
  f.vel.set(0,0,0);f.iframes=Math.max(f.iframes,.85);
  burst(_v.set(f.pos.x,1.2,f.pos.z),36,0xffe39a,7,.5,.8);
  ringFx(f.pos.x,f.pos.z,.4,3.5,.4,0x8fd3ff,1);
  flashA=.45;shake=Math.min(1,shake+.35);fovKick=-3;
  toast('Rewind','#8fd3ff');Snd.play('dash');Snd.play('perfect');
}
function doTimeslip(){
  const f=P;
  f.timeWarp=2.6;slowT=Math.max(slowT,2.6);
  f.iframes=Math.max(f.iframes,.35);
  ringFx(f.pos.x,f.pos.z,.5,5,.5,0x5dffb0,1);
  burst(_v.set(f.pos.x,1.2,f.pos.z),40,0x5dffb0,8,.5,.7);
  flashA=.35;fovKick=4;
  toast('Timeslip','#5dffb0');Snd.play('pulse');
}
function doIgnite(){
  const f=P,R=(f.S.pulseR||9)*.85,col=0xff6a30;
  f.iframes=Math.max(f.iframes,.45);
  ringFx(f.pos.x,f.pos.z,.5,R,.55,col,1);ringFx(f.pos.x,f.pos.z,.3,R*.6,.4,0xffe080,.8,.1);
  burst(_v.set(f.pos.x,1,f.pos.z),55,col,12,.6,.75);
  lightFlash(f.pos.x,2,f.pos.z,col,140);shake=Math.min(1,shake+.55);flashA=.5;fovKick=-3;
  Snd.play('pulse');toast('Ignite','#ff6a30');
  for(const e of foes()){
    if(e.state!=='live')continue;
    const dx=e.pos.x-f.pos.x,dz=e.pos.z-f.pos.z,d=Math.hypot(dx,dz);
    if(d>R+.3)continue;
    damageEnemy(e,12*(f.S.dmg||1),{dx:dx/(d||1),dz:dz/(d||1),stun:.6,kb:8,heavy:false,color:col});
    e.burnT=Math.max(e.burnT||0,3.2);e.burnDps=9*(f.S.dmg||1);
  }
}
let iceSeq=0;const remoteIce={};
function iceNetSend(a,f){
  if(!NET.started)return;
  a.nid=++iceSeq;
  const d={n:a.nid,x:r2(a.x),z:r2(a.z),y:r2(a.y||0),yaw:r2(a.yaw||0),life:a.life,st:f.styleName};
  if(NET.role==='host')toAll('icl',Object.assign({o:NET.me},d));else toHost('icl',d);
}
function iceNetEnd(a,explode){
  const d={n:a.nid,ex:explode?1:0};
  if(NET.role==='host')toAll('icx',Object.assign({o:NET.me},d));else toHost('icx',d);
}
NH.icl=(d,from)=>{
  const o=d.o!==undefined?d.o:from;
  if(NET.role==='host'&&d.o===undefined)toAll('icl',Object.assign({o},d),from);
  if(!NET.started||o===NET.me)return;
  spawnRemoteIce(o,d);
};
NH.icx=(d,from)=>{
  const o=d.o!==undefined?d.o:from;
  if(NET.role==='host'&&d.o===undefined)toAll('icx',Object.assign({o},d),from);
  if(o===NET.me)return;
  killRemoteIce(o+':'+d.n,!!d.ex);
};
function spawnRemoteIce(o,d){
  const key=o+':'+d.n,col=0x7ec8ff;killRemoteIce(key,false);
  let ghost=null;
  try{
    ghost=makeFighter(d.st||'wanderer',{blade:'crystal',bladeEm:0x7ec8ff,sword:1});
    tintIceClone(ghost.rig);
    ghost.pos.set(d.x,0,d.z);ghost.y=d.y;ghost.yaw=ghost.yawT=d.yaw;
    ghost.rig.root.position.set(d.x,d.y,d.z);ghost.rig.root.rotation.y=d.yaw;
    animateFighter(ghost,.016);
  }catch(err){console.warn('remote ice clone',err);ghost=null}
  ringFx(d.x,d.z,.4,2.4,.5,col,1);burst(_v.set(d.x,1.2,d.z),32,col,6,.4,.7);
  remoteIce[key]={x:d.x,z:d.z,y:d.y,yaw:d.yaw,t:0,life:d.life||7.5,col,ghost};
}
function killRemoteIce(key,explode){
  const a=remoteIce[key];if(!a)return;delete remoteIce[key];
  if(a.ghost){try{destroyFighter(a.ghost)}catch(_){}}
  if(explode){ringFx(a.x,a.z,.5,7,.55,a.col,1);burst(_v.set(a.x,1,a.z),60,a.col,12,.65,.85);lightFlash(a.x,2,a.z,a.col,140)}
  else ringFx(a.x,a.z,.3,1.8,.35,a.col,.7);
}
function clearRemoteIce(){for(const k in remoteIce)killRemoteIce(k,false)}
function updateRemoteIce(dt){
  for(const k in remoteIce){
    const a=remoteIce[k];a.t+=dt;
    if(a.ghost){a.ghost.pos.x=a.x;a.ghost.pos.z=a.z;a.ghost.y=a.y;a.ghost.yaw=a.yaw;a.ghost.rig.root.position.set(a.x,a.y,a.z);a.ghost.rig.root.rotation.y=a.yaw}
    if(Math.random()<dt*8)emit(a.x+rnd(-.25,.25),.2+rnd(0,1.6),a.z+rnd(-.25,.25),0,rnd(.1,.5),0,.4,.3,.03,.55,.8,1,.7,0,0);
    if(a.t>=a.life+.5)killRemoteIce(k,false);
  }
}
function tintIceClone(rig){
  const ice=0xa8e8ff;
  rig.root.traverse(o=>{
    if(!o.isMesh||!o.material)return;
    const m=o.material;
    if(m.color)m.color.setHex(ice);
    if(m.emissive){m.emissive.setHex(0x4ab0ff);m.emissiveIntensity=Math.max(m.emissiveIntensity||0,.55)}
    m.transparent=true;m.opacity=.72;m.needsUpdate=true;
  });
}
function doAfterimage(){
  const f=P,col=0x7ec8ff;
  for(let i=afterimages.length-1;i>=0;i--)if(afterimages[i].kind==='ice'){destroyIceClone(afterimages[i],false);afterimages.splice(i,1)}
  f.iframes=Math.max(f.iframes,.25);
  let ghost=null;
  try{
    ghost=makeFighter(f.styleName,{blade:'crystal',bladeEm:0x7ec8ff,sword:(f.sw&&f.sw.sword)||1});
    tintIceClone(ghost.rig);
    ghost.pos.set(f.pos.x,0,f.pos.z);ghost.y=f.y;ghost.yaw=f.yaw;ghost.yawT=f.yaw;
    ghost.rig.root.position.set(f.pos.x,f.y,f.pos.z);ghost.rig.root.rotation.y=f.yaw;
    animateFighter(ghost,0.016);
  }catch(err){console.warn('ice clone mesh',err);ghost=null}
  const iceA={kind:'ice',x:f.pos.x,z:f.pos.z,y:f.y,yaw:f.yaw,t:0,life:7.5,r:(f.S.pulseR||9)*.75,dmg:(f.S.pulseDmg||28)*(f.S.dmg||1),col,ghost};
  afterimages.push(iceA);iceNetSend(iceA,f);
  ringFx(f.pos.x,f.pos.z,.4,2.4,.5,col,1);
  burst(_v.set(f.pos.x,1.2,f.pos.z),32,col,6,.4,.7);
  toast('Ice Clone','#7ec8ff');Snd.play('spawn');
}
function destroyIceClone(a,explode){
  if(a.nid&&NET.started){iceNetEnd(a,explode);a.nid=0}
  if(a.ghost){try{destroyFighter(a.ghost)}catch(_){}a.ghost=null}
  if(!explode)return;
  ringFx(a.x,a.z,.5,a.r,.55,a.col,1);burst(_v.set(a.x,1,a.z),60,a.col,12,.65,.85);
  lightFlash(a.x,2,a.z,a.col,140);shake=Math.min(1,shake+.5);flashA=.4;Snd.play('pulse');
  for(const e of foes()){
    if(e.state!=='live')continue;
    const dx=e.pos.x-a.x,dz=e.pos.z-a.z,d=Math.hypot(dx,dz);
    if(d>a.r+.3)continue;
    damageEnemy(e,a.dmg,{dx:dx/(d||1),dz:dz/(d||1),stun:1.4,kb:16,heavy:true,launch:true,color:a.col});
  }
}
function explodeIceAt(i){
  const a=afterimages[i];if(!a||a.kind!=='ice')return false;
  destroyIceClone(a,true);afterimages.splice(i,1);return true;
}
function tryStrikeIceClones(x,z,reach){
  reach=reach||1.6;
  for(let i=afterimages.length-1;i>=0;i--){
    const a=afterimages[i];if(a.kind!=='ice')continue;
    if(Math.hypot(a.x-x,a.z-z)<=reach){explodeIceAt(i);return true}
  }
  return false;
}
function updateAfterimages(dt){
  for(let i=afterimages.length-1;i>=0;i--){
    const a=afterimages[i];a.t+=dt;
    if(a.kind==='ice'){
      if(a.ghost){
        a.ghost.pos.x=a.x;a.ghost.pos.z=a.z;a.ghost.y=a.y||0;a.ghost.yaw=a.yaw||0;
        a.ghost.rig.root.position.set(a.x,a.y||0,a.z);
        a.ghost.rig.root.rotation.y=a.yaw||0;
      }
      if(Math.random()<dt*8)emit(a.x+rnd(-.25,.25),.2+rnd(0,1.6),a.z+rnd(-.25,.25),0,rnd(.1,.5),0,.4,.3,.03,.55,.8,1,.7,0,0);
      if(a.t>=a.life){ringFx(a.x,a.z,.3,1.8,.35,a.col,.7);destroyIceClone(a,false);afterimages.splice(i,1)}
      continue;
    }
    if(a.t>=a.life){destroyIceClone(a,true);afterimages.splice(i,1)}
  }
  updateRemoteIce(dt);
  updateSwapClone(dt);
}
function doSwapClone(){
  const f=P;
  if(f.swapClone){finishSwapClone(true);return}
  const yaw=f.yaw,dist=7.5;
  const dd=rayOpen(f.pos.x,f.pos.z,Math.sin(yaw),Math.cos(yaw),dist);
  const tx=f.pos.x+Math.sin(yaw)*dd,tz=f.pos.z+Math.cos(yaw)*dd;
  let ghost=null;
  try{
    ghost=makeFighter(f.styleName,{blade:(f.sw&&f.sw.blade)||'steel',bladeEm:(f.sw&&f.sw.bladeEm)||0x5ad8ff,sword:(f.sw&&f.sw.sword)||1});
    ghost.rig.root.traverse(o=>{
      if(!o.isMesh||!o.material)return;
      const m=o.material;m.transparent=true;m.opacity=.55;
      if(m.emissive){m.emissive.setHex(0x5ad8ff);m.emissiveIntensity=.7}
      m.needsUpdate=true;
    });
    ghost.pos.set(f.pos.x,0,f.pos.z);ghost.y=0;ghost.yaw=yaw;ghost.yawT=yaw;
  }catch(err){console.warn(err)}
  f.swapClone={ghost,x0:f.pos.x,z0:f.pos.z,x1:tx,z1:tz,t:0,life:4.2,travel:.55,yaw};
  f.pulseCD=0;
  ringFx(f.pos.x,f.pos.z,.4,2,.4,0x5ad8ff,1);
  toast('Mirror Step','#5ad8ff');Snd.play('dash');
}
function finishSwapClone(doSwap){
  const f=P,c=f.swapClone;if(!c)return;
  if(doSwap){
    const cx=c.ghost?c.ghost.pos.x:c.x1,cz=c.ghost?c.ghost.pos.z:c.z1;
    burst(_v.set(f.pos.x,1.2,f.pos.z),20,0x5ad8ff,5,.35,.6);
    f.pos.x=cx;f.pos.z=cz;f.y=0;f.vy=0;f.vel.set(0,0,0);
    f.iframes=Math.max(f.iframes,.55);
    burst(_v.set(f.pos.x,1.2,f.pos.z),28,0x5ad8ff,7,.45,.7);
    ringFx(f.pos.x,f.pos.z,.4,2.5,.4,0x5ad8ff,1);
    flashA=.35;Snd.play('perfect');toast('Swap','#5ad8ff');
  }else{
    ringFx(c.x1,c.z1,.3,1.6,.3,0x5ad8ff,.6);Snd.play('dash');
  }
  if(c.ghost){try{destroyFighter(c.ghost)}catch(_){}}
  f.swapClone=null;
  f.pulseCD=f.S.pulseCD;
}
function updateSwapClone(dt){
  const f=P,c=f.swapClone;if(!c)return;
  c.t+=dt;
  const u=clamp(c.t/c.travel,0,1),e=1-(1-u)*(1-u);
  const x=c.x0+(c.x1-c.x0)*e,z=c.z0+(c.z1-c.z0)*e;
  if(c.ghost){
    c.ghost.pos.x=x;c.ghost.pos.z=z;c.ghost.y=0;c.ghost.yaw=c.yaw;
    c.ghost.rig.root.position.set(x,0,z);c.ghost.rig.root.rotation.y=c.yaw;
    animateFighter(c.ghost,dt);
    if(Math.random()<dt*12)emit(x+rnd(-.2,.2),.9,z+rnd(-.2,.2),0,rnd(.2,.6),0,.35,.2,.03,.35,.75,1,.6,0,0);
  }
  if(c.t>=c.life)finishSwapClone(false);
}
function updateBurns(dt){
  for(const e of enemies){
    if(e.state!=='live'||!(e.burnT>0))continue;
    e.burnT-=dt;
    if(Math.random()<dt*14)emit(e.pos.x+rnd(-.25,.25),e.y+1+rnd(0,.6),e.pos.z+rnd(-.25,.25),rnd(-.2,.2),rnd(.4,1.2),rnd(-.2,.2),.35,.3,.04,1,.4,.1,.8,0,0);
    e._burnAcc=(e._burnAcc||0)+dt;
    if(e._burnAcc>=.35){
      const ticks=Math.floor(e._burnAcc/.35);e._burnAcc-=ticks*.35;
      damageEnemy(e,(e.burnDps||8)*.35*ticks,{dx:0,dz:0,stun:0,kb:0,heavy:false,color:0xff6a30});
    }
    if(e.burnT<=0){e.burnT=0;e.burnDps=0}
  }
}
function hurtPlayer(dmg,src,kb){
  if(src&&P.sliding&&!P.isRemote){if(!(P.dodgeT>performance.now())){P.dodgeT=performance.now()+700;toast('DODGED','#9be0ff')}return}   // a slide slips under attacks
  if(TWIST===2&&!NET.started)dmg*=1.4;
  const f=P;
  if(f.isRemote){netHurt(f,dmg,src,kb);return}
  if(f.airSafe||f.dead||NET.paused||NET.choosing||f.spawnProt>0)return;
  if(!DM()&&f.act&&f.act.A&&f.act.A.key&&(f.act.A.key[0]==='p'||f.act.A.key==='kick')&&!f.act.A.pulse){
    const a=f.act,A=a.A,u=a.t/a.dur;
    if(u>=A.h0-.14&&u<=A.h1+.04){                       // PARRY: your blade meets the blow, so it never lands
      f.iframes=Math.max(f.iframes,.3);slowT=Math.max(slowT,.2);hitStop=Math.max(hitStop,.07);fovKick=Math.max(fovKick,3);flashA=Math.max(flashA,.15);
      sparks(_v.set(f.pos.x+Math.sin(f.yaw)*1.1,1.3,f.pos.z+Math.cos(f.yaw)*1.1),0,0,18,0xffffff,7);
      ringFx(f.pos.x,f.pos.z,.4,3,.4,0xffffff,.9);toast('Parry','#ffffff');Snd.play('perfect');haptic([14,24,22]);if(f===P)RS.fin++;
      if(src&&src.state==='live'&&src.hp!==undefined&&src.pos){const dx=src.pos.x-f.pos.x,dz=src.pos.z-f.pos.z,l=Math.hypot(dx,dz)||1;damageEnemy(src,5*(f.S.dmg||1),{dx:dx/l,dz:dz/l,stun:.9,kb:7,heavy:false,color:0xffffff})}
      return;
    }
  }
  {const sx=src&&(src.x!==undefined?src.x:(src.pos?src.pos.x:undefined)),sz=src&&(src.z!==undefined?src.z:(src.pos?src.pos.z:undefined));
   if(typeof sx==='number'&&typeof sz==='number'){const dx=f.pos.x-sx,dz=f.pos.z-sz,l=Math.hypot(dx,dz)||1;camKick.x+=dx/l*.3;camKick.z+=dz/l*.3}}
  haptic(dmg>18?[40,28,50]:[26]);   // taking a hit shoves the view away from the attacker
  dmg*=f.S.armor;kb*=f.S.kbRes;dmgTaken+=dmg;dmgBy[hitTag]=(dmgBy[hitTag]||0)+dmg;hitTag='hazard';
  f.hp-=dmg;f.iframes=.4;f.sinceHit=0;combo=0;comboT=0;hurtA=clamp(.4+dmg/Math.max(1,f.maxHp)*2.4,.4,1);shake=Math.min(1,shake+.22);abr=.45;
  // a light flinch and a short shove (see hitReact), but never a stun or frozen frames: you keep control and can dodge the next one
  if(f.sliding)slideImpact(f,src,kb,dmg);else hitReact(f,src,kb,dmg);
  addHitIndicator(src,dmg);
  floater(f.pos.x,2.3,f.pos.z,'-'+Math.round(dmg),'#ff6a88',1);
  sparks(_v.set(f.pos.x,1.2,f.pos.z),0,0,10,0xff6a88,6);
  Snd.play('hurt');if(navigator.vibrate)try{navigator.vibrate(28)}catch(e){}
  if(f.hp<=0){f.hp=0;playerDie()}
}
function playerDie(){
  if(NET.started){if(NET.mode==='dm')dmDie();else coopDown();return}
  const f=P;
  f.dead=true;state='dead';f.dashing=false;endSlide(f,true);
  if(f.act)endAct(f);
  startAct(f,'dead',.7,null,.05);
  slowT=1.4;endTimer=2.1;endWin=false;
  burst(_v.set(f.pos.x,1.2,f.pos.z),40,0x8fd3ff,6,.6,.9);
}
function perfectDodge(e){
  if(P.isRemote){toPeer(P.id,'pd',{});return}
  perfects++;if(has('phase','riposte')){combo+=5;comboT=2.6}slowT=.75;flashA=Math.max(flashA,.25);
  P.pulseCD=Math.max(0,P.pulseCD-Math.min(4,P.av.dodgeCD||4));
  if(P.S.dodgeHeal){P.hp=Math.min(P.S.maxHp,P.hp+P.S.dodgeHeal);floater(P.pos.x,2.3,P.pos.z,'+'+P.S.dodgeHeal,'#7dffc0',1.1)}
  toast('Perfect dodge',P.av.id==='seer'&&P.pulseCD<=0?'#c59bff':'#8fd3ff');Snd.play('perfect');
  ringFx(P.pos.x,P.pos.z,.4,3.4,.5,P.trailCol,.9);
}

/* ---- act ticking shared by hero and echoes ---- */
function tickAct(f,dt,onActive,onFire,onEnd){
  const a=f.act;if(!a)return;
  a.t+=dt;const u=a.t/a.dur,A=a.A;
  if(A){
    if(!a.lunged&&u>=A.lungeU){a.lunged=true;if(f!==P||W.m>.3)f.vel.x+=Math.sin(f.yaw)*A.lunge*LUNGE_K;if(f!==P||W.m>.3)f.vel.z+=Math.cos(f.yaw)*A.lunge*LUNGE_K}
    if(A.spin&&u>=.26&&u<=.88){f.yaw+=TAU*dt/(.62*A.dur);f.yawT=f.yaw}
    f.trailOn=!A.pulse&&!A.call&&!A.proj&&u>=A.h0-.16&&u<=A.h1+.12;
    if(!a.fired&&u>=A.h0){a.fired=true;if(onFire)onFire(f,A,a)}
    if(u>=A.h0&&u<=A.h1&&onActive)onActive(f,A,a,u);
  }
  if(u>=1){endAct(f);if(onEnd)onEnd(f,A)}
}
function fireShock(f,A,team){
  const s=A.shock,cx=s.center?f.pos.x:f.pos.x+Math.sin(f.yaw)*1.8,cz=s.center?f.pos.z:f.pos.z+Math.cos(f.yaw)*1.8;
  const col=team==='p'?0xffe39a:(f.styleName==='boss'?0xff4060:0xffa060);
  shocks.push({x:cx,z:cz,r:.4,max:s.r,speed:s.speed,dmg:s.dmg*(team==='p'?P.S.dmg:LV.dmg*(f.dmgMul||1)),team,hit:new Set(),col});
  ringFx(cx,cz,.4,s.r,s.r/s.speed,col,.95);
  if(team==='e'&&NET.role==='host'&&NET.started)toAll('sh',{x:r2(cx),z:r2(cz),max:s.r,speed:s.speed,col});
  burst(_v.set(cx,.3,cz),team==='p'?16:26,col,5,.5,.6,.4);
  lightFlash(cx,1,cz,col,70);shake=Math.min(1,shake+(team==='p'?.25:.45));
}
function updateShocks(dt){
  for(let i=shocks.length-1;i>=0;i--){
    const s=shocks[i];s.r+=s.speed*dt;
    if(s.team==='e'){
      if(!s.hit.has('P')&&state==='play'){
        for(let i=afterimages.length-1;i>=0;i--){
          const c=afterimages[i];if(c.kind!=='ice')continue;
          const cd=Math.hypot(c.x-s.x,c.z-s.z);
          if(Math.abs(cd-s.r)<1.2){s.hit.add('P');explodeIceAt(i);break}
        }
        const d=Math.hypot(P.pos.x-s.x,P.pos.z-s.z);
        if(Math.abs(d-s.r)<1&&P.y<.8){
          s.hit.add('P');
          if(P.iframes>0){if(P.dashT>0)perfectDodge()}
          else hurtT('ring',s.dmg,{x:s.x,z:s.z},9);
        }
      }
      if(NET.role==='host'&&NET.started&&state==='play'){
        const real=P;
        try{for(const T of hostTargets()){
          if(T===real)continue;const key='R'+T.id;if(s.hit.has(key))continue;
          const d=Math.hypot(T.pos.x-s.x,T.pos.z-s.z);
          if(Math.abs(d-s.r)<1&&T.y<.8){s.hit.add(key);P=T;if(T.iframes>0){if(T.dashT>0)perfectDodge()}else hurtT('ring',s.dmg,{x:s.x,z:s.z},9)}
        }}finally{P=real}
      }
    }else if(s.team==='p'){
      for(const e of foes()){
        if(e.state!=='live'||s.hit.has(e))continue;
        const d=Math.hypot(e.pos.x-s.x,e.pos.z-s.z);
        if(Math.abs(d-s.r)<1.1){s.hit.add(e);const dx=e.pos.x-s.x,dz=e.pos.z-s.z,l=Math.hypot(dx,dz)||1;
          damageEnemy(e,s.dmg,{dx:dx/l,dz:dz/l,stun:.9,kb:8,heavy:true,color:0xffe39a})}
      }
    }
    if(s.r>=s.max)shocks.splice(i,1);
  }
}
function playerActive(f,A,a){
  if(!A.reach)return;
  hitSecrets(f.pos.x+Math.sin(f.yaw)*1.6,f.pos.z+Math.cos(f.yaw)*1.6,A.reach*.5);
  const fx=Math.sin(f.yaw),fz=Math.cos(f.yaw);
  for(const e of foes()){
    if(e.state!=='live'||a.hit.has(e))continue;
    const dx=e.pos.x-f.pos.x,dz=e.pos.z-f.pos.z,d=Math.hypot(dx,dz);
    if(d>A.reach+.5*e.scale)continue;
    const dot=d>.01?(dx*fx+dz*fz)/d:1;
    if(d>1.2&&Math.acos(clamp(dot,-1,1))>A.arc/2)continue;
    if(Math.abs(e.y-f.y)>1.8)continue;
    a.hit.add(e);
    const S=f.S;let dm=A.dmg*S.dmg*(f.surgeT>0?1.35:1);
    if(S.momentum)dm*=1+Math.min(.3,combo*.02);
    if(A.key==='p3')dm*=S.finisher;
    const crit=S.crit>0&&Math.random()<S.crit;if(crit)dm*=2;
    damageEnemy(e,dm,{dx:dx/(d||1),dz:dz/(d||1),stun:A.stun,kb:A.kb,heavy:!!A.heavy,launch:A.key==='p3',color:A.heavy?0xffe39a:f.trailCol,roll:A.key==='p2'?.9:-.9,crit,poiseMul:f.av.poiseMul});
  }
}
function playerFire(f,A){
  if(A.fin){finisherStrike(f);return}
  if(A.pulse){pulseBlast();return}
  if(A.shock)fireShock(f,A,'p');
  if(A.key==='kick')Snd.play('kick');
}
function playerEnd(f,A){
  if(DM()&&A&&A.key&&(A.key[0]==='p'||A.key==='kick')&&A.key!=='pulse'){if(!f.landed)f.whiffT=.34;f.landed=false}
  if(A&&A.key&&A.key[0]==='p'&&A.key!=='pulse'){f.stage=A.key==='p3'?0:Number(A.key[1]);f.comboWin=A.key==='p3'?0:.5}
  else if(A&&A.key==='kick'){f.stage=0;f.comboWin=0}
}

function updatePlayer(dt,raw){
  const f=P;
  if(f.dead){
    holdAct(f,dt);
    f.fall=eOut(clamp(f.act?f.act.t/.55:1,0,1));
    f.vel.multiplyScalar(Math.exp(-DRAG*dt));slide(f.pos,f.vel.x*dt,f.vel.z*dt,.45);
    animateFighter(f,dt,true);return;
  }
  for(const k in buf)buf[k]=Math.max(0,buf[k]-raw);
  if(lockT>0)lockT-=raw;
  if((atkHeld||padAtk)&&state==='play'&&!P.dead)buf.atk=Math.max(buf.atk,.12);      // holding Attack keeps the combo rolling
  f.dashCD=Math.max(0,f.dashCD-dt);f.pulseCD=Math.max(0,f.pulseCD-dt);f.iframes=Math.max(0,f.iframes-dt);
  f.stun=Math.max(0,f.stun-dt);f.comboWin=Math.max(0,f.comboWin-dt);f.dashT=Math.max(0,f.dashT-dt);
  if(f.dashT<=0)f.dashing=false;
  f.flash=Math.max(0,f.flash-dt*5);
  f.timeWarp=Math.max(0,(f.timeWarp||0)-raw);f.surgeT=Math.max(0,(f.surgeT||0)-dt);wrathTick(f,dt);
  // position history for Rewind (last ~3.2s)
  if(state==='play'){
    if(!f.hist)f.hist=[];
    f.hist.push({x:f.pos.x,z:f.pos.z,y:f.y,t:simT});
    while(f.hist.length>1&&simT-f.hist[0].t>3.25)f.hist.shift();
  }
  const w=wishVec();
  const a=f.act,A=a&&a.A,u=a?a.t/a.dur:0;
  const stunned=f.stun>0;
  slideCore(f,dt,stunned,w);medTick(f,dt,stunned);
  if(DM())dmUpdate(f,dt,stunned,w);
  const inHit=A&&!A.pulse&&u>=A.h0&&u<A.h1;                     // only the actual hit frames are committed
  const canCancel=!a||(A&&(A.pulse?u>=A.h1:!inHit))||(!A&&f.stun<=0);
  // dash (can cancel recovery)
  if(buf.dash>0&&!stunned&&f.dashCD<=0&&f.dashT<=0&&(canCancel||A)&&!(A&&A.pulse)){buf.dash=0;startDash()}
  // shatter
  if(buf.pulse>0&&!stunned&&f.pulseCD<=0&&canCancel&&f.dashT<=0){buf.pulse=0;doPulseStart()}
  // sword / kick, with combo chaining
  if(!stunned&&f.dashT<=0){
    const chainOK=!f.act||(A&&u>=A.chain)||(!A&&f.stun<=0);
    if(buf.atk>0&&chainOK){
      buf.atk=0;
      const chaining=(f.act&&A&&A.key[0]==='p'&&A.key!=='pulse')||f.comboWin>0;
      const stage=chaining?(f.stage%3)+1:1;
      f.stage=stage;playerAttack('p'+stage);
    }
  }
  // jump
  if(buf.jump>0&&!stunned&&!(f.act&&A&&A.pulse)){
    if(f.y<=.02||f.coyote>0){f.vy=JUMP;f.jumps=1;f.coyote=0;buf.jump=0;Snd.play('jump');dust(f.pos.x,f.pos.z,5,.8);f.jumpK=1;dmSpend('jump');dmTakeoff(f)}
    else if(f.jumps<2){f.vy=JUMP2;f.jumps=2;buf.jump=0;dmSpend('jump2');Snd.play('jump');ringFx(f.pos.x,f.pos.z,.3,1.6,.3,0x8fd3ff,.6,f.y+.05)}
  }
  // horizontal movement
  let mx=0,mz=0;
  const a2=f.act,A2=a2&&a2.A,u2=a2?a2.t/a2.dur:0;
  if(f.dashT>0){
    const k=f.dashT/DASH_T,sp=DASH_V*(.35+.65*k);
    mx=f.dashDir.x*sp;mz=f.dashDir.z*sp;
    emit(f.pos.x,1+rnd(-.5,.5),f.pos.z,0,0,0,.35,1.2,.3,.35,.7,1,.4,0,0);
  }else if(!stunned){
    const mult=A2?(A2.pulse?0:(u2<A2.h0?.6:u2<A2.h1?.32:.9)):1;
    const dsp=(DM()?dmSpeed(f):1)*(f.medT>0?.55:1)*slideRecMul(f)*(f.wrathT>0?1.08:1);
    mx=w.x*w.m*f.S.speed*mult*dsp*(f.surgeT>0?1.15:1);mz=w.z*w.m*f.S.speed*mult*dsp*(f.surgeT>0?1.15:1);
    {const mv=dmMove(f,mx,mz,w,dt);mx=mv[0];mz=mv[1]}
    if(f===P){f.aimT=bowHeld?.8:Math.max(0,(f.aimT||0)-dt);
      if(f.aimT>0)camManual=Math.max(camManual,.5);}                  // the view holds still while you fight
    const aiming=f===P&&f.aimT>0;
    f.back=aiming&&w.m>.1&&(w.x*Math.sin(f.yaw)+w.z*Math.cos(f.yaw))<-.3;
    if(f.back){mx*=.75;mz*=.75}
    if((!f.act||aiming)&&!f.sliding&&!f.blocking){if(aiming)f.yawT=Math.atan2(Math.sin(camYaw),Math.cos(camYaw));else if(w.m>.1)f.yawT=Math.atan2(w.x,w.z)}
    // soft aim assist: during the wind-up the swing keeps tracking its target, so a moving enemy is not missed by a few degrees
    if(f.act&&f.act.A&&!f.act.A.pulse&&!f.act.A.fin&&!f.act.A.backstab&&f.act.t/f.act.dur<f.act.A.h0){
      let tg=f===P?null:validLock()?lockE:bestTarget(Math.sin(f.yaw),Math.cos(f.yaw),4.5);
      if(tg&&!validLock()&&((tg.pos.x-f.pos.x)*Math.sin(f.yaw)+(tg.pos.z-f.pos.z)*Math.cos(f.yaw))<.9*Math.hypot(tg.pos.x-f.pos.x,tg.pos.z-f.pos.z))tg=null;
      if(tg){turnToward(f,Math.atan2(tg.pos.x-f.pos.x,tg.pos.z-f.pos.z),10*dt);f.yawT=f.yaw}
    }
  }
  // smooth acceleration: quick to get going, a touch longer to stop, and less grip in the air (CODM-style weight)
  if(f.mvx===undefined){f.mvx=0;f.mvz=0}
  if(f.dashT>0||f.sliding){f.mvx=mx;f.mvz=mz}
  else{
    const want=Math.hypot(mx,mz),has=Math.hypot(f.mvx,f.mvz),gnd=onFloor(f);
    const rate=want>.1?(gnd?(want>has?11:13):7):(gnd?15:4);
    const k=1-Math.exp(-rate*dt);
    f.mvx+=(mx-f.mvx)*k;f.mvz+=(mz-f.mvz)*k;
    mx=f.mvx;mz=f.mvz;
  }
  const wet=inFlood(f.pos.x,f.pos.z)&&f.y<.2&&f.dashT<=0?.6:1;
  const spx=f.pos.x,spz=f.pos.z,six=(mx*wet+f.vel.x)*dt,siz=(mz*wet+f.vel.z)*dt;
  slide(f.pos,six,siz,.45);
  const dk=Math.exp(-DRAG*dt);f.vel.x*=dk;f.vel.z*=dk;
  f.spd=damp(f.spd,Math.hypot(mx,mz)*(f.dashT>0?.4:1),14,dt);
  if(!f.act&&f.dashT<=0&&!f.blocking)f.yaw+=angDiff(f.yaw,f.yawT)*Math.min(1,(f.sliding?9:DM()?30:18)*dt);
  // vertical
  f.vy-=GRAV*(f.vy<0?1.25:1)*(f.jumps===2&&Math.abs(f.vy)<5?.45:1)*(Math.abs(f.vy)<3.2?.72:1)*dt;f.y+=f.vy*dt;   // a little hang at the top of the arc
  f.airSafe=f.jumps===2&&f.y>2.1&&!f.dead&&!DM();
  if(f.airSafe){
    if(Math.random()<dt*40)emit(f.pos.x+rnd(-.5,.5),f.y+rnd(.2,1.8),f.pos.z+rnd(-.5,.5),0,rnd(-.2,.6),0,.5,.22,.03,.55,.85,1.6,.8,0,0);
    tipOnce(128,'High in the air, nothing can touch you. Double jump to dodge anything.');
  }
  const gh=groundAt(f.pos.x,f.pos.z,f.y);
  f.wasAir=f.y>gh+.05;
  if(f.y<=gh&&f.vy<=0){
    if(f.wasAirPrev&&f.vy<-9){Snd.play('land');dust(f.pos.x,f.pos.z,7,1)}
    if(f.wasAirPrev&&f.vy<-5){f.landK=Math.min(1,-f.vy/24);f.vel.x*=.8;f.vel.z*=.8;if(save.shake&&f.vy<-14)shake=Math.min(1,shake+.08)}
    if(DM()&&f.wasAirPrev)f.landT=0;
    f.y=gh;f.vy=0;f.jumps=0;f.coyote=.1;
  }else f.coyote=Math.max(0,f.coyote-dt);
  f.wasAirPrev=f.y>gh+.05;
  // bounds
  resolveObs(f.pos,f.y,.45);resolveGrid(f.pos,.45);
  if(f.sliding)slideWall(f,spx,spz,six,siz);
  // acts
  tickAct(f,dt,playerActive,playerFire,playerEnd);
  // target hint
  f.target=bestTarget(Math.sin(f.yaw),Math.cos(f.yaw),11);
  animateFighter(f,dt);
  dmPose(f);
}

/* ---------------------------------------------------------------------
   ENEMIES
   --------------------------------------------------------------------- */
function makeCannonProp(x,z,tx,tz){
  const iron=new THREE.MeshStandardMaterial({color:0x2a2622,metalness:.8,roughness:.5}),brass=new THREE.MeshStandardMaterial({color:0x9a7a3a,metalness:.85,roughness:.35}),wood=new THREE.MeshStandardMaterial({color:0x4a3220,roughness:.9});
  const g=new THREE.Group();
  const barrel=new THREE.Mesh(new THREE.CylinderGeometry(.3,.4,2.0,14),iron);barrel.rotation.x=Math.PI/2-.12;barrel.position.set(0,1.0,.5);g.add(barrel);
  const band=new THREE.Mesh(new THREE.CylinderGeometry(.42,.42,.18,14),brass);band.rotation.x=Math.PI/2-.12;band.position.set(0,1.0,.15);g.add(band);
  const carriage=new THREE.Mesh(new THREE.BoxGeometry(1.1,.35,1.8),wood);carriage.position.set(0,.55,0);g.add(carriage);
  for(const sx of [-.65,.65]){const w=new THREE.Mesh(new THREE.CylinderGeometry(.55,.55,.16,16),wood);w.rotation.z=Math.PI/2;w.position.set(sx,.55,-.1);g.add(w)}
  g.position.set(x,0,z);g.rotation.y=Math.atan2(tx-x,tz-z);worldGroup.add(g);g.userData.cannon=true;return g;
}
function placeGunner(e,room){
  const posts=[[.4,.4],[-.4,.4],[.4,-.4],[-.4,-.4]],k=(room.gunnerN=(room.gunnerN||0))%4;room.gunnerN++;
  let p=rp(room,posts[k][0],posts[k][1]);const c=rp(room,0,0);
  if(blockedAt(p.x,p.z)){const q={x:p.x,z:p.z};snapOpen(q,.8);p={x:q.x,z:q.z}}
  e.pos.x=p.x;e.pos.z=p.z;e.yaw=e.yawT=Math.atan2(c.x-p.x,c.z-p.z);e.post={x:p.x,z:p.z};
  const dx=c.x-p.x,dz=c.z-p.z,l=Math.hypot(dx,dz)||1;
  e.cannon=makeCannonProp(p.x+dx/l*1.3,p.z+dz/l*1.3,c.x,c.z);
}
function attachShield(e){
  const mat=new THREE.MeshStandardMaterial({color:0x9a8a5c,metalness:.85,roughness:.35,emissive:0xffd37a,emissiveIntensity:0});
  const disc=new THREE.Mesh(new THREE.CylinderGeometry(.62,.62,.09,22),mat);
  const boss=new THREE.Mesh(new THREE.SphereGeometry(.16,10,8),mat);
  const g=new THREE.Group();disc.rotation.x=Math.PI/2;boss.position.z=.07;g.add(disc);g.add(boss);
  g.position.set(SHIELD_OFS.x,SHIELD_OFS.y,SHIELD_OFS.z);g.rotation.set(SHIELD_OFS.rx,SHIELD_OFS.ry,SHIELD_OFS.rz);
  e.rig.chest.add(g);e.shield=g;e.shieldMat=mat;e.shieldK=0;
}
const SHIELD_OFS={x:.42,y:.12,z:.45,rx:0,ry:0,rz:0};      // braced on the chest, left of centre, facing forward
function spawnEnemy(type,x,z,tier,room){
  const cfg=type==='boss'?Object.assign({},CFG.boss,LV.boss):CFG[type],e=makeFighter(cfg.style);
  const hpv=Math.round((cfg.boss?cfg.hp:Math.round(cfg.hp*LV.hp))*((NET.role==='host'&&NET.started)?(cfg.boss?1+.8*(NET.n-1):1+.1*(NET.n-1)):1));
  Object.assign(e,{type,cfg,state:'spawn',spawnT:0,spawnDur:cfg.boss?2.0:.95,hp:hpv,maxHp:hpv,poise:cfg.poise,callCD:cfg.call?5:99,
    cd:rnd(.8,1.8)+(cfg.boss?1:0),stunT:0,stagCD:0,token:false,tokenT:0,strafe:Math.random()<.5?-1:1,strafeT:rnd(1,2.5),
    queue:[],lastHit:-99,deadT:0,phase2:false,speedMul:1,shattered:false});
  e.pos.set(x,0,z);e.yaw=e.yawT=Math.PI;e.grow=.02;
  if(cfg.guard)attachShield(e);
  enemies.push(e);
  if(room)e.room=room;
  if(tier)applyTier(e,tier);
  if(cfg.fear&&simT-(cfg._t||-99)>25){cfg._t=simT;toast(cfg.title,'#ff4060');showTip('The old fear of '+cfg.fear+' has found you.',3800)}
  // arrival effect: a column of mirror light
  const col=e.st.glow;
  for(let i=0;i<26;i++)emit(x+rnd(-.6,.6),rnd(0,4.5),z+rnd(-.6,.6),0,rnd(.5,2),0,rnd(.5,.9),.6,.1,...hex(col),.8,0,.5);
  ringFx(x,z,2.4,.3,e.spawnDur,col,.9);lightFlash(x,2,z,col,70);Snd.play('spawn');
  if(NET.role==='host'&&NET.started){e.nid=++NET.eid;NET.eById[e.nid]=e;toAll('sp',{n:e.nid,t:type,x:r2(x),z:r2(z),tier:tier||0,r:room?room.id:-1,hp:e.hp,mh:e.maxHp})}
  return e;
}
function releaseToken(e){if(e.token){e.token=false;tokensUsed=Math.max(0,tokensUsed-1)}e.tokenT=0}

function damageEnemy(e,dmg,o){
  if(e.isRemote)return pvpHit(e,dmg,o);
  if(e.state!=='live'||tricked(e,o))return false;
  if(TWIST===2&&!NET.started)dmg*=1.4;
  // SHIELD: blocks normal strikes from the front while it is not attacking or staggered.
  // Heavy blows (3rd hit, Shatter, hook, backstab...) and anything from the flank or back get through;
  // enough blocked hits break the guard and daze it.
  if(e.cfg.guard&&!o.noGuard&&!o.heavy&&e.stunT<=0&&!(e.act&&e.act.A)){
    const fx=Math.sin(e.yaw),fz=Math.cos(e.yaw);
    if(fx*(-o.dx)+fz*(-o.dz)>.3){
      if(simT-(e.lastBlock||-99)>2.5)e.guardHits=0;
      e.lastBlock=simT;e.guardHits=(e.guardHits||0)+1;e.shieldK=1;
      const hx=e.pos.x-o.dx*.9,hy=e.y+1.3*e.scale,hz=e.pos.z-o.dz*.9;
      sparks(_v.set(hx,hy,hz),-o.dx,-o.dz,12,0xffe0a0,8);Snd.play('hit',false);
      if(!o.remote){hitStop=Math.max(hitStop,.05);shake=Math.min(1,shake+.12)}
      floater(hx,hy+.8,hz,'Blocked','#cfd6e0',1);
      if(!o.remote)tipOnce(512,'Shields block normal strikes from the front. Flank it, hit it heavy, or hook it.');
      if(e.guardHits>=4){
        e.guardHits=0;e.poise=e.cfg.poise;e.stunT=1.8;e.dazed=true;endAct(e);releaseToken(e);e.queue.length=0;
        startAct(e,'hurt',1.8,null,.04);e.cd=Math.max(e.cd,.9);
        floater(e.pos.x,e.y+2.6*e.scale,e.pos.z,'Guard Broken','#ffd36b',1.2);
        sparks(_v.set(e.pos.x,e.y+1.3*e.scale,e.pos.z),o.dx,o.dz,28,0xffd36b,12);shake=Math.min(1,shake+.35);
      }
      return true;
    }
  }
  if(e.net)netDmg(e,dmg,o);
  let d=dmg,counter=false;
  if(e.act&&e.act.A&&e.act.t/e.act.dur<e.act.A.h0){d*=1.35;counter=true}
  if(P.wrathT>0&&!o.noWrath&&!o.remote){d*=1.5;P.hp=Math.min(P.maxHp,P.hp+d*.18)}   // Wrath: +50% damage, heal as you hit
  e.hp-=d;e.flash=1;e.lastHit=simT;e.hitSq=Math.max(e.hitSq||0,o.heavy?.16:.08);
  // hit feedback
  const hx=e.pos.x,hy=e.y+1.25*e.scale,hz=e.pos.z;
  const col=o.color||0xcfe8ff;
  sparks(_v.set(hx,hy,hz),o.dx,o.dz,o.heavy?28:14,col,o.heavy?12:9);
  slashMark(_v.set(hx-o.dx*.3,hy,hz-o.dz*.3),(o.roll||0)+rnd(-.3,.3),o.heavy?3.4:2.4,col);
  lightFlash(hx,hy+.5,hz,o.heavy?0xffe0a0:0xbfe6ff,o.heavy?95:50);
  Snd.play('hit',!!o.heavy);
  if(!o.remote){hitStop=Math.max(hitStop,o.heavy?.14:.065);shake=Math.min(1,shake+(o.heavy?.45:.2));haptic(o.heavy?[22,16,30]:12);fovKick=Math.min(fovKick,o.heavy?-3:-1.2);camKick.x+=o.dx*(o.heavy?.36:.17);camKick.z+=o.dz*(o.heavy?.36:.17)}
  floater(hx,hy+.9,hz,String(Math.round(d)),o.crit?'#ff7d96':counter?'#ffd36b':(o.heavy?'#ffffff':'#bfe6ff'),counter||o.heavy||o.crit?1.35:1);
  if(o.crit)floater(hx,hy+1.6,hz,'Critical','#ff7d96',.85);
  else if(counter)floater(hx,hy+1.5,hz,'Counter','#ffd36b',.85);
  // combo
  if(!o.remote){combo++;comboT=2.6;maxCombo=Math.max(maxCombo,combo);comboPop=true}
  // poise / stagger
  const attacking=!!(e.act&&e.act.A);
  let stagger=false;
  if(o.heavy)stagger=!e.cfg.boss||e.stagCD<=0;
  else if(!attacking&&!e.cfg.armor)stagger=true;
  else{e.poise-=d*(o.poiseMul||1);if(e.poise<=0)stagger=true}
  const kbk=stagger?1:.25;
  e.vel.x+=o.dx*(o.kb||6)*DRAG*.4*kbk;e.vel.z+=o.dz*(o.kb||6)*DRAG*.4*kbk;
  addHitMarker(e,e.hp<=0);
  if(e.hp<=0){if(e.net)e.hp=1;else{killEnemy(e,o);return true}}
  if(stagger){
    e.poise=e.cfg.poise;if(e.cfg.boss)e.stagCD=8;
    e.stunT=Math.max(e.stunT>0?e.stunT:0,.3,o.stun||.3);                 // a light follow-up never cuts a daze short
    e.dazed=e.stunT>=.8;
    if(e.dazed&&e.stunT<1.5)e.stunT=1.5;                                // a real daze lasts long enough to react and finish it
    endAct(e);releaseToken(e);e.queue.length=0;
    startAct(e,'hurt',Math.max(.4,e.stunT),null,.04);
    e.cd=Math.max(e.cd,.7);
    if(o.launch&&!e.cfg.boss){e.vy=7.5}
  }
  return true;
}
function killEnemy(e,o){
  if(NET.role==='host'&&e.nid)toAll('ek',{n:e.nid,dx:o.dx||0,dz:o.dz||0});
  e.state='dead';e.deadT=0;kills++;
  if(e.cannon){e.cannon.traverse(n=>{if(n.material&&n.material.color&&!n.material.userData.dim){n.material=n.material.clone();n.material.userData.dim=1;n.material.color.multiplyScalar(.3)}});burst(_v.set(e.pos.x,1,e.pos.z),30,0x555555,4,1,.9)}   // the silenced cannon goes dark
  if(e.mod==='volatile'){volBlasts.push({x:e.pos.x,z:e.pos.z,t:.9,r:3.3});ringFx(e.pos.x,e.pos.z,.2,3.4,.9,0xff4060,.9)}   // Volatile: a telegraphed blast
  coinFor(e);onKill(e,o);
  endAct(e);releaseToken(e);e.queue.length=0;
  const fireKill=P.sw&&P.sw.killFx==='burn';
  e.fireKill=fireKill;
  startAct(e,'dead',fireKill?1.15:.5,null,.05);
  e.vel.x+=(o.dx||0)*14;e.vel.z+=(o.dz||0)*14;
  Snd.play('die');
  if(!o.remote){hitStop=Math.max(hitStop,.13);shake=Math.min(1,shake+.5)}
  if(fireKill){
    burst(_v.set(e.pos.x,1.1*e.scale,e.pos.z),40,0xff6020,10,.7,.9);
    ringFx(e.pos.x,e.pos.z,.4,2.8,.45,0xff6020,1);
    lightFlash(e.pos.x,1.5,e.pos.z,0xff6020,100);
    floater(e.pos.x,2.2,e.pos.z,'Burned','#ff8a40',1.1);
  }else{
    burst(_v.set(e.pos.x,1.1*e.scale,e.pos.z),26,e.st.glow,6,.5,.8);
  }
  if(P.S.leech&&!P.dead){P.hp=Math.min(P.S.maxHp,P.hp+P.S.leech);floater(P.pos.x,2.3,P.pos.z,'+'+P.S.leech,'#7dffc0',.9)}
  if(e.cfg.boss)bossDown();
  else if(e.tier)dropOrb(e.pos.x,e.pos.z,e.tier>1?30:14);
  else if(Math.random()<.2)dropOrb(e.pos.x,e.pos.z,8);
}
function bossDown(){
  slowT=2.6;flashA=1;bossKilled=true;
  for(const e of enemies)if(e.state==='live'||e.state==='spawn'){
    e.state='dead';e.deadT=0;endAct(e);releaseToken(e);startAct(e,'dead',.5,null,.05);burst(_v.set(e.pos.x,1,e.pos.z),20,e.st.glow,5,.5,.7);
  }
  if(enc){enc.q.length=0}
  if(relicsHeld>=relicsNeeded){endWin=true;endTimer=3.4;Snd.play('win')}
  else{
    endWin=false;endTimer=-1;Snd.play('boss');
    toast('Fragments missing','#ff8aa0');
    showTip('Nightmare slain — but the path is sealed. Search the side halls for every fragment ('+relicsHeld+'/'+relicsNeeded+').');
  }
}
function enemyStart(e,k){
  const A=ATK[k];e.curAtk=k;
  startAct(e,A.pose,A.dur,A,.08);
  e.trail.setColor(e.st.glow);
}
const minions=()=>enemies.filter(o=>!o.cfg.boss&&(o.state==='live'||o.state==='spawn')).length;
function bossPick(e,d){
  const c=e.cfg,p2=e.phase2||c.aggr,r=Math.random();
  if(c.call&&e.callCD<=0&&minions()<3&&r<.6){e.callCD=13;return 'b_call'}
  if(d>8)return pick(c.dashBias?['b_dash','b_dash','b_shock']:(p2?['b_dash','b_shock','b_dash']:['b_dash','b_shock']));
  if(p2&&c.spin&&r<.28)return 'b_spin';
  if(r<.58)return 'b_c1+b_c2+b_c3';
  if(r<.8)return 'b_shock';
  return 'b_c1+b_c2';
}
/* slashes, claws and thrusts travel at body height: a fast slide goes under them.
   Overhead slams, shockwave rings and the boss spin do NOT get ducked: jump or dash those. */
const canDuck=A=>!A.shock&&!A.spin&&(A.pose==='slashRL'||A.pose==='slashLR'||A.pose==='thrust');
function slideDuck(e,A){
  RS.slips++;
  floater(P.pos.x,2.5,P.pos.z,'Slipped','#ffb36b',1.15);
  ringFx(P.pos.x,P.pos.z,.3,2.4,.35,0xffb36b,.8);
  sparks(_v.set(P.pos.x,.25,P.pos.z),-P.slideDir.x,-P.slideDir.z,6,0xffc27a,5);
  P.pulseCD=Math.max(0,P.pulseCD-1.2);                                  // a clean slip shaves time off Shatter
  P.slideJolt=Math.max(P.slideJolt||0,.25);Snd.play('perfect');
}
function enemyActive(e,A,a){
  if(a.hit.has('P')||state!=='play'||!A.reach)return;
  for(let i=afterimages.length-1;i>=0;i--){
    const c=afterimages[i];if(c.kind!=='ice')continue;
    const cx=c.x-e.pos.x,cz=c.z-e.pos.z,cd=Math.hypot(cx,cz);
    if(cd<=A.reach+.2){
      if(A.arc<6&&Math.abs(angDiff(e.yaw,Math.atan2(cx,cz)))>A.arc/2+.15)continue;
      a.hit.add('P');explodeIceAt(i);return;
    }
  }
  const dx=P.pos.x-e.pos.x,dz=P.pos.z-e.pos.z,d=Math.hypot(dx,dz);
  if(P.dashT>0&&d<=A.reach+2.4){a.hit.add('P');perfectDodge(e);return}
  if(d>A.reach+.15)return;                 // the blade has to actually reach you
  if(A.arc<6&&Math.abs(angDiff(e.yaw,Math.atan2(dx,dz)))>A.arc/2)return;
  if(P.y-e.y>1.2)return;
  a.hit.add('P');
  if(P.sliding&&canDuck(A)&&slideRatio(P)>.38){slideDuck(e,A);return}
  if(P.iframes>0){if(P.dashT>0)perfectDodge(e);return}
  hurtT(canDuck(A)?'slash':'slam',A.dmg*LV.dmg*(e.dmgMul||1),e.pos,A.kbP||7);
}
const mortars=[];
function fireMortar(e,A){
  const m=A.mortar,t=e.lastTip||e.pos;
  // aimed slightly ahead of where you are running: a straight sprint gets hit, a turn, a dash or a jump does not
  let tx=P.pos.x+P.mom.x*.4,tz=P.pos.z+P.mom.z*.4;if(blockedAt(tx,tz)){tx=P.pos.x;tz=P.pos.z}
  mortars.push({x:tx,z:tz,x0:t.x,y0:Math.max(1,t.y||1),z0:t.z,t:0,T:m.delay,r:m.r,dmg:m.dmg*LV.dmg*(e.dmgMul||1)});
  ringFx(tx,tz,.2,m.r,m.delay,0xff7a30,.9);Snd.play('shoot');burst(_v.set(t.x,Math.max(1,t.y||1),t.z),14,0xffa040,5,.3,.6);
}
function tickMortars(dt){
  for(let i=mortars.length-1;i>=0;i--){
    const b=mortars[i];b.t+=dt;const u=Math.min(1,b.t/b.T);
    const x=b.x0+(b.x-b.x0)*u,z=b.z0+(b.z-b.z0)*u,y=b.y0*(1-u)+Math.sin(u*Math.PI)*5;       // the shell flies in an arc
    if(Math.random()<dt*70)burst(_v.set(x,y,z),1,0xff8a30,2,.35,.5);
    if(b.t<b.T)continue;
    mortars.splice(i,1);
    burst(_v.set(b.x,.6,b.z),50,0xff7a30,10,.6,.9,.4);ringFx(b.x,b.z,.3,b.r+.6,.3,0xffd080,1);lightFlash(b.x,1.5,b.z,0xff7a30,140);shake=Math.min(1,shake+.3);Snd.play('pulse');
    if(Math.hypot(P.pos.x-b.x,P.pos.z-b.z)<b.r&&P.y<1.2&&!P.dead&&P.iframes<=0){hurtT('shell',b.dmg,{x:b.x,z:b.z},9);missionStat.shellHits++}
    for(const en of enemies){                                          // friendly fire: lure enemies into the shells
      if(en.state!=='live')continue;
      const dx=en.pos.x-b.x,dz=en.pos.z-b.z,d=Math.hypot(dx,dz);
      if(d<b.r)damageEnemy(en,25,{dx:dx/(d||1),dz:dz/(d||1),stun:1,kb:8,heavy:true,noWrath:true,noGuard:true,color:0xff7a30});
    }
  }
}
function enemyFire(e,A){
  if(A.mortar){fireMortar(e,A);return}
  if(A.call){
    for(let k=0;k<2;k++)if(minions()<4){const p=spawnPoint((enc&&enc.room)||curRoom||rooms[LAY.B],false);spawnEnemy('echo',p.x,p.z)}
    shake=Math.min(1,shake+.4);Snd.play('boss');return;
  }
  if(A.proj){
    const t=e.lastTip,dx=P.pos.x-t.x,dz=P.pos.z-t.z,l=Math.hypot(dx,dz)||1;
    spawnProjectile(t.x,Math.max(1,t.y),t.z,dx/l,dz/l,A.proj.speed,A.proj.dmg*LV.dmg*(e.dmgMul||1),e.st.glow);Snd.play('shoot');return;
  }
  Snd.play('swing',A.dmg>=18);
  if(A.shock)fireShock(e,A,'e');
}
function enemyEnd(e,A){
  if(!A)return;
  if(e.queue.length){enemyStart(e,e.queue.shift());return}
  releaseToken(e);
  const c=e.cfg;e.cd=rnd(c.cd[0],c.cd[1])*(e.phase2?.7:1);
}
function updateEnemy(e,dt){
  const c=e.cfg;
  if(e.state==='spawn'){
    e.spawnT+=dt;const k=clamp(e.spawnT/e.spawnDur,0,1);
    e.grow=Math.max(.02,eOut(k));e.flash=(1-k)*.7;
    e.rig.ringMat.opacity=.55+(1-k)*.6;
    const dx=P.pos.x-e.pos.x,dz=P.pos.z-e.pos.z;e.yaw=Math.atan2(dx,dz);
    if(k>=1){e.state='live';e.grow=1;e.flash=0;if(c.boss){toast(c.name,'#ff4060')}}
    animateFighter(e,dt);return;
  }
  if(e.state==='dead'){
    e.deadT+=dt;holdAct(e,dt);
    const burn=!!e.fireKill;
    e.fall=eOut(clamp(e.deadT/(burn?.9:.45),0,1));
    e.flash=Math.max(0,e.flash-dt*3);
    e.vel.multiplyScalar(Math.exp(-DRAG*.7*dt));slide(e.pos,e.vel.x*dt,e.vel.z*dt,.5);
    e.vy-=GRAV*dt;e.y=Math.max(0,e.y+e.vy*dt);if(e.y<=0)e.vy=0;
    e.rig.ringMat.opacity=Math.max(0,.55-e.deadT);
    if(burn){
      // rising fire + char while the killing animation plays
      if(Math.random()<dt*28)emit(e.pos.x+rnd(-.4,.4),e.y+rnd(.3,1.8)*e.scale,e.pos.z+rnd(-.4,.4),rnd(-.3,.3),rnd(.8,2.2),rnd(-.3,.3),.5,.45,.05,1,.35,.08,.9,0,0);
      e.rig.root.traverse(o=>{
        if(!o.isMesh||!o.material||!o.material.color)return;
        const t=clamp(e.deadT/1.05,0,1);
        o.material.color.lerp(new THREE.Color(0x1a0804),t*.15);
        if(o.material.emissive){o.material.emissive.setRGB(1*t,.25*t,.05*t);o.material.emissiveIntensity=.2+t*1.4}
      });
    }
    if(e.deadT>(burn?.85:.95)&&!e.shattered){
      e.shattered=true;
      const p=_v.set(e.pos.x,.7*e.scale,e.pos.z);
      if(burn){
        burst(p,c.boss?110:70,0xff6020,12,.85,1.1,.9);sparks(p,0,0,40,0xffc040,14,.25);
        ringFx(e.pos.x,e.pos.z,.5,c.boss?8:4.2,.55,0xff6020,1);lightFlash(e.pos.x,1.5,e.pos.z,0xff6020,130);
        Snd.play('pulse');
      }else{
        burst(p,c.boss?90:46,e.st.glow,8,.7,1,.8);sparks(p,0,0,26,0xffffff,10,.2);
        ringFx(e.pos.x,e.pos.z,.4,c.boss?7:3.2,.5,e.st.glow,.8);lightFlash(e.pos.x,1.5,e.pos.z,e.st.glow,80);
      }
    }
    if(e.shattered)e.grow=Math.max(0,1-(e.deadT-(burn?.85:.95))/(burn?.4:.25));
    animateFighter(e,dt,true);
    if(e.deadT>(burn?1.45:1.25)){destroyFighter(e);enemies.splice(enemies.indexOf(e),1)}
    return;
  }
  // ---- live ----
  if(e.net){updateProxyLive(e,dt);return}
  e.flash=Math.max(0,e.flash-dt*5);
  if(e.shieldK>0){e.shieldK=Math.max(0,e.shieldK-dt*6);e.shieldMat.emissiveIntensity=e.shieldK*1.6}
  e.cd-=dt;e.stunT-=dt;e.stagCD-=dt;e.callCD-=dt;
  e.glow=Math.max(0,e.glow-dt*5);
  if(c.boss&&!e.phase2&&e.hp<e.maxHp*.5){
    e.phase2=true;e.speedMul=1.2;toast('It remembers you','#ff4060');Snd.play('boss');shake=1;flashA=.5;
    for(let k=0;k<2;k++){const p=spawnPoint((enc&&enc.room)||curRoom||rooms[LAY.B],false);spawnEnemy('echo',p.x,p.z)}
  }
  const dx=P.pos.x-e.pos.x,dz=P.pos.z-e.pos.z,d=Math.hypot(dx,dz)||.001,nx=dx/d,nz=dz/d;
  const toYaw=Math.atan2(nx,nz);
  let sx=0,sz=0;
  const a=e.act;
  if(!(a&&a.A)){e.rig.ringMat.opacity=.55;hideTele(e)}
  if(a&&a.A){
    const u=a.t/a.dur,A=a.A;
    if(u<A.h0&&A.call){e.glow=Math.max(e.glow,u/A.h0)}
    else if(u<A.h0&&A.proj){setTele(e,.14,Math.min(d,18),u/A.h0);e.glow=Math.max(e.glow,u/A.h0)}
    else if(u<A.h0){
      const circ=A.arc>=6||A.shock&&A.shock.center;
      setTele(e,circ?6.4:Math.min(A.arc,3.2),circ?(A.shock&&A.shock.center?Math.min(A.shock.r,7):A.reach):A.reach+.4,u/A.h0,A);
      e.glow=Math.max(e.glow,u/A.h0);
      e.rig.ringMat.opacity=.55+.6*u/A.h0;
      tipOnce(4,'Warning zones show incoming strikes. Amber: slide under it. Red: jump or dash!');
    }else{hideTele(e);e.rig.ringMat.opacity=.55}
    if(u<A.h0*.7)turnToward(e,toYaw,c.turn*dt);
  }else if(!a&&e.stunT<=0&&state==='play'){
    turnToward(e,toYaw,c.turn*1.4*dt);
    const maxA=maxAttackers();
    if(!e.token&&e.cd<=0&&d<c.orbit+4&&tokensUsed<maxA){e.token=true;tokensUsed++;e.tokenT=0}
    if(e.token){
      e.tokenT+=dt;
      if(d>c.engage*.92){sx=nx*c.speed*e.speedMul;sz=nz*c.speed*e.speedMul}
      else if(c.ranged&&d<c.engage*.5){sx=-nx*c.speed;sz=-nz*c.speed}
      else if(e.cd<=0&&Math.abs(angDiff(e.yaw,toYaw))<.6){
        let k=c.boss?bossPick(e,d):pick(c.atks);
        const chain=k.split('+');e.queue=chain.slice(1);enemyStart(e,chain[0]);
      }
      // boss dash/shock attacks start from range
      if(c.boss&&d>7&&e.cd<=0&&!e.act){const k=bossPick(e,d).split('+');e.queue=k.slice(1);enemyStart(e,k[0])}
      if(e.tokenT>6)releaseToken(e);
    }else{
      e.strafeT-=dt;if(e.strafeT<=0){e.strafe=Math.random()<.5?-1:1;e.strafeT=rnd(1.4,3.2)}
      const tx=-nz*e.strafe,tz=nx*e.strafe;
      let rad=0;if(d>c.orbit+1)rad=1;else if(d<c.orbit-1.3)rad=-.9;
      sx=(tx*.65+nx*rad)*c.speed*.7*e.speedMul;sz=(tz*.65+nz*rad)*c.speed*.7*e.speedMul;
    }
  }
  // integrate
  slide(e.pos,(sx+e.vel.x)*dt,(sz+e.vel.z)*dt,.55);
  const dk=Math.exp(-DRAG*dt);e.vel.x*=dk;e.vel.z*=dk;
  e.spd=damp(e.spd,Math.hypot(sx,sz),10,dt);
  // separation from other fighters
  for(const o of enemies){
    if(o===e||o.state==='dead')continue;
    const ox=e.pos.x-o.pos.x,oz=e.pos.z-o.pos.z,od=Math.hypot(ox,oz),min=1.25*(e.scale+o.scale)/1.9;
    if(od<min&&od>.001){const p=(min-od)*.5;e.pos.x+=ox/od*p;e.pos.z+=oz/od*p}
  }
  if(d<.9){e.pos.x-=nx*(.9-d)*.8;e.pos.z-=nz*(.9-d)*.8}
  clampEnemy(e);
  resolveObs(e.pos,e.y,.55);
  if(e.vy!==0||e.y>0){e.vy-=GRAV*dt;e.y+=e.vy*dt;if(e.y<=0){e.y=0;e.vy=0}}
  tickAct(e,dt,enemyActive,enemyFire,enemyEnd);
  animateFighter(e,dt);
}

/* ---------------------------------------------------------------------
   ARENAS, PICKUPS
   --------------------------------------------------------------------- */
function dropOrb(x,z,heal){
  const m=new THREE.Mesh(new THREE.IcosahedronGeometry(heal>15?.3:.2,1),new THREE.MeshBasicMaterial({color:new THREE.Color(.5,2,1.3)}));
  m.position.set(x,.9,z);scene.add(m);orbs.push({m,x,z,heal,t:rnd(0,6)});
}
function updateOrbs(dt){
  for(let i=orbs.length-1;i>=0;i--){
    const o=orbs[i];o.t+=dt;o.m.position.y=.9+Math.sin(o.t*3)*.15;o.m.rotation.y=o.t*2;
    if(Math.random()<dt*14)emit(o.x+rnd(-.2,.2),o.m.position.y+rnd(-.2,.2),o.z+rnd(-.2,.2),0,rnd(.2,.9),0,.7,.18,.02,.4,1,.75,.8,0,0);
    if(state==='play'&&Math.hypot(P.pos.x-o.x,P.pos.z-o.z)<1.7){
      P.hp=Math.min(P.maxHp,P.hp+o.heal);Snd.play('pickup');
      floater(P.pos.x,2.2,P.pos.z,'+'+o.heal,'#7dffc0',1.2);burst(_v.set(o.x,1,o.z),18,0x7dffc0,3,.4,.6);
      scene.remove(o.m);o.m.geometry.dispose();orbs.splice(i,1);
    }
  }
}

/* ---------------------------------------------------------------------
   PROJECTILES (the Shardcaster's slow glowing bolts)
   --------------------------------------------------------------------- */
const projGeo=new THREE.SphereGeometry(.24,10,8);
function spawnProjectile(x,y,z,dx,dz,speed,dmg,col){
  const c=hex(col),m=new THREE.Mesh(projGeo,new THREE.MeshBasicMaterial({color:new THREE.Color(c[0]*3,c[1]*3,c[2]*3)}));
  m.position.set(x,y,z);scene.add(m);
  projs.push({m,x,y,z,vx:dx*speed,vz:dz*speed,dmg,col,c,life:4,dodged:false});
}
function updateProjectiles(dt){
  for(let i=projs.length-1;i>=0;i--){
    const p=projs[i];p.life-=dt;
    p.x+=p.vx*dt;p.z+=p.vz*dt;p.m.position.set(p.x,p.y,p.z);
    p.m.scale.setScalar(1+Math.sin(simT*30+i)*.14);
    emit(p.x,p.y,p.z,rnd(-.4,.4),rnd(-.4,.4),rnd(-.4,.4),.35,.4,.05,p.c[0],p.c[1],p.c[2],.7,0,0);
    let dead=p.life<=0||blockedAt(p.x,p.z);
    if(!dead)for(const o of obstacles)if(Math.abs(p.x-o.x)<o.hw&&Math.abs(p.z-o.z)<o.hd&&p.y<o.h){dead=true;break}
    if(!dead&&state==='play'){
      const real=P;
      try{for(const T of hitTargets()){
        P=T;
        const d=Math.hypot(P.pos.x-p.x,P.pos.z-p.z);
        if(!P.isRemote&&tryStrikeIceClones(p.x,p.z,1.1)){dead=true;break}
        else if(d<.85&&!P.airSafe&&Math.abs(p.y-(P.y+1))<1.2){
          if(P.iframes>0){if(P.dashT>0&&!p.dodged){p.dodged=true;perfectDodge()}}
          else{hurtT('bolt',p.dmg,{x:p.x-p.vx*.1,z:p.z-p.vz*.1},5);dead=true;break}
        }
      }}finally{P=real}
    }
    if(dead){sparks(_v.set(p.x,p.y,p.z),0,0,10,p.col,5,.12);scene.remove(p.m);p.m.material.dispose();projs.splice(i,1)}
  }
}

/* ---------------------------------------------------------------------
   SAVE DATA
   --------------------------------------------------------------------- */
const SAVE_KEY='nightmares_v1';
const save={avatar:0,sword:0,unlocked:0,best:{},tips:0,shake:true,gfx:'auto',coins:0,owned:['mirage']};
try{const j=JSON.parse(localStorage.getItem(SAVE_KEY));if(j)Object.assign(save,j)}catch(e){}
function writeSave(){try{localStorage.setItem(SAVE_KEY,JSON.stringify(save))}catch(e){}}
if(!(save.avatar>=0&&save.avatar<AV.length))save.avatar=0;
if(!(save.sword>=0&&save.sword<SWORDS.length))save.sword=0;
if(typeof save.unlocked!=='number'||save.unlocked<0)save.unlocked=0;
if(!save.best||typeof save.best!=='object')save.best={};
if(typeof save.coins!=='number'||save.coins<0)save.coins=0;
if(!Array.isArray(save.owned))save.owned=['mirage',(SWORDS[save.sword]||SWORDS[0]).id];
if(!save.owned.includes((SWORDS[save.sword]||SWORDS[0]).id))save.sword=0;
save.owned=[...new Set(save.owned)];
let avIdx=save.avatar,swIdx=save.sword;

/* ---------------------------------------------------------------------
   HUD / UI
   --------------------------------------------------------------------- */
const el={};
for(const id of['hpFill','hpGhost','hpTxt','hpBar','skillBar','skillFill','skillLab','skillTxt','kills','relics','relicsNeed','prog','you','depthTxt','nodes','boss','bossName','bossFill','bossGhost','combo','comboN','comboBar',
  'setModels','setHud','coop','lobby','swBuy','avCoins','coinHud','stTitle','stText','toast','chamber','chN','chName','hurt','flash','tip','story','title','avatars','levels','boons','pause','end','pstats','endTitle','endMsg','endStats','best','loader',
  'bDash','bPulse','muteBtn','muteIco','joyZone','joyBase','joyKnob','avTabs','avName','avBlurb','avBars','avPerk','swTabs','swName','swBlurb','lvCards','boonCards','boonSub','next','setShake','setGfx','settings'])el[id]=$(id);
const SCREENS=['story','title','avatars','levels','boons','pause','settings','end','coop','lobby'];
function showScreen(id){for(const s of SCREENS)el[s].classList.toggle('on',s===id);if(id==='pause'||id==='settings')refreshModelsBtn()}
function refreshModelsBtn(){el.setModels.style.display='none';el.setModels.textContent='3D models: '+(save.models===false?'Off':MODELS.ready?'On':'Loading…')}
const fmtTime=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
const hexCss=n=>'#'+n.toString(16).padStart(6,'0');
const stars=n=>{n=Math.max(0,Math.min(3,n|0));return '★'.repeat(n)+'☆'.repeat(3-n)};
function retrigger(node,cls){node.classList.remove(cls);void node.offsetWidth;node.classList.add(cls)}
function toast(t,color){el.toast.textContent=t;el.toast.style.setProperty('--c',color||'#8fd3ff');retrigger(el.toast,'show')}
function showChamber(small,name){el.chN.textContent=small;el.chName.textContent=name;retrigger(el.chamber,'show')}
let tipTimer=0;
function showTip(text,ms=2600){el.tip.textContent=text;el.tip.classList.add('on');clearTimeout(tipTimer);tipTimer=setTimeout(()=>el.tip.classList.remove('on'),ms)}
function tipOnce(bit,text){if(save.tips&bit)return;save.tips|=bit;writeSave();showTip(text)}
let lastHpPct=-1,ghostHp=100,lastKills=-1,lastProg=-1,lastDepth='',bossGhost=100,lastHurt=0,lastFlash=0,lastCombo=-1,lastBossName='';
function hudUpdate(raw){
  hitTick(raw);missionHudUpdate();
  {const mt='◈ '+save.coins+'   ✚ '+((P&&P.med)||0);if(coinTxt!==mt){coinTxt=mt;el.coinHud.textContent=mt}const mc=(P&&P.med)||0;if(medShown!==mc){medShown=mc;$('medCnt').textContent=mc}}
  const hpPct=P.hp/P.maxHp*100;
  if(hpPct!==lastHpPct){el.hpFill.style.width=hpPct+'%';el.hpTxt.textContent=Math.ceil(P.hp);el.hpBar.classList.toggle('low',hpPct<30&&hpPct>0);lastHpPct=hpPct}
  const g=hpPct<ghostHp?Math.max(hpPct,ghostHp-raw*28):hpPct;
  if(g!==ghostHp){ghostHp=g;el.hpGhost.style.width=g+'%'}
  if(kills!==lastKills){el.kills.textContent=kills;lastKills=kills}
  if(el.relics){el.relics.parentNode.style.display=FLOW?'none':'';el.relics.textContent=relicsHeld;if(el.relicsNeed)el.relicsNeed.textContent=relicsNeeded}
  const pr=bossKilled?100:relicsHeld/(relicsNeeded+1)*100;
  if(Math.abs(pr-lastProg)>.1){el.prog.style.width=pr+'%';el.you.style.left=pr+'%';lastProg=pr}
  const dt='Level '+(levelIdx+1)+'  ·  '+(enc?(enc.boss?'Final chamber':enc.room.name):(curRoom?curRoom.name:'Corridor'));
  if(dt!==lastDepth){el.depthTxt.textContent=dt;lastDepth=dt}
  const boss=enemies.find(e=>e.cfg.boss&&e.state!=='dead');
  if(boss){
    el.boss.classList.add('on');const p=Math.max(0,boss.hp/boss.maxHp*100);
    if(boss.cfg.name!==lastBossName){el.bossName.textContent=boss.cfg.name;lastBossName=boss.cfg.name}
    bossGhost=p<bossGhost?Math.max(p,bossGhost-raw*20):p;
    el.bossFill.style.width=p+'%';el.bossGhost.style.width=bossGhost+'%';
  }else{el.boss.classList.remove('on');bossGhost=100}
  if(combo!==lastCombo){
    el.comboN.textContent=combo;el.combo.classList.toggle('on',combo>=2);lastCombo=combo;
    if(comboPop&&combo>=2)retrigger(el.combo,'pop');
  }
  comboPop=false;
  if(combo>=2)el.comboBar.style.transform='scaleX('+clamp(comboT/2.6,0,1)+')';
  el.bDash.style.setProperty('--cd',(P.dashCD/P.S.dashCD).toFixed(2));
  el.bPulse.style.setProperty('--cd',(P.pulseCD/P.S.pulseCD).toFixed(2));
  el.bPulse.classList.toggle('ready',P.pulseCD<=0);
  // ability charge bar beside HP (fills as cooldown recovers)
  if(el.skillBar&&P.S){
    const maxCd=Math.max(.001,P.S.pulseCD||9);
    const cd=Math.max(0,P.pulseCD||0);
    const swapArmed=P.av&&P.av.ability==='swapclone'&&P.swapClone;
    const ready=swapArmed||cd<=0.001;
    const pct=ready?100:clamp((1-cd/maxCd)*100,0,100);
    el.skillFill.style.width=pct.toFixed(1)+'%';
    const name=(P.av&&P.av.abilityName)||'Ability';
    if(el.skillLab&&el.skillLab.textContent!==name)el.skillLab.textContent=name;
    const col=hexCss((P.sw&&P.sw.glow)||(P.av&&STY[P.av.style]&&STY[P.av.style].glow)||0x8fd3ff);
    el.skillBar.style.setProperty('--sk',col);
    el.skillBar.classList.toggle('ready',!!ready);
    el.skillBar.classList.toggle('charging',!ready&&pct>0);
    if(el.skillTxt){
      if(swapArmed)el.skillTxt.textContent='Swap!';
      else if(ready)el.skillTxt.textContent='Ready';
      else el.skillTxt.textContent=Math.round(pct)+'%';
    }
  }
  if(enc&&P.pulseCD<=0&&state==='play')tipOnce(16,(P.av&&P.av.abilityName||'Ability')+' is ready.');
  hurtA=Math.max(0,hurtA-raw*2.2);flashA=Math.max(0,flashA-raw*2.6);
  if(Math.abs(hurtA-lastHurt)>.01){el.hurt.style.opacity=hurtA;lastHurt=hurtA}
  if(Math.abs(flashA-lastFlash)>.01){el.flash.style.opacity=flashA;lastFlash=flashA}
  drawMinimap();
}
/* ---- 2D overlay: enemy health bars, damage numbers, target marker ---- */
let fxScale=1,cssW=800,cssH=400;
function toScreen(x,y,z){_v.set(x,y,z).project(camera);return _v.z>1?null:{x:(_v.x*.5+.5)*cssW*fxScale,y:(-_v.y*.5+.5)*cssH*fxScale}}
// Off-screen attack warnings: with the camera behind the hero, enemies can wind up out of sight.
// An arrow on the screen edge points at them; amber = slide under it, red = jump or dash (same colours as the ground zones).
function drawThreats(g,s){
  if(state!=='play')return;
  const VP=viewP(),W=fxc.width,Hh=fxc.height,cx=W/2,cy=Hh/2,fw=Math.sin(camYaw),fz=Math.cos(camYaw),rx=-Math.cos(camYaw),rz=Math.sin(camYaw);
  let n=0;
  for(const e of enemies){
    if(n>=5)break;
    if(e.state!=='live'||!e.act||!e.act.A)continue;
    const A=e.act.A,u=e.act.t/e.act.dur;
    if(u>=A.h0+.05)continue;                                            // wind-up (and the instant of the strike) only
    const dx=e.pos.x-VP.pos.x,dz=e.pos.z-VP.pos.z;
    if(Math.hypot(dx,dz)>18)continue;
    const p=toScreen(e.pos.x,e.y+1.2,e.pos.z);
    if(p&&p.x>W*.04&&p.x<W*.96&&p.y>Hh*.06&&p.y<Hh*.94&&(dx*fw+dz*fz)>0)continue;   // visible: the ground zone already tells you
    n++;
    const rel=Math.atan2(dx*rx+dz*rz,dx*fw+dz*fz),ux=Math.sin(rel),uy=-Math.cos(rel);
    const ax=cx+ux*W*.43,ay=cy+uy*Hh*.40,sz=15*s,duck=canDuck(A);
    g.save();g.translate(ax,ay);g.rotate(Math.atan2(uy,ux)+Math.PI/2);
    g.globalAlpha=.55+.4*Math.sin(simT*16)*(.5+.5*clamp(u/A.h0,0,1));
    g.fillStyle=duck?'#ffa030':'#ff2a50';g.strokeStyle='#fff';g.lineWidth=1.5*s;
    g.beginPath();g.moveTo(0,-sz);g.lineTo(sz*.8,sz*.7);g.lineTo(0,sz*.25);g.lineTo(-sz*.8,sz*.7);g.closePath();g.fill();g.stroke();
    g.restore();
  }
}
// radial speed streaks around the edges of the screen while sliding / dashing
function drawSpeedLines(g,s){
  if(camMot<.04)return;
  const W=fxc.width,Hh=fxc.height,cx=W/2,cy=Hh/2,R=Math.hypot(cx,cy),n=18,ph=Math.floor(simT*28);
  g.save();g.lineCap='round';
  for(let i=0;i<n;i++){
    const h=Math.sin((i+1)*12.9898+ph*78.233)*43758.5453,r=h-Math.floor(h);        // cheap stable hash: flickers a few times a second
    const a=(i/n+r*.5/n)*Math.PI*2,r0=R*(.58+.18*r),r1=r0+R*(.12+.22*camMot*(1-r*.5));
    const ca=Math.cos(a),sa=Math.sin(a);
    g.globalAlpha=.16*camMot*(.5+.5*r);g.strokeStyle=i%3?'#ffffff':'#ffc27a';g.lineWidth=(1.2+1.6*r)*s;
    g.beginPath();g.moveTo(cx+ca*r0,cy+sa*r0);g.lineTo(cx+ca*r1,cy+sa*r1);g.stroke();
  }
  g.restore();
}
function drawOverlay(){
  const g=fx2d,s=fxScale;
  g.clearRect(0,0,fxc.width,fxc.height);
  if(state==='menu')return;
  drawSpeedLines(g,s);
  drawThreats(g,s);
  drawFinishPrompts(g,s);
  for(const e of enemies){
    if(e.state!=='live'||e.cfg.boss)continue;
    const isT=e===P.target;
    if(!(e.hp<e.maxHp&&simT-e.lastHit<5)&&!isT&&!e.tier)continue;
    const p=toScreen(e.pos.x,e.y+2.35*e.scale,e.pos.z);if(!p)continue;
    const w=58*s*(e.scale>1.2?1.3:1),h=6*s,x=p.x-w/2,y=p.y;
    g.fillStyle='rgba(5,6,12,.78)';g.fillRect(x-1.5*s,y-1.5*s,w+3*s,h+3*s);
    g.fillStyle=e.stunT>0?'#ffffff':(e.tier?'#ffc24a':'#ff5a78');g.fillRect(x,y,w*clamp(e.hp/e.maxHp,0,1),h);
    if(e.tier){g.fillStyle='#ffd36b';g.font=`800 ${Math.round(12*s)}px "Barlow Condensed",Arial,sans-serif`;g.textAlign='center';g.fillText(e.tier>1?'GUARDIAN':'ELITE',p.x,y-(isT?16:5)*s)}
    if(isT){g.fillStyle='rgba(255,255,255,.9)';g.beginPath();g.moveTo(p.x-7*s,y-12*s);g.lineTo(p.x+7*s,y-12*s);g.lineTo(p.x,y-3*s);g.closePath();g.fill()}
  }
  drawRoomLabels(g,s);drawTeam(g,s);drawDM(g,s);drawHits(g,s);
  g.textAlign='center';g.lineJoin='round';
  for(const f of floaters){
    const p=toScreen(f.x+f.vx*f.t,f.y+f.t*1.9,f.z);if(!p)continue;
    const k=f.t/f.life,a=1-k*k;
    g.globalAlpha=a;g.font=`900 ${Math.round(24*f.size*s)}px Cinzel,Georgia,serif`;
    g.lineWidth=4*s;g.strokeStyle='rgba(0,0,0,.85)';g.strokeText(f.txt,p.x,p.y);
    g.fillStyle=f.color;g.fillText(f.txt,p.x,p.y);
  }
  g.globalAlpha=1;
}

/* ---------------------------------------------------------------------
   CAMERA
   --------------------------------------------------------------------- */
const camPos=new V3(0,3,-5),_c1=new V3(),_c2=new V3(),camLead={x:0,z:0};
let camMot=0;      // 0..1: how fast the hero is travelling (slide / dash); drives FOV, lead, bank and speed streaks
function motionK(f){
  if(!save.shake||!f)return 0;                                         // the Screen shake setting also turns off motion effects
  if(f.sliding&&f.slV)return Math.min(1,slideRatio(f));
  if(f.dashing)return .7;
  return 0;
}
/* ---------------------------------------------------------------------
   OVER-THE-SHOULDER CAMERA (God of War style)
   - sits behind and a little right of the hero, low enough that enemies loom
   - in a fight it swings to keep the nearest enemy in front of you, so up = toward the fight and
     left/right circles it. Out of a fight it follows where you run (only when pushing forward-ish,
     so strafing never makes the camera chase you in circles)
   - drag the right side of the screen (or , and . keys) to look around by hand
   - walls pull the camera in, and the existing wall cut-away still clears the view
   --------------------------------------------------------------------- */
const CAM={fov:60,dist:3.9,distFight:4.9,height:2.35,side:1.05,pivotY:1.5,look:5.5,fightR:20,fightRate:3,followRate:2.1,manualHold:2.5};
function viewP(){return(NET.started&&P.perm&&specTarget())||P}
function camFocus(VP){
  if(VP===P&&validLock()&&Math.hypot(lockE.pos.x-P.pos.x,lockE.pos.z-P.pos.z)<CAM.fightR)return lockE;
  let best=null,bd=CAM.fightR;
  for(const e of foes()){
    if(e.state!=='live'||e===VP)continue;
    const d=Math.hypot(e.pos.x-VP.pos.x,e.pos.z-VP.pos.z);
    if(d<bd){bd=d;best=e}
  }
  if(P&&P.target&&P.target.state==='live'&&P.target!==VP){const d=Math.hypot(P.target.pos.x-VP.pos.x,P.target.pos.z-VP.pos.z);if(d<CAM.fightR&&d<bd*1.6)return P.target}
  return best;
}
const CAM_R=[[1,0],[-1,0],[0,1],[0,-1],[.71,.71],[-.71,.71],[.71,-.71],[-.71,-.71]];
function camFree(x,z,r){                          // true when nothing solid is within r of this spot (lens-sized margin)
  if(blockedAt(x,z))return false;
  for(const [ox,oz] of CAM_R)if(blockedAt(x+ox*r,z+oz*r))return false;
  return true;
}
function camClip(px,pz,cx,cz){
  // The camera keeps its normal distance, height and angle in corners and against walls, so you always see your hero
  // from the same view. Walls between the lens and the hero are lowered by the wall cut-away shader instead.
  for(let i=1;i<=24;i++){const t=i/24,x=px+(cx-px)*t,z=pz+(cz-pz)*t;
    if(blockedAt(x,z)||blockedAt(x+.3,z)||blockedAt(x-.3,z)||blockedAt(x,z+.3)||blockedAt(x,z-.3))return Math.max(.12,(i-1)/24)}
  return 1;
}
function camLook(dx,dy=0){const k=save.sens||1;camYaw-=dx*.0065*k;CAM.lookUp=clamp((CAM.lookUp||0)-dy*.011*k,-1.3,2);camManual=CAM.manualHold}      // + = drag right = look right
let camSq=0;
function updateCamera(raw){
  const VP=viewP(),playing=state==='play'||state==='dead';
  // ---- heading ----
  const focus=playing?camFocus(VP):null;
  if(W.m>.1)camManual=Math.max(0,camManual-raw);   // the view stays where you put it until you walk
  if(camSnapNow){camYaw=VP.yaw||0;camYawT=camYaw}
  if(false){            // the joystick never turns the view
    if(focus&&false){        // fights no longer swing the camera for you
      const fdx=focus.pos.x-VP.pos.x,fdz=focus.pos.z-VP.pos.z;
      camYawT=Math.atan2(fdx,fdz);
      // an enemy right on top of you swings its bearing wildly, so the closer it is the lazier the camera gets
      const rate=CAM.fightRate*clamp(Math.hypot(fdx,fdz)/3,.25,1)*(1-.6*camSq);     // squeezed against a wall: stop whipping around
      camYaw+=angDiff(camYaw,camYawT)*(1-Math.exp(-rate*raw));
    }else if(VP===P&&W.m>.1&&W.sy>0){
      // push forward-ish and the view turns toward where you are heading; pure strafing or backing up never turns it
      camYaw-=Math.atan2(W.sx,W.sy)*W.sy*W.m*CAM.followRate*raw;
    }
  }
  camYaw=Math.atan2(Math.sin(camYaw),Math.cos(camYaw));
  const fwx=Math.sin(camYaw),fwz=Math.cos(camYaw),rx=-Math.cos(camYaw),rz=Math.sin(camYaw);   // forward and RIGHT (+x is screen-left)
  const dist=focus?CAM.distFight:CAM.dist;
  // ---- slide / dash feel ----
  camMot=damp(camMot,motionK(VP),8,raw);
  const lx=(VP.sliding&&VP.slV&&save.shake)?VP.slV.x*.05:0,lz=(VP.sliding&&VP.slV&&save.shake)?VP.slV.z*.05:0;
  camLead.x=damp(camLead.x,lx,6,raw);camLead.z=damp(camLead.z,lz,6,raw);
  // ---- position: behind and over the right shoulder, pulled in by walls ----
  const px=VP.pos.x,pz=VP.pos.z,py=CAM.pivotY+VP.y*.55;
  let cx=px-fwx*dist+rx*CAM.side,cz=pz-fwz*dist+rz*CAM.side;
  const t=camClip(px,pz,cx,cz);cx=px+(cx-px)*t;cz=pz+(cz-pz)*t;camSq=1-t;
  _c1.set(cx,CAM.height+VP.y*.5+(1-t)*2.4,cz);
  _c2.set(px+fwx*CAM.look+rx*CAM.side*.35+camLead.x,py-.2,pz+fwz*CAM.look+rz*CAM.side*.35+camLead.z);
  if(camSnapNow){camPos.copy(_c1);camSnapNow=false}else camPos.lerp(_c1,1-Math.exp(-12*raw));
  camera.position.copy(camPos);
  if(save.shake){camera.position.x+=camKick.x;camera.position.z+=camKick.z}
  {const kd=Math.exp(-15*raw);camKick.x*=kd;camKick.z*=kd}
  const tr=save.shake?shake*shake:0,sT=performance.now()*.014;                       // trauma squared, smooth noise at about 14 Hz
  const sn=(t,s)=>Math.sin(t+s)*.55+Math.sin(t*2.3+s*1.7)*.3+Math.sin(t*4.1+s*2.9)*.15;
  camera.position.x+=sn(sT,1.3)*tr*.75;camera.position.y+=sn(sT,7.1)*tr*.5;
  _c2.y+=CAM.lookUp||0;camera.lookAt(_c2);
  if(tr>.001)camera.rotateZ(sn(sT,3.9)*tr*.055);                                      // a little roll sells the force (about 3 degrees at full trauma)
  if(camMot>.01&&VP.slideTurn)camera.rotateZ(clamp(-VP.slideTurn*.012,-.03,.03)*camMot);   // a slight bank into the turn
  fovKick=damp(fovKick,0,6,raw);camera.fov=CAM.fov+fovKick+camMot*3.2;camera.updateProjectionMatrix();
  updateCut();
}
function updateCut(){
  const VP=viewP(),dx=camera.position.x-VP.pos.x,dz=camera.position.z-VP.pos.z,l=Math.hypot(dx,dz)||1;
  CUT.cam.set(camera.position.x,camera.position.z);CUT.end.set(VP.pos.x+dx/l*1.7,VP.pos.z+dz/l*1.7);
}

/* ---------------------------------------------------------------------
   MENUS: title → avatar → level select
   --------------------------------------------------------------------- */
const bodyEl=document.body;
let menuEcho=null,menuClock=0,demoT=1.2,last=0,menuMode='title';
function setupMenu(mode){
  state='menu';menuMode=mode||'title';bodyEl.classList.remove('playing');
  resetHero();P.pos.set(0,0,10);P.yaw=P.yawT=0;
  if(menuEcho)destroyFighter(menuEcho);
  menuEcho=makeFighter('echo');menuEcho.pos.set(0,0,15.4);menuEcho.yaw=Math.PI;
  showScreen(menuMode==='title'?'title':menuMode);
  const cleared=Object.keys(save.best).length;
  el.best.textContent=cleared?('Levels cleared  '+cleared+' of '+LEVELS.length):'';
}
function resetHero(){
  if(P.act)endAct(P);
  Object.assign(P,{hp:P.maxHp,dashT:0,dashCD:0,iframes:0,stun:0,pulseCD:0,stage:0,comboWin:0,jumps:0,coyote:0,dead:false,fall:0,grow:1,dashing:false,y:0,vy:0,target:null,flash:0});
  P.vel.set(0,0,0);P.trail.clear();P.snapW=0;P.pose.set(IDLE);
  // a retry/new level must not inherit a slide (or its spin / recovery) from the previous life
  setRun(false);runLast.sx=0;runLast.sy=1;
  mortars.length=0;missionStat.shellHits=missionStat.falls=missionStat.trials=missionStat.missions=0;
  if(P.wrathT>0){P.trailCol=P.wrathTrail||P.trailCol}
  Object.assign(P,{wrathT:0,finTarget:null,sliding:false,slideT:0,slideRec:0,slideDrag:0,slideJolt:0,slideW:0,slideYaw:0,slideTurn:0,slideRoll:0,slideK:0,hurtK:0,hop:false,slideCD:0});
  if(P.slV){P.slV.x=P.slV.z=0}if(P.mom){P.mom.x=P.mom.z=0}
}
const avShow={rot:.55,vel:0,hold:false,idle:0,camY:1.75,ped:null,col:-1,
  init(){
    const g=new THREE.Group();
    const disc=new THREE.Mesh(new THREE.CylinderGeometry(1.5,1.65,.16,48),new THREE.MeshStandardMaterial({color:0x0b0e18,metalness:.6,roughness:.35}));
    disc.position.y=-.04;disc.receiveShadow=true;
    const ring=new THREE.Mesh(new THREE.TorusGeometry(1.5,.035,8,64),new THREE.MeshBasicMaterial({color:0x8fd3ff}));
    ring.rotation.x=Math.PI/2;ring.position.y=.05;
    const glow=new THREE.Mesh(new THREE.CircleGeometry(2.4,48),new THREE.MeshBasicMaterial({color:0x8fd3ff,transparent:true,opacity:.16,depthWrite:false,blending:THREE.AdditiveBlending}));
    glow.rotation.x=-Math.PI/2;glow.position.y=.045;
    g.add(disc,ring,glow);g.position.set(0,0,10);scene.add(g);
    this.ped=g;this.ring=ring;this.glow=glow;this.col=-1;
  },
  update(dt){
    if(!this.ped||this.ped.parent!==scene)this.init();
    this.ped.visible=true;
    const c=STY[AV[avIdx].style].glow;
    if(c!==this.col){this.col=c;this.ring.material.color.setHex(c);this.glow.material.color.setHex(c)}
    if(!this.hold){
      this.rot+=this.vel*dt;this.vel*=Math.exp(-3*dt);this.idle+=dt;
      if(this.idle>4)this.rot+=.3*dt;
    }
    this.camY+=(clamp(this.camY,1.1,2.8)-this.camY)*.2;
    P.yaw=P.yawT=this.rot;
  }
};
(function(){
  const sc=el.avatars;let id=null,lx=0,ly=0,moved=0;
  sc.addEventListener('pointerdown',e=>{
    if(e.target.closest&&e.target.closest('.apanel,.avfoot,.avtop'))return;
    id=e.pointerId;lx=e.clientX;ly=e.clientY;moved=0;avShow.hold=true;avShow.vel=0;
    try{sc.setPointerCapture(id)}catch(_){}
  });
  sc.addEventListener('pointermove',e=>{
    if(e.pointerId!==id)return;
    const dx=e.clientX-lx,dy=e.clientY-ly;lx=e.clientX;ly=e.clientY;moved+=Math.abs(dx)+Math.abs(dy);
    avShow.rot-=dx*.013;avShow.vel=avShow.vel*.5-dx*.013*60*.5;
    avShow.camY=clamp(avShow.camY+dy*.01,1.1,2.8);
  });
  const end=e=>{
    if(e.pointerId!==id)return;id=null;avShow.hold=false;avShow.idle=0;
    if(moved<10){demoT=0;Snd.play('select')}
  };
  sc.addEventListener('pointerup',end);sc.addEventListener('pointercancel',end);
})();
function updateMenu(raw){
  menuClock+=raw;simT+=raw;demoT-=raw;
  if(menuEcho.rig.root.visible!==(menuMode!=='avatars'))menuEcho.rig.root.visible=(menuMode!=='avatars');
  if(demoT<=0&&!P.act){
    demoT=menuMode==='avatars'?1e9:3.6;
    const A=pick([ATK.p1,ATK.p2,ATK.p3]),B={...A,lungeU:menuMode==='avatars'?0:9};
    startAct(P,A.pose,A.dur*1.6,B,.1);startAct(menuEcho,A.pose,A.dur*1.6,B,.1);
    P.trail.setColor(A.heavy?0xffe39a:P.trailCol);menuEcho.trail.setColor(STY.echo.glow);
  }
  tickAct(P,raw);tickAct(menuEcho,raw);
  animateFighter(P,raw);animateFighter(menuEcho,raw);
  if(menuMode==='avatars'){
    avShow.update(raw);
    if(camera.fov!==44){camera.fov=44;camera.updateProjectionMatrix()}
    camera.position.set(0,avShow.camY,10+4.7);camera.lookAt(0,1.2,10);
    camera.setViewOffset(cssW,cssH,-cssW*.2,0,cssW,cssH);
    focus.set(0,0,10);
  }else{
    if(avShow.ped)avShow.ped.visible=false;
    const a=Math.sin(menuClock*.14)*.8;
    camera.position.set(Math.sin(a)*9.5,2.9+Math.sin(menuClock*.3)*.4,12.7-Math.cos(a)*9.5);camera.lookAt(0,1.5,12.7);
    camera.setViewOffset(cssW,cssH,menuMode==='title'?-cssW*.17:0,0,cssW,cssH);
    focus.set(0,0,12.7);
  }
  updateLights(raw,simT);emitTorchFire(raw,simT);emitDust(raw);updateParticles(raw);updateFlatFx(raw);updateBarriers(raw,simT);
  CUT.cam.set(camera.position.x,camera.position.z);CUT.end.copy(CUT.cam);
}
// --- avatar select ---
let avCat='hero';
function setAvCat(c){
  avCat=c;el.avatars.setAttribute('data-cat',c);
  [...document.querySelectorAll('#avCats button')].forEach(x=>x.classList.toggle('on',x.dataset.cat===c));
  renderAvatar();
}
$('avCats').addEventListener('click',e=>{const b=e.target.closest('button');if(b){Snd.init();Snd.resume();Snd.play('select');setAvCat(b.dataset.cat)}});
const cardHtml=(i,col,orb,name,sub,cls)=>`<button class="ccard${cls||''}" data-i="${i}" style="--c:${col}"><span class="orb">${orb}</span><b>${name}</b><small>${sub||'&nbsp;'}</small><span class="tick">&#10003;</span></button>`;
function buildAvatarTabs(){
  el.avTabs.innerHTML=AV.map((a,i)=>cardHtml(i,hexCss(STY[a.style].glow),a.name.replace('The ','')[0],a.name.replace('The ',''),a.abilityName||'')).join('');
}
function buildOutfitTabs(){
  const t=$('ofTabs');if(!t)return;
  const dflt=hexCss(STY[AV[avIdx].style].glow);
  t.innerHTML=OUTFITS.map((o,i)=>{const c=o.over.cape||o.over.armor||dflt;return cardHtml(i,c,'',o.name,i===0?'Default':'')}).join('');
}
function selectOutfit(i){
  save.outfits=save.outfits||{};save.outfits[AV[avIdx].id]=i;writeSave();
  buildPlayer(avIdx);resetHero();P.pos.set(0,0,10);renderAvatar();demoT=.15;Snd.init();Snd.resume();Snd.play('select');
}
(function(){const t=$('ofTabs');if(t)t.addEventListener('click',e=>{const b=e.target.closest('.ccard');if(b)selectOutfit(+b.dataset.i)})})();
function buildSwordTabs(){
  el.swTabs.innerHTML=SWORDS.map((w,i)=>{const o=isOwned(i);return cardHtml(i,hexCss(w.glow),o?'':'&#128274;',w.name.split(' ')[0],o?'Owned':(w.cost||0)+' &#9672;',o?'':' lock')}).join('');
}
function barsHtml(rows){return rows.map(([n,v])=>`<div class="sbar"><span>${n}</span><i><b style="width:${Math.round(clamp(v,.08,1)*100)}%"></b></i></div>`).join('')}
function renderAvatar(){
  const a=AV[avIdx],sw=SWORDS[swIdx]||SWORDS[0],g=swordGate(swIdx);
  const mark=(box,idx)=>{[...box.children].forEach((b,i)=>b.classList.toggle('on',i===idx));const on=box.children[idx];if(on&&on.scrollIntoView&&box.offsetParent)on.scrollIntoView({inline:'center',block:'nearest',behavior:'auto'})};
  buildOutfitTabs();buildSwordTabs();
  [...el.swTabs.children].forEach((b,i)=>{const w=SWORDS[i];b.style.order=w.cost||0;if(w.gone&&!isOwned(i))b.style.display='none'});
  mark(el.avTabs,avIdx);mark($('ofTabs'),outfitIdx(avIdx));mark(el.swTabs,swIdx);
  el.avName.textContent=a.name;el.avBlurb.textContent=a.blurb;el.avPerk.textContent=a.perk;
  $('ofName').textContent=OUTFITS[outfitIdx(avIdx)].name;
  el.swName.textContent=sw.name+(g.owned?'':'  \u{1F512}');
  el.swBlurb.textContent=g.owned?sw.desc:sw.desc+'  \u00B7  Costs '+g.cost+' Moonsilver and needs Level '+((sw.need||0)+1)+' unlocked.';
  // the big button is the next thing to do: unlock the sword, or move on
  el.swBuy.style.display=g.owned?'none':'';el.swBuy.textContent='Unlock \u00B7 '+g.cost+' \u25C8';el.swBuy.disabled=!(g.lvOK&&(save.coins||0)>=g.cost);
  $('avGo').disabled=!g.owned;el.avCoins.textContent='\u25C8 '+(save.coins||0);
  el.avatars.style.setProperty('--c',hexCss(avCat==='sword'?sw.glow:STY[a.style].glow));
  el.avBars.innerHTML=avCat==='sword'
    ?barsHtml([['Power',(sw.swordDmg||1)/1.35],['Speed',1.35-(sw.swordAtk||1)*.35],['Reach',(sw.swordReach||1)/1.25],['Crit',.15+(sw.swordCrit||0)*4]])
    :barsHtml([['Vitality',(a.hp||100)/150],['Agility',(a.speed||9.6)/12],['Skill rate',1.15-((a.pulseCD||9)-5)/12],['Power',((a.dmg||1)+(a.crit||0))/1.35]]);
}
function selectAvatar(i){
  if(i===avIdx&&P.av===AV[i]&&P.sw===SWORDS[swIdx])return;
  avIdx=save.avatar=i;writeSave();
  buildPlayer(i);resetHero();P.pos.set(0,0,10);
  renderAvatar();demoT=.15;Snd.init();Snd.resume();Snd.play('select');
}
function selectSword(i){
  if(!(i>=0&&i<SWORDS.length))return;
  if(i===swIdx&&P.sw===SWORDS[i])return;
  swIdx=i;if(isOwned(i)){save.sword=i;writeSave()}
  buildPlayer(avIdx);resetHero();P.pos.set(0,0,10);
  renderAvatar();demoT=.15;Snd.init();Snd.resume();Snd.play('select');
}
el.avTabs.addEventListener('click',e=>{const b=e.target.closest('.ccard');if(b)selectAvatar(+b.dataset.i)});
el.swBuy.addEventListener('click',()=>buySword(swIdx));
el.swTabs.addEventListener('click',e=>{const b=e.target.closest('.ccard');if(b)selectSword(+b.dataset.i)});
// --- level select ---
function buildLevelCards(){
  let unlocked=Number(save.unlocked);
  if(!(unlocked>=0))unlocked=0;
  save.unlocked=unlocked;
  {const pg=document.getElementById('lvProg');if(pg)pg.textContent=Math.min(Object.keys(save.best||{}).length,LEVELS.length)+' / '+LEVELS.length+' cleared'}
  if(!el.lvCards){console.error('lvCards missing');return}
  el.lvCards.innerHTML=LEVELS.map((l,i)=>{
    const locked=i>unlocked;
    const b=save.best&&save.best[i];
    const th=THEMES[l.theme]||THEMES[0];
    let st;
    if(locked) st='Clear level '+i+' first';
    else if(b&&typeof b==='object') st=(b.rank?'Rank '+b.rank+'  ':'')+stars(b.stars)+'  '+(b.score|0);
    else st='Tap to play';
    const cur=i===unlocked&&!locked;
    return `<button type="button" class="card${locked?' locked':''}${cur?' cur':''}" data-i="${i}" ${locked?'disabled aria-disabled="true"':''} style="--c:${hexCss(th.torch)}">
      <span class="num">${String(i+1).padStart(2,'0')}</span>${cur?'<span class="next">NEXT</span>':''}
      <small>Level ${i+1}</small><strong>${l.name}</strong><em>${l.sub||''}</em>
      <span class="st">${locked?'&#128274; '+st:st}</span></button>`;
  }).join('');
}
let _lvPickLock=0;
function pickLevelCard(e){
  const t=e.target;
  if(!t||!el.lvCards.contains(t))return;
  const b=t.closest?t.closest('.card'):null;
  if(!b||b.disabled||b.getAttribute('aria-disabled')==='true')return;
  const idx=+b.dataset.i;
  if(!(idx>=0&&idx<LEVELS.length))return;
  const now=performance.now();
  if(now-_lvPickLock<500)return;
  _lvPickLock=now;
  try{if(e.cancelable)e.preventDefault()}catch(_){}
  try{
    Snd.init();Snd.resume();Snd.play('select');
    startRun(idx,'fresh');
  }catch(err){
    console.error('startRun',err);
    alert('Could not start level: '+(err&&err.message||err));
  }
}
el.lvCards.addEventListener('click',pickLevelCard,true);
el.lvCards.addEventListener('pointerdown',e=>{
  if(e.pointerType==='touch'||e.pointerType==='pen')pickLevelCard(e);
},true);
$('unlockAll').onclick=()=>{
  save.unlocked=LEVELS.length-1;writeSave();buildLevelCards();
};

function tryFullscreen(){
  try{
    const d=document.documentElement;
    if(document.fullscreenElement||document.webkitFullscreenElement)return;
    const req=d.requestFullscreen||d.webkitRequestFullscreen||d.webkitRequestFullScreen||d.msRequestFullscreen;
    if(req){const p=req.call(d);if(p&&p.catch)p.catch(()=>{})}
  }catch(_){}
}
(function(){
  const b=$('fsBtn'),isFs=()=>!!(document.fullscreenElement||document.webkitFullscreenElement);
  const sync=()=>{b.classList.toggle('isfs',isFs());b.setAttribute('aria-label',isFs()?'Exit full screen':'Full screen')};
  b.addEventListener('click',e=>{e.stopPropagation();try{if(isFs()){(document.exitFullscreen||document.webkitExitFullscreen).call(document)}else tryFullscreen()}catch(_){}setTimeout(sync,250)});
  document.addEventListener('fullscreenchange',sync);document.addEventListener('webkitfullscreenchange',sync);sync();
})();
function toAvatars(){avCat='hero';el.avatars.setAttribute('data-cat','hero');[...document.querySelectorAll('#avCats button')].forEach(x=>x.classList.toggle('on',x.dataset.cat==='hero'));tryFullscreen();Snd.init();Snd.resume();Music.start();Snd.play('select');buildAvatarTabs();buildSwordTabs();renderAvatar();setupMenu('avatars')}
function toLevels(){
  try{
    try{Snd.init();Snd.resume();Snd.play('select')}catch(_){}
    state='menu';
    menuMode='levels';
    buildLevelCards();
    showScreen('levels');
    // ensure first unlocked card is visible
    requestAnimationFrame(()=>{try{el.lvCards.scrollTop=0}catch(_){}});
  }catch(err){
    console.error('toLevels',err);
    try{
      state='menu';menuMode='levels';buildLevelCards();showScreen('levels');
    }catch(e2){
      console.error(e2);
      alert('Could not open level select. Clear site data (localStorage key nightmares_v1) and reload.\n'+(e2&&e2.message||e2));
    }
  }
}
function toMenu(){bankCoins();if(NET.role!=='off')leaveCoop(true);boons=[];buildPlayer(avIdx);loadLevel(0);setupMenu('title');uiNodesRefresh()}

/* ---------------------------------------------------------------------
   RUN FLOW: start, pause, boons, end
   --------------------------------------------------------------------- */
function resetGame(){
  for(const e of enemies)destroyFighter(e);enemies.length=0;
  for(const o of orbs)scene.remove(o.m);orbs.length=0;
  for(const p of projs){scene.remove(p.m);p.m.material.dispose()}projs.length=0;
  shocks.length=0;floaters.length=0;for(const a of afterimages){if(a.ghost)try{destroyFighter(a.ghost)}catch(_){}}afterimages.length=0;clearRemoteIce();
  if(P){
    if(P.swapClone&&P.swapClone.ghost){try{destroyFighter(P.swapClone.ghost)}catch(_){}}
    P.swapClone=null;P.hist=[];P.timeWarp=0;
  }
  if(menuEcho){destroyFighter(menuEcho);menuEcho=null}
  resetHero();P.pos.set(0,0,6);P.yaw=P.yawT=0;darkK=0;curRoom=null;FT.lastSafe.x=0;FT.lastSafe.z=6;P.med=1;P.medT=0;
  resetRunStats();kills=combo=maxCombo=perfects=0;comboT=0;runT=0;simT=0;endTimer=-1;endWin=false;dmgTaken=0;relicsHeld=0;bossKilled=false;surpriseT=0;surpriseWarned=false;
  hitStop=slowT=shake=hurtA=flashA=fovKick=abr=0;
  coinsRun=0;encIdx=0;enc=null;tokensUsed=0;ghostHp=100;lastHpPct=-1;lastKills=-1;lastCombo=-1;lastDepth='';lastBossName='';
  camSnap();camera.clearViewOffset();
  uiNodes();dropSeals();endChase();card.style.display='none';buildDecor();buildVillage();seenEnc=0;lastChain=0;wisps.length=0;
}
/* ---- MOONSILVER: the coin of the Mirror. Echoes shed it when they fall.
   It buys you better steel, and the deeper Echoes carry better steel too. ---- */
let coinsRun=0,coinsDirty=false,lastCoins=-1;
const COIN_VAL={echo:1,imp:1,gorilla:3,gunner:2,shield:2,falone:2,fdark:2,duelist:2,caster:2,brute:3,fiend:3};
const ECHO_ARMS=[
  {blade:'steel',bladeEm:0x7aa0d0,sword:.95},{blade:'bronze',bladeEm:0xff7a30,sword:1.05},
  {blade:'viper',bladeEm:0x7dff9a,sword:1.1},{blade:'crystal',bladeEm:0xc59bff,sword:1.18},
  {blade:'steel',bladeEm:0x5ad8ff,sword:1.22},{blade:'fire',bladeEm:0xff4a20,sword:1.3},
  {blade:'crystal',bladeEm:0xe8e0ff,sword:1.38},{blade:'dragon',bladeEm:0xffd36b,sword:1.5}];
const ARMS_NAME=['cracked glass blades','glowing ember iron','grave-bronze edges','void crystal blades','tide-worn silver','hellforged steel','ivory hollow-blades','throne silver'];
function isOwned(i){return !!SWORDS[i]&&save.owned.includes(SWORDS[i].id)}
function swordGate(i){const w=SWORDS[i];return {owned:isOwned(i),lvOK:save.unlocked>=(w.need||0),cost:w.cost||0}}
function buySword(i){
  const w=SWORDS[i];if(!w)return;
  const g=swordGate(i);if(g.owned)return;
  if(!g.lvOK){toast('Reach level '+((w.need||0)+1)+' first','#ff8aa0');return}
  if((save.coins||0)<g.cost){toast('Not enough Moonsilver','#ff8aa0');return}
  save.coins-=g.cost;save.owned.push(w.id);save.sword=i;writeSave();
  Snd.play('boon');toast(w.name+' unlocked','#ffe39a');buildSwordTabs();renderAvatar();
}
function earnCoins(n,x,z){
  n=Math.round(n);if(n<=0)return;
  save.coins=(save.coins||0)+n;coinsRun+=n;coinsDirty=true;
  if(x!==undefined){floater(x,2.1,z,'+'+n+' ◈','#ffe39a',1);burst(_v.set(x,1.2,z),Math.min(14,5+n*2),0xffe39a,5,.35,.6)}
}
function coinFor(e){
  if(DM())return;
  let v=e.cfg&&e.cfg.boss?30:(COIN_VAL[e.type]||1);
  if(e.tier)v*=2;
  v*=(1+levelIdx*.22)*(1+Math.min(combo,30)/30)*(TWIST===1?1.5:1);
  earnCoins(v,e.pos.x,e.pos.z);
}
function bankCoins(){if(coinsDirty){writeSave();coinsDirty=false}}
addEventListener('pagehide',bankCoins);
document.addEventListener('visibilitychange',()=>{if(document.hidden)bankCoins()});

/* =====================================================================
   REAL 3D CHARACTER MODELS
   Skinned, textured human models (glTF) are loaded from the same CDN as
   three.js. The game keeps running its own animation on an invisible
   skeleton, and every frame the real model's bones are aimed at that
   skeleton's joints. If the models cannot load, nothing changes: you keep
   the built-in characters.
   ===================================================================== */
const MODEL_BASES=['https://cdn.jsdelivr.net/gh/mrdoob/three.js@r165/examples/models/gltf/','https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/models/gltf/','https://threejs.org/examples/models/gltf/'];
const MODEL_FILES={male:'Soldier.glb',female:'Michelle.glb'};
const MODEL_LOOK={
  wanderer:{c:0xffffff,s:1},warden:{c:0xffffff,s:1},titan:{c:0xffffff,s:1},
  shade:{c:0xffffff,s:1},seer:{c:0xffffff,s:1},phantom:{c:0xffffff,s:1},
  echo:{c:0xa68fd0,s:1.04,em:0xb58cff,emI:.35},bossMirror:{c:0xffd6dc,s:1.05,em:0xff3355,emI:.25}};
const MODELS={male:null,female:null,loading:false,ready:false,SU:null,bad:false};
const BONE_NEED=['hips','spine','spine1','spine2','neck','head','leftarm','leftforearm','lefthand','rightarm','rightforearm','righthand','leftupleg','leftleg','leftfoot','rightupleg','rightleg','rightfoot'];
const BONE_OPT=['headtopend','lefttoebase','righttoebase','leftshoulder','rightshoulder'];

/*MODEL-MATH-BEGIN*/
const _mq1=new THREE.Quaternion(),_mq2=new THREE.Quaternion(),_mv1=new THREE.Vector3(),_mv2=new THREE.Vector3(),_mv3=new THREE.Vector3(),_mv4=new THREE.Vector3();
function setWorldQuat(bone,q){
  if(bone.parent){bone.parent.getWorldQuaternion(_mq1);_mq1.invert();_mq1.multiply(q);bone.quaternion.copy(_mq1)}
  else bone.quaternion.copy(q);
  bone.updateMatrixWorld(true);
}
/* swing a bone so that the line bone -> child points along dir (world space, unit length) */
function aimBone(bone,child,dir){
  bone.updateWorldMatrix(true,false);child.updateWorldMatrix(true,false);
  bone.getWorldPosition(_mv1);child.getWorldPosition(_mv2);_mv2.sub(_mv1);
  if(_mv2.lengthSq()<1e-12)return;
  _mv2.normalize();_mq1.setFromUnitVectors(_mv2,dir);
  bone.getWorldQuaternion(_mq2);_mq2.premultiply(_mq1);
  setWorldQuat(bone,_mq2);
}
/* spin a bone around axis so its forward vector (fLocal, in the bone's rest frame) faces `want` */
function twistBone(bone,axis,want,fLocal){
  bone.updateWorldMatrix(true,false);
  bone.getWorldQuaternion(_mq2);
  _mv3.copy(fLocal).applyQuaternion(_mq2);_mv3.addScaledVector(axis,-_mv3.dot(axis));
  _mv4.copy(want);_mv4.addScaledVector(axis,-_mv4.dot(axis));
  if(_mv3.lengthSq()<1e-8||_mv4.lengthSq()<1e-8)return;
  _mv3.normalize();_mv4.normalize();
  let ang=Math.acos(Math.max(-1,Math.min(1,_mv3.dot(_mv4))));
  _mv1.crossVectors(_mv3,_mv4);if(_mv1.dot(axis)<0)ang=-ang;
  _mq1.setFromAxisAngle(axis,ang);_mq2.premultiply(_mq1);
  setWorldQuat(bone,_mq2);
}
const _P={h:new THREE.Vector3(),c:new THREE.Vector3(),hd:new THREE.Vector3(),a:new THREE.Vector3(),b:new THREE.Vector3(),
  dS:new THREE.Vector3(),dU:new THREE.Vector3(),dM:new THREE.Vector3(),fH:new THREE.Vector3(),fC:new THREE.Vector3(),fHd:new THREE.Vector3(),up:new THREE.Vector3(),t:new THREE.Vector3(),
  s:[new THREE.Vector3(),new THREE.Vector3()],e:[new THREE.Vector3(),new THREE.Vector3()],w:[new THREE.Vector3(),new THREE.Vector3()],
  l:[new THREE.Vector3(),new THREE.Vector3()],k:[new THREE.Vector3(),new THREE.Vector3()],n:[new THREE.Vector3(),new THREE.Vector3()]};
/* the whole retarget: put the real model into the pose the invisible skeleton is in */
function modelRetarget(f){
  const M=f.model,R=f.rig,root=R.root,B=M.bones;
  root.updateMatrixWorld(true);
  for(const k in B)B[k].quaternion.copy(M.rest[k]);
  M.obj.position.set(0,0,0);M.obj.updateMatrixWorld(true);
  R.hips.getWorldPosition(_P.h);R.chest.getWorldPosition(_P.c);R.head.getWorldPosition(_P.hd);
  // hips of the model sit exactly on the hips of the skeleton
  B.hips.getWorldPosition(_P.a);
  _P.t.copy(_P.a);root.worldToLocal(_P.t);_P.b.copy(_P.h);root.worldToLocal(_P.b);
  M.obj.position.add(_P.b.sub(_P.t));M.obj.updateMatrixWorld(true);
  // spine and head
  _P.dS.copy(_P.c).sub(_P.h).normalize();
  _P.dU.copy(_P.hd).sub(_P.c).normalize();
  _P.dM.copy(_P.dS).add(_P.dU).normalize();
  R.hips.getWorldDirection(_P.fH);R.chest.getWorldDirection(_P.fC);R.head.getWorldDirection(_P.fHd);
  _P.up.set(0,1,0);R.head.getWorldQuaternion(_mq2);_P.up.applyQuaternion(_mq2);
  aimBone(B.hips,B.spine,_P.dS);twistBone(B.hips,_P.dS,_P.fH,M.fwd.hips);
  aimBone(B.spine,B.spine1,_P.dS);twistBone(B.spine,_P.dS,_P.fC,M.fwd.spine);
  aimBone(B.spine1,B.spine2,_P.dS);twistBone(B.spine1,_P.dS,_P.fC,M.fwd.spine1);
  aimBone(B.spine2,B.neck,_P.dM);twistBone(B.spine2,_P.dM,_P.fC,M.fwd.spine2);
  aimBone(B.neck,B.head,_P.dU);
  if(B.headtopend)aimBone(B.head,B.headtopend,_P.up);
  twistBone(B.head,_P.up,_P.fHd,M.fwd.head);
  // which skeleton arm/leg is the character's right? the one with the smaller x in the root frame
  const sides=[];
  for(let i=0;i<2;i++){R.arms[i].sh.getWorldPosition(_P.s[i]);R.arms[i].el.getWorldPosition(_P.e[i]);R.arms[i].hd.getWorldPosition(_P.w[i]);
    R.legs[i].lg.getWorldPosition(_P.l[i]);R.legs[i].kn.getWorldPosition(_P.k[i]);R.legs[i].an.getWorldPosition(_P.n[i])}
  _P.t.copy(_P.s[0]);root.worldToLocal(_P.t);const ax0=_P.t.x;_P.t.copy(_P.s[1]);root.worldToLocal(_P.t);const ax1=_P.t.x;
  _P.t.copy(_P.l[0]);root.worldToLocal(_P.t);const lx0=_P.t.x;_P.t.copy(_P.l[1]);root.worldToLocal(_P.t);const lx1=_P.t.x;
  const armSide=ax0<ax1?['right','left']:['left','right'],legSide=lx0<lx1?['right','left']:['left','right'];
  for(let i=0;i<2;i++){
    const a=armSide[i];
    _P.a.copy(_P.e[i]).sub(_P.s[i]).normalize();aimBone(B[a+'arm'],B[a+'forearm'],_P.a);
    _P.b.copy(_P.w[i]).sub(_P.e[i]).normalize();aimBone(B[a+'forearm'],B[a+'hand'],_P.b);
    const l=legSide[i];
    _P.a.copy(_P.k[i]).sub(_P.l[i]).normalize();aimBone(B[l+'upleg'],B[l+'leg'],_P.a);
    _P.b.copy(_P.n[i]).sub(_P.k[i]).normalize();aimBone(B[l+'leg'],B[l+'foot'],_P.b);
    if(B[l+'toebase']){R.legs[i].an.getWorldDirection(_P.a);aimBone(B[l+'foot'],B[l+'toebase'],_P.a)}
  }
  // the sword stays in the hand of the model
  const sw=R.sword,hand=B[armSide[0]+'hand'];
  hand.getWorldPosition(_P.a);R.arms[0].hd.getWorldPosition(_P.b);
  _P.t.copy(_P.a);sw.parent.worldToLocal(_P.t);_P.a.copy(_P.b);sw.parent.worldToLocal(_P.a);
  sw.position.copy(M.swordBase).add(_P.t.sub(_P.a));
}
/*MODEL-MATH-END*/

const bn=n=>String(n).toLowerCase().replace(/^mixamorig[:_]?/,'').replace(/[^a-z0-9]/g,'');
function findBones(scene){
  const o={};
  scene.traverse(n=>{if(n.isBone||/mixamo/i.test(n.name||'')){const k=bn(n.name);if(!o[k])o[k]=n}});
  return o;
}
function prepModel(gltf){
  const b=findBones(gltf.scene);
  for(const k of BONE_NEED)if(!b[k])return null;
  return {scene:gltf.scene};
}
async function startModelLoad(){
  return;           // stock models stay off: the player wants distinct human heroes
  if(MODELS.loading||MODELS.ready||(typeof location!=='undefined'&&String(location.search).includes('nomodel'))||save.models===false)return;
  MODELS.loading=true;
  try{
    const [gl,su]=await Promise.all([import('three/addons/loaders/GLTFLoader.js'),import('three/addons/utils/SkeletonUtils.js')]);
    MODELS.SU=su;const loader=new gl.GLTFLoader();
    const load=async file=>{for(const base of MODEL_BASES){try{return await loader.loadAsync(base+file)}catch(_){}}return null};
    const m=await loader.loadAsync('./Soldier.glb').catch(()=>null),w=null;
    if(m)MODELS.male=prepModel(m);
    if(w)MODELS.female=prepModel(w);
    MODELS.ready=!!(MODELS.male||MODELS.female);
    if(MODELS.ready)upgradeAll();
  }catch(e){}
  MODELS.loading=false;
}
const styleKey=st=>Object.keys(STY).find(k=>STY[k]===st)||'';
const coarseDevice=()=>typeof coarse!=='undefined'&&coarse;
function wantsModel(f){
  if(!f.st||f.model||MODELS.bad||save.models===false)return null;
  if(f.st.hero)return MODELS.male||null;      // heroes wear the skinned model; enemies keep the built-in body
  return null;
  const k=styleKey(f.st);
  const hero=!!f.st.hero||k==='bossMirror';
  if(!hero&&k!=='echo')return null;
  if(k==='echo'&&coarseDevice()&&save.gfx!=='high')return null;
  return (f.st.fem?MODELS.female:MODELS.male)||null;
}
function tryAttach(f){
  const src=wantsModel(f);if(!src)return false;
  try{return attachModel(f,src)}catch(e){try{disposeModel(f)}catch(_){}return false}
}
function attachModel(f,src){
  const R=f.rig,root=R.root,k=styleKey(f.st),look=MODEL_LOOK[k]||{c:0xffffff,s:1};
  const obj=MODELS.SU.clone(src.scene);
  obj.traverse(n=>{if(n.isMesh){n.castShadow=true;n.receiveShadow=true;n.frustumCulled=false}});
  let reshaped=false;
  if(BODY_MORPH[k])obj.traverse(n=>{if(n.isSkinnedMesh&&morphSkinned(n,k))reshaped=true});
  root.add(obj);root.updateMatrixWorld(true);
  const bones=findBones(obj),use={};
  for(const n of BONE_NEED)use[n]=bones[n];
  for(const n of BONE_OPT)if(bones[n])use[n]=bones[n];
  // face the way the fighter faces
  const sr=new THREE.Vector3(),sl=new THREE.Vector3(),F=new THREE.Vector3();
  use.rightarm.getWorldPosition(sr);use.leftarm.getWorldPosition(sl);
  root.worldToLocal(sr);root.worldToLocal(sl);
  F.set(0,1,0).cross(sr.sub(sl));F.y=0;
  if(F.lengthSq()>1e-8)obj.rotation.y=-Math.atan2(F.x,F.z);
  obj.updateMatrixWorld(true);
  // size: model hips at the height of the skeleton's hips
  const hp=new THREE.Vector3(),hm=new THREE.Vector3();
  R.hips.getWorldPosition(hp);root.worldToLocal(hp);use.hips.getWorldPosition(hm);root.worldToLocal(hm);
  const sc=(hp.y/Math.max(.01,hm.y))*look.s;obj.scale.setScalar(sc);obj.updateMatrixWorld(true);
  // rest pose + each torso bone's forward axis in its own frame
  const rest={},fwd={},fw=new THREE.Vector3(),q=new THREE.Quaternion();
  root.getWorldDirection(fw);
  for(const n in use)rest[n]=use[n].quaternion.clone();
  for(const n of ['hips','spine','spine1','spine2','head']){use[n].getWorldQuaternion(q);q.invert();fwd[n]=fw.clone().applyQuaternion(q)}
  // own copies of the materials so tint and hit-flash do not leak between characters
  const mats=[];
  obj.traverse(n=>{if(n.isMesh){const ms=Array.isArray(n.material)?n.material:[n.material];const cl=ms.map(m=>{const c=m.clone();c.userData.em=c.emissive?c.emissive.clone():null;if(reshaped&&n.geometry&&n.geometry.attributes.color){c.vertexColors=true;c.needsUpdate=true}mats.push(c);return c});n.material=Array.isArray(n.material)?cl:cl[0]}});
  for(const m of mats){
    if(m.color)m.color.multiply(new THREE.Color(look.c));
    if(look.em&&m.emissive){m.emissive.set(look.em);m.emissiveIntensity=look.emI||.3;m.userData.em=m.emissive.clone()}
    m.envMapIntensity=1.1;
  }
  // gear that follows the bones: hair, helmets, beards, masks, shoulder plates
  const gear=[];
  if(BODY_MORPH[k]){
    const Lh=Math.max(1e-4,use.headtopend?use.headtopend.position.length():use.head.position.length()),qa=new THREE.Quaternion(),qb=new THREE.Quaternion();
    root.getWorldQuaternion(qb);
    const anchor=bone=>{const a=new THREE.Object3D();bone.add(a);bone.getWorldQuaternion(qa);qa.invert();qa.multiply(qb);a.quaternion.copy(qa);a.scale.setScalar(Lh);return a};
    const A={head:anchor(use.head),spine:anchor(use.spine2),neck:anchor(use.neck),leftarm:anchor(use.leftarm),rightarm:anchor(use.rightarm)};
    const gm=(color,rough,metal)=>{const m=new THREE.MeshStandardMaterial({color,roughness:rough==null?.8:rough,metalness:metal?.8:.05});gear.push(m);return m};
    for(const g of buildGear(k,A,gm))gear.push(g);
  }
  // hide the built-in body, keep the sword and the glow effects
  const keep=new Set([R.sword,R.ring].concat(R.shards.map(s=>s.m)));
  const hidden=[];
  const walk=node=>{for(const c of node.children){if(keep.has(c)||c===obj)continue;if(c.isMesh){if(c.visible){c.visible=false;hidden.push(c)}}else walk(c)}};
  walk(root);
  for(const c of [R.capeA,R.capeB])c.traverse(n=>{if(n.isMesh&&n.visible){n.visible=false;hidden.push(n)}});
  f.model={obj,bones:use,rest,fwd,mats,hidden,gear,swordBase:R.sword.position.clone(),checked:false};
  modelRetarget(f);
  // safety net: if the pose is wildly off, give the built-in body back
  const a=new THREE.Vector3(),b=new THREE.Vector3();
  use.head.getWorldPosition(a);R.head.getWorldPosition(b);
  const ws=root.getWorldScale(new THREE.Vector3()).x||1,d=a.distanceTo(b);
  if(!isFinite(d)||d>.9*ws){disposeModel(f);MODELS.bad=true;return false}
  return true;
}
function disposeModel(f){
  const M=f.model;if(!M)return;
  for(const m of M.mats)try{m.dispose()}catch(_){}
  for(const g of (M.gear||[])){try{if(g.isMesh){g.geometry.dispose();g.material&&g.material.dispose()}else g.dispose()}catch(_){}}
  for(const h of M.hidden)h.visible=true;
  if(M.obj.parent)M.obj.parent.remove(M.obj);
  f.rig.sword.position.copy(M.swordBase);
  f.model=null;
}
function modelFlash(f){
  const fl=Math.min(1,(f.flash||0)*.9);
  for(const m of f.model.mats)if(m.emissive&&m.userData.em){m.emissive.copy(m.userData.em);if(fl>.02)m.emissive.r+=fl,m.emissive.g+=fl*.55,m.emissive.b+=fl*.45}
}
function upgradeAll(){
  if(state==='menu'||state==='story'){buildPlayer(avIdx);resetHero();P.pos.set(0,0,10);renderAvatar();return}
  tryAttach(P);for(const e of enemies)tryAttach(e);for(const id in NET.rp)tryAttach(NET.rp[id]);
}

/* ---- MEDKIT: heals half your health after a short channel. H, L1 on a pad, or the + button ---- */
const MED_MAX=3,MED_T=1.3;
let coinTxt='',medShown=-1;
function medInit(f){if(f.med===undefined){f.med=1;f.medT=0}}
function useMedkit(){
  const f=P;medInit(f);
  if(f.dead||f.medT>0||f.med<=0||NET.paused)return;
  if(f.hp>=f.maxHp-1){toast('Health is already full','#bfe6ff');return}
  f.medT=MED_T;Snd.play('pickup');toast('Using medkit… stay still','#7dffc0');
}
function medTick(f,dt,stunned){
  medInit(f);
  if(buf.med>0){buf.med=0;useMedkit()}
  if(f.medT>0){
    if(stunned||f.dashT>0||f.sliding||f.dead||buf.atk>0||buf.dash>0||buf.jump>0){f.medT=0;toast('Medkit interrupted','#ff8aa0');return}
    f.medT-=dt;
    if(Math.random()<dt*30)emit(f.pos.x+rnd(-.4,.4),.3,f.pos.z+rnd(-.4,.4),0,rnd(.8,1.8),0,.6,.2,.03,.4,1,.6,.8,0,0);
    if(f.medT<=0){
      f.medT=0;f.med=Math.max(0,f.med-1);
      const h=Math.round(f.maxHp*(DM()?.35:.5));f.hp=Math.min(f.maxHp,f.hp+h);
      floater(f.pos.x,2.4,f.pos.z,'+'+h,'#7dffc0',1.3);Snd.play('boon');ringFx(f.pos.x,f.pos.z,.4,3,.5,0x7dffc0,.9);
    }
  }
}

/* ---- CUSTOMIZABLE HUD: drag, resize and fade every control, the map included ---- */
const HUD_ITEMS=[['bAtk','Sword'],['bSlide','Slide'],['bDash','Dash'],['bJump','Jump'],['bRun','Run'],['bPulse','Ability'],['bMed','Medkit'],
  ['hpBox','Health'],['skillBar','Ability bar'],['minimap','Map'],['coinHud','Moonsilver and medkits'],['topR','Pause and sound'],['joyBase','Joystick']];
let HUDEDIT=false,hudSel=null,hudDrag=null;
const hudCfg=()=>{if(!save.hud||typeof save.hud!=='object')save.hud={items:{},bo:1,stick:'float'};if(!save.hud.items)save.hud.items={};return save.hud};
const hudById=id=>document.getElementById(id);
function hudApply(){
  const c=hudCfg();
  document.body.style.setProperty('--bo',c.bo);
  for(const [id] of HUD_ITEMS){
    const e=hudById(id);if(!e)continue;
    e.dataset.hud=id;
    const it=c.items[id];
    if(!it){e.style.translate='';e.style.scale='';continue}
    const move=id!=='joyBase'||c.stick==='fixed';
    e.style.translate=move?(it.fx*innerWidth)+'px '+(it.fy*innerHeight)+'px':'';
    e.style.scale=it.s||1;
  }
}
function hudHit(x,y){
  for(let i=HUD_ITEMS.length-1;i>=0;i--){
    const e=hudById(HUD_ITEMS[i][0]);if(!e)continue;
    const r=e.getBoundingClientRect();
    if(r.width>0&&x>=r.left-8&&x<=r.right+8&&y>=r.top-8&&y<=r.bottom+8)return HUD_ITEMS[i][0];
  }
  return null;
}
function hudKeepOn(id){
  const c=hudCfg(),it=c.items[id],e=hudById(id);if(!it||!e)return;
  const r=e.getBoundingClientRect(),m=24;
  if(r.right<m)it.fx+=(m-r.right)/innerWidth;
  if(r.left>innerWidth-m)it.fx-=(r.left-(innerWidth-m))/innerWidth;
  if(r.bottom<m)it.fy+=(m-r.bottom)/innerHeight;
  if(r.top>innerHeight-m)it.fy-=(r.top-(innerHeight-m))/innerHeight;
  hudApply();
}
function hudSelect(id){
  hudSel=id;
  document.querySelectorAll('.hudsel').forEach(e=>e.classList.remove('hudsel'));
  const e=id&&hudById(id);if(e)e.classList.add('hudsel');
  const nm=id?HUD_ITEMS.find(x=>x[0]===id)[1]:null;
  $('heName').textContent=nm?nm+(id==='joyBase'&&hudCfg().stick!=='fixed'?'  (switch to a fixed stick to move it)':''):'Tap a control, then drag it';
}
function hudStickLabel(){$('heStick').textContent='Stick: '+(hudCfg().stick==='fixed'?'Fixed':'Floating')}
function enterHudEdit(){
  HUDEDIT=true;document.body.classList.add('hudedit');showScreen(null);
  if(!el.coinHud.textContent)el.coinHud.textContent='◈ 0   ✚ 1';
  hudSelect(null);hudStickLabel();hudApply();
}
function exitHudEdit(){HUDEDIT=false;document.body.classList.remove('hudedit');hudSelect(null);writeSave();showScreen('pause')}
function hudButton(a){
  const c=hudCfg();
  if(a==='done')return exitHudEdit();
  if(a==='reset'){save.hud={items:{},bo:1,stick:'float'};hudApply();hudSelect(null);hudStickLabel();return}
  if(a==='stick'){c.stick=c.stick==='fixed'?'float':'fixed';hudStickLabel();hudApply();hudSelect(hudSel);return}
  if(a==='od'||a==='ou'){c.bo=Math.max(.25,Math.min(1,Math.round((c.bo+(a==='ou'?.1:-.1))*10)/10));hudApply();return}
  if(a==='dec'||a==='inc'){
    if(!hudSel)return;
    const it=c.items[hudSel]||(c.items[hudSel]={fx:0,fy:0,s:1});
    it.s=Math.max(.5,Math.min(2.4,(it.s||1)*(a==='inc'?1.1:1/1.1)));hudApply();hudKeepOn(hudSel);
  }
}
function initHud(){
  $('hudEdit').addEventListener('click',e=>{const b=e.target.closest('[data-h]');if(b)hudButton(b.dataset.h)});
  document.addEventListener('pointerdown',e=>{
    if(!HUDEDIT)return;
    if(e.target.closest&&e.target.closest('#hudEdit'))return;
    e.preventDefault();
    const id=hudHit(e.clientX,e.clientY);hudSelect(id);
    if(id){const it=hudCfg().items[id]||{fx:0,fy:0};hudDrag={id,sx:e.clientX,sy:e.clientY,fx:it.fx||0,fy:it.fy||0,pid:e.pointerId}}
  },true);
  document.addEventListener('pointermove',e=>{
    if(!HUDEDIT||!hudDrag||e.pointerId!==hudDrag.pid)return;
    e.preventDefault();
    const c=hudCfg();if(hudDrag.id==='joyBase'&&c.stick!=='fixed')return;
    const it=c.items[hudDrag.id]||(c.items[hudDrag.id]={fx:0,fy:0,s:1});
    it.fx=hudDrag.fx+(e.clientX-hudDrag.sx)/innerWidth;it.fy=hudDrag.fy+(e.clientY-hudDrag.sy)/innerHeight;
    hudApply();hudKeepOn(hudDrag.id);
  },true);
  const up=e=>{if(hudDrag&&e.pointerId===hudDrag.pid){hudDrag=null;writeSave()}};
  document.addEventListener('pointerup',up,true);document.addEventListener('pointercancel',up,true);
  $('setHud').onclick=enterHudEdit;
  hudApply();
}

/* =====================================================================
   DIFFERENT PEOPLE, SAME HEIGHT
   Every avatar reshapes the shared body model: shoulders, chest, waist,
   hips, arms, thighs, calves, neck, and the face (jaw, chin, nose, brow,
   cheeks). Nothing changes the height, so nobody is bigger than anybody
   else. Skin and outfit colours differ, and each one wears different gear.
   ===================================================================== */
const BODY_MORPH={
  wanderer:{lat:[1,.98,1.02],dep:[1,1,1],arm:1,thigh:1,calf:1,neck:1,hand:1,foot:1,head:{w:1,d:1,jaw:.02,chin:.05,nose:.05,brow:.05,cheek:0},skin:[1,.93,.86],outfit:[.9,1,.88]},
  warden:{lat:[1.08,1.1,1.15],dep:[1.1,1.12,1.14],arm:1.2,thigh:1.1,calf:1.06,neck:1.28,hand:1.08,foot:1.05,head:{w:1.07,d:1.03,jaw:.2,chin:.14,nose:.12,brow:.24,cheek:.05},skin:[.93,.77,.64],outfit:[.82,.72,.6]},
  titan:{lat:[1.12,1.12,1.26],dep:[1.15,1.15,1.22],arm:1.42,thigh:1.2,calf:1.12,neck:1.42,hand:1.15,foot:1.1,head:{w:1.09,d:1.06,jaw:.32,chin:.22,nose:.12,brow:.32,cheek:.08},skin:[.78,.58,.46],outfit:[.52,.52,.58],stripe:[.75,.08,.08]},
  shade:{lat:[1.06,.86,.94],dep:[1,.9,.95],arm:.88,thigh:1.02,calf:.94,neck:.85,hand:.92,foot:.95,head:{w:.94,d:.98,jaw:-.1,chin:-.1,nose:-.05,brow:-.05,cheek:.1},skin:[1,.88,.78],outfit:[.55,.72,.6]},
  seer:{lat:[.96,.88,.9],dep:[.95,.88,.92],arm:.85,thigh:.9,calf:.9,neck:.82,hand:.9,foot:.92,head:{w:.92,d:.96,jaw:-.16,chin:-.12,nose:-.08,brow:-.1,cheek:.14},skin:[.97,.9,.92],outfit:[.74,.8,1]},
  phantom:{lat:[.98,.9,1],dep:[.95,.9,.95],arm:.95,thigh:.96,calf:1,neck:.9,hand:.95,foot:1,head:{w:.9,d:1,jaw:-.2,chin:.1,nose:.1,brow:.12,cheek:.16},skin:[.84,.9,1],outfit:[.6,.86,.96]},
};
/*MORPH-BEGIN*/
const sm=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a||1)));return t*t*(3-2*t)};
const lerpN=(a,b,t)=>a+(b-a)*t;
/* pos: Float32Array xyz; sidx/swt: 4 influences per vertex; keys[i]: normalised bone name; bp[i]: bind position [x,y,z] in mesh space. Returns {pos,col} */
function morphMesh(pos,sidx,swt,keys,bp,P){
  const n=pos.length/3,out=new Float32Array(pos.length),col=new Float32Array(pos.length);
  const idx={};keys.forEach((k,i)=>{if(!(k in idx))idx[k]=i});
  const B=k=>bp[idx[k]];
  const need=['hips','spine1','spine2','neck','head','leftarm','rightarm'];
  for(const k of need)if(idx[k]===undefined)return null;
  const hip=B('hips'),w1=B('spine1'),ch=B('spine2'),nk=B('neck'),hd=B('head');
  const top=idx.headtopend!==undefined?B('headtopend'):[hd[0],hd[1]+Math.abs(hd[1]-nk[1])*1.5,hd[2]];
  const dArm=[B('rightarm')[0]-B('leftarm')[0],0,B('rightarm')[2]-B('leftarm')[2]];
  const fz=(-dArm[0])>=0?1:-1;                       // F = up x (right-left) -> z component = -dx
  const L=Math.max(1e-6,Math.hypot(top[0]-hd[0],top[1]-hd[1],top[2]-hd[2])),ux=(top[0]-hd[0])/L,uy=(top[1]-hd[1])/L,uz=(top[2]-hd[2])/L;
  const x0=hip[0],z0=hip[2];
  const regionOf=k=>{
    if(/^(hips|spine|spine1|spine2|leftshoulder|rightshoulder)$/.test(k))return 'torso';
    if(/^(left|right)(arm|forearm)$/.test(k))return 'arm';
    if(/^(left|right)hand/.test(k))return 'hand';
    if(/^(left|right)upleg$/.test(k))return 'thigh';
    if(/^(left|right)leg$/.test(k))return 'calf';
    if(/^(left|right)(foot|toe)/.test(k))return 'foot';
    if(k==='neck')return 'neck';
    if(/^head/.test(k))return 'head';
    return 'other';
  };
  const reg=keys.map(regionOf);
  const childOf={};
  for(const s of ['left','right']){childOf[s+'arm']=s+'forearm';childOf[s+'forearm']=s+'hand';childOf[s+'upleg']=s+'leg';childOf[s+'leg']=s+'foot'}
  const prof=(vals,y)=>{ // hips -> waist -> chest, flat beyond
    const a=hip[1],b=w1[1],c=ch[1];
    if(y<=a)return vals[0];if(y<=b)return lerpN(vals[0],vals[1],sm(a,b,y));if(y<=c)return lerpN(vals[1],vals[2],sm(b,c,y));return vals[2];
  };
  const rad={arm:P.arm,thigh:P.thigh,calf:P.calf,neck:P.neck};
  for(let i=0;i<n;i++){
    let x=pos[i*3],y=pos[i*3+1],z=pos[i*3+2];
    const w={torso:0,arm:0,hand:0,thigh:0,calf:0,foot:0,neck:0,head:0,other:0};let tot=0,dom=-1,dw=-1;
    for(let j=0;j<4;j++){const b=sidx[i*4+j],ww=swt[i*4+j];if(ww<=0)continue;w[reg[b]]+=ww;tot+=ww;if(ww>dw){dw=ww;dom=b}}
    if(tot>0)for(const k in w)w[k]/=tot;
    // 1) limbs and neck get thicker or thinner around their own axis
    let rs=0,rw=0;
    for(const k of ['arm','thigh','calf','neck']){if(w[k]>0){rs+=rad[k]*w[k];rw+=w[k]}}
    rs=rw>0?rs/rw:1;
    if(rw>0.001&&dom>=0){
      const dk=keys[dom],ck=childOf[dk];let ax,ay,az,sx,sy,sz;
      const a=bp[dom];
      if(ck&&idx[ck]!==undefined){const c=bp[idx[ck]];sx=a[0];sy=a[1];sz=a[2];ax=c[0]-a[0];ay=c[1]-a[1];az=c[2]-a[2]}
      else if(dk==='neck'){sx=nk[0];sy=nk[1];sz=nk[2];ax=hd[0]-nk[0];ay=hd[1]-nk[1];az=hd[2]-nk[2]}
      else {sx=a[0];sy=a[1];sz=a[2];ax=0;ay=1;az=0}
      const al=Math.hypot(ax,ay,az)||1;ax/=al;ay/=al;az/=al;
      let t=(x-sx)*ax+(y-sy)*ay+(z-sz)*az;t=Math.max(0,Math.min(al,t));
      const cx=sx+ax*t,cy=sy+ay*t,cz=sz+az*t,f=lerpN(1,rs,Math.min(1,rw));
      x=cx+(x-cx)*f;y=cy+(y-cy)*f;z=cz+(z-cz)*f;
    }
    // hands and feet scale around their own joint, sideways only for feet so soles stay on the floor
    if(w.hand>.5&&dom>=0){const a=bp[dom],f=lerpN(1,P.hand,w.hand);x=a[0]+(x-a[0])*f;y=a[1]+(y-a[1])*f;z=a[2]+(z-a[2])*f}
    if(w.foot>.5&&dom>=0){const a=bp[dom],f=lerpN(1,P.foot,w.foot);x=a[0]+(x-a[0])*f;z=a[2]+(z-a[2])*f}
    // 2) body build: chest, waist and hips sideways and front to back, about the body's centre line
    const own=1-w.head-w.neck*.6;
    if(own>0){
      let yRef=y;
      yRef=lerpN(yRef,ch[1],w.arm+w.hand);
      yRef=lerpN(yRef,hip[1],w.thigh+w.calf+w.foot);
      const lat=lerpN(1,prof(P.lat,yRef),Math.max(0,Math.min(1,own))),dep=lerpN(1,prof(P.dep,yRef),Math.max(0,Math.min(1,own)));
      x=x0+(x-x0)*lat;z=z0+(z-z0)*dep;
    }
    // 3) the face: width, depth, jaw, chin, nose, brow, cheeks
    if(w.head>.04){
      const hw=Math.min(1,w.head*1.4);
      const dx=x-hd[0],dy=y-hd[1],dz=z-hd[2];
      const t=(dx*ux+dy*uy+dz*uz)/L;                    // 0 at the skull base, 1 at the crown
      const fwd=dz*fz/L,lat=dx/L;                       // forward / sideways, in head lengths
      const H=P.head;
      let nx=dx,nz=dz;
      nx*=lerpN(1,H.w,hw);nz*=lerpN(1,H.d,hw);
      const lowJaw=sm(.45,-.05,t);                      // 1 at the jaw, 0 above the cheekbones
      nx*=1+H.jaw*lowJaw*hw;
      const front=Math.max(0,fwd)>0?1:0;
      nz+=fz*L*H.chin*.35*sm(.32,-.02,t)*front*hw;
      nz+=fz*L*H.nose*.28*Math.exp(-((t-.42)*(t-.42))/.012)*Math.exp(-(lat*lat)/.006)*front*hw;
      nz+=fz*L*H.brow*.25*Math.exp(-((t-.68)*(t-.68))/.006)*front*hw;
      nx*=1+H.cheek*.35*Math.exp(-((t-.42)*(t-.42))/.02)*hw;
      x=hd[0]+nx;z=hd[2]+nz;
    }
    out[i*3]=x;out[i*3+1]=y;out[i*3+2]=z;
    // 4) colours: skin for hands, neck and face; outfit everywhere else; optional face stripe
    const sk=Math.min(1,w.hand+w.neck*.8+w.head*.55),o=1-sk;
    let r=P.outfit[0]*o+P.skin[0]*sk,g=P.outfit[1]*o+P.skin[1]*sk,b=P.outfit[2]*o+P.skin[2]*sk;
    if(P.stripe&&w.head>.5){
      const dx=x-hd[0],dy=y-hd[1],dz=z-hd[2],t=(dx*ux+dy*uy+dz*uz)/L,fwd=dz*fz/L,lat=dx/L;
      if(fwd>.05&&Math.abs(lat+.18)<.08&&t>.38&&t<.95){r=lerpN(r,P.stripe[0],.88);g=lerpN(g,P.stripe[1],.88);b=lerpN(b,P.stripe[2],.88)}
    }
    col[i*3]=r;col[i*3+1]=g;col[i*3+2]=b;
  }
  return {pos:out,col};
}
/*MORPH-END*/
const MORPH_CACHE={};
/* give a skinned mesh its own reshaped geometry (cached per avatar) */
function morphSkinned(mesh,key,srcGeoUuid){
  const P=BODY_MORPH[key];if(!P)return false;
  const g=mesh.geometry,sk=mesh.skeleton;
  if(!g||!sk||!g.attributes.skinIndex||!g.attributes.skinWeight)return false;
  const ck=key+':'+(srcGeoUuid||g.uuid);
  let hit=MORPH_CACHE[ck];
  if(!hit){
    const keys=sk.bones.map(b=>bn(b.name)),bp=[];
    const m=new THREE.Matrix4();
    for(let i=0;i<sk.bones.length;i++){
      m.copy(sk.boneInverses[i]).invert();
      if(mesh.bindMatrixInverse)m.premultiply(mesh.bindMatrixInverse);
      bp.push([m.elements[12],m.elements[13],m.elements[14]]);
    }
    const r=morphMesh(g.attributes.position.array,g.attributes.skinIndex.array,g.attributes.skinWeight.array,keys,bp,P);
    if(!r)return false;
    const ng=g.clone();
    ng.setAttribute('position',new THREE.BufferAttribute(r.pos,3));
    ng.setAttribute('color',new THREE.BufferAttribute(r.col,3));
    hit=MORPH_CACHE[ck]=ng;
  }
  mesh.geometry=hit;
  return true;
}

/* ---- gear: hair, helmets, beards, masks, goggles, shoulder plates ----
   Everything is placed in head-lengths (L) on anchors that follow the bones. */
function buildGear(key,A,mk){
  const out=[];
  const add=(anchor,geo,mat,x,y,z,sx=1,sy=1,sz=1,rx=0,ry=0,rz=0)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.rotation.set(rx,ry,rz);m.castShadow=true;anchor.add(m);out.push(m);return m};
  const sph=(r=1)=>new THREE.SphereGeometry(r,18,12),cap=(r,l)=>new THREE.CapsuleGeometry(r,l,4,10),box=(a,b,c)=>rbox(a,b,c),tor=(r,t)=>new THREE.TorusGeometry(r,t,8,24);
  const H=A.head,S=A.spine,N=A.neck,LA=A.leftarm,RA=A.rightarm;
  const hair=(color,rx=-.4,sc=1)=>add(H,new THREE.SphereGeometry(1,20,12,0,Math.PI*2,0,Math.PI*.56),mk(color,.85),0,.56,-.06,.56*sc,.56*sc,.6*sc,rx);
  const beard=(color,sz=1)=>add(H,sph(),mk(color,.95),0,.02,.2,.4*sz,.34*sz,.34*sz);
  const pauldron=(color,metal,sz=1)=>{for(const a of [LA,RA]){add(a,sph(),mk(color,metal?.35:.7,metal),0,.12,0,.36*sz,.26*sz,.36*sz)}};
  switch(key){
    case 'wanderer':
      hair('#2a1d14');add(N,tor(.5,.1),mk('#6a2f22',.9),0,.1,.0,1.1,1.1,1.1,Math.PI/2);        // scarf
      add(S,box(.12,1.6,.06),mk('#3a2a1e',.8),.18,.1,.4,1,1,1,0,0,.4);break;                    // strap
    case 'warden':
      add(H,new THREE.SphereGeometry(1,22,14,0,Math.PI*2,0,Math.PI*.58),mk('#8d949c',.35,true),0,.6,-.02,.62,.6,.66,-.2);      // helmet
      add(H,box(.1,.5,.06),mk('#8d949c',.35,true),0,.42,.62);                                                                  // nasal guard
      add(H,box(.06,.1,.8),mk('#b0463a',.7),0,1.05,-.05);                                                                      // crest
      beard('#7a5230',1.1);add(H,cap(.07,.5),mk('#7a5230',.95),-.1,-.35,.3);add(H,cap(.07,.5),mk('#7a5230',.95),.1,-.35,.3);
      pauldron('#8d949c',true,1.25);add(N,tor(.62,.16),mk('#5a4634',1),0,.1,.0,1.3,1.1,1.3,Math.PI/2);break;                 // fur collar
    case 'titan':
      beard('#c9c9ce',1.35);add(N,tor(.7,.18),mk('#3a2f2a',.95),0,.1,0,1.5,1.2,1.5,Math.PI/2);
      pauldron('#4a4d55',true,1.7);add(S,box(1.5,.2,.5),mk('#2a2d33',.4,true),0,-.6,.0);break;
    case 'shade':
      add(H,new THREE.SphereGeometry(1,20,12,0,Math.PI*2,0,Math.PI*.7),mk('#1d2a26',.9),0,.55,-.08,.64,.62,.68,-.25);            // hood
      add(H,box(.8,.34,.3),mk('#10161a',.8),0,.14,.38);                                                                           // mask
      add(H,cap(.12,.8),mk('#17110d',.85),0,.5,-.62,1,1,1,.5);break;                                                              // tail of hair
    case 'seer':
      hair('#e9e2ff',-.5,1.04);add(H,cap(.2,1.3),mk('#e9e2ff',.85),0,-.2,-.5);
      add(H,tor(.5,.045),mk('#ffd36b',.3,true),0,.78,.0,1,1,1,Math.PI/2);add(H,sph(.07),mk('#9ad8ff',.2,true),0,.8,.5);          // circlet and gem
      add(N,tor(.7,.12),mk('#4a5a9a',.8),0,.1,0,1.5,1.1,1.5,Math.PI/2);break;                                                  // shawl
    case 'phantom':
      hair('#aeeaff',-.3,1.08);add(H,box(.95,.2,.3),mk('#0a1f2a',.2,true),0,.46,.44);add(H,box(.85,.1,.06),new THREE.MeshBasicMaterial({color:0x5ad8ff}),0,.46,.6);   // visor
      pauldron('#2a4a5a',true,.9);break;
  }
  return out;
}

/* ---- HIT FEEDBACK, the way a shooter does it: you are never staggered, you are told ---- */
const HITIND=[],HITMK=[];
function addHitIndicator(src,dmg){
  const f=P;
  if(src){
    const vx=src.x-f.pos.x,vz=src.z-f.pos.z;
    if(vx*vx+vz*vz>.04)HITIND.push({ang:Math.atan2(-vx,vz)+camYaw,t:1.2,w:clamp(dmg/Math.max(1,f.maxHp)*3.2,.45,1)});   // 0 = up the screen, + = clockwise
  }
  if(HITIND.length>6)HITIND.shift();
}
function addHitMarker(e,kill){
  HITMK.push({x:e.pos.x,y:(e.y||0)+1.5,z:e.pos.z,t:kill?.5:.3,k:kill?.5:.3,kill:!!kill});
  if(HITMK.length>8)HITMK.shift();
}
function hitTick(raw){
  for(let i=HITIND.length-1;i>=0;i--){HITIND[i].t-=raw;if(HITIND[i].t<=0)HITIND.splice(i,1)}
  for(let i=HITMK.length-1;i>=0;i--){HITMK[i].t-=raw;if(HITMK[i].t<=0)HITMK.splice(i,1)}
}
function drawHits(g,s){
  const W=fxc.width,H=fxc.height,cx=W/2,cy=H/2,r=Math.min(W,H)*.33;
  g.lineCap='round';
  for(const h of HITIND){
    const a=clamp(h.t/1.2,0,1),th=h.ang-Math.PI/2;
    g.strokeStyle=`rgba(255,45,70,${(a*.95*h.w).toFixed(3)})`;g.lineWidth=(16+10*h.w)*s;
    g.beginPath();g.arc(cx,cy,r,th-.34,th+.34);g.stroke();
    g.strokeStyle=`rgba(255,200,205,${(a*.8*h.w).toFixed(3)})`;g.lineWidth=4*s;
    g.beginPath();g.arc(cx,cy,r+13*s,th-.28,th+.28);g.stroke();
  }
  for(const m of HITMK){
    const p=toScreen(m.x,m.y,m.z);if(!p)continue;
    const a=clamp(m.t/m.k,0,1),sz=(m.kill?17:11)*s*(1.35-a*.35);
    g.strokeStyle=m.kill?`rgba(255,60,70,${a})`:`rgba(255,255,255,${a})`;g.lineWidth=(m.kill?4:3)*s;
    g.beginPath();
    for(const [dx,dy] of [[-1,-1],[1,-1],[-1,1],[1,1]]){g.moveTo(p.x+dx*sz*.35,p.y+dy*sz*.35);g.lineTo(p.x+dx*sz,p.y+dy*sz)}
    g.stroke();
  }
}

function startRun(li,mode){tryFullscreen();
  li=+li;if(!(li>=0&&li<LEVELS.length)){alert('Invalid level');return}
  try{Snd.init();Snd.resume();Music.start()}catch(_){}
  headshots=0;
  if(mode!=='retry'){DAILY=mode==='daily'?today():0;rollRun(li)}
  if(mode==='fresh'||mode==='daily')boons=[];
  else if(mode==='retry')boons=levelBoons.slice();
  levelBoons=boons.slice();
  if(!P||P.av!==AV[avIdx]||P.sw!==SWORDS[swIdx])buildPlayer(avIdx);
  recalcStats();loadLevel(li);resetGame();
  bodyEl.classList.add('playing');
  const go=()=>{state='play';showScreen(null);showChamber('Level '+(li+1),LV.name);last=performance.now();setTimeout(()=>{if(state==='play')showTip('The Echoes here carry '+ARMS_NAME[li]+'. '+MAP_INTRO[li]+' Tap the map to enlarge it.',7000)},3000)};
  if(mode==='retry')go();
  else{
    state='story';
    el.stTitle.textContent=LV.name;
    const storyFn=STORY[li]||STORY[STORY.length-1]||(n=> (LV.sub||'Begin the descent.'));
    try{el.stText.textContent=storyFn(nm())+OBJ_TEXT(nm())}catch(_){el.stText.textContent=(LV.sub||'Begin the descent.')+OBJ_TEXT(nm())}
    showScreen('story');storyGo=go;
  }
  el.tip.classList.remove('on');
  if(li===0)setTimeout(()=>{if(state==='play')tipOnce(1,coarse||bodyEl.classList.contains('touch')?'Drag on the left side of the screen to move.':'Move with WASD or the arrow keys.')},1800);
  setTimeout(()=>{if(state==='play')tipOnce(32,FLOW?'Follow the main road. Solve its puzzles to open the boss door.':'Side halls break off the road. Each holds a fragment — take them all or the end will not open.')},5200);
  last=performance.now();
}
$('dailyBtn').onclick=()=>startRun(today()%LEVELS.length,'daily');
$('stGo').addEventListener('click',()=>{if(contracts.length)setTimeout(()=>toast(runBrief().trim(),'#ffe39a'),2200)});
$('stGo').addEventListener('click',()=>{if(document.body.classList.contains('touch'))setTimeout(()=>toast('Swipe the right side to look around','#8fd3ff'),900)});
$('setLefty').textContent='Left-handed controls: '+(save.lefty?'On':'Off');
{const b=document.createElement('button');b.className='setrow';b.id='setSens';$('setFps').after(b);
  const L=[[.6,'Low'],[1,'Normal'],[1.5,'High'],[2,'Very high']],show=()=>b.textContent='Look sensitivity: '+(L.find(v=>v[0]===(save.sens||1))||L[1])[1];
  b.onclick=()=>{const i=L.findIndex(v=>v[0]===(save.sens||1));save.sens=L[(i+1)%L.length][0];writeSave();show()};show()}
const startGame=()=>{if(state==='menu')toAvatars();else startRun(levelIdx,'retry')};
function pauseGame(){
  if(state!=='play')return;
  if(NET.started){NET.paused=true;el.pstats.textContent='Co-op: your team keeps playing. You cannot be hurt while this menu is open.';el.setShake.textContent='Screen shake: '+(save.shake?'On':'Off');el.setGfx.textContent=gfxLabel();showScreen('pause');return}
  state='paused';
  el.pstats.textContent=`Level ${levelIdx+1}  ·  Chamber ${Math.min(encIdx+1,ENC.length)} of ${ENC.length}  ·  ${kills} severed  ·  ${fmtTime(runT)}`+(boons.length?'\nBoons: '+boons.map(b=>BOONS[b].name).join(', '):'');
  el.setShake.textContent='Screen shake: '+(save.shake?'On':'Off');
  $('setLefty').textContent='Left-handed controls: '+(save.lefty?'On':'Off');
  $('setFps').textContent='Show frame rate: '+(save.fps?'On':'Off');
  $('setHaptics').textContent='Vibration: '+(save.haptics===false?'Off':'On');
  el.setGfx.textContent=gfxLabel();
  showScreen('pause');
}
function resumeGame(){if(NET.paused){NET.paused=false;showScreen(null);last=performance.now();return}if(state!=='paused')return;state='play';showScreen(null);last=performance.now()}
let offered=[];
function offerBoons(){
  const pool=Object.keys(BOONS).filter(id=>!boons.includes(id)),picks=[];
  const r=drand(500+encIdx*17+boons.length);
  while(picks.length<3&&pool.length)picks.push(pool.splice(Math.floor(r()*pool.length),1)[0]);
  if(!picks.length)return;
  offered=picks;if(NET.started)NET.choosing=true;else state='choose';
  el.boonSub.textContent='The mirror offers a gift. It lasts for the rest of your run.';
  el.boonCards.innerHTML=picks.map((id,i)=>`<button class="card" data-id="${id}" style="--c:${BOONS[id].c}"><small>${i+1}</small><strong>${BOONS[id].name}</strong><em>${BOONS[id].desc}</em></button>`).join('');
  showScreen('boons');Snd.play('boon');
}
function pickBoon(id){
  if((state!=='choose'&&!NET.choosing)||!BOONS[id])return;
  boons.push(id);recalcStats();if(BOONS[id].now)BOONS[id].now();
  const duo=DUOS.find(d=>(d[0]===id||d[1]===id)&&has(d[0],d[1]));
  toast(duo?duo[2]:BOONS[id].name,BOONS[id].c);Snd.play('pickup');
  NET.choosing=false;state='play';showScreen(null);last=performance.now();
}
el.boonCards.addEventListener('click',e=>{const b=e.target.closest('.card');if(b)pickBoon(b.dataset.id)});
/* ---------------------------------------------------------------------
   RANKS. S / A / B / C, from three things you control:
     DAMAGE  how little you took            (35%)
     PACE    how fast, against a par time   (30%)
     STYLE   finishers, slips, perfect dodges and chains per enemy (35%)
   minus a little for falling in trapdoor halls and eating cannon shells.
   The report card shows what hurt you most and gives a specific tip, and each level remembers your best.
   --------------------------------------------------------------------- */
const RANKS=['C','B','A','S'];
function computeRank(st){
  const par=300+st.levelIdx*45,hp=st.maxHp||100;
  const dmg=clamp(1-st.dmgTaken/(hp*2.2),0,1);
  const pace=clamp(1-(st.runT-par)/par,0,1);
  const style=clamp((st.fin*1.0+st.slips*.7+st.perfects*.8+st.maxCombo/12)/(st.kills*.5+4),0,1);
  const pen=Math.min(.15,st.falls*.02+st.shellHits*.01);
  const score=clamp(dmg*.35+pace*.30+style*.35-pen,0,1);
  const rank=score>=.8?'S':score>=.62?'A':score>=.42?'B':'C';
  return {score,rank,dmg,pace,style,pen,par};
}
const THREAT_TIPS={
  slam:'Overhead slams hurt you most. Their zones are RED: jump or dash out. A slide does not save you.',
  slash:'Slashes and thrusts hurt you most. Their zones are AMBER: slide under them while you are still fast.',
  ring:'Shockwave rings hurt you most. They travel along the ground: jump them.',
  bolt:'Bolts got you the most. Strafe across them, or dash through.',
  shell:'Cannon shells got you the most. Leave the red circle early, or dash through as it lands.',
  blast:'Volatile blasts got you the most. Finish those enemies far from you, ideally near other enemies.',
  hazard:'Traps and fire hurt the most. Watch the floor: vents and slabs flash before they strike.',
};
const reportEl=document.createElement('div');reportEl.id='report';
reportEl.style.cssText='margin:8px auto 0;max-width:min(92vw,520px);padding:10px 14px;background:rgba(14,10,22,.55);border:1px solid #ffffff22;border-radius:12px;color:#e8e0f4;font:13px/1.45 system-ui,sans-serif;text-align:left;display:none';
el.endStats.parentNode.insertBefore(reportEl,el.endStats.nextSibling);
function hideReport(){reportEl.style.display='none'}
function showReport(st,rk,prevRank,better){
  const bar=(v)=>'<span style="display:inline-block;width:90px;height:7px;background:#ffffff1a;border-radius:4px;vertical-align:middle;margin:0 6px"><i style="display:block;height:100%;width:'+Math.round(v*100)+'%;background:#ffb36b;border-radius:4px"></i></span>';
  const tips=reportCard(st,rk);
  reportEl.innerHTML='<div style="font-weight:700;margin-bottom:4px">Report card'+(better&&prevRank?' · <span style="color:#7dffc0">new best rank!</span>':prevRank?' · best so far: '+prevRank:'')+'</div>'
   +'<div>Damage'+bar(rk.dmg)+Math.round(st.dmgTaken)+' taken</div>'
   +'<div>Pace'+bar(rk.pace)+fmtTime(st.runT)+' (par '+fmtTime(rk.par)+')</div>'
   +'<div>Style'+bar(rk.style)+st.fin+' parries · '+st.slips+' slips · '+st.perfects+' perfect dodges</div>'
   +(st.falls||st.shellHits?'<div style="opacity:.8">Mistakes: '+st.falls+' falls · '+st.shellHits+' shells</div>':'')
   +tips.map(t=>'<div style="margin-top:5px;color:#ffe2b8">› '+t+'</div>').join('');
  reportEl.style.display='';
}
function reportCard(st,rk){
  const tips=[];
  let worst=null,wv=0;for(const k in st.dmgBy)if(st.dmgBy[k]>wv){wv=st.dmgBy[k];worst=k}
  if(worst&&wv>st.maxHp*.3)tips.push(THREAT_TIPS[worst]);
  if(st.fin===0)tips.push('Try parrying: swing your sword just as an enemy strikes and the blow never lands.');
  else if(st.slips===0&&worst==='slash')tips.push('Slide-slips refill your skill. Press K while running at an amber strike.');
  if(st.falls>=3)tips.push('Trapdoors: slabs flash red before they drop. Wait on a solid one and jump across.');
  if(rk.rank!=='S'){
    const need=[];
    if(rk.dmg<.7)need.push('take less damage');
    if(rk.pace<.5)need.push('clear faster (par '+fmtTime(rk.par)+')');
    if(rk.style<.5)need.push('parry, slip and perfect-dodge more');
    if(need.length)tips.push('To rank up: '+need.join(', ')+'.');
  }
  return tips.slice(0,3);
}
function showEnd(){
  const win=endWin,lastLevel=levelIdx===LEVELS.length-1;
  state=win?'won':'dead';endTimer=-1;
  let extra='',runScore=0;
  const keep=DAILY?JSON.stringify([save.best,save.unlocked]):null;
  if(win){
    const score=Math.max(0,Math.round(kills*100+perfects*200+maxCombo*25+Math.max(0,420-runT)*4-dmgTaken*3));
    const st=1+(dmgTaken<=160?1:0)+(dmgTaken<=70&&runT<=480?1:0);
    const stat={levelIdx,maxHp:P.maxHp,dmgTaken,runT,kills,fin:RS.fin,slips:RS.slips,perfects,maxCombo,falls:missionStat.falls,shellHits:missionStat.shellHits,dmgBy:Object.assign({},dmgBy)};
    const rk=computeRank(stat),prev=save.best[levelIdx],prevRank=prev&&prev.rank?prev.rank:null;
    const better=!prevRank||RANKS.indexOf(rk.rank)>RANKS.indexOf(prevRank);
    if(!prev||score>prev.score)save.best[levelIdx]={score,stars:Math.max(st,prev?prev.stars:0),time:Math.min(runT,prev?prev.time:1e9),rank:better?rk.rank:prevRank};
    else{prev.stars=Math.max(prev.stars,st);prev.time=Math.min(prev.time,runT);if(better)prev.rank=rk.rank}
    save.stats=save.stats||{};const ls=save.stats;ls.wins=(ls.wins||0)+1;ls.fin=(ls.fin||0)+RS.fin;ls.slips=(ls.slips||0)+RS.slips;ls.perfects=(ls.perfects||0)+perfects;ls.bestChain=Math.max(ls.bestChain||0,maxCombo);
    window.__lastRank={stat,rk,prevRank,better};runScore=score;
    save.unlocked=Math.max(save.unlocked,Math.min(levelIdx+1,LEVELS.length-1));writeSave();
    extra=`<div>Score<b>${score}</b></div><div>Rank<b style="font-size:1.6em;color:${{S:'#ffd36b',A:'#7dffc0',B:'#8fd3ff',C:'#c9c2d6'}[rk.rank]}">${rk.rank}</b></div>`;
    showReport(stat,rk,prevRank,better);
    earnCoins(25+levelIdx*8);
    el.endTitle.textContent=lastLevel?'Nightmares survived':'Level cleared';
    el.endMsg.textContent=lastLevel?`The Great Mirror breaks, and the Moon takes her silver home. For the first time in nine nights the bells of Hollowmere ring, and the sleepers wake into the dawn. No song will keep your name, ${nm().y}, only that the dark was crossed. The glass is only glass again.`:LV.name+' falls silent. The Mirror opens a deeper door, and its Echoes will carry sharper steel.';
  }else{
    el.endTitle.textContent='You fell';
    el.endMsg.textContent=`Cut down in chamber ${Math.min(encIdx+1,ENC.length)}. The echoes remember every move you made.`;
  }
  if(!win)hideReport();
  el.endStats.innerHTML=`<div>Time<b>${fmtTime(runT)}</b></div><div>Severed<b>${kills}</b></div><div>Best chain<b>${maxCombo}</b></div><div>Perfect dodges<b>${perfects}</b></div><div>Damage taken<b>${Math.round(dmgTaken)}</b></div>${extra}`;
  el.next.style.display=(win&&!lastLevel)?'':'none';
  el.next.textContent='Next: '+(win&&!lastLevel?LEVELS[levelIdx+1].name:'');
  $('retry').textContent=win?'Replay level':'Try again';
  if(keep){[save.best,save.unlocked]=JSON.parse(keep);el.next.style.display='none';
    const d=save.daily&&save.daily.date===DAILY?save.daily.score:0;save.daily={date:DAILY,score:Math.max(d,runScore)};coinsDirty=true;
    el.endMsg.textContent+='  Daily best: '+save.daily.score+'.'}
  shareBtn(runScore);
  lbAfterEnd();
  if(!NET.started)el.endMsg.textContent+=nextGoal(win);
  if(headshots)el.endMsg.textContent+=' Headshots: '+headshots+'.';
  if(win&&contracts.length){const done=contracts.filter(c=>c[1]());if(done.length)earnCoins(25*done.length,P.pos.x,P.pos.z);
    el.endMsg.textContent+=' Contracts done: '+done.length+' of '+contracts.length+'.';contracts=[]}
  el.endMsg.textContent+='   ·   +'+coinsRun+' Moonsilver  (◈ '+save.coins+')';bankCoins();
  showScreen('end');
}

/* ---------------------------------------------------------------------
   INPUT
   --------------------------------------------------------------------- */
const COMBOS=[
  {keys:['jump','slide'],win:.22,name:'Moon Cyclone',how:'Jump + Slide together (controller: ✕ + △)',info:'Spin and hit everything around you.'},
  {keys:['jump','atk'],win:.6,name:'Skyfall',how:'Jump, then Sword (✕ then □)',info:'Crash down and blast nearby foes.'},
  {keys:['dash','atk'],win:.45,name:'Silver Rush',how:'Dash, then Sword (○ then □)',info:'A piercing strike straight ahead.'}];
const pressedAt={};let comboReady=0;
function special(c){
  const x=P.pos.x,z=P.pos.z,fx=Math.sin(camYaw),fz=Math.cos(camYaw),cyc=c.name==='Moon Cyclone',rush=c.name==='Silver Rush';
  P.yaw=P.yawT=camYaw;P.iframes=Math.max(P.iframes||0,.5);
  if(c.name==='Skyfall')P.vy=-18;
  startAct(P,cyc?'spin':rush?'thrust':'overhead',cyc?.7:.5,{...ATK.wrath},.05);
  for(const e of DM()?Object.values(NET.rp):enemies){if(e.state==='dead')continue;
    const dx=e.pos.x-x,dz=e.pos.z-z,d=Math.hypot(dx,dz)||1,along=dx*fx+dz*fz;
    if(rush?!(along>0&&along<7&&Math.abs(dx*fz-dz*fx)<1.4):d>(cyc?4.2:5))continue;
    const o={dx:dx/d,dz:dz/d,kb:cyc?9:12,stun:.9,heavy:true};DM()?pvpHit(e,35*P.S.dmg,o):damageEnemy(e,35*P.S.dmg,o)}
  if(rush){P.vel.x+=fx*16;P.vel.z+=fz*16}
  ringFx(x,z,.4,cyc?4.6:5.4,.5,cyc?0x9be0ff:0xffd36b,1);for(let i=0;i<3;i++)sparks({x:x+fx*i,y:1,z:z+fz*i},0,0,12,cyc?0x9be0ff:0xffd36b,8,.14);
  if(save.shake)fovKick=Math.max(fovKick,6);Snd.play('swing',true);toast(c.name.toUpperCase(),'#ffe39a');
}
const press=n=>{if(state!=='play')return;buf[n]=.26;
  const now=performance.now()/1000;pressedAt[n]=now;
  if(now<comboReady||P.dead||P.stun>0)return;
  const c=COMBOS.find(c=>c.keys.includes(n)&&c.keys.every((k,i)=>{const at=pressedAt[k];return at!==undefined&&now-at<=c.win&&(c.win<.3||i===c.keys.length-1||at<=pressedAt[c.keys[i+1]])})&&(c.win<.3||n===c.keys[c.keys.length-1]));
  if(c){comboReady=now+2.5;for(const k of c.keys){buf[k]=0;delete pressedAt[k]}special(c)}
};
const btnPtr=new Map();                  // pointerId -> button id: every finger is tracked on its own
function bindBtn(id,down,up){
  const b=$(id);let mine=new Set();
  b.addEventListener('pointerdown',e=>{
    e.preventDefault();
    mine.add(e.pointerId);b.classList.add('down');
    try{b.setPointerCapture(e.pointerId)}catch(_){}
    if(id!=='bRun')haptic(6);
    down();
  });
  const rel=e=>{
    if(!mine.has(e.pointerId))return;mine.delete(e.pointerId);
    if(!mine.size){b.classList.remove('down');if(up)up()}
  };
  b.addEventListener('pointerup',rel);b.addEventListener('pointercancel',rel);b.addEventListener('lostpointercapture',rel);
  b.addEventListener('contextmenu',e=>e.preventDefault());
}
let jumpHeld=false,atkHeld=false;
const jumpRelease=()=>{jumpHeld=false;if(P.vy>5)P.vy*=.55};
{const b=document.createElement('button'),list=document.createElement('div');b.className='setrow';b.textContent='Combo moves';
  list.style.cssText='display:none;grid-column:1/-1;text-align:left;font-size:13px;line-height:1.4';
  list.innerHTML=COMBOS.map(c=>'<p><b>'+c.name+'</b>: '+c.how+'. '+c.info+'</p>').join('')+'<p>Specials recharge for 2.5 seconds.</p>';
  b.onclick=()=>{list.style.display=list.style.display==='none'?'':'none'};$('setFps').after(b,list);
  const a=document.createElement('button'),names=['Off','Light','Strong'],show=()=>a.textContent='Auto aim: '+names[save.aim??1];
  a.className='setrow';a.onclick=()=>{save.aim=((save.aim??1)+1)%3;writeSave();show()};show();$('setFps').after(a)}
bindBtn('bAtk',()=>{atkHeld=true;press('atk')},()=>{atkHeld=false});bindBtn('bSlide',()=>press('slide'));bindBtn('bMed',()=>press('med'));bindBtn('bDash',()=>press('dash'));
bindBtn('bPulse',()=>press('pulse'));bindBtn('bRun',()=>toggleRun());bindBtn('bJump',()=>{jumpHeld=true;press('jump')},jumpRelease);

const joyS={id:null,ox:0,oy:0,latched:false};
const joyT={x:0,y:0};
function joyMove(e){
  let dx=e.clientX-joyS.ox,dy=e.clientY-joyS.oy;
  const R=Math.max(36,el.joyBase.getBoundingClientRect().width*.5||50);
  let len=Math.hypot(dx,dy)||1;
  autoRunCheck(e,dx,dy,R);
  // floating stick: if the thumb strays far past the rim, the stick slides along with it (no dead ends, like CODM)
  if(hudCfg().stick!=='fixed'&&len>R*1.6){
    const k=(len-R*1.6)/len;joyS.ox+=dx*k;joyS.oy+=dy*k;
    el.joyBase.style.left=joyS.ox+'px';el.joyBase.style.top=joyS.oy+'px';
    dx=e.clientX-joyS.ox;dy=e.clientY-joyS.oy;len=Math.hypot(dx,dy)||1;
  }
  const cl=Math.min(len,R),mag=cl/R,dz=.1;
  const eff=mag<dz?0:(mag-dz)/(1-dz);                      // small dead zone, then full range
  joyT.x=dx/len*eff;joyT.y=dy/len*eff;
  el.joyKnob.style.transform=`translate(${dx/len*cl}px,${dy/len*cl}px)`;
}
// CODM / Free Fire style: push the stick up past its rim (or slide the thumb onto the Run button) and Auto Run switches on
function autoRunCheck(e,dx,dy,R){
  if(joyS.latched||runOn||state!=='play'||(P&&P.dead))return;
  let hit=false;
  const bR=document.getElementById('bRun'),rb=bR?bR.getBoundingClientRect():null;
  if(rb&&rb.width){
    const pad2=rb.width*.35;
    if(e.clientX>=rb.left-pad2&&e.clientX<=rb.right+pad2&&e.clientY>=rb.top-pad2&&e.clientY<=rb.bottom+pad2)hit=true;
  }
  if(!hit&&-dy>R*1.35&&Math.abs(dx)<-dy*.75)hit=true;        // a firm swipe straight up beyond the stick
  if(hit){joyS.latched=true;setRun(true);haptic(18);}
}
el.joyZone.addEventListener('pointerdown',e=>{
  if(joyS.id!==null)return;e.preventDefault();
  joyS.id=e.pointerId;joyS.latched=false;const fixedStick=hudCfg().stick==='fixed';
  if(fixedStick){const rb=el.joyBase.getBoundingClientRect();joyS.ox=rb.left+rb.width/2;joyS.oy=rb.top+rb.height/2}else{joyS.ox=e.clientX;joyS.oy=e.clientY}
  try{el.joyZone.setPointerCapture(e.pointerId)}catch(_){}
  el.joyBase.classList.add('on');if(!fixedStick){el.joyBase.style.left=e.clientX+'px';el.joyBase.style.top=e.clientY+'px';el.joyBase.style.bottom='auto'}
});
el.joyZone.addEventListener('pointermove',e=>{if(joyS.id===e.pointerId){e.preventDefault();joyMove(e)}});
const joyUp=e=>{
  if(joyS.id!==e.pointerId)return;joyS.id=null;joy.x=joy.y=joyT.x=joyT.y=0;
  el.joyBase.classList.remove('on');el.joyBase.style.left=el.joyBase.style.top=el.joyBase.style.bottom='';el.joyKnob.style.transform='';
};
{let lt=performance.now();(function joyLoop(t){const dt=Math.min(.05,(t-lt)/1000);lt=t;
  if(joyS.id!==null){const k=1-Math.exp(-dt*38);joy.x+=(joyT.x-joy.x)*k;joy.y+=(joyT.y-joy.y)*k}
  requestAnimationFrame(joyLoop)})(lt)}
el.joyZone.addEventListener('pointerup',joyUp);el.joyZone.addEventListener('pointercancel',joyUp);

$('app').addEventListener('pointerdown',e=>{
  if(e.pointerType==='touch'){bodyEl.classList.add('touch');return}
  if(e.pointerType!=='mouse'||state!=='play'||e.target.closest('button'))return;
  if(e.button===0){atkHeld=true;press('atk')}else if(e.button===2)press('dash');
});
addEventListener('pointerup',e=>{if(e.pointerType==='mouse'&&e.button===0)atkHeld=false});
addEventListener('blur',()=>{atkHeld=false});
$('app').addEventListener('contextmenu',e=>e.preventDefault());
{ // drag the right side of the screen (touch) or hold the middle mouse button to look around
  let drag=null,tap=null;
  canvas.addEventListener('pointerdown',e=>{
    if(state!=='play')return;
    if(e.pointerType==='touch')tap={id:e.pointerId,x:e.clientX,y:e.clientY,t:performance.now(),moved:0};
    if(e.pointerType==='touch'||(e.pointerType==='mouse'&&e.button===1)){drag={id:e.pointerId,x:e.clientX,y:e.clientY};e.preventDefault();try{canvas.setPointerCapture(e.pointerId)}catch(_){}}
  });
  canvas.addEventListener('pointermove',e=>{if(tap&&tap.id===e.pointerId)tap.moved=Math.max(tap.moved,Math.hypot(e.clientX-tap.x,e.clientY-tap.y));if(drag&&drag.id===e.pointerId){camLook(e.clientX-drag.x,e.clientY-drag.y);drag.x=e.clientX;drag.y=e.clientY}});
  canvas.addEventListener('pointerup',e=>{               // a quick tap on an enemy locks onto it; tap it again to let go
    if(!tap||tap.id!==e.pointerId)return;const q=tap;tap=null;
    if(state!=='play'||q.moved>12||performance.now()-q.t>260||DM())return;
    let best=null,bd=Math.max(56,Math.min(cssW,cssH)*.1);
    for(const en of enemies){if(en.state!=='live')continue;const p=toScreen(en.pos.x,en.y+1.2*en.scale,en.pos.z);if(!p)continue;const d=Math.hypot(p.x/fxScale-e.clientX,p.y/fxScale-e.clientY);if(d<bd){bd=d;best=en}}
    if(!best)return;
    if(validLock()&&lockE===best){lockE=null;lockT=0}
    else{lockE=best;lockT=8;ringFx(best.pos.x,best.pos.z,.3,2.2,.35,0xffe39a,.9);Snd.play('select')}
  });
  const end=e=>{if(drag&&drag.id===e.pointerId)drag=null;if(tap&&tap.id===e.pointerId&&e.type==='pointercancel')tap=null};
  canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);
}

{ // hold Attack and slide the thumb to turn the camera at the same time
  const ab=$('bAtk');let lastX=null,lastY=null,pid=null;
  ab.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'&&pid===null){pid=e.pointerId;lastX=e.clientX;lastY=e.clientY}});
  ab.addEventListener('pointermove',e=>{if(e.pointerId===pid&&state==='play'){camLook(e.clientX-lastX,e.clientY-lastY);lastX=e.clientX;lastY=e.clientY}});
  const done=e=>{if(e.pointerId===pid){pid=null;lastX=null}};
  ab.addEventListener('pointerup',done);ab.addEventListener('pointercancel',done);ab.addEventListener('lostpointercapture',done);
  for(const ev of ['gesturestart','gesturechange','gestureend'])document.addEventListener(ev,e=>e.preventDefault());
}
const KMAP={w:'up',s:'down',a:'left',d:'right',arrowup:'up',arrowdown:'down',arrowleft:'left',arrowright:'right'};
const AMAP={x:'slide',h:'med',j:'atk',e:'atk',k:'slide',c:'slide',' ':'dash',shift:'dash',f:'jump',r:'jump',q:'pulse',l:'pulse'};
addEventListener('keydown',e=>{
  if(e.target.tagName==='INPUT'){if(e.key==='Enter')e.target.blur();return}
  const k=e.key.toLowerCase();
  if(state==='play'&&(k===','||k==='.')){camLook(k==='.'?20:-20);return}
  if(state==='play'&&k==='g'&&!e.repeat){toggleRun();return}
  if(state==='story'){if(k==='enter'||k===' '){e.preventDefault();$('stGo').click()}return}
  if(state==='choose'||NET.choosing){const i='123'.indexOf(k);if(i>=0&&offered[i]){pickBoon(offered[i]);return}if(state==='choose')return}
  if(state==='menu'){
    if(k==='enter'){e.preventDefault();if(menuMode==='title')toAvatars();else if(menuMode==='avatars')toLevels();return}
    if(k==='escape'){if(menuMode==='levels'){setupMenu('avatars')}else if(menuMode==='avatars'){setupMenu('title')}return}
    if(menuMode==='avatars'&&(k==='arrowleft'||k==='arrowright')){selectAvatar((avIdx+(k==='arrowright'?1:AV.length-1))%AV.length);return}
    return;
  }
  if(k==='enter'&&!NET.started&&(state==='dead'||state==='won')&&el.end.classList.contains('on')){startRun(levelIdx,'retry');return}
  if(k==='escape'||k==='p'){e.preventDefault();if(state==='play'){if(NET.paused)resumeGame();else pauseGame()}else if(state==='paused')resumeGame();return}
  if(k==='m'&&!e.repeat){toggleMap();return}
  if(KMAP[k]){e.preventDefault();keys[KMAP[k]]=true;return}
  if(AMAP[k]){e.preventDefault();if(e.repeat)return;if(AMAP[k]==='jump')jumpHeld=true;if(AMAP[k]==='atk')atkHeld=true;press(AMAP[k])}
});
addEventListener('keyup',e=>{
  const k=e.key.toLowerCase();
  if(KMAP[k])keys[KMAP[k]]=false;
  if(AMAP[k]==='jump')jumpRelease();
  if(AMAP[k]==='atk')atkHeld=false;
});
addEventListener('blur',()=>{for(const k in keys)keys[k]=false;if(state==='play')pauseGame()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&state==='play')pauseGame()});
$('go').onclick=()=>{tryFullscreen();NET.flow=false;toAvatars();$('avGo').textContent='Choose descent'};
$('avBack').onclick=()=>setupMenu('title');
let _avGoLock=0;
function onChooseDescent(e){
  const now=performance.now();
  if(now-_avGoLock<400)return;
  _avGoLock=now;
  if(e&&e.preventDefault)e.preventDefault();
  tryFullscreen();
  if(NET.flow){showCoop();return}
  toLevels();
}
$('avGo').onclick=onChooseDescent;
$('avGo').addEventListener('pointerup',e=>{if(e.pointerType==='touch')onChooseDescent(e);});
$('lvBack').onclick=()=>setupMenu('avatars');
$('retry').onclick=()=>{if(NET.started){if(NET.role==='host')netStart(levelIdx);return}startRun(levelIdx,'retry')};
el.next.onclick=()=>{if(NET.started){if(NET.role==='host')netStart(levelIdx+1);return}startRun(levelIdx+1,'next')};
$('menu2').onclick=toMenu;
$('resume').onclick=resumeGame;
$('quit').onclick=()=>{if(NET.started){NET.paused=false;if(NET.role==='host')netStart(levelIdx);else showScreen(null);return}startRun(levelIdx,'retry')};
$('toMenu').onclick=toMenu;
$('pauseBtn').onclick=()=>{if(state==='play')pauseGame()};
const toggleMap=()=>{if(MM){MM.big=!MM.big;mmSizeCss()}};
$('minimap').addEventListener('click',toggleMap);
el.setShake.onclick=()=>{save.shake=!save.shake;writeSave();el.setShake.textContent='Screen shake: '+(save.shake?'On':'Off')};
const GFX=['auto','high','balanced','light'];
const GFXN={auto:'Auto',high:'High',balanced:'Medium',light:'Low'};
function gfxLabel(){return 'Graphics: '+(GFXN[save.gfx]||'Auto')}
function autoStartQ(){                       // first guess for Auto: weaker phones start lower
  if(!coarse)return 2;
  const weak=(navigator.deviceMemory&&navigator.deviceMemory<=3)||(navigator.hardwareConcurrency&&navigator.hardwareConcurrency<=4);
  return weak?0:1;
}
function applyGfx(){Q=save.gfx==='auto'?(typeof save.autoQ==='number'?clamp(save.autoQ,0,2):autoStartQ()):({high:2,balanced:1,light:0})[save.gfx];applyQuality()}
el.setModels.onclick=()=>{
  save.models=save.models===false;writeSave();
  if(save.models===false){for(const f of [P,...enemies,...Object.values(NET.rp)])if(f&&f.model)disposeModel(f)}
  else if(MODELS.ready)upgradeAll();else startModelLoad();
  refreshModelsBtn();
};
el.setGfx.onclick=()=>{save.gfx=GFX[(GFX.indexOf(save.gfx)+1)%GFX.length];if(save.gfx==='auto')delete save.autoQ;writeSave();applyGfx();el.setGfx.textContent=gfxLabel()};
el.muteBtn.onclick=()=>{
  Snd.init();Snd.resume();Snd.muted=!Snd.muted;
  el.muteIco.innerHTML=Snd.muted?'<path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d="m17 9 5 6M22 9l-5 6"/>':'<path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>';
};
if(coarse)bodyEl.classList.add('touch');
$('stGo').onclick=()=>{if(state==='story'&&storyGo)storyGo()};
initCoop();initHud();setTimeout(startModelLoad,1200);
save.love='';                                   // the "someone you love" name is gone
{const i=$('nmYou');i.value=save.you||'';i.addEventListener('input',()=>{save.you=i.value;writeSave()})}
let settingsFrom='title';
{ // ---- vibration on hits (only offered where the phone supports it) ----
  const hb=$('setHaptics');
  if(navigator.vibrate){hb.style.display='';hb.textContent='Vibration: '+(save.haptics===false?'Off':'On');
    hb.onclick=()=>{save.haptics=save.haptics===false;writeSave();hb.textContent='Vibration: '+(save.haptics===false?'Off':'On');if(save.haptics!==false)haptic([20,20,20]);Snd.init();Snd.resume();Snd.play('select')}}
}
{ // ---- frame-rate readout, to judge how a phone copes ----
  const fb=$('fpsBox'),fs=$('setFps');
  const show=()=>{fb.style.display=save.fps?'':'none';fs.textContent='Show frame rate: '+(save.fps?'On':'Off')};
  show();fs.onclick=()=>{save.fps=!save.fps;writeSave();show();Snd.init();Snd.resume();Snd.play('select')};
}
{ // ---- left-handed controls: the whole control cluster swaps sides ----
  const CTRL=['bAtk','bSlide','bDash','bJump','bRun','bPulse','bMed','joyBase'];
  document.body.classList.toggle('lefty',!!save.lefty);
  $('setLefty').onclick=()=>{
    save.lefty=!save.lefty;document.body.classList.toggle('lefty',save.lefty);
    const cfg=hudCfg();for(const id of CTRL){const it=cfg.items[id];if(it)it.fx=-(it.fx||0)}   // custom positions mirror too
    writeSave();if(typeof hudApply==='function')hudApply();
    $('setLefty').textContent='Left-handed controls: '+(save.lefty?'On':'Off');Snd.init();Snd.resume();Snd.play('select');
  };
}
{ // ---- back up / restore your saved progress ----
  const btn=$('setBackup'),rb=$('setRestore'),fi=$('restoreFile');
  const flash=(b,t,base)=>{b.textContent=t;setTimeout(()=>{b.textContent=base},2600)};
  btn.onclick=async()=>{
    const text=JSON.stringify({game:'moonsilver',version:1,saved:new Date().toISOString(),save});
    try{
      const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));a.download='moonsilver-save.json';
      document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);
      flash(btn,'Saved to your downloads','Back up my progress');
    }catch(_){const ok=await copyText(text);flash(btn,ok?'Copied. Paste it somewhere safe':'Could not back up','Back up my progress')}
  };
  rb.onclick=()=>fi.click();
  fi.onchange=async()=>{
    const f=fi.files&&fi.files[0];fi.value='';if(!f)return;
    try{
      const d=JSON.parse(await f.text());const s=d&&(d.save||d);
      if(!s||typeof s!=='object'||!('unlocked' in s||'coins' in s||'best' in s||'avatar' in s))throw new Error('bad');
      if(!confirm('Replace your current progress with this backup?'))return;
      Object.assign(save,s);writeSave();flash(rb,'Restored. Reloading…','Restore progress from a backup');setTimeout(()=>location.reload(),700);
    }catch(_){flash(rb,'That file is not a backup','Restore progress from a backup')}
  };
}
{ // install button (the early script in <head> registers the offline cache and catches the install prompt)
  const ib=$('setInstall');if(window.__pwaPrompt)ib.style.display='';
  ib.onclick=async()=>{const d=window.__pwaPrompt;if(!d)return;d.prompt();try{await d.userChoice}catch(_){}window.__pwaPrompt=null;ib.style.display='none'};
}
function openSettings(from){
  settingsFrom=from;
  el.setShake.textContent='Screen shake: '+(save.shake?'On':'Off');
  el.setGfx.textContent=gfxLabel();
  el.setHud.style.display=(from==='pause'&&coarse)?'':'none';       // control layout only makes sense mid-game on touch
  showScreen('settings');
}
$('setOpen').onclick=()=>{Snd.init();Snd.resume();Snd.play('select');openSettings('title')};
$('pauseSet').onclick=()=>openSettings('pause');
$('stBack').onclick=()=>{if(!$('nmYou').value.trim()){save.you='';writeSave()}showScreen(settingsFrom)};

/* ---- gamepad: buttons are by index. 0-3 are "1 2 3 4" on numbered pads, A B X Y on Xbox-style, cross/circle/square/triangle on PS-style */
const PB={jump:[0],dash:[1],atk:[2],slide:[3],med:[4],pulse:[5]};
function padLock(){
  if(state!=='play'||DM())return;
  const d=e=>Math.hypot(e.pos.x-P.pos.x,e.pos.z-P.pos.z);
  const c=enemies.filter(e=>e.state==='live'&&d(e)<16).sort((a,b)=>d(a)-d(b));
  if(!c.length){lockE=null;lockT=0;return}
  let n=c[0];
  if(validLock()){const i=c.indexOf(lockE);n=(i>=0&&c.length>1)?c[(i+1)%c.length]:null}
  if(!n){lockE=null;lockT=0;return}
  lockE=n;lockT=8;ringFx(n.pos.x,n.pos.z,.3,2.2,.35,0xffe39a,.9);Snd.play('select');
}
function pollPad(){
  const gp=[...(navigator.getGamepads?navigator.getGamepads():[])].find(g=>g&&g.connected);
  if(!gp){pad.x=pad.y=0;return}
  bodyEl.classList.add('hasPad');
  const cur=gp.buttons.map(b=>!!(b&&(b.pressed||b.value>.5))),pv=pad.prev;
  const dn=i=>cur[i]&&!pv[i],dnA=a=>a.some(dn);
  let x=gp.axes[0]||0,y=gp.axes[1]||0;const l=Math.hypot(x,y);
  if(l<.22){x=y=0}else{const k=Math.min(1,(l-.22)/.78)/l;x*=k;y*=k}
  let dx=(cur[15]?1:0)-(cur[14]?1:0),dy=(cur[13]?1:0)-(cur[12]?1:0);
  if(gp.mapping!=='standard'&&gp.axes.length>9){const h=gp.axes[9];if(Math.abs(h)<=1.1){const n=Math.round((h+1)*3.5);dy=[-1,-1,0,1,1,1,0,-1][n]||0;dx=[0,1,1,1,0,-1,-1,-1][n]||0}}
  if(dx||dy){x=dx;y=dy}
  pad.x=x;pad.y=y;
  const nowP=performance.now(),dtP=Math.min(.05,Math.max(0,(nowP-(pad.t||nowP))/1000));pad.t=nowP;
  padAtk=state==='play'&&PB.atk.some(i=>cur[i]);                          // hold the sword button to keep chaining
  if(state==='play'){
    if(gp.mapping==='standard'){const rx=gp.axes[2]||0;if(Math.abs(rx)>.2)camLook(rx*Math.abs(rx)*520*dtP)}     // right stick turns the camera
    if(dn(11))padLock();                                                  // click the right stick to lock on / switch target
    if(dnA(PB.atk))press('atk');if(dnA(PB.slide))press('slide');if(dnA(PB.med))press('med');if(dnA(PB.dash))press('dash');if(dnA(PB.pulse))press('pulse');
    if(dnA(PB.jump)){jumpHeld=true;press('jump')}
    if(PB.jump.some(i=>pv[i]&&!cur[i]))jumpRelease();
    if(dn(9))pauseGame();
  }else if(state==='paused'&&dn(9))resumeGame();
  else if(state==='choose'){for(let i=0;i<3;i++)if(dn(i)&&offered[i])pickBoon(offered[i])}
  else{
    const scr=document.querySelector('.screen.on');
    if(scr){
      const bs=[...scr.querySelectorAll('button:not([disabled])')].filter(e=>e.offsetParent);
      const mx=dx||(Math.abs(gp.axes[0])>.6?Math.sign(gp.axes[0]):0),my=dy||(Math.abs(gp.axes[1])>.6?Math.sign(gp.axes[1]):0),kd=mx+','+my;
      let i=bs.indexOf(document.activeElement);
      if(kd!==pad.pd){pad.pd=kd;if((mx||my)&&bs.length){i=i<0?0:(i+((mx>0||my>0)?1:-1)+bs.length)%bs.length;bs[i].focus();bs[i].scrollIntoView({inline:'center',block:'nearest'})}}
      if(dn(0)||dn(9)){const t=i>=0&&dn(0)?bs[i]:(bs.find(e=>e.classList.contains('cta'))||bs[0]);if(t)t.click()}
      else if(dn(1)){const b=({avatars:'avBack',levels:'lvBack',pause:'resume',settings:'stBack'})[scr.id];if(b)$(b).click()}
    }
  }
  pad.prev=cur;
}

/* ---------------------------------------------------------------------
   RESIZE, QUALITY, MAIN LOOP
   --------------------------------------------------------------------- */
let curPR=1;
function applyQuality(){
  const dpr=devicePixelRatio||1;
  curPR=Q>=2?Math.min(dpr,2):Q===1?Math.min(dpr,coarse?1.25:1.5):(coarse?.85:1);
  if(bloomPass)bloomPass.enabled=Q>=1;
  const sz=Q>=2?2048:Q===1?1024:512;
  key.shadow.mapSize.set(sz,sz);
  if(key.shadow.map){key.shadow.map.dispose();key.shadow.map=null}
  resize();
}
function resize(){
  mmSizeCss();if(typeof hudApply==='function')hudApply();
  cssW=Math.max(2,innerWidth);cssH=Math.max(2,innerHeight);
  renderer.setPixelRatio(curPR);renderer.setSize(cssW,cssH,false);
  camera.aspect=cssW/cssH;camera.updateProjectionMatrix();
  if(composer){
    composer.setPixelRatio(curPR);composer.setSize(cssW,cssH);
    if(fxaaPass)fxaaPass.material.uniforms['resolution'].value.set(1/(cssW*curPR),1/(cssH*curPR));
  }
  fxScale=Math.min(devicePixelRatio||1,2);fxc.width=Math.round(cssW*fxScale);fxc.height=Math.round(cssH*fxScale);
  pMat.uniforms.uScale.value=cssH*curPR/(2*Math.tan(camera.fov*Math.PI/360));
}
addEventListener('resize',resize);

let surpriseT=0,surpriseWarned=false;
function updateSurprise(dt){
  if(NET.started&&NET.mode==='dm')return;
  if(state!=='play'||!LV||!LV.surprise||!P||P.dead)return;
  surpriseT+=dt;
  const s=LV.surprise;
  if(s==='ember_rain'){
    if(surpriseT>4.5){
      surpriseT=0;
      const x=P.pos.x+rnd(-4,4),z=P.pos.z+rnd(2,10);
      for(let i=0;i<12;i++)emit(x+rnd(-1.5,1.5),8+rnd(0,2),z+rnd(-1.5,1.5),rnd(-.5,.5),-rnd(6,12),rnd(-.5,.5),.8,.4,.08,1,.4,.1,.9,0,0);
      if(Math.hypot(P.pos.x-x,P.pos.z-z)<2.8&&P.iframes<=0&&P.y<.5){
        hurtPlayer(6+LV.dmg*4,{x,z},3);toast('Ember rain','#ff7a30');
      }
    }
  }else if(s==='mirror_flash'){
    if(surpriseT>9){
      surpriseT=0;flashA=.7;abr=1;shake=Math.min(1,shake+.4);
      toast('Mirror glare','#8fd3ff');Snd.play('warn');
      for(const e of enemies)if(e.state==='live'&&Math.hypot(e.pos.x-P.pos.x,e.pos.z-P.pos.z)<14)e.cd=Math.max(0,e.cd-.8);
    }
  }else if(s==='shadow_pulse'){
    if(surpriseT>7.5){
      surpriseT=0;
      ringFx(P.pos.x,P.pos.z,1,8,.7,0x2a1040,.7);
      for(const e of enemies)if(e.state==='live'){
        const d=Math.hypot(e.pos.x-P.pos.x,e.pos.z-P.pos.z);
        if(d<9){e.vel.x+=(e.pos.x-P.pos.x)/(d||1)*10;e.vel.z+=(e.pos.z-P.pos.z)/(d||1)*10}
      }
      if(P.iframes<=0){P.vel.x+=rnd(-6,6);P.vel.z+=rnd(-4,4);toast('Shadow pulse','#7a3cff')}
    }
  }else if(s==='void_pull'){
    if(surpriseT>6){
      surpriseT=0;
      const vr=roomAtPos(P.pos.x,P.pos.z),tx=vr?vr.wx:P.pos.x,tz=vr?vr.wz:P.pos.z;
      for(let i=0;i<20;i++)emit(P.pos.x,1,P.pos.z,(tx-P.pos.x)*.3+rnd(-1,1),rnd(.5,2),(tz-P.pos.z)*.3+rnd(-1,1),.6,.3,.05,.6,.3,1,.7,0,0);
      P.vel.x+=(tx-P.pos.x)*.8;P.vel.z+=(tz-P.pos.z)*.5;
      toast('Void pull','#b58cff');
    }
  }else if(s==='flood_slow'){
    if(inFlood(P.pos.x,P.pos.z)&&Math.random()<dt*8)emit(P.pos.x+rnd(-1,1),.15,P.pos.z+rnd(-1,1),rnd(-.3,.3),rnd(.2,.8),rnd(-.3,.3),.5,.3,.05,.4,.7,1,.5,0,0);
    if(!surpriseWarned&&inFlood(P.pos.x,P.pos.z)){surpriseWarned=true;showTip('Water slows your steps. Dash or jump to cross it.',3200)}
  }else if(s==='throne_quake'){
    if(surpriseT>11){
      surpriseT=0;shake=1;flashA=.3;
      toast('The throne trembles','#ff1850');Snd.play('boss');
      for(const e of enemies)if(e.state==='live')e.stunT=Math.max(e.stunT,.4);
      if(P.y<.2&&P.iframes<=0)hurtPlayer(8,{x:P.pos.x,z:P.pos.z},2);
    }
  }
}
function stepGame(raw){
  hitStop=Math.max(0,hitStop-raw);slowT=Math.max(0,slowT-raw);
  const ts=hitStop>0?.04:(slowT>0?.32:1),dt=raw*ts;
  const pDt=(P&&P.timeWarp>0&&hitStop<=0)?raw:dt;
  simT+=dt;if(state==='play')runT+=dt;
  shake=Math.max(0,shake-raw*1.6);
  updatePlayer(pDt,raw);if(NET.started)netTick(raw);updateEnemies(dt);updateBurns(dt);updateAfterimages(dt);updateShocks(dt);updateProjectiles(dt);updateOrbs(dt);updateEnc(dt);updateRooms(dt);
  updateSurprise(dt);
  if(comboT>0){comboT-=dt;if(comboT<=0)combo=0}
  if(state==='play'){moonTick(dt);decorTick(dt);thinkTick(dt);villageTick(dt);rideTick(dt);chaseTick(dt);explainTick()}
  bowTick(dt);
  {const VP=viewP();focus.set(VP.pos.x,0,VP.pos.z)}
  updateBarriers(dt,simT);updateDoors(dt);updateLights(dt,simT);emitTorchFire(dt,simT);emitDust(dt);
  updateParticles(dt);updateFlatFx(dt);
  for(let i=floaters.length-1;i>=0;i--){floaters[i].t+=dt;if(floaters[i].t>floaters[i].life)floaters.splice(i,1)}
  if(scene.userData.portal){if(T.portal.center)T.portal.center.set(.5,.5);T.portal.rotation=simT*.25}
  updateCamera(raw);
  hudUpdate(raw);
  if(encIdx!==lastEncIdx){lastEncIdx=encIdx;uiNodesRefresh()}
  if(endTimer>0){endTimer-=raw;if(endTimer<=0)showEnd()}
}
function render(now){
  if(glLost){drawOverlay();return}
  if(avShow.ped&&state!=='menu')avShow.ped.visible=false;
  abr=Math.max(0,abr-.016*3);
  if(composer&&Q>=1){
    if(gradePass){gradePass.uniforms.uTime.value=now*.001%100;gradePass.uniforms.uAb.value=abr*.007+Math.max(0,fovKick)*.0006;gradePass.uniforms.uHurt.value=(state==='play'&&P&&P.maxHp)?clamp(1-P.hp/P.maxHp-.45,0,1)*1.3:0}
    composer.render();
  }else renderer.render(scene,camera);
  drawOverlay();
}
let fpsEma=.016,slowFrames=0,lastEncIdx=-1,fpsAcc=0,fpsN=0;
function frame(now){
  requestAnimationFrame(frame);
  let raw=(now-last)/1000;last=now;
  if(!(raw>0))return;raw=Math.min(raw,.05);pollPad();
  if(save.fps){fpsAcc+=raw;fpsN++;if(fpsAcc>=.5){$('fpsBox').textContent=Math.round(fpsN/fpsAcc)+' fps · '+['Low','Medium','High'][Q];fpsAcc=0;fpsN=0}}
  if(save.gfx==='auto'&&(state==='menu'||state==='play')){
    fpsEma+=(raw-fpsEma)*.05;
    if(fpsEma>.032)slowFrames++;else slowFrames=Math.max(0,slowFrames-2);
    if(slowFrames>150&&Q>0){Q--;slowFrames=0;fpsEma=.016;save.autoQ=Q;writeSave();applyQuality();toast('Graphics lowered to keep it smooth','#8fd3ff')}
  }
  if(state==='menu')updateMenu(raw);
  else if(state!=='paused'&&state!=='choose'&&state!=='story')stepGame(raw);
  render(now);
}

buildPlayer(avIdx);
loadLevel(0);
applyGfx();
setupMenu('title');
el.loader.style.display='none';
last=performance.now();
requestAnimationFrame(frame);
window.__mf={HITIND,HITMK,buildGear,BODY_MORPH,hudButton,hudSelect,hudCfg,hudApply,enterHudEdit,exitHudEdit,useMedkit,MODELS,tryAttach,save,buySword,isOwned,swordGate,earnCoins,clientJoinRoom,hostRoom,dmAfford,dmSpawnPoint,pvpHit,NET,hostOpen,hostInvite,hostConnect,joinOpen,clientJoin,netStart,damageEnemy,startRoomFight,get relicsHeld(){return relicsHeld},get encIdx(){return encIdx},get simT(){return simT},get kills(){return kills},step:stepGame,hurt:hurtPlayer,get AV(){return AV},setAv(i){avIdx=i;buildPlayer(i)},get FT(){return FT},hitSecrets,get darkK(){return darkK},get BOONS(){return BOONS},killAll(){for(const e of enemies.slice())if(e.state==='live'||e.state==='spawn'){e.state='live';damageEnemy(e,99999,{})}},get enemies(){return enemies},get keys(){return keys},get camera(){return camera},get rooms(){return rooms},get LAY(){return LAY},blockedAt,get enc(){return enc},get state(){return state},startRun,offerBoons,pickBoon,showEnd,toAvatars,toLevels,get P(){return P}};
}catch(err){
  const l=document.getElementById('loader');l.style.display='grid';
  const em=String(err&&err.message?err.message:err).replace(/[<>&]/g,'');l.innerHTML='<div><strong>Could not start</strong>'+em+(/webgl/i.test(em)?'<br><br>Your phone ran out of graphics memory. Close other browser tabs, then try again.':'')+'<br><br><button class="cta" onclick="location.reload()">Try again</button></div>';console.error(err);
}
