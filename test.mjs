import {createRequire} from 'module';
import {fileURLToPath} from 'url';
import path from 'path';
import fs from 'fs';
const require=createRequire(import.meta.url);
const D=path.dirname(fileURLToPath(import.meta.url));
const DATA={cards:JSON.parse(fs.readFileSync(D+'/game_cards.json','utf8')),decks:JSON.parse(fs.readFileSync(D+'/game_decks.json','utf8'))};
const api=require(D+'/engine_full.js')(DATA);
const DK=n=>DATA.decks[n];
let pass=0,fail=0;
const T=(n,f)=>{try{f();pass++;console.log('PASS',n);}catch(e){fail++;console.log('FAIL',n,'::',e.message);}};
const A=(c,m)=>{if(!c)throw new Error(m||'assert');};
const mkC=(n,o)=>{DATA.cards[n]=Object.assign({faction:'Germany',type:'Infantry',cost:2,op:1,atk:2,hp:2,img:'',rarity:'',set:'',sp:'',abilStr:'',kws:{},eff:{effects:[],passives:[]}},o);};
const G=(s,f)=>api.newGame({seed:s||9,first:f||0,a:{nation:'Germany',deck:DK('Germany'),name:'A'},b:{nation:'Soviet Union',deck:DK('Soviet Union'),name:'B'}});
const put=(st,i,n,sl,o)=>{const u=api._mk(n,i);if(o)Object.assign(u,o);u.line='sup';u.slot=sl;st.players[i].sup[sl]=u;u.turnsOnField=1;return u;};
const putF=(st,i,n,o)=>{const u=api._mk(n,i);if(o)Object.assign(u,o);u.line='front';st.front.push(u);u.turnsOnField=1;return u;};
const hand=(st,i,ns)=>{api._hand(st,i,ns);};
T('T1 开局',()=>{const st=G();A(st.players[0].hand.length===5);A(st.players[1].hand.length===5);A(st.players[0].credits===1);A(st.players[0].deck.length===33);A(st.players[0].hq.hp===20);});
T('T31 出战卡组数量与阵营校验',()=>{
  for(const id of Object.keys(DATA.decks)){
    const d=DK(id);
    A(api.validDeck(id,d));
    A(!api.validDeck(id,d.slice(1)));
    A(!api.validDeck(id,[...d,d[0]]));
    A(!api.validDeck(id,['missing',...d.slice(1)]));
    A(!api.validDeck(id,[DK(id==='USA'?'Japan':'USA')[0],...d.slice(1)]));
  }
});
T('T32 三种打法与保留手选卡补齐',()=>{
  for(const id of Object.keys(DATA.decks)){
    const low=[];
    for(const mode of ['rush','balanced','control']){
      const d=api.suggestDeck(id,mode,[],()=>.5);
      A(api.validDeck(id,d));
      low.push(d.filter(n=>DATA.cards[n].cost<=2).length);
      const keep=DK(id).slice(0,13);
      const filled=api.suggestDeck(id,mode,keep,()=>.5);
      A(api.validDeck(id,filled)&&keep.length===13&&keep.every((n,i)=>filled[i]===n));
      A(d.every(n=>d.filter(m=>n===m).length<=(DATA.cards[n].rarity==='Elite'?1:2)));
    }
    A(low[0]>low[1]&&low[1]>low[2],id+' fee curve');
  }
});
T('T33 五阵营智能卡组实战',()=>{
  for(const [i,id] of Object.keys(DATA.decks).entries()){
    for(const [j,mode] of ['rush','balanced','control'].entries()){
      const opponent=Object.keys(DATA.decks)[(i+1)%5];
      const st=api.newGame({seed:820+i*3+j,first:j%2,
        a:{nation:id,deck:api.suggestDeck(id,mode,[],()=>.45),name:id},
        b:{nation:opponent,deck:DK(opponent),name:opponent}});
      for(let t=0;!st.over&&t<250;t++){api.aiTurn(st,st.active);api.endTurn(st);}
      A(st.over,id+' '+mode);
    }
  }
});
mkC('TU_BLITZ',{kws:{Blitz:true},abilStr:'Blitz'});
mkC('TU_INF',{});
mkC('TU_TANK',{type:'Tank',atk:3,hp:4,cost:4,op:2});
T('T2 部署费用',()=>{const st=G();hand(st,0,['TU_INF']);api._credits(st,0,5);const r=api.playCard(st,0,0,{slot:0});A(r.ok,JSON.stringify(r));A(st.players[0].credits===3);A(st.players[0].sup[0]);});
T('T3 召唤失调',()=>{const st=G();hand(st,0,['TU_INF']);api._credits(st,0,5);api.playCard(st,0,0,{slot:0});const u=st.players[0].sup[0];A(api.attackTargetsFor(st,0,u).units.length===0);A(!api.canMove(st,0,u));api.endTurn(st);api.endTurn(st);A(api.canMove(st,0,u));});
T('T4 闪击',()=>{const st=G();hand(st,0,['TU_BLITZ']);api._credits(st,0,5);api.playCard(st,0,0,{slot:0});const u=st.players[0].sup[0];const p2=putF(st,1,'TU_INF');A(api.attackTargetsFor(st,0,u).units.indexOf(p2.uid)>=0);});
T('T5 步兵单动作',()=>{const st=G();const u=put(st,0,'TU_INF',0);api._credits(st,0,9);A(api.canMove(st,0,u));A(api.moveUnit(st,0,u.uid).ok);A(api.attacksLeft(u)===0);});
T('T6 坦克双动',()=>{const st=G();const u=put(st,0,'TU_TANK',0);api._credits(st,0,9);A(api.moveUnit(st,0,u.uid).ok);A(u.line==='front');const p2=put(st,1,'TU_INF',0);const t=api.attackTargetsFor(st,0,u);A(t.units.indexOf(p2.uid)>=0);A(t.hq);});
T('T7 前线锁定',()=>{const st=G();putF(st,0,'TU_INF');const s1=put(st,1,'TU_INF',0);api._credits(st,1,5);A(!api.canMove(st,1,s1));putF(st,1,'TU_INF');const s1b=put(st,1,'TU_INF',1);A(api.canMove(st,1,s1b));const st2=G(77);for(let k=0;k<5;k++)putF(st2,k%2,'TU_INF');const s2=put(st2,0,'TU_INF',0);A(!api.canMove(st2,0,s2));});
T('T8 支援打不到HQ',()=>{const st=G();const u=put(st,0,'TU_INF',0);const t=api.attackTargetsFor(st,0,u);A(!t.hq);A(t.units.length===0);});
T('T9 前线打支援与HQ',()=>{const st=G();const u=putF(st,0,'TU_INF');const e=put(st,1,'TU_INF',0);const t=api.attackTargetsFor(st,0,u);A(t.units.indexOf(e.uid)>=0);A(t.hq);});
mkC('TU_GUARD',{kws:{Guard:true},abilStr:'Guard',atk:1,hp:5});
T('T10 守护',()=>{const st=G();const g=put(st,1,'TU_GUARD',0);const e2=put(st,1,'TU_INF',1);const a=putF(st,0,'TU_TANK');const t=api.attackTargetsFor(st,0,a);A(t.units.indexOf(g.uid)>=0&&t.units.indexOf(e2.uid)<0);A(!t.hq);});
mkC('TU_ART',{type:'Artillery',atk:2,hp:3,cost:4,op:1});
T('T11 火炮无反击',()=>{const st=G();const a=putF(st,0,'TU_ART');const d=put(st,1,'TU_INF',0,{hp:4,maxHp:4});A(api.attack(st,0,a.uid,{kind:'unit',uid:d.uid}).ok);A(d.hp===2);A(a.hp===3);});
mkC('TU_BOMB',{type:'Bomber',atk:3,hp:2,cost:5,op:1});
mkC('TU_FIG',{type:'Fighter',atk:2,hp:3,cost:3,op:1});
T('T12 轰炸机',()=>{const st=G();const b=putF(st,0,'TU_BOMB');const inf=put(st,1,'TU_INF',0);api.attack(st,0,b.uid,{kind:'unit',uid:inf.uid});A(b.hp===2);const st2=G();const b2=putF(st2,0,'TU_BOMB');const f2=put(st2,1,'TU_FIG',0,{hp:5,maxHp:5});api.attack(st2,0,b2.uid,{kind:'unit',uid:f2.uid});A(b2.hp===0);});

