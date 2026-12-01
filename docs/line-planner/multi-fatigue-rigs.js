import * as T from './vendor/three.module.min.js';

const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const frameAngle=Math.atan2(.02,1.02);
const level=point=>point.applyAxisAngle(vec(0,0,1),frameAngle);
const colors={bed:0x386270,steel:0xaebfc5,dark:0x34464e,ram:0x147f78,
  rod:0xcbd8dc,pin:0xf0ab36,adapter:0x568897,caliper:0xbc6541,bolt:0x27333a};
const axleY=1.34,bedY=1.01;

// All datums use metres from the rear axle, x forward, y up, z rider's right.
export function normalizeFrame(factory,specimen,includeMotor=false) {
  const model=new T.Group();
  if(specimen){
    model.add(specimen.model.clone(true));
    if(includeMotor && specimen.motor)model.add(specimen.motor.clone(true));
    const d=specimen.datums||{};
    return {model,span:specimen.span,bb:vec(...(d.bb||[.479,-.074,0])),
      seat:vec(...(d.seat||[.342,.407,0])),seatAxis:vec(...(d.seatAxis||[-.278,.961,0])).normalize(),
      head:vec(...(d.head||[.870,.625,0]))};
  }
  const frame=factory.fixturePart('specimen');
  frame.position.set(.53,-1.24,-.04);model.rotation.z=frameAngle;model.add(frame);
  // Bake the levelling into a child so callers can attach axle-local hardware.
  const group=new T.Group();group.add(model);
  return {model:group,span:Math.hypot(1.02,.02),bb:level(vec(.41,-.02,0)),
    seat:level(vec(.30,.49,0)),seatAxis:level(vec(-.11,.51,0)).normalize(),head:level(vec(.92,.48,0))};
}

function hardware() {
  const mats=new Map(), geometries=new Map(),up=vec(0,1,0);
  function cached(map,key,make){if(!map.has(key))map.set(key,make());return map.get(key);}
  function mesh(parent,shape,color,position,name){
    const material=cached(mats,color,()=>new T.MeshStandardMaterial({
      color,roughness:.42,metalness:color===colors.pin?.22:.38
    }));
    const m=new T.Mesh(shape,material);m.position.copy(position);m.name=name||'';parent.add(m);return m;
  }
  function box(parent,pos,size,color,name){
    const m=mesh(parent,cached(geometries,'block',()=>new T.BoxGeometry(1,1,1)),color,pos,name);
    m.scale.set(...size);return m;
  }
  function fit(m,start,end,r){
    const length=end.distanceTo(start);
    m.position.copy(start).lerp(end,.5);
    m.scale.set(r,length,r);
    m.quaternion.setFromUnitVectors(up,vec().subVectors(end,start).normalize());
  }
  function rod(parent,start,end,r,color,name,segments=24){
    const g=cached(geometries,segments,()=>new T.CylinderGeometry(1,1,1,segments));
    const m=mesh(parent,g,color,start,name);fit(m,start,end,r);return m;
  }
  function pin(parent,x,y,z,length,r,color,name,segments=24){
    return rod(parent,vec(x,y,z-length/2),vec(x,y,z+length/2),r,color,name,segments);
  }
  function plate(parent,pos,shape,depth,color,name){
    const g=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:28});
    g.translate(0,0,-depth/2);return mesh(parent,g,color,pos,name);
  }
  return {box,rod,pin,plate,fit};
}
function bore(shape,x,y,r){
  const hole=new T.Path();hole.absarc(x,y,r,0,Math.PI*2,true);shape.holes.push(hole);
}
function loadArrow(parent) {
  const arrow=new T.ArrowHelper(vec(0,-1,0),vec(),.16,colors.pin,.045,.033);parent.add(arrow);
  return (p,direction,visible)=>{
    arrow.position.copy(p).add(vec(0,.15*direction,.045));
    arrow.setDirection(vec(0,-direction,0));arrow.visible=visible;
  };
}

