(function(){
'use strict';

var NATION_VO={
  'Germany':'de',
  'Soviet Union':'ru',
  'Britain':'gb',
  'USA':'us',
  'Japan':'jp'
};

var cfg={
  muted:false,
  master:0.85,
  bgm:0.42,
  sfx:0.8,
  vo:0.9,
  voMode:'hybrid' // 'hybrid' | 'zh' | 'faction' | 'off'
};
try{
  var saved=JSON.parse(localStorage.getItem('kards_audio_v2')||'null');
  if(saved&&typeof saved==='object')Object.assign(cfg,saved);
}catch(e){}

function saveCfg(){
  try{localStorage.setItem('kards_audio_v2',JSON.stringify(cfg));}catch(e){}
}

var ctx=null,masterG=null,bgmG=null,sfxG=null,noiseBuf=null;
var bgmTimer=null,bgmMode=null,bgmStep=0,tension=0;
var voAudio=null,lastVoTime=0;
var voCache={};

function ensureCtx(){
  if(ctx)return ctx;
  var AC=window.AudioContext||window.webkitAudioContext;
  if(!AC)return null;
  try{ctx=new AC();}catch(e){return null;}
  masterG=ctx.createGain();
  bgmG=ctx.createGain();
  sfxG=ctx.createGain();
  bgmG.connect(masterG);
  sfxG.connect(masterG);
  const compressor=ctx.createDynamicsCompressor();
  compressor.threshold.value=-13;compressor.ratio.value=4;
  masterG.connect(compressor);compressor.connect(ctx.destination);
  masterG.gain.value=cfg.muted?0:cfg.master;
  bgmG.gain.value=cfg.bgm;
  sfxG.gain.value=cfg.sfx;
  ctx.onstatechange=function(){
    if(ctx.state==='running'&&bus)tickBgm();
  };

  // Pre-build reusable 2s white noise buffer
  var len=ctx.sampleRate*2;
  noiseBuf=ctx.createBuffer(1,len,ctx.sampleRate);
  var d=noiseBuf.getChannelData(0);
  for(var i=0;i<len;i++)d[i]=Math.random()*2-1;
  return ctx;
}

function applyGains(){
  if(!ctx)return;
  var m=cfg.muted?0:cfg.master;
  masterG.gain.setTargetAtTime(m,ctx.currentTime,0.03);
  bgmG.gain.setTargetAtTime(cfg.bgm*(ducked?.36:1),ctx.currentTime,0.05);
  sfxG.gain.setTargetAtTime(cfg.sfx,ctx.currentTime,0.03);
  if(voAudio)voAudio.volume=Math.max(0,Math.min(1,(cfg.muted?0:cfg.master)*cfg.vo));
}

// ---------- Low-level synth helpers ----------
function playTone(freq,dur,type,vol,dest,delay,freqEnd){
  var c=ensureCtx();if(!c)return;
  var t=c.currentTime+(delay||0);
  var o=c.createOscillator(),g=c.createGain();
  o.type=type||'sine';
  o.frequency.setValueAtTime(freq,t);
  if(freqEnd)o.frequency.exponentialRampToValueAtTime(Math.max(20,freqEnd),t+dur);
  g.gain.setValueAtTime(0.0001,t);
  g.gain.linearRampToValueAtTime(vol,t+Math.min(0.015,dur*0.2));
  g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  o.connect(g);g.connect(dest||sfxG);
  o.start(t);o.stop(t+dur+0.02);
}

function playNoise(dur,filterType,freq,q,vol,dest,delay,freqEnd){
  var c=ensureCtx();if(!c||!noiseBuf)return;
  var t=c.currentTime+(delay||0);
  var src=c.createBufferSource();src.buffer=noiseBuf;
  var f=c.createBiquadFilter();f.type=filterType||'bandpass';
  f.frequency.setValueAtTime(freq||1000,t);
  if(freqEnd)f.frequency.exponentialRampToValueAtTime(Math.max(40,freqEnd),t+dur);
  f.Q.value=q||1;
  var g=c.createGain();
  g.gain.setValueAtTime(0.0001,t);
  g.gain.linearRampToValueAtTime(vol,t+Math.min(0.01,dur*0.15));
  g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  src.connect(f);f.connect(g);g.connect(dest||sfxG);
  src.start(t,Math.random()*0.6,dur+0.05);
}

function playBrassChord(freqs,dur,vol,dest,delay){
  var c=ensureCtx();if(!c)return;
  var t=c.currentTime+(delay||0);
  var f=c.createBiquadFilter();f.type='lowpass';
  f.frequency.setValueAtTime(750,t);
  f.frequency.linearRampToValueAtTime(1450,t+dur*0.35);
  f.frequency.exponentialRampToValueAtTime(520,t+dur);
  var g=c.createGain();
  g.gain.setValueAtTime(0.0001,t);
  g.gain.linearRampToValueAtTime(vol*.55,t+Math.min(0.18,dur*0.25));
  g.gain.setValueAtTime(vol*.35,t+dur*.7);
  g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  f.connect(g);g.connect(dest||bgmG);
  freqs.forEach(function(fr,idx){
    var o=c.createOscillator();
    o.type=idx===0?'sine':'triangle';
    o.frequency.setValueAtTime(fr,t);
    o.detune.value=(idx%2===0?-5:5);
    o.connect(f);
    o.start(t);o.stop(t+dur+0.05);
  });
}

// ---------- Dynamic WW2 BGM Sequencer ----------
// Two original eight-bar themes. Each row holds a bass, three inner voices
// and a melody in eighth notes. Zero leaves space for the previous note.
const dusk=[
 [38,50,57,65, 69,0,0,67,65,0,64,0],
 [34,53,58,62, 62,0,0,0,0,65,69,0],
 [41,53,57,60, 72,0,0,69,0,0,67,65],
 [36,52,55,62, 67,0,0,0,64,0,0,0],
 [31,50,58,65, 65,0,0,67,70,0,69,0],
 [34,53,58,62, 65,0,62,0,0,0,60,0],
 [33,52,57,61, 64,0,0,0,67,0,61,0],
 [38,50,57,65, 62,0,0,0,0,0,0,0]
];
const march=[
 [38,50,57,62, 62,0,0,0,69,0,0,0],
 [38,50,57,65, 68,0,69,0,65,0,0,0],
 [34,53,58,62, 62,0,0,0,0,0,65,0],
 [36,48,55,64, 67,0,0,64,60,0,0,0],
 [38,50,57,65, 57,0,62,0,65,0,69,0],
 [31,50,55,58, 70,0,0,69,67,0,0,0],
 [34,50,53,58, 65,0,0,0,62,0,0,0],
 [33,49,52,57, 64,0,0,65,64,0,61,0]
];
let bus,nextBeat,ducked=false;
function duck(value){
  ducked=value;
  if(ctx)bgmG.gain.setTargetAtTime(cfg.bgm*(value?.36:1),ctx.currentTime,value?.055:.35);
}
function note(n,t,length,level,attack,pan,soft){
  const g=ctx.createGain(),stereo=ctx.createStereoPanner();
  stereo.pan.value=pan;
  g.connect(stereo);stereo.connect(bus);
  g.gain.setValueAtTime(.00001,t);
  g.gain.linearRampToValueAtTime(level,t+attack);
  g.gain.exponentialRampToValueAtTime(level*.42,t+length*.72);
  g.gain.exponentialRampToValueAtTime(.00001,t+length);
  for(const cents of [-4,4]){
    const o=ctx.createOscillator();
    o.type=soft?'sine':'triangle';
    o.frequency.value=440*Math.pow(2,(n-69)/12);
    o.detune.value=cents;
    o.connect(g);o.start(t);o.stop(t+length+.01);
  }
}
function unlock(){
  const c=ensureCtx();
  if(c&&(c.state==='suspended'||c.state==='interrupted')){
    c.resume().catch(function(){ /* Retry on the next user gesture. */ });
  }
}
function tickBgm(){
  if(!bus||ctx.state!=='running')return;
  const battle=bgmMode==='battle',beat=30/(battle?88+14*tension:66);
  const now=ctx.currentTime;
  if(nextBeat<now)nextBeat=now+.01;
  while(nextBeat<now+.15){
    const t=nextBeat,k=bgmStep%8,bar=Math.floor(bgmStep/8);
    const row=(battle?march:dusk)[bar%8];
    if(!k){
      note(row[0],t,beat*10,.094,.12,0,false);
      for(let i=1;i<=3;i++)note(row[i],t+i*.014,beat*11,.035,beat*1.6,(i-2)*.48,false);
      playNoise(1.25,'lowpass',260,.6,.11,bus,t-now,110);
    }
    const lead=row[k+4];
    if(lead){
      note(lead,t,beat*5,.057,battle?.09:.028,.12,true);
      note(lead+12,t,beat*2,.012,.014,-.25,true);
      if(bar%16>=8)note(lead-12,t+.045,beat*4,.023,.21,-.32,false);
    }
    if(battle){
      if(k%2===0||tension>.5)note(row[[1,2,1,3,1,2,3,2][k]],t,.38,.042,.035,-.22,false);
      if(k===0||k===4||(k===3&&tension>.3)){
        playTone(110,.55,'sine',.27,bus,t-now,43);
        playNoise(.25,'lowpass',620,.8,.14,bus,t-now,130);
      }
      if(k===2||k===6||tension>.6&&k===7)playNoise(.17,'bandpass',1200,.65,.046+tension*.05,bus,t-now,540);
    }else if(bar%16>=8&&k%2)note(row[1+(k%3)]+12,t,1.5,.017,.024,.36,true);
    nextBeat+=beat;bgmStep++;
  }
}
function startBgm(mode){
  if(!ensureCtx()||bgmMode===mode)return;
  stopBgm();
  bgmMode=mode;bgmStep=0;tension=0;
  bus=ctx.createGain();bus.connect(bgmG);
  bus.gain.value=.001;bus.gain.setTargetAtTime(1,ctx.currentTime,.24);
  nextBeat=ctx.currentTime+.03;
  tickBgm();bgmTimer=setInterval(tickBgm,55);
}
function stopBgm(){
  clearInterval(bgmTimer);bgmMode=null;
  if(bus){
    const old=bus;bus=null;
    old.gain.setTargetAtTime(.0001,ctx.currentTime,.18);
    setTimeout(()=>old.disconnect(),1600);
  }
}
function setTension(v){tension=Math.max(0,Math.min(1,v||0));}

// ---------- Tactile WW2 SFX ----------
function sfxHover(){playNoise(0.03,'highpass',2600,0.8,0.05,sfxG,0);}
function sfxSelect(){
  playTone(164,.16,'sine',.16,sfxG,0,84);
  playNoise(.07,'bandpass',760,2,.12,sfxG,.04,340);
  playNoise(0.03,'bandpass',1800,1.5,0.08,sfxG,0);
}
function sfxCardDraw(){playNoise(.14,'bandpass',1000,.8,.15,sfxG,0,3500);playNoise(.08,'lowpass',650,1,.15,sfxG,.09,180);}
function sfxError(){playTone(170,0.12,'sawtooth',0.14,sfxG,0,115);}

function sfxDeploy(unitType){
  if(unitType==='Tank'){
    playTone(95,0.28,'sawtooth',0.22,sfxG,0,58);
    playNoise(0.18,'lowpass',420,1.0,0.22,sfxG,0,180);
    playTone(240,0.08,'square',0.1,sfxG,0.06,120);
  }else if(unitType==='Artillery'){
    playTone(130,0.2,'triangle',0.22,sfxG,0,65);
    playNoise(0.12,'bandpass',900,2,0.18,sfxG,0.04,400);
  }else if(unitType==='Fighter'||unitType==='Bomber'){
    var base=unitType==='Bomber'?115:190;
    playTone(base,0.38,'sawtooth',0.14,sfxG,0,base*1.35);
    playNoise(0.32,'bandpass',800,1.2,0.14,sfxG,0,1600);
  }else{
    // Infantry boots + bolt lock
    playTone(120,0.11,'triangle',0.2,sfxG,0,55);
    playNoise(0.05,'bandpass',2200,2,0.14,sfxG,0.06);
  }
}

function sfxMove(unitType){
  if(unitType==='Tank'){
    playTone(82,0.26,'sawtooth',0.16,sfxG,0,105);
    playNoise(0.22,'lowpass',520,1,0.16,sfxG,0);
  }else{
    playNoise(0.08,'lowpass',600,1,0.14,sfxG,0);
    playNoise(0.08,'lowpass',600,1,0.14,sfxG,0.11);
  }
}

function sfxAttack(unitType){
  if(unitType==='Tank'){
    // Heavy cannon blast + shell ring
    playTone(150,0.32,'triangle',0.35,sfxG,0,32);
    playNoise(0.36,'lowpass',950,0.7,0.34,sfxG,0,140);
    playTone(920,0.16,'sine',0.06,sfxG,0.05,640);
  }else if(unitType==='Artillery'){
    // Launch thump -> descending shell whistle -> explosion
    playTone(110,0.14,'triangle',0.24,sfxG,0,48);
    playTone(1350,0.26,'sine',0.1,sfxG,0.06,380);
    playNoise(0.42,'lowpass',820,0.6,0.36,sfxG,0.24,110);
    playTone(90,0.35,'triangle',0.3,sfxG,0.24,28);
  }else if(unitType==='Fighter'){
    // Rapid autocannon burst
    for(var i=0;i<4;i++){
      playNoise(0.045,'bandpass',1800,1.4,0.22,sfxG,i*0.055,600);
      playTone(260,0.04,'square',0.12,sfxG,i*0.055,95);
    }
  }else if(unitType==='Bomber'){
    // Bomb whistle + heavy blast
    playTone(1100,0.32,'sine',0.12,sfxG,0,260);
    playNoise(0.5,'lowpass',680,0.6,0.38,sfxG,0.22,90);
    playTone(75,0.42,'triangle',0.34,sfxG,0.22,25);
  }else{
    // Infantry rifle burst
    for(var j=0;j<3;j++){
      playNoise(0.04,'bandpass',2100,1.2,0.2,sfxG,j*0.075,700);
      playTone(220,0.035,'triangle',0.14,sfxG,j*0.075,80);
    }
  }
}

function sfxHit(){
  playTone(105,0.18,'triangle',0.26,sfxG,0,38);
  playNoise(0.18,'lowpass',700,0.8,0.22,sfxG,0,160);
}
function sfxKill(){
  playNoise(0.36,'lowpass',620,0.7,0.32,sfxG,0,90);
  playTone(85,0.34,'sawtooth',0.22,sfxG,0,26);
}
function sfxHqHit(){
  playTone(78,0.38,'sawtooth',0.32,sfxG,0,28);
  playNoise(0.36,'lowpass',580,0.8,0.32,sfxG,0,100);
  // Brief war-room alert klaxon
  playTone(460,0.18,'sawtooth',0.11,sfxG,0.06,420);
}
function sfxOrder(){
  // Radio Morse pips + war-room stamp
  playTone(880,0.05,'sine',0.12,sfxG,0);
  playTone(880,0.05,'sine',0.12,sfxG,0.08);
  playTone(1120,0.09,'sine',0.12,sfxG,0.16);
  playTone(130,0.12,'triangle',0.2,sfxG,0.12,55);
}
function sfxCounterSet(){
  playTone(320,0.06,'triangle',0.16,sfxG,0,480);
  playNoise(0.05,'bandpass',2400,2,0.1,sfxG,0.04);
}
function sfxCounterTrigger(){
  playTone(620,0.11,'sawtooth',0.2,sfxG,0,920);
  playTone(920,0.22,'sawtooth',0.2,sfxG,0.11,440);
}
function sfxBuff(){
  playTone(440,0.14,'triangle',0.14,sfxG,0);
  playTone(554.37,0.16,'triangle',0.14,sfxG,0.07);
  playTone(659.25,0.22,'triangle',0.15,sfxG,0.14);
}
function sfxPin(){
  playTone(310,0.08,'square',0.16,sfxG,0,150);
  playNoise(0.09,'bandpass',1600,2.5,0.16,sfxG,0);
}
function sfxTurnStart(isMine){
  if(isMine){
    playBrassChord([293.66,440.00],0.26,0.22,sfxG,0);
    playBrassChord([349.23,587.33],0.42,0.24,sfxG,0.18);
  }else{
    playBrassChord([220.00,261.63],0.38,0.16,sfxG,0);
  }
}
function sfxVictory(){
  stopBgm();
  playBrassChord([261.63,329.63,392.00],0.45,0.24,sfxG,0);
  playBrassChord([293.66,369.99,440.00],0.45,0.24,sfxG,0.38);
  playBrassChord([392.00,493.88,587.33,783.99],1.2,0.28,sfxG,0.78);
}
function sfxDefeat(){
  stopBgm();
  playBrassChord([196.00,233.08,293.66],0.6,0.2,sfxG,0);
  playBrassChord([174.61,207.65,261.63],0.65,0.2,sfxG,0.52);
  playBrassChord([146.83,174.61,220.00],1.3,0.22,sfxG,1.1);
}

// ---------- WW2 Radio Voiceover Engine ----------
function radioSquelch(){
  playNoise(0.045,'bandpass',1800,1.6,0.07,sfxG,0,1100);
}

function playVoKey(key,priority){
  if(cfg.muted||cfg.vo<=0.01||cfg.voMode==='off')return;
  var now=Date.now();
  if(!priority&&now-lastVoTime<1150)return;
  lastVoTime=now;
  try{
    if(voAudio){voAudio.pause();voAudio.currentTime=0;}
    var src='audio/vo/'+key+'.mp3';
    var a=voCache[key];
    if(!a){a=new Audio(src);a.preload='auto';voCache[key]=a;}
    a.currentTime=0;
    a.volume=Math.max(0,Math.min(1,cfg.master*cfg.vo));
    radioSquelch();
    voAudio=a;
    a.onended=a.onerror=a.onpause=function(){if(voAudio===a&&a.paused)duck(false);};
    a.onplaying=function(){if(voAudio===a)duck(true);};
    var p=a.play();
    if(p&&p.catch)p.catch(function(){if(voAudio===a)duck(false);});
  }catch(e){}
}

function voAction(action,nation,unitType,priority){
  if(cfg.voMode==='off')return;
  var natCode=NATION_VO[nation]||'us';
  // Faction-specific lines exist for deploy, move, attack, victory
  var hasFaction=(action==='deploy'||action==='move'||action==='attack'||action==='victory');
  if(cfg.voMode==='faction'&&hasFaction){
    playVoKey(natCode+'_'+action,priority);
    return;
  }
  if(cfg.voMode==='hybrid'&&hasFaction&&Math.random()<0.55){
    playVoKey(natCode+'_'+action,priority);
    return;
  }
  // Chinese commander lines
  if(action==='deploy'){
    var k='zh_deploy_inf';
    if(unitType==='Tank')k='zh_deploy_tank';
    else if(unitType==='Artillery')k='zh_deploy_art';
    else if(unitType==='Fighter'||unitType==='Bomber')k='zh_deploy_air';
    playVoKey(k,priority);
  }else if(action==='move'){
    playVoKey('zh_move_front',priority);
  }else{
    playVoKey('zh_'+action,priority);
  }
}

window.KardsAudio={
  cfg:cfg,
  unlock:unlock,
  isRunning:function(){return !!ctx&&ctx.state==='running';},
  setMuted:function(m){cfg.muted=!!m;applyGains();saveCfg();},
  toggleMute:function(){cfg.muted=!cfg.muted;applyGains();saveCfg();return cfg.muted;},
  setVolume:function(k,v){cfg[k]=Math.max(0,Math.min(1,Number(v)));applyGains();saveCfg();},
  setVoMode:function(m){cfg.voMode=m;saveCfg();},
  startBgm:startBgm,
  stopBgm:stopBgm,
  setTension:setTension,
  sfxHover:sfxHover,
  sfxSelect:sfxSelect,
  sfxCardDraw:sfxCardDraw,
  sfxError:sfxError,
  sfxDeploy:sfxDeploy,
  sfxMove:sfxMove,
  sfxAttack:sfxAttack,
  sfxHit:sfxHit,
  sfxKill:sfxKill,
  sfxHqHit:sfxHqHit,
  sfxOrder:sfxOrder,
  sfxCounterSet:sfxCounterSet,
  sfxCounterTrigger:sfxCounterTrigger,
  sfxBuff:sfxBuff,
  sfxPin:sfxPin,
  sfxTurnStart:sfxTurnStart,
  sfxVictory:sfxVictory,
  sfxDefeat:sfxDefeat,
  voAction:voAction,
  playVoKey:playVoKey
};
})();