mkC('TU_SMOKE',{kws:{Smokescreen:true},abilStr:'Smokescreen'});
T('T13 烟幕',()=>{const st=G();const s=put(st,1,'TU_SMOKE',0);const a=putF(st,0,'TU_INF');A(api.attackTargetsFor(st,0,a).units.indexOf(s.uid)<0);s.smoked=true;A(api.attackTargetsFor(st,0,a).units.indexOf(s.uid)>=0);});
mkC('TU_AMB',{kws:{Ambush:true},abilStr:'Ambush',atk:5,hp:2});
T('T14 伏击',()=>{const st=G();const d=put(st,1,'TU_AMB',0);const a=putF(st,0,'TU_INF');a.atk=3;a.hp=3;api.attack(st,0,a.uid,{kind:'unit',uid:d.uid});A(a.dead===true);A(d.hp===2);const st2=G();const d2=put(st2,1,'TU_AMB',0);const a2=putF(st2,0,'TU_INF');a2.atk=9;a2.hp=9;api.attack(st2,0,a2.uid,{kind:'unit',uid:d2.uid});A(d2.dead&&a2.hp===4);});
mkC('TU_SALV',{kws:{Salvage:true},abilStr:'Salvage',atk:4,hp:2});
T('T15 收缴',()=>{const st=G();const s=put(st,0,'TU_SALV',0);const d=putF(st,1,'TU_INF');A(api.attack(st,0,s.uid,{kind:'unit',uid:d.uid}).ok);const tok=st.players[0].hand.find(h=>h.token);A(tok);api._credits(st,0,9);api.playCard(st,0,st.players[0].hand.indexOf(tok),{slot:1});const u2=st.players[0].sup[1];A(u2&&u2.atk===1&&u2.hp===1&&u2.cost<=3);});
T('T16 手牌烧毁',()=>{const st=G();const p=st.players[0];while(p.hand.length<9)api.draw(st,0);const dk=p.deck.length;api.draw(st,0);A(p.hand.length===9);A(p.deck.length===dk-1);});
T('T17 疲劳',()=>{const st=G();const p=st.players[0];p.deck=[];const hp=p.hq.hp;api.draw(st,0);A(p.hq.hp===hp-1);api.draw(st,0);A(p.hq.hp===hp-3);});