// A pivot-mounted cylinder keeps its telescoping rod coaxial with the load pin.
function pullCylinder(root,base,neutral,reach,tools){
  const group=new T.Group();group.position.copy(base);root.add(group);
  const {box,rod,pin}=tools,r=.044,up=vec(0,1,0);
  rod(group,vec(0,.025,0),vec(0,reach,0),r,colors.ram,'cylinder barrel');
  for(const y of [.036,reach-.025])box(group,vec(0,y,0),[.105,.038,.105],colors.dark);
  for(const x of [-.038,.038])for(const z of [-.038,.038])
    rod(group,vec(x,.045,z),vec(x,reach-.018,z),.004,colors.steel);
  const piston=rod(group,vec(0,reach,0),vec(0,reach+.01,0),.014,colors.rod,'moving piston rod');
  const fixedLinkLength=Math.max(0,neutral.distanceTo(base)-reach-.24);
  const end=new T.Group();group.add(end);
  if(fixedLinkLength>.001){
    rod(end,vec(0,-.052-fixedLinkLength,0),vec(0,-.052,0),.008,colors.steel,'threaded load link');
    rod(end,vec(0,-.071-fixedLinkLength,0),vec(0,-.048-fixedLinkLength,0),.019,colors.dark,'rod coupling',6);
  }
  rod(end,vec(0,-.095,0),vec(0,-.055,0),.026,colors.adapter,'inline load cell');
  for(const z of [-.02,.02])box(end,vec(0,-.025,z),[.035,.065,.012],colors.steel);
  const eye=pin(end,0,0,0,.066,.011,colors.pin,'rod end clevis');
  box(root,base.clone().add(vec(0,-.024,0)),[.16,.04,.16],colors.dark);
  const footHeight=base.y-.044-.393;
  if(footHeight>.005)box(root,vec(base.x,.393+footHeight/2,base.z),[.08,footHeight,.08],colors.bed);
  function set(target){
    const offset=target.clone().sub(base);
    const length=offset.length();
    group.quaternion.setFromUnitVectors(up,offset.normalize());end.position.y=length;
    const top=length-.052-fixedLinkLength;
    piston.position.y=(top+reach)/2;piston.scale.y=Math.max(.001,top-reach);
  }
  set(neutral);return {set,eye};
}

function bedAndSupports(factory,root,span,mode,h){
  const {box,pin,rod}=h;
  const bench=factory.fixturePart('bench');bench.position.x=.48;
  bench.scale.set(1.99,.375,1.13);root.add(bench);
  const left=-.56,right=span+.18;
  for(const z of [-.32,.32]){
    box(root,vec((left+right)/2,bedY-.033,z),[right-left,.066,.092],colors.bed);
    box(root,vec((left+right)/2,bedY+.003,z),[right-left,.008,.026],colors.steel);
    for(const x of [left+.10,right-.10])
      box(root,vec(x,.672,z),[.08,.56,.08],colors.bed);
  }
  for(const x of [0,span]){
    const rear=x===0,link=mode==='pedal' && rear,roller=mode!=='pedal' && !rear;
    box(root,vec(x,bedY+.032,0),[.22,.062,.76],colors.steel);
    for(const dx of [-.071,.071])for(const z of [-.32,.32]){
      rod(root,vec(x+dx,bedY+.062,z),vec(x+dx,bedY+.075,z),.013,colors.bolt,'T-slot fixing',6);
    }
    // Side ears sit outside the virtual rotor and specimen. Brake rig keeps its
    // sightline open by supporting the pivot from the opposite side.
    const sideZ=rear && mode==='disc'?[.18,.25]:[-.15,.15];
    for(const z of sideZ){
      const low=bedY+.063;
      if(roller){
        pin(root,x,low+.035,z,.075,.035,colors.dark,'guided roller');
        box(root,vec(x,(low+.070+axleY)/2,z),[.076,axleY-low-.070,.042],colors.adapter);
      }else{
        box(root,vec(x,(axleY+low)/2,z),[link?.056:.094,axleY-low,.045],colors.adapter);
        if(link)pin(root,x,low,z,.074,.032,colors.dark,'rear link pivot');
      }
      pin(root,x,axleY,z,.064,.045,colors.dark,'axle bearing');
    }
    pin(root,x,axleY,rear && mode==='disc'?.06:0,rear && mode==='disc'?.47:.40,.016,colors.steel);
  }
}

