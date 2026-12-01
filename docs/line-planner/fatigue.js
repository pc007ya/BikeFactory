import {createRig} from './fatigue-rig.js';
import {simulated,parseRecording,sampleIndex,toCsv,isDrop,endOf,modes,defaultSpan} from './fatigue-data.js';

const $=id=>document.getElementById(id);
const queryMode=new URLSearchParams(location.search).get('mode');
const config={amplitude:300,frequency:1,cycles:20,angle:14,span:defaultSpan,
  mode:modes.includes(queryMode)?queryMode:'horizontal'};
const descriptions={
  horizontal:['FRM·18 水平：後軸樞接，作動器在前軸水平推拉。','前軸位移','金色前軸'],
  pedal:['FRM·14 踩踏：左右汽缸交替下拉 45° 虛擬曲柄的踏點。正值為左側，負值為右側。','踏點位移','踏點'],
  seat:['FRM·17 中管：作動器向下加載座管測試桿的頭部，再卸載。','座管載點位移','座管載點'],
  disc:['FRM·19 碟煞：後軸裝水平測試臂，垂直汽缸推拉後方臂孔，經碟盤與卡鉗將扭矩傳入後碟煞座。正值向下。','臂端位移','煞車臂端'],
  forward:['FRM·21 前倒：後軸樞接，前端抬起後落向砧座。','前端離砧','前端'],
  backward:['FRM·20 後倒：前軸樞接，後滾輪落向 A93 加高墊座。','後端離砧','後端']
};
const falling=()=>isDrop(config.mode);
let specimen=null;

