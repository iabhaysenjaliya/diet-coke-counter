'use strict';
var SB_URL='https://zwsdnlvnwjlxuzpiodcs.supabase.co';
var SB_KEY='sb_publishable_bkYlCbTxj6R6dO-MGyhnPA_EVQZ2lP3';
var TABLE='cans';
var db=null,userId='',muted=false,animating=false,lastId=null,undoSec=0,undoTmr=null;
var comboClicks=[],comboActive=false;
var ctaTexts=['[ CRACK ONE OPEN ]','[ TAP TO LOG ]','[ ONE MORE SIP ]','[ FEED THE COUNTER ]'];
var ctaHints=["no one's judging","caffeine is a food group","you've been strong today","the counter demands it"];
var ctaIdx=0;
var ADJ=['JITTERY','UNHINGED','FERAL','DEVOUT','SLEEPLESS','RABID','DEVASTATED','SOGGY','CAFFEINE-ADJACENT','HOLY','SWEATY','CURSED','RELENTLESS','GHOSTLY','COMPROMISED','BOILING','TRANQUIL','LAMINATED','OPTIMISTIC','FUNCTIONAL','CERTIFIED','POSSESSED','FLUORESCENT','UNPAID','MISUNDERSTOOD'];
var NOUN=['GOBLIN','INTERN','CRYPTID','MENACE','ORACLE','HOSTAGE','SCHOLAR','ARCHITECT','WITNESS','DEFENDANT','CORRESPONDENT','MIDDLE-MANAGER','SIDEKICK','CUSTODIAN','BYSTANDER','PROTAGONIST','ACCOMPLICE','SURVIVOR','CASUALTY','ENTHUSIAST','GRADUATE','RENEGADE','UNDERSTUDY','SAINT','SINNER'];
var stats={today:0,week:0,month:0,allTime:0,firstCan:null,lastSip:null,lastDate:null};

// ── AUDIO — Web Audio API ──────────────
let audioCtx = null, audioBuffer = null, audioReady = false;

async function initAudio() {
  console.log('[AUDIO] initAudio() called on first user gesture');
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    console.log('[AUDIO] State - audioCtx created?', audioCtx !== null);
    
    const res = await fetch('./sounds/open.mp3');
    console.log('[AUDIO] fetch ./sounds/open.mp3 returned:', res.status);
    
    if (!res.ok) {
      console.warn('[AUDIO] fetch failed with status:', res.status);
      return;
    }
    
    const arrBuf = await res.arrayBuffer();
    audioBuffer = await audioCtx.decodeAudioData(arrBuf);
    console.log('[AUDIO] State - audioBuffer loaded?', audioBuffer !== null);
    
    audioReady = true;
    console.log('[AUDIO] State - audioReady set to:', audioReady);
  } catch (e) {
    console.error('[AUDIO] init failed:', e);
  }
}

function unlockAudio(){
  if(audioCtx && audioCtx.state === 'suspended'){
    audioCtx.resume().then(function(){console.log('[AUDIO] context resumed');});
  }
}
['click','touchstart','keydown'].forEach(function(ev){
  document.addEventListener(ev,unlockAudio);
});

function playCanSfx() {
  console.log('[AUDIO] playCanSfx() called on click');
  console.log(`[AUDIO] Debug: audioCtx null? ${audioCtx === null} | audioReady false? ${audioReady === false} | audioBuffer null? ${audioBuffer === null}`);
  
  if (!audioReady) {
    console.warn('[AUDIO] not ready, skipping');
    return;
  }
  if (typeof muted !== 'undefined' && muted) return;
  
  try {
    const src = audioCtx.createBufferSource();
    src.buffer = audioBuffer;
    const gain = audioCtx.createGain();
    gain.gain.value = 0.8;
    src.connect(gain).connect(audioCtx.destination);
    src.start(0);
    console.log('[AUDIO] ▶ playing');
  } catch(e) {
    console.error('[AUDIO] play failed:', e);
  }
}

// ── DOM REFS ───────────────────────────────────────────────
function g(id){return document.getElementById(id);}
var el={};

