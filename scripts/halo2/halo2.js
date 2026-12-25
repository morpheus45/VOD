/* ═══════════════════════════════════════════════════════════════════════
   PIPSILY — thème SINGULARITY : espace 3D, tour d'anneaux, fil du temps
   (nom affiché ; dans le code il garde son nom de travail : HALO 2, halo2, #h2)
   Ajouté à la fin de halo2.html par scripts/build-nova.js, APRÈS le script de
   Cosmos, dont il réutilise l'état (S), les catalogues, le lecteur et les
   fenêtres. HALO 2 dessine son propre monde dans le calque #h2.
   Règle (la même que HALO) : tant que #h2 est à l'écran et qu'aucune fenêtre
   de Cosmos n'est ouverte, les touches vont à HALO 2 (S.zone='halo') ; sinon
   Cosmos travaille comme dans Nova. En cas de panne, HALO 2 se retire (off)
   et la page redevient Nova : l'appareil n'est jamais bloqué.
   ═══════════════════════════════════════════════════════════════════════ */
(function(){
'use strict';
// Fonctions de Cosmos enveloppées plus bas (les originales restent appelables ici)
const O={key:onKey,go:gotoSection,view:showOnlyView,home:renderTabHome,movies:renderTabMovies,shows:renderTabShows,live:renderTabLive,
  play:playMovie,tmdb:tmdbEnrich,rest:restoreNavPos,panel:openPanel,close:closePanel,res:resolveItem,prev:managePreview,build:buildPanel,
  item:playItem,done:window.onAndroidPlayerClosed,toast:cosToast,cache:saveCache,rset:renderSettings,aset:activateSetting,save:savePin,cpin:closePin,par:openParental,pad:openPinPad,sres:openSearchResults};
const H={on:false,scr:'home',aim:4,na:0,sec:'',rows:[],o:0,lo:0,p:0,mem:{},pos:{},sub:{},fan:{},at:new Map(),src:null,want:null,rest:0,wh:0,tt:0,ts:0,tl:0,tk:0,
  pie:null,auto:null,dw:0,max:false,raw:null,x:false,act:Date.now(),cad:[],dv:null,cold:0};
let pinCb=null,pinT=false,pinAt=0,pinOk=0,pinW=null;   // code parental demandé : suite à donner s'il est bon, demande faite depuis la tour, pavé (r)ouvert à, dernier OK à, [essais ratés, fin de l'attente]
// Boussole = grille 3×3 (case = ligne×3 + colonne) : portails en croix, « Demander » au centre, le reste aux coins
const SEC={live:'TV en direct',movies:'Films',shows:'Séries',list:'Ma liste',time:'Fil du temps',apps:'Applications',ask:'Demander'};
const CELL={1:'live',3:'movies',5:'shows',7:'list',6:'apps',8:'time'};
const XY={0:[-325,-192],1:[0,-196],2:[325,-192],3:[-338,0],4:[0,0],5:[338,0],6:[-325,192],7:[0,196],8:[325,192]};
const ICON={1:'M3 7h18v12H3zM8 3l4 4 4-4',3:'M4 4h16v16H4zM4 9h16M4 15h16M9 4v16M15 4v16',5:'M4 6h16M4 12h16M4 18h10',
  7:'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z'};
const ANG={1:0,2:45,5:90,8:135,7:180,6:225,3:270,0:315};
// Fenêtres de Cosmos, de la plus haute à la plus basse, et la zone de touches de chacune
const OV={'voice-overlay':'voice','cos-pin':'pin','cos-info':'cos-info','cos-picker':'cos-picker','qual-picker':'qual-picker','resume-modal':'resume','panel':'panel-acts'};
const A=360/14,RH=310;                            // 14 emplacements par anneau, 310 px entre deux étages de la tour
// Fluidité : aucune pièce n'est imbriquée dans un espace 3D commun (le boîtier devrait dessiner chacune à part avant de l'assembler).
// Chaque carte de la tour porte sa transformation complète. PRE en est le début : le regard vise un point situé 23,2 px sous le centre
// de l'anneau actif, la tour est reculée de 500 px et penchée de 11°.
const PRE='translateY(23.2px) perspective(1200px) translate3d(0,-23.2px,-500px) rotateX(-11deg) ';
// La plupart des affiches du catalogue sont servies en 600×900 : on demande la taille utile à l'écran (repli sur l'adresse d'origine)
const W=innerWidth*(window.devicePixelRatio||1)>1300?'w342':'w185';

const live=i=>!!(i&&(i.isLive||i.isGroup));
const src=i=>i.image||i.stream_icon||i.cover||i.poster||i.logo||'';
const fit=(i,w)=>{const u=src(i);return /^https:\/\/image\.tmdb\.org\/t\/p\/[^/]+\//.test(u)?u.replace(/\/t\/p\/[^/]+\//,'/t/p/'+w+'/'):u;};
const pic=(i,w)=>{const u=fit(i,w),o=src(i);return u?'<img src="'+esc(u)+'"'+(u!==o?' data-f="'+esc(o)+'"':'')+' alt="" decoding="async">':'';};
const items=()=>(H.rows[H.o]||{items:[]}).items;
const nf=n=>Number(n).toLocaleString('fr-FR');
const special=x=>!!(x.seeAll||x.ctry||x.lock||x.kb);   // cartes qui ne sont pas un titre : « Voir tout », pays, verrou, touche de « Demander »
const lsGet=k=>{try{return localStorage.getItem(k);}catch(e){return null;}};
// Écrire dans la page seulement ce qui change : un texte réécrit à l'identique serait quand même redessiné
const txt=(e,t)=>{if(e._t!==t)e.textContent=e._t=t;};
const htm=(e,h)=>{if(e._h!==h)e.innerHTML=e._h=h;};
try{const r=JSON.parse(sessionStorage.getItem('pf_h2_raw')||'null');if(Array.isArray(r))H.raw=r;}catch(e){}   // chaînes adultes de la séance (voir saveCache)
// Contenu adulte = CATÉGORIE adulte : exactement celles que Cosmos cache déjà partout. Le titre ne compte pas (« Sex Education »
// n'est pas un contenu adulte). Les chaînes de l'étage adulte portent en plus une étiquette (x) : une fois regroupées par Cosmos,
// leur catégorie est réécrite (« XXX | CINEMA » devient « Cinéma ») et ne dirait plus rien.
const adult=i=>!!i.x||ADULT_RE.test(i.category||'');
const pin=()=>{const v=lsGet('pipsily_adult_pin')||'';return /^\d{4,6}$/.test(v)?v:'';};   // le code parental des Réglages (4 chiffres) et de la page Compte (4 à 6)
// Étage adulte ouvert ou fermé. Ouvert, l'heure du dernier signe de vie (code saisi, lecture lancée, nouvelles du lecteur) est gardée
// le temps de la séance : sur le boîtier la page est rechargée au retour du lecteur, et l'étage ne se rouvre que si elle a moins de 10 minutes.
function xSet(v){H.x=v;try{if(v)sessionStorage.setItem('pf_h2_x',Date.now());else sessionStorage.removeItem('pf_h2_x');}catch(e){}}
function overlay(){for(const id in OV)if(!$(id).hidden)return OV[id];return '';}
function safe(f){try{return f();}catch(e){off(e);}}
// Toutes les fenêtres de Cosmos refermées, sans rien à quoi « revenir »
function shut(){for(const id in OV)$(id).hidden=true;pinCb=S.panelRet=S.voiceRet=S.qualRet=S.resumeRet=S.pickerRet=S.gridRet=null;}
// Panne : HALO 2 se retire, l'interface de Nova reprend la main.
function off(e){
  if(!H.on)return;H.on=false;H.dv=null;
  try{console.error('[HALO 2]',e);}catch(_){}
  document.documentElement.classList.remove('halo2-on');front(false);
  try{calm();sky.stop();clearTimeout(H.dw);clearTimeout(okT);stopPreview();}catch(_){}
  // Tout ce qui devait « revenir à HALO 2 » est refermé, et Cosmos repart d'une zone qu'il connaît
  xSet(false);shut();S.zone='hero';
  try{O.go('home');cosToast('SINGULARITY indisponible','Affichage classique en attendant');}catch(_){}
}

// ── Calque ──────────────────────────────────────────────────────────────
const el=document.createElement('div');el.id='h2';el.hidden=true;
el.innerHTML='<canvas id="h2-gl" width="960" height="540"></canvas><div class="h2-stars"></div>'
  +'<div id="h2-top"><b>SINGULARITY</b><span id="h2-crumb"></span><span id="h2-clock"></span></div>'
  +'<div id="h2-home" class="h2-scr"><div class="hm-stage">'
  +'<i class="hm-c" style="--s:1500px;--f:.809"></i><i class="hm-c" style="--s:980px;--f:.894"></i><i class="hm-c d" style="--s:560px"></i>'
  +'<i class="hm-pulse"></i><i id="hm-needle"><b></b></i>'
  +'<div class="hm-orb" data-c="4"><svg width="26" height="26" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/></svg><b>Demander</b><small>Recherche · Voix</small></div>'
  +[1,3,5,7].map(c=>'<div class="hm-p" data-c="'+c+'" style="--x:'+XY[c][0]+'px;--y:'+XY[c][1]+'px"><svg width="30" height="30" viewBox="0 0 24 24"><path d="'+ICON[c]+'"/></svg>'
    +'<span><b>'+SEC[CELL[c]]+'</b><small></small></span><i class="hm-fan"></i></div>').join('')
  +[[0,'VPN'],[2,'⚙ Réglages'],[6,'▦ Applications'],[8,'◷ Fil du temps']].map(c=>'<div class="hm-k" data-c="'+c[0]+'" style="--x:'+XY[c[0]][0]+'px;--y:'+XY[c[0]][1]+'px">'+c[1]+'</div>').join('')
  +'</div></div>'
  +'<div id="h2-uni" class="h2-scr" hidden><div id="u-stage">'
  +('<div class="u-ring"><canvas class="u-fl" width="1072" height="1072"></canvas>'+'<div class="u-s"></div>'.repeat(14)+'</div>').repeat(3)
  +'<i id="u-fr"></i></div><i class="u-veil"></i><i class="u-veil b"></i>'
  +'<div id="u-info"><div id="u-orbs"></div><div id="u-mon" hidden></div><div id="u-tag"><span class="h2-eq"><i></i><i></i><i></i></span><span></span></div><div id="u-tt"></div><div id="u-sub"></div><div id="u-plot"></div><div id="u-epg" hidden></div></div></div>'
  +'<div id="h2-depth"></div><div id="h2-pie" hidden></div>'
  +'<div id="h2-bar"><div id="h2-back">Retour</div><span id="h2-hint"></span><div id="h2-snd"></div></div>';
const q=s=>el.querySelector(s),Q={},g=s=>Q[s]||(Q[s]=q(s)),                       // g : la même pièce, cherchée une seule fois
  SCR={home:q('#h2-home'),uni:q('#h2-uni')},fr=q('#u-fr'),rings=[...el.querySelectorAll('.u-ring')],mon=q('#u-mon'),HM=[...el.querySelectorAll('#h2-home [data-c]')];
rings.forEach(e=>{e._fl=e.firstChild;e._s=[...e.querySelectorAll('.u-s')];});
HM.forEach(e=>{e._c=+e.dataset.c;e._f=e.querySelector('.hm-fan');e._sm=e._f&&e.querySelector('small');});
fr.style.transform=PRE+'translateZ(560px)';        // le cadre de la carte de face ne bouge jamais : les cartes glissent dessous
// Le sol d'un anneau : un disque dessiné une fois sur une toile. Le boîtier pose une image de taille fixe, quelle que soit la perspective
// (un bloc ordinaire, lui, serait redessiné deux fois plus fin que l'écran : 18 Mo par sol).
function floors(){
  const a='rgba('+tone()+',';
  rings.forEach(e=>{
    const c=e._fl.getContext('2d'),r=c.createRadialGradient(536,536,0,536,536,536),ring=(w,d,rad,al)=>{c.lineWidth=w;c.setLineDash(d);c.strokeStyle=a+al+')';c.beginPath();c.arc(536,536,rad,0,7);c.stroke();};
    r.addColorStop(0,a+'.1)');r.addColorStop(.4,a+'.1)');r.addColorStop(.62,a+'0)');
    c.clearRect(0,0,1072,1072);c.fillStyle=r;c.fillRect(0,0,1072,1072);
    ring(1,[],441.5,.22);ring(2,[7,7],535,.4);
  });
}
// Le calque du thème passe devant ou s'efface. Devant, il couvre tout l'écran : le fond de Nova, caché dessous, n'est plus dessiné.
// Effacé (réglages, recherche, grille de Cosmos devant), son ciel ne tourne plus à vide.
function front(v){el.hidden=!v;document.documentElement.classList.toggle('h2-front',v);if(H.on)v?sky.mode():sky.stop();}
// Le logo scintillant de Nova est redessiné à chaque image, flou compris : il se fige pendant qu'on navigue et reprend 0,9 s après le dernier geste
const logo=document.querySelector('#nav-logo svg');let logoT=0;
function calm(on){
  clearTimeout(logoT);
  try{if(on){logo.pauseAnimations();logoT=setTimeout(calm,900);}else logo.unpauseAnimations();}catch(e){}
}
// Cadence réelle : images dessinées pendant les 0,4 s qui suivent un geste, le temps du mouvement (les dix dernières mesures se lisent dans
// les Réglages). Compter les images demande un peu de travail à chaque image : dix mesures d'affilée, puis une toutes les 20 secondes.
let mT=0,mG=0;
function meter(){
  const t0=performance.now();let n=0;
  if(document.hidden||mT&&t0-mT<(H.cad.length<10?1500:2e4))return;
  const g=++mG;mT=t0;
  const f=t=>{
    if(g!==mG)return;
    if(t-t0<400){n++;return requestAnimationFrame(f);}
    if(t-t0<900){H.cad.push(Math.min(60,Math.round(n*1000/(t-t0))));if(H.cad.length>10)H.cad.shift();}   // (page masquée entre-temps : mesure jetée)
  };
  requestAnimationFrame(f);
}
// Un geste en deux temps : ce qui est déjà dessiné part tout de suite (le boîtier l'anime seul), ce qui reste à construire arrive à
// l'image suivante. Sans cela rien ne bouge tant que tout n'est pas prêt. Un nouveau geste termine d'abord la suite en attente.
function after(f){
  H.dv=f;
  requestAnimationFrame(()=>setTimeout(()=>H.dv===f&&land(),0));
  setTimeout(()=>H.dv===f&&land(),150);            // page masquée : pas d'image suivante
}
function land(){const f=H.dv;H.dv=null;if(f&&H.on)safe(f);}

// ── Ciel : le fond du thème, dessiné par le moteur 3D de l'appareil (WebGL) sur une toile OPAQUE qui couvre tout le calque :
// les dégradés du fond, de vraies étoiles en profondeur et les cercles de la boussole. Le boîtier n'a donc qu'une seule image plein
// écran à poser sous les pièces, sans rien mélanger. La caméra dérive, file pendant une plongée (traits de vitesse) et se décale quand
// l'anneau tourne ou que l'on change d'étage. Sans WebGL, ou si le boîtier ne tient pas la cadence, le ciel devient une image fixe
// (voir le style) : la navigation ne dépend jamais de lui.
const tone=()=>(getComputedStyle(el).getPropertyValue('--accent-rgb').trim()||'109,140,255');
const sky=(function(){
  const cv=q('#h2-gl'),N=440,SEG=128,
    RG=[[750,-260,.16,0],[490,-130,.16,0],[280,0,.3,120],[100,64,.6,0]];   // cercles de la boussole : rayon, profondeur, opacité, nombre de pointillés
  let gl,pB,pR,pS,bQ,bC,bP,bL,C3,tint=0,z=0,vz=0,ox=0,oy=0,vx=0,vy=0,raf=0,last=0,acc=0,cnt=0,slow=0,np=0,still=false,rx=0,ry=0,hz=1,ha=1,dv=null,kd=0;
  function init(){
    try{gl=cv.getContext('webgl',{alpha:false,antialias:false,depth:false,stencil:false,powerPreference:'low-power'});}catch(e){gl=null;}
    if(!gl)return;
    const hp='precision '+((gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)||{}).precision?'highp':'mediump')+' float;',
      sh=(t,c)=>{const o=gl.createShader(t);gl.shaderSource(o,c);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error('shader');return o;},
      prog=(vs,fs,un)=>{
        const p=gl.createProgram();
        gl.attachShader(p,sh(gl.VERTEX_SHADER,vs));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,hp+fs));gl.bindAttribLocation(p,0,'a');gl.linkProgram(p);
        if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error('link');
        un.split(' ').forEach(n=>p[n]=gl.getUniformLocation(p,n));
        return p;
      },
      buf=d=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(d),gl.STATIC_DRAW);return b;};
    // Fond : une petite image des dégradés (voir back), étalée sur tout l'écran avec un grain d'un demi-niveau qui efface les paliers
    pB=prog('attribute vec2 a;varying vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0.,1.);}',
      'varying vec2 v;uniform sampler2D s;void main(){gl_FragColor=vec4(texture2D(s,v).rgb+(fract(dot(mod(gl_FragCoord.xy,16.),vec2(.7548777,.5698403)))-.5)/255.,1.);}','s');
    // Cercles de la boussole : des rubans fins. a = angle, bord (-1 dedans, +1 dehors) · u = rayon, profondeur, pointillés, phase ·
    // t = penché (rotateX, rotateY, en radians), agrandissement · o = point d'où l'accueil grandit pendant une plongée.
    // Mêmes angles, même perspective (1100) et même centre (640, 372) que les pièces du plateau dans le style.
    pR=prog('attribute vec2 a;uniform vec4 u;uniform vec3 t;uniform vec2 o;varying vec2 v;'
      +'void main(){float r=u.x+a.y*1.5,cy=cos(t.y),sy=sin(t.y),cx=cos(t.x),sx=sin(t.x);vec3 p=vec3(r*cos(a.x),r*sin(a.x),u.y);'
      +'p=vec3(p.x*cy+p.z*sy,p.y,p.z*cy-p.x*sy);p=vec3(p.x,p.y*cx-p.z*sx,p.y*sx+p.z*cx);'
      +'vec2 s=o+(vec2(640.,372.)+p.xy*1100./(1100.-p.z)-o)*t.z;gl_Position=vec4(s.x/640.-1.,1.-s.y/360.,0.,1.);v=vec2(a.y,a.x*u.z/6.2832+u.w);}',
      'varying vec2 v;uniform vec4 c;void main(){float al=c.a*(1.-abs(v.x))*step(.5,fract(v.y));gl_FragColor=vec4(c.rgb*al,al);}','u t o c');
    // Étoiles : a = x, y, profondeur, graine (négative : bout arrière d'un trait) · u = avance, étirement, décalage x, y · r = taille de point, temps
    pS=prog('attribute vec4 a;uniform vec4 u;uniform vec2 r;varying float v;varying float c;'
      +'void main(){float t=step(a.w,0.),s=abs(a.w),zh=fract(a.z-u.x),n=1.-zh;'
      +'vec2 p=fract((a.xy+u.zw*(.25+n))*.5+.5)*2.6-1.3;p*=1.+(1.-zh-t*u.y)*.95;'
      +'gl_Position=vec4(p,0.,1.);gl_PointSize=r.x*(.9+2.8*n*n)*(.55+s);'
      +'v=clamp(n*7.,0.,1.)*clamp(zh*9.,0.,1.)*(.35+.65*n)*(.72+.28*sin(r.y*(.6+s*2.)+s*90.))*(1.-t*.9);c=fract(s*7.3);}',
      'varying float v;varying float c;uniform float k;'
      +'void main(){float m=k>.5?smoothstep(.5,.05,length(gl_PointCoord-.5)):.55;float al=v*m;gl_FragColor=vec4(mix(vec3(.6,.76,1.),vec3(1.),c)*al,al);}','u r k');
    let seed=7;const rnd=()=>(seed=seed*16807%2147483647)/2147483647,P=[],L=[],C=[];
    for(let i=0;i<N;i++){const x=rnd(),y=rnd(),d=rnd(),e=.05+rnd()*.95;P.push(x,y,d,e);L.push(x,y,d,e,x,y,d,-e);}
    for(let i=0;i<=SEG;i++){const a=i/SEG*6.2832;C.push(a,-1,a,1);}
    bP=buf(P);bL=buf(L);bC=buf(C);bQ=buf([-1,-1,1,-1,-1,1,1,1]);C3=tone().split(',').map(n=>n/255);
    gl.enableVertexAttribArray(0);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,1);
    [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER].forEach(f=>gl.texParameteri(gl.TEXTURE_2D,f,gl.LINEAR));
    [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T].forEach(f=>gl.texParameteri(gl.TEXTURE_2D,f,gl.CLAMP_TO_EDGE));
    gl.blendFunc(gl.ONE,gl.ONE);gl.clearColor(0,0,0,1);
    cv.addEventListener('webglcontextlost',e=>{e.preventDefault();gl=null;fix();});
  }
  // Les dégradés du fond, les mêmes que dans le style (#h2 et la teinte de l'heure), peints sur une petite toile et confiés au moteur 3D
  function back(){
    const c=document.createElement('canvas'),x=c.getContext('2d'),w=c.width=256,h=c.height=144,l=x.createLinearGradient(0,0,0,h),
      ell=(cx,cy,ex,ey,col,al,end)=>{
        const r=x.createRadialGradient(0,0,0,0,0,1);r.addColorStop(0,'rgba('+col+','+al+')');r.addColorStop(end,'rgba('+col+',0)');
        x.save();x.translate(cx*w,cy*h);x.scale(ex*w,ey*h);x.fillStyle=r;x.fillRect(-1,-1,2,2);x.restore();
      };
    tint=el.dataset.t;
    l.addColorStop(0,'#0a0e1a');l.addColorStop(.6,'#070a12');l.addColorStop(1,'#05070e');x.fillStyle=l;x.fillRect(0,0,w,h);
    ell(1,1,.4,.36,'34,211,238',.09,.7);ell(.06,.96,.7,.55,'155,92,246',.12,.6);ell(.76,.28,.46,.42,'91,127,240',.17,.7);
    if(tint==='matin')ell(.2,0,.6,.5,'255,170,90',.128,.7);else if(tint==='soir')ell(.85,0,.6,.5,'255,110,140',.15,.7);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,c);
  }
  // only : les étoiles seules sur fond noir, pour l'image fixe
  function paint(t,only){
    const st=Math.max(-.3,Math.min(.3,vz*260)),at=(n,b)=>{gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.vertexAttribPointer(0,n,gl.FLOAT,false,0,0);};   // st : étirement des étoiles pendant une plongée
    gl.viewport(0,0,cv.width,cv.height);gl.disable(gl.BLEND);
    if(only)gl.clear(gl.COLOR_BUFFER_BIT);
    else{if(el.dataset.t!==tint)back();gl.useProgram(pB);at(2,bQ);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);}
    gl.enable(gl.BLEND);
    if(!only&&ha>.01){
      const pu=.5-.5*Math.cos(t/509.3);            // le petit cercle bat (3,2 s), le pointillé tourne (un tour en 3 minutes)
      gl.useProgram(pR);at(2,bC);gl.uniform3f(pR.t,rx*.017453,ry*.017453,hz);gl.uniform2f(pR.o,640+XY[H.aim][0],372+XY[H.aim][1]);
      RG.forEach((g,i)=>{
        gl.uniform4f(pR.u,g[0]*(i===3?1+.09*pu:1),g[1],g[3],g[3]?t*g[3]/18e4%1:.75);
        gl.uniform4f(pR.c,C3[0],C3[1],C3[2],g[2]*ha*(i===3?1-.5*pu:1));
        gl.drawArrays(gl.TRIANGLE_STRIP,0,SEG*2+2);
      });
    }
    gl.useProgram(pS);gl.uniform4f(pS.u,z,st,ox,oy);gl.uniform2f(pS.r,cv.height/270,t*.001);
    if(Math.abs(st)>.004){gl.uniform1f(pS.k,0);at(4,bL);gl.drawArrays(gl.LINES,0,N*2);}
    gl.uniform1f(pS.k,1);at(4,bP);gl.drawArrays(gl.POINTS,0,N);
  }
  function frame(t){
    raf=requestAnimationFrame(frame);
    const dt=Math.min(80,last?t-last:16),k=Math.pow(.9,dt/16),k2=1-Math.pow(.8,dt/16);last=t;
    if(document.hidden)return;
    // Lecteur du boîtier annoncé : le ciel lui laisse la place. S'il ne couvre toujours pas la page après 3 s (titre sans adresse,
    // téléchargement), le ciel reprend : c'est lui qui dessine les cercles de l'accueil
    if(!window._nativePlayerOpen)np=0;else if(t-(np=np||t)<3000)return;
    // Cadence mesurée (pas pendant le démarrage) : trois séries de 100 images à moins de 40 par seconde (un écran à 50 Hz n'est pas lent) et
    // le ciel se fige. La première fois, jusqu'au prochain retour sur le thème ou au prochain démarrage (un passage à vide ne le
    // condamne pas) ; si cela se reproduit dans les 24 h, pour un jour : l'appareil ne refait pas l'essai à chaque ouverture.
    if(!H.max&&t>8000){
      acc+=dt;
      if(++cnt>=100){
        slow=acc/cnt>25?slow+1:0;acc=cnt=0;
        if(slow>2){try{const n=Date.now();localStorage.setItem(n-(+lsGet('pf_h2_slow1')||0)<864e5?'pf_h2_slow':'pf_h2_slow1',n);}catch(e){}return fix();}
      }
    }
    vz+=(1.2e-5-vz)*(1-k);vx*=k;vy*=k;z=(z+vz*dt)%1;ox+=vx*dt;oy+=vy*dt;
    // La boussole penche vers le portail visé, puis plonge ou revient avec l'accueil (durées et allures du style : h2HOut, h2FOut, h2HIn, h2FIn)
    rx+=(((H.aim/3|0)-1)*7-rx)*k2;ry+=((H.aim%3-1)*-8-ry)*k2;hz=1;ha=(H.dv?kd<0:H.scr==='home')?1:0;   // (suite en attente : l'écran visé par le dernier départ)
    if(dv){
      const p=(t-dv.t)/(dv.d>0?440:520);
      if(p>=1)dv=null;
      else if(dv.d>0){hz=1+2*p*p;ha=Math.max(0,1-p*p/.38);}
      else{hz=2.6-1.6*(1-Math.pow(1-p,3));ha=p<.22?0:1-Math.pow(1-(p-.22)/.78,3);}
    }
    if(_pvKey&&cnt%3)return;                      // aperçu du direct en cours : le ciel se fait discret
    paint(t);
  }
  function stop(){cancelAnimationFrame(raf);raf=0;last=0;}
  function ready(){
    if(gl===undefined)try{init();}catch(e){gl=null;}
    return gl;
  }
  // Ciel fixe : une image des étoiles, prise une fois et gardée sur l'appareil, rejoint les dégradés dans le fond du calque (voir le
  // style). La toile animée est retirée, et au prochain démarrage le moteur 3D n'est même pas lancé.
  function fix(){
    still=true;stop();vz=0;el.classList.add('h2-lite');
    let u=lsGet('pf_h2_sky1');
    if(!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(u||'')){
      u='';
      if(ready())try{paint(0,1);u=cv.toDataURL();localStorage.setItem('pf_h2_sky1',u);}catch(e){}
    }
    if(u)el.style.setProperty('--sky','url('+u+')');
    el.classList.toggle('nogl',!u);                // pas d'image : les étoiles de secours
  }
  // Réglage « Effets » (pf_h2_fx) : max = ciel toujours animé, lite = ciel fixe, autre = automatique (animé tant que le boîtier suit)
  function mode(){
    const m=lsGet('pf_h2_fx');
    H.max=m==='max';
    if(m==='lite'||!H.max&&Date.now()-(+lsGet('pf_h2_slow')||0)<864e5||!ready()){if(!still)fix();return;}
    still=false;slow=acc=cnt=0;el.classList.remove('h2-lite','nogl');
    if(!raf&&!el.hidden)raf=requestAnimationFrame(frame);   // calque masqué (réglages, recherche) : front() le relancera
  }
  return {
    stop,mode,
    get lite(){return still;},
    kick(d,q){vz=d*.0011;if(!q){kd=d;dv={t:performance.now(),d};}},   // plonger (1) ou remonter (-1) ; q : simple élan, la boussole ne bouge pas
    push(x,y){vx+=x*.0004;vy+=y*.0006;}
  };
})();
// Ciel de secours (sans WebGL) : étoiles semées une fois pour toutes, en image de fond
q('.h2-stars').style.cssText=(function(n,h,ws,r,seed){
  const rnd=()=>(seed=seed*16807%2147483647)/2147483647,C=['#CFE9FF','#8FB8D8','#FFFFFF','#6F8FB0','#9FC3E0'],g=[],z=[];
  for(let k=0;k<n;k++){
    const w=ws[k%3],s=r*(.7+rnd()*.6);
    g.push('radial-gradient(circle at '+Math.round(rnd()*w)+'px '+Math.round(rnd()*h)+'px,'+C[k%5]+' 0 '+s.toFixed(1)+'px,rgba(207,233,255,0) '+(s+.7).toFixed(1)+'px)');
    z.push(w+'px '+h+'px');
  }
  return 'background-image:'+g.join(',')+';background-size:'+z.join(',');
})(18,620,[530,710,890],1,11);

