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
  if(ctx){
    if(ctx.state==='suspended')ctx.resume().catch(function(){});
    return ctx;
  }
  var AC=window.AudioContext||window.webkitAudioContext;
  if(!AC)return null;
  ctx=new AC();
  masterG=ctx.createGain();
  bgmG=ctx.createGain();
  sfxG=ctx.createGain();
  bgmG.connect(masterG);
  sfxG.connect(masterG);
  masterG.connect(ctx.destination);
  applyGains();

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
  bgmG.gain.setTargetAtTime(cfg.bgm,ctx.currentTime,0.05);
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
  g.gain.linearRampToValueAtTime(vol,t+Math.min(0.18,dur*0.25));
  g.gain.setValueAtTime(vol*0.82,t+dur*0.7);
  g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  f.connect(g);g.connect(dest||bgmG);
  freqs.forEach(function(fr,idx){
    var o=c.createOscillator();
    o.type=idx===0?'triangle':'sawtooth';
    o.frequency.setValueAtTime(fr,t);
    o.detune.value=(idx%2===0?-5:5);
    o.connect(f);
    o.start(t);o.stop(t+dur+0.05);
  });
}

// ---------- Dynamic WW2 BGM Sequencer ----------
var MENU_CHORDS=[
  [146.83,220.00,261.63,349.23], // Dm7
  [116.54,174.61,233.08,293.66], // Bb
  [130.81,196.00,261.63,329.63], // C
  [110.00,164.81,220.00,277.18]  // A
];
var BATTLE_BASS=[73.42,73.42,87.31,82.41, 73.42,73.42,98.00,82.41, 65.41,65.41,73.42,87.31, 82.41,82.41,110.00,82.41];
var BATTLE_CHORDS=[
  [146.83,220.00,293.66,349.23], // Dm
  [116.54,174.61,233.08,293.66], // Bb
  [130.81,196.00,261.63,311.13], // Cm
  [110.00,164.81,220.00,277.18]  // A
];
// Military snare pattern (16 steps per bar)
var SNARE_PAT=[1,0,0,0.4, 1,0,0.5,0, 1,0,0,0.4, 1,0.5,0.7,0.5];

function tickBgm(){
  if(!ctx||cfg.muted||cfg.bgm<=0.01)return;
  var step=bgmStep++;
  if(bgmMode==='menu'){
    if(step%8===0){
      var ch=MENU_CHORDS[Math.floor(step/8)%MENU_CHORDS.length];
      playBrassChord(ch,3.1,0.13,bgmG,0);
    }
    if(step%4===0){
      playTone(73.42,0.75,'triangle',0.12,bgmG,0,65);
    }
    // Subtle war-room Morse telegraph shimmer
    if(step%16===3||step%16===11){
      playTone(980,0.055,'sine',0.025,bgmG,0);
      playTone(980,0.055,'sine',0.025,bgmG,0.09);
      playTone(980,0.13,'sine',0.025,bgmG,0.18);
    }
  }else if(bgmMode==='battle'){
    var s16=step%16;
    // Military snare march
    var sn=SNARE_PAT[s16];
    if(sn>0){
      playNoise(0.065,'bandpass',1900,1.2,0.08*sn*(0.8+tension*0.4),bgmG,0,900);
      playTone(185,0.04,'triangle',0.04*sn,bgmG,0,110);
    }
    // Deep timpani on strong beats
    if(s16===0||s16===8||(tension>0.5&&s16===12)){
      var bass=BATTLE_BASS[Math.floor(step/4)%BATTLE_BASS.length];
      playTone(bass*1.5,0.34,'triangle',0.19,bgmG,0,bass);
    }
    // Strings / brass ostinato
    if(s16%2===0){
      var note=BATTLE_BASS[Math.floor(step/2)%BATTLE_BASS.length]*2;
      playTone(note,0.18,'sawtooth',0.032+tension*0.02,bgmG,0);
    }
    // Cinematic brass chord every bar
    if(s16===0){
      var bch=BATTLE_CHORDS[Math.floor(step/16)%BATTLE_CHORDS.length];
      playBrassChord(bch,2.2,0.11+tension*0.05,bgmG,0);
    }
    // Tension dramatic brass motif
    if(tension>0.45&&(s16===6||s16===14)){
      playTone(440,0.22,'sawtooth',0.045,bgmG,0,415.3);
    }
  }
}

function startBgm(mode){
  if(bgmMode===mode&&bgmTimer)return;
  stopBgm();
  bgmMode=mode;bgmStep=0;
  ensureCtx();
  var interval=mode==='menu'?420:145;
  tickBgm();
  bgmTimer=setInterval(tickBgm,interval);
}
function stopBgm(){
  if(bgmTimer){clearInterval(bgmTimer);bgmTimer=null;}
  bgmMode=null;
}
function setTension(v){tension=Math.max(0,Math.min(1,v||0));}

// ---------- Tactile WW2 SFX ----------
function sfxHover(){playNoise(0.03,'highpass',2600,0.8,0.05,sfxG,0);}
function sfxSelect(){
  playTone(540,0.045,'triangle',0.14,sfxG,0,660);
  playNoise(0.03,'bandpass',1800,1.5,0.08,sfxG,0);
}
function sfxCardDraw(){playNoise(0.09,'bandpass',1500,0.9,0.11,sfxG,0,2800);}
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
    var p=a.play();
    if(p&&p.catch)p.catch(function(){});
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
  unlock:function(){ensureCtx();},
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