document.addEventListener('DOMContentLoaded',function(){
  ['canImg','canWrapper','canGlint','crackBtn','crackBtnText','crackSubtext',
   'globalCounter','personalCounter','drinkersToday','lastUpdated',
   'statWeek','statMonth','statAllTime','lastSip','firstCan',
   'headerAlias','receiptTxn','liveClock','liveDate',
   'muteBtn','muteIconOn','muteIconOff','scanlinesBtn','scanlines',
   'crtBand','crtWarmup','crtLabel','toast',
   'vignette','crackFlash','particleContainer','plusOne','canStage',
   'canTooltip','undoPanel','undoBtn','undoTimer','onlineNowText','hofList','identityLabel'].forEach(function(id){
    el[id]=g(id);
  });

  initAudio();
  initUserId();
  initStats();
  renderStats();
  initSupabase();
  initClock();
  initCta();
  initControls();
  initTooltip();
  initIdle();
  bindClick();
  bindKeys();
  initWelcome();
});

// ── SUPABASE ───────────────────────────────────────────────
function initSupabase(){
  try{
    db=window.supabase.createClient(SB_URL,SB_KEY);
    pollCounters(); setInterval(pollCounters,10000);
    pollOnline();  setInterval(pollOnline,15000);
  }catch(e){console.warn('db:',e);}
}
function pollCounters(){
  if(!db)return;
  db.from(TABLE).select('*',{count:'exact',head:true}).then(function(r){
    if(r.count!=null) flipTo(el.globalCounter,r.count,6);
  });
  db.from(TABLE).select('user_id').gte('created_at',todayISO()).then(function(r){
    if(!r.data)return;
    var s={},c=0;r.data.forEach(function(x){if(!s[x.user_id]){s[x.user_id]=1;c++;}});
    el.drinkersToday.textContent=c||'—';
  });
  db.from(TABLE).select('*',{count:'exact',head:true}).then(function(r){if(r.count!==null)flipTo(el.globalCounter,r.count,6);});
  db.from('active_users').select('count',{count:'exact',head:true}).then(function(r){if(r.count!==null&&el.onlineNowText)el.onlineNowText.textContent=r.count+' DRINKERS ONLINE RIGHT NOW';});
  el.lastUpdated.textContent=new Date().toTimeString().slice(0,8);
}
function logCan(cb){
  if(!db||!userId){if(cb)cb(0);return;}
  db.from(TABLE).insert([{user_id:userId}]).select().then(function(r){
    if(r.data&&r.data.length&&cb)cb(r.data[0].id);
  });
}

// ── USER IDENTITY ──────────────────────────────────────────
function initUserId(){
  userId=localStorage.getItem('dc_uid')||'';
  if(!userId){userId=randId(16);localStorage.setItem('dc_uid',userId);}
  var aliasVer=localStorage.getItem('dc_alias_ver');
  var alias='';
  if(aliasVer!=='3'){
    alias=makeAlias();
    localStorage.setItem('dc_alias',alias);
    localStorage.setItem('dc_alias_ver','3');
  } else {
    alias=localStorage.getItem('dc_alias')||makeAlias();
    localStorage.setItem('dc_alias',alias);
  }
  if(el.headerAlias){
    el.headerAlias.textContent=alias;
    el.headerAlias.style.cssText='font-family:var(--mono);font-size:20px;font-weight:700;color:var(--text);letter-spacing:.06em;white-space:nowrap;flex-shrink:0';
  }
  if(el.identityLabel){
    el.identityLabel.textContent='◆ LOGGED AS ' + alias;
  }
  var txn=localStorage.getItem('dc_txn')||'';
  if(!txn){txn='#'+Math.random().toString(36).slice(2,6).toUpperCase()+'-'+Math.floor(Math.random()*9000+1000);localStorage.setItem('dc_txn',txn);}
  if(el.receiptTxn)el.receiptTxn.textContent=txn;
}
function makeAlias(){return ADJ[ri(ADJ.length)]+'_'+NOUN[ri(NOUN.length)]+'_'+p3(ri(900)+100);}
function randId(n){var c='ABCDEFGHJKLMNPQRSTUVWXYZ0123456789',r='';for(var i=0;i<n;i++)r+=c[ri(c.length)];return r;}