// ── Sons : de courts bips synthétisés (coupables dans la barre du bas, et dans les Réglages à la télécommande) ──
const SND={move:[880,880,.05],orbit:[520,660,.09],in:[260,880,.22],out:[880,260,.2],pie:[660,990,.12],end:[150,150,.09],key:[1180,1570,.04]};
let ac=null;
const sndOn=()=>lsGet('pf_h2_snd')!=='0';
function sndFlip(){try{localStorage.setItem('pf_h2_snd',sndOn()?'0':'1');}catch(e){}}
function snd(k){
  if(!sndOn())return;
  try{
    ac=ac||new (window.AudioContext||window.webkitAudioContext)();
    if(ac.state==='suspended')ac.resume();
    const s=SND[k],o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime;
    o.frequency.setValueAtTime(s[0],t);o.frequency.exponentialRampToValueAtTime(s[1],t+s[2]);
    g.gain.setValueAtTime(.05,t);g.gain.exponentialRampToValueAtTime(.0001,t+s[2]+.04);
    o.connect(g);g.connect(ac.destination);o.start(t);o.stop(t+s[2]+.06);
  }catch(e){}
}

// ── Données : les rayons de Cosmos deviennent les étages de la tour ─────
// Fil du temps : ce qui a été regardé, rangé par période (le plus récent en haut ; descendre = remonter le temps)
function timeRows(){
  const d0=new Date();d0.setHours(0,0,0,0);
  const t0=d0.getTime(),B=[['Aujourd’hui',t0],['Hier',t0-864e5],['Cette semaine',t0-6*864e5],['Ce mois-ci',t0-30*864e5],['Plus ancien',-Infinity]],
    R=B.map(b=>({title:b[0],items:[]})),c=inProgressItems();
  H.at=new Map();
  getHist().forEach(h=>{
    const it=resolveItem(h),at=Number(h&&h.at)||0;
    if(!it||!isClean(it)||H.at.has(it))return;
    H.at.set(it,at);R[B.findIndex(b=>at>=b[1])].items.push(it);
  });
  return (c.length?[{title:'En cours',items:c}]:[]).concat(R.filter(r=>r.items.length));
}
// Demander : tout en haut, un anneau de touches qui ne propose que les lettres menant à un titre ; dessous, un étage de résultats par
// type. ASK.t = le texte demandé (minuscules sans accents, comme la recherche de Cosmos), ASK.st = sa longueur avant chaque touche
// choisie : « Effacer » revient d'un cran, lettres complétées d'office comprises. ASK.v = texte dicté, pas encore retouché ;
// ASK.d = heure du dernier effacement ; ASK.e = le dernier geste a été une touche tapée : 1 un chiffre (la télécommande en a), 2 une
// lettre, une espace ou la touche d'effacement (un clavier).
const ASK={t:'',e:0,st:[],v:false,d:0,dep:null,lv:null,m:new Map(),b:null};
const isFilm=x=>!live(x)&&!x.series_id,isShow=x=>!live(x)&&!!x.series_id;
// Pour le texte t : les caractères qui peuvent le suivre (C), les titres dont un mot commence par lui (L), et si l'un d'eux s'arrête
// là (end). Gardé par texte tant que le catalogue ne change pas ; un texte plus long ne relit que les titres du texte plus court,
// une première lettre ceux de base(). Le texte vide (les touches de départ) relit tout le catalogue.
function asked(t){
  if(ASK.dep!==S.allItems||ASK.lv!==S.liveItems){ASK.dep=S.allItems;ASK.lv=S.liveItems;ASK.m=new Map();ASK.b=null;}
  let a=ASK.m.get(t),P,end=false;
  if(a)return a;
  for(let n=t.length-1;n>0&&!P;n--)P=(ASK.m.get(t.slice(0,n))||{}).L;
  if(!P)P=t?base():S.allItems.concat(S.liveItems).filter(isClean);
  if(ASK.m.size>60)ASK.m=new Map([['',ASK.m.get('')]]);   // (longue séance : on ne garde pas tous les textes déjà demandés)
  const k=' '+t,C=new Set(),L=[],r=c=>c===' '?2:c<'a'?1:0;   // lettres, puis chiffres, puis l'espace
  P.forEach(x=>{
    const n=' '+(x._nt||(x._nt=_normSearch(x.title)));
    let i=n.indexOf(k);
    if(i<0)return;
    for(L.push(x);i>=0;i=n.indexOf(k,i+1)){const c=n[i+k.length];if(c)C.add(c);else end=true;}
  });
  ASK.m.set(t,a={C:[...C].sort((a,b)=>r(a)-r(b)||(a<b?-1:1)),L,end});
  return a;
}
// Le catalogue tel que les résultats le montrent : un seul exemplaire par titre de film ou de série (le plus récent : la règle de
// dedupeByTitle, dans Cosmos), les plus récents d'abord. Fait une fois par catalogue, à l'avance si possible (voir warm) : chaque
// texte en hérite, et une lettre n'a plus rien à trier ni à dédoublonner.
function base(){
  const R=asked('').L,M=new Map(),n=x=>Number(x.added||0);   // (asked oublie ASK.b quand le catalogue change)
  if(ASK.b)return ASK.b;
  const B=R.slice();
  B.forEach((x,i)=>{
    const k=live(x)?'':String(x.title||'').toLowerCase().replace(/\s+/g,' ').trim(),K=(x.series_id?'s':'f')+k,b=M.get(K);
    if(!k)return;
    if(b===undefined||n(x)>n(B[b])){if(b!==undefined)B[b]=null;M.set(K,i);}else B[i]=null;
  });
  return ASK.b=B.filter(Boolean).sort((x,y)=>n(y)-n(x));
}
// Une seule suite possible, et aucun titre ne s'arrête là : elle est écrite d'office (les résultats restent exactement les mêmes)
function fill(t){for(let a;(a=asked(t)).C.length===1&&!a.end;)t+=a.C[0];return t;}
// Aucun titre ne commence par ce texte (voix mal comprise, mots dans le désordre) : la recherche tolérante de Cosmos, sans rien dessiner
function fuzzy(t){const k=mkCard;mkCard=()=>document.createElement('i');try{doSearch(t);}finally{mkCard=k;}return S.gridItems.slice();}
function askRows(){
  const t=ASK.t,a=asked(t),K=ASK.v?'vr':'rows';
  if(a[K])return a[K];
  // Résultats : les titres qui commencent par le texte d'abord, puis les plus récents (l'ordre de la recherche de Cosmos ; la liste
  // est déjà dans cet ordre et sans doublon, voir base). Texte dicté : la recherche tolérante de Cosmos ajoute les siens à la suite
  // (texte à l'intérieur d'un mot, titre proche, catégorie), pour ne rien trouver de moins qu'elle ; elle répond seule quand aucun
  // mot ne commence par le texte.
  const P=t?a.L.filter(x=>!x._nt.indexOf(t)).concat(a.L.filter(x=>x._nt.indexOf(t))):[],
    fz=t&&(ASK.v||!P.length),F=fz?[...new Set(P.concat(fuzzy(t)))]:P,
    R=[['Films',isFilm,1],['Séries',isShow,1],['Chaînes',live]].map(g=>({title:g[0],items:fz&&g[2]?dedupeByTitle(F.filter(g[1])):F.filter(g[1])})).filter(r=>r.items.length),
    n=R.reduce((s,r)=>s+r.items.length,0),nc=a.C.length,
    plot=t?(n?'Bas = choisir parmi les résultats.':''):'L’anneau ne propose que les lettres qui mènent à un titre. Carte 🎙 ou OK maintenu = parler.',
    key=(o,p)=>Object.assign({kb:1,plot:p||plot},o);
  R.forEach(r=>{r.lab=r.title+' · '+nf(r.items.length);});
  return a[K]=[{title:'Lettres',lab:t?'« '+t.toUpperCase()+' »':'Lettres',kb:1,tt:t?t.toUpperCase():'Que veux-tu voir\u00a0?',
    sub:[t?(n?nf(n)+' résultat'+(n>1?'s':''):'Aucun résultat'):'',nc?nc+' touche'+(nc>1?'s':'')+' possible'+(nc>1?'s':''):t&&n?'Titre complet':''].filter(Boolean).join(' · '),
    items:(t?[key({act:'del',title:'Effacer',ini:'⌫'},'OK = effacer la dernière lettre.')]:[])
      .concat(a.C.map(c=>key({ch:c,title:c===' '?'Espace':c.toUpperCase(),ini:c===' '?'_':c.toUpperCase()})),key({act:'mic',title:'Parler',ini:'🎙'},'OK = dire ce que tu cherches.'))}].concat(R);
}
// Nouveau texte : les places retenues sur les étages de résultats n'ont plus de sens
function askSet(t){ASK.t=t;for(const k in H.pos)if(!k.indexOf('ask|'))delete H.pos[k];}
// Texte reçu d'un coup (la voix, ou celui d'avant la lecture, qui peut finir par une espace : sp) : « Effacer » le reprend lettre par lettre
function askAll(t,sp){const n=_normSearch(t);askSet(n&&sp&&/ $/.test(t)?n+' ':n);ASK.st=[...Array(ASK.t.length).keys()];ASK.v=!!n;}
// Entrer dans « Demander » : sur l'anneau de lettres, vide ; ou, avec un texte (la voix), sur ses résultats. On peut y arriver sans
// aucun geste dans la tour (micro de la télécommande) : position retrouvée, actions rapides et étage adulte ne suivent pas.
function ask0(t){touch();if(H.pie)pieClose();lock();askAll(t);enter('ask',{o:t?1:0});}
// OK sur une touche : parler, effacer, ou écrire la lettre. Choisie sur l'anneau, sa suite unique est écrite d'office ; tapée (kb),
// elle est écrite telle quelle : qui tape un mot en entier ne retape pas des lettres déjà écrites, et efface une lettre à la fois.
function type(it,kb){
  if(it.act==='mic')return openVoice();
  ASK.v=false;
  if(it.act){ASK.d=Date.now();askSet(ASK.t.slice(0,ASK.st.pop()||0));}else{ASK.st.push(ASK.t.length);askSet(kb?ASK.t+it.ch:fill(ASK.t+it.ch));}
  H.rows=askRows();
  // Une lettre écrite et plus aucune suite : on descend sur les résultats. Après « Effacer », on reste dessus pour effacer encore.
  H.o=!it.act&&!asked(ASK.t).C.length&&H.rows.length>1?1:0;H.p=it.act||!ASK.t||H.o?0:1;
  draw(1);snd(it.act?'move':'key');sky.kick(it.act?-.2:.2,1);
}
function rowsFor(sec){
  if(sec==='apps')return S.appItems.length?[{title:'Applications',items:S.appItems}]:[];
  if(sec==='time')return timeRows();
  if(sec==='ask')return askRows();
  if(sec==='list'){
    const f=[...new Set(getFavs().map(resolveItem).filter(i=>i&&isClean(i)))];   // un même titre rangé par les deux interfaces n'apparaît qu'une fois
    return [['Poursuivre',inProgressItems()],['Mes favoris',f.filter(i=>!live(i))],['Chaînes favorites',f.filter(live)]]
      .filter(r=>r[1].length).map(r=>({title:r[0],items:r[1]}));
  }
  // Films, séries, TV : exactement les rayons de Cosmos (mêmes filtres, même ordre), calculés sans rien dessiner
  const keep=[renderRows,setHero,focus],z=S.zone;
  renderRows=setHero=focus=function(){};
  try{O[sec]();}finally{[renderRows,setHero,focus]=keep;S.zone=z;}
  const R=S.rows.filter(r=>r.items&&r.items.length),X=window.PF_XT,L=X&&sec==='live'?_cosCountryList():[];
  if(L.length>1){                                  // TV : tout en haut de la tour, l'anneau des pays (le choix de Nova, sans fenêtre)
    const cur=X.getCountry(L),C=[''].concat(L).map(c=>({ctry:1,code:c,cur:c===cur,title:c?X.name(c):'Tous les pays',ini:!c?'🌍':c.length===2?c:X.name(c).charAt(0)}));
    if(H.ctry!==undefined&&H.ctry!==cur){H.mem.live=null;for(const k in H.pos)if(!k.indexOf('live|'))delete H.pos[k];}   // pays changé, ici ou dans les Réglages : les places retenues n'ont plus de sens
    H.ctry=cur;
    R.unshift({title:'🌍 Pays : '+(cur?X.name(cur):'tous'),items:C,at:C.findIndex(c=>c.cur)});
  }
  // Tout en bas de la tour : les contenus adultes de cet univers, s'il y en a ET si un code parental existe (la règle de l'onglet
  // « Adult » de Xstream ; sans code ils restent cachés, comme dans Cosmos). Fermé : un seul étage, avec une carte verrou.
  // Ouvert : un étage par catégorie adulte du fournisseur. Un compte « enfants » n'en voit rien : son filtre garde les catégories
  // jeunesse par leur nom, et une catégorie adulte peut porter un tel nom (« … ANIME »).
  const xs=!pin()||String(cosPolicy()).toLowerCase()==='kids'?[]:sec==='live'?memo('h2xl',H.raw,()=>groupLiveItems(policyFilter(H.raw||[])).map(i=>Object.assign(i,{x:1})))
    :memo('h2x'+sec,S.allItems,()=>(sec==='shows'?S.allSeries:S.allVod).filter(adult));
  if(xs.length&&!H.x)R.push({title:'🔞 Adultes',x:1,items:[{lock:1,title:'Contenu réservé aux adultes'}]});
  else if(xs.length){
    const G=new Map();
    xs.forEach(i=>{const c='🔞 '+String(i.category||'Adultes').toUpperCase();if(!G.has(c))G.set(c,[]);G.get(c).push(i);});
    G.forEach((L,c)=>R.push({title:c,x:1,items:L}));
  }
  return R;
}
// Choisir un pays sur l'anneau du haut : ce que fait le sélecteur de Cosmos (openCountryPicker), sans sa fenêtre
function pays(c){
  PF_XT.setCountry(c);
  if(S._liveRaw)S.liveItems=_cosRegionFilter(groupLiveItems(_cosCountryFilter(S._liveRaw)));
  refresh();
  cosToast('Pays : '+(c?PF_XT.name(c):'tous'),S._liveRaw?nf(liveVisible().length)+' chaînes':'Appliqué dès que le catalogue complet est chargé');
  if(H.rows.length>1)orbit(1);                     // on descend aussitôt dans ses chaînes
}
function counts(){
  const f=(n,w)=>n?nf(n)+' '+w+(n>1?'s':''):'',
    c=memo('halo2',S.allItems,()=>{                // une fois par catalogue : totaux et trois titres récents par portail
      const top=L=>L.filter(i=>isClean(i)&&src(i)).sort((a,b)=>Number(b.added||0)-Number(a.added||0)).slice(0,3);
      return [S.allVod.filter(isClean).length,S.allSeries.filter(isClean).length,top(S.allVod),top(S.allSeries)];
    }),lv=liveVisible(),ls=[...new Set(rowsFor('list').flatMap(r=>r.items))];
  H.sub={1:f(lv.length,'chaîne'),3:f(c[0],'film'),5:f(c[1],'série'),7:f(ls.length,'titre')};
  H.fan={1:lv.filter(src).slice(0,3),3:c[2],5:c[3],7:ls.filter(src).slice(0,3)};
}
// Une position se retient par le titre de l'étage et l'identité du titre : les rangs bougent dès que le catalogue ou les favoris changent
const ikey=x=>x.seeAll?'*':x.isApp?'app:'+x.pkg:x.ctry?'pays:'+x.code:x.lock?'verrou':x.kb?'touche:'+(x.act||x.ch):itemKey(x);
const pk=o=>H.sec+'|'+(H.rows[o]||{}).title;
// La place retenue sur un étage ; l'anneau des pays, lui, s'ouvre toujours sur le pays affiché (at)
const posOf=o=>{const r=H.rows[o]||{items:[0]};return Math.max(0,Math.min((r.at!==undefined?r.at:H.pos[pk(o)])|0,r.items.length-1));};
function here(){const it=items()[H.p];return {t:(H.rows[H.o]||{}).title,k:it?ikey(it):'',o:H.o,p:H.p,q:H.sec==='ask'?ASK.t:undefined,v:H.sec==='ask'&&ASK.v||undefined};}
// Position retrouvée sur un catalogue encore partiel : la chaîne de face peut n'être qu'une remplaçante (ni aperçu ni programme pour elle)
const sure=it=>!H.want||!H.want.k||ikey(it)===H.want.k;
function seek(a){
  a=a||{};
  let o=H.rows.findIndex(r=>r.title===a.t);
  if(o<0)o=a.o===undefined&&H.rows[0]&&H.rows[0].at!==undefined?1:a.o|0;   // première entrée dans la TV : juste sous l'anneau des pays
  H.o=Math.max(0,Math.min(o,H.rows.length-1));
  let p=a.k?items().findIndex(x=>ikey(x)===a.k):-1;if(p<0)p=a.p|0;
  H.p=Math.max(0,Math.min(p,items().length-1));
}
// Les données ont pu changer (catalogue, favoris, progression, pays des chaînes) : on recalcule en restant sur le même étage et le même titre
function refresh(){
  const chg=H.src!==S.allItems;H.src=S.allItems;
  if(H.scr==='uni'){const a=H.want||here();H.rows=rowsFor(H.sec);seek(a);}else counts();
  draw(1);if(chg)warm();
}
// Les rayons d'un univers sont longs à calculer la première fois (tout le catalogue est trié et dédoublonné) : ils sont préparés à
// l'avance, un univers à la fois, pendant que l'accueil est au repos. La première plongée répond alors comme les suivantes.
let wT=0;
function warm(L){
  clearTimeout(wT);L=L||['shows','movies','live','ask','base'];
  if(L.length)wT=setTimeout(()=>{
    if(!H.on)return;
    if(H.scr!=='home'||H.dv||el.hidden||overlay()||document.hidden||Date.now()-H.act<1200)return warm(L);   // jamais pendant un geste
    try{L[0]==='ask'?asked(''):L[0]==='base'?base():rowsFor(L[0]);}catch(e){}   // simple avance (pour « Demander » : les titres relus, puis triés, une fois) ; en cas de panne, c'est en entrant dans cet univers que le thème se retirera
    warm(L.slice(1));
  },600);
}
// Cosmos remplace parfois le catalogue sans rien redessiner (démarrage sur le cache partiel, puis catalogue complet en fond)
function sync(){if(S.allItems!==H.src)refresh();}