// With both axle positions held, illustrate local bending/twist around the load
// point. Uniforms move the visible specimen without modifying the source mesh.
function addFlex(model,span,datum) {
  const bend={value:0},angle={value:0},materials=new Map();
  const basis={value:new T.Matrix4()},world={value:new T.Matrix4()};
  model.traverse(m=>{
    if(!m.isMesh)return;
    function copy(material){
      if(materials.has(material))return materials.get(material);
      const mat=material.clone();materials.set(material,mat);
      mat.onBeforeCompile=shader=>{
        Object.assign(shader.uniforms,{rigBend:bend,rigRoll:angle,rigInverse:basis,rigWorld:world,
          rigSection:{value:new T.Vector3(span,datum.x,datum.y)}});
        shader.vertexShader='uniform float rigBend,rigRoll; uniform mat4 rigInverse,rigWorld; uniform vec3 rigSection;\n'+shader.vertexShader;
        shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
          vec3 p=(rigInverse*modelMatrix*vec4(transformed,1.)).xyz;
          float station=p.x<rigSection.y?p.x/rigSection.y:(rigSection.x-p.x)/(rigSection.x-rigSection.y);
          float weight=smoothstep(0.,1.,clamp(station,0.,1.));
          vec2 yz=p.yz-vec2(rigSection.z,0.);
          float a=rigRoll*weight;
          vec2 d=mat2(cos(a),sin(a),-sin(a),cos(a))*yz-yz+vec2(rigBend*weight,0.);
          transformed+=inverse(mat3(modelMatrix))*mat3(rigWorld)*vec3(0.,d);
          #include <project_vertex>`);
      };
      mat.customProgramCacheKey=()=>'frame-load-v1';return mat;
    }
    m.material=Array.isArray(m.material)?m.material.map(copy):copy(m.material);
  });
  return (drop,roll)=>{
    model.updateWorldMatrix(true,false);world.value.copy(model.matrixWorld);
    basis.value.copy(world.value).invert();bend.value=drop;angle.value=roll;
  };
}

function pedalTest(root,model,span,bb,tools){
  const {rod,pin,fit}=tools;
  const crank=new T.Group(),origin=bb.clone().add(vec(0,axleY,0));root.add(crank);
  crank.position.copy(origin);
  pin(crank,0,0,0,.23,.027,colors.steel,'BB spindle');
  const reach=.175/Math.sqrt(2),offset=.21;
  const sides=[-1,1].map(side=>{
    const z=side*.121,at=vec(reach,-reach,side*offset);
    const arm=rod(crank,vec(0,0,z),vec(reach,-reach,z),.017,colors.adapter,'45° replacement crank');
    pin(crank,0,0,z,.028,.032,colors.dark);
    pin(crank,reach,-reach,(z+at.z)/2,Math.abs(at.z-z)+.035,.016,colors.pin,'pedal loading pin');
    const neutral=origin.clone().add(at);
    const cyl=pullCylinder(root,vec(neutral.x,.50,neutral.z),neutral,.36,tools);
    return {at,cyl,arm,show:loadArrow(root),side};
  });
  const reaction=vec(0,.075,.103);rod(crank,vec(0,0,.103),reaction,.014,colors.dark,'BB reaction arm');
  const rear=vec(0,axleY,.103),tie=rod(root,rear,origin.clone().add(reaction),.0065,colors.rod,'rear reaction tie rod');
  const flex=addFlex(model,span,bb);
  function update(sample,gain){
    const delta=bounded(sample.displacement,gain),roll=-Math.asin(delta/(2*offset));
    const drop=-Math.abs(delta)/2;
    crank.position.y=origin.y+drop;crank.rotation.x=roll;crank.updateMatrix();
    const endpoint=reaction.clone().applyMatrix4(crank.matrix);
    fit(tie,rear,endpoint,.0065);flex(drop,roll);
    for(const {at,cyl,show,side} of sides){
      const p=at.clone().applyMatrix4(crank.matrix);cyl.set(p);
      show(p,1,Math.abs(sample.force)>.01 && side===-Math.sign(sample.force));
    }
  }
  return {hitParts:sides.flatMap(s=>[s.cyl.eye,s.arm]),update,aim:[.50,1.11,0]};
}

function seatTest(root,model,span,seat,axis,tools){
  const {rod,pin,box}=tools;
  const saddle=new T.Group();saddle.position.set(seat.x,seat.y+axleY,seat.z);root.add(saddle);
  const top=axis.clone().multiplyScalar(.19),pad=top.clone().add(vec(-.07,0,0));
  rod(saddle,axis.clone().multiplyScalar(-.08),top,.017,colors.steel,'dummy seatpost');
  rod(saddle,vec(),axis.clone().multiplyScalar(.023),.031,colors.dark,'seat collar');
  box(saddle,pad.clone().lerp(top,.5),[.104,.026,.060],colors.adapter,'rear offset block');
  const beam=pin(saddle,pad.x,pad.y,pad.z,.46,.014,colors.pin,'seat load crosshead');
  const origin=saddle.position.clone();
  const pulls=[-.21,.21].map(z=>{
    const contact=origin.clone().add(pad).add(vec(0,0,z));
    return {cyl:pullCylinder(root,vec(contact.x,.49,z),contact,.48,tools),contact};
  });
  const flex=addFlex(model,span,seat),show=loadArrow(root);
  function update(sample,gain){
    const drop=-bounded(sample.displacement,gain);
    saddle.position.y=origin.y+drop;flex(drop,0);
    for(const {contact,cyl} of pulls)cyl.set(contact.clone().add(vec(0,drop,0)));
    show(saddle.position.clone().add(pad),Math.sign(sample.force)||1,Math.abs(sample.force)>.01);
  }
  return {hitParts:[beam,...pulls.map(p=>p.cyl.eye)],update,aim:[.49,1.34,0]};
}

