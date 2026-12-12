'use strict';
function KARDS(DATA){
  var CARDS=DATA.cards, DECKS=DATA.decks;
  var UID=1;
  var EN={
    GROUND:function(t){return t==='Infantry'||t==='Tank';},
    AIR:function(t){return t==='Fighter'||t==='Bomber';},
    UNITTYPES:['Infantry','Tank','Artillery','Fighter','Bomber']
  };
  var TARGETED_KINDS={
    dmgTarget:1, destroy:1, returnHand:1, grantKw:1,
    dmgOverkill:1, dmgSplash:1, upgradeUnit:1, copyFrontUnit:1,
    buffAndKw:1, pinOrDestroy:1, sacrificeAndDmgAll:1, dmgAndPin:1
  };

  function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
  function log(st,msg){st.log.push({t:st.turnNo,msg:msg});if(st.log.length>500)st.log.shift();}
  function emit(st,ev){if(!st.events)st.events=[];ev.t=st.turnNo;st.events.push(ev);if(st.events.length>300)st.events.shift();}
  function flushEvents(st){if(!st||!st.events)return[];var out=st.events.slice();st.events.length=0;return out;}
  function P(st,i){return st.players[i];}
  function opp(i){return 1-i;}
  function cardOf(h){return CARDS[h.card];}
  function isUnitCard(c){return !!c&&EN.UNITTYPES.indexOf(c.type)>=0;}
  function hasPass(u,k){return !!u&&u.passives.some(function(p){return p.k===k;});}
  function getPass(u,k){if(!u)return null;for(var i=0;i<u.passives.length;i++)if(u.passives[i].k===k)return u.passives[i];return null;}
  // mkInst materializes printed and passive keywords; stripping one must persist.
  function hasPassKw(u,k){return !!(u&&u.kw[k]);}

  function needsTarget(eff){
    if(!eff)return false;
    if(TARGETED_KINDS[eff.k])return true;
    if(eff.k==='pin'&&eff.zone!=='allEnemy'&&eff.zone!=='type')return true;
    if(eff.k==='buff'&&(eff.zone==='friendlyTarget'||eff.zone==='enemyTarget'))return true;
    return false;
  }

  function mkInst(name,owner){
    var c=CARDS[name];if(!c)return null;
    var u={uid:UID++,card:name,owner:owner,line:null,slot:-1,
      atk:c.atk|0,hp:c.hp|0,maxHp:c.hp|0,cost:c.cost|0,op:c.op|0,
      printed:{atk:c.atk|0,hp:c.hp|0,op:c.op|0},kw:{},passives:((c.eff&&c.eff.passives)||[]).slice(),
      turnsOnField:0,moved:0,attacked:0,actsUsed:0,smoked:false,ambushT:-1,shockReady:false,
      pinnedT:0,damaged:false,faceDown:false,opMod:0,token:false,dead:false,tempImmuneT:0};
    u.passives.forEach(function(p){
      if(p.k==='kw'){if(p.kw==='HeavyArmor')u.kw.HeavyArmor=p.n||1;else u.kw[p.kw]=true;}
    });
    if(c.kws){for(var k in c.kws)if(c.kws[k])u.kw[k]=c.kws[k];}
    if(u.kw.Shock)u.shockReady=true;

    return u;
  }
  function mkLightInfantry(owner){
    var u={uid:UID++,card:'Light Infantry',owner:owner,line:null,slot:-1,
      atk:1,hp:1,maxHp:1,cost:1,op:0,printed:{atk:1,hp:1,op:0},kw:{},passives:[],
      turnsOnField:0,moved:0,attacked:0,actsUsed:0,smoked:false,ambushT:-1,shockReady:false,
      pinnedT:0,damaged:false,faceDown:false,opMod:0,token:true,dead:false,tempImmuneT:0};
    return u;
  }
  function mkP(cfg,rng){
    var deck=cfg.deck.slice();
    for(var i=deck.length-1;i>0;i--){var j=Math.floor(rng()*(i+1));var t=deck[i];deck[i]=deck[j];deck[j]=t;}
    return {nation:cfg.nation,deck:deck,hand:[],disc:[],sup:[null,null,null,null],
      credits:0,creditMax:0,hq:{hp:20,max:20},bondN:0,fatigueN:0,counters:[],name:cfg.name||'P',
      skipNextGrowth:false,ordersThisTurn:0};
  }
  function newGame(opts){
    var rng=mulberry32(opts.seed||12345);
    var st={turnNo:0,active:opts.first||0,over:null,rng:rng,log:[],events:[],
      difficulty:opts.difficulty||'normal',front:[],players:[mkP(opts.a,rng),mkP(opts.b,rng)]};
    for(var k=0;k<2;k++){for(var d=0;d<(k===st.active?4:5);d++)draw(st,k,true);}
    log(st,'对局开始：'+st.players[0].name+' vs '+st.players[1].name);
    emit(st,{kind:'gameStart',first:st.active,nations:[st.players[0].nation,st.players[1].nation]});
    startTurn(st,st.active);
    return st;
  }
  function draw(st,i,silent){
    var p=P(st,i);
    if(!p.deck.length){
      p.fatigueN++;
      damageHQ(st,i,p.fatigueN,null,'fatigue');
      log(st,p.name+' 牌库耗尽：总部受到 '+p.fatigueN+' 点疲劳伤害');
      return null;
    }
    var name=p.deck.shift();
    if(p.hand.length>=9){
      p.disc.push(name);
      log(st,p.name+' 手牌已满，'+name+' 被烧毁');
      emit(st,{kind:'burn',side:i,card:name});
      return null;
    }
    var h={card:name,owner:i,token:false,costMult:1};
    p.hand.push(h);
    if(!silent){
      emit(st,{kind:'draw',side:i,card:name});
      // Enemy units with onEnemyDrawDmgHq (e.g. 125th Rifle Regiment)
      unitsOf(st,opp(i)).forEach(function(w){
        var pass=getPass(w,'onEnemyDrawDmgHq');
        if(pass&&!st.over){
          damageHQ(st,i,pass.n||1,w,'effect');
          log(st,w.card+'：敌方抽牌，敌方总部受 '+(pass.n||1)+' 点伤害');
        }
      });
    }
    return h;
  }
  function unitsOf(st,i){var r=[];st.front.forEach(function(u){if(u.owner===i&&!u.dead)r.push(u);});st.players[i].sup.forEach(function(u){if(u&&!u.dead)r.push(u);});return r;}
  function allUnits(st){var r=[];st.front.forEach(function(u){if(!u.dead)r.push(u);});[0,1].forEach(function(i){st.players[i].sup.forEach(function(u){if(u&&!u.dead)r.push(u);});});return r;}
  function findUnit(st,uid){var r=allUnits(st);for(var i=0;i<r.length;i++)if(r[i].uid===uid)return r[i];return null;}
  function openSlot(st,i){var s=st.players[i].sup;for(var k=0;k<4;k++)if(!s[k])return k;return -1;}
  function err(m){return {ok:false,err:m};}
  function matchType(pt,ct){if(pt==='Air')return EN.AIR(ct);if(pt==='Ground')return EN.GROUND(ct);return pt===ct;}
  function frontOwner(st){
    for(var i=0;i<st.front.length;i++){if(!st.front[i].dead)return st.front[i].owner;}
    return -1;
  }

  function cardCost(st,i,h){
    var c=cardOf(h);if(!c)return 0;
    var cost=h.token?Math.min(3,c.cost|0):(c.cost|0);
    cost=Math.max(0,cost-(h.discount||0));
    if(h.costMult&&h.costMult>1)cost=Math.min(12,cost*h.costMult);
    if(c.eff&&c.eff.passives){
      c.eff.passives.forEach(function(p){
        if(p.k==='costDiscountEnemyFront'&&frontOwner(st)===opp(i))cost=Math.max(0,cost-(p.n||2));
      });
    }
    if(c.type==='Order'){
      unitsOf(st,i).forEach(function(u){
        var fp=getPass(u,'friendlyOrderCostMod');
        if(fp)cost=Math.max(1,cost+fp.n);
      });
      unitsOf(st,opp(i)).forEach(function(u){
        var ep=getPass(u,'enemyOrderCostMod');
        if(ep)cost=Math.max(0,cost+ep.n);
      });
    }
    return Math.max(0,cost);
  }

  function condOk(st,cond,side,u){
    if(!cond)return true;
    if(cond.ctrlFront&&frontOwner(st)!==side)return false;
    if(cond.controlType){
      var ok=unitsOf(st,side).some(function(x){return CARDS[x.card].type===cond.controlType;});
      if(!ok)return false;
    }
    if(u){
      if(cond.maxCost!=null&&CARDS[u.card].cost>cond.maxCost)return false;
      if(cond.maxAtk!=null&&effAtk(st,u)>cond.maxAtk)return false;
      if(cond.minHp!=null&&u.hp<cond.minHp)return false;
      if(cond.damaged&&!(u.damaged||u.hp<u.maxHp))return false;
      if(cond.type&&CARDS[u.card].type!==cond.type)return false;
    }
    return true;
  }
  function canEffectHit(st,u){
    if(!u||u.dead||u.faceDown)return false;
    if(hasPass(u,'orderImmune'))return false;
    return true;
  }
  function enemyUnitsOn(st,side,zone){
    var foe=opp(side),r=[];
    if(zone==='front'){
      st.front.forEach(function(u){if(u.owner===foe&&!u.dead)r.push(u);});
    }else if(zone==='enemySupport'){
      // FIXED BUG: previously read P(st,side).sup instead of P(st,opp(side)).sup!
      P(st,foe).sup.forEach(function(u){if(u&&!u.dead)r.push(u);});
    }else{
      allUnits(st).forEach(function(u){if(u.owner===foe&&!u.dead)r.push(u);});
    }
    return r;
  }
  function friendlyUnitsOn(st,side,zone){
    var r=[];
    unitsOf(st,side).forEach(function(u){
      if(zone==='front'&&u.line!=='front')return;
      if(zone==='sup'&&u.line!=='sup')return;
      r.push(u);
    });
    return r;
  }
  function effTargets(st,eff,side,ctx){
    var z=eff.zone,out=[];
    var catOk=function(u){
      var c=CARDS[u.card];if(!c)return false;
      if(eff.cat==='ground'&&!EN.GROUND(c.type))return false;
      if(eff.cat==='air'&&!EN.AIR(c.type))return false;
      if(eff.type&&c.type!==eff.type)return false;
      if(eff.zoneWhere&&eff.zoneWhere!==u.line)return false;
      if(eff.requiresFree&&effOp(st,u)!==0)return false;
      if(eff.requiresKw&&!hasPassKw(u,eff.requiresKw))return false;
      if(eff.nation&&c.faction!==eff.nation)return false;
      if(eff.cond&&!condOk(st,eff.cond,side,u))return false;
      if(eff.k==='returnHand'&&hasPass(u,'pinImmune'))return false;
      if(eff.k==='pin'&&hasPass(u,'pinImmune'))return false;
      return true;
    };
    if(z==='anyEnemy'||z==='enemySupport'||z==='front'||z==='enemyTarget'){
      var zKey=z==='front'?'front':(z==='enemySupport'?'enemySupport':'any');
      enemyUnitsOn(st,side,zKey).forEach(function(u){
        if(canEffectHit(st,u)&&catOk(u))out.push({kind:'unit',uid:u.uid});
      });
    }else if(z==='friendlyTarget'||z==='allFriendly'||z==='friendlyFront'){
      var fz=z==='friendlyFront'?'front':'any';
      friendlyUnitsOn(st,side,fz).forEach(function(u){
        if(ctx&&ctx.src&&u.uid===ctx.src.uid&&eff.excludeSelf)return;
        if(catOk(u))out.push({kind:'unit',uid:u.uid});
      });
    }
    if(eff.k==='healHq')out.push({kind:'hq'});
    return out;
  }
  function pickDefault(st,eff,side,ctx){
    var t=effTargets(st,eff,side,ctx||{});
    if(!t.length)return null;
    if(eff.zone==='friendlyTarget'||eff.zone==='allFriendly'||eff.zone==='friendlyFront'){
      var b2=null,bs2=-1e9;
      t.forEach(function(x){
        var u=findUnit(st,x.uid);if(!u)return;
        var s=(eff.k==='upgradeUnit'||eff.k==='sacrificeAndDmgAll')?-(u.atk+u.hp):(u.atk+u.hp);
        if(s>bs2){bs2=s;b2=u;}
      });
      return b2;
    }
    var best=null,bs=-1e9;
    t.forEach(function(x){
      var u=findUnit(st,x.uid);if(!u)return;
      var s=effAtk(st,u)*3+u.hp;
      if(eff.k==='pinOrDestroy'&&u.pinnedT>0)s+=40;
      if(s>bs){bs=s;best=u;}
    });
    return best;
  }
  function resolveTarget(st,eff,side,ctx){
    if(ctx&&ctx.target!=null){
      if(ctx.target.kind==='unit'){
        var u=findUnit(st,ctx.target.uid);
        if(u&&!u.dead)return u;
      }
      return null;
    }
    return pickDefault(st,eff,side,ctx||{});
  }

  function damageHQ(st,victimSide,n,src,kind){
    if(n<=0||st.over)return 0;
    var victim=P(st,victimSide);
    if(unitsOf(st,victimSide).some(function(w){return hasPass(w,'hqImmune');})){
      log(st,victim.name+' 总部免疫伤害！');
      return 0;
    }
    var red=0;
    unitsOf(st,victimSide).forEach(function(w){var p=getPass(w,'hqDmgReduce');if(p)red+=(p.n||1);});
    var dmg=Math.max(0,n-red);
    if(dmg<=0)return 0;
    fireTrigger(st,'beforeHqDamage',{side:victimSide});
    if(victim.limitDamageTurn===st.turnNo)dmg=1;
    victim.hq.hp-=dmg;
    emit(st,{kind:'hqDamage',side:victimSide,n:dmg,hp:victim.hq.hp,srcUid:src?src.uid:null,dmgKind:kind||'combat'});
    checkOver(st);
    if(!st.over){
      // Heinkel He 219 ping (avoid infinite loop by checking src card)
      if(!src||src.card!=='Heinkel He 219'){
        unitsOf(st,victimSide).forEach(function(w){
          var p=getPass(w,'hqDamagedPing');
          if(p&&!st.over){
            log(st,w.card+'：反击打击敌方总部 '+p.n+' 点伤害');
            damageHQ(st,opp(victimSide),p.n,w,'ping');
          }
        });
      }
      fireTrigger(st,'hqDamaged',{side:victimSide,dmg:dmg,src:src});
    }
    return dmg;
  }
  function healHQ(st,side,n){
    if(n<=0)return 0;
    if(allUnits(st).some(function(w){return hasPass(w,'blockHqHeal');})){
      log(st,'鹿儿岛联队在场：总部无法获得防御！');
      return 0;
    }
    var p=P(st,side);
    var before=p.hq.hp;
    p.hq.hp=Math.min(25,p.hq.hp+n);
    var gained=p.hq.hp-before;
    if(gained>0)emit(st,{kind:'hqHeal',side:side,n:gained,hp:p.hq.hp});
    return gained;
  }

  function adjacentUnits(st,u){
    var out=[];
    if(u.line==='front'){
      var idx=st.front.indexOf(u);
      if(idx>0&&st.front[idx-1]&&!st.front[idx-1].dead)out.push(st.front[idx-1]);
      if(idx>=0&&idx<st.front.length-1&&st.front[idx+1]&&!st.front[idx+1].dead)out.push(st.front[idx+1]);
    }else if(u.line==='sup'){
      var sup=P(st,u.owner).sup;
      if(u.slot>0&&sup[u.slot-1]&&!sup[u.slot-1].dead)out.push(sup[u.slot-1]);
      if(u.slot<3&&sup[u.slot+1]&&!sup[u.slot+1].dead)out.push(sup[u.slot+1]);
    }
    return out;
  }

  function execEffect(st,eff,side,ctx){
    ctx=ctx||{};
    if(st.over||!eff||eff.k==='vanilla')return;
    if(eff.cond&&!needsTarget(eff)&&!condOk(st,eff.cond,side,ctx.src))return;
    var me=P(st,side),foe=P(st,opp(side));
    switch(eff.k){
      case 'setBothHQ':me.hq.hp=foe.hq.hp=eff.n;break;
      case 'equalizeHands':{
        const n=Math.min(9,foe.hand.length)-me.hand.length;
        for(let k=0;k<n&&!st.over;k++)draw(st,side);
        break;
      }
      case 'healByUnits':healHQ(st,side,allUnits(st).length);break;
      case 'grow':
        me.creditMax=Math.min(12,me.creditMax+eff.n);
        me.extraDraw=(me.extraDraw||0)+(eff.extraDraw||0);break;
      case 'copyUnitHand':{
        const units=me.hand.filter(h=>isUnitCard(cardOf(h)));
        if(units.length&&me.hand.length<9)me.hand.push({...units[Math.floor(st.rng()*units.length)]});
        break;
      }
      case 'limitDamage':me.limitDamageTurn=st.turnNo;break;
      case 'discountOrders':
        me.hand.forEach(h=>{if(cardOf(h).type==='Order')h.discount=(h.discount||0)+1;});
        break;
      case 'drainCredits':foe.credits=0;break;
      case 'reflect':damageHQ(st,opp(side),ctx.dmg,null,'effect');break;
      case 'rescue':
        for(let i=0;i<2;i++)execEffect(st,{k:'addCard',card:ctx.dead.card},side,ctx);
        break;
      case 'radar':{
        const pool=Object.keys(CARDS).filter(n=>CARDS[n].faction==='Britain'&&EN.AIR(CARDS[n].type));
        const delta=n=>Math.abs(CARDS[n].cost-ctx.unit.cost);
        const min=Math.min(...pool.map(delta));
        const closest=pool.filter(n=>delta(n)===min);
        if(closest.length)execEffect(st,{k:'addCard',card:closest[Math.floor(st.rng()*closest.length)]},side,ctx);
        break;
      }
      case 'airDefense':
        if(EN.AIR(CARDS[ctx.unit.card].type))killUnit(st,ctx.unit,null);
        else dealDamage(st,ctx.unit,3,null,'effect');
        break;
      case 'cancelOrder':
        ctx.order.cancelled=true;
        if(eff.defense){
          const ally=ctx.order.target;
          ally.hp+=eff.defense;ally.maxHp+=eff.defense;
          emit(st,{kind:'buff',uid:ally.uid,a:0,d:eff.defense});
        }
        if(eff.draw)draw(st,side);
        break;
      case 'selfHqDamage':damageHQ(st,side,eff.n,null,'effect');break;
      case 'dmgHq':
        damageHQ(st,opp(side),eff.n||1,ctx.src,'effect');
        log(st,(ctx.label||'效果')+'：敌方总部受到 '+(eff.n||1)+' 点伤害');
        break;
      case 'healHq':{
        var g=healHQ(st,side,eff.n||1);
        if(g>0)log(st,(ctx.label||'效果')+'：总部恢复 '+g+' 点防御');
        break;
      }
      case 'dmgTarget':{
        var u=resolveTarget(st,eff,side,ctx);
        if(u){
          if(ctx.isOrder&&u.owner!==side&&hasPass(u,'onOrderTargetedDraw'))draw(st,u.owner);
          let power=eff.n||1;
          if(eff.airPower&&unitsOf(st,side).some(x=>EN.AIR(CARDS[x.card].type)))power=eff.airPower;
          if(eff.isolatedPower&&!adjacentUnits(st,u).length)power=eff.isolatedPower;
          dealDamage(st,u,power,ctx.src,'effect');
          if(eff.drawOnKill&&u.dead)draw(st,side);
        }
        break;
      }
      case 'dmgAndPin':{
        var up=resolveTarget(st,eff,side,ctx);
        if(up){
          dealDamage(st,up,eff.n||1,ctx.src,'effect');
          if(!up.dead&&!hasPass(up,'pinImmune')){up.pinnedT=1;emit(st,{kind:'pin',uid:up.uid});}
        }
        break;
      }
      case 'dmgOverkill':{
        var uo=resolveTarget(st,eff,side,ctx);
        if(uo){
          if(ctx.isOrder&&uo.owner!==side&&hasPass(uo,'onOrderTargetedDraw'))draw(st,uo.owner);
          const before=uo.hp;
          const over=Math.max(0,dealDamage(st,uo,eff.n||4,ctx.src,'effect')-before);
          if(over>0&&!st.over){
            damageHQ(st,opp(side),over,ctx.src,'effect');
            log(st,(ctx.label||'效果')+'：溢出 '+over+' 点伤害打击敌方总部');
          }
        }
        break;
      }
      case 'dmgSplash':{
        var us=resolveTarget(st,eff,side,ctx);
        if(us){
          if(ctx.isOrder&&us.owner!==side&&hasPass(us,'onOrderTargetedDraw'))draw(st,us.owner);
          var adj=adjacentUnits(st,us);
          dealDamage(st,us,eff.n||3,ctx.src,'effect');
          adj.forEach(function(ax){if(ax.owner!==side&&canEffectHit(st,ax))dealDamage(st,ax,eff.splash||2,ctx.src,'effect');});
        }
        break;
      }
      case 'destroy':{
        var u2=resolveTarget(st,eff,side,ctx);
        if(u2&&condOk(st,eff.cond,side,u2)){
          if(ctx.isOrder&&u2.owner!==side&&hasPass(u2,'onOrderTargetedDraw'))draw(st,u2.owner);
          var prevOwner=u2.owner;
          log(st,(ctx.label||'效果')+'：消灭 '+u2.card);
          killUnit(st,u2,ctx.src);
          if(eff.ownerDraw)draw(st,prevOwner);
        }
        break;
      }
      case 'destroyTriggeredUnit':{
        var tu=ctx.unit||ctx.deployed||ctx.src;
        if(tu&&!tu.dead&&tu.owner!==side){
          log(st,(ctx.label||'反制')+'：消灭 '+tu.card);
          killUnit(st,tu,null);
        }
        break;
      }
      case 'destroyRand':{
        var cands=enemyUnitsOn(st,side,'any').filter(function(x){
          return canEffectHit(st,x)&&condOk(st,eff.cond,side,x);
        });
        if(cands.length){
          var pick=cands[Math.floor(st.rng()*cands.length)];
          log(st,(ctx.label||'效果')+'：随机消灭 '+pick.card);
          killUnit(st,pick,ctx.src);
        }
        break;
      }
      case 'destroyAllDamaged':{
        allUnits(st).slice().forEach(function(x){
          if(x===ctx.src||x.dead)return;
          if(x.damaged||x.hp<x.maxHp){
            log(st,(ctx.label||'效果')+'：消灭受伤单位 '+x.card);
            killUnit(st,x,ctx.src);
          }
        });
        break;
      }
      case 'dmgAll':{
        allUnits(st).slice().forEach(function(x){
          if(x.owner===side||x.dead)return;
          if(eff.zone==='enemySupport'&&x.line!=='sup')return;
          if(eff.zone==='front'&&x.line!=='front')return;
          if(eff.cat==='ground'&&!EN.GROUND(CARDS[x.card].type))return;
          if(eff.cat==='air'&&!EN.AIR(CARDS[x.card].type))return;
          if(eff.cond&&!condOk(st,eff.cond,side,x))return;
          if(!canEffectHit(st,x))return;
          dealDamage(st,x,eff.n||1,ctx.src,'effect');
        });
        break;
      }
      case 'dmgRand':{
        var es=allUnits(st).filter(function(x){return x.owner!==side&&!x.dead&&canEffectHit(st,x);});
        if(es.length)dealDamage(st,es[Math.floor(st.rng()*es.length)],eff.n||1,ctx.src,'effect');
        else damageHQ(st,opp(side),eff.n||1,ctx.src,'effect');
        break;
      }
      case 'dmgType':{
        allUnits(st).slice().forEach(function(x){
          if(x.owner!==side&&!x.dead&&CARDS[x.card].type===eff.type&&canEffectHit(st,x)){
            dealDamage(st,x,eff.n||1,ctx.src,'effect');
          }
        });
        break;
      }
      case 'destroyAll':{
        effTargets(st,eff,side,ctx).forEach(t=>killUnit(st,findUnit(st,t.uid),ctx.src));
        break;
      }
      case 'buff':case 'buffSelf':{
        var list=[];
        if(eff.k==='buffSelf'||eff.zone==='self')list=ctx.src&&!ctx.src.dead?[ctx.src]:[];
        else if(eff.zone==='friendlyTarget'){var t3=resolveTarget(st,eff,side,ctx);if(t3)list=[t3];}
        else if(eff.zone==='allFriendly'||eff.zone==='type'){
          friendlyUnitsOn(st,side,'any').forEach(function(x){
            if(eff.cat==='ground'&&!EN.GROUND(CARDS[x.card].type))return;
            if(eff.cat==='air'&&!EN.AIR(CARDS[x.card].type))return;
            if(eff.type&&CARDS[x.card].type!==eff.type)return;
            if(eff.nation&&CARDS[x.card].faction!==eff.nation)return;
            if(eff.zoneWhere&&x.line!==eff.zoneWhere)return;
            if(eff.exceptNation===CARDS[x.card].faction)return;
            if(eff.damagedOnly&&x.hp>=x.maxHp)return;
            if(eff.card&&x.card!==eff.card)return;
            list.push(x);
          });
        }else if(eff.zone==='enemyTarget'){var t4=resolveTarget(st,eff,side,ctx);if(t4)list=[t4];}
        list.forEach(function(x){
          if(x.faceDown||x.dead)return;
          if(eff.kw)x.kw[eff.kw]=true;
          const a=eff.doubleStats?x.atk:eff.a||0,d=eff.doubleStats?x.hp:eff.d||0;
          if(eff.repair){x.hp=x.maxHp;x.damaged=false;}
          if(eff.zeroOp){x.op=0;x.opMod=0;}
          if(eff.temporary){
            x.turnAttack=(x.turnAttack||0)+a;
            x.turnOp=(x.turnOp||0)+(eff.op||0);
            x.opMod+=eff.op||0;
          }
          if(eff.expire)x.expireTurn=st.turnNo;
          x.atk+=a;x.hp+=d;if(d>0)x.maxHp+=d;
          if(eff.matchHp)x.atk=x.hp;
          emit(st,{kind:'buff',uid:x.uid,a:a,d:d});
          log(st,(ctx.label||'效果')+'：'+x.card+' '+x.atk+'/'+x.hp);
        });
        break;
      }
      case 'buffAndKw':{
        var bk=resolveTarget(st,eff,side,ctx);
        if(bk&&!bk.dead){
          bk.atk+=eff.a||0;bk.hp+=eff.d||0;if((eff.d||0)>0)bk.maxHp+=eff.d;
          if(eff.temporary){
            bk.turnAttack=(bk.turnAttack||0)+(eff.a||0);
            if(eff.kw==='Fury'&&!bk.kw.Fury)bk.turnFury=true;
          }
          if(eff.removeKw)delete bk.kw[eff.removeKw];
          if(eff.kw)bk.kw[eff.kw]=true;
          emit(st,{kind:'buff',uid:bk.uid,a:eff.a||0,d:eff.d||0,kw:eff.kw});
          log(st,(ctx.label||'效果')+'：'+bk.card+' +'+(eff.a||0)+'/+'+(eff.d||0)+(eff.kw?' & '+eff.kw:''));
        }
        break;
      }
      case 'upgradeUnit':{
        var uu=resolveTarget(st,eff,side,ctx);
        if(uu&&uu.owner===side&&!uu.dead){
          var oldC=CARDS[uu.card];
          var targetCost=(oldC.cost|0)+(eff.costBonus||1);
          var oldLine=uu.line,oldSlot=uu.slot;
          killUnit(st,uu,null);
          var pool=Object.keys(CARDS).filter(function(n){
            var cc=CARDS[n];return isUnitCard(cc)&&cc.faction===oldC.faction&&cc.cost===targetCost;
          });
          if(!pool.length)pool=Object.keys(CARDS).filter(function(n){
            var cc=CARDS[n];return isUnitCard(cc)&&cc.faction===oldC.faction&&cc.cost>=targetCost-1;
          });
          if(pool.length){
            var chosen=pool[Math.floor(st.rng()*pool.length)];
            var nu=mkInst(chosen,side);
            if(oldLine==='front'&&st.front.length<5){nu.line='front';st.front.push(nu);}
            else{var sl=oldSlot>=0&&!me.sup[oldSlot]?oldSlot:openSlot(st,side);if(sl>=0){nu.line='sup';nu.slot=sl;me.sup[sl]=nu;}}
            if(nu.line){
              emit(st,{kind:'deploy',side:side,uid:nu.uid,card:nu.card,line:nu.line,slot:nu.slot});
              log(st,(ctx.label||'升级')+'：增援单位 '+chosen+' 进场');
            }
          }
        }
        break;
      }
      case 'copyFrontUnit':{
        var cf=resolveTarget(st,eff,side,ctx);
        if(cf&&cf.owner===side&&!cf.dead){
          var sl2=openSlot(st,side);
          var canFront=st.front.length<5&&(frontOwner(st)===side||st.front.length===0);
          var cp=mkInst(cf.card,side);
          if(eff.grantKw)cp.kw[eff.grantKw]=true;
          if(canFront){cp.line='front';st.front.push(cp);}
          else if(sl2>=0){cp.line='sup';cp.slot=sl2;me.sup[sl2]=cp;}
          if(cp.line){
            emit(st,{kind:'deploy',side:side,uid:cp.uid,card:cp.card,line:cp.line,slot:cp.slot});
            log(st,(ctx.label||'合围')+'：复制了 '+cf.card);
          }
        }
        break;
      }
      case 'sacrificeAndDmgAll':{
        var sac=resolveTarget(st,eff,side,ctx);
        if(sac&&sac.owner===side&&!sac.dead){
          killUnit(st,sac,null);
          allUnits(st).slice().forEach(function(x){
            if(x.owner!==side&&!x.dead&&canEffectHit(st,x))dealDamage(st,x,eff.n||2,null,'effect');
          });
          damageHQ(st,opp(side),eff.n||2,null,'effect');
        }
        break;
      }
      case 'draw':for(var i=0;i<(eff.n||1);i++)draw(st,side);break;
      case 'addCard':{
        if(eff.card&&CARDS[eff.card]&&me.hand.length<9){
          me.hand.push({card:eff.card,owner:side,token:false,costMult:1});
          emit(st,{kind:'draw',side:side,card:eff.card});
          log(st,(ctx.label||'效果')+'：将 '+eff.card+' 加入手牌');
        }
        break;
      }
      case 'gainKredits':me.credits=Math.min(20,me.credits+(eff.n||1));break;
      case 'loseCreditSlot':
        foe.creditMax=Math.max(1,foe.creditMax-(eff.n||1));
        foe.credits=Math.min(foe.credits,foe.creditMax);
        log(st,(ctx.label||'轰炸')+'：敌方失去 '+(eff.n||1)+' 个指挥点槽');
        break;
      case 'freezeEnemyTurn':
        foe.skipNextGrowth=true;
        log(st,(ctx.label||'封锁')+'：敌方下回合不获得指挥点槽也不抽牌');
        break;
      case 'taxEnemyHand':{
        if(foe.hand.length){
          var tk=Math.floor(st.rng()*foe.hand.length);
          foe.hand[tk].costMult=(foe.hand[tk].costMult||1)*2;
          log(st,(ctx.label||'封锁')+'：敌方一张手牌费用翻倍');
        }
        break;
      }
      case 'pin':{
        if(eff.zone==='allEnemy'){
          allUnits(st).forEach(function(x){
            if(x.owner!==side&&!x.dead&&!hasPass(x,'pinImmune')){
              if(eff.cat==='ground'&&!EN.GROUND(CARDS[x.card].type))return;
              if(eff.cat==='air'&&!EN.AIR(CARDS[x.card].type))return;
              x.pinnedT=1;emit(st,{kind:'pin',uid:x.uid});
            }
          });
        }else if(eff.zone==='type'){
          allUnits(st).forEach(function(x){
            if(x.owner!==side&&!x.dead&&!hasPass(x,'pinImmune')&&CARDS[x.card].type===eff.type){
              x.pinnedT=1;emit(st,{kind:'pin',uid:x.uid});
            }
          });
        }else{
          var t5=resolveTarget(st,eff,side,ctx);
          if(t5&&!hasPass(t5,'pinImmune')){
            if(ctx.isOrder&&t5.owner!==side&&hasPass(t5,'onOrderTargetedDraw'))draw(st,t5.owner);
            t5.pinnedT=1;emit(st,{kind:'pin',uid:t5.uid});
          }
        }
        log(st,(ctx.label||'效果')+'：压制目标');
        break;
      }
      case 'pinOrDestroy':{
        var tpod=resolveTarget(st,eff,side,ctx);
        if(tpod&&!tpod.dead){
          if(ctx.isOrder&&tpod.owner!==side&&hasPass(tpod,'onOrderTargetedDraw'))draw(st,tpod.owner);
          if(tpod.pinnedT>0){
            log(st,(ctx.label||'奇袭')+'：消灭已被压制的 '+tpod.card);
            killUnit(st,tpod,ctx.src);
          }else if(!hasPass(tpod,'pinImmune')){
            tpod.pinnedT=1;emit(st,{kind:'pin',uid:tpod.uid});
            log(st,(ctx.label||'奇袭')+'：压制 '+tpod.card);
          }
        }
        break;
      }
      case 'returnHand':{
        var t6=resolveTarget(st,eff,side,ctx);
        if(t6&&!t6.dead&&!hasPass(t6,'pinImmune')){
          var cc=CARDS[t6.card];
          var okcat=(eff.cat==='ground'&&EN.GROUND(cc.type))||(eff.cat==='air'&&EN.AIR(cc.type))||!eff.cat;
          if(okcat){
            if(ctx.isOrder&&t6.owner!==side&&hasPass(t6,'onOrderTargetedDraw'))draw(st,t6.owner);
            removeFromLine(st,t6);
            t6.dead=true;
            var ownerP=P(st,t6.owner);
            if(ownerP.hand.length<9){
              ownerP.hand.push({card:t6.card,owner:t6.owner,token:false,costMult:1});
              log(st,(ctx.label||'效果')+'：'+t6.card+' 被送回手牌');
            }else{
              ownerP.disc.push(t6.card);
              log(st,(ctx.label||'效果')+'：对方手牌已满，'+t6.card+' 被摧毁');
            }
            emit(st,{kind:'returnHand',uid:t6.uid,card:t6.card,owner:t6.owner});
          }
        }
        break;
      }
      case 'discard':{
        for(var j=0;j<(eff.n||1);j++){
          var h=foe.hand;
          if(h.length){var k2=Math.floor(st.rng()*h.length);foe.disc.push(h[k2].card);h.splice(k2,1);log(st,(ctx.label||'效果')+'：敌方随机弃掉一张牌');}
        }
        break;
      }
      case 'discardSelf':{
        for(var j2=0;j2<(eff.n||1);j2++){
          var hs=me.hand;
          if(hs.length){var ks=Math.floor(st.rng()*hs.length);me.disc.push(hs[ks].card);hs.splice(ks,1);log(st,(ctx.label||'代价')+'：你随机弃掉一张手牌');}
        }
        break;
      }
      case 'grantKw':{
        var gl=[];
        if(eff.zone==='allFriendly')gl=friendlyUnitsOn(st,side,'any');
        else if(eff.zone==='type')friendlyUnitsOn(st,side,'any').forEach(function(x){if(CARDS[x.card].type===eff.type)gl.push(x);});
        else{var t7=resolveTarget(st,eff,side,ctx);if(t7)gl=[t7];}
        gl.forEach(function(x){x.kw[eff.kw]=true;emit(st,{kind:'buff',uid:x.uid,kw:eff.kw});});
        break;
      }
      case 'stripKw':{
        allUnits(st).forEach(function(x){
          if(x.owner!==side&&!x.dead){
            (eff.kws||[]).forEach(function(k){delete x.kw[k];});
            if(!eff.keepStats){x.atk=x.printed.atk;x.hp=Math.min(x.hp,x.printed.hp);x.maxHp=x.printed.hp;}
          }
        });
        log(st,(ctx.label||'突破')+'：移除敌方防御关键词');
        break;
      }
    }
  }

  function dealDamage(st,u,n,src,kind){
    if(!u||u.dead||n<=0)return 0;
    if(u.kw.Immunity||u.tempImmuneT>0){log(st,u.card+' 免疫伤害');return 0;}
    if(kind==='effect'){u.damaged=true;if(u.kw.Mobilize)delete u.kw.Mobilize;}
    u.hp-=n;
    if(u.faceDown)u.faceDown=false;
    emit(st,{kind:'damage',uid:u.uid,n:n,hp:u.hp,dmgKind:kind||'effect'});
    if(hasPass(u,'onDamagedHealHq'))healHQ(st,u.owner,n);
    if(u.hp<=0)killUnit(st,u,src);
    return n;
  }

  function killUnit(st,u,src){
    if(!u||u.dead)return;
    removeCasualty(st,u);
    deathEffects(st,u,src);
  }
  function removeCasualty(st,u){
    u.dead=true;
    var oldLine=u.line,oldSlot=u.slot;
    removeFromLine(st,u);
    P(st,u.owner).disc.push(u.card);
    log(st,u.card+' 被消灭');
    emit(st,{kind:'kill',uid:u.uid,card:u.card,owner:u.owner,line:oldLine,slot:oldSlot});

  }
  function deathEffects(st,u,src){
    // Deathrattle: T-60 adds T-34 1942
    var addPass=getPass(u,'onDeathAddCard');
    if(addPass&&CARDS[addPass.card]&&P(st,u.owner).hand.length<9){
      P(st,u.owner).hand.push({card:addPass.card,owner:u.owner,token:false,costMult:1});
      log(st,u.card+' 遗言：将 '+addPass.card+' 加入手牌');
    }
    // 1st Signal Regiment: when another friendly unit dies, deal 1 dmg to enemy HQ
    unitsOf(st,u.owner).forEach(function(w){
      var sp=getPass(w,'onFriendlyDeathDmgHq');
      if(sp&&w!==u&&!st.over){
        damageHQ(st,opp(u.owner),sp.n||1,w,'effect');
        log(st,w.card+'：友军阵亡，敌方总部受 '+(sp.n||1)+' 点伤害');
      }
    });

    fireTrigger(st,'friendlyDestroy',{dead:u,src:src,side:u.owner});
    if(src&&src.owner!==u.owner){
      if(hasPassKw(src,'Salvage')){
        var pp=P(st,src.owner);
        if(pp.hand.length<9){
          pp.hand.push({card:u.card,owner:src.owner,token:true,costMult:1});
          log(st,'收缴：'+src.card+' 收缴了 '+u.card+'（1/1 副本入手）');
        }
      }
      var kd=getPass(src,'onKillDiscard');
      if(kd){
        var foe=P(st,opp(src.owner));
        if(foe.hand.length){
          var dk=Math.floor(st.rng()*foe.hand.length);
          foe.disc.push(foe.hand[dk].card);foe.hand.splice(dk,1);
          log(st,src.card+'：敌方随机弃掉一张牌');
        }
      }
    }
  }
  function removeFromLine(st,u){
    if(u.line==='front'){var i=st.front.indexOf(u);if(i>=0)st.front.splice(i,1);}
    else if(u.line==='sup'){var s=st.players[u.owner].sup;if(s[u.slot]===u)s[u.slot]=null;}
    u.line=null;u.slot=-1;
  }
  function fireTrigger(st,kind,ctx){
    const side=kind.startsWith('enemy')?opp(ctx.side):ctx.side;
    fireTriggerAt(st,side,kind,ctx);
  }
  function fireTriggerAt(st,side,kind,ctx={}){
    const p=P(st,side);
    // Resolve newest first. A reaction can remove a unit or trigger another reaction.
    for(const c of p.counters.slice().reverse()){
      if(st.over)break;
      const idx=p.counters.indexOf(c);
      if(idx<0||c.trigger!==kind)continue;
      const e=c.eff,order=ctx.order,u=ctx.unit;
      if(order){
        if(order.cancelled)break;
        if(e.minCost&&order.cost<e.minCost)continue;
        if(e.targetFriendly&&order.target?.owner!==side)continue;
      }
      if(kind==='enemyStrike'&&(!u||u.dead))break;
      if(e.hqAirOnly&&(!ctx.hq||!['Artillery','Fighter','Bomber'].includes(CARDS[u.card].type)))continue;
      if(u&&u.dead&&(needsTarget(e)||e.k==='destroyTriggeredUnit'))continue;
      const context={...ctx,label:c.card};
      if(u&&needsTarget(e))context.target={kind:'unit',uid:u.uid};
      p.counters.splice(idx,1);p.disc.push(c.card);
      log(st,'反制触发：'+c.card);
      emit(st,{kind:'counterTrigger',side,card:c.card});
      execEffect(st,e,side,context);
    }
  }
  function checkOver(st){
    [0,1].forEach(function(i){
      if(P(st,i).hq.hp<=0&&!st.over){
        st.over={winner:opp(i),reason:'hq'};
        emit(st,{kind:'gameOver',winner:opp(i)});
      }
    });
  }

  // ---------- turn flow ----------
  function startTurn(st,i){
    if(st.over)return;
    st.active=i;st.turnNo++;
    var p=P(st,i);
    p.ordersThisTurn=0;
    var frozen=!!p.skipNextGrowth;
    p.skipNextGrowth=false;
    if(frozen){
      p.credits=p.creditMax;
      log(st,p.name+' 受到封锁：本回合未获得指挥点槽与抽牌');
    }else{
      p.creditMax=Math.min(12,p.creditMax+1);
      p.credits=p.creditMax;
    }
    unitsOf(st,i).forEach(function(u){u.tempImmuneT=0;});
    unitsOf(st,i).forEach(function(u){
      u.moved=0;u.attacked=0;u.actsUsed=0;u.ambushT=-1;u.turnsOnField++;
      if(u.kw.Mobilize&&!u.damaged){
        u.atk+=1;u.hp+=1;u.maxHp+=1;
        emit(st,{kind:'buff',uid:u.uid,a:1,d:1});
        log(st,u.card+' 动员 +1/+1');
      }
      if(hasPass(u,'turnStartFullRepair')&&u.hp<u.maxHp){
        u.hp=u.maxHp;u.damaged=false;
      }
      if(hasPass(u,'turnStartFullRepairBuff')){
        u.hp=u.maxHp+1;u.maxHp+=1;u.atk+=1;u.damaged=false;
        emit(st,{kind:'buff',uid:u.uid,a:1,d:1});
      }
      if(hasPass(u,'turnStartAirImmunity')){
        var airs=unitsOf(st,i).filter(function(a){return EN.AIR(CARDS[a.card].type);});
        if(airs.length){airs[Math.floor(st.rng()*airs.length)].tempImmuneT=1;}
      }
    });
    fireTriggerAt(st,i,'turnStart');
    if(!frozen&&!st.over)draw(st,i);
    while(p.extraDraw>0&&!st.over){p.extraDraw--;draw(st,i);}
    if(st.over)return;
    log(st,'══ 回合 '+st.turnNo+' · '+p.name+' · 指挥点 '+p.credits+'/'+p.creditMax+' ══');
    emit(st,{kind:'turnStart',side:i,turnNo:st.turnNo,credits:p.credits,creditMax:p.creditMax});
  };

  function endTurn(st){
    if(st.over)return;
    var i=st.active;
    unitsOf(st,i).forEach(function(u){if(u.pinnedT>0)u.pinnedT--;
      u.tempImmuneT=0;
      if(u.expireTurn===st.turnNo){killUnit(st,u,null);return;}
      if(u.turnOp){u.opMod-=u.turnOp;u.turnOp=0;}
      if(u.turnAttack){u.atk-=u.turnAttack;u.turnAttack=0;}
      if(u.turnFury){delete u.kw.Fury;u.turnFury=false;}});
    unitsOf(st,i).forEach(function(u){
      if(hasPass(u,'turnEndDrawCtrlFront')&&frontOwner(st)===i){
        draw(st,i);log(st,u.card+'：控制前线，抽一张牌');
      }
      if(hasPass(u,'turnEndSpawnInfantry')){
        var sl=openSlot(st,i);
        if(sl>=0){
          var inf=mkLightInfantry(i);inf.line='sup';inf.slot=sl;P(st,i).sup[sl]=inf;
          emit(st,{kind:'deploy',side:i,uid:inf.uid,card:inf.card,line:'sup',slot:sl});
          log(st,u.card+'：增援 1/1 轻步兵进入支援线');
        }
      }
    });
    fireTriggerAt(st,i,'turnEnd');
    if(st.over)return;
    startTurn(st,opp(i));
  }

  // ---------- play ----------
  function deployEffectOf(c){
    var effs=(c&&c.eff&&c.eff.effects)||[];
    for(var i=0;i<effs.length;i++)if(effs[i].phase==='deploy')return effs[i];
    return null;
  }
  function primaryOrderEffect(c){
    var effs=(c&&c.eff&&c.eff.effects)||[];
    return effs.length?effs[0]:null;
  }

  function playCard(st,i,handIdx,opt){
    if(st.over||st.active!==i)return err('当前无法行动');
    opt=opt||{};
    var p=P(st,i),h=p.hand[handIdx];
    if(!Number.isInteger(handIdx)||!h)return err('没有这张牌');
    var c=cardOf(h);
    var cost=cardCost(st,i,h);
    if(p.credits<cost)return err('指挥点不足（需要 '+cost+'，现有 '+p.credits+'）');
    if(isUnitCard(c)){
      var sl=(opt.slot!=null)?opt.slot:openSlot(st,i);
      if(!Number.isInteger(sl)||sl<0||sl>3||p.sup[sl])return err('支援阵线已满');
      var dep=deployEffectOf(c);
      if(opt.target&&(!dep||!needsTarget(dep)||!effTargets(st,dep,i,{}).some(t=>t.kind===opt.target.kind&&t.uid===opt.target.uid)))return err('部署目标不合法');
      p.hand.splice(handIdx,1);p.credits-=cost;
      var u=mkInst(h.card,i);u.line='sup';u.slot=sl;
      if(h.token){u.token=true;u.atk=1;u.hp=1;u.maxHp=1;u.cost=Math.min(3,c.cost);u.printed={atk:1,hp:1,op:u.cost};}
      if(hasPassKw(u,'Covert')){u.faceDown=true;u.op=1;}
      p.sup[sl]=u;
      log(st,p.name+' 部署 '+h.card+(u.token?'（收缴副本）':'')+(u.faceDown?'（隐蔽）':''));
      emit(st,{kind:'deploy',side:i,uid:u.uid,card:h.card,unitType:c.type,line:'sup',slot:sl});
      onDeploy(st,i,u,c,opt.target||null);
      return {ok:true,uid:u.uid};
    }
    if(c.type==='Order'){
      var eff0=primaryOrderEffect(c);
      if(!eff0)return err('该指令尚未实现，未消耗卡牌和指挥点');
      if(eff0&&eff0.cond&&!needsTarget(eff0)&&!condOk(st,eff0.cond,i,null)){
        return err('不满足指令发动条件');
      }
      if(eff0&&needsTarget(eff0)){
        var valid=effTargets(st,eff0,i,{});
        if(!valid.length)return err('场上没有合法目标');
        if(opt.target){
          var match=valid.some(function(x){return x.kind===opt.target.kind&&x.uid===opt.target.uid;});
          if(!match)return err('该目标不合法');
        }
      }
      p.hand.splice(handIdx,1);p.credits-=cost;
      p.ordersThisTurn++;
      log(st,p.name+' 使用指令：'+h.card);
      emit(st,{kind:'order',side:i,card:h.card,targetUid:opt.target?opt.target.uid:null});
      const order={cost,target:opt.target?findUnit(st,opt.target.uid):null,cancelled:false};
      fireTrigger(st,'enemyOrder',{side:i,order});
      if(!order.cancelled&&!st.over)((c.eff&&c.eff.effects)||[]).forEach(function(e){
        execEffect(st,e,i,{target:opt.target||null,label:h.card,isOrder:true});
      });
      p.disc.push(h.card);
      // Utsunomiya Regiment: when enemy plays an order, deal 2 dmg to enemy HQ
      unitsOf(st,opp(i)).forEach(function(w){
        var op=getPass(w,'onEnemyOrderDmgHq');
        if(op&&!st.over){
          damageHQ(st,i,op.n||2,w,'effect');
          log(st,w.card+'：敌方使用指令，敌方总部受 '+(op.n||2)+' 点伤害');
        }
      });
      return {ok:true};
    }
    if(c.type==='Countermeasure'||c.type==='Countermeasures'){
      p.hand.splice(handIdx,1);p.credits-=cost;
      var e0=((c.eff&&c.eff.effects)||[])[0]||{k:'vanilla',trigger:'enemyDeploy'};
      p.counters.push({card:h.card,trigger:e0.trigger||'enemyDeploy',eff:e0});
      log(st,p.name+' 设置了一张反制指令（面朝下）');
      emit(st,{kind:'counterSet',side:i,card:h.card});
      return {ok:true};
    }
    return err('不可打出');
  }

  function onDeploy(st,i,u,c,target){
    // 15 cm Autokanone: when you deploy a unit, deal 1 dmg to enemy HQ
    unitsOf(st,i).forEach(function(w){
      if(w===u)return;
      var dp=getPass(w,'onFriendlyDeployDmgHq');
      if(dp&&!st.over){
        damageHQ(st,opp(i),dp.n||1,w,'effect');
        log(st,w.card+'：部署支援炮击，敌方总部受 '+(dp.n||1)+' 点伤害');
      }
    });
    if(hasPassKw(u,'Alpine')){
      var n=unitsOf(st,i).filter(function(x){return x!==u&&hasPassKw(x,'Alpine');}).length;
      if(n){u.atk+=n;u.hp+=n;u.maxHp+=n;log(st,'山地：'+u.card+' +'+n+'/+'+n);}
    }
    if(hasPassKw(u,'Bond')){
      var same=unitsOf(st,i).some(function(x){return x!==u&&CARDS[x.card].faction===c.faction;});
      if(!same){
        var d=P(st,i).bondN+1;P(st,i).bondN=d;
        damageHQ(st,opp(i),d,u,'effect');
        log(st,'协力：'+u.card+' 离国作战，敌方总部受 '+d+' 点士气伤害');
      }
    }
    u.passives.forEach(function(p){
      if(p.k==='getsPerType'){
        var types={};unitsOf(st,i).forEach(function(x){if(x!==u&&CARDS[x.card].type!==p.exclude)types[CARDS[x.card].type]=1;});
        var n2=Object.keys(types).length;if(n2){u.atk+=n2;u.hp+=n2;u.maxHp+=n2;}
      }
      if(p.k==='bonusSelfPerType'){
        var t2={};unitsOf(st,i).forEach(function(x){if(x!==u&&CARDS[x.card].type!==p.exclude)t2[CARDS[x.card].type]=1;});
        u.atk+=Object.keys(t2).length;
      }
      if(p.k==='onlyUnit'&&unitsOf(st,i).length===1){u.atk+=p.a;u.hp+=p.d;u.maxHp+=p.d;}
    });
    ((c.eff&&c.eff.effects)||[]).forEach(function(e){
      if(e.phase==='deploy')execEffect(st,e,i,{src:u,label:u.card,target:target||null});
    });
    fireTrigger(st,'enemyDeploy',{deployed:u,unit:u,side:i});
  }

  // ---------- movement & attack ----------
  function sickness(u){return u.turnsOnField===0&&!hasPassKw(u,'Blitz');}
  function budget(u){
    var t=CARDS[u.card].type;
    if(t==='Tank'||hasPass(u,'moveAndAttack'))return{mv:1,at:hasPassKw(u,'Fury')?2:1};
    if(hasPassKw(u,'Fury'))return{tot:2};
    return{tot:1};
  }
  function movesLeft(u){var b=budget(u);if(b.tot!=null)return Math.max(0,b.tot-u.actsUsed);return Math.max(0,b.mv-u.moved);}
  function attacksLeft(u){var b=budget(u);if(b.tot!=null)return Math.max(0,b.tot-u.actsUsed);return Math.max(0,b.at-u.attacked);}
  function effAtk(st,u){
    var a=u.atk;
    var myC=CARDS[u.card];
    unitsOf(st,u.owner).forEach(function(x){
      if(x===u||x.dead)return;
      x.passives.forEach(function(p){
        if(p.k==='auraAtk'&&p.type===myC.type&&(!p.kw||hasPassKw(u,p.kw)))a+=p.n;
        if(p.k==='auraNationGroundAtk'&&myC.faction===p.nation&&EN.GROUND(myC.type))a+=p.n;
      });
    });
    if(hasPass(u,'bonusPerOrderThisTurn'))a+=P(st,u.owner).ordersThisTurn;
    if(hasPass(u,'bonusPerZeroOp')){
      a+=unitsOf(st,u.owner).filter(function(x){return x!==u&&effOp(st,x)===0;}).length;
    }
    return Math.max(0,a);
  }
  function effOp(st,u){
    var o=Math.max(0,u.op+u.opMod);
    unitsOf(st,u.owner).forEach(function(x){
      if(x===u||x.dead)return;
      x.passives.forEach(function(p){if(p.k==='auraOpCost'&&p.type===CARDS[u.card].type)o+=p.n;});
    });
    if(u.faceDown)o=1;
    return Math.max(0,o);
  }
  function canAct(u){return u.pinnedT<=0;}
  function canMove(st,i,u){
    if(u.owner!==i||u.dead||u.line!=='sup')return false;
    if(!canAct(u)||sickness(u))return false;
    if(movesLeft(u)<=0)return false;
    if(P(st,i).credits<effOp(st,u))return false;
    if(st.front.length>=5)return false;
    var mine=st.front.some(function(x){return x.owner===i&&!x.dead;});
    if(st.front.length>0&&!mine)return false;
    return true;
  }
  function moveUnit(st,i,uid){
    if(st.over||st.active!==i)return err('当前无法行动');
    var u=findUnit(st,uid);if(!u)return err('无此单位');
    if(!canMove(st,i,u))return err('无法推进前线');
    var p=P(st,i),oc=effOp(st,u);
    var wasEmpty=st.front.length===0;
    p.credits-=oc;
    removeFromLine(st,u);u.line='front';st.front.push(u);
    u.moved++;if(budget(u).tot!=null)u.actsUsed++;
    if(u.kw.Smokescreen)u.smoked=true;
    if(u.faceDown)u.faceDown=false;
    log(st,p.name+' 的 '+u.card+' 推进前线（花费 '+oc+'）');
    emit(st,{kind:'move',side:i,uid:u.uid,card:u.card,unitType:CARDS[u.card].type,captured:wasEmpty});
    var mh=getPass(u,'onSelfMoveFrontHealHq');
    if(mh)healHQ(st,i,mh.n||2);
    fireTrigger(st,'selfMoveFront',{unit:u,side:i});
    if(wasEmpty)fireTrigger(st,'enemyCapture',{unit:u,side:i});
    fireTrigger(st,'enemyMoveFront',{unit:u,side:i});
    return {ok:true};
  }
  function attackTargetsFor(st,i,u){
    var res={units:[],hq:false};
    if(!u||u.owner!==i||u.dead)return res;
    if(!canAct(u)||sickness(u))return res;
    if(attacksLeft(u)<=0)return res;

    var c=CARDS[u.card],t=c.type,foe=opp(i);
    function lineUnits(line,owner){
      var r=[];
      if(line==='front'){st.front.forEach(function(x){if(x.owner===owner&&!x.dead)r.push(x);});}
      else{P(st,owner).sup.forEach(function(x){if(x&&!x.dead)r.push(x);});}
      return r;
    }
    function guardOn(line){return lineUnits(line,foe).some(function(x){return hasPassKw(x,'Guard');});}
    function addTargets(line){
      if(hasPass(u,'cannotAttackUnits'))return;
      var us=lineUnits(line,foe);
      var hasGuard=us.some(function(x){return hasPassKw(x,'Guard');});
      us.forEach(function(x){
        if(x.kw.Smokescreen&&!x.smoked)return;
        if(hasGuard&&!hasPassKw(x,'Guard')&&t!=='Artillery'&&t!=='Bomber')return;
        if(t==='Bomber'){
          var fs=lineUnits(line,foe).filter(function(y){return CARDS[y.card]&&CARDS[y.card].type==='Fighter';});
          if(fs.length&&(!CARDS[x.card]||CARDS[x.card].type!=='Fighter'))return;
        }
        res.units.push(x.uid);
      });
    }
    if(EN.GROUND(t)){
      if(u.line==='sup')addTargets('front');
      else{addTargets('sup');if(!guardOn('sup'))res.hq=true;}
    }else{
      addTargets('sup');addTargets('front');
      res.hq=t==='Artillery'||t==='Bomber'||!guardOn('sup');
      if(t==='Bomber'&&lineUnits('sup',foe).some(function(x){return CARDS[x.card]&&CARDS[x.card].type==='Fighter';}))res.hq=false;
    }
    var ignoreNoHq=unitsOf(st,i).some(function(w){return hasPass(w,'ignoreCannotAttackHQ');});
    if(hasPass(u,'cannotAttackHQ')&&!ignoreNoHq)res.hq=false;
    return res;
  }
  function haOf(x){return Math.min(3,x.kw.HeavyArmor||0);}
  function hitPow(st,a,dfn,estimate){
    var pow=effAtk(st,a),mm=1;
    a.passives.forEach(function(pass){
      if(dfn&&pass.k==='bonusVs'&&matchType(pass.type,CARDS[dfn.card].type))pow+=pass.n;
      if(dfn&&pass.k==='bonusVsKw'&&hasPassKw(dfn,pass.kw))pow+=pass.n;
      if(dfn&&pass.k==='dmgMultVs'&&matchType(pass.type,CARDS[dfn.card].type))mm=pass.mult;
      if(!dfn&&pass.k==='bonusVsHq')pow+=pass.n;
    });
    if(!estimate&&hasPass(a,'katyushaBonus')&&st.rng()<0.5)pow+=1;
    return {pow:Math.max(0,pow),mm:mm};
  }
  function avoidsCounter(a,d){
    var type=CARDS[a.card].type;
    return a.shockReady||type==='Artillery'||(type==='Bomber'&&CARDS[d.card].type!=='Fighter');
  }
  function combatDamage(st,a,d,estimate){
    if(d.kw.Immunity||d.tempImmuneT>0)return 0;
    var hit=hitPow(st,a,d,estimate),red=getPass(d,'dmgReduce');
    return Math.max(0,Math.floor(hit.pow*hit.mm)-haOf(d)-(red?(red.n||1):0));
  }
  function strike(st,a,d,n){
    d.faceDown=false;
    if(n<=0)return;
    d.hp-=n;d.damaged=true;delete d.kw.Mobilize;
    if(hasPass(a,'deathtouch')&&d.hp>0)d.hp=0;
    emit(st,{kind:'damage',uid:d.uid,n:n,hp:d.hp,dmgKind:'combat'});
    if(hasPass(d,'onDamagedHealHq'))healHQ(st,d.owner,n);
  }
  function attack(st,i,uid,target){
    if(st.over||st.active!==i)return err('当前无法行动');
    var u=findUnit(st,uid);if(!u)return err('无此单位');
    if(!target||!['unit','hq'].includes(target.kind))return err('无效攻击目标');
    var tg=attackTargetsFor(st,i,u);
    if(target.kind==='hq'){if(!tg.hq)return err('无法攻击敌方总部');}
    else if(tg.units.indexOf(target.uid)<0)return err('无法攻击该目标');
    var p=P(st,i),oc=effOp(st,u);
    if(p.credits<oc)return err('指挥点不足（行动需 '+oc+' 点，当前 '+p.credits+'）');
    p.credits-=oc;
    u.attacked++;if(budget(u).tot!=null)u.actsUsed++;
    if(u.kw.Smokescreen)u.smoked=true;
    u.faceDown=false;
    u.passives.forEach(function(pass){if(pass.k==='opCostPerAttack')u.opMod+=pass.n;});

    fireTrigger(st,'enemyStrike',{side:i,unit:u,hq:target.kind==='hq'});
    if(u.dead||st.over)return {ok:true};
    if(target.kind==='hq'){
      u.shockReady=false;
      var dmg=hitPow(st,u,null).pow;
      emit(st,{kind:'attack',side:i,srcUid:u.uid,targetKind:'hq',targetSide:opp(i),unitType:CARDS[u.card].type,card:u.card});
      log(st,p.name+' 的 '+u.card+' 突击敌方总部：'+dmg+' 伤害');
      damageHQ(st,opp(i),dmg,u,'combat');
      if(!st.over){
        unitsOf(st,i).forEach(function(w){
          if(w===u&&hasPass(w,'stukaDiscard')){
            var h=P(st,opp(i)).hand;
            if(h.length){var k3=Math.floor(st.rng()*h.length);P(st,opp(i)).disc.push(h[k3].card);h.splice(k3,1);log(st,'斯图卡俯冲：敌方随机弃掉一张牌');}
          }
        });
        fireTrigger(st,'selfAttack',{unit:u,target:null,side:i});
      }
      return {ok:true};
    }

    var d=findUnit(st,target.uid);if(!d)return err('目标不存在');
    emit(st,{kind:'attack',side:i,srcUid:u.uid,targetKind:'unit',targetUid:d.uid,unitType:CARDS[u.card].type,card:u.card});
    var safe=avoidsCounter(u,d);
    u.shockReady=false;
    var ambush=!safe&&hasPassKw(d,'Ambush')&&d.ambushT!==st.turnNo;
    var back=safe?0:combatDamage(st,d,u);
    if(ambush){
      d.ambushT=st.turnNo;
      strike(st,d,u,back);
      log(st,'伏击：'+d.card+' 先制打击 '+u.card+'，'+back+' 伤害');
    }
    // Only Ambush can prevent the initial blow. Snapshot both values before removals.
    if(u.hp>0){
      var nd=combatDamage(st,u,d);
      strike(st,u,d,nd);
      log(st,p.name+' 的 '+u.card+' 攻击 '+d.card+'：'+nd+' 伤害'+(safe?'（无反击）':''));
      if(!safe&&!ambush){
        strike(st,d,u,back);
        log(st,d.card+' 反击：'+back+' 伤害');
      }
    }
    var fallen=[];
    if(d.hp<=0)fallen.push([d,u]);
    if(u.hp<=0)fallen.push([u,d]);
    fallen.forEach(function(pair){removeCasualty(st,pair[0]);});
    fallen.forEach(function(pair){deathEffects(st,pair[0],pair[1]);});
    fireTrigger(st,'selfAttack',{unit:u,target:d,side:i});
    fireTrigger(st,'enemyAttack',{unit:u,target:d,side:i});
    return {ok:true};
  }

  // ---------- legal info ----------
  function legalPlays(st,i){
    var p=P(st,i),r=[];
    p.hand.forEach(function(h,hi){
      var c=cardOf(h);if(!c)return;
      if(p.credits<cardCost(st,i,h))return;
      if(isUnitCard(c)){if(openSlot(st,i)>=0)r.push({hi:hi,kind:'unit'});}
      else if(c.type==='Order'){
        var eff0=primaryOrderEffect(c);
        if(!eff0)return;
        if(eff0&&eff0.cond&&!needsTarget(eff0)&&!condOk(st,eff0.cond,i,null))return;
        if(eff0&&needsTarget(eff0)&&!effTargets(st,eff0,i,{}).length)return;
        r.push({hi:hi,kind:'Order'});
      }else r.push({hi:hi,kind:c.type});
    });
    return r;
  }
  function legalMoves(st,i){var r=[];unitsOf(st,i).forEach(function(u){if(canMove(st,i,u))r.push(u.uid);});return r;}
  function legalAttacks(st,i){
    var r=[],cr=P(st,i).credits;
    unitsOf(st,i).forEach(function(u){
      if(cr<effOp(st,u))return;
      var t=attackTargetsFor(st,i,u);
      if(t.units.length||t.hq)r.push({uid:u.uid,targets:t});
    });
    return r;
  }
  function unitCanActNow(st,i,u){
    if(!u||u.owner!==i||u.dead)return false;
    if(P(st,i).credits<effOp(st,u))return false;
    if(canMove(st,i,u))return true;
    var t=attackTargetsFor(st,i,u);
    return t.units.length>0||t.hq;
  }

  // ---------- AI ----------
  function aiTurn(st,i){var g=0;while(g++<80&&st.over==null){if(!aiStep(st,i))break;}}
  function aiStep(st,i){
    var p=P(st,i),foe=P(st,opp(i));
    var diff=st.difficulty||'normal';
    var mine=unitsOf(st,i);

    // 1. Check immediate lethal on HQ!
    if(diff!=='easy'){
      var totalHqDmg=0,hqAttackers=[];
      var remCr=p.credits;
      mine.forEach(function(u){
        var tg=attackTargetsFor(st,i,u);
        var oc=effOp(st,u);
        if(tg.hq&&remCr>=oc){
          hqAttackers.push({u:u,oc:oc,dmg:hitPow(st,u,null,true).pow});
          totalHqDmg+=hqAttackers[hqAttackers.length-1].dmg;
          remCr-=oc;
        }
      });
      if(totalHqDmg>=foe.hq.hp&&hqAttackers.length){
        return attack(st,i,hqAttackers[0].u.uid,{kind:'hq'}).ok===true;
      }
    }

    // 2. Smart attacks
    for(var a=0;a<mine.length;a++){
      var u=mine[a];
      var tg=attackTargetsFor(st,i,u);
      if(!tg.units.length&&!tg.hq)continue;
      var oc=effOp(st,u);if(p.credits<oc)continue;
      var best=null;
      tg.units.forEach(function(uid){
        var d=findUnit(st,uid);if(!d)return;
        var dmg=combatDamage(st,u,d,true);
        var noBack=avoidsCounter(u,d);
        var back=noBack?0:combatDamage(st,d,u,true);
        var ambushPen=(hasPassKw(d,'Ambush')&&d.ambushT!==st.turnNo&&back>=u.hp)?-1000:0;
        var sc=effAtk(st,d)*3+d.hp+ambushPen;
        if(hasPassKw(d,'Guard'))sc+=14;
        if(dmg>=d.hp||(hasPass(u,'deathtouch')&&dmg>0))sc+=65-back*2;
        else if(noBack)sc+=22;
        else if(back<u.hp)sc+=8;
        else sc-=28;
        if(sc>0&&(!best||sc>best.sc))best={kind:'unit',uid:uid,sc:sc};
      });
      if(tg.hq){
        var q=hitPow(st,u,null,true).pow;
        var hqsc=q*5+(foe.hq.hp<=8?45:24);
        if(!best||hqsc>best.sc)best={kind:'hq',sc:hqsc};
      }
      if(best){
        var r=attack(st,i,u.uid,best.kind==='hq'?{kind:'hq'}:{kind:'unit',uid:best.uid});
        if(r.ok)return true;
      }
    }

    // 3. Advance to Frontline (FIXED: allow reinforcing frontline when AI already owns it!)
    var fo=frontOwner(st);
    var frontMine=st.front.filter(function(x){return x.owner===i&&!x.dead;}).length;
    var maxFrontPush=diff==='hard'?3:2;
    if((fo===-1||fo===i)&&frontMine<maxFrontPush&&st.front.length<5){
      var cands=mine.filter(function(v){return canMove(st,i,v);});
      cands.sort(function(x,y){
        var tx=CARDS[x.card].type,ty=CARDS[y.card].type;
        var sx=(tx==='Tank'?20:(tx==='Infantry'?12:0))+effAtk(st,x)*2+x.hp+(hasPassKw(x,'Guard')?6:0);
        var sy=(ty==='Tank'?20:(ty==='Infantry'?12:0))+effAtk(st,y)*2+y.hp+(hasPassKw(y,'Guard')?6:0);
        return sy-sx;
      });
      if(cands.length&&(st.turnNo>=2||hasPassKw(cands[0],'Blitz'))){
        var mv=moveUnit(st,i,cands[0].uid);
        if(mv.ok)return true;
      }
    }

    // 4. Play cards (Units, Orders, Countermeasures)
    var plays=legalPlays(st,i);
    if(plays.length){
      plays.sort(function(x,y){return scorePlay(st,i,p.hand[y.hi])-scorePlay(st,i,p.hand[x.hi]);});
      for(var pi=0;pi<plays.length;pi++){
        var pl=plays[pi];
        var h2=p.hand[pl.hi];
        var c2=cardOf(h2);
        if(pl.kind==='unit'){
          var sl=openSlot(st,i);if(sl<0)continue;
          var depEff=deployEffectOf(c2);
          var depTgt=null;
          if(depEff&&needsTarget(depEff)){
            var dt=pickDefault(st,depEff,i,{});
            if(dt)depTgt={kind:'unit',uid:dt.uid};
          }
          if(playCard(st,i,pl.hi,{slot:sl,target:depTgt}).ok)return true;
        }else if(c2.type==='Order'){
          var eff=primaryOrderEffect(c2);
          var tgt=null;
          if(eff&&needsTarget(eff)){
            var u2=pickDefault(st,eff,i,{});
            if(!u2)continue; // Never waste targeted order with no target
            tgt={kind:'unit',uid:u2.uid};
          }
          if(playCard(st,i,pl.hi,{target:tgt}).ok)return true;
        }else{
          if(playCard(st,i,pl.hi,{}).ok)return true;
        }
      }
    }
    return false;
  }
  function scorePlay(st,i,h){
    var c=cardOf(h);var s=0;
    var cost=cardCost(st,i,h);
    if(isUnitCard(c)){
      s=c.atk*1.3+c.hp*1.1+cost*0.5;
      if(hasKwText(c,'Guard'))s+=3;
      if(hasKwText(c,'Blitz')||hasKwText(c,'Fury'))s+=3;
      if(c.type==='Tank'||c.type==='Artillery')s+=2;
    }else if(c.type==='Order'){
      s=6+cost*0.4;
    }else{
      s=4.5;
    }
    return s;
  }
  function hasKwText(c,k){return ((c.abilStr||'').toLowerCase().indexOf(k.toLowerCase())>=0);}

  // The cost buckets are 0–2, 3–4 and 5+. Count retained cards first.
  function suggestDeck(nation,style,keep=[],random=Math.random){
    const plan={
      rush:{curve:[22,13,3],units:30,ground:21},
      balanced:{curve:[15,16,7],units:27,ground:17},
      control:{curve:[11,16,11],units:25,ground:14}
    }[style];
    const result=keep.slice(), limit=DECKS[nation].length;
    const band=c=>c.cost<=2?0:c.cost<=4?1:2;
    const ground=c=>c.type==='Infantry'||c.type==='Tank';
    const counts=new Map(), curve=[0,0,0];
    let units=0, frontline=0, answers=0, draw=0;
    const options=new Map();
    for(const [name,c] of Object.entries(CARDS)){
      if(c.faction!==nation)continue;
      const effects=(c.eff?.effects||[]).map(e=>e.k);
      const unit=isUnitCard(c), kw=c.kws||{};
      const answer=effects.some(e=>/^(dmg(?!Hq)|destroy|pin|returnHand)/.test(e));
      const supply=effects.some(e=>e==='draw'||e==='addCard');
      let score=unit?((c.atk+c.hp*.8)/(c.cost+1)-.18*c.op):(effects.length ? .8 : -4);
      if(style==='rush')score+=(kw.Blitz?3:0)+(kw.Fury?1:0)+(effects.includes('dmgHq')?2:0)+(unit?c.atk/(1+c.cost):0);
      if(style==='control')score+=(kw.Guard?2:0)+(answer?1.4:0)+(c.type==='Artillery'?1:0)+(kw.HeavyArmor?1:0);
      if(style==='balanced')score+=(kw.Guard||kw.Blitz?1:0)+(supply ? .9 : 0);
      options.set(name,{unit,answer,supply,score,ground:ground(c),band:band(c),max:c.rarity==='Elite'?1:2});
    }
    function count(n){
      const o=options.get(n);
      curve[o.band]++;units+=+o.unit;frontline+=+o.ground;answers+=+o.answer;draw+=+o.supply;
      counts.set(n,(counts.get(n)||0)+1);
    }
    result.forEach(count);
    while(result.length<limit){
      const left=limit-result.length;
      let best, high=-Infinity;
      for(const [n,o] of options){
        const used=counts.get(n)||0;
        if(used>=o.max||(!o.unit&&o.score<0))continue;
        const gap=plan.curve[o.band]-curve[o.band];
        let value=o.score+random()*1.55-used*1.6+gap*.25;
        if(gap<=0)value-=14;
        if(o.unit?units>=plan.units:result.length-units>=limit-plan.units)value-=10;
        if(frontline<plan.ground&&o.ground)value+=frontline+left<=plan.ground?10:1.25;
        if(answers<(style==='control'?8:4)&&o.answer)value+=2;
        if(draw<2&&o.supply)value+=1.6;
        if(value>high){best=n;high=value;}
      }
      if(!best)throw new Error('卡池不足');
      result.push(best);count(best);
    }
    return result;
  }

  function supported(c){return !!c&&(isUnitCard(c)||!!primaryOrderEffect(c));}
  function validDeck(nation,deck,allowLegacy=false){
    return typeof nation==='string' && Object.hasOwn(DECKS,nation) &&
      Array.isArray(deck) && deck.length===DECKS[nation].length &&
      Array.from(deck).every(n=>typeof n==='string' && Object.hasOwn(CARDS,n) && CARDS[n].faction===nation && (allowLegacy||supported(CARDS[n])));
  }

  var api={
    supported:supported,validDeck:validDeck,suggestDeck:suggestDeck,
    newGame:newGame,playCard:playCard,moveUnit:moveUnit,attack:attack,endTurn:endTurn,
    startTurn:startTurn,aiTurn:aiTurn,aiStep:aiStep,legalPlays:legalPlays,legalMoves:legalMoves,legalAttacks:legalAttacks,
    unitsOf:unitsOf,allUnits:allUnits,findUnit:findUnit,attackTargetsFor:attackTargetsFor,
    canMove:canMove,effAtk:effAtk,effOp:effOp,cardCost:cardCost,budget:budget,movesLeft:movesLeft,attacksLeft:attacksLeft,
    P:P,opp:opp,cardOf:cardOf,isUnitCard:isUnitCard,effTargets:effTargets,pickDefault:pickDefault,draw:draw,
    needsTarget:needsTarget,deployEffectOf:deployEffectOf,primaryOrderEffect:primaryOrderEffect,
    frontOwner:frontOwner,unitCanActNow:unitCanActNow,flushEvents:flushEvents,
    _mk:function(name,owner){return mkInst(name,owner);},
    _place:function(st,i,slot,u){u.line='sup';u.slot=slot;st.players[i].sup[slot]=u;},
    _placeFront:function(st,u){removeFromLine(st,u);u.line='front';st.front.push(u);},
    _credits:function(st,i,n){P(st,i).credits=n;},
    _hand:function(st,i,names){var p=P(st,i);p.hand=names.map(function(n){return {card:n,owner:i,token:false,costMult:1};});},
    _log:log,version:'2.0'
  };
  return api;
}
if(typeof module!=='undefined'&&module.exports)module.exports=KARDS;
else if(typeof window!=='undefined')window.KARDS=KARDS;