// ── Dessin ──────────────────────────────────────────────────────────────
const cellOn=n=>n===0?!!(window.AndroidBridge&&AndroidBridge.openVpn):n===6?!!(S.appItems.length&&storeGet('pf_show_apps',true)):true;
// Changement d'écran (d = 1 plonger, -1 remonter). L'écran quitté part : il nous traverse ou s'éloigne…
function lead(d){
  const old=SCR[H.scr];
  H.ts=Date.now();                                 // l'instant du geste (et non celui où le nouvel écran est posé) : un OK encore tenu juste après est ignoré
  SCR.home.style.transformOrigin=SCR.uni.style.transformOrigin=(640+XY[H.aim][0])+'px '+(372+XY[H.aim][1])+'px';   // plonger = entrer dans le portail visé ; la tour en sort
  old.classList.remove('z-in','b-in');old.classList.add(d>0?'z-out':'b-out');
  sky.kick(d);snd(d>0?'in':'out');
}
// … puis le nouveau arrive de la profondeur (led : l'ancien est déjà parti, voir enter et goHome)
function show(scr,d,led){
  const old=SCR[H.scr],nw=SCR[scr],k=++H.tk,go=d&&old!==nw;
  if(go&&!led)lead(d);else if(!go)H.ts=Date.now();
  if(nw.hidden&&scr==='uni')H.cold=1;              // la tour n'était pas à l'écran : ses anneaux se posent sans glisser
  H.scr=scr;
  for(const n in SCR){const e=SCR[n];if(!go||e!==old)e.classList.remove('z-in','z-out','b-in','b-out');e.hidden=e!==nw&&!(go&&e===old);}
  if(!go)return;
  nw.classList.add(d>0?'z-in':'b-in');
  // Fin du mouvement. L'écran quitté est rangé dès qu'il a fini le sien (resté posé là, ses cercles barreraient le nouveau un instant), et les
  // classes d'animation partent quand le nouveau a fini le sien : restées en place, il rejouerait à chaque retour des Réglages ou de la recherche.
  // C'est la fin réelle qui compte, pas un délai fixe : sur un appareil lent le mouvement démarre en retard, et un délai le couperait net.
  const done=()=>{if(k===H.tk){old.hidden=true;old.classList.remove('z-out','b-out');nw.classList.remove('z-in','b-in');}};
  old.onanimationend=e=>{if(e.target===old&&k===H.tk)old.hidden=true;};
  nw.onanimationend=e=>{if(e.target===nw)done();};
  setTimeout(done,1000);                           // filet : calque masqué ou onglet en veille, la fin ne s'annonce pas
}
function draw(jump,lazy){
  if(H.scr==='uni')drawUni(jump,lazy);else drawHome();
  const L=['Accueil'].concat(H.scr==='uni'?[SEC[H.sec]]:[]);
  txt(g('#h2-crumb'),'/ '+L.join(' / '));
  htm(g('#h2-depth'),'<small>Profondeur</small>'+L.map((t,i)=>'<span'+(i===L.length-1?' class="on"':'')+'>'+esc(t)+'<i style="width:'+(14+i*14)+'px"></i></span>').join(''));
  g('#h2-back').hidden=H.scr==='home';
  txt(g('#h2-snd'),'Son : '+(sndOn()?'oui':'non'));
  txt(g('#h2-hint'),H.scr==='home'?'Flèches = viser · Même flèche ou OK = plonger · OK au centre = demander'
    :(H.rows[H.o]||{}).kb?'Gauche / droite = lettre · OK = écrire · Bas = résultats · OK maintenu = parler'
    :'Gauche / droite = tourner · Haut / bas = étage · OK = ouvrir · OK maintenu = actions');
}
function drawHome(){
  if(!cellOn(H.aim))H.aim=4;
  HM.forEach(e=>{
    const c=e._c,f=e._f;e.hidden=!cellOn(c);e.classList.toggle('on',c===H.aim);
    if(!f)return;
    txt(e._sm,H.sub[c]||'');
    const L=H.fan[c]||[],sig=L.map(src).join('|');   // trois vraies images du rayon dépassent du portail
    if(f._sig!==sig){f._sig=sig;f.innerHTML=L.map(x=>pic(x,'w92')).join('');}
  });
  if(H.aim!==4)H.na+=((ANG[H.aim]-H.na)%360+540)%360-180;      // l'aiguille prend le plus court chemin
  const nd=g('#hm-needle'),st=g('.hm-stage').style;nd.style.setProperty('--na',H.na+'deg');nd.style.opacity=H.aim===4?0:1;
  // Le plateau penche vers le portail visé, comme un gyroscope : chaque pièce lit ces deux angles dans sa propre transformation
  st.setProperty('--rx',((H.aim/3|0)-1)*7+'deg');st.setProperty('--ry',(H.aim%3-1)*-8+'deg');
}
const pct=x=>x&&!special(x)&&!x.isApp&&!live(x)?progPct(x):0;      // part déjà vue d'un film ou d'une série
function card(x,pc){
  if(x.ctry)return '<span class="c-all'+(x.cur?' on':'')+'"><b>'+esc(x.ini)+'</b>'+esc(x.title)+(x.cur?'<small>Pays affiché</small>':'')+'</span><i class="c-sh"></i>';
  if(x.lock)return '<span class="c-all"><b>🔒</b>Code parental<small>OK pour ouvrir</small></span><i class="c-sh"></i>';
  if(x.kb)return '<span class="c-all c-k"><b>'+esc(x.ini)+'</b>'+(x.ch>' '?'':esc(x.title))+'</span><i class="c-sh"></i>';
  if(x.seeAll)return '<span class="c-all"><b>→</b>Voir tout<small>'+(x.count?nf(x.count)+' titres':'tout afficher')+'</small></span><i class="c-sh"></i>';
  return pic(x,W)+'<span class="c-n">'+esc(x.title||'')+'</span>'
    +(x.quality&&!live(x)?'<b class="c-q'+(/4k|uhd/i.test(x.quality)?' k4':'')+'">'+esc(x.quality)+'</b>':'')
    +(pc>2?'<i class="c-pg"><i style="width:'+Math.min(pc,100)+'%"></i></i>':'')+'<i class="c-sh"></i>';
}
// Un anneau de la tour. L'emplacement k est à l'écart d du centre ; l'anneau actif montre tout son tour (les cartes du
// fond se retournent vers nous), ceux du dessus et du dessous seulement leurs 7 cartes de face, assombries.
// Ici seul le CONTENU des emplacements est mis à jour, et seulement ce qui change (un pas d'anneau ne redessine qu'une carte) ;
// leur place à l'écran est donnée par put(). Renvoie vrai si l'anneau vient de recevoir cet étage.
// lazy : seules les sept cartes de face de l'étage actif sont dessinées tout de suite ; les autres attendent l'image suivante (e._more).
// (lazy = 2 : la tour arrive à l'écran, même les cartes déjà prêtes attendent, pour que les sept de face s'affichent au plus vite)
function ringSet(e,o,cur,jump,lazy){
  const row=H.rows[o],L=row.items,n=L.length,wrap=n>=8,p=cur?H.p:posOf(o),half=wrap?(n-1)>>1:99,nw=e._row!==row||!!jump;
  if(nw){e._row=row;e._o=o;e._r=0;}
  e.classList.toggle('cur',cur);e._more=0;
  e._s.forEach((s,k)=>{
    const d=((k-e._r)%14+21)%14-7,ad=Math.abs(d),t=d*A;
    let x=d>-7&&ad<=half&&(cur||ad<4)&&n?L[wrap?((p+d)%n+n)%n:p+d]||null:null;
    if(lazy&&x&&(lazy>1||s._it!==x)&&!(cur&&ad<4)){x=null;e._more=1;}
    const pc=s._it===x&&!nw?s._pc:pct(x),          // la progression d'un titre ne change qu'au retour d'une lecture (qui redessine tout)
      f=(ad<4?t:(180-ad*A)*Math.sign(d))*.55-t,    // angle propre : face à nous, à peine tournée dans le sens du cercle
      sh=cur?[0,.1,.3,.5,.66,.72,.76,.8][ad]:.5+ad*.07;
    if(s._it!==x||s._pc!==pc){s._it=x;s._pc=pc;s._bad=0;s.innerHTML=x?card(x,pc):'';s.dataset.i=x?String(x.title||'?').trim().charAt(0).toUpperCase():'';}
    let c='u-s'+(cur&&!d?' front':'');
    if(!x)c+=' off';else if(x.kb)c+=' kb';else if(!special(x))c+=(x.isApp?' app':live(x)?' live':'')+(s._bad||!src(x)?' noimg':'');
    if(ad>3)c+=' far';
    if(s.className!==c)s.className=c;
    if(s._d!==d){s._d=d;s.dataset.d=d;s.style.zIndex=7-ad;}   // sans espace 3D commun, c'est l'ordre de dessin qui met les cartes de face devant
    if(s._sh!==sh)s.style.setProperty('--sh',s._sh=sh);
    s._f=cur&&!d;
    s._e=s._e===undefined||nw?f:s._e+((f-s._e)%360+540)%360-180;   // jamais plus d'un demi-tour sur elle-même
  });
  return nw;
}
// Place à l'écran d'un anneau, y étages sous l'étage actif : le sol et chaque carte reçoivent leur transformation complète
// (regard, hauteur dans la tour, tour d'anneau, avancée de la carte de face, angle propre). Le boîtier les fait glisser sans rien redessiner.
function put(e,y){
  const tr=(n,t)=>{if(n._t!==t)n.style.transform=n._t=t;},h=PRE+'translateY('+y*RH+'px) rotateY(';
  tr(e._fl,PRE+'translateY('+(y*RH+146)+'px) rotateY('+(-e._r*A).toFixed(2)+'deg) rotateX(90deg)');
  e._s.forEach((s,k)=>tr(s,h+((k-e._r)*A).toFixed(2)+'deg) translateZ('+(s._f?560:500)+'px) rotateY('+s._e.toFixed(1)+'deg)'));
}
const ringOf=o=>rings[(o%3+3)%3];
const lab=r=>r.lab||r.title;                       // nom affiché d'un étage (« Films · 12 » dans Demander)
const quand=at=>{
  const d=new Date(at),d0=new Date();d0.setHours(0,0,0,0);
  const j=Math.floor((d0.getTime()-new Date(at).setHours(0,0,0,0))/864e5),hm=pad2(d.getHours())+':'+pad2(d.getMinutes());
  return j<=0?'aujourd’hui à '+hm:j===1?'hier à '+hm:j<7?d.toLocaleDateString('fr-FR',{weekday:'long'})+' à '+hm:'le '+d.toLocaleDateString('fr-FR',{day:'numeric',month:'long'});
};
// Tour : trois anneaux à l'écran (l'étage actif, celui du dessus, celui du dessous), réutilisés à mesure que l'on monte ou descend.
// Un anneau qui vient de recevoir son étage est d'abord posé, sans glisser, là où il était par rapport à l'étage que l'on quitte ;
// puis tous glissent ensemble vers leur place. lazy : ce qui est déjà dessiné glisse tout de suite, et le reste (étage voisin à
// charger, cartes du fond) est dessiné à l'image suivante. Renvoie vrai s'il reste quelque chose à dessiner.
function ringsDraw(jump,lazy){
  const N=H.rows.length,lo=jump?H.o:H.lo,cold=H.cold,lz=lazy?cold?2:1:0,fresh=[];let more=0;
  H.cold=0;
  rings.forEach(e=>e._use=0);
  for(let o=H.o-1;o<=H.o+1;o++)if(o>=0&&o<N){
    const e=ringOf(o),cur=o===H.o;e._use=1;
    if(lz&&!cur&&(lz>1||e._row!==H.rows[o])){e.hidden=true;if(jump)e._row=null;more=1;continue;}   // (dessin complet demandé : il le sera aussi à l'image suivante)
    e._was=!e.hidden&&!cold;e.hidden=false;        // (_was : il était à l'écran, avec la place de son ancien étage)
    if(ringSet(e,o,cur,jump,lz))fresh.push(e);
    more=more||e._more;
  }
  rings.forEach(e=>{if(!e._use){e.hidden=true;e._row=null;}});
  if(fresh.some(e=>e._was||lo!==H.o)){
    fresh.forEach(e=>{e.classList.add('now');put(e,e._o-lo);});
    void el.offsetWidth;
    fresh.forEach(e=>e.classList.remove('now'));
  }
  rings.forEach(e=>e._use&&!e.hidden&&put(e,e._o-H.o));
  if(jump||!more)H.lo=H.o;
  return more;
}
function drawUni(jump,lazy){
  const N=H.rows.length,row=H.rows[H.o],L=items(),n=L.length,it=L[H.p],lv=live(it),pc=pct(it),at=it&&H.sec==='time'&&H.at.get(it),tag=g('#u-tag');
  if(ringsDraw(jump,lazy))after(()=>H.scr==='uni'&&ringsDraw());
  fr.hidden=!it;
  // Colonne de gauche : les étages voisins, puis le titre de face
  htm(g('#u-orbs'),!N?'':'<small>'+(N>1?'Étage '+pad2(H.o+1)+' / '+pad2(N)+' · haut / bas':'Un seul étage')+'</small>'
    +'<div class="u-o" data-o="'+(H.o-1)+'">'+(H.o>0?'▲ '+esc(lab(H.rows[H.o-1])):'')+'</div><div class="u-o on">'+esc(lab(row))+'</div>'
    +'<div class="u-o" data-o="'+(H.o+1)+'">'+(H.o<N-1?'▼ '+esc(lab(H.rows[H.o+1])):'')+'</div>');
  tag.classList.toggle('lv',lv);g('#u-info').classList.toggle('lv',lv);
  txt(tag.lastChild,(!it?SEC[H.sec]:lv?'En direct':it.kb?'Demander':it.seeAll?'Tout le rayon':it.isApp?'Application':it.ctry?'Pays':it.lock?'Verrouillé':it.series_id?'Série':'Film')
    +(n&&!(it&&it.kb)?' · '+pad2(H.p+1)+' / '+pad2(n):''));
  g('#u-tt').classList.toggle('ask',!!(it&&it.kb));     // le texte demandé, suivi d'un curseur
  txt(g('#u-tt'),it?(it.kb?row.tt:it.seeAll?'Voir tout':it.title||''):H.sec==='list'?'Ta liste est vide':H.sec==='time'?'Rien de regardé pour l’instant':'Rien ici pour l’instant');
  txt(g('#u-sub'),!it?(H.sec==='list'?'Maintiens OK sur un film, une série ou une chaîne, puis choisis « Favoris » : il apparaîtra ici.'
      :H.sec==='time'?'Ce que tu regardes se rangera ici, du plus récent au plus ancien.':'Le catalogue se charge, ou ce rayon est vide.')
    :it.kb?row.sub
    :it.seeAll?[it.catLabel,it.count?nf(it.count)+' titres':''].filter(Boolean).join(' · ')
    :it.isApp?'Application installée'
    :it.ctry?(it.cur?'Pays affiché en ce moment · OK = voir ses chaînes':it.code?'OK = ne montrer que les chaînes de ce pays':'OK = montrer les chaînes de tous les pays')
    :it.lock?'OK = saisir le code parental · l’étage se referme quand on revient à l’accueil'
    :lv?[it.category,it.isGroup?it.variants.length+' qualités':''].filter(Boolean).join(' · ')
    :[prettyCat(it),it.quality,pc>2?pc+' % vu':'',at?'Vu '+quand(at):''].filter(Boolean).join(' · '));
  txt(g('#u-plot'),it&&!lv&&!it.seeAll&&!it.isApp?it.plot||'':'');
  // Chaîne : son écran de contrôle (logo, puis l'image du direct sur le boîtier) et son programme, après un court arrêt dessus
  const mk=lv?ikey(it):'';
  // (E.tok++ : une réponse du guide encore en route pour la chaîne précédente ne doit plus s'afficher ici)
  if(mon._k!==mk){mon._k=mk;mon.hidden=!lv;mon.innerHTML=lv?pic(it,W)+'<b>'+esc(it.title||'')+'</b>':'';g('#u-epg').hidden=true;E.L=[];E.tok++;}
  if(!overlay()){                                 // une fiche ouverte par-dessus garde son propre programme : la tour reprendra le sien à sa fermeture
    clearTimeout(H.dw);clearInterval(E.t);
    if(lv&&sure(it))H.dw=setTimeout(()=>{try{epg(it);}catch(e){}},600);
  }
  preview();
  // Position gardée : par univers pendant la séance, et sur l'appareil pour la retrouver si la page est rechargée au retour du lecteur
  if(H.want||!N)return;                           // position restaurée, pas encore confirmée par le catalogue complet
  H.pos[pk(H.o)]=H.p;H.mem[H.sec]=here();
  try{localStorage.setItem('pf_halo2_nav',JSON.stringify(Object.assign({s:H.sec,ts:Date.now()},H.mem[H.sec])));}catch(e){}
}

