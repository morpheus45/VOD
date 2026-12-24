/* ═══════════════════════════════════════════════════════════════════════
   PIPSILY — thème HALO : boussole + anneaux 3D
   Ajouté à la fin de halo.html par scripts/build-nova.js, APRÈS le script de
   Cosmos. HALO en réutilise l'état (S), les catalogues, les fiches, la
   recherche, les réglages et le lecteur ; il ne remplace que l'accueil et les
   rayons, par le calque #halo.
   Règle : tant que #halo est à l'écran et qu'aucune fenêtre de Cosmos n'est
   ouverte, les touches vont à HALO (S.zone='halo') ; sinon Cosmos travaille
   comme dans Nova. En cas de panne, HALO se retire (off) et la page redevient
   Nova : l'appareil n'est jamais bloqué.
   ═══════════════════════════════════════════════════════════════════════ */
(function(){
'use strict';
// Fonctions de Cosmos enveloppées plus bas (les originales restent appelables ici)
const O={key:onKey,go:gotoSection,view:showOnlyView,home:renderTabHome,movies:renderTabMovies,shows:renderTabShows,
  live:renderTabLive,item:openItem,play:playMovie,tmdb:tmdbEnrich,rest:restoreNavPos,panel:openPanel,close:closePanel,res:resolveItem};
const H={on:false,scr:'home',aim:4,na:0,sec:'',rows:[],o:0,p:0,r:0,mem:{},sub:{},src:null,want:null,rest:0,wh:0};
// Boussole = grille 3×3 (case = ligne×3 + colonne) : portails en croix, « Demander » au centre, le reste aux coins
const SEC={live:'TV en direct',movies:'Films',shows:'Séries',list:'Ma liste',apps:'Applications'};
const CELL={1:'live',3:'movies',5:'shows',7:'list',6:'apps'};
const POS={1:[515,132],3:[190,324],5:[840,324],7:[515,516],0:[240,154],2:[890,154],6:[240,538]};
const ICON={1:'M3 7h18v12H3zM8 3l4 4 4-4',3:'M4 4h16v16H4zM4 9h16M4 15h16M9 4v16M15 4v16',5:'M4 6h16M4 12h16M4 18h10',
  7:'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z'};
const ANG={1:0,2:45,5:90,8:135,7:180,6:225,3:270,0:315};
// Fenêtres de Cosmos, de la plus haute à la plus basse, et la zone de touches de chacune
const OV={'voice-overlay':'voice','cos-pin':'pin','cos-info':'cos-info','cos-picker':'cos-picker','qual-picker':'qual-picker','resume-modal':'resume','panel':'panel-acts'};
const A=360/14;                                   // 14 emplacements sur l'anneau

const live=i=>!!(i&&(i.isLive||i.isGroup));
const src=i=>i.image||i.stream_icon||i.cover||i.poster||i.logo||'';
const items=()=>(H.rows[H.o]||{items:[]}).items;
const nf=n=>Number(n).toLocaleString('fr-FR');
function overlay(){for(const id in OV)if(!$(id).hidden)return OV[id];return '';}
function safe(f){try{return f();}catch(e){off(e);}}
// Panne : HALO se retire, l'interface de Nova reprend la main.
function off(e){
  if(!H.on)return;H.on=false;
  try{console.error('[HALO]',e);}catch(_){}
  document.documentElement.classList.remove('halo-on');el.hidden=true;
  // Tout ce qui devait « revenir à HALO » est refermé, et Cosmos repart d'une zone qu'il connaît
  for(const id in OV)$(id).hidden=true;
  S.panelRet=S.voiceRet=S.qualRet=S.resumeRet=S.pickerRet=S.gridRet=null;S.zone='hero';
  try{O.go('home');cosToast('HALO indisponible','Affichage classique en attendant');}catch(_){}
}
function anim(e,c){e.classList.remove('h-in','h-out','h-up','h-dn');void e.offsetWidth;e.classList.add(c);}
// Étoiles semées une fois pour toutes (toujours les mêmes) : image de fond d'une couche du ciel
function sky(n,h,ws,r,seed){
  const rnd=()=>(seed=seed*16807%2147483647)/2147483647,C=['#CFE9FF','#8FB8D8','#FFFFFF','#6F8FB0','#9FC3E0'],g=[],z=[];
  for(let k=0;k<n;k++){
    const w=ws[k%3],s=r*(.7+rnd()*.6);
    g.push('radial-gradient(circle at '+Math.round(rnd()*w)+'px '+Math.round(rnd()*h)+'px,'+C[k%5]+' 0 '+s.toFixed(1)+'px,rgba(207,233,255,0) '+(s+.7).toFixed(1)+'px)');
    z.push(w+'px '+h+'px');
  }
  return 'background-image:'+g.join(',')+';background-size:'+z.join(',');
}

// ── Calque ──────────────────────────────────────────────────────────────
const el=document.createElement('div');el.id='halo';el.hidden=true;
el.innerHTML='<div class="h-sky"><i style="'+sky(15,620,[530,710,890],.9,11)+'"></i><i style="'+sky(6,500,[610,830,970],1.3,29)+'"></i></div>'
  +'<div id="h-top"><span id="h-crumb"></span><span id="h-clock"></span></div>'
  +'<div id="h-home"><i class="h-c" style="--s:1500px"></i><i class="h-c" style="--s:980px"></i><i class="h-c d" style="--s:560px"></i>'
  +'<i class="h-pulse"></i><i id="h-needle"><b></b></i>'
  +'<div class="h-orb" data-c="4"><svg width="26" height="26" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/></svg><b>Demander</b><small>Recherche · Voix</small></div>'
  +[1,3,5,7].map(c=>'<div class="h-p" data-c="'+c+'" style="left:'+POS[c][0]+'px;top:'+POS[c][1]+'px"><svg width="30" height="30" viewBox="0 0 24 24"><path d="'+ICON[c]+'"/></svg><span><b>'+SEC[CELL[c]]+'</b><small></small></span></div>').join('')
  +[[0,'VPN'],[2,'⚙ Réglages'],[6,'▦ Applications']].map(c=>'<div class="h-k" data-c="'+c[0]+'" style="left:'+POS[c[0]][0]+'px;top:'+POS[c[0]][1]+'px">'+c[1]+'</div>').join('')
  +'</div><div id="h-ring" hidden><div id="h-orbs"></div><i class="h-glow"></i>'
  +'<div id="h-stage"><div class="h-tilt"><div id="h-rotor"><i class="h-fl"></i>'+'<div class="h-s"></div>'.repeat(14)+'</div></div></div>'
  +'<div id="h-info"><div id="h-tag"></div><div id="h-tt"></div><div id="h-sub"></div><div id="h-plot"></div></div></div>'
  +'<div id="h-bar"><div id="h-back">Retour</div><span id="h-hint"></span></div>';
const q=s=>el.querySelector(s),home=q('#h-home'),ring=q('#h-ring'),rotor=q('#h-rotor'),slots=[...el.querySelectorAll('.h-s')];

// ── Données : les rayons de Cosmos deviennent les orbites ───────────────
function rowsFor(sec){
  if(sec==='apps')return S.appItems.length?[{title:'Applications',items:S.appItems}]:[];
  if(sec==='list'){
    const f=getFavs().map(resolveItem).filter(i=>i&&isClean(i));
    return [['Poursuivre',inProgressItems()],['Mes favoris',f.filter(i=>!live(i))],['Chaînes favorites',f.filter(live)]]
      .filter(r=>r[1].length).map(r=>({title:r[0],items:r[1]}));
  }
  // Films, séries, TV : exactement les rayons de Cosmos (mêmes filtres, même ordre), calculés sans rien dessiner
  const keep=[renderRows,setHero,focus],z=S.zone;
  renderRows=setHero=focus=function(){};
  try{O[sec]();}finally{[renderRows,setHero,focus]=keep;S.zone=z;}
  return S.rows.filter(r=>r.items&&r.items.length);
}
function counts(){
  const f=(n,w)=>n?nf(n)+' '+w+(n>1?'s':''):'',
    c=memo('halo',S.allItems,()=>[S.allVod.filter(isClean).length,S.allSeries.filter(isClean).length]);   // une fois par catalogue
  H.sub={1:f(liveVisible().length,'chaîne'),3:f(c[0],'film'),5:f(c[1],'série'),7:f(new Set(rowsFor('list').flatMap(r=>r.items)).size,'titre')};
}
// Une position se retient par le titre de l'orbite et l'identité du titre : les rangs bougent dès que le catalogue ou les favoris changent
const ikey=x=>x.seeAll?'*':x.isApp?'app:'+x.pkg:itemKey(x);
function here(){const it=items()[H.p];return {t:(H.rows[H.o]||{}).title,k:it?ikey(it):'',o:H.o,p:H.p};}
function seek(a){
  a=a||{};
  let o=H.rows.findIndex(r=>r.title===a.t);if(o<0)o=a.o|0;
  H.o=Math.max(0,Math.min(o,H.rows.length-1));
  let p=a.k?items().findIndex(x=>ikey(x)===a.k):-1;if(p<0)p=a.p|0;
  H.p=Math.max(0,Math.min(p,items().length-1));
}
// Les données ont pu changer (catalogue, favoris, progression, pays des chaînes) : on recalcule en restant sur la même orbite et le même titre
function refresh(){
  H.src=S.allItems;
  if(H.scr==='ring'){const a=H.want||here();H.rows=rowsFor(H.sec);seek(a);}else counts();
  draw();
}
// Cosmos remplace parfois le catalogue sans rien redessiner (démarrage sur le cache partiel, puis catalogue complet en fond)
function sync(){if(S.allItems!==H.src)refresh();}

// ── Dessin ──────────────────────────────────────────────────────────────
const cellOn=n=>n===0?!!(window.AndroidBridge&&AndroidBridge.openVpn):n===6?!!(S.appItems.length&&storeGet('pf_show_apps',true)):n!==8;
function draw(){
  home.hidden=H.scr!=='home';ring.hidden=!home.hidden;q('#h-back').hidden=!home.hidden;
  if(home.hidden)drawRing();else drawHome();
}
function drawHome(){
  if(!cellOn(H.aim))H.aim=4;
  qAll('#h-home [data-c]').forEach(e=>{const c=+e.dataset.c;e.hidden=!cellOn(c);e.classList.toggle('on',c===H.aim);
    if(CELL[c]&&c!==6)e.querySelector('small').textContent=H.sub[c]||'';});
  if(H.aim!==4)H.na+=((ANG[H.aim]-H.na)%360+540)%360-180;      // l'aiguille prend le plus court chemin
  const nd=q('#h-needle');nd.style.transform='rotate('+H.na+'deg)';nd.style.opacity=H.aim===4?0:1;
  q('#h-crumb').textContent='/ Accueil';
  q('#h-hint').textContent='Flèches = viser · Même flèche ou OK = plonger · OK au centre = demander';
}
const pct=x=>x&&!x.seeAll&&!x.isApp&&!live(x)?progPct(x):0;      // part déjà vue d'un film ou d'une série
function card(x,pc){
  if(x.seeAll)return '<span class="h-all"><b>→</b>Voir tout<small>'+(x.count?nf(x.count)+' titres':'tout afficher')+'</small></span><i class="h-sh"></i>';
  const u=src(x);
  return (u?'<img src="'+esc(u)+'" alt="" decoding="async">':'')+'<span class="h-n">'+esc(x.title||'')+'</span>'
    +(x.quality&&!live(x)?'<b class="h-q'+(/4k|uhd/i.test(x.quality)?' k4':'')+'">'+esc(x.quality)+'</b>':'')
    +(pc>2?'<i class="h-pg"><i style="width:'+Math.min(pc,100)+'%"></i></i>':'')+'<i class="h-sh"></i>';
}
function drawRing(){
  const row=H.rows[H.o],L=items(),n=L.length,wrap=n>=8,it=L[H.p],N=H.rows.length,a=Math.max(0,Math.min(H.o-3,N-8));
  // Orbites : fenêtre de 8 autour de l'orbite active
  q('#h-orbs').innerHTML=!N?'':'<small>Orbites · haut / bas'+(N>8?' · '+pad2(H.o+1)+' / '+pad2(N):'')+'</small>'
    +H.rows.slice(a,a+8).map((r,i)=>'<div class="h-o'+(a+i===H.o?' on':'')+'" data-o="'+(a+i)+'">'+esc(r.title)+'</div>').join('')
    +(N>a+8?'<small>▼ '+(N-a-8)+' de plus</small>':'');
  // Anneau : l'emplacement k est à l'écart d du centre ; seuls les 7 de face portent un titre (fenêtre sur la liste)
  rotor.style.transform='rotateY('+(-H.r*A)+'deg)';
  slots.forEach((s,k)=>{
    const d=((k-H.r)%14+21)%14-7,ad=Math.abs(d),x=ad<4&&n?L[wrap?((H.p+d)%n+n)%n:H.p+d]||null:null,pc=pct(x);
    // Une carte n'est redessinée que si son titre ou sa progression a changé (retour de lecture)
    if(s._it!==x||s._pc!==pc){s._it=x;s._pc=pc;s._bad=0;s.innerHTML=x?card(x,pc):'';s.dataset.i=x?String(x.title||'?').trim().charAt(0).toUpperCase():'';}
    let c='h-s'+(d?'':' front');
    if(ad>3)c+=' far';else if(!x)c+=' off';else if(!x.seeAll)c+=(x.isApp?' app':live(x)?' live':'')+(s._bad||!src(x)?' noimg':'');
    s.className=c;s.dataset.d=d;
    s.style.transform='rotateY('+k*A+'deg) translateZ('+(d?500:556)+'px) rotateY('+(-16*Math.sin(d*A*Math.PI/180)).toFixed(1)+'deg)';
    s.style.setProperty('--sh',[0,.1,.34,.6][ad]||0);
  });
  // Titre de face
  const lv=live(it),tag=q('#h-tag'),pc=pct(it);
  tag.className=lv?'lv':'';
  tag.innerHTML=(lv?'<span class="h-eq"><i></i><i></i><i></i></span>':'')+'<span>'+esc(row?row.title:SEC[H.sec])+(n?' · '+pad2(H.p+1)+' / '+pad2(n):'')+'</span>';
  q('#h-tt').textContent=it?(it.seeAll?'Voir tout':it.title||''):H.sec==='list'?'Ta liste est vide':'Rien ici pour l’instant';
  q('#h-sub').textContent=!it?(H.sec==='list'?'Ouvre un film, une série ou une chaîne, puis choisis « Favoris » : il apparaîtra ici.':'Le catalogue se charge, ou ce rayon est vide.')
    :it.seeAll?[it.catLabel,it.count?nf(it.count)+' titres':''].filter(Boolean).join(' · ')
    :it.isApp?'Application'
    :lv?['En direct',it.isGroup?it.variants.length+' qualités':''].filter(Boolean).join(' · ')
    :[prettyCat(it),it.quality,pc>2?pc+' % vu':''].filter(Boolean).join(' · ');
  q('#h-plot').textContent=it&&!lv&&!it.seeAll&&!it.isApp?it.plot||'':'';
  q('#h-crumb').textContent='/ Accueil / '+SEC[H.sec];
  q('#h-hint').textContent='Gauche / droite = tourner · Haut / bas = orbite · OK = ouvrir';
  // Position gardée : par univers pendant la séance, et sur l'appareil pour la retrouver si la page est rechargée au retour du lecteur
  if(H.want)return;                               // position restaurée, pas encore confirmée par le catalogue complet
  H.mem[H.sec]=here();
  try{localStorage.setItem('pf_halo_nav',JSON.stringify(Object.assign({s:H.sec,ts:Date.now()},H.mem[H.sec])));}catch(e){}
}

// ── Navigation ──────────────────────────────────────────────────────────
function enter(sec,pos){
  H.sec=sec;H.rows=rowsFor(sec);seek(pos||H.mem[sec]);
  H.scr='ring';draw();anim(ring,'h-in');
}
function goHome(){H.scr='home';try{localStorage.removeItem('pf_halo_nav');}catch(e){}counts();draw();anim(home,'h-out');}
function turn(dx){
  const n=items().length;let p=H.p+dx;
  if(n>=8)p=(p%n+n)%n;else if(p<0||p>=n)return;
  H.p=p;H.r+=dx;drawRing();
}
function orbit(o){
  if(o<0||o>=H.rows.length||o===H.o)return;
  const c=o>H.o?'h-dn':'h-up';H.o=o;H.p=0;drawRing();anim(q('#h-stage'),c);
}
function act(n){
  H.aim=n;
  if(CELL[n])return enter(CELL[n]);
  drawHome();
  if(n===4)gotoSection('search');else if(n===2)gotoSection('settings');else if(n===0)ouvrirVpn();
}
// Avant tout geste de l'utilisateur : se remettre à jour, puis considérer que la position est désormais la sienne
function touch(){sync();H.want=null;}
function key(t){
  touch();
  if(H.scr==='ring'){
    if(t==='L'||t==='R')turn(t==='R'?1:-1);
    else if(t==='U'||t==='D')orbit(H.o+(t==='D'?1:-1));
    else if(t==='E'){const it=items()[H.p];if(it)openItem(it);}
    else if(t==='B')goHome();
    return;
  }
  if(t==='E')return act(H.aim);
  if(t==='B'){H.aim=4;return drawHome();}
  const x=H.aim%3+(t==='R')-(t==='L'),y=(H.aim/3|0)+(t==='D')-(t==='U');
  if(x<0||x>2||y<0||y>2){if(H.aim%2)act(H.aim);return;}        // pousser un portail vers l'extérieur = y plonger
  const n=y*3+x;H.aim=cellOn(n)?n:{U:1,L:3,R:5,D:7}[t];drawHome();   // coin vide : on vise le portail de la flèche
}
// Page rechargée au retour du lecteur (Freebox, TV) : on revient sur l'anneau quitté il y a moins d'une heure
function restore(){
  if(H.rest)return;H.rest=1;
  let p=null;try{p=JSON.parse(localStorage.getItem('pf_halo_nav')||'null');}catch(e){}
  if(p&&SEC[p.s]&&Date.now()-(p.ts||0)<3600000&&H.scr==='home'&&!el.hidden&&!overlay()){H.want=p;enter(p.s,p);}
}
function tick(){
  sync();
  const d=new Date(),v=$('nav-vpn'),k=q('.h-k[data-c="0"]');
  q('#h-clock').textContent=pad2(d.getHours())+':'+pad2(d.getMinutes());
  k.textContent=v.textContent+' VPN';k.classList.toggle('vpn',v.classList.contains('vpn-on'));
}

// ── Programme TV d'une chaîne : demandé au fournisseur, jamais inventé ──
// Réponse documentée de l'API Xtream (action get_short_epg) :
//   { epg_listings:[{ title (base64), start_timestamp, stop_timestamp (secondes Unix) }] }
// Rien de reçu, ou rien d'exploitable : le bloc reste masqué.
const E={c:{},n:0,tok:0,L:[],t:0};
const bytes=b=>Uint8Array.from(atob(b),c=>c.charCodeAt(0));
const B64=/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
// Titres des émissions : du base64 d'après la documentation, lu en UTF-8 et, à défaut, dans l'ancien codage occidental.
// Si un seul titre de la réponse n'a pas la forme du base64, ce fournisseur envoie du texte clair : tous sont gardés tels quels.
function titles(g){
  const T=g.map(e=>String(e&&e.title||'').replace(/[\r\n]/g,'').trim()),b64=T.every(t=>B64.test(t));
  return T.map(t=>{
    if(b64){const o=bytes(t);try{t=new TextDecoder('utf-8',{fatal:true}).decode(o);}catch(e){t=new TextDecoder('windows-1252').decode(o);}}
    return t.replace(/[\u0000-\u001f\u007f-\u009f]+/g,' ').trim();
  });
}
function getJson(url){
  return new Promise(res=>{
    const B=window.AndroidBridge;
    if(B&&B.fetchUrlAsync){                       // appli Android : requête native (ni CORS, ni contenu mixte)
      const cb='_haloGuide'+(++E.n),end=v=>{clearTimeout(to);delete window[cb];res(v);},to=setTimeout(()=>end(null),12000);
      window[cb]=(b64,ok)=>{let j=null;try{if(ok&&b64)j=JSON.parse(new TextDecoder().decode(bytes(b64)));}catch(e){}end(j);};
      try{B.fetchUrlAsync(url,cb);}catch(e){end(null);}
    }else fetch(window.PF_XT&&PF_XT.relay?PF_XT.relay(url):url).then(r=>r.ok?r.json():null).then(res,()=>res(null));   // navigateur : par le relais HTTPS s'il est configuré
  });
}
function guide(id){
  const c=E.c[id],now=Date.now();
  if(c&&now-c.ts<300000)return Promise.resolve(c.L);          // même chaîne rouverte : pas de nouvelle requête avant 5 min
  return getJson(API+'?username='+encodeURIComponent(U)+'&password='+encodeURIComponent(P)+'&action=get_short_epg&stream_id='+encodeURIComponent(id)+'&limit=6').then(j=>{
    const g=j&&j.epg_listings,A=Array.isArray(g)?g:g&&typeof g==='object'?Object.values(g):[],T=titles(A),
      L=A.map((e,i)=>({t:T[i],a:Number(e&&e.start_timestamp)*1000,b:Number(e&&e.stop_timestamp)*1000}))
      .filter(e=>e.t&&e.a>0&&e.b>e.a&&e.b-e.a<=864e5&&e.b>now).sort((x,y)=>x.a-y.a);
    if(j)E.c[id]={ts:now,L};
    return L;
  });
}
function epgDraw(){
  const box=$('h-epg'),now=Date.now(),c=E.L.find(e=>e.a<=now&&e.b>now),nx=E.L.filter(e=>e.a>now).slice(0,4),
    hm=t=>{const d=new Date(t);return pad2(d.getHours())+':'+pad2(d.getMinutes());},mn=ms=>Math.max(1,Math.round(ms/60000));
  box.innerHTML=(c?'<div class="e-now"><div class="e-k"><b>EN CE MOMENT</b><span>'+hm(c.a)+' – '+hm(c.b)+'</span></div><div class="e-t">'+esc(c.t)+'</div>'
      +'<div class="e-l"><i><i style="width:'+Math.round((now-c.a)/(c.b-c.a)*100)+'%"></i></i><span>ENCORE '+mn(c.b-now)+' MIN</span></div></div>':'')
    +(nx.length?'<div class="e-k">À SUIVRE</div>'+nx.map(e=>'<div class="e-r"><b>'+hm(e.a)+'</b><span>'+esc(e.t)+'</span><small>'+mn(e.b-e.a)+' MIN</small></div>').join(''):'');
  box.hidden=!c&&!nx.length;
}
// Affiche le programme de la chaîne `it` sous les boutons de sa fiche (null = film ou série : bloc masqué).
function epg(it,keep){
  let box=$('h-epg');
  if(!box){box=document.createElement('div');box.id='h-epg';box.hidden=true;document.querySelector('#panel .panel-acts').after(box);}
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
    epgDraw();                                     // masque le bloc s'il ne reste rien à l'antenne ni à venir
    if(!E.L.length)return;
    // La barre avance, les émissions terminées sortent ; quand il n'en reste presque plus on redemande la suite.
    // Si cette demande échoue, ce qui est encore à l'antenne reste affiché et on réessaie au prochain passage.
    E.t=setInterval(()=>{
      if(tok!==E.tok||$('panel').hidden)return clearInterval(E.t);
      epgDraw();
      if(E.L.filter(e=>e.b>Date.now()).length<2)epg(it,1);
    },30000);
  })().catch(()=>{});
}