// ── STATS ──────────────────────────────────────────────────
function initStats(){
  try{
    var s=JSON.parse(localStorage.getItem('dc_stats')||'{}');
    if(s&&typeof s==='object')stats=Object.assign(stats,s);
    if(stats.hof){
      stats.hof = stats.hof.map(function(item){
        if(typeof item === 'string') item = {name:item, date:new Date().toISOString()};
        var n = item.name;
        if(n.indexOf('FIRST SIP')!==-1) { item.name='★ FIRST SIP'; }
        else if(n.indexOf('HIGH FIVE')!==-1 || n.indexOf('GETTING STARTED')!==-1) { item.name='★ GETTING STARTED'; }
        else if(n.indexOf('DOUBLE DIGITS')!==-1) { item.name='★★ DOUBLE DIGITS'; }
        else if(n.indexOf('DEDICATED')!==-1) { item.name='★★ DEDICATED'; }
        else if(n.indexOf('CERTIFIED')!==-1) { item.name='★★★ CERTIFIED ENTHUSIAST'; }
        else if(n.indexOf('CONCERNING')!==-1 && n.indexOf('WARNING')===-1) { item.name='☠ CONCERNING'; }
        else if(n.indexOf('HELP')!==-1) { item.name='💀 HELP'; }
        else if(n.indexOf('CENTURION')!==-1) { item.name='◈ CENTURION'; }
        else if(n.indexOf('WEEK WARRIOR')!==-1) { item.name='🔥 WEEK WARRIOR'; }
        else if(n.indexOf('MONARCH')!==-1) { item.name='👑 MONTHLY MONARCH'; }
        else if(n.indexOf('MEGA COMBO')!==-1 || n.indexOf('RAPID FIRE')!==-1) { item.name='⚡ MEGA COMBO'; }
        else if(n.indexOf('INSANE COMBO')!==-1) { item.name='⚡⚡ INSANE COMBO'; }
        else if(n.indexOf('OVERDOSE')!==-1) { item.name='☢ OVERDOSE WARNING'; }
        delete item.tier;
        return item;
      });
      saveStats();
    }
  }catch(e){}
  checkDateRollover();
  evaluateMilestones(); 
}

function checkDateRollover() {
  var today = new Date().toISOString().slice(0, 10);
  if (stats.lastDate && stats.lastDate !== today) {
    stats.today = 0;
    stats.lastDate = today;
    saveStats();
    renderStats();
    console.log('[COUNTER] new day detected, today reset to 0');
  } else if (!stats.lastDate) {
    stats.lastDate = today;
    saveStats();
  }
}

function evaluateMilestones(){
  var t=stats.today||0, w=stats.week||0, m=stats.month||0, a=stats.allTime||0;
  var newlyEarned=[];
  function check(name){
    if(!stats.hof) stats.hof=[];
    for(var i=0;i<stats.hof.length;i++){ if(stats.hof[i].name===name) return; }
    stats.hof.unshift({name:name, date:new Date().toISOString()});
    newlyEarned.push({name:name});
  }
  
  if(a>=1) check('★ FIRST SIP');
  if(t>=5) check('★ GETTING STARTED');
  if(t>=10) check('★★ DOUBLE DIGITS');
  if(t>=15) check('★★ DEDICATED');
  if(t>=20) check('★★★ CERTIFIED ENTHUSIAST');
  if(t>=30) check('☠ CONCERNING');
  if(t>=50) check('💀 HELP');
  if(a>=100) check('◈ CENTURION');
  if(w>=30) check('🔥 WEEK WARRIOR');
  if(m>=100) check('👑 MONTHLY MONARCH');
  
  if(newlyEarned.length>0){
    saveStats();
    renderHof();
  }
  return newlyEarned;
}

function saveStats(){localStorage.setItem('dc_stats',JSON.stringify(stats));}
function renderStats(){
  flipTo(el.personalCounter,stats.today||0,2);
  el.statWeek.textContent=fmt(stats.week);
  el.statMonth.textContent=fmt(stats.month);
  el.statAllTime.textContent=fmt(stats.allTime);
  el.firstCan.textContent=stats.firstCan?fmtDate(new Date(stats.firstCan)):'——';
  tickLastSip();
  renderHof();
}
function tickLastSip(){
  if(!el.lastSip)return;
  if(!stats.lastSip){el.lastSip.textContent='——';return;}
  var now=new Date(),sip=new Date(stats.lastSip);
  var diff=Math.floor((now-sip)/1000);
  var s='';
  if(diff<10) s='just now';
  else if(diff<60) s=diff+'s ago';
  else if(diff<3600) s=Math.floor(diff/60)+'m '+(diff%60)+'s ago';
  else s=Math.floor(diff/3600)+'h '+Math.floor((diff%3600)/60)+'m ago';
  el.lastSip.textContent=s;
}