// ── Navigation ──────────────────────────────────────────────────────────
// Plonger : l'accueil part à l'instant, la tour (longue à construire) arrive à l'image suivante, d'abord ses sept cartes de face
function enter(sec,pos){
  land();
  const go=led=>{H.sec=sec;H.rows=rowsFor(sec);seek(pos||H.mem[sec]);show('uni',1,led);draw(1,1);H.tl=performance.now();};   // (tl : la tour est posée)
  if(H.scr==='home'&&!el.hidden&&!document.hidden){lead(1);after(()=>go(1));}else go();
}
// Quitter une tour (pour l'accueil, ou pour « Demander » par la voix) referme son étage adulte, et l'on n'y reviendra pas tout droit
function lock(){if((H.rows[H.o]||{}).x)H.mem[H.sec]=null;xSet(false);}
// Remonter : la tour s'éloigne à l'instant, l'accueil revient à l'image suivante
function goHome(quiet){
  land();
  const go=led=>{
    clearTimeout(H.dw);clearInterval(E.t);
    try{localStorage.removeItem('pf_halo2_nav');}catch(e){}
    lock();
    show('home',quiet?0:-1,led);counts();draw();preview();
  };
  if(!quiet&&H.scr==='uni'&&!el.hidden&&!document.hidden){stopPreview();lead(-1);after(()=>go(1));}else go();
}
function turn(dx){
  const n=items().length,now=Date.now(),e=ringOf(H.o);let p=H.p+dx;
  if(n>=8)p=(p%n+n)%n;else if(p<0||p>=n)return snd('end');
  e.classList.toggle('fast',now-H.tt<140);H.tt=now;                // touche tenue : l'anneau file
  H.p=p;e._r+=dx;draw();sky.push(dx,0);snd('move');
}
function orbit(o){
  if(!(o>=0&&o<H.rows.length)||o===H.o)return snd('end');     // hors de la tour (ou valeur illisible) : rien ne bouge
  const d=o>H.o?1:-1;
  rings.forEach(e=>e.classList.remove('fast'));   // un anneau qui filait glisse d'un étage à l'allure des deux autres
  H.o=o;H.p=posOf(o);draw(0,1);sky.push(0,d);snd('orbit');         // chaque étage retrouve la place où on l'avait laissé
}
function act(n){
  H.aim=n;
  if(CELL[n])return enter(CELL[n]);
  if(n===4)return ask0();
  drawHome();
  if(n===2)gotoSection('settings');else if(n===0)ouvrirVpn();
}
// Ouvrir le titre de face : rayon complet, application, chaîne (lecture directe, choix de la qualité s'il y en a plusieurs) ou fiche
function open(it){
  if(!it)return;stopPreview();
  if(it.lock)ask(()=>{xSet(true);refresh();snd('in');});   // étage adulte : le code d'abord
  else if(it.kb)type(it);else if(it.ctry)pays(it.code);else openItem(it);
}