mkC('TCM_DMG',{type:'Countermeasure',cost:2,eff:{effects:[{k:'dmgTarget',n:2,zone:'anyEnemy',trigger:'enemyDeploy',phase:'counter'}]}});
T('T18 反制',()=>{const st=G(9,1);hand(st,1,['TCM_DMG']);api._credits(st,1,2);A(api.playCard(st,1,0,{}).ok);A(st.players[1].counters.length===1);api.endTurn(st);hand(st,0,['TU_INF']);api._credits(st,0,5);api.playCard(st,0,0,{slot:0});const u=st.players[0].sup[0];A(!u||u.dead||u.hp<=0);A(st.players[1].counters.length===0);});
mkC('TB_BOND',{kws:{Bond:true},abilStr:'Bond',faction:'France'});
T('T19 协力',()=>{const st=G(3);const hp1=st.players[1].hq.hp;hand(st,0,['TB_BOND']);api._credits(st,0,5);api.playCard(st,0,0,{slot:0});A(st.players[1].hq.hp===hp1-1);hand(st,0,['TB_BOND']);api._credits(st,0,5);api.playCard(st,0,1,{slot:1});A(st.players[1].hq.hp===hp1-1);});
mkC('TMOB',{kws:{Mobilize:true},abilStr:'Mobilize',atk:1,hp:3});
T('T20 动员',()=>{const st=G();const u=put(st,0,'TMOB',0);api.endTurn(st);api.endTurn(st);A(u.atk===2&&u.hp===4);u.damaged=true;delete u.kw.Mobilize;const a0=u.atk;api.endTurn(st);api.endTurn(st);A(u.atk===a0);});
mkC('TPIN',{});
T('T21 压制',()=>{const st=G();const u=put(st,0,'TPIN',0);u.pinnedT=1;putF(st,1,'TU_INF');A(!api.canMove(st,0,u));A(api.attackTargetsFor(st,0,u).units.length===0);api.endTurn(st);A(u.pinnedT===0);});