// ── CLICK HANDLER ──────────────────────────────────────────
function bindClick(){
  el.crackBtn.addEventListener('click',doClick);
  el.canStage.addEventListener('click',function(e){if(!el.crackBtn.contains(e.target))doClick();});
}
function bindKeys(){
  document.addEventListener('keydown',function(e){
    if((e.code==='Space'||e.code==='Enter')&&!animating&&document.activeElement===document.body){
      e.preventDefault();doClick();
    }
  });
}

function doClick(){
  if(animating)return;
  animating=true;el.crackBtn.disabled=true;

  // Safety timeout to prevent stuck state on rapid clicks
  var clickStart = Date.now();
  var safetyTimer = setTimeout(function(){
    if(animating && Date.now() - clickStart >= 2400) {
      console.log('[SAFETY] animation stuck, recovering state');
      animating=false;
      el.crackBtn.disabled=false;
      el.canImg.src='images/can-1.png';
      el.canWrapper.classList.remove('no-float','shake','squish');
    }
  }, 2500);

  var now=Date.now();
  comboClicks=comboClicks.filter(function(time){return now-time<8000;});
  comboClicks.push(now);
  var c3s = comboClicks.filter(function(time){return now-time<3000;}).length;
  var c5s = comboClicks.filter(function(time){return now-time<5000;}).length;
  var c8s = comboClicks.length;
  
  var earnedCombo = null;
  if(c8s>=20) earnedCombo={n:'☢ OVERDOSE WARNING',p:6};
  else if(c5s>=10) earnedCombo={n:'⚡⚡ INSANE COMBO',p:4};
  else if(c3s>=5) earnedCombo={n:'⚡ MEGA COMBO',p:3};
  
  if(earnedCombo){
    if(!stats.hof) stats.hof=[];
    var exists=false;
    for(var i=0;i<stats.hof.length;i++){ if(stats.hof[i].name===earnedCombo.n) {exists=true;break;} }
    if(!exists){
      stats.hof.unshift({name:earnedCombo.n, date:new Date().toISOString()});
      saveStats();
      renderHof();
      showMilestone(earnedCombo.n);
      triggerFlash();
      
      var rect=el.canImg.getBoundingClientRect();
      var cx=rect.left+rect.width/2,cy=rect.top+rect.height*0.12;
      for(var w=0;w<earnedCombo.p;w++){
        setTimeout(function(){
          for(var pi=0;pi<60;pi++) spawnPx(cx,cy,SIZES[ri(SIZES.length)],false);
          for(var pj=0;pj<10;pj++) spawnPx(cx,cy,BIG[ri(BIG.length)],true);
        }, w*150);
      }
    }
  }

  playCanSfx();
  el.canWrapper.classList.add('no-float','squish');

  setTimeout(function(){
    el.canWrapper.classList.remove('squish');

    runFlipbook(0,function onF3(){
      el.canWrapper.classList.remove('shake');void el.canWrapper.offsetWidth;
      el.canWrapper.classList.add('shake');
      spawnParticles();
    },function onF4(){
      triggerFlash();
      el.vignette.classList.add('active');
      setTimeout(function(){el.vignette.classList.remove('active');},600);
    },function onDone(){
      bumStats();
      var newMs = evaluateMilestones();
      renderStats();
      
      showToast('▶ +1 LOGGED @ '+new Date().toTimeString().slice(0,8));
      if(newMs && newMs.length>0){
        newMs.forEach(function(ms, i){
          setTimeout(function(){ showMilestone(ms.name); }, i*450);
        });
      }
      
      logCan(function(id){lastId=id;showUndo();});
      flipTo(el.globalCounter,null,6);
      setTimeout(pollCounters,700);
      triggerPlusOne();
      setTimeout(function(){
        el.canImg.src='images/can-1.png';
        el.canWrapper.classList.remove('no-float','shake');
        animating=false;el.crackBtn.disabled=false;
        clearTimeout(safetyTimer);
      },350);
    });
  },120);
}