// ── Actions rapides (OK maintenu) : lire, fiche, favori, sans passer par la fiche ──
// Les entrées de « Ma liste » qui désignent ce titre : sa clé, ou le même numéro dans le même type (favori rangé par l'interface
// Xstream, autre qualité de la même chaîne)
function favsOf(it,L){
  const k=itemKey(it),ty=k.split('||')[0],I=(it.isGroup?it.variants:[it]).map(v=>String(v.stream_id||v.series_id||''));
  return L.filter(f=>{const fk=String(f.key||f.k||''),p=fk.split('||');return fk===k||p[0]===ty&&!!p[1]&&I.includes(p[1]);});
}
function pieDraw(){
  const it=H.pie,lv=live(it),P=[['U','▲ Haut',lv?'Regarder':'Lire'],['L','◀ Gauche',lv?'Programme':it.series_id?'Épisodes':'Fiche'],
    ['R','Droite ▶',favsOf(it,getFavs()).length?'Retirer des favoris':'Ajouter aux favoris'],['D','▼ Bas','Fermer']].filter(a=>a[0]!=='R'||!adult(it));   // un contenu adulte ne va jamais dans Ma liste
  q('#h2-pie').innerHTML='<div class="p-c'+(lv?' lv':'')+'">'+pic(it,'w185')+'<b>'+esc(String(it.title||'?').trim().charAt(0).toUpperCase())+'</b></div><div class="p-t">'+esc(it.title||'')+'</div>'
    +P.map(a=>'<div class="p-a" data-a="'+a[0]+'"><small>'+a[1]+'</small><b>'+a[2]+'</b></div>').join('');
}
function pieOpen(){
  land();
  const it=items()[H.p];
  if(H.scr!=='uni'||H.pie||overlay()||!it)return;
  if(it.kb)return openVoice();                     // sur une touche de « Demander » : parler
  if(special(it)||it.isApp)return;
  H.pie=it;stopPreview();pieDraw();q('#h2-pie').hidden=false;snd('pie');
}
function pieClose(){H.pie=null;q('#h2-pie').hidden=true;preview();}
function pieKey(t){
  const it=H.pie;pieClose();
  if(t==='U'||t==='E'){
    stopPreview();
    if(live(it))openItem(it);                      // chaîne : lecture, ou choix de la qualité
    else if(it.series_id){H.auto=it.series_id;openPanel(it);}   // série : la fiche s'ouvre et l'épisode à voir démarre dès que la liste est arrivée
    else playMovie(it);
  }else if(t==='L')openPanel(it);
  else if(t==='R'&&!adult(it)){
    const L=getFavs(),F=favsOf(it,L);
    if(F.length)storeSet(STORE.favs,L.filter(f=>!F.includes(f)));else toggleFav(it);
    cosToast(F.length?'Retiré de Ma liste':'Ajouté à Ma liste',it.title||'');
    refresh();                                     // Ma liste, et l'étage « Favoris » des chaînes, suivent tout de suite
  }
}
// Avant tout geste de l'utilisateur : se remettre à jour, puis considérer que la position est désormais la sienne
function touch(){land();sync();H.want=null;calm(1);meter();ASK.e=0;}
function key(t){
  const ty=ASK.e;                                  // (touch l'oublie)
  touch();
  if(H.pie)return pieKey(t);
  if(H.scr==='uni'){
    if(t==='L'||t==='R')turn(t==='R'?1:-1);
    else if(t==='U'||t==='D')orbit(H.o+(t==='D'?1:-1));
    else if(t==='E')ty>1&&H.sec==='ask'&&!H.o?orbit(1):open(items()[H.p]);   // juste après une lettre tapée au clavier, Entrée ne choisit pas la touche de face : elle descend aux résultats
    else if(t==='B')goHome();
    return;
  }
  if(t==='E')return act(H.aim);
  if(t==='B'){H.aim=4;return drawHome();}
  const x=H.aim%3+(t==='R')-(t==='L'),y=(H.aim/3|0)+(t==='D')-(t==='U');
  if(x<0||x>2||y<0||y>2){if(H.aim%2)act(H.aim);else snd('end');return;}   // pousser un portail vers l'extérieur = y plonger
  const n=y*3+x;H.aim=cellOn(n)?n:{U:1,L:3,R:5,D:7}[t];drawHome();          // coin vide : on vise le portail de la flèche
  sky.push((H.aim%3-1)*2,((H.aim/3|0)-1)*2);snd('move');
}
// OK maintenu. La page reçoit les vraies touches (appui et relâchement) : sur un anneau, l'appui arme un minuteur de
// 450 ms (actions rapides) et un relâchement plus tôt vaut un OK court. Partout ailleurs, OK agit à l'appui, comme dans Cosmos.
let okT=0,okDown=0,okLast=0;
const mine=()=>H.on&&!el.hidden&&!overlay()&&!_toastZone&&$('loading').hidden;
const eat=e=>{e.preventDefault();e.stopPropagation();};
document.addEventListener('keydown',e=>{
  if(H.on&&/^\d$/.test(e.key)&&!$('cos-pin').hidden){   // pavé du code : un chiffre tapé (clavier, télécommande à chiffres) remplit la case et passe à la suivante
    S.pinDigits[S.pinPos]=+e.key;S.pinPos=Math.min(S.pinDigits.length-1,S.pinPos+1);renderPin();focus();return eat(e);
  }
  // Demander, au clavier : la lettre tapée, si elle mène à un titre ; sur l'anneau de touches, ou juste après une lettre tapée, la
  // touche d'effacement efface (texte vide, ou étage de résultats atteint par les flèches : elle reste le Retour de Cosmos, sauf tenue
  // enfoncée ou tapée une fois de trop juste après le dernier effacement). Le Retour de la télécommande n'arrive pas par cette touche.
  if((e.key.length===1||e.key==='Backspace')&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&mine()){
    land();                                       // plongée vers « Demander » en cours de pose : on y est déjà
    const bs=e.key==='Backspace'&&(ASK.t||e.repeat||Date.now()-ASK.d<500)&&((H.rows[H.o]||{}).kb||ASK.e);
    if((e.key.length===1||bs)&&H.scr==='uni'&&H.sec==='ask'&&!H.pie){
      const c=bs?'del':e.key===' '?' ':_normSearch(e.key);
      if(c){eat(e);safe(()=>{touch();const it=H.rows[0].items.find(x=>(x.act||x.ch)===c);if(it)type(it,1);else if(!bs)snd('end');ASK.e=/\d/.test(c)?1:2;});}
      return;
    }
  }
  if(e.key!=='Enter')return;
  if(e.repeat&&H.on&&!$('cos-pin').hidden)return eat(e);   // pavé du code : OK resté enfoncé ne valide rien
  land();                                         // plongée en cours de pose : on est déjà dans la tour
  const now=Date.now(),here=mine()&&H.scr==='uni';
  if(okDown&&(e.repeat||now-okLast<700)){okLast=now;return eat(e);}   // touche tenue : rien de plus
  okDown=0;
  if(!here||H.pie)return;
  eat(e);
  // OK encore tenu depuis l'écran précédent, ou donné avant d'avoir pu voir la tour : sur un appareil lent, l'appui attend que la tour soit
  // posée pour être traité. C'est l'heure de l'événement qui dit quand il a été donné (si elle est plausible ; sinon, l'heure du traitement).
  const pn=performance.now(),et=e.timeStamp,tp=et>0&&et>pn-5e3&&et<=pn?et:pn;
  if(e.repeat||now-H.ts<500||tp<H.tl+250)return;
  okDown=1;okLast=now;clearTimeout(okT);okT=setTimeout(()=>{okT=0;if(mine())safe(pieOpen);},450);
},true);
document.addEventListener('keyup',e=>{
  if(e.key!=='Enter'||!okDown)return;
  okDown=0;eat(e);
  if(okT){clearTimeout(okT);okT=0;if(mine())onKey('E');}
},true);
// Page rechargée au retour du lecteur (Freebox, TV) : on revient sur l'anneau quitté il y a moins d'une heure
function restore(){
  if(H.rest)return;H.rest=1;
  let p=null,x=0;try{p=JSON.parse(localStorage.getItem('pf_halo2_nav')||'null');x=+sessionStorage.getItem('pf_h2_x')||0;}catch(e){}
  if(p&&SEC[p.s]&&Date.now()-(p.ts||0)<3600000&&H.scr==='home'&&!el.hidden&&!overlay()){if(p.s==='ask'){askAll(p.q,1);ASK.v=!!p.v&&ASK.v;}H.want=p;H.x=Date.now()-x<6e5;enter(p.s,p);}   // l'étage adulte ouvert avant la lecture le reste au retour
  else xSet(false);
}
// Étage adulte resté ouvert : 10 minutes après le dernier signe de vie (un geste, ou des nouvelles du lecteur, qui en donne toutes
// les 15 secondes pendant une lecture), tout se referme et l'on revient à l'accueil
function idle(){
  if(!H.x||document.hidden||Date.now()-H.act<6e5)return;
  if(!el.hidden){shut();S.zone='halo';}           // fiche ou choix de qualité restés ouverts
  if(H.pie)pieClose();
  goHome(1);
}
function tick(){
  idle();
  const d=new Date(),h=d.getHours(),v=$('nav-vpn'),k=g('.hm-k[data-c="0"]'),t=h<6?'nuit':h<12?'matin':h<18?'jour':h<22?'soir':'nuit';
  txt(g('#h2-clock'),pad2(h)+':'+pad2(d.getMinutes()));
  if(el.dataset.t!==t)el.dataset.t=t;             // la teinte du ciel suit l'heure
  txt(k,v.textContent+' VPN');k.classList.toggle('vpn',v.classList.contains('vpn-on'));
}

