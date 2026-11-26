/* Tiny QR encoder (byte mode, error correction M, versions 1 to 16). Used by the no-internet co-op lobby. */
window.QRM=(()=>{
  const ECC=[-1,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26,26,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28];
  const BLK=[-1,1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16,17,17,18,20,21,23,25,26,28,29,31,33,35,37,38,40,43,45,47,49];
  function rawModules(v){let r=(16*v+128)*v+64;if(v>=2){const n=Math.floor(v/7)+2;r-=(25*n-10)*n-55;if(v>=7)r-=36}return r}
  function dataCodewords(v){return Math.floor(rawModules(v)/8)-ECC[v]*BLK[v]}
  function rsDiv(deg){const r=new Array(deg).fill(0);r[deg-1]=1;let root=1;for(let i=0;i<deg;i++){for(let j=0;j<deg;j++){r[j]=mul(r[j],root);if(j+1<deg)r[j]^=r[j+1]}root=mul(root,2)}return r}
  function mul(x,y){let z=0;for(let i=7;i>=0;i--){z=(z<<1)^((z>>>7)*0x11D);z^=((y>>>i)&1)*x}return z}
  function rsRem(data,div){const r=new Array(div.length).fill(0);for(const b of data){const f=b^r.shift();r.push(0);div.forEach((c,i)=>r[i]^=mul(c,f))}return r}
  function encode(text){
    const bytes=Array.from(new TextEncoder().encode(text));
    let ver=1;for(;;ver++){if(ver>16)throw new Error('too long');const cc=ver<10?8:16;if(4+cc+bytes.length*8<=dataCodewords(ver)*8)break}
    const bits=[];const put=(v,n)=>{for(let i=n-1;i>=0;i--)bits.push((v>>>i)&1)};
    put(4,4);put(bytes.length,ver<10?8:16);bytes.forEach(b=>put(b,8));
    const cap=dataCodewords(ver)*8;put(0,Math.min(4,cap-bits.length));put(0,(8-bits.length%8)%8);
    for(let p=0xEC;bits.length<cap;p^=0xEC^0x11)put(p,8);
    const data=[];for(let i=0;i<bits.length;i+=8){let b=0;for(let j=0;j<8;j++)b=b<<1|bits[i+j];data.push(b)}
    // split into blocks, add error correction, interleave
    const nb=BLK[ver],el=ECC[ver],raw=Math.floor(rawModules(ver)/8),ns=nb-raw%nb,sl=Math.floor(raw/nb),div=rsDiv(el),blocks=[];
    for(let i=0,k=0;i<nb;i++){const len=sl-el+(i<ns?0:1);const d=data.slice(k,k+len);k+=len;const e=rsRem(d,div);if(i<ns)d.push(0);blocks.push(d.concat(e))}
    const out=[];for(let i=0;i<blocks[0].length;i++)blocks.forEach((b,j)=>{if(i!==sl-el||j>=ns)out.push(b[i])});
    return build(ver,out);
  }
  function build(ver,codewords){
    const n=ver*4+17,m=[],fn=[];for(let i=0;i<n;i++){m.push(new Array(n).fill(false));fn.push(new Array(n).fill(false))}
    const set=(x,y,v)=>{m[y][x]=v;fn[y][x]=true};
    for(let i=0;i<n;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
    const finder=(cx,cy)=>{for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const d=Math.max(Math.abs(dx),Math.abs(dy)),x=cx+dx,y=cy+dy;if(x>=0&&x<n&&y>=0&&y<n)set(x,y,d!==2&&d!==4)}};
    finder(3,3);finder(n-4,3);finder(3,n-4);
    if(ver>1){const na=Math.floor(ver/7)+2,step=ver===32?26:Math.ceil((ver*4+4)/(na*2-2))*2,pos=[6];for(let p=ver*4+10;pos.length<na;p-=step)pos.splice(1,0,p);
      for(let i=0;i<na;i++)for(let j=0;j<na;j++){if((i===0&&j===0)||(i===0&&j===na-1)||(i===na-1&&j===0))continue;
        for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(pos[i]+dx,pos[j]+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1)}}
    const fmt=(mask)=>{const d=(0<<3)|mask;let r=d;for(let i=0;i<10;i++)r=(r<<1)^((r>>>9)*0x537);const bits=((d<<10)|r)^0x5412;const g=i=>((bits>>>i)&1)!==0;
      for(let i=0;i<=5;i++)set(8,i,g(i));set(8,7,g(6));set(8,8,g(7));set(7,8,g(8));for(let i=9;i<15;i++)set(14-i,8,g(i));
      for(let i=0;i<8;i++)set(n-1-i,8,g(i));for(let i=8;i<15;i++)set(8,n-15+i,g(i));set(8,n-8,true)};
    fmt(0);
    if(ver>=7){let r=ver;for(let i=0;i<12;i++)r=(r<<1)^((r>>>11)*0x1F25);const bits=(ver<<12)|r;
      for(let i=0;i<18;i++){const b=((bits>>>i)&1)!==0,a=n-11+i%3,c=Math.floor(i/3);set(a,c,b);set(c,a,b)}}
    // place data
    let i=0;for(let right=n-1;right>=1;right-=2){if(right===6)right=5;for(let vert=0;vert<n;vert++)for(let j=0;j<2;j++){const x=right-j,up=((right+1)&2)===0,y=up?n-1-vert:vert;
      if(!fn[y][x]&&i<codewords.length*8){m[y][x]=((codewords[i>>>3]>>>(7-(i&7)))&1)!==0;i++}}}
    const apply=mask=>{for(let y=0;y<n;y++)for(let x=0;x<n;x++){let inv;switch(mask){case 0:inv=(x+y)%2===0;break;case 1:inv=y%2===0;break;case 2:inv=x%3===0;break;case 3:inv=(x+y)%3===0;break;case 4:inv=(Math.floor(x/3)+Math.floor(y/2))%2===0;break;case 5:inv=x*y%2+x*y%3===0;break;case 6:inv=(x*y%2+x*y%3)%2===0;break;default:inv=((x+y)%2+x*y%3)%2===0}
      if(!fn[y][x]&&inv)m[y][x]=!m[y][x]}};
    let best=0,bp=1e9;
    for(let mask=0;mask<8;mask++){apply(mask);fmt(mask);const p=penalty(m,n);if(p<bp){bp=p;best=mask}apply(mask)}
    apply(best);fmt(best);return m;
  }
  function penalty(m,n){
    let r=0;
    const run=(get)=>{for(let a=0;a<n;a++){let c=get(a,0),len=1;for(let b=1;b<n;b++){const v=get(a,b);if(v===c)len++;else{if(len>=5)r+=len-2;c=v;len=1}}if(len>=5)r+=len-2}};
    run((a,b)=>m[a][b]);run((a,b)=>m[b][a]);
    for(let y=0;y<n-1;y++)for(let x=0;x<n-1;x++){const c=m[y][x];if(c===m[y][x+1]&&c===m[y+1][x]&&c===m[y+1][x+1])r+=3}
    const pat=[1,0,1,1,1,0,1,0,0,0,0],pat2=pat.slice().reverse();
    const scan=get=>{for(let a=0;a<n;a++)for(let b=0;b<=n-11;b++){let o1=true,o2=true;for(let k=0;k<11;k++){const v=get(a,b+k)?1:0;if(v!==pat[k])o1=false;if(v!==pat2[k])o2=false}if(o1)r+=40;if(o2)r+=40}};
    scan((a,b)=>m[a][b]);scan((a,b)=>m[b][a]);
    let dark=0;for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(m[y][x])dark++;
    r+=Math.floor(Math.abs(dark*20-n*n*10)/(n*n))*10;
    return r;
  }
  function draw(canvas,text,px){
    const m=encode(text),n=m.length,q=4,sz=n+q*2,cell=Math.max(2,px?Math.floor(px/sz):Math.floor(320/sz));
    canvas.width=canvas.height=sz*cell;const g=canvas.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,canvas.width,canvas.height);g.fillStyle='#000';
    for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(m[y][x])g.fillRect((x+q)*cell,(y+q)*cell,cell,cell);
    return n;
  }
  return {encode,draw,dataCodewords};
})();