function runFlipbook(f,onF3,onF4,onDone){
  if(f>=6){setTimeout(onDone,100);return;}
  el.canImg.src='images/can-'+(f+1)+'.png';
  if(f===2&&onF3)onF3();
  if(f===3&&onF4)onF4();
  setTimeout(function(){runFlipbook(f+1,onF3,onF4,onDone);},65);
}
function bumStats(){
  checkDateRollover();
  stats.today=(stats.today||0)+1;
  stats.week=(stats.week||0)+1;
  stats.month=(stats.month||0)+1;
  stats.allTime=(stats.allTime||0)+1;
  if(!stats.firstCan)stats.firstCan=new Date().toISOString().slice(0,10);
  stats.lastSip=new Date().toISOString();
  stats.lastDate=new Date().toISOString().slice(0,10);
  saveStats();
  console.log('[COUNTER] today =', stats.today);
}

// ── CRACK FLASH ────────────────────────────────────────────
function triggerFlash(){
  el.crackFlash.classList.remove('pop');void el.crackFlash.offsetWidth;
  el.crackFlash.classList.add('pop');
  setTimeout(function(){el.crackFlash.classList.remove('pop');},140);
}

// ── PIXEL PARTICLE EXPLOSION ───────────────────────────────
var SIZES=[4,4,6,6,6,8,8,8,12,12,16];
var BIG=[20,24,28,32,36,40];
function spawnParticles(){
  var rect=el.canImg.getBoundingClientRect();
  var cx=rect.left+rect.width/2,cy=rect.top+rect.height*0.12;
  for(var i=0;i<160;i++) spawnPx(cx,cy,SIZES[ri(SIZES.length)],false);
  for(var j=0;j<30;j++) spawnPx(cx,cy,BIG[ri(BIG.length)],true);
}
function spawnPx(cx,cy,sz,big){
  var p=document.createElement('div');
  p.className='px';
  var ang=(Math.random()*220-110)*(Math.PI/180);
  var spd=big?(100+Math.random()*300):(200+Math.random()*800);
  var dur=big?(1500+Math.random()*700):(1200+Math.random()*1000);
  var vx=Math.sin(ang)*spd,vy=-(Math.cos(ang)*spd*0.7);
  var grav=600; var t=dur/1000;
  var finalVy=vy*t+0.5*grav*t*t;
  var r0=ri(720)-360,r1=ri(720)-360;
  var col=Math.random()<0.7?'#E4002B':Math.random()<0.67?'#B00020':'#F5EFE0';
  p.style.cssText='width:'+sz+'px;height:'+sz+'px;background:'+col;
  p.style.left=cx+'px'; p.style.top=cy+'px';
  p.style.setProperty('--vx', (vx*(dur/1000))+'px');
  p.style.setProperty('--vy', finalVy+'px');
  p.style.setProperty('--r0', r0+'deg');
  p.style.setProperty('--r1', r1+'deg');
  p.style.setProperty('--dur', (dur/1000)+'s');
  el.particleContainer.appendChild(p);
  setTimeout(function(){if(p.parentNode)p.parentNode.removeChild(p);},dur+100);
}

// ── FLIP COUNTER ───────────────────────────────────────────
function flipTo(container,val,digits){
  if(!container)return;
  if(val===null){
    if(!db)return;
    db.from(TABLE).select('*',{count:'exact',head:true}).then(function(r){if(r.count!=null)flipTo(container,r.count,digits);});
    return;
  }
  var s=String(val);while(s.length<digits)s='0'+s;s=s.slice(-digits);
  var tiles=container.querySelectorAll('.flip-tile');
  for(var i=0;i<tiles.length;i++){
    var face=tiles[i].querySelector('.flip-face');
    if(!face||face.textContent===s[i])continue;
    flipTile(tiles[i],face,s[i]);
  }
}
function flipTile(tile,face,ch){
  tile.classList.remove('flipping');void tile.offsetWidth;tile.classList.add('flipping');
  setTimeout(function(){face.textContent=ch;},200);
  setTimeout(function(){tile.classList.remove('flipping');},420);
}

// ── +1 FLOAT ──────────────────────────────────────────────
function triggerPlusOne(){
  el.plusOne.classList.remove('animate');void el.plusOne.offsetWidth;
  el.plusOne.classList.add('animate');
  setTimeout(function(){el.plusOne.classList.remove('animate');},1600);
}