// ── Programme TV d'une chaîne : demandé au fournisseur, jamais inventé ──
// Réponse documentée de l'API Xtream (action get_short_epg) :
//   { epg_listings:[{ title (base64), start_timestamp, stop_timestamp (secondes Unix) }] }
// Rien de reçu, ou rien d'exploitable : le bloc reste masqué.
const E={c:{},n:0,tok:0,L:[],t:0};
const bytes=b=>Uint8Array.from(atob(b),c=>c.charCodeAt(0));
const B64=/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
// Titres des émissions : du base64 d'après la documentation. Ce fournisseur envoie peut-être du texte clair, et un mot seul
// (« Football », « News ») a la forme du base64 : les titres ne sont donc décodés que si TOUS en ont la forme et si l'un d'eux au moins
// donne un vrai texte en UTF-8. Les autres sont alors lus dans l'ancien codage occidental. Sans cette preuve, tout est gardé tel quel.
function titles(g){
  const T=g.map(e=>String(e&&e.title||'').replace(/[\r\n]/g,'').trim()),
    D=T.every(t=>B64.test(t))?T.map(t=>{try{const d=new TextDecoder('utf-8',{fatal:true}).decode(bytes(t));return /[\u0000-\u0008\u000e-\u001f\u007f-\u009f]/.test(d)?null:d;}catch(e){return null;}}):[],
    ok=D.some(d=>d);
  return T.map((t,i)=>(!ok?t:D[i]!==null?D[i]:new TextDecoder('windows-1252').decode(bytes(t))).replace(/[\u0000-\u001f\u007f-\u009f]+/g,' ').trim());
}
function getJson(url){
  return new Promise(res=>{
    const B=window.AndroidBridge;
    if(B&&B.fetchUrlAsync){                       // appli Android : requête native (ni CORS, ni contenu mixte)
      const cb='_halo2Guide'+(++E.n),end=v=>{clearTimeout(to);delete window[cb];res(v);},to=setTimeout(()=>end(null),12000);
      window[cb]=(b64,ok)=>{let j=null;try{if(ok&&b64)j=JSON.parse(new TextDecoder().decode(bytes(b64)));}catch(e){}end(j);};
      try{B.fetchUrlAsync(url,cb);}catch(e){end(null);}
    }else fetch(window.PF_XT&&PF_XT.relay?PF_XT.relay(url):url).then(r=>r.ok?r.json():null).then(res,()=>res(null));   // navigateur : par le relais HTTPS s'il est configuré
  });
}
function guide(id){
  const c=E.c[id],now=Date.now();
  if(c&&now-c.ts<300000)return Promise.resolve(c.L);          // même chaîne revue : pas de nouvelle requête avant 5 min
  return getJson(API+'?username='+encodeURIComponent(U)+'&password='+encodeURIComponent(P)+'&action=get_short_epg&stream_id='+encodeURIComponent(id)+'&limit=6').then(j=>{
    const g=j&&j.epg_listings,A=Array.isArray(g)?g:g&&typeof g==='object'?Object.values(g):[],T=titles(A),
      L=A.map((e,i)=>({t:T[i],a:Number(e&&e.start_timestamp)*1000,b:Number(e&&e.stop_timestamp)*1000}))
      .filter(e=>e.t&&e.a>0&&e.b>e.a&&e.b-e.a<=864e5&&e.b>now).sort((x,y)=>x.a-y.a);
    if(j)E.c[id]={ts:now,L};
    return L;
  });
}
// Le bloc `box` montre l'émission en cours (barre d'avancement) et les `max` suivantes
function epgDraw(box,max){
  const now=Date.now(),c=E.L.find(e=>e.a<=now&&e.b>now),nx=E.L.filter(e=>e.a>now).slice(0,max),
    hm=t=>{const d=new Date(t);return pad2(d.getHours())+':'+pad2(d.getMinutes());},mn=ms=>Math.max(1,Math.round(ms/60000));
  box.innerHTML=(c?'<div class="e-now"><div class="e-k"><b>EN CE MOMENT</b><span>'+hm(c.a)+' – '+hm(c.b)+'</span></div><div class="e-t">'+esc(c.t)+'</div>'
      +'<div class="e-l"><i><i style="width:'+Math.round((now-c.a)/(c.b-c.a)*100)+'%"></i></i><span>ENCORE '+mn(c.b-now)+' MIN</span></div></div>':'')
    +(nx.length?'<div class="e-k">À SUIVRE</div>'+nx.map(e=>'<div class="e-r"><b>'+hm(e.a)+'</b><span>'+esc(e.t)+'</span><small>'+mn(e.b-e.a)+' MIN</small></div>').join(''):'');
  box.hidden=!c&&!nx.length;
}
// Programme de la chaîne `it` : sous son écran de contrôle dans la tour, ou sous les boutons de sa fiche (`fiche`)
function epg(it,fiche,keep){
  let box=fiche?$('h2-epg'):q('#u-epg');
  if(!box){box=document.createElement('div');box.id='h2-epg';box.hidden=true;document.querySelector('#panel .panel-acts').after(box);}
  if(!keep){box.hidden=true;E.L=[];}
  clearInterval(E.t);
  const tok=++E.tok,ids=(!it?[]:it.isGroup?it.variants:[it]).map(v=>v&&v.stream_id).filter(Boolean).slice(0,3);
  (async()=>{
    for(const id of ids){                          // une chaîne à plusieurs qualités : la première qui a un guide
      const L=await guide(id);
      if(tok!==E.tok)return;
      if(L.length){E.L=L;break;}
    }
    E.L=E.L.filter(e=>e.b>Date.now());
    epgDraw(box,fiche?4:1);                        // masque le bloc s'il ne reste rien à l'antenne ni à venir
    if(!E.L.length)return;
    // La barre avance, les émissions terminées sortent ; quand il n'en reste presque plus on redemande la suite.
    // Si cette demande échoue, ce qui est encore à l'antenne reste affiché et on réessaie au prochain passage.
    E.t=setInterval(()=>{
      if(tok!==E.tok||(fiche?$('panel').hidden:H.scr!=='uni'||el.hidden))return clearInterval(E.t);
      epgDraw(box,fiche?4:1);
      if(E.L.filter(e=>e.b>Date.now()).length<2)epg(it,fiche,1);
    },30000);
  })().catch(()=>{});
}
// Aperçu du direct dans l'écran de contrôle : le lecteur natif du boîtier se pose sur son rectangle après un court arrêt
// sur la chaîne (mêmes réglages que les rayons de Cosmos : qualité la plus légère d'abord, variante suivante si un flux est mort).
function preview(){
  const B=window.AndroidBridge;
  if(!B||!B.startLivePreview)return;
  const it=H.on&&H.scr==='uni'&&!H.pie&&!el.hidden&&!overlay()&&!window._nativePlayerOpen&&!document.hidden?items()[H.p]:null,k=live(it)&&sure(it)?'h2:'+ikey(it):null;
  if(!k)return stopPreview();
  if(k===_pvKey)return;                           // déjà en aperçu sur cette chaîne
  clearTimeout(_pvTimer);
  try{B.stopLivePreview&&B.stopLivePreview();}catch(e){}
  _pvKey=null;
  _pvUrls=(it.isGroup&&it.variants&&it.variants.length?[...it.variants].reverse():[it]).map(v=>v&&(v.url||v.stream_url)||'').filter(Boolean);
  _pvIdx=0;
  if(!_pvUrls.length)return stopPreview();
  _pvTimer=setTimeout(()=>{_pvRectEl=mon;_pvKey=k;_pvSend();},900);
}