// ── Branchement sur Cosmos ──────────────────────────────────────────────
onKey=function(t){
  if(!H.on)return O.key(t);
  const ov=overlay();
  if(el.hidden||ov||_toastZone){                  // une vue ou une fenêtre de Cosmos est devant : c'est elle qui reçoit la touche
    if(ov&&S.zone==='halo')S.zone=ov;
    const z=S.zone;O.key(t);
    if(S.zone==='nav'){S.zone=z;focus();}         // la barre d'onglets de Nova n'existe pas dans HALO
    const p=S.panelItem;if(live(p)&&!$('panel').hidden)$('panel-btn-remove').hidden=true;   // une chaîne n'a pas de progression à oublier
    return;
  }
  S.zone='halo';
  if(!$('loading').hidden)return;
  if(t==='B'){const n=Date.now();if(n-(S._lastBack||0)<250)return;S._lastBack=n;}   // même anti-rebond du Retour que Cosmos
  safe(()=>key(t));
};
gotoSection=function(s){
  if(!H.on||s==='search'||s==='settings'||s==='vpn'||s==='voice')return O.go(s);
  // Accueil ou onglet (Retour depuis la recherche, les réglages, la grille…) : HALO revient là où il était
  safe(()=>{showOnlyView('home-view');S.sec='home';if(!overlay())S.zone='halo';if(SEC[s])enter(s);else refresh();});
};
showOnlyView=function(id){O.view(id);if(H.on)el.hidden=id!=='home-view';};
renderTabHome=function(){
  if(!H.on)return O.home();
  safe(()=>{refresh();if(!el.hidden&&!overlay())S.zone='halo';});
};
restoreNavPos=function(){if(!H.on)return O.rest();safe(restore);};
// Dans HALO une chaîne a sa fiche (Lecture, Favoris, programme) au lieu de se lancer directement
openItem=function(it){
  if(H.on&&live(it)){stopPreview();return openPanel(it);}
  return O.item(it);
};
playMovie=function(it){return H.on&&live(it)?O.item(it):O.play(it);};    // bouton Lecture d'une chaîne : choix de la qualité puis lecteur, comme Cosmos
tmdbEnrich=function(t){const p=S.panelItem;return H.on&&live(p)&&p.title===t?Promise.resolve(null):O.tmdb(t);};   // pas d'infos de film sur une chaîne
openPanel=function(it){
  O.panel(it);
  const lv=H.on&&live(it);                        // HALO retiré : la fiche redevient celle de Nova (ni mise en page de chaîne, ni programme)
  $('panel').classList.toggle('h-live',lv);
  if(lv){$('panel-btn-play').textContent='▶ Lecture';$('panel-btn-remove').hidden=true;$('panel-backdrop').style.backgroundImage='none';}
  try{epg(lv?it:null);}catch(e){}                 // le programme est un plus : son échec ne retire pas HALO
};
// La fiche se referme, souvent au retour du lecteur : la progression a pu changer (cartes, orbite « Poursuivre »)
closePanel=function(){const f=S._favChg;O.close();if(H.on&&!f&&!el.hidden)safe(refresh);};   // favori changé : Cosmos redessine déjà (renderTabHome)
// Un favori se cherche dans SON type. Cosmos le retrouve par son seul numéro, or chaînes et séries ont des numéros en commun
// (une chaîne favorite ressortait en série) et une chaîne à plusieurs qualités n'en a pas (elle restait figée sur sa copie).
// Introuvable dans le catalogue : la copie gardée avec le favori, comme le fait Cosmos.
resolveItem=function(f){
  if(!H.on)return O.res(f);
  const k=String(f&&(f.key||f.k)||''),p=k.split('||'),id=p[1],
    m=p[0]==='live'?S.liveItems.find(x=>itemKey(x)===k)||id&&S.liveItems.find(x=>String(x.stream_id)===id)
     :p[0]==='series'?S.allSeries.find(x=>String(x.series_id)===id)
     :p[0]==='vod'?S.allVod.find(x=>String(x.stream_id)===id):0;
  return m?policyFilter([m])[0]||null:O.res(m===0?f:{item:f.item});
};