// ── TOASTS ────────────────────────────────────────────────
function showToast(msg,type){
  el.toast.textContent=msg;
  el.toast.className='toast'+(type==='undo'?' toast--undo':'');
  el.toast.classList.add('show');
  setTimeout(function(){el.toast.classList.remove('show');},3000);
}
function showMilestone(name){
  var tm = document.createElement('div');
  tm.className = 'toast--milestone';
  tm.textContent = '▶ ACHIEVEMENT UNLOCKED: ' + name;
  document.body.appendChild(tm);
  
  var currentToasts = document.querySelectorAll('.toast--milestone.show').length;
  var offset = 64 + (currentToasts * 56);
  tm.style.top = 'calc(var(--topbar-h) + ' + offset + 'px)';
  
  void tm.offsetWidth;
  tm.classList.add('show');
  setTimeout(function(){
    tm.classList.remove('show');
    setTimeout(function(){ if(tm.parentNode) tm.parentNode.removeChild(tm); }, 500);
  }, 3500);
}

// ── UNDO ──────────────────────────────────────────────────
function showUndo(){
  undoSec=60;el.undoPanel.style.display='block';
  el.undoTimer.textContent='expires in 60s';
  undoTmr=setInterval(function(){
    undoSec--;if(undoSec<=0){hideUndo();return;}
    el.undoTimer.textContent='expires in '+undoSec+'s';
  },1000);
  el.undoBtn.onclick=function(){clearInterval(undoTmr);doUndo();};
}
function hideUndo(){if(undoTmr)clearInterval(undoTmr);el.undoPanel.style.display='none';lastId=null;}

function delCan(id, cb){
  console.log('[UNDO] attempting to delete can with id:', id);
  if(!db||!id){
    console.log('[UNDO] no db or id, bypassing supabase delete');
    if(cb)cb();
    return;
  }
  db.from(TABLE).delete().eq('id',id).then(function(r){
    console.log('[UNDO] supabase delete response:', r);
    if(cb)cb();
  }).catch(function(e){
    console.error('[UNDO] delete error:', e);
    if(cb)cb();
  });
}

function doUndo(){
  console.log('[UNDO] undo clicked, processing...');
  delCan(lastId,function(){
    stats.today=Math.max(0,(stats.today||1)-1);
    stats.week=Math.max(0,(stats.week||1)-1);
    stats.month=Math.max(0,(stats.month||1)-1);
    stats.allTime=Math.max(0,(stats.allTime||1)-1);
    if(stats.today === 0) stats.lastSip = null;
    saveStats();renderStats();
    flipTo(el.globalCounter,null,6);setTimeout(pollCounters,500);
    showToast('↶ UNDONE @ '+new Date().toTimeString().slice(0,8),'undo');
    hideUndo();
    console.log('[UNDO] successful, stats reverted.');
  });
}

// ── HALL OF FAME ──────────────────────────────────────────
var lastHofLen = -1;
function renderHof(){
  if(!el.hofList) return;
  if(!stats.hof || stats.hof.length===0){
    if (lastHofLen !== 0) {
      el.hofList.innerHTML='<div class="hof-empty">no achievements yet — crack one open</div>';
      lastHofLen = 0;
    }
    return;
  }
  if(stats.hof.length === lastHofLen) return;
  lastHofLen = stats.hof.length;
  
  el.hofList.innerHTML='';
  stats.hof.forEach(function(item){
    var d = new Date(item.date);
    var dateStr = fmtDate(d) + ' · ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
    var div=document.createElement('div');
    div.className='hof-card';
    div.innerHTML='<div class="hof-card-title">' + item.name + '</div><div class="hof-card-date">earned ' + dateStr + '</div>';
    el.hofList.appendChild(div);
  });
}