// ── Code parental ───────────────────────────────────────────────────────
// Le pavé des Réglages (qui crée le code) sert aussi à le DEMANDER : pour ouvrir l'étage adulte, et avant de modifier ou supprimer le code.
// Essais ratés et fin de l'attente, gardés sur l'appareil : recharger l'appli ne donne pas de nouveaux essais
const pw=()=>pinW||(pinW=String(lsGet('pf_h2_w')||'0|0').split('|').map(Number));
function pwSet(n,t){pinW=[n,t];try{localStorage.setItem('pf_h2_w',n+'|'+t);}catch(e){}}
function ask(cb){
  const w=(pw()[1]||0)-Date.now();
  if(!pin())return refresh();                      // code supprimé entre-temps : l'étage adulte disparaît
  if(w>0)return cosToast('Code parental','Trop d’essais : nouvel essai dans '+Math.ceil(w/1000)+' s');
  pinT=!el.hidden;openPinPad();pinCb=cb;
  S.pinDigits=Array(pin().length).fill(0);         // autant de cases que le code a de chiffres
  $('pin-title').textContent='Saisir le code parental';renderPin();focus();
}
// Fin d'une demande : la tour reprend la main, ou Cosmos referme comme il le fait dans les Réglages
function pinOut(){pinCb=null;if(pinT){$('cos-pin').hidden=true;S.zone='halo';}else O.cpin();}
openPinPad=function(){O.pad();pinCb=null;pinAt=Date.now();$('pin-title').textContent=H.on?'Nouveau code parental':'Code parental';$('pin-hint').textContent='';};
closePin=function(){if(pinCb)pinOut();else O.cpin();};
savePin=function(){
  // OK resté enfoncé : la touche se répète toute seule (après 0,4 à 0,7 s, puis plusieurs fois par seconde). Ces répétitions ne
  // valident rien : sinon l'appui qui ouvre le pavé brûlerait aussitôt les trois essais, ou créerait le code 0000. Le clavier les
  // signale (elles sont arrêtées plus haut) ; la télécommande du boîtier peut-être pas, d'où ces deux délais.
  const cb=pinCb,now=Date.now(),held=now-pinAt<700||now-pinOk<400,n=(pw()[0]||0)+1;
  pinOk=now;
  if(held)return;
  if(!cb){O.save();return xSet(false);}            // code créé ou changé : l'étage adulte se referme
  if(S.pinDigits.join('')===pin()){pwSet(0,0);pinOut();cb();}
  else if(n>2){pwSet(0,now+6e4);pinOut();cosToast('Code parental','3 essais ratés : nouvel essai dans 1 minute');}
  else{pinAt=now;pwSet(n,0);S.pinDigits.fill(0);S.pinPos=0;renderPin();focus();$('pin-hint').textContent='Code incorrect · essai '+n+' sur 3';}
};
// Modifier ou supprimer le code : il faut d'abord le connaître, sinon l'étage adulte s'ouvrirait en deux gestes
openParental=function(){if(H.on&&pin())ask(O.par);else O.par();};