// ── Démarrage ───────────────────────────────────────────────────────────
try{
  $('app').appendChild(el);
  rotor.addEventListener('error',e=>{const s=e.target.parentNode;if(e.target.tagName==='IMG'&&s){s._bad=1;s.classList.add('noimg');}},true);
  el.addEventListener('click',e=>safe(()=>{
    if(_toastZone)return;                         // mise à jour obligatoire affichée : comme dans Cosmos, rien d'autre ne répond
    touch();
    const t=e.target,c=t.closest('[data-c]'),o=t.closest('[data-o]'),s=t.closest('.h-s');
    if(t.closest('#h-back'))onKey('B');
    else if(c)act(+c.dataset.c);
    else if(o)orbit(+o.dataset.o);
    else if(s&&s._it){const d=+s.dataset.d;if(d)turn(d);else openItem(s._it);}
  }));
  el.addEventListener('wheel',e=>{
    const n=Date.now();if(H.scr!=='ring'||n-H.wh<140||_toastZone)return;
    H.wh=n;safe(()=>{touch();turn((e.deltaY||e.deltaX)>0?1:-1);});
  },{passive:true});
  $('nav-logo').addEventListener('click',()=>{if(H.on&&!el.hidden&&!overlay()&&H.scr!=='home')safe(goHome);});
  document.documentElement.classList.add('halo-on');
  H.on=true;
  _navRestored=true;                             // la reprise de position de Cosmos viserait ses rayons, masqués ici : HALO a la sienne (restore)
  el.hidden=!$('home-view').classList.contains('view-active');
  if(!el.hidden){S.sec='home';if(!overlay())S.zone='halo';}
  refresh();tick();setInterval(()=>H.on&&safe(tick),3000);
  if(S.allItems.length)setTimeout(restoreNavPos,60);       // catalogue déjà là avant ce script
}catch(e){H.on=true;off(e);}                     // démarrage raté : même repli qu'une panne, Cosmos reprend une zone qu'il connaît
})();
