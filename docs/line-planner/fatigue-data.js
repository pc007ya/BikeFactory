export const header='time_s,cycle,target_N,force_N,displacement_mm';
const cycleHeader='mode,'+header;
const dropHeader='mode,time_s,angle_deg,angular_speed_rad_s,height_mm,vertical_speed_m_s,state';
export const modes=['horizontal','pedal','seat','disc','forward','backward'];
export const isDrop=mode=>mode==='forward'||mode==='backward';
export const defaultSpan=Math.hypot(1.02,.02);
const radians=Math.PI/180;
const dt=.001;
let trajectory;

// Ideal rigid-body drop about the mounted axle with the two fixture ballast centres.
// Integrate the angle until the first level-plane contact, then stop.
function flight(config){
  const radius=config.span??defaultSpan,initial=config.angle??14;
  const masses=config.dropMasses;
  if(trajectory?.radius===radius && trajectory.initial===initial &&
    trajectory.mode===config.mode && trajectory.masses===masses)return trajectory;
  // Standalone sampling without a rendered fixture uses a point mass at the free axle.
  const direction=config.mode==='backward'?-1:1;
  const pivot=direction>0?0:radius;
  const weights=masses?.length?masses:[{mass:1,x:pivot+direction*radius,y:0}];
  let momentX=0,momentY=0,inertia=0;
  for(const {mass,x,y} of weights){
    const arm=direction*(x-pivot);
    momentX+=mass*arm;momentY+=mass*y;inertia+=mass*(arm*arm+y*y);
  }
  const points=[];
  let a=initial*radians,w=0,t=0;
  const acc=angle=>-9.80665*(momentX*Math.cos(angle)-momentY*Math.sin(angle))/inertia;
  points.push({a,w,t});
  while(a>0 && t<3){
    const next=a+w*dt+.5*acc(a)*dt*dt;
    const nextW=w+.5*(acc(a)+acc(next))*dt;
    if(next<=0){
      const fraction=a/(a-next);
      t+=dt*fraction;w+=(nextW-w)*fraction;a=0;
    }else{t+=dt;w=nextW;a=next;}
    points.push({a,w,t});
  }
  trajectory={points,radius,initial,mode:config.mode,masses,duration:t};
  return trajectory;
}
export function endOf(config){
  return isDrop(config.mode)?flight(config).duration:config.cycles/config.frequency;
}
export function simulated(t,config){
  t=Math.max(0,t);
  const mode=config.mode??'horizontal';
  if(isDrop(mode)){
    const {points,radius,duration}=flight(config);
    const last=points.length-1,index=Math.min(last,Math.floor(t/dt));
    const a=points[index],b=points[Math.min(last,index+1)];
    const fraction=b.t>a.t?Math.min(1,Math.max(0,(t-a.t)/(b.t-a.t))):0;
    const theta=a.a+(b.a-a.a)*fraction;
    const speed=Math.abs(a.w+(b.w-a.w)*fraction);
    const contact=t>=duration-1e-9;
    return {mode,t,cycle:contact?1:0,angle:theta/radians,speed,
      displacement:1000*radius*Math.sin(theta),verticalSpeed:speed*radius*Math.cos(theta),
      impactPhase:contact?'contact':t<=0?'ready':'fall'};
  }
  const progress=t*config.frequency,phase=progress-Math.floor(progress);
  const wave=mode==='seat'?.5-.5*Math.cos(phase*2*Math.PI):Math.sin(phase*2*Math.PI);
  const target=config.amplitude*wave,force=.98*target;
  return {mode,t,cycle:Math.floor(progress+1e-8),phase,target,force,displacement:force/200};
}
export function parseRecording(text){
  const lines=text.trim().replace(/^\uFEFF/,'').split(/\r?\n/);
  const heading=lines.shift()?.trim();
  if(![header,cycleHeader,dropHeader].includes(heading))throw new Error('CSV 欄名不符，請參考該模式的匯出檔。');
  if(lines.length<2||lines.length>500000)throw new Error('CSV 需要 2 至 500,000 筆資料。');
  const rows=[];let mode,maxDisp=0;
  for(const [index,line] of lines.entries()){
    const fields=line.trim().split(',');
    const id=heading===header?'horizontal':fields.shift();
    const impact=heading===dropHeader;
    const state=impact?fields.pop():null;
    const values=fields.map(Number);
    const invalid=()=>new Error('第 '+(index+2)+' 列的模式、數值或時間順序有誤。');
    if(!modes.includes(id)||isDrop(id)!==impact||(mode&&id!==mode)||fields.length!==5||
      fields.some(c=>!c.trim())||values.some(n=>!Number.isFinite(n)))throw invalid();
    mode=id;
    const [t,v1,v2,v3,v4]=values;
    if(t<0||(index && t<=rows[index-1].t))throw invalid();
    if(impact){
      if(v1<0||v1>90||v2<0||v3<0||v4<0||!['ready','fall','contact'].includes(state))throw invalid();
      rows.push({mode,t,angle:v1,speed:v2,displacement:v3,verticalSpeed:v4,impactPhase:state,cycle:state==='contact'?1:0});
    }else{
      if(!Number.isSafeInteger(v1)||v1<0||(index && v1<rows[index-1].cycle))throw invalid();
      rows.push({mode,t,cycle:v1,target:v2,force:v3,displacement:v4});maxDisp=Math.max(maxDisp,Math.abs(v4));
    }
  }
  return {mode,rows,gain:isDrop(mode)?1:Math.min(10,maxDisp?40/maxDisp:10)};
}
export function sampleIndex(rows,time){
  let lo=0,hi=rows.length;
  while(lo<hi){const mid=Math.floor((lo+hi)/2);if(rows[mid].t<=time)lo=mid+1;else hi=mid;}
  return Math.max(0,lo-1);
}
export function toCsv(samples,mode=samples[0]?.mode??'horizontal'){
  const impact=isDrop(mode),prefix=mode==='horizontal'?'':mode+',';
  const heading=impact?dropHeader:mode==='horizontal'?header:cycleHeader;
  return [heading,...samples.map(s=>{
    if(impact)return [mode,s.t.toFixed(7),s.angle.toFixed(5),s.speed.toFixed(7),s.displacement.toFixed(5),s.verticalSpeed.toFixed(7),s.impactPhase].join(',');
    return prefix+[s.t.toFixed(7),s.cycle,s.target.toFixed(5),s.force.toFixed(5),s.displacement.toFixed(7)].join(',');
  })].join('\n');
}