// ── IDLE ANIMATIONS ────────────────────────────────────────
function initIdle(){
  var paused=false;
  el.canStage.addEventListener('mouseenter',function(){paused=true;});
  el.canStage.addEventListener('mouseleave',function(){paused=false;});
  (function sched(){
    setTimeout(function(){
      if(!paused&&!animating){
        var t=ri(4);
        if(t===0){el.canWrapper.classList.remove('shake');void el.canWrapper.offsetWidth;el.canWrapper.classList.add('shake');setTimeout(function(){el.canWrapper.classList.remove('shake');},300);}
        else if(t===1){el.canGlint.classList.remove('shine');void el.canGlint.offsetWidth;el.canGlint.classList.add('shine');}
        else if(t===2){spawnBubble();}
        else{el.canWrapper.classList.add('breathe');setTimeout(function(){el.canWrapper.classList.remove('breathe');},1600);}
      }
      sched();
    },7000+ri(3000));
  })();
}
function spawnBubble(){
  var rect=el.canImg.getBoundingClientRect();
  var b=document.createElement('div');
  b.className='px';
  b.style.cssText='width:5px;height:5px;border-radius:50%;background:rgba(255,255,255,.7);'
    +'left:'+(rect.left+rect.width/2+ri(16)-8)+'px;top:'+(rect.top+rect.height*.1)+'px;'
    +'--vx:'+(ri(10)-5)+'px;--vy:-65px;--r0:0deg;--r1:0deg;--dur:.85s';
  el.particleContainer.appendChild(b);
  setTimeout(function(){if(b.parentNode)b.parentNode.removeChild(b);},900);
}

// ── TOOLTIP ───────────────────────────────────────────────
function initTooltip(){
  el.canStage.addEventListener('mousemove',function(e){
    el.canTooltip.style.left=(e.clientX+16)+'px';
    el.canTooltip.style.top=(e.clientY+16)+'px';
    el.canTooltip.classList.add('visible');
  });
  el.canStage.addEventListener('mouseleave',function(){el.canTooltip.classList.remove('visible');});
}

// ── CLOCK ─────────────────────────────────────────────────
function initClock(){
  function tick(){
    var n=new Date();
    el.liveClock.textContent=n.toTimeString().slice(0,8);
    el.liveDate.textContent=fmtDate(n);
    tickLastSip();
  }
  tick();setInterval(tick,1000);
}

// ── CTA ROTATION ──────────────────────────────────────────
function initCta(){
  setInterval(function(){
    ctaIdx=(ctaIdx+1)%ctaTexts.length;
    el.crackBtnText.style.opacity='0';el.crackSubtext.style.opacity='0';
    setTimeout(function(){
      el.crackBtnText.textContent=ctaTexts[ctaIdx];
      el.crackSubtext.textContent=ctaHints[ctaIdx];
      el.crackBtnText.style.opacity='1';el.crackSubtext.style.opacity='.4';
    },260);
  },4000);
}

// ── CONTROLS ──────────────────────────────────────────────
function initControls(){
  muted=localStorage.getItem('dc_muted')==='true';
  updateMute();
  el.muteBtn.addEventListener('click',function(){muted=!muted;localStorage.setItem('dc_muted',muted);updateMute();});
  var crt=localStorage.getItem('dc_crt')==='true';
  setCRT(crt,false);
  el.scanlinesBtn.addEventListener('click',function(){crt=!crt;localStorage.setItem('dc_crt',crt);setCRT(crt,true);});
}
function setCRT(on,anim){
  el.scanlines.classList.toggle('active',on);
  el.crtBand.classList.toggle('active',on);
  document.body.classList.toggle('crt-on',on);
  el.scanlinesBtn.classList.toggle('active',on);
  el.crtLabel.textContent=on?'ON':'OFF';
  if(on&&anim){el.crtWarmup.classList.remove('flash');void el.crtWarmup.offsetWidth;el.crtWarmup.classList.add('flash');}
}
function updateMute(){
  el.muteIconOn.style.display=muted?'none':'block';
  el.muteIconOff.style.display=muted?'block':'none';
  el.muteBtn.classList.toggle('active',muted);
}

// ── HELPERS ───────────────────────────────────────────────
function todayISO(){var d=new Date();return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())+'T00:00:00.000Z';}
function weekISO(){var d=new Date();d.setDate(d.getDate()-6);return d.toISOString();}
function monthISO(){var d=new Date();d.setDate(d.getDate()-29);return d.toISOString();}
function isToday(d){var n=new Date();return d.getDate()===n.getDate()&&d.getMonth()===n.getMonth()&&d.getFullYear()===n.getFullYear();}
function fmtDate(d){return p2(d.getDate())+'.'+p2(d.getMonth()+1)+'.'+d.getFullYear();}
function fmt(v){return(v!==null&&v!==undefined)?v:'——';}
function p2(n){return n<10?'0'+n:''+n;}
function p3(n){return n<10?'00'+n:n<100?'0'+n:''+n;}
function ri(n){return Math.floor(Math.random()*n);}
