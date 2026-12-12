(function(){
'use strict';
var ZH=KARDS_DATA.zh,ENG=KARDS(KARDS_DATA);
var AUD=window.KardsAudio;
var G={
  st:null,
  sel:null, // {type:'hand',idx} | {type:'unit',uid} | {type:'deployTarget',idx,slot}
  busy:false,
  mode:'single', // 'single' | 'lan'
  mySide:0,
  myNation:'Germany',
  difficulty:'normal',
  drag:null,
  arrowOrigin:null,
  lan:{
    available:false,
    baseUrl:'',
    code:null,
    token:null,
    es:null,
    aliveEs:null,
    pollTimer:null,
    online:[false,false]
  }
};

function ME(){return G.mySide;}
function OPP(){return 1-G.mySide;}
var $=function(id){return document.getElementById(id);};
function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function zhN(n){return (ZH.cards&&ZH.cards[n])||n;}
var TYPZH=ZH.type||{},FTZH=ZH.faction||{},KWZH=ZH.kw||{};

var FACTIONS=[
  {id:'Germany',zh:'德国',en:'Germany',emblem:'✠',color:'#7d8890',desc:'闪击装甲 · 精准指令压制'},
  {id:'Soviet Union',zh:'苏联',en:'Soviet Union',emblem:'★',color:'#b83e2f',desc:'钢铁洪流 · 消耗反攻'},
  {id:'Britain',zh:'英国',en:'Britain',emblem:'◎',color:'#a68f56',desc:'皇家守护 · 防空与资源掌控'},
  {id:'USA',zh:'美国',en:'USA',emblem:'✪',color:'#5a8465',desc:'空中霸权 · 强力战略轰炸'},
  {id:'Japan',zh:'日本',en:'Japan',emblem:'☀',color:'#a8473a',desc:'极速突击 · 凌厉终结'}
];
var FCOLOR={};
FACTIONS.forEach(function(f){FCOLOR[f.id]=f.color;});
FCOLOR['France']='#5578a8';FCOLOR['Italy']='#5c8763';FCOLOR['Poland']='#b05555';

var TYPE_ICON={
  Infantry:'🪖',Tank:'🛡️',Artillery:'🎯',Fighter:'✈️',Bomber:'💣',
  Order:'📜',Countermeasure:'⚡',Countermeasures:'⚡'
};

function imgURL(n){
  var c=ENG.cardOf({card:n});
  if(c&&c.img){if(c.img.local)return c.img.local;if(c.img.url)return c.img.url;}
  return '';
}
function kwList(c){var r=[];if(c&&c.kws){for(var k in c.kws)if(c.kws[k])r.push(k);}return r;}

function tipHTML(name,unitObj){
  var c=ENG.cardOf({card:name});if(!c)return'';
  var img=imgURL(name);
  var h=(img?'<div class="timg" style="background-image:url(\''+img+'\')"></div>':'');
  h+='<div class="tname">'+esc(zhN(name))+' <span style="color:#8a8672;font-weight:400;font-size:11px">'+esc(name)+'</span></div>';
  var stats=ENG.isUnitCard(c)?(' · 攻'+(unitObj?ENG.effAtk(G.st,unitObj):c.atk)+'/防'+(unitObj?(unitObj.hp+'/'+unitObj.maxHp):c.hp)):'';
  var opVal=unitObj?ENG.effOp(G.st,unitObj):c.op;
  h+='<div class="tmeta">'+(TYPE_ICON[c.type]||'')+' '+esc(FTZH[c.faction]||c.faction)+' · '+esc(TYPZH[c.type]||c.type)+' · 费'+c.cost+' · 行动'+opVal+stats+'</div>';
  var kws=unitObj?Object.keys(unitObj.kw).filter(function(k){return unitObj.kw[k];}):kwList(c);
  if(kws.length){
    h+='<div>'+kws.map(function(k){
      var z=KWZH[k]||{};
      var extra=(k==='HeavyArmor'&&unitObj&&unitObj.kw.HeavyArmor>1)?(' '+unitObj.kw.HeavyArmor):'';
      return '<span class="tkw">'+esc((z.n||k)+extra)+(z.d?'：'+esc(z.d):'')+'</span>';
    }).join('')+'</div>';
  }
  if(!ENG.supported(c))h+='<div class="tsp">此指令尚未实现，仅供图鉴查看。</div>';
  if(c.sp)h+='<div class="tsp">'+esc(c.sp)+'</div>';
  return h;
}

var IS_TOUCH=window.matchMedia&&window.matchMedia('(hover: none)').matches;

function artImgHTML(img){
  if(!img)return '';
  return '<img src="'+img+'" alt="" draggable="false" onload="if(this.naturalHeight>this.naturalWidth*1.15)this.classList.add(\'scan-crop\')">';
}

function bindTip(el,name,unitObj){
  if(IS_TOUCH)return;
  el.addEventListener('mouseenter',function(){if(AUD)AUD.sfxHover();});
  el.addEventListener('mousemove',function(e){
    var t=$('tooltip');
    t.innerHTML=tipHTML(name,unitObj);
    t.hidden=false;
    var r=t.getBoundingClientRect();
    var lx=e.clientX+16,ly=e.clientY+16;
    if(lx+r.width>innerWidth-8)lx=Math.max(8,e.clientX-r.width-16);
    if(ly+r.height>innerHeight-8)ly=Math.max(8,innerHeight-r.height-8);
    t.style.left=lx+'px';t.style.top=ly+'px';
  });
  el.addEventListener('mouseleave',function(){$('tooltip').hidden=true;});
}

function toast(r,isInfo){
  if(r&&r.ok)return;
  if(!isInfo&&AUD)AUD.sfxError();
  var d=document.createElement('div');
  d.style.cssText='position:fixed;left:50%;top:13%;transform:translateX(-50%);background:rgba(14,18,10,.96);border:1.5px solid '+(isInfo?'#f0d280':'#f06c54')+';color:'+(isInfo?'#f0d280':'#ffbdb0')+';padding:8px 20px;border-radius:8px;z-index:130;font-size:13px;font-weight:600;box-shadow:0 8px 26px rgba(0,0,0,.7)';
  d.textContent=(typeof r==='string')?r:((r&&r.err)||'无法执行该行动');
  document.body.appendChild(d);
  setTimeout(function(){d.remove();},1800);
}

function copyText(txt){
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(txt).then(function(){toast('已复制到剪贴板：'+txt,true);}).catch(function(){fallbackCopy(txt);});
  }else fallbackCopy(txt);
}
function fallbackCopy(txt){
  var ta=document.createElement('textarea');ta.value=txt;ta.style.position='fixed';ta.style.opacity='0';
  document.body.appendChild(ta);ta.select();
  try{document.execCommand('copy');toast('已复制到剪贴板',true);}catch(e){toast('请手动复制：'+txt,true);}
  ta.remove();
}

// ================= FX & ANIMATIONS =================
function centerOfEl(el){
  if(!el)return null;
  var r=el.getBoundingClientRect();
  return {x:r.left+r.width/2,y:r.top+r.height/2};
}
function spawnFloat(el,text,cls){
  var pt=centerOfEl(el);if(!pt)return;
  var d=document.createElement('div');
  d.className='float-num '+(cls||'dmg');
  d.textContent=text;
  d.style.left=pt.x+'px';d.style.top=pt.y+'px';
  $('fxLayer').appendChild(d);
  setTimeout(function(){d.remove();},980);
}
function spawnRing(el){
  var pt=centerOfEl(el);if(!pt)return;
  var d=document.createElement('div');
  d.className='fx-ring';
  d.style.left=pt.x+'px';d.style.top=pt.y+'px';
  $('fxLayer').appendChild(d);
  setTimeout(function(){d.remove();},480);
}
function shakeBoard(){
  var b=$('battle');
  b.classList.remove('shake');
  void b.offsetWidth;
  b.classList.add('shake');
}

var spotTimer=null;
function showSpotlight(tag,cardName){
  if(!cardName)return;
  var c=ENG.cardOf({card:cardName});if(!c)return;
  var sp=$('cardSpotlight');
  var img=imgURL(cardName);
  sp.innerHTML='<div class="sp-tag">'+esc(tag)+'</div>'
    +(img?'<div class="sp-img" style="background-image:url(\''+img+'\')"></div>':'')
    +'<div class="sp-name">'+esc(zhN(cardName))+'</div>'
    +'<div class="sp-txt">'+(c.sp?esc(c.sp):(TYPZH[c.type]||c.type)+(ENG.isUnitCard(c)?' · '+c.atk+'/'+c.hp:''))+'</div>';
  sp.hidden=false;
  clearTimeout(spotTimer);
  spotTimer=setTimeout(function(){sp.hidden=true;},1750);
}

var bannerTimer=null;
function showTurnBanner(text){
  var tb=$('turnBanner');
  tb.textContent=text;
  tb.hidden=false;
  tb.style.animation='none';
  void tb.offsetWidth;
  tb.style.animation='';
  clearTimeout(bannerTimer);
  bannerTimer=setTimeout(function(){tb.hidden=true;},1200);
}

function showEmotePop(name,text){
  if(AUD)AUD.sfxOrder();
  var d=document.createElement('div');
  d.className='emote-pop';
  d.textContent=''+name+'：「'+text+'」';
  document.body.appendChild(d);
  setTimeout(function(){d.remove();},2250);
}

function updateArrow(mx,my){
  var svg=$('arrowSvg');
  if(!G.arrowOrigin){svg.hidden=true;return;}
  svg.hidden=false;
  var x1=G.arrowOrigin.x,y1=G.arrowOrigin.y;
  var cx=(x1+mx)/2,cy=Math.min(y1,my)-Math.min(110,Math.hypot(mx-x1,my-y1)*0.28);
  var p=$('arrowPath');
  p.setAttribute('d','M '+x1+' '+y1+' Q '+cx+' '+cy+' '+mx+' '+my);
  var mode=G.arrowOrigin.mode||'atk';
  if(mode==='move'){p.setAttribute('stroke','#8be06e');p.setAttribute('marker-end','url(#arrowHeadMove)');}
  else if(mode==='order'){p.setAttribute('stroke','#f0d280');p.setAttribute('marker-end','url(#arrowHeadOrd)');}
  else{p.setAttribute('stroke','#f06c54');p.setAttribute('marker-end','url(#arrowHeadAtk)');}
}
function clearArrow(){G.arrowOrigin=null;$('arrowSvg').hidden=true;}

// ================= EVENT PROCESSOR (AUDIO + FX) =================
function processEvents(extEvs){
  var st=G.st;if(!st)return;
  var evs=extEvs||ENG.flushEvents(st);
  if(!evs||!evs.length)return;
  var me=ME();
  if(AUD){
    var minHp=Math.min(st.players[0].hq.hp,st.players[1].hq.hp);
    var tVal=(minHp<=8?0.9:(minHp<=14?0.5:0.15))+(st.front.filter(Boolean).length>=3?0.15:0);
    AUD.setTension(tVal);
  }
  evs.forEach(function(ev){
    var isMe=(ev.side===me);
    var nat=ev.side!=null?st.players[ev.side].nation:st.players[me].nation;
    switch(ev.kind){
      case 'gameStart':
        if(AUD)AUD.voAction('battle_start',st.players[me].nation,null,true);
        break;
      case 'turnStart':
        if(AUD){
          AUD.sfxTurnStart(isMe);
          if(ev.turnNo>1)AUD.voAction(isMe?'your_turn':'enemy_turn',nat,null,false);
        }
        showTurnBanner(isMe?('我方回合 · 第 '+ev.turnNo+' 回合'):('敌方回合 · 第 '+ev.turnNo+' 回合'));
        break;
      case 'draw':
        if(isMe&&AUD)AUD.sfxCardDraw();
        break;
      case 'deploy':
        landUnit(ev,isMe);
        if(AUD){
          AUD.sfxDeploy(ev.unitType);
          if(isMe)AUD.voAction('deploy',nat,ev.unitType,false);
        }
        if(!isMe)showSpotlight('敌方部署单位',ev.card);
        break;
      case 'move':
        landUnit(ev,isMe);
        if(AUD){
          AUD.sfxMove(ev.unitType);
          if(isMe)AUD.voAction(ev.captured?'front_captured':'move',nat,ev.unitType,false);
        }
        break;
      case 'attack':
        if(AUD){
          AUD.sfxAttack(ev.unitType);
          if(isMe)AUD.voAction('attack',nat,ev.unitType,false);
        }
        var srcEl=document.querySelector('.unit[data-uid="'+ev.srcUid+'"]');
        if(srcEl)srcEl.classList.add(isMe?'lunge-up':'lunge-down');
        break;
      case 'damage':
        var tgtEl=document.querySelector('.unit[data-uid="'+ev.uid+'"]');
        if(tgtEl){
          tgtEl.classList.add('hit-flash');
          spawnFloat(tgtEl,'-'+ev.n,'dmg');
          spawnRing(tgtEl);
        }
        if(AUD)AUD.sfxHit();
        break;
      case 'hqDamage':
        var hqEl=$(isMe?'mhq':'ehq');
        spawnFloat(hqEl,'-'+ev.n,'dmg');
        shakeBoard();
        if(AUD){
          AUD.sfxHqHit();
          if(isMe)AUD.voAction(ev.hp<=7?'hq_low':'hq_hit',st.players[me].nation,null,true);
        }
        break;
      case 'hqHeal':
        spawnFloat($(isMe?'mhq':'ehq'),'+'+ev.n,'heal');
        if(AUD)AUD.sfxBuff();
        break;
      case 'kill':
        if(AUD)AUD.sfxKill();
        break;
      case 'order':
        if(AUD){
          AUD.sfxOrder();
          if(isMe)AUD.voAction('order',nat,null,false);
        }
        showSpotlight(isMe?'我方下达指令':'敌方使用指令',ev.card);
        break;
      case 'counterSet':
        if(AUD){
          AUD.sfxCounterSet();
          if(isMe)AUD.voAction('counter_set',nat,null,false);
        }
        break;
      case 'counterTrigger':
        if(AUD){
          AUD.sfxCounterTrigger();
          AUD.voAction('counter_trigger',st.players[me].nation,null,true);
        }
        showSpotlight('⚡ 反制指令触发',ev.card);
        break;
      case 'buff':
        var bEl=document.querySelector('.unit[data-uid="'+ev.uid+'"]');
        if(bEl&&(ev.a||ev.d))spawnFloat(bEl,'+'+(ev.a||0)+'/+'+(ev.d||0),'buff');
        if(AUD)AUD.sfxBuff();
        break;
      case 'pin':
        if(AUD)AUD.sfxPin();
        break;
      case 'gameOver':
        if(AUD){
          if(ev.winner===me){AUD.sfxVictory();AUD.voAction('victory',st.players[me].nation,null,true);}
          else{AUD.sfxDefeat();AUD.voAction('defeat',st.players[me].nation,null,true);}
        }
        break;
    }
  });
}

// ================= LAN MULTIPLAYER CLIENT =================
function initAliveHeartbeat(){
  if(location.protocol!=='http:'&&location.protocol!=='https:')return;
  try{
    G.lan.aliveEs=new EventSource('/api/alive');
    window.addEventListener('pagehide',function(){
      try{if(G.lan.aliveEs)G.lan.aliveEs.close();}catch(e){}
      if(navigator.sendBeacon)navigator.sendBeacon('/api/bye');
    });
  }catch(e){}
}

function apiFetch(url,opts){
  return fetch(url,Object.assign({headers:{'Content-Type':'application/json'}},opts||{})).then(function(r){return r.json();});
}

function detectLanServer(){
  var bar=$('lanUrlBar');
  if(location.protocol!=='http:'&&location.protocol!=='https:'){
    G.lan.available=false;
    bar.className='lan-url-bar offline';
    bar.innerHTML='<span>当前以本地文件打开，无法联机。请双击目录中的 <b>开始KARDS联机.command</b> 自动启动服务端并打开网页！</span>';
    return;
  }
  apiFetch('/api/info').then(function(info){
    if(!info||!info.ok)throw new Error('no');
    G.lan.available=true;
    var bestUrl=(info.urls&&info.urls[0])||location.origin;
    G.lan.baseUrl=bestUrl;
    bar.className='lan-url-bar';
    var label=info.isPublic?'🌐 在线联机已就绪！分享网址给好友：':'🌐 局域网联机已就绪！同一 Wi-Fi 打开：';
    bar.innerHTML=
      '<span>'+label+'<code>'+esc(bestUrl)+'</code>'+(info.autoShutdown?' <small style="opacity:.75">（关闭网页自动停服）</small>':'')+'</span>'+
      '<button class="tbtn" id="btnCopyLanUrl">复制网址</button>';
    $('btnCopyLanUrl').onclick=function(){copyText(bestUrl);};
    renderRoomsList(info.rooms||[]);
  }).catch(function(){
    G.lan.available=false;
    bar.className='lan-url-bar offline';
    bar.innerHTML='<span>未检测到联机服务端。请双击 <b>开始KARDS联机.command</b> 启动局域网服务器。</span>';
  });
}

function refreshRooms(){
  if(!G.lan.available)return;
  apiFetch('/api/rooms').then(function(d){
    if(d&&d.ok)renderRoomsList(d.rooms||[]);
  }).catch(function(){});
}

function renderRoomsList(list){
  var box=$('lanRoomsList');if(!box)return;
  if(!list.length){
    box.innerHTML='<div style="color:var(--ink2);font-size:12px;text-align:center;padding:10px">暂无在线房间，点击「创建联机房间」开一局吧！</div>';
    return;
  }
  box.innerHTML=list.map(function(r){
    var canJoin=r.status==='waiting'&&r.playersCount<2;
    return '<div class="lan-room-row">'+
      '<span>房间 <b>'+esc(r.code)+'</b> · 房主 '+esc(r.hostName)+'（'+esc(FTZH[r.hostNation]||r.hostNation)+'）</span>'+
      (canJoin?'<button class="tbtn" data-join="'+esc(r.code)+'" style="border-color:var(--green2);color:var(--green2)">加入对战</button>':'<span style="color:var(--ink2)">对战中</span>')+
      '</div>';
  }).join('');
  box.querySelectorAll('[data-join]').forEach(function(b){
    b.onclick=function(){joinLanRoom(b.dataset.join);};
  });
}

function getNickname(){
  var v=($('lanNick')?$('lanNick').value:'').trim();
  if(!v)v='指挥官'+Math.floor(10+Math.random()*89);
  try{localStorage.setItem('kards_nick',v);}catch(e){}
  return v;
}

function checkDeck(id){
  if(ENG.validDeck(id,selectedDeck(id)))return true;
  $('deckPreview').click();
  return false;
}
function createLanRoom(){
  if(!checkDeck(G.myNation))return;
  if(!G.lan.available){toast('请先通过「开始KARDS联机.command」启动服务端');return;}
  if(AUD){AUD.unlock();AUD.sfxSelect();}
  apiFetch('/api/room/create',{
    method:'POST',
    body:JSON.stringify({nation:G.myNation,deck:selectedDeck(G.myNation),name:getNickname()})
  }).then(function(res){
    if(!res.ok){toast(res);return;}
    G.mode='lan';G.mySide=res.side;G.lan.code=res.code;G.lan.token=res.token;
    var invite=(G.lan.baseUrl||location.origin)+'/?room='+res.code;
    $('waitRoomCode').textContent=res.code;
    $('waitInviteLink').textContent='邀请链接：'+invite;
    $('btnCopyInvite').onclick=function(){copyText(invite);};
    $('lanLobbyView').hidden=true;
    $('lanWaitView').hidden=false;
    connectLanStream();
  }).catch(function(){toast('创建房间失败，请检查网络连接');});
}

function joinLanRoom(code){
  if(!checkDeck(G.myNation))return;
  if(!G.lan.available){toast('请先通过「开始KARDS联机.command」启动服务端');return;}
  code=String(code||'').trim().toUpperCase();
  if(!code){toast('请输入 4 位房间号');return;}
  if(AUD){AUD.unlock();AUD.sfxSelect();}
  apiFetch('/api/room/join',{
    method:'POST',
    body:JSON.stringify({code:code,nation:G.myNation,deck:selectedDeck(G.myNation),name:getNickname()})
  }).then(function(res){
    if(!res.ok){toast(res);return;}
    G.mode='lan';G.mySide=res.side;G.lan.code=res.code;G.lan.token=res.token;
    connectLanStream();
    if(res.st){
      enterLanBattle(res.st,[{kind:'gameStart'}]);
    }
  }).catch(function(){toast('加入房间失败');});
}

function connectLanStream(){
  closeLanStream();
  var url='/api/stream?code='+encodeURIComponent(G.lan.code)+'&token='+encodeURIComponent(G.lan.token);
  var es=new EventSource(url);
  G.lan.es=es;
  es.addEventListener('state',function(e){
    var data=JSON.parse(e.data);
    G.lan.online=data.online||[true,true];
    if(data.st){
      var wasMenu=!$('menu').hidden;
      if(wasMenu){
        enterLanBattle(data.st,data.events||[]);
      }else{
        G.st=data.st;
        G.sel=null;
        renderAll();
        processEvents(data.events||[]);
      }
    }
    updateLanBadge();
  });
  es.addEventListener('presence',function(e){
    var data=JSON.parse(e.data);
    G.lan.online=data.online||[true,true];
    updateLanBadge();
  });
  es.addEventListener('emote',function(e){
    var data=JSON.parse(e.data);
    showEmotePop(data.name,data.text);
  });
  es.addEventListener('opponentLeft',function(e){
    var data=JSON.parse(e.data);
    toast(data.msg||'对手已离开房间',true);
  });
}

function closeLanStream(){
  if(G.lan.es){try{G.lan.es.close();}catch(e){} G.lan.es=null;}
}

function enterLanBattle(st,evs){
  if(AUD){AUD.unlock();AUD.startBgm('battle');}
  if($('review').open)$('review').close();
  if($('builder').open)$('builder').close();
  G.st=st;G.sel=null;G.busy=false;clearArrow();
  $('menu').hidden=true;$('battle').hidden=false;$('overlay').hidden=true;$('logpanel').hidden=true;
  $('lanWaitView').hidden=true;$('lanLobbyView').hidden=false;
  $('tbLan').hidden=false;$('btnEmote').hidden=false;
  updateLanBadge();
  renderAll();
  dealOpeningHand();
  processEvents(evs||[]);
}

function updateLanBadge(){
  var el=$('tbLan');if(!el||G.mode!=='lan')return;
  var oppOnline=G.lan.online[OPP()];
  el.textContent='房间 '+G.lan.code+' · '+(oppOnline?'🟢 对手在线':'🟡 等待重连');
}

function lanAction(payload){
  if(!G.lan.code||!G.lan.token)return Promise.resolve({ok:false,err:'未连接房间'});
  return apiFetch('/api/room/action',{
    method:'POST',
    body:JSON.stringify(Object.assign({code:G.lan.code,token:G.lan.token},payload))
  }).then(function(res){
    if(res&&!res.ok)toast(res);
    return res;
  }).catch(function(){toast('网络通信异常');return {ok:false};});
}

function leaveLanRoom(){
  if(G.lan.code&&G.lan.token){
    lanAction({action:'leave'});
  }
  closeLanStream();
  G.lan.code=null;G.lan.token=null;
  $('lanWaitView').hidden=true;$('lanLobbyView').hidden=false;
  $('tbLan').hidden=true;$('btnEmote').hidden=true;
}

// ================= GAME LIFECYCLE (SINGLE PLAYER) =================
function startGame(faction){
  if(!checkDeck(faction))return;
  G.mode='single';G.mySide=0;
  if(AUD){AUD.unlock();AUD.startBgm('battle');}
  var pickEnemy=$('selEnemyNation')?$('selEnemyNation').value:'random';
  var others=FACTIONS.map(function(f){return f.id;}).filter(function(x){return x!==faction;});
  var ai=(pickEnemy&&pickEnemy!=='random')?pickEnemy:others[Math.floor(Math.random()*others.length)];
  var first=Math.random()<0.5?0:1;
  G.st=ENG.newGame({
    seed:(Date.now()^(Math.random()*1e9))>>>0,
    first:first,
    difficulty:G.difficulty,
    a:{nation:faction,deck:selectedDeck(faction),name:'你 ('+(FTZH[faction]||faction)+')'},
    b:{nation:ai,deck:KARDS_DATA.decks[ai],name:'敌军 ('+(FTZH[ai]||ai)+')'}
  });
  G.sel=null;G.busy=false;clearArrow();
  $('menu').hidden=true;$('battle').hidden=false;$('overlay').hidden=true;$('logpanel').hidden=true;
  $('tbLan').hidden=true;$('btnEmote').hidden=true;
  renderAll();
  dealOpeningHand();
  processEvents();
  if(first===1)aiLoop();
}

// ================= RENDERING =================
function renderHQ(el,i){
  var st=G.st,p=st.players[i],dots='';
  var isMe=(i===ME());
  var cap=Math.max(10,p.creditMax);
  for(var k=0;k<cap;k++){
    var cls=k<p.credits?'':(k<p.creditMax?' off':' locked');
    dots+='<span class="credot'+cls+'"></span>';
  }
  var fObj=FACTIONS.find(function(x){return x.id===p.nation;})||{emblem:'★',zh:p.nation};
  var hpVal=Math.max(0,p.hq.hp);
  var title=G.mode==='lan'?(isMe?('我方 · '+p.name):('对手 · '+p.name)):(isMe?('我方总部 · '+fObj.zh):('敌方总部 · '+fObj.zh));
  el.innerHTML=
    '<div class="hq-shield'+(isMe?' me':'')+(hpVal<=7?' low':'')+'">♥ '+hpVal+'</div>'+
    '<div class="hq-name"><span style="color:'+(FCOLOR[p.nation]||'var(--brass2)')+'">'+fObj.emblem+'</span>'+esc(title)+'</div>'+
    '<div class="hqbar"><div class="hqfill'+(isMe?' me':'')+'" style="width:'+Math.min(100,hpVal/20*100)+'%"></div></div>'+
    '<span class="stat">指挥点 <b>'+p.credits+'/'+p.creditMax+'</b> <span class="credots">'+dots+'</span></span>'+
    '<span class="stat">手牌 <b>'+p.hand.length+'</b> · 牌库 <b>'+p.deck.length+'</b> · 弃牌 '+p.disc.length+'</span>'+
    (p.counters.length?'<span class="cm-badge">⚡ 反制 ×'+p.counters.length+'</span>':'')+
    (!isMe?'<span class="hq-tgt-badge" id="ehqTgtBadge" hidden>🎯 点击攻击总部</span>':'');
}

function unitEl(u){
  var st=G.st,me=ME(),c=u.card?ENG.cardOf(u):null;
  var isMine=(u.owner===me);
  var d=document.createElement('div');
  var canActNow=(isMine&&st.active===me&&!st.over&&!G.busy&&ENG.unitCanActNow(st,me,u));
  d.className='unit '+(isMine?'mine':'enemy')+(u.faceDown?' facedown':'')+(canActNow?' can-act':'');
  if((u.faceDown&&!isMine)||!c){
    d.innerHTML='<div class="ugrad"></div><div class="uname">隐蔽单位</div>';
  }else{
    var img=imgURL(u.card);
    var atk=ENG.effAtk(st,u),op=ENG.effOp(st,u);
    var atkCls=atk>u.printed.atk?' buffed':'';
    var hpCls=u.hp<u.maxHp?' damaged':(u.hp>u.printed.hp?' buffed':'');
    var kws=[];
    if(u.pinnedT>0)kws.push('<span class="ukw pin">压制</span>');
    if(u.kw.Guard)kws.push('<span class="ukw guard">守护</span>');
    if(u.kw.Blitz)kws.push('<span class="ukw">闪击</span>');
    if(u.kw.Ambush)kws.push('<span class="ukw">伏击</span>');
    if(u.kw.Smokescreen&&!u.smoked)kws.push('<span class="ukw smoke">烟幕</span>');
    if(u.kw.Fury)kws.push('<span class="ukw">狂怒</span>');
    if(u.kw.HeavyArmor)kws.push('<span class="ukw">重甲'+u.kw.HeavyArmor+'</span>');
    if(u.kw.Mobilize&&!u.damaged)kws.push('<span class="ukw">动员</span>');
    if(u.kw.Immunity||u.tempImmuneT>0)kws.push('<span class="ukw">免疫</span>');
    if(u.turnsOnField===0&&!u.kw.Blitz&&u.owner===st.active)kws.push('<span class="ukw sick">休整</span>');

    d.innerHTML=
      '<div class="uimg">'+artImgHTML(img)+'</div>'+
      '<div class="ugrad"></div>'+
      '<div class="utop"><span class="utype">'+(TYPE_ICON[c.type]||'')+'</span><span class="uop">⚡'+op+'</span></div>'+
      '<div class="ukws">'+kws.slice(0,3).join('')+'</div>'+
      '<div class="uname">'+esc(zhN(u.card))+'</div>'+
      '<div class="uatk'+atkCls+'">'+atk+'</div>'+
      '<div class="uhp'+hpCls+'">'+u.hp+'</div>';
    bindTip(d,u.card,u);
  }
  d.dataset.uid=u.uid;
  d.draggable=(!IS_TOUCH&&isMine&&canActNow);
  if(isMine&&canActNow){
    bindTouchDrag(d,{type:'unit',uid:u.uid});
  }
  d.addEventListener('dragstart',function(e){
    if(!canActNow){e.preventDefault();return;}
    G.drag={type:'unit',uid:u.uid};
    G.sel={type:'unit',uid:u.uid};
    applySel();
    e.dataTransfer.effectAllowed='move';
    try{e.dataTransfer.setData('text/plain','unit:'+u.uid);}catch(err){}
  });
  d.addEventListener('dragend',function(){G.drag=null;clearDropStyles();});
  d.addEventListener('dragover',function(e){if(G.drag)e.preventDefault();});
  d.addEventListener('drop',function(e){
    e.preventDefault();e.stopPropagation();clearDropStyles();
    handleDropOnUnit(u);
  });
  d.onclick=function(e){e.stopPropagation();unitClick(u);};
  return d;
}

function clearDropStyles(){
  document.querySelectorAll('.drop-over').forEach(function(x){x.classList.remove('drop-over');});
}

function renderLineAt(el,arr,n,isMySup){
  el.innerHTML='';
  for(var k=0;k<n;k++){
    var slot=document.createElement('div');slot.className='slot';
    var u=(arr&&arr[k])?arr[k]:null;
    if(u&&!u.dead)slot.appendChild(unitEl(u));
    else if(isMySup){
      slot.dataset.sslot=k;
      (function(kk,slEl){
        slEl.onclick=function(e){e.stopPropagation();mySupSlotClick(kk);};
        slEl.addEventListener('dragover',function(e){
          if(G.drag&&G.drag.type==='hand'){e.preventDefault();slEl.classList.add('drop-over');}
        });
        slEl.addEventListener('dragleave',function(){slEl.classList.remove('drop-over');});
        slEl.addEventListener('drop',function(e){
          e.preventDefault();e.stopPropagation();clearDropStyles();
          if(G.drag&&G.drag.type==='hand'){
            var idx=G.drag.idx;G.drag=null;
            deployHandToSlot(idx,kk);
          }
        });
      })(k,slot);
    }
    el.appendChild(slot);
  }
}

function renderFront(fl){
  fl.innerHTML='';
  for(var k=0;k<5;k++){
    var s=document.createElement('div');s.className='slot';
    var u=k<G.st.front.length?G.st.front[k]:null;
    if(u)s.appendChild(unitEl(u));
    else{
      s.dataset.fslot=k;
      (function(slEl){
        slEl.onclick=function(e){e.stopPropagation();frontSlotClick();};
        slEl.addEventListener('dragover',function(e){
          if(G.drag&&G.drag.type==='unit'){e.preventDefault();slEl.classList.add('drop-over');}
          else if(G.drag&&G.drag.type==='hand'){e.preventDefault();}
        });
        slEl.addEventListener('dragleave',function(){slEl.classList.remove('drop-over');});
        slEl.addEventListener('drop',function(e){
          e.preventDefault();e.stopPropagation();clearDropStyles();
          if(G.drag&&G.drag.type==='unit'){
            var uid=G.drag.uid;G.drag=null;
            tryMoveUnit(uid);
          }else if(G.drag&&G.drag.type==='hand'){
            var idx=G.drag.idx;G.drag=null;
            tryPlayDraggedCardOnBoard(idx);
          }
        });
      })(s);
    }
    fl.appendChild(s);
  }
}

function fitHandCards(){
  var hz=$('handzone');if(!hz)return;
  var n=hz.children.length;if(!n)return;
  var avail=Math.max(240,hz.clientWidth-12);
  var gap=n>=7?4:(n>=6?6:10);
  var maxW=Math.floor((avail-gap*(n-1))/n);
  var cw=Math.max(68,Math.min(132,Math.floor(innerHeight*.16),maxW));
  var ch=Math.round(cw*1.39);
  hz.style.setProperty('--card-w',cw+'px');
  hz.style.setProperty('--card-h',ch+'px');
  hz.style.setProperty('--hand-gap',gap+'px');
}

function renderHand(){
  var st=G.st,me=ME(),p=st.players[me],hz=$('handzone');hz.innerHTML='';
  var isMyTurn=(st.active===me&&!st.over&&!G.busy);
  p.hand.forEach(function(h,idx){
    if(h.hidden||!h.card)return;
    var c=ENG.cardOf(h);
    var cost=ENG.cardCost(st,me,h);
    var afford=p.credits>=cost;
    var playable=isMyTurn&&afford;
    var isSel=(G.sel&&(G.sel.type==='hand'||G.sel.type==='deployTarget')&&G.sel.idx===idx);
    var d=document.createElement('div');
    d.style.setProperty('--fan',(idx-(p.hand.length-1)/2)*1.45+'deg');
    d.className='hcard'+(afford?(playable?' playable':''):' noafford')+(isSel?' sel':'');
    d.style.setProperty('--fcol',FCOLOR[c.faction]||'var(--brass)');
    var img=imgURL(h.card);
    var isU=ENG.isUnitCard(c);
    var costCls=cost<c.cost?' discounted':(cost>c.cost?' taxed':'');
    var bottomHTML=isU
      ?('<div class="catk">'+(h.token?1:c.atk)+'</div><div class="chp">'+(h.token?1:c.hp)+'</div><div class="cop">⚡'+c.op+'</div>')
      :('<div class="csp">'+esc((c.sp||'战术效果').slice(0,18))+'</div>');
    d.innerHTML=
      '<div class="cnat"></div>'+
      '<div class="ccost'+costCls+'">'+cost+'</div>'+
      '<div class="cname">'+esc(zhN(h.card))+'</div>'+
      '<div class="cimg">'+artImgHTML(img)+'</div>'+
      '<div class="ctype">'+(TYPE_ICON[c.type]||'')+' '+esc(TYPZH[c.type]||c.type)+(h.token?' · 副本':'')+'</div>'+
      bottomHTML;
    bindTip(d,h.card,null);
    d.draggable=(!IS_TOUCH&&playable);
    if(playable){
      bindTouchDrag(d,{type:'hand',idx:idx});
    }
    d.addEventListener('dragstart',function(e){
      if(!playable){e.preventDefault();return;}
      G.drag={type:'hand',idx:idx};
      G.sel={type:'hand',idx:idx};
      applySel();
      e.dataTransfer.effectAllowed='move';
      try{e.dataTransfer.setData('text/plain','hand:'+idx);}catch(err){}
    });
    d.addEventListener('dragend',function(){G.drag=null;clearDropStyles();});
    d.onclick=function(e){e.stopPropagation();handClick(idx);};
    d.ondblclick=function(e){e.stopPropagation();handDoubleClick(idx);};
    hz.appendChild(d);
  });
  fitHandCards();
}

function renderAll(){
  var st=G.st;if(!st)return;
  var me=ME(),op=OPP();
  var tbTurn=$('tbTurn');
  tbTurn.textContent='第 '+st.turnNo+' 回合 · '+(st.active===me?'我方行动':'敌方行动');
  tbTurn.className='pill turn-pill '+(st.active===me?'mine':'enemy');

  var fo=ENG.frontOwner(st);
  var tbFront=$('tbFront'),fw=$('frontWrap');
  fw.classList.remove('own-mine','own-enemy');
  tbFront.classList.remove('mine','enemy');
  if(fo===me){tbFront.textContent='我军控制前线';tbFront.classList.add('mine');fw.classList.add('own-mine');}
  else if(fo===op){tbFront.textContent='敌军控制前线';tbFront.classList.add('enemy');fw.classList.add('own-enemy');}
  else{tbFront.textContent='前线无人占领';}

  renderHQ($('ehq'),op);renderHQ($('mhq'),me);
  renderLineAt($('lineEnemySup'),st.players[op].sup,4,false);
  renderFront($('lineFront'));
  renderLineAt($('lineMySup'),st.players[me].sup,4,true);
  renderHand();
  applySel();
  var lp=$('logpanel');if(!lp.hidden)renderLog();
  $('endTurnBtn').disabled=(st.active!==me||!!st.over||G.busy);
  if(st.over)showOver();
}

function renderLog(){
  var st=G.st,lp=$('logpanel');
  lp.innerHTML='<h3>📜 战场战报</h3>'+st.log.slice(-80).map(function(l){
    return '<div class="lrow"><b>T'+l.t+'</b> '+esc(l.msg)+'</div>';
  }).join('');
  lp.scrollTop=lp.scrollHeight;
}

var touchDrag=null;
function bindTouchDrag(el,payload){
  el.addEventListener('pointerdown',function(e){
    if(e.pointerType==='mouse')return;
    var pt=centerOfEl(el);
    touchDrag={
      payload:payload,
      startX:e.clientX,startY:e.clientY,
      ox:pt?pt.x:e.clientX,oy:pt?pt.y:e.clientY,
      active:false,el:el
    };
  });
}

document.addEventListener('pointermove',function(e){
  if(!touchDrag||e.pointerType==='mouse')return;
  var dist=Math.hypot(e.clientX-touchDrag.startX,e.clientY-touchDrag.startY);
  if(!touchDrag.active&&dist>14){
    touchDrag.active=true;
    G.drag=touchDrag.payload;
    if(touchDrag.payload.type==='hand')G.sel={type:'hand',idx:touchDrag.payload.idx};
    else if(touchDrag.payload.type==='unit')G.sel={type:'unit',uid:touchDrag.payload.uid};
    applySel();
    G.arrowOrigin={x:touchDrag.ox,y:touchDrag.oy,mode:(touchDrag.payload.type==='hand'?'order':'atk')};
  }
  if(touchDrag.active){
    e.preventDefault();
    updateArrow(e.clientX,e.clientY);
  }
},{passive:false});

document.addEventListener('pointerup',function(e){
  if(!touchDrag||e.pointerType==='mouse')return;
  var td=touchDrag;touchDrag=null;
  if(!td.active)return;
  clearArrow();clearDropStyles();
  var target=document.elementFromPoint(e.clientX,e.clientY);
  if(!target){G.drag=null;return;}
  var unitElHit=target.closest&&target.closest('.unit');
  var supSlotHit=target.closest&&target.closest('#lineMySup .slot[data-sslot]');
  var frontHit=target.closest&&target.closest('#lineFront');
  var ehqHit=target.closest&&target.closest('#ehq');
  var boardHit=target.closest&&target.closest('#board');

  if(td.payload.type==='unit'){
    G.drag=null;
    if(unitElHit){
      var tuid=parseInt(unitElHit.dataset.uid,10);
      if(tuid&&tuid!==td.payload.uid)doAttack(td.payload.uid,{kind:'unit',uid:tuid});
    }else if(ehqHit){
      doAttack(td.payload.uid,{kind:'hq'});
    }else if(frontHit){
      doMoveUnit(td.payload.uid);
    }
  }else if(td.payload.type==='hand'){
    var idx=td.payload.idx;
    G.drag=null;
    if(supSlotHit){
      deployHandToSlot(idx,parseInt(supSlotHit.dataset.sslot,10));
    }else if(unitElHit){
      var u2=ENG.findUnit(G.st,parseInt(unitElHit.dataset.uid,10));
      if(u2){
        var h=G.st.players[ME()].hand[idx];
        if(h&&!h.hidden&&ENG.cardOf(h).type==='Order'){
          doPlayCard(idx,{target:{kind:'unit',uid:u2.uid}});
        }else if(boardHit){
          tryPlayDraggedCardOnBoard(idx);
        }
      }
    }else if(boardHit){
      tryPlayDraggedCardOnBoard(idx);
    }
  }
});

function setGuide(text,actions){
  var gb=$('guideBar');
  if(!text){gb.hidden=true;gb.innerHTML='';return;}
  gb.innerHTML='<span>'+esc(text)+'</span>';
  (actions||[]).forEach(function(a){
    var b=document.createElement('button');
    b.className=a.cls||'g-act-btn';
    b.textContent=a.label;
    b.onclick=function(e){e.stopPropagation();a.fn();};
    gb.appendChild(b);
  });
  var cb=document.createElement('button');
  cb.className='g-cancel-btn';
  cb.textContent='取消';
  cb.onclick=function(e){e.stopPropagation();G.sel=null;renderAll();};
  gb.appendChild(cb);
  gb.hidden=false;
}

function applySel(){
  document.querySelectorAll('.unit').forEach(function(d){d.classList.remove('sel','tgtAtk','tgtFriend');});
  document.querySelectorAll('.slot').forEach(function(d){d.classList.remove('hlMove','hlDeploy');});
  $('ehq').classList.remove('tgtHq');
  var ehqB=$('ehqTgtBadge');if(ehqB)ehqB.hidden=true;
  setGuide('');
  clearArrow();

  var st=G.st,me=ME();if(!st||!G.sel||st.over)return;
  var sel=G.sel;

  if(sel.type==='hand'){
    var h=st.players[me].hand[sel.idx];if(!h||h.hidden)return;
    var c=ENG.cardOf(h);
    if(ENG.isUnitCard(c)){
      for(var k=0;k<4;k++){
        if(!st.players[me].sup[k]){
          var s=document.querySelector('#lineMySup .slot[data-sslot="'+k+'"]');
          if(s)s.classList.add('hlDeploy');
        }
      }
      var spHint=c.sp?(' · '+c.sp):'';
      var openSl=st.players[me].sup.findIndex(function(x){return !x;});
      setGuide('📌 已选【'+zhN(h.card)+'】'+spHint, openSl>=0?[{label:'⚡ 一键部署',fn:function(){deployHandToSlot(sel.idx,openSl);}}]:[]);
    }else if(c.type==='Order'){
      var eff=ENG.primaryOrderEffect(c);
      if(eff&&ENG.needsTarget(eff)){
        var tgts=ENG.effTargets(st,eff,me,{});
        var isFriend=(eff.zone==='friendlyTarget'||eff.zone==='friendlyFront');
        tgts.forEach(function(t){
          var d=document.querySelector('.unit[data-uid="'+t.uid+'"]');
          if(d)d.classList.add(isFriend?'tgtFriend':'tgtAtk');
        });
        setGuide('🎯 选择【'+zhN(h.card)+'】的目标'+(c.sp?('（'+c.sp+'）'):''));
        var hc=$('handzone').children[sel.idx];
        var pt=centerOfEl(hc);
        if(pt)G.arrowOrigin={x:pt.x,y:pt.y,mode:'order'};
      }
    }
  }else if(sel.type==='deployTarget'){
    var h2=st.players[me].hand[sel.idx];if(!h2||h2.hidden)return;
    var de=ENG.deployEffectOf(ENG.cardOf(h2));
    if(de){
      ENG.effTargets(st,de,me,{}).forEach(function(t){
        var d=document.querySelector('.unit[data-uid="'+t.uid+'"]');
        if(d)d.classList.add('tgtAtk');
      });
      setGuide('🎯 请选择【'+zhN(h2.card)+'】的部署能力目标（右键或 ESC 取消）');
      var slEl=document.querySelector('#lineMySup .slot[data-sslot="'+sel.slot+'"]');
      var pt2=centerOfEl(slEl);
      if(pt2)G.arrowOrigin={x:pt2.x,y:pt2.y,mode:'order'};
    }
  }else if(sel.type==='unit'){
    var u=ENG.findUnit(st,sel.uid);if(!u)return;
    var d=document.querySelector('.unit[data-uid="'+u.uid+'"]');if(d)d.classList.add('sel');
    if(u.owner===me&&st.active===me){
      var oc=ENG.effOp(st,u),hasCr=st.players[me].credits>=oc;
      var canMv=ENG.canMove(st,me,u);
      if(canMv){
        document.querySelectorAll('#lineFront .slot[data-fslot]').forEach(function(s){s.classList.add('hlMove');});
      }
      var t=ENG.attackTargetsFor(st,me,u);
      var hasAtk=hasCr&&(t.units.length>0||t.hq);
      if(hasCr){
        t.units.forEach(function(uid){
          var d2=document.querySelector('.unit[data-uid="'+uid+'"]');
          if(d2)d2.classList.add('tgtAtk');
        });
        if(t.hq){
          $('ehq').classList.add('tgtHq');
          if(ehqB)ehqB.hidden=false;
        }
      }
      var pt3=centerOfEl(d);
      if(pt3&&(canMv||hasAtk))G.arrowOrigin={x:pt3.x,y:pt3.y,mode:(hasAtk?'atk':'move')};
      var qActs=[];
      if(canMv)qActs.push({label:'推进前线',fn:function(){doMoveUnit(u.uid);}});
      if(hasCr&&t.hq)qActs.push({label:'🎯 攻击敌方总部',fn:function(){doAttack(u.uid,{kind:'hq'});}});
      if(!hasCr&&(t.units.length||t.hq||u.line==='sup')){
        setGuide('【'+zhN(u.card)+'】行动需要 '+oc+' 点指挥点，当前仅有 '+st.players[me].credits+' 点');
      }else if(canMv&&hasAtk){
        setGuide('【'+zhN(u.card)+'】可推进前线或攻击敌方目标 · 行动费 '+oc,qActs);
      }else if(canMv){
        setGuide('【'+zhN(u.card)+'】可推进前线 · 行动费 '+oc,qActs);
      }else if(hasAtk){
        setGuide('🎯 【'+zhN(u.card)+'】点击红框目标发动攻击 · 行动费 '+oc,qActs);
      }else if(u.pinnedT>0){
        setGuide('🔒 【'+zhN(u.card)+'】已被压制，本回合无法行动');
      }else if(u.turnsOnField===0&&!u.kw.Blitz){
        setGuide('⏳ 【'+zhN(u.card)+'】刚部署，下回合才可行动');
      }else{
        setGuide('ℹ️ 【'+zhN(u.card)+'】本回合已完成行动或无攻击目标');
      }
    }
  }
}

// ================= UNIFIED ACTION DISPATCHER (SINGLE + LAN) =================
function doPlayCard(handIdx,opt){
  var st=G.st,me=ME();
  if(G.mode==='lan'){
    G.sel=null;renderAll();
    lanAction({action:'playCard',handIdx:handIdx,opt:opt||{}});
    return;
  }
  var r=ENG.playCard(st,me,handIdx,opt||{});
  toast(r);
  if(r.ok){G.sel=null;renderAll();processEvents();}
}
function doMoveUnit(uid){
  var st=G.st,me=ME();
  if(G.mode==='lan'){
    G.sel=null;renderAll();
    lanAction({action:'moveUnit',uid:uid});
    return;
  }
  var r=ENG.moveUnit(st,me,uid);
  toast(r);G.sel=null;renderAll();
  if(r.ok)processEvents();
}
function doAttack(srcUid,target){
  var st=G.st,me=ME();
  if(G.mode==='lan'){
    G.sel=null;renderAll();
    lanAction({action:'attack',uid:srcUid,target:target});
    return;
  }
  var r=ENG.attack(st,me,srcUid,target);
  toast(r);G.sel=null;renderAll();
  if(r.ok)processEvents();
}
function doEndTurn(){
  var st=G.st,me=ME();
  if(!st||st.over||st.active!==me||G.busy)return;
  G.sel=null;clearArrow();
  if(G.mode==='lan'){
    renderAll();
    lanAction({action:'endTurn'});
    return;
  }
  ENG.endTurn(st);
  renderAll();
  processEvents();
  if(!st.over)aiLoop();
}

// ================= INTERACTIONS =================
function handClick(idx){
  var st=G.st,me=ME();if(!st||st.over||st.active!==me||G.busy)return;
  var h=st.players[me].hand[idx];if(!h||h.hidden)return;
  var c=ENG.cardOf(h);
  var cost=ENG.cardCost(st,me,h);
  if(st.players[me].credits<cost){
    toast('指挥点不足（需要 '+cost+' 点，当前 '+st.players[me].credits+' 点）');
    return;
  }
  if(G.sel&&G.sel.type==='hand'&&G.sel.idx===idx){G.sel=null;renderAll();return;}
  if(AUD)AUD.sfxSelect();

  if(ENG.isUnitCard(c)){
    if(st.players[me].sup.every(function(x){return !!x;})){toast('我方支援阵线已满（最多 4 个单位）');return;}
    G.sel={type:'hand',idx:idx};renderAll();return;
  }
  if(c.type==='Countermeasure'||c.type==='Countermeasures'){
    doPlayCard(idx,{});return;
  }
  if(c.type==='Order'){
    var eff=ENG.primaryOrderEffect(c);
    if(eff&&ENG.needsTarget(eff)){
      var tgts=ENG.effTargets(st,eff,me,{});
      if(!tgts.length){toast('场上没有可供【'+zhN(h.card)+'】选择的合法目标');return;}
      G.sel={type:'hand',idx:idx};renderAll();return;
    }
    doPlayCard(idx,{});return;
  }
}

function handDoubleClick(idx){
  var st=G.st,me=ME();if(!st||st.over||st.active!==me||G.busy)return;
  var h=st.players[me].hand[idx];if(!h||h.hidden)return;
  if(!ENG.isUnitCard(ENG.cardOf(h)))return;
  var sl=st.players[me].sup.findIndex(function(x){return !x;});
  if(sl<0){toast('我方支援阵线已满');return;}
  deployHandToSlot(idx,sl);
}

function deployHandToSlot(idx,slot){
  var st=G.st,me=ME();if(!st||st.over||st.active!==me||G.busy)return;
  var h=st.players[me].hand[idx];if(!h||h.hidden)return;
  var c=ENG.cardOf(h);if(!ENG.isUnitCard(c))return;
  var de=ENG.deployEffectOf(c);
  if(de&&ENG.needsTarget(de)){
    var tgts=ENG.effTargets(st,de,me,{});
    if(tgts.length){
      G.sel={type:'deployTarget',idx:idx,slot:slot};
      renderAll();return;
    }
  }
  doPlayCard(idx,{slot:slot});
}

function tryPlayDraggedCardOnBoard(idx){
  var st=G.st,me=ME();if(!st||st.over||st.active!==me||G.busy)return;
  var h=st.players[me].hand[idx];if(!h||h.hidden)return;
  var c=ENG.cardOf(h);
  if(ENG.isUnitCard(c)){
    var sl=st.players[me].sup.findIndex(function(x){return !x;});
    if(sl>=0)deployHandToSlot(idx,sl);else toast('我方支援阵线已满');
    return;
  }
  if(c.type==='Order'){
    var eff=ENG.primaryOrderEffect(c);
    if(eff&&ENG.needsTarget(eff)){
      toast('请将指令拖放到高亮目标单位上',true);
      G.sel={type:'hand',idx:idx};renderAll();return;
    }
  }
  doPlayCard(idx,{});
}

function handleDropOnUnit(u){
  var st=G.st,me=ME();if(!st||st.over||st.active!==me||G.busy||!G.drag)return;
  var dr=G.drag;G.drag=null;
  if(dr.type==='unit'){
    doAttack(dr.uid,{kind:'unit',uid:u.uid});
  }else if(dr.type==='hand'){
    var h=st.players[me].hand[dr.idx];if(!h||h.hidden)return;
    if(ENG.cardOf(h).type==='Order'){
      doPlayCard(dr.idx,{target:{kind:'unit',uid:u.uid}});
    }
  }
}

function unitClick(u){
  var st=G.st,me=ME();if(!st||st.over||st.active!==me||G.busy)return;

  if(G.sel&&G.sel.type==='hand'){
    var h=st.players[me].hand[G.sel.idx];
    if(h&&!h.hidden){
      var c=ENG.cardOf(h);
      if(c.type==='Order'){
        var eff=ENG.primaryOrderEffect(c);
        if(eff&&ENG.needsTarget(eff)){
          var valid=ENG.effTargets(st,eff,me,{}).some(function(x){return x.uid===u.uid;});
          if(valid){doPlayCard(G.sel.idx,{target:{kind:'unit',uid:u.uid}});return;}
          toast('该单位不是合法指令目标');return;
        }
      }
    }
  }

  if(G.sel&&G.sel.type==='deployTarget'){
    var h2=st.players[me].hand[G.sel.idx];
    if(h2&&!h2.hidden){
      var de=ENG.deployEffectOf(ENG.cardOf(h2));
      var ok=de&&ENG.effTargets(st,de,me,{}).some(function(x){return x.uid===u.uid;});
      if(ok){doPlayCard(G.sel.idx,{slot:G.sel.slot,target:{kind:'unit',uid:u.uid}});return;}
      toast('请选择高亮的敌方单位作为部署目标');return;
    }
  }

  if(u.owner===me){
    if(G.sel&&G.sel.type==='unit'&&G.sel.uid===u.uid){G.sel=null;renderAll();return;}
    if(AUD)AUD.sfxSelect();
    G.sel={type:'unit',uid:u.uid};renderAll();return;
  }

  if(G.sel&&G.sel.type==='unit'){
    doAttack(G.sel.uid,{kind:'unit',uid:u.uid});
  }
}

function tryMoveUnit(uid){doMoveUnit(uid);}
function mySupSlotClick(k){
  var st=G.st,me=ME();if(!st||st.over||st.active!==me||G.busy)return;
  if(G.sel&&G.sel.type==='hand'){deployHandToSlot(G.sel.idx,k);return;}
  G.sel=null;renderAll();
}
function frontSlotClick(){
  var st=G.st,me=ME();if(!st||st.over||st.active!==me||G.busy)return;
  if(G.sel&&G.sel.type==='unit'){
    var u=ENG.findUnit(st,G.sel.uid);
    if(u&&u.owner===me&&ENG.canMove(st,me,u)){doMoveUnit(u.uid);return;}
  }
  G.sel=null;renderAll();
}
function ehqClick(){
  var st=G.st,me=ME();if(!st||st.over||st.active!==me||G.busy)return;
  if(G.sel&&G.sel.type==='unit'){doAttack(G.sel.uid,{kind:'hq'});}
}

function aiLoop(){
  var match=G.st;
  G.busy=true;renderAll();
  var step=function(){
    if(G.st!==match)return;
    var st=G.st;
    if(!st||st.over){G.busy=false;renderAll();return;}
    if(st.active!==1){G.busy=false;renderAll();return;}
    var acted=ENG.aiStep(st,1);
    renderAll();
    processEvents();
    if(st.over){G.busy=false;renderAll();return;}
    if(acted)setTimeout(step,680);
    else{
      setTimeout(function(){
        if(G.st!==match)return;
        if(!G.st||G.st.over){G.busy=false;renderAll();return;}
        ENG.endTurn(G.st);
        G.busy=false;
        renderAll();
        processEvents();
      },420);
    }
  };
  setTimeout(step,620);
}

// ================= OVERLAY & MODALS =================
function showOver(){
  var st=G.st,ov=$('overlay');
  var win=st.over.winner===ME();
  var reason=st.over.reason==='surrender'?(win?'对手已宣布投降':'我方已撤退投降'):(win?'敌方总部已被彻底摧毁':'我方总部失守');
  ov.innerHTML=
    '<div class="big serif'+(win?'':' lose')+'">'+(win?'胜 利':'战 败')+'</div>'+
    '<div style="color:var(--ink2);font-size:15px">'+reason+' · 共经历 '+st.turnNo+' 回合</div>'+
    '<div style="display:flex;gap:14px;margin-top:6px"><button class="launch-btn serif" id="ovRematch">再战一场</button><button class="mbtn" id="ovMenu">'+(G.mode==='lan'?'离开房间':'返回司令部')+'</button></div>';
  ov.hidden=false;
  $('ovRematch').onclick=function(){
    ov.hidden=true;
    if(G.mode==='lan')lanAction({action:'rematch'});
    else startGame(st.players[0].nation);
  };
  $('ovMenu').onclick=function(){
    ov.hidden=true;$('battle').hidden=true;$('menu').hidden=false;G.st=null;clearArrow();
    if(G.mode==='lan')leaveLanRoom();
    if(AUD)AUD.startBgm('menu');
  };
}

function showEmoteModal(){
  var lines=['打得漂亮！','准备迎接炮火洗礼！','稳住阵线，寸土不让！','这一步很精妙！','好局，承让了！','请快些下达指令，指挥官！'];
  $('modalBody').scrollTop=0;
  $('modalBody').innerHTML=
    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><h2>战地电台短语</h2><button class="tbtn" id="eClose">关闭</button></div>'+
    '<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px">'+
    lines.map(function(t){return '<button class="mbtn em-btn" style="text-align:left;padding:12px 14px">'+esc(t)+'</button>';}).join('')+
    '</div>';
  $('eClose').onclick=function(){$('modal').hidden=true;};
  $('modalBody').querySelectorAll('.em-btn').forEach(function(b){
    b.onclick=function(){
      $('modal').hidden=true;
      lanAction({action:'emote',text:b.textContent});
    };
  });
  $('modal').hidden=false;
}

function showRules(){
  $('modalBody').scrollTop=0;
  $('modalBody').innerHTML=
    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><h2>KARDS 战术手册</h2><button class="tbtn" id="rClose">关闭</button></div>'+
    '<div style="font-size:13px;line-height:1.85;color:var(--ink2)">'+
    '<p><b style="color:var(--brass2)">操作方式</b>：支持<b>点击操作</b>与<b>拖拽操作</b>！拖拽或点击手牌部署至支援线（双击单位牌可一键部署）；选中己方亮绿框单位后，点击/拖向前线推进，或点击/拖向红框敌军与敌方总部发动攻击。右键或 ESC 取消选择；空格/回车结束回合；M 静音；L 战报。</p>'+
    '<p><b style="color:var(--brass2)">局域网联机</b>：双击目录里的「开始KARDS联机.command」自动启动服务端并打开网页，同一 Wi-Fi 的朋友打开页面显示的局域网网址或邀请链接即可立即对战！关闭所有网页 5 秒后服务端会自动退出。</p>'+
    '<p><b style="color:var(--brass2)">基本规则</b>：每方 38 张卡组 + 20 HP 总部。指挥点每回合 +1（上限 12）并补满；打牌、移动、攻击均需消耗指挥点。手牌上限 9 张，牌库抽空将受到递增疲劳伤害。</p>'+
    '<p><b style="color:var(--brass2)">三大战线</b>：敌方支援线（4格）↔ 共享前线（5格）↔ 我方支援线（4格）。前线同一时刻仅能由一方控制。地面单位在支援线只能攻击前线，推进至前线后可攻击敌方支援线与总部；火炮与轰炸机可无视站位远程打击任意区域且通常不受反击（轰炸机遭遇战斗机除外）。</p>'+
    '<p><b style="color:var(--brass2)">交战结算</b>：普通单位同时造成伤害，即使阵亡也能反击。伏击先结算防守方伤害，若攻击者阵亡则无法还击。免反击的攻击不触发伏击。护甲完全抵消伤害时，动员保留。</p>'+
    '<p><b style="color:var(--brass2)">兵种行动</b>：步兵每回合移动或攻击 1 次；坦克每回合可移动 + 攻击各 1 次；狂怒单位每回合可行动 2 次。新部署单位需休整 1 回合（具有闪击除外）。</p>'+
    '</div>';
  $('rClose').onclick=function(){$('modal').hidden=true;};
  $('modal').hidden=false;
}

function showAudioModal(){
  var c=AUD?AUD.cfg:{muted:false,master:0.85,bgm:0.42,sfx:0.8,vo:0.9,voMode:'hybrid'};
  $('modalBody').scrollTop=0;
  $('modalBody').innerHTML=
    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><h2>战地音频与配音设置</h2><button class="tbtn" id="aClose">关闭</button></div>'+
    '<div class="mixer-row"><label>主音量</label><input type="range" id="volMaster" min="0" max="1" step="0.02" value="'+c.master+'"><span id="valMaster">'+Math.round(c.master*100)+'%</span></div>'+
    '<div class="mixer-row"><label>背景音乐 (BGM)</label><input type="range" id="volBgm" min="0" max="1" step="0.02" value="'+c.bgm+'"><span id="valBgm">'+Math.round(c.bgm*100)+'%</span></div>'+
    '<div class="mixer-row"><label>战斗音效 (SFX)</label><input type="range" id="volSfx" min="0" max="1" step="0.02" value="'+c.sfx+'"><span id="valSfx">'+Math.round(c.sfx*100)+'%</span></div>'+
    '<div class="mixer-row"><label>指挥官配音</label><input type="range" id="volVo" min="0" max="1" step="0.02" value="'+c.vo+'"><span id="valVo">'+Math.round(c.vo*100)+'%</span></div>'+
    '<div class="mixer-row"><label>配音语言模式</label><select id="selVoMode" style="flex:1;background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:6px;padding:6px 10px">'+
      '<option value="hybrid"'+(c.voMode==='hybrid'?' selected':'')+'>双语混合（阵营原声 + 中文战地指挥官）</option>'+
      '<option value="zh"'+(c.voMode==='zh'?' selected':'')+'>纯中文战地指挥官</option>'+
      '<option value="faction"'+(c.voMode==='faction'?' selected':'')+'>纯阵营原声（德/俄/英/美/日）</option>'+
      '<option value="off"'+(c.voMode==='off'?' selected':'')+'>关闭配音</option>'+
    '</select></div>'+
    '<div style="display:flex;gap:10px;margin-top:16px;justify-content:flex-end">'+
      '<button class="tbtn" id="mixMute">'+(c.muted?'恢复声音':'全部静音')+'</button><button class="tbtn" id="btnTestSfx">试听炮击音效</button>'+
      '<button class="tbtn" id="btnTestVo">试听电台配音</button>'+
    '</div>';
  $('aClose').onclick=function(){$('modal').hidden=true;};
  [['Master','master'],['Bgm','bgm'],['Sfx','sfx'],['Vo','vo']].forEach(function(pair){
    $('vol'+pair[0]).oninput=function(e){
      var v=parseFloat(e.target.value);
      $('val'+pair[0]).textContent=Math.round(v*100)+'%';
      if(AUD)AUD.setVolume(pair[1],v);
    };
  });
  $('selVoMode').onchange=function(e){if(AUD)AUD.setVoMode(e.target.value);};
  $('mixMute').onclick=function(){if(AUD){this.textContent=AUD.toggleMute()?'恢复声音':'全部静音';syncMuteBtn();}};
  $('btnTestSfx').onclick=function(){if(AUD){AUD.unlock();AUD.sfxAttack('Tank');}};
  $('btnTestVo').onclick=function(){if(AUD){AUD.unlock();AUD.voAction('attack',G.myNation,'Tank',true);}};
  $('modal').hidden=false;
}

var galState={faction:'',type:'',q:''};
function showGallery(){

  var html='<div class="galleryHead"><h2>卡牌图鉴</h2><button class="tbtn" id="gClose">关闭</button></div>'+
    '<div class="gfilters">'+
    '<input class="gsearch" id="gSearch" placeholder="搜索卡名/能力/关键词...">'+
    '<button class="tbtn gf'+(galState.faction===''?' active':'')+'" data-f="">全部阵营</button>';
  ['Germany','Soviet Union','Britain','USA','Japan','France','Italy','Poland'].forEach(function(f){
    html+='<button class="tbtn gf'+(galState.faction===f?' active':'')+'" data-f="'+f+'">'+esc(FTZH[f]||f)+'</button>';
  });
  html+='</div><div class="gfilters">';
  [['','全部类型'],['Infantry','步兵'],['Tank','坦克'],['Artillery','火炮'],['Fighter','战斗机'],['Bomber','轰炸机'],['Order','指令'],['Countermeasure','反制']].forEach(function(t){
    html+='<button class="tbtn gt'+(galState.type===t[0]?' active':'')+'" data-t="'+t[0]+'">'+t[1]+'</button>';
  });
  html+='</div><div id="galleryTotal"></div><div id="ggrid" tabindex="0" aria-label="卡牌列表"></div>';
  $('modalBody').scrollTop=0;
  $('modalBody').innerHTML=html;
  $('gSearch').value=galState.q;
  $('ggrid').addEventListener('scroll',function(){$('tooltip').hidden=true;},{passive:true});
  $('gClose').onclick=function(){$('tooltip').hidden=true;$('modal').hidden=true;};
  $('gSearch').oninput=function(e){galState.q=e.target.value.trim().toLowerCase();drawGallery();};
  $('modalBody').querySelectorAll('.gf').forEach(function(b){
    b.onclick=function(){
      galState.faction=b.dataset.f;
      $('modalBody').querySelectorAll('.gf').forEach(function(x){x.classList.remove('active');});
      b.classList.add('active');drawGallery();
    };
  });
  $('modalBody').querySelectorAll('.gt').forEach(function(b){
    b.onclick=function(){
      galState.type=b.dataset.t;
      $('modalBody').querySelectorAll('.gt').forEach(function(x){x.classList.remove('active');});
      b.classList.add('active');drawGallery();
    };
  });
  drawGallery();
  $('modal').hidden=false;
}
function drawGallery(){
  var g=$('ggrid');if(!g)return;
  $('tooltip').hidden=true;
  g.scrollTop=0;g.innerHTML='';
  var count=0;
  Object.keys(KARDS_DATA.cards).forEach(function(n){
    var c=KARDS_DATA.cards[n];
    if(galState.faction&&c.faction!==galState.faction)return;
    if(galState.type&&c.type!==galState.type&&!(galState.type==='Countermeasure'&&c.type==='Countermeasures'))return;
    if(galState.q){
      var hay=(n+' '+zhN(n)+' '+(c.sp||'')+' '+(c.abilStr||'')).toLowerCase();
      if(hay.indexOf(galState.q)<0)return;
    }
    count++;
    var d=document.createElement('div');d.className='gcard';
    var img=imgURL(n);
    d.innerHTML='<div class="gimg" style="'+(img?'background-image:url(\''+img+'\')':'background:linear-gradient(160deg,#33401f,#191f10)')+'"></div>'+
      '<div class="gn">'+esc(zhN(n))+'</div>'+
      '<div class="gs">'+(TYPE_ICON[c.type]||'')+' '+esc(FTZH[c.faction]||c.faction)+' · 费'+c.cost+(ENG.isUnitCard(c)?' · '+c.atk+'/'+c.hp:'')+'</div>';
    bindTip(d,n,null);
    g.appendChild(d);
  });
  $('galleryTotal').textContent=count+' 张';
  if(!count)g.innerHTML='<div style="color:var(--ink2);padding:20px">未找到符合条件的卡牌</div>';
}

function syncMuteBtn(){
  var bm=$('btnMute');if(!bm||!AUD)return;
  bm.textContent=AUD.cfg.muted?'恢复声音':'静音';
  if($('mixMute'))$('mixMute').textContent=AUD.cfg.muted?'恢复声音':'全部静音';
}

function switchMenuTab(isLan){
  $('menu').classList.toggle('online',isLan);
  $('tabSingle').classList.toggle('active',!isLan);
  $('tabLan').classList.toggle('active',isLan);
  $('singleSetup').hidden=isLan;
  $('lanSetup').hidden=!isLan;
  if(isLan){
    detectLanServer();
    clearInterval(G.lan.pollTimer);
    G.lan.pollTimer=setInterval(function(){if(!$('lanSetup').hidden&&!$('menu').hidden&&$('lanWaitView').hidden)refreshRooms();},3000);
  }else{
    clearInterval(G.lan.pollTimer);
  }
}

// Keep the inspection order separate from the shuffled match.
const localDecks=new Map();
function deckKey(id){return 'kards.deck.v1.'+id;}
function selectedDeck(id){
  if(!localDecks.has(id)){
    try{
      const saved=JSON.parse(localStorage.getItem(deckKey(id)));
      if(ENG.validDeck(id,saved,true))localDecks.set(id,saved);
    }catch(e){ /* Storage is optional for local play. */ }
  }
  return localDecks.get(id)||KARDS_DATA.decks[id];
}

function mountBuilder(inspect,refresh){
  const dialog=$('builder'), cards=KARDS_DATA.cards, pool=$('supply'), list=$('deckList');
  const query=$('deckQuery'), type=$('deckType');
  let id, draft, available, limit, history, outgoing, incoming;
  const sort=(a,b)=>cards[a].cost-cards[b].cost||zhN(a).localeCompare(zhN(b),'zh');
  const kind=n=>cards[n].type.replace(/^Countermeasures$/,'Countermeasure');
  const tally=n=>draft.filter(v=>v===n).length;
  const dirty=()=>JSON.stringify(draft)!==JSON.stringify(selectedDeck(id));
  function renderPool(){
    const q=query.value.trim().toLowerCase();
    pool.innerHTML=available.map((n,i)=>{
      const c=cards[n];
      if(type.value&&kind(n)!==type.value)return '';
      if(q&&![n,zhN(n),c.sp,c.abilStr].join(' ').toLowerCase().includes(q))return '';
      const stats=ENG.isUnitCard(c)?' · '+c.atk+'/'+c.hp:'';
      const keywords=kwList(c).map(k=>(KWZH[k]||{}).n||k).join(' · ');
      return '<button data-i="'+i+'"><span class="poolArt"><img loading="lazy" src="'+imgURL(n)+'" alt=""><b>'+c.cost+'</b><i></i></span>'+
        '<strong>'+esc(zhN(n))+'</strong><small>'+esc(TYPZH[kind(n)]||kind(n))+stats+'</small>'+
        '<span class="traits">'+esc([keywords,c.sp].filter(Boolean).join('　'))+'</span></button>';
    }).join('')||'<p>没有符合条件的卡牌</p>';
    pool.scrollTop=0;
    updatePool();
  }
  function updatePool(){
    pool.querySelectorAll('button').forEach(btn=>{
      const n=available[btn.dataset.i], count=tally(n);
      btn.querySelector('i').textContent=!ENG.supported(cards[n])?'尚未实现':count?'×'+count:'+';
      btn.classList.toggle('picked',incoming===n);
      btn.disabled=outgoing===n||!ENG.supported(cards[n]);
    });
  }
  function draw(message){
    const full=draft.length===limit;
    $('fillDeck').disabled=full;
    $('emptyDeck').disabled=!draft.length;
    const costs=draft.map(n=>cards[n].cost);
    const low=costs.filter(c=>c<=2).length, high=costs.filter(c=>c>=5).length;
    const units=draft.filter(n=>ENG.isUnitCard(cards[n])).length;
    $('mix').textContent='单位 '+units+'　战术 '+(draft.length-units)+'　│　0–2费 '+low+'　3–4费 '+(draft.length-low-high)+'　5费以上 '+high;
    $('deckSize').textContent=draft.length+' / '+limit;
    const missing=draft.find(n=>!ENG.supported(cards[n]));
    $('saveDeck').disabled=!!missing||!full||!!outgoing||!!incoming;
    $('undoDeck').disabled=!history.length;
    $('inspectDraft').disabled=!draft.length;
    $('abortSwap').hidden=!outgoing&&!incoming;
    const hint=outgoing?'从卡池选一张，换下「'+zhN(outgoing)+'」':
      incoming?'在出战卡组点「换」，换入「'+zhN(incoming)+'」':
      missing?'请替换尚未实现的指令「'+zhN(missing)+'」，再保存出战。':
      full?'点击卡组中的「换」再选新卡，或点「−」移除一张。':'点击卡池添加，还差 '+(limit-draft.length)+' 张。';
    $('deckHint').textContent=message?message+'　'+hint:hint;
    list.innerHTML=[...new Set(draft)].sort(sort).map(n=>{
      const active=n===outgoing;
      return '<div data-i="'+available.indexOf(n)+'" class="'+(active?'picked':'')+'"><b>'+cards[n].cost+'</b><span>'+esc(zhN(n))+'</span><small>×'+tally(n)+'</small>'+
        '<button data-act="swap" '+(incoming===n?'disabled':'')+'>'+(active?'取消':'换')+'</button>'+
        '<button data-act="remove" aria-label="移除一张'+esc(zhN(n)).replace(/"/g,'&quot;')+'">−</button></div>';
    }).join('')||'<p>从卡池选择第一张牌</p>';
    updatePool();
  }
  function cancel(){outgoing=incoming=null;draw();}
  function commit(next,msg){
    history.push(draft);draft=next;
    outgoing=incoming=null;
    draw(msg);
    if(AUD)AUD.sfxCardDraw();
  }
  function replace(oldName,newName){
    const next=draft.slice();
    next[next.indexOf(oldName)]=newName;
    commit(next,zhN(oldName)+' → '+zhN(newName));
  }
  pool.onclick=e=>{
    const btn=e.target.closest('button');if(!btn)return;
    const n=available[btn.dataset.i];
    if(outgoing)return replace(outgoing,n);
    if(draft.length<limit)return commit([...draft,n],'已添加 '+zhN(n));
    incoming=incoming===n?null:n;draw();
  };
  list.onclick=e=>{
    const btn=e.target.closest('button');if(!btn)return;
    const n=available[btn.parentNode.dataset.i];
    if(btn.dataset.act==='remove'){
      const next=draft.slice();next.splice(next.indexOf(n),1);
      return commit(next,'已移除 '+zhN(n));
    }
    if(incoming)return replace(n,incoming);
    outgoing=outgoing===n?null:n;draw();
  };
  function suggest(fill){
    const style=$('plan').value;
    const why={rush:'低费优先，侧重闪击和进攻',balanced:'兼顾前线单位、补牌与解场',control:'优先守护、解场与后期单位'};
    const result=ENG.suggestDeck(id,style,fill?draft:[]);
    commit(result,(fill?'已补 '+(limit-draft.length)+' 张':'已生成整套')+' · '+why[style]+'。');
    list.scrollTop=0;
  }
  $('generateDeck').onclick=()=>suggest(false);
  $('fillDeck').onclick=()=>suggest(true);
  $('emptyDeck').onclick=()=>commit([],'已清空草稿。');
  $('abortSwap').onclick=cancel;
  $('resetDeck').onclick=()=>commit(KARDS_DATA.decks[id].slice(),'已载入预组，保存后生效。');
  $('undoDeck').onclick=()=>{if(history.length){draft=history.pop();cancel();}};
  $('inspectDraft').onclick=()=>inspect(draft);
  $('saveDeck').onclick=()=>{
    if(!ENG.validDeck(id,draft)||incoming||outgoing)return;
    localDecks.set(id,draft.slice());
    let msg='已保存，下一局使用这套卡组';
    try{localStorage.setItem(deckKey(id),JSON.stringify(draft));}
    catch(e){msg='浏览器无法保存，本次打开期间生效';}
    dialog.close();refresh();toast(msg,true);
  };
  $('leaveBuild').onclick=()=>{
    if(!dirty()||confirm('放弃这次未保存的组卡修改？'))dialog.close();
  };
  dialog.oncancel=e=>{e.preventDefault();if(incoming||outgoing)cancel();else $('leaveBuild').onclick();};
  query.oninput=type.onchange=renderPool;
  return f=>{
    id=f.id;draft=selectedDeck(id).slice();limit=KARDS_DATA.decks[id].length;
    history=[];outgoing=incoming=null;
    available=Object.keys(cards).filter(n=>cards[n].faction===id).sort(sort);
    $('buildTitle').textContent=f.zh+' · 我的卡组';
    query.value='';
    type.innerHTML='<option value="">全部类型</option>'+[...new Set(available.map(kind))].map(k=>'<option value="'+k+'">'+esc(TYPZH[k]||k)+'</option>').join('');
    dialog.showModal();renderPool();draw();list.scrollTop=0;
  };
}

function mountReview(menu){
  const dialog=$('review'), preview=$('deckPreview'), rack=$('rack');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let names=[], deck, faction, index=0, origin=null;
  function face(name){
    const c=KARDS_DATA.cards[name];
    const stats=ENG.isUnitCard(c)?c.atk+' / '+c.hp:TYPZH[c.type]||c.type;
    return '<span class="foil" style="--band:'+faction.color+'"><span class="painting">'+artImgHTML(imgURL(name))+'</span>'+
      '<b>'+c.cost+'</b><em>'+faction.emblem+'</em><strong>'+esc(zhN(name))+'</strong><small>'+esc(stats)+'</small></span>';
  }
  function turn(step){
    index=(index+step+names.length)%names.length;
    const name=names[index];
    rack.innerHTML=[-1,0,1].map(offset=>{
      const n=names[(index+offset+names.length)%names.length];
      return '<button class="exhibit" data-step="'+(offset||1)+'" aria-label="'+(offset<0?'上一张':'下一张')+'">'+face(n)+'</button>';
    }).join('');
    $('reviewCount').textContent=faction.zh+'   /   '+(index+1)+' · '+names.length+' 种     ×'+deck.filter(n=>n===name).length;
    $('profile').innerHTML=tipHTML(name);
    $('profile').scrollTop=0;
    if(!reduced.matches && rack.animate){
      Array.from(rack.children).forEach((el,i)=>{
        const from=step?((i+step+3)%3):1;
        const pose=getComputedStyle(rack.children[from]).transform;
        el.animate([{transform:pose,opacity:step&&Math.abs(from-i)<2?1:0},{transform:getComputedStyle(el).transform,opacity:1}],{duration:430,easing:'cubic-bezier(.2,.78,.24,1)'});
      });
    }
    if(AUD){AUD.unlock();AUD.sfxCardDraw();}
  }
  const edit=mountBuilder(cards=>{
    deck=cards;names=[...new Set(deck)];index=0;dialog.showModal();turn(0);
  },()=>refresh(faction,FACTIONS.indexOf(faction)));
  preview.onclick=$('lanBuild').onclick=()=>edit(faction);
  $('exitReview').onclick=()=>dialog.close();
  $('priorCard').onclick=()=>turn(-1);
  $('nextCard').onclick=()=>turn(1);
  dialog.onkeydown=e=>{
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();turn(e.key==='ArrowLeft'?-1:1);}
  };
  rack.onpointerdown=e=>{origin=e.clientX;};
  rack.onpointercancel=()=>{origin=null;};
  rack.onpointerup=e=>{
    if(origin!==null&&Math.abs(e.clientX-origin)>38){
      turn(e.clientX<origin?1:-1);origin=null;
    }
  };
  rack.onclick=e=>{
    const b=e.target.closest('button');
    if(b&&(origin!==null||!e.detail))turn(Number(b.dataset.step));
  };
  function tilt(target,x,y){
    if(reduced.matches)return;
    target.style.setProperty('--yaw',x*18+'deg');
    target.style.setProperty('--pitch',-y*15+'deg');
    target.style.setProperty('--shine',50+x*95+'%');
  }
  for(const target of [preview,rack]){
    target.onpointermove=e=>{
      if(e.pointerType!=='mouse')return;
      const r=target.getBoundingClientRect();
      tilt(target,(e.clientX-r.left)/r.width-.5,(e.clientY-r.top)/r.height-.5);
    };
    target.onpointerleave=()=>tilt(target,0,0);
  }
  return refresh;
  function refresh(f,i){
    faction=f; deck=selectedDeck(f.id);
    const lead=[3,8,0,0,1][i];
    names=Array.from(new Set([deck[lead],...deck]));index=0;
    preview.innerHTML='<span class="fan">'+[1,0,2].map(j=>face(names[j%names.length])).join('')+'</span><span>编辑卡组　·　'+deck.length+' 张</span>';
    menu.style.setProperty('--accent',['#ffb563','#ff8256','#accfff','#ffcd83','#ff8152'][i]);
  };
}

function dealOpeningHand(){
  // Animate the initial nodes only. Selection redraws the hand immediately.
  Array.from($('handzone').children).forEach((el,i)=>{
    el.style.setProperty('--deal',i*60+'ms');
    el.classList.add('dealing');
    el.addEventListener('animationend',()=>el.classList.remove('dealing'),{once:true});
  });
}

function landUnit(ev,isMe){
  const el=document.querySelector('.unit[data-uid="'+ev.uid+'"]');
  if(!el||!el.animate||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const dy=(isMe?1:-1)*(ev.kind==='move'?115:58);
  el.animate([{transform:'perspective(600px) translateY('+dy+'%) rotateX(36deg) scale(1.13)',opacity:.25},
    {transform:'scale(.94)',opacity:1,offset:.72},{transform:'none'}],{duration:350,easing:'ease-out'});
}

function initUI(){
  initAliveHeartbeat();

  var savedNick='';
  try{savedNick=localStorage.getItem('kards_nick')||'';}catch(e){}
  if($('lanNick'))$('lanNick').value=savedNick||('指挥官'+Math.floor(10+Math.random()*89));

  var box=$('factionBtns'),menu=$('menu'),scene=$('scenery'),current=-1;
  const updateReview=mountReview(menu);
  function choose(i){
    i=(i+FACTIONS.length)%FACTIONS.length;
    if(current===i)return;
    current=i;
    var f=FACTIONS[i];
    G.myNation=f.id;
    updateReview(f,i);
    $('nation').textContent=f.zh;
    $('english').textContent=f.en.toUpperCase();
    $('doctrine').textContent=f.desc;
    $('sceneNo').textContent='0'+(i+1);
    Array.from(box.children).forEach(function(b,j){
      b.classList.toggle('selected',j===i);
      b.setAttribute('aria-pressed',j===i);
      scene.children[j].classList.toggle('show',j===i);
    });
    document.body.dataset.scene=i;
    if(menu.querySelector('.brief').animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
      menu.querySelector('.brief').animate([{opacity:0,transform:'translateX(-16px)'},{opacity:1,transform:'none'}],450);
  }
  FACTIONS.forEach(function(f,i){
    var layer=document.createElement('div');
    layer.className='plate p'+i;
    scene.appendChild(layer);
    var b=document.createElement('button');
    b.className='fbtn';
    b.innerHTML='<span aria-hidden="true">'+f.emblem+'</span>'+f.zh;
    b.title=f.desc;
    b.onclick=function(){choose(i);if(AUD)AUD.sfxSelect();};
    b.ondblclick=function(){if(!$('singleSetup').hidden)startGame(f.id);};
    box.appendChild(b);
  });
  choose(0);
  let swipe=null;
  menu.addEventListener('pointerdown',e=>{
    swipe=e.pointerType==='touch'&&!e.target.closest('button,input,select,.lan-panel')?[e.clientX,e.clientY]:null;
  });
  menu.addEventListener('pointercancel',()=>{swipe=null;});
  menu.addEventListener('pointerup',e=>{
    if(!swipe)return;
    const dx=e.clientX-swipe[0],dy=e.clientY-swipe[1];
    swipe=null;
    if(Math.abs(dx)>Math.max(45,Math.abs(dy)*1.5)){
      choose(current+(dx<0?1:-1));
      if(AUD)AUD.sfxSelect();
    }
  });
  for(var j=0;j<44;j++){
    var spark=document.createElement('i');
    spark.style.cssText='left:'+Math.random()*99+'%;bottom:'+Math.random()*55+'%;animation-delay:-'+Math.random()*12+'s;animation-duration:'+(5+Math.random()*8)+'s';
    if(j%3===0)spark.className='near';
    scene.appendChild(spark);
  }
  $('previous').onclick=function(){choose(current-1);};
  $('next').onclick=function(){choose(current+1);};
  if(!document.fullscreenEnabled)$('expand').hidden=true;
  $('expand').onclick=function(){
    (document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(function(){});
  };
  // Try autoplay immediately. A suspended audio context can resume on the
  // first normal game action, even inside a modal or on a touch display.
  if(AUD){
    const startSound=()=>{
      if(!AUD.isRunning())AUD.unlock();
      if(!menu.hidden)AUD.startBgm('menu');
    };
    for(const event of ['pointerdown','touchend','keydown','click']){
      document.addEventListener(event,startSound,{capture:true,passive:true});
    }
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden)startSound();
    });
    startSound();
  }
  menu.addEventListener('click',function(e){
    if(e.target.closest('button:not(.fbtn):not(.dpill)')&&AUD)AUD.sfxSelect();
  },true);
  document.addEventListener('keydown',function(e){
    if(menu.hidden||$('builder').open||$('review').open||!$('modal').hidden||e.target.matches('input,select'))return;
    if(e.key==='ArrowRight'||e.key==='ArrowLeft')choose(current+(e.key==='ArrowRight'?1:-1));
  });
  var lastScroll=0;
  menu.addEventListener('wheel',function(e){
    if(menu.classList.contains('online')||menu.scrollHeight>menu.clientHeight||e.target.closest('select')||Math.abs(e.deltaY)<15||Date.now()-lastScroll<750)return;
    lastScroll=Date.now();choose(current+Math.sign(e.deltaY));
  },{passive:true});
  menu.addEventListener('pointermove',function(e){
    if(e.pointerType!=='mouse'||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    scene.style.setProperty('--drift',(0.5-e.clientX/innerWidth)*64+'px');
    scene.style.transform='translate('+(0.5-e.clientX/innerWidth)*18+'px,'+(0.5-e.clientY/innerHeight)*12+'px)';
  });
  $('tabSingle').onclick=function(){switchMenuTab(false);};
  $('tabLan').onclick=function(){switchMenuTab(true);};
  $('btnCreateRoom').onclick=createLanRoom;
  $('btnJoinCode').onclick=function(){joinLanRoom($('lanJoinCode').value);};
  $('btnRefreshRooms').onclick=refreshRooms;
  $('btnCancelRoom').onclick=leaveLanRoom;
  $('btnEmote').onclick=showEmoteModal;

  $('diffPills').querySelectorAll('.dpill').forEach(function(p){
    p.onclick=function(){
      if(AUD){AUD.unlock();AUD.sfxSelect();}
      G.difficulty=p.dataset.d;
      $('diffPills').querySelectorAll('.dpill').forEach(function(x){x.classList.remove('active');});
      p.classList.add('active');
    };
  });

  $('btnStartBattle').onclick=function(){startGame(G.myNation);};
  $('btnRules').onclick=showRules;$('btnRules2').onclick=showRules;
  $('btnGallery').onclick=showGallery;$('btnGallery2').onclick=showGallery;
  $('btnAudioMenu').onclick=showAudioModal;$('btnAudio').onclick=showAudioModal;
  $('btnMute').onclick=function(){if(AUD){AUD.toggleMute();syncMuteBtn();}};
  syncMuteBtn();

  $('btnMenu').onclick=function(){
    if(G.mode==='lan'&&G.st&&!G.st.over){
      if(!confirm('确定要投降并离开当前联机对战吗？'))return;
      lanAction({action:'surrender'});
    }
    if(G.mode==='lan')leaveLanRoom();
    G.st=null;G.sel=null;G.busy=false;clearArrow();
    $('turnBanner').hidden=$('cardSpotlight').hidden=$('tooltip').hidden=true;
    $('overlay').hidden=true;$('logpanel').hidden=true;$('battle').hidden=true;$('menu').hidden=false;
    if(AUD)AUD.startBgm('menu');
  };
  $('btnLog').onclick=function(){var lp=$('logpanel');lp.hidden=!lp.hidden;if(!lp.hidden)renderLog();};
  $('endTurnBtn').onclick=doEndTurn;

  $('ehq').addEventListener('click',function(e){e.stopPropagation();ehqClick();});
  $('ehq').addEventListener('dragover',function(e){if(G.drag&&G.drag.type==='unit')e.preventDefault();});
  $('ehq').addEventListener('drop',function(e){
    e.preventDefault();e.stopPropagation();clearDropStyles();
    if(G.drag&&G.drag.type==='unit'){
      var uid=G.drag.uid;G.drag=null;
      doAttack(uid,{kind:'hq'});
    }
  });

  $('modal').addEventListener('click',function(e){if(e.target===$('modal'))$('modal').hidden=true;});
  window.addEventListener('resize',fitHandCards);
  document.addEventListener('mousemove',function(e){if(G.arrowOrigin)updateArrow(e.clientX,e.clientY);});
  document.addEventListener('click',function(){if(G.sel){G.sel=null;if(G.st)renderAll();}});
  document.addEventListener('contextmenu',function(e){
    if(G.sel){e.preventDefault();G.sel=null;if(G.st)renderAll();}
  });
  document.addEventListener('keydown',function(e){
    if($('builder').open||$('review').open)return;
    if(e.key!=='Escape'&&e.target&&(e.target.tagName==='INPUT'||e.target.tagName==='SELECT'))return;
    if(e.key==='Escape'){G.sel=null;$('tooltip').hidden=true;$('modal').hidden=true;if(G.st)renderAll();}
    else if(e.key==='m'||e.key==='M'){if(AUD){AUD.toggleMute();syncMuteBtn();}}
    else if(e.key==='l'||e.key==='L'){if(G.st){var lp=$('logpanel');lp.hidden=!lp.hidden;if(!lp.hidden)renderLog();}}
    else if((e.key===' '||e.key==='Enter')&&G.st&&!G.st.over&&G.st.active===ME()&&!G.busy&&$('modal').hidden){
      e.preventDefault();doEndTurn();
    }
  });

  // Auto-open LAN tab if opened via invite link (?room=XXXX)
  try{
    var params=new URLSearchParams(location.search);
    var rCode=(params.get('room')||'').trim().toUpperCase();
    if(rCode){
      switchMenuTab(true);
      $('lanJoinCode').value=rCode;
      toast('已识别房间邀请：'+rCode+'，选好阵营点击「加入房间」即可开战！',true);
    }
  }catch(e){}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initUI);else initUI();
})();