function brakeTest(root,specimen,tools){
  const {rod,pin,plate,box,fit}=tools,d=specimen?.datums||{};
  const z=d.rotor?.[2]??-.070,r=d.rotorRadius??.080;
  const axle=new T.Group();axle.position.y=axleY;root.add(axle);
  const hub=pin(axle,0,0,0,.18,.030,colors.steel,'rear brake test hub');
  const disc=new T.Shape();disc.absarc(0,0,r,0,Math.PI*2,false);bore(disc,0,0,.019);
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3;
    bore(disc,Math.cos(a)*r*.58,Math.sin(a)*r*.58,r*.20);
    pin(axle,Math.cos(a)*.023,Math.sin(a)*.023,z-.003,.008,.004,colors.bolt,'rotor fastener',6);
  }
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12;bore(disc,Math.cos(a)*r*.87,Math.sin(a)*r*.87,.0028);
  }
  const rotor=plate(axle,vec(0,0,z),disc,.004,colors.steel,'brake disc');
  const leverZ=z-.049,reach=.32;
  const profile=new T.Shape();
  profile.moveTo(-.36,.020);profile.lineTo(-.03,.047);profile.quadraticCurveTo(.06,.05,.055,-.002);
  profile.quadraticCurveTo(.055,-.050,-.028,-.041);profile.lineTo(-.36,-.015);profile.closePath();
  for(const x of [-.24,-.265,-.29,-.32,-.345])bore(profile,x,0,.006);
  const arm=plate(axle,vec(0,0,leverZ),profile,.012,colors.adapter,'wheel-radius torque arm');
  pin(axle,0,0,(z+leverZ)/2,Math.abs(z-leverZ)+.022,.024,colors.dark,'lever hub bushing');
  const cal=vec(...(d.caliper||[.043,.056,z-.011]));
  const block=box(axle,cal,[.045,.045,.040],colors.caliper,'dummy caliper clamp');
  const upper=cal.clone().add(vec(.013,.013,.012)),lower=cal.clone().add(vec(.018,-.012,.012));
  // The generic mount is an illustrative adapter from the stay/dropout to the caliper.
  const anchors=[vec(.072,axleY+.109,specimen?-.066:0),vec(.083,axleY+.003,specimen?-.066:0)];
  const ties=[upper,lower].map((p,i)=>rod(root,anchors[i],p.clone().add(axle.position),.010,colors.dark,'brake mount adapter'));
  const end=vec(-reach,0,leverZ),contact=end.clone().add(axle.position);
  const cyl=pullCylinder(root,vec(contact.x,.49,contact.z),contact,.48,tools);
  const show=loadArrow(root);
  function update(sample,gain){
    const delta=bounded(sample.displacement,gain);
    axle.rotation.z=Math.asin(delta/reach);axle.updateMatrix();
    const p=end.clone().applyMatrix4(axle.matrix);cyl.set(p);
    [upper,lower].forEach((at,i)=>fit(ties[i],anchors[i],at.clone().applyMatrix4(axle.matrix),.010));
    show(p,Math.sign(sample.force)||1,Math.abs(sample.force)>.01);
  }
  return {hitParts:[hub,rotor,arm,block,cyl.eye],update,aim:[.30,1.10,0]};
}
function bounded(mm,gain){return T.MathUtils.clamp((mm||0)*.001*gain,-.045,.045);}

export function buildCyclicRig(factory,specimen,mode) {
  const root=new T.Group(),tools=hardware();
  const {model,span,bb,seat,seatAxis}=normalizeFrame(factory,specimen,mode==='pedal');
  root.name=mode+' fatigue station';model.position.y=axleY;root.add(model);
  bedAndSupports(factory,root,span,mode,tools);
  let rig;
  if(mode==='pedal')rig=pedalTest(root,model,span,bb,tools);
  else if(mode==='seat')rig=seatTest(root,model,span,seat,seatAxis,tools);
  else if(mode==='disc')rig=brakeTest(root,specimen,tools);
  else throw new RangeError('Unknown cyclic fatigue rig: '+mode);
  rig.update({force:0,displacement:0},1);
  return {root,...rig};
}
