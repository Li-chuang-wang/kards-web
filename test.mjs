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
const putF=(st,i,n)=>{const u=api._mk(n,i);u.line='front';st.front.push(u);u.turnsOnField=1;return u;};
const hand=(st,i,ns)=>{api._hand(st,i,ns);};
T('T1 开局',()=>{const st=G();A(st.players[0].hand.length===5);A(st.players[1].hand.length===5);A(st.players[0].credits===1);A(st.players[0].deck.length===33);A(st.players[0].hq.hp===20);});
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
T('T18 反制',()=>{const st=G();hand(st,1,['TCM_DMG']);api._credits(st,1,2);A(api.playCard(st,1,0,{}).ok);A(st.players[1].counters.length===1);hand(st,0,['TU_INF']);api._credits(st,0,5);api.playCard(st,0,0,{slot:0});const u=st.players[0].sup[0];A(!u||u.dead||u.hp<=0);A(st.players[1].counters.length===0);});
mkC('TB_BOND',{kws:{Bond:true},abilStr:'Bond',faction:'France'});
T('T19 协力',()=>{const st=G(3);const hp1=st.players[1].hq.hp;hand(st,0,['TB_BOND']);api._credits(st,0,5);api.playCard(st,0,0,{slot:0});A(st.players[1].hq.hp===hp1-1);hand(st,0,['TB_BOND']);api._credits(st,0,5);api.playCard(st,0,1,{slot:1});A(st.players[1].hq.hp===hp1-1);});
mkC('TMOB',{kws:{Mobilize:true},abilStr:'Mobilize',atk:1,hp:3});
T('T20 动员',()=>{const st=G();const u=put(st,0,'TMOB',0);api.endTurn(st);api.endTurn(st);A(u.atk===2&&u.hp===4);u.damaged=true;delete u.kw.Mobilize;const a0=u.atk;api.endTurn(st);api.endTurn(st);A(u.atk===a0);});
mkC('TPIN',{});
T('T21 压制',()=>{const st=G();const u=put(st,0,'TPIN',0);u.pinnedT=1;putF(st,1,'TU_INF');A(!api.canMove(st,0,u));A(api.attackTargetsFor(st,0,u).units.length===0);api.endTurn(st);A(u.pinnedT===0);});

mkC('TImm',{kws:{Immunity:true},abilStr:'Immunity',atk:1,hp:4});
T('T22 免疫',()=>{const st=G();const u=putF(st,0,'TImm');const d=put(st,1,'TU_INF',0);d.atk=5;api.attack(st,0,u.uid,{kind:'unit',uid:d.uid});A(u.hp===4);});
mkC('THA',{kws:{HeavyArmor:2},abilStr:'Heavy Armor 2',atk:1,hp:6});
T('T23 重甲',()=>{const st=G();const u=putF(st,0,'THA');const d=put(st,1,'TU_INF',0);d.atk=3;api._credits(st,1,5);api.attack(st,1,d.uid,{kind:'unit',uid:u.uid});A(u.hp===5);});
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