mkC('TImm',{kws:{Immunity:true},abilStr:'Immunity',atk:1,hp:4});
T('T22 免疫',()=>{const st=G();const u=putF(st,0,'TImm');const d=put(st,1,'TU_INF',0);d.atk=5;api.attack(st,0,u.uid,{kind:'unit',uid:d.uid});A(u.hp===4);});
mkC('THA',{kws:{HeavyArmor:2},abilStr:'Heavy Armor 2',atk:1,hp:6});
T('T23 重甲',()=>{const st=G(9,1);const u=putF(st,0,'THA');const d=put(st,1,'TU_INF',0);d.atk=3;api._credits(st,1,5);api.attack(st,1,d.uid,{kind:'unit',uid:u.uid});A(u.hp===5);});
mkC('TO_DMGHQ',{type:'Order',cost:3,eff:{effects:[{k:'dmgHq',n:3,phase:'play'}]}});
T('T24 指令打HQ',()=>{const st=G();hand(st,0,['TO_DMGHQ']);api._credits(st,0,5);A(api.playCard(st,0,0,{}).ok);A(st.players[1].hq.hp===17);});
T('T25 敌方支援线目标修复',()=>{
  const st=G();
  const mine=put(st,0,'TU_INF',0);
  const foe=put(st,1,'TU_INF',0);
  const eff={k:'dmgTarget',n:2,zone:'enemySupport',phase:'play'};
  const tgts=api.effTargets(st,eff,0,{});
  A(tgts.length===1&&tgts[0].uid===foe.uid,'should target enemy support not own');
  A(!tgts.some(x=>x.uid===mine.uid));
});
T('T26 指令无目标不可空放',()=>{
  const st=G();
  hand(st,0,['From The People']);
  api._credits(st,0,5);
  const r=api.playCard(st,0,0,{});
  A(!r.ok,'should reject targeted order with no target');
  A(st.players[0].hand.length===1);
});
T('T27 溢出伤害 Battery',()=>{
  const st=G();
  const foe=put(st,1,'TU_INF',0,{hp:2,maxHp:2});
  hand(st,0,['Battery']);
  api._credits(st,0,5);
  const r=api.playCard(st,0,0,{target:{kind:'unit',uid:foe.uid}});
  A(r.ok);A(foe.dead);A(st.players[1].hq.hp===18,'2 overkill to HQ');
});
T('T28 奇袭压制或消灭',()=>{
  const st=G();
  const foe=put(st,1,'TU_INF',0,{hp:5,maxHp:5});
  hand(st,0,['Surprise Attack','Surprise Attack']);
  api._credits(st,0,5);
  A(api.playCard(st,0,0,{target:{kind:'unit',uid:foe.uid}}).ok);
  A(foe.pinnedT===1&&!foe.dead);
  A(api.playCard(st,0,0,{target:{kind:'unit',uid:foe.uid}}).ok);
  A(foe.dead);
});
T('T29 101空降师部署指定目标',()=>{
  const st=G();
  const foe=put(st,1,'TU_INF',0,{hp:3,maxHp:3});
  hand(st,0,['101st Airborne']);
  api._credits(st,0,6);
  const r=api.playCard(st,0,0,{slot:0,target:{kind:'unit',uid:foe.uid}});
  A(r.ok);A(foe.hp===1);
});
const target=u=>({kind:'unit',uid:u.uid});
const duel=(st,a,d)=>A(api.attack(st,a.owner,a.uid,target(d)).ok,'attack');
function play(st,name,opt={}){
  const i=st.active;
  hand(st,i,[name]);api._credits(st,i,12);
  const r=api.playCard(st,i,0,opt);A(r.ok,name+' '+r.err);return r;
}
function prepared(name){
  const st=G(99,1);play(st,name);api.endTurn(st);return st;
}
T('T34 双方普通交战，非致命、等血击杀和过量击杀都要反击',()=>{
  for(const i of [0,1])for(const atk of [2,3,5]){
    const st=G(9,i),a=putF(st,i,'TU_INF',{atk,hp:5}),d=put(st,1-i,'TU_INF',0,{hp:3,atk:2});
    api.flushEvents(st);duel(st,a,d);A(a.hp===3&&d.dead===(atk>=3));
    const ev=api.flushEvents(st);A(ev.filter(x=>x.kind==='damage').length===2);
    if(d.dead)A(ev.findIndex(x=>x.kind==='kill')>ev.findIndex(x=>x.kind==='damage'&&x.uid===a.uid));
  }
});
T('T35 同归于尽双方各入弃牌堆一次，前线释放',()=>{
  const st=G(),a=putF(st,0,'TU_INF'),d=put(st,1,'TU_INF',0);
  duel(st,a,d);A(a.dead&&d.dead&&st.front.length===0&&!st.players[1].sup[0]);
  A(st.players.every(p=>p.disc.length===1)&&api.frontOwner(st)===-1);
});
T('T36 伏击首击、免反击优先及第二次普通交战',()=>{
  for(const card of ['TU_ART','TU_BOMB','TU_INF']){
    const st=G(),a=putF(st,0,card,{shockReady:card==='TU_INF'}),d=put(st,1,'TU_AMB',0);
    const hp=a.hp;duel(st,a,d);A(d.dead&&a.hp===hp&&!a.shockReady);
  }
  const st=G(),d=put(st,1,'TU_AMB',0);
  api._credits(st,0,5);duel(st,putF(st,0,'TU_INF'),d);A(d.hp===2);
  duel(st,putF(st,0,'TU_INF'),d);A(d.dead);
});
T('T37 重甲零伤害保留动员，免疫不产生溢出',()=>{
  const st=G(),d=put(st,1,'TMOB',0);d.kw.HeavyArmor=2;
  duel(st,putF(st,0,'TU_INF'),d);A(!d.damaged&&d.kw.Mobilize&&d.hp===3);
  const im=put(st,1,'TImm',1,{hp:1});play(st,'Battery',{target:target(im)});
  A(im.hp===1&&st.players[1].hq.hp===20);
});
T('T38 突破后守护与伏击不再生效',()=>{
  const st=G(),g=put(st,1,'BP-43 Armored Train',0),a=putF(st,0,'TU_INF');
  A(!api.attackTargetsFor(st,0,a).hq);play(st,'Breakthrough');
  A(!g.kw.Guard&&api.attackTargetsFor(st,0,a).hq);
});
T('T39 仅限总部攻击、战斗机拦截和守护例外',()=>{
  const st=G(),b=put(st,0,'Heinkel He 111',0),gun=put(st,0,'TU_ART',1);
  put(st,1,'TU_GUARD',0);A(api.attackTargetsFor(st,0,b).hq&&!api.attackTargetsFor(st,0,b).units.length);
  put(st,1,'TU_FIG',1);A(!api.attackTargetsFor(st,0,b).hq&&api.attackTargetsFor(st,0,gun).hq);
});
T('T40 无效部署、越回合与终局操作不扣费',()=>{
  const st=G(),a=putF(st,0,'TU_INF'),enemy=put(st,1,'TU_INF',0);
  hand(st,0,['M4 Firefly']);api._credits(st,0,10);
  A(!api.playCard(st,0,0,{slot:0,target:target(enemy)}).ok);
  A(!api.playCard(st,0,0,{slot:0.5}).ok);
  A(!api.attack(st,0,a.uid,null).ok&&!api.attack(st,1,enemy.uid,target(a)).ok);
  st.over={winner:1};A(!api.attack(st,0,a.uid,target(enemy)).ok);
  A(st.players[0].hand.length===1&&st.players[0].credits===10);
});
T('T41 部署只消灭敌方空中单位，临时免疫回合结束清除',()=>{
  const st=G(),air=put(st,1,'TU_FIG',0),ground=put(st,1,'TU_INF',1),own=put(st,0,'TU_FIG',0);
  play(st,'Me 262a Schwalbe');A(air.dead&&!ground.dead&&!own.dead);
  own.tempImmuneT=1;api.endTurn(st);A(own.tempImmuneT===0);
});
T('T42 反制只打新部署单位',()=>{
  for(const n of ['Careless Talk','From the Deep']){
    const st=prepared(n),old=put(st,0,'TU_INF',0,{atk:20});
    play(st,'TU_INF',{slot:1});A(!old.dead&&!st.players[0].sup[1]);
  }
});
T('T43 攻击前反制与总部伤害反弹',()=>{
  for(const n of ['Counter Strike','Air Defense','The Merchant Navy','Retaliation','National Fire Service']){
    const st=prepared(n),a=put(st,0,'TU_FIG',0);
    A(api.attack(st,0,a.uid,{kind:'hq'}).ok);
    A(st.players[1].hq.hp===(n==='Retaliation'?18:n==='National Fire Service'?19:20),n);
    A(!st.players[1].counters.length);
    if(n==='Retaliation')A(st.players[0].hq.hp===18);
  }
});
T('T44 指令反制对象与费用门槛',()=>{
  for(const n of ['Ultra','Interception','Secret Operatives','Dowding System']){
    const st=prepared(n),d=put(st,1,'TU_INF',0);
    play(st,'From The People',{target:target(d)});
    if(n==='Dowding System'){A(d.dead&&st.players[1].counters.length===1);continue;}
    A(!d.dead&&d.hp===(n==='Secret Operatives'?4:2),n);
  }
});
T('T45 阵亡触发归属及夺取前线抽牌',()=>{
  const st=prepared('Rescue Mission'),d=put(st,1,'TU_INF',0);
  duel(st,putF(st,0,'TU_INF'),d);A(st.players[1].hand.length===2);
  const s=prepared('Enemy Spotted'),a=put(s,0,'TU_INF',0);
  A(api.moveUnit(s,0,a.uid).ok&&s.players[1].hand.length===3);
});
T('T46 增益对象筛选和限时效果回收',()=>{
  const st=G(),air=put(st,0,'TU_FIG',0),ground=put(st,0,'TU_SMOKE',1);
  play(st,'Supply Drop',{target:target(ground)});A(ground.hp===6&&ground.kw.Guard&&!ground.kw.Smokescreen);
  play(st,'Burst Of Fire',{target:target(air)});A(air.atk===3&&air.kw.Fury);
  api.endTurn(st);A(air.atk===2&&!air.kw.Fury);
});
T('T47 无效果指令不消耗手牌和指挥点',()=>{
  const st=G();hand(st,0,['A Few Good Men']);api._credits(st,0,12);
  A(!api.playCard(st,0,0).ok&&st.players[0].credits===12&&st.players[0].hand.length===1);
  A(!api.legalPlays(st,0).length);
});
T('T48 侦察减费、雷达增援和清空剩余指挥点',()=>{
  for(const n of ['Aerial Reconnaissance','Radar Alert','Stranglehold']){
    const st=prepared(n);hand(st,0,['TU_INF']);hand(st,1,['TO_DMGHQ']);api._credits(st,0,6);
    A(api.playCard(st,0,0,{slot:0}).ok);
    if(n==='Aerial Reconnaissance')A(api.cardCost(st,1,st.players[1].hand[0])===2);
    if(n==='Radar Alert'){
      const c=api.cardOf(st.players[1].hand[1]);A(c.faction==='Britain'&&['Bomber','Fighter'].includes(c.type));
    }
    if(n==='Stranglehold')A(st.players[0].credits===0);
  }
});
T('T49 免反击首次打总部即消耗，重甲回击扣减',()=>{
  const st=G(),u=putF(st,0,'TU_INF',{shockReady:true,hp:5});
  A(api.attack(st,0,u.uid,{kind:'hq'}).ok&&!u.shockReady);
  api.endTurn(st);api.endTurn(st);
  u.kw.HeavyArmor=1;
  duel(st,u,put(st,1,'TU_INF',0));A(u.hp===4);
});
T('T50 限时增益与额外抽牌只结算一次',()=>{
  const st=G(),u=putF(st,0,'TU_INF');
  play(st,'Blitzkrieg');A(api.effAtk(st,u)===5&&api.effOp(st,u)===0);
  play(st,'War Bonds');const size=st.players[0].deck.length;
  api.endTurn(st);A(api.effAtk(st,u)===2&&api.effOp(st,u)===1);
  api.endTurn(st);A(st.players[0].deck.length===size-2);
  api.endTurn(st);api.endTurn(st);A(st.players[0].deck.length===size-3);
});
T('T30 全阵营模拟',()=>{
  const nats=['Germany','USA','Soviet Union','Britain','Japan'];
  for(let i=0;i<nats.length;i++){
    const a=nats[i],b=nats[(i+1)%nats.length];
    const st=api.newGame({seed:500+i,first:i%2,a:{nation:a,deck:DK(a),name:a},b:{nation:b,deck:DK(b),name:b}});
    let guard=0;while(!st.over&&guard++<220){api.aiTurn(st,st.active);api.endTurn(st);}
    A(st.over,'match should finish: '+a+' vs '+b);
  }
});
const N=parseInt(process.argv[2]||'40');
let wins=[0,0],draws=0,maxTurns=0,vio=0;
for(let g=0;g<N;g++){
  try{
    const st=api.newGame({seed:1000+g,first:g%2,a:{nation:'Germany',deck:DK('Germany'),name:'A'},b:{nation:'Soviet Union',deck:DK('Soviet Union'),name:'B'}});
    let guard=0;
    while(!st.over&&guard++<250){api.aiTurn(st,st.active);api.endTurn(st);}
    maxTurns=Math.max(maxTurns,st.turnNo);
    if(!st.over)draws++;else wins[st.over.winner]++;
    for(const u of api.allUnits(st)){if(isNaN(u.hp)||isNaN(u.atk)||u.hp<=0)vio++;}
    if(st.front.length>5)vio++;
    for(const p of st.players){if(p.hand.length>9)vio++;if(p.credits<0||p.credits>20)vio++;}
  }catch(e){fail++;console.log('FAIL sim'+g,'::',e.message);}
}
console.log('SIM games='+N,'winsA='+wins[0],'winsB='+wins[1],'draws='+draws,'maxTurns='+maxTurns,'viol='+vio);
console.log('TOTAL pass='+pass+' fail='+fail);


process.exit(fail>0||vio>0?1:0);