// ── Branchement sur Cosmos ──────────────────────────────────────────────
onKey=function(t){
  if(!H.on)return O.key(t);
  H.act=Date.now();
  const ov=overlay();
  if(el.hidden||ov||_toastZone){                  // une vue ou une fenêtre de Cosmos est devant : c'est elle qui reçoit la touche
    if(ov&&S.zone==='halo')S.zone=ov;
    const z=S.zone;O.key(t);
    if(S.zone==='nav'){S.zone=z;focus();}         // la barre d'onglets de Nova n'existe pas dans HALO 2
    const p=S.panelItem;if(live(p)&&!$('panel').hidden)$('panel-btn-remove').hidden=true;   // une chaîne n'a pas de progression à oublier
    return;
  }
  S.zone='halo';
  if(!$('loading').hidden)return;
  if(t==='B'){const n=Date.now();if(n-(S._lastBack||0)<250)return;S._lastBack=n;}   // même anti-rebond du Retour que Cosmos
  safe(()=>key(t));
};
gotoSection=function(s){
  if(!H.on||s==='settings'||s==='vpn'||s==='voice')return O.go(s);
  // Accueil ou onglet (Retour depuis les réglages, la grille…) : HALO 2 revient là où il était ; la recherche de Cosmos = « Demander »
  safe(()=>{showOnlyView('home-view');S.sec='home';if(!overlay())S.zone='halo';if(s==='search')ask0();else if(SEC[s])enter(s);else refresh();});
};
showOnlyView=function(id){O.view(id);if(H.on){front(id==='home-view');if(el.hidden)stopPreview();}};
renderTabHome=function(){
  if(!H.on)return O.home();
  safe(()=>{refresh();if(!el.hidden&&!overlay())S.zone='halo';});
};
restoreNavPos=function(){if(!H.on)return O.rest();safe(restore);};
managePreview=function(){if(!H.on||el.hidden)return O.prev();try{preview();}catch(e){}};   // l'aperçu suit la chaîne de face, pas les rayons masqués de Cosmos
playMovie=function(it){return H.on&&live(it)?openItem(it):O.play(it);};   // bouton Lecture de la fiche d'une chaîne : choix de la qualité puis lecteur, comme Cosmos
tmdbEnrich=function(t){const p=S.panelItem;return H.on&&p&&p.title===t&&(live(p)||adult(p))?Promise.resolve(null):O.tmdb(t);};   // pas d'infos de film sur une chaîne, et aucun titre adulte envoyé au dehors
openPanel=function(it){
  if(H.on)stopPreview();
  O.panel(it);
  $('panel-btn-fav').hidden=!!(H.on&&it&&adult(it));   // un contenu adulte ne va jamais dans Ma liste
  const lv=H.on&&live(it);                        // HALO 2 retiré : la fiche redevient celle de Nova (ni mise en page de chaîne, ni programme)
  $('panel').classList.toggle('h2-live',lv);
  if(lv){$('panel-btn-play').textContent='▶ Lecture';$('panel-btn-remove').hidden=true;$('panel-backdrop').style.backgroundImage='none';}
  try{clearTimeout(H.dw);epg(lv?it:null,1);}catch(e){}   // le programme est un plus : son échec ne retire pas HALO 2
};
// « Lire » une série depuis les actions rapides : dès que ses épisodes sont arrivés, celui à voir démarre
buildPanel=function(d){
  O.build(d);
  const p=S.panelItem,a=H.auto;H.auto=null;
  if(H.on&&a&&p&&String(p.series_id)===String(a))try{playSeriesMain();}catch(e){}
};
// La fiche se referme, souvent au retour du lecteur : la progression a pu changer (cartes, étage « Poursuivre »)
closePanel=function(){const f=S._favChg;H.auto=null;O.close();if(H.on&&!f&&!el.hidden)safe(refresh);};   // favori changé : Cosmos redessine déjà (renderTabHome)
// Un favori se cherche dans SON type. Cosmos le retrouve par son seul numéro, or chaînes et séries ont des numéros en commun
// (une chaîne favorite ressortait en série) et une chaîne à plusieurs qualités n'en a pas : on la retrouve par l'une de ses qualités
// (c'est ainsi que l'interface Xstream range ses favoris).
resolveItem=function(f){
  if(!H.on)return O.res(f);
  const k=String(f&&(f.key||f.k)||''),p=k.split('||'),ty=p[0],id=p[1],
    m=ty==='live'?S.liveItems.find(x=>itemKey(x)===k)||id&&S.liveItems.find(x=>x.isGroup?x.variants.some(v=>String(v.stream_id)===id):String(x.stream_id)===id)
     :ty==='series'?S.allSeries.find(x=>String(x.series_id)===id)
     :ty==='vod'?S.allVod.find(x=>String(x.stream_id)===id):0;
  if(m)return policyFilter([m])[0]||null;
  if(m===0)return O.res(f);                        // clé sans type : Cosmos sait faire
  if(!f.item)return null;                          // ni dans le catalogue, ni copie gardée avec l'entrée : rien à montrer
  // Introuvable (chaîne d'un autre pays, catalogue partiel) : la copie gardée avec le favori, remise au format de Cosmos. Xstream
  // la range autrement (category_name, pas de isLive) : sans cela une chaîne ressortait en film et une catégorie adulte passait.
  const c=f.item||{},n=Object.assign({},c,{category:c.category||c.category_name||''});
  if(ty==='live'){n.isLive=true;n.stream_id=n.stream_id||id;}else if(ty==='series')n.series_id=n.series_id||id;else n.stream_id=n.stream_id||id;
  return O.res({item:n});
};
// Le catalogue complet passe par ici avant que Cosmos n'en retire les chaînes adultes : on les garde pour l'étage verrouillé
// (et on en garde une copie le temps de la séance : rechargée au retour du lecteur, la page démarre sur le cache, qui ne les a pas)
saveCache=function(v,s,l){H.raw=(l||[]).filter(adult);try{sessionStorage.setItem('pf_h2_raw',JSON.stringify(H.raw));}catch(e){}return O.cache(v,s,l);};
// Ce que la voix a compris (ou une recherche lancée par Cosmos) arrive dans « Demander », sur ses résultats
openSearchResults=function(t){
  if(!H.on)return O.sres(t);
  safe(()=>{shut();showOnlyView('home-view');S.sec='home';S.zone='halo';ask0(t);});
};
// Réglages, deux lignes de plus : les sons (le bouton du bas ne s'atteint qu'à la souris ou au doigt) et les effets, avec la cadence
// réellement mesurée sur cet appareil pendant les derniers mouvements
renderSettings=function(){
  O.rset();if(!H.on)return;
  let a=document.querySelector('.set-item[data-action="iface"]');
  const fx=lsGet('pf_h2_fx'),c=H.cad.slice().sort((x,y)=>x-y),
    add=(k,h)=>{const d=document.createElement('div');d.className='set-item';d.dataset.action=k;d.innerHTML=h;if(a){a.after(d);a=d;}else $('set-list').appendChild(d);};
  add('h2snd','🔊 Sons de SINGULARITY<div class="set-desc">'+(sndOn()?'Actifs · OK pour les couper':'Coupés · OK pour les remettre')+'</div>');
  add('h2fx','✨ Effets de SINGULARITY<div class="set-desc">'+(fx==='max'?'Maximum : ciel toujours animé':fx==='lite'?'Légers : ciel fixe'
    :'Automatique : ciel '+(sky.lite?'fixe, l’appareil ne suivait pas':'animé tant que l’appareil suit'))
    +(c.length?' · mesuré : '+c[c.length>>1]+' images par seconde (de '+c[0]+' à '+c[c.length-1]+')':'')+' · OK pour changer</div>');
};
activateSetting=function(i){
  const e=qAll('.set-item')[i],k=H.on&&e?e.dataset.action:'',m=lsGet('pf_h2_fx');
  if(k==='h2snd')sndFlip();
  else if(k==='h2fx'){try{localStorage.setItem('pf_h2_fx',m==='lite'?'max':m==='max'?'':'lite');localStorage.removeItem('pf_h2_slow');localStorage.removeItem('pf_h2_slow1');}catch(_){}H.cad=[];sky.mode();}
  else return O.aset(i);
  renderSettings();focus();snd('move');
};
// Lecteur : lancer une lecture et recevoir de ses nouvelles (toutes les 15 secondes) sont des signes de vie pour l'étage adulte.
// Une page restée cachée des heures, lecteur arrêté, n'en donne pas : au retour l'étage est refermé.
playItem=function(a,b){if(H.x)xSet(true);return O.item(a,b);};
// Petit message : le bouton « Installer » de la boîte ne sert qu'à une mise à jour en cours de proposition
cosToast=function(a,b){if(H.on&&!_toastZone)$('toast-btn-ok').classList.remove('foc');return O.toast(a,b);};
// Page visible (retour du lecteur sans rechargement, sortie de veille, dernière position envoyée par le lecteur) : l'étage adulte se
// referme s'il le faut, puis la tour se remet à jour (progression, étage « Poursuivre »)
const back=()=>{if(H.on&&!el.hidden&&!document.hidden)safe(()=>{idle();refresh();});};
window.onAndroidPlayerClosed=function(){const r=O.done&&O.done.apply(this,arguments);H.act=Date.now();if(H.x)xSet(true);back();return r;};

// ── Démarrage ───────────────────────────────────────────────────────────
try{
  $('app').appendChild(el);floors();
  // Image introuvable : d'abord l'adresse d'origine (taille non servie), puis la carte sans image
  el.addEventListener('error',e=>{
    const t=e.target,s=t.parentNode;
    if(t.tagName!=='IMG'||!s)return;
    if(t.dataset.f){const o=t.dataset.f;delete t.dataset.f;t.src=o;}
    else if(s.classList.contains('u-s')){s._bad=1;s.classList.add('noimg');}
    else{t.style.visibility='hidden';t.classList.add('noimg');}
  },true);
  el.addEventListener('click',e=>safe(()=>{
    if(tT<0){tT=0;return;}                        // doigt qui se lève après avoir ouvert les actions rapides : pas un clic
    if(_toastZone)return;                         // mise à jour obligatoire affichée : comme dans Cosmos, rien d'autre ne répond
    touch();
    const t=e.target,c=t.closest('[data-c]'),o=t.closest('.u-o[data-o]'),s=t.closest('.u-s'),a=t.closest('[data-a]');
    if(H.pie)return a?pieKey(a.dataset.a):pieClose();
    if(t.closest('#h2-back'))onKey('B');
    else if(t.closest('#h2-snd')){sndFlip();draw();snd('move');}
    else if(c)act(+c.dataset.c);
    else if(o)orbit(+o.dataset.o);
    else if(s&&s._it){const r=s.closest('.u-ring'),d=+s.dataset.d;if(r._o!==H.o)orbit(r._o);else if(d&&!s._it.kb)turn(d);else open(s._it);}   // une touche de « Demander » s'écrit d'un clic, où qu'elle soit sur l'anneau
  }));
  el.addEventListener('contextmenu',e=>{if(H.scr==='uni'&&!_toastZone&&e.target.closest('.u-s.front')){e.preventDefault();safe(()=>{touch();pieOpen();});}});   // souris : clic droit = actions rapides
  el.addEventListener('wheel',e=>{
    const n=Date.now();if(H.scr!=='uni'||H.pie||n-H.wh<140||_toastZone)return;
    H.wh=n;safe(()=>{touch();if(H.scr==='uni')turn((e.deltaY||e.deltaX)>0?1:-1);});
  },{passive:true});
  // Écran tactile : doigt maintenu 0,45 s sur la carte de face = actions rapides (iOS n'envoie pas de « menu contextuel »)
  let tT=0;
  const tEnd=()=>{if(tT>0){clearTimeout(tT);tT=0;}};
  el.addEventListener('pointerdown',e=>{
    tEnd();tT=0;
    if(e.pointerType==='mouse'||H.scr!=='uni'||H.pie||_toastZone||!e.target.closest('.u-s.front'))return;
    tT=setTimeout(()=>safe(()=>{touch();pieOpen();tT=H.pie||overlay()?-1:0;}),450);   // actions rapides ou fenêtre vocale ouvertes : le doigt qui se lève n'est pas un clic
  });
  el.addEventListener('pointerup',tEnd);el.addEventListener('pointercancel',tEnd);
  // Pavé du code à la souris ou au doigt : haut d'une case = +1, bas = −1, « Valider », un clic à côté = annuler
  const ok=document.createElement('div');ok.id='h2-pin-ok';ok.textContent='Valider';$('pin-hint').after(ok);
  $('cos-pin').addEventListener('click',e=>{
    if(!H.on||!e.detail)return;
    const c=e.target.closest('.pin-cell'),r=c&&c.getBoundingClientRect();
    if(c){S.pinPos=+c.dataset.pc;onKey(e.clientY<r.top+r.height/2?'U':'D');}
    else if(e.target===ok)onKey('E');
    else if(!e.target.closest('.cp-box'))onKey('B');
  });
  // Tout geste repousse la fermeture automatique de l'étage adulte
  ['keydown','pointerdown'].forEach(n=>document.addEventListener(n,()=>{H.act=Date.now();},true));
  document.addEventListener('visibilitychange',back);
  $('nav-logo').addEventListener('click',()=>{if(H.on&&!el.hidden&&!overlay()&&H.scr!=='home')safe(goHome);});
  document.documentElement.classList.add('halo2-on');
  H.on=true;
  _navRestored=true;                             // la reprise de position de Cosmos viserait ses rayons, masqués ici : HALO 2 a la sienne (restore)
  front($('home-view').classList.contains('view-active'));
  if(!el.hidden){S.sec='home';if(!overlay())S.zone='halo';}
  refresh();tick();setInterval(()=>H.on&&safe(tick),3000);
  setInterval(()=>H.on&&safe(sync),400);         // catalogue complet arrivé en fond : la tour se remet à jour aussitôt (une simple comparaison le reste du temps)
  if(S.allItems.length)setTimeout(restoreNavPos,60);       // catalogue déjà là avant ce script
}catch(e){H.on=true;off(e);}                     // démarrage raté : même repli qu'une panne, Cosmos reprend une zone qu'il connaît
})();