let animationId=0,repeatAt=0;
let recording=null,time=0,running=false,previous=0,state='待機',rig=null;
let firstSample=null,cycleStart=new Map(),importId=0;
const startTime=()=>recording?recording.rows[0].t:0;
const endTime=()=>recording?recording.rows.at(-1).t:endOf(config);
const sample=()=>recording?recording.rows[sampleIndex(recording.rows,time)]:simulated(time,config);
function applyInputs(){
  const controls=falling()?[$('angle')]:[$('amp'),$('freq'),$('limit')];
  for(const control of controls)if(!control.reportValidity())return false;
  if(falling())config.angle=$('angle').valueAsNumber;
  else [config.amplitude,config.frequency,config.cycles]=controls.map(c=>c.valueAsNumber);
  return true;
}
function drawChart(sampleNow) {
  const canvas=$('chart'),w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio,2);
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  }
  const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  if(falling()){
    const first=recording?recording.rows[0]:simulated(0,config);
    const start=startTime(),finish=endTime(),left=51,right=w-15,top=18,bottom=h-28;
    const maxHeight=(recording?recording.maxHeight:first.displacement)||1;
    const x=t=>left+(t-start)/(finish-start)*(right-left),y=height=>bottom-height/maxHeight*(bottom-top);
    ctx.font='11px system-ui';ctx.fillStyle='#49666a';ctx.lineWidth=1;ctx.strokeStyle='#cbd8d6';
    for(const fraction of [0,.5,1]){
      const h=maxHeight*fraction,t=start+(finish-start)*fraction;
      ctx.beginPath();ctx.moveTo(left,y(h));ctx.lineTo(right,y(h));ctx.stroke();
      ctx.textAlign='right';ctx.fillText(h.toFixed(0),left-6,y(h)+4);
      ctx.textAlign='center';ctx.fillText(t.toFixed(2),x(t),bottom+13);
    }
    ctx.textAlign='left';ctx.fillText('離砧 mm',1,11);ctx.textAlign='right';ctx.fillText('時間 s',right,h-1);
    ctx.strokeStyle='#187670';ctx.lineWidth=2;ctx.beginPath();
    for(let i=0;i<=100;i++){
      const t=start+(time-start)*i/100;
      const point=recording?recording.rows[sampleIndex(recording.rows,t)]:simulated(t,config);
      if(i===0)ctx.moveTo(x(point.t),y(point.displacement));else ctx.lineTo(x(point.t),y(point.displacement));
    }
    ctx.stroke();ctx.beginPath();ctx.arc(x(sampleNow.t),y(sampleNow.displacement),4,0,Math.PI*2);ctx.fillStyle='#b16e13';ctx.fill();return;
  }
  let first=[],current=[];
  if(recording){
    const rows=recording.rows,idx=sampleIndex(rows,time);
    const extract=(begin,stop)=>{
      const points=[],stride=Math.max(1,Math.ceil((stop-begin)/200));
      for(let i=begin;i<stop;i+=stride)points.push(rows[i]);
      points.push(rows[stop]);return points;
    };
    first=extract(0,Math.min(idx,firstSample));
    let last=idx;
    if(last===rows.length-1 && cycleStart.get(rows[last].cycle)===last && last>0)last--;
    current=extract(cycleStart.get(rows[last].cycle),last);
  } else {
    const cycle=Math.min(sampleNow.cycle,config.cycles-1);
    const curve=(begin,until)=>Array.from({length:65},(_,i)=>simulated((begin+(until-begin)*i/64)/config.frequency,config));
    first=curve(0,Math.min(1,time*config.frequency));current=curve(cycle,time*config.frequency);
  }
  const all=[...first,...current];
  const maxF=Math.max(1,...all.map(s=>Math.abs(s.force)),recording?1:config.amplitude)*1.1;
  const maxD=Math.max(.01,...all.map(s=>Math.abs(s.displacement)),recording?.01:config.amplitude/200)*1.1;
  const left=50,right=w-17,top=18,bottom=h-30;
  const x=d=>left+(d/maxD+1)*(right-left)/2,y=f=>bottom-(f/maxF+1)*(bottom-top)/2;
  ctx.font='11px system-ui';ctx.fillStyle='#4c6668';ctx.strokeStyle='#cfdbd8';ctx.lineWidth=1;
  for(const k of [-1,0,1]){
    ctx.beginPath();ctx.moveTo(left,y(k*maxF));ctx.lineTo(right,y(k*maxF));ctx.stroke();
    ctx.textAlign='right';ctx.fillText((k*maxF).toFixed(0),left-6,y(k*maxF)+4);
    ctx.beginPath();ctx.moveTo(x(k*maxD),top);ctx.lineTo(x(k*maxD),bottom);ctx.stroke();
    ctx.textAlign='center';ctx.fillText((k*maxD).toFixed(2),x(k*maxD),bottom+13);
  }
  ctx.textAlign='left';ctx.fillText('力量 N',1,10);ctx.textAlign='right';ctx.fillText('位移 mm',right,h-1);
  function trace(points,color,width,dash){
    ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash);
    points.forEach((s,i)=>i?ctx.lineTo(x(s.displacement),y(s.force)):ctx.moveTo(x(s.displacement),y(s.force)));
    ctx.stroke();ctx.setLineDash([]);
  }
  trace(first,'#9863a5',4,[5,4]);trace(current,'#187670',1.6,[]);
  ctx.beginPath();ctx.arc(x(sampleNow.displacement),y(sampleNow.force),4,0,Math.PI*2);ctx.fillStyle='#b16e13';ctx.fill();
}
function paint(){
  const s=sample(),requestedGain=Number($('gain').value);
  // Keep the displayed scale consistent with the fixture travel over the full cycle.
  const maxGain=config.mode==='horizontal'?10:Math.min(10,45/(.98*config.amplitude/200));
  const gain=falling()?1:Math.min(requestedGain,recording?.gain??maxGain);
  if(falling()){
    $('target').textContent=s.angle.toFixed(1);$('force').textContent=s.verticalSpeed.toFixed(2);
    $('count').textContent={ready:'就位',fall:'落下',contact:'接觸'}[s.impactPhase];
  }else{
    $('target').textContent=s.target.toFixed(1);$('force').textContent=s.force.toFixed(1);
    $('count').textContent=s.cycle;
  }
  $('disp').textContent=s.displacement.toFixed(2);
  $('clock').textContent=s.t.toFixed(2)+' s';$('state').textContent=state;
  $('settings').disabled=!!recording || time>0 || running;
  $('source').textContent=recording?'CSV 回放':'模擬訊號';
  $('play').textContent=running?'暫停':time>=endTime()?'重新播放':time>startTime()?'繼續':recording?'開始回放':falling()?'釋放車架':'開始試驗';
  $('scaleText').textContent=falling()?'落下高度 ×1':'位移顯示 ×'+Number(gain.toPrecision(2));
  $('demo').hidden=!recording;$('seekLabel').hidden=!recording;
  if(recording)$('seek').value=time;
  rig?.update(s,gain);drawChart(s);
}
function stop(label){cancelAnimationFrame(animationId);repeatAt=0;running=false;state=label;paint();}
function tick(now){
  if(!running)return;
  if(repeatAt){
    if(!$('repeat').checked){stop('播放結束');return;}
    if(now<repeatAt){animationId=requestAnimationFrame(tick);return;}
    repeatAt=0;time=startTime();previous=now;
    state=recording?'回放中':falling()?'落下中':'循環施力中';
  }
  const frameTime=Math.max(previous,now);
  const elapsed=(frameTime-previous)/1000;previous=frameTime;time=Math.min(endTime(),time+elapsed*Number($('rate').value));
  if(time>=endTime()){
    const label=recording?'回放結束':falling()?'首次接觸 · 停止':'示範循環完成';
    if(!$('repeat').checked){stop(label);return;}
    state=falling()?'接觸 · 準備重播':'已完成 · 準備重播';repeatAt=now+700;
  }
  paint();animationId=requestAnimationFrame(tick);
}
function run(){
  if(running){stop('暫停');return;}
  if(!recording&&!applyInputs())return;
  if(time>=endTime())time=startTime();
  running=true;state=recording?'回放中':falling()?'落下中':'循環施力中';previous=performance.now();
  paint();animationId=requestAnimationFrame(tick);
}
function peak(){
  if(!recording&&!applyInputs())return;
  if(falling()){
    const contact=recording?.rows.find(row=>row.impactPhase==='contact');
    time=contact?.t??endTime();stop(recording&&!contact?'紀錄結束 · 無接觸資料':'首次接觸 · 暫停');return;
  }
  if(recording){
    const rows=recording.rows,cycle=sample().cycle,start=cycleStart.get(cycle);
    let peak=rows[start];
    for(let i=start;i<rows.length && rows[i].cycle===cycle;i++)if(rows[i].force>peak.force)peak=rows[i];
    time=peak.t;stop('本循環最大回授力');return;
  }
  const cycle=Math.min(config.cycles-1,Math.floor(time*config.frequency));
  time=(cycle+(config.mode==='seat'?.5:.25))/config.frequency;stop('最大推力 · 暫停');
}
$('play').onclick=run;$('peak').onclick=peak;
$('reset').onclick=()=>{time=startTime();stop('已歸零');};
for(const view of ['side','operator','top','front'])$(view).onclick=()=>rig?.view(view);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&running)stop('暫停');});
$('save').onclick=()=>{
  if(!recording&&!applyInputs())return;
  let rows=recording?.rows;
  if(!rows){
    const sampleRate=falling()?200:40*config.frequency;
    const n=Math.floor(time*sampleRate);
    rows=Array.from({length:n+1},(_,i)=>simulated(i/sampleRate,config));
    if(time.toFixed(7)!==rows.at(-1).t.toFixed(7))rows.push(sample());
    if(rows.length<2){$('message').textContent='請先開始試驗或定位到峰值，再匯出紀錄。';return;}
  }
  const link=document.createElement('a'),url=URL.createObjectURL(new Blob([toCsv(rows,config.mode)],{type:'text/csv;charset=utf-8'}));
  link.href=url;link.download=config.mode+(recording?'-replay.csv':'-simulation.csv');link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
};
$('file').onchange=async e=>{
  const file=e.target.files[0],request=++importId;if(!file)return;
  try{
    if(file.size>48*1024*1024)throw new Error('檔案上限 48 MB。');
    const parsed=parseRecording(await file.text());if(request!==importId)return;
    setMode(parsed.mode);recording=parsed;cycleStart=new Map();
    if(falling())recording.maxHeight=parsed.rows.reduce((h,v)=>Math.max(h,v.displacement),0);
    parsed.rows.forEach((s,i)=>{if(!cycleStart.has(s.cycle))cycleStart.set(s.cycle,i);});
    firstSample=([...cycleStart.values()][1]??parsed.rows.length)-1;
    time=startTime();$('seek').min=time;$('seek').max=endTime();$('message').textContent=file.name;
    stop('已載入紀錄');
  }catch(err){$('message').textContent=err.message;}
  finally{e.target.value='';}
};
$('seek').oninput=e=>{time=Number(e.target.value);stop('定位回放');};
$('demo').onclick=()=>{importId++;recording=null;time=0;$('message').textContent='';stop('待機');};
new ResizeObserver(()=>drawChart(sample())).observe($('chart'));
function setMode(mode){
  cancelAnimationFrame(animationId);repeatAt=0;running=false;recording=null;time=0;state='待機';
  config.mode=mode;$('mode').value=mode;
  const [fixture,axis,point]=descriptions[mode],impact=falling();
  $('fixture').textContent=fixture;$('targetLabel').textContent=impact?'抬升角 °':'目標力 N';
  $('forceLabel').textContent=impact?'落端垂直速率 m/s':'回授力 N';
  $('dispLabel').textContent=axis+' mm';$('countLabel').textContent=impact?'階段':'已完成循環';
  $('arrowLabel').textContent=impact?'落下方向':'施力方向';
  $('gainControl').hidden=impact;$('cyclicSettings').hidden=impact;$('dropSettings').hidden=!impact;
  $('chartTitle').textContent=impact?'落端高度－時間曲線':'力－位移曲線';
  $('reference').hidden=impact;$('traceLabel').textContent=impact?'落端高度':'目前循環';
  $('assumption').textContent=impact?'示範配重為五通 50 kg、座管 30 kg。以兩處配重和目前樞軸計算落下，忽略車架自重慣量、摩擦與反彈。接觸讀值為著砧前速率；衝擊力需實測。':'示範假設等效剛度 200 N/mm，回授為目標力的 98%。畫面放大載點位移；讀值保留原單位。';
  $('peak').textContent=impact?'停在接觸瞬間':mode==='horizontal'?'停在最大推力':'停在施力峰值';
  $('inspectHint').textContent='拖曳旋轉、滾輪縮放。點選'+point+'可停在'+(impact?'接觸瞬間。':'施力峰值。');
  $('rate').value=impact?'.25':'1';$('message').textContent='';
  rig?.dispose();rig=null;
  rig=createRig($('scene'),specimen,peak,mode);
  config.dropMasses=rig.dropMasses;
  $('play').disabled=false;$('peak').disabled=false;
  if(location.protocol.startsWith('http')){
    const url=new URL(location.href);url.searchParams.set('mode',mode);history.replaceState(null,'',url);
  }
  paint();
}
function handleModeError(error){
  cancelAnimationFrame(animationId);running=false;$('state').textContent='無法載入 3D 場景';$('message').textContent=error.message;
  $('play').disabled=true;$('peak').disabled=true;
}
$('mode').onchange=e=>{importId++;try{setMode(e.target.value);}catch(error){handleModeError(error);}};
$('gain').onchange=paint;
$('settings').onchange=()=>{if(!running&&!recording&&time===0&&applyInputs())paint();};
async function init(){
  try{
    specimen=window.loadPrivateSpecimen?await window.loadPrivateSpecimen():null;
    if(specimen?.span>0)config.span=specimen.span;
    if(specimen)$('specimen').textContent=specimen.label;
    $('mode').disabled=false;setMode(config.mode);
  }catch(error){
    handleModeError(error);
  }
}
init();
