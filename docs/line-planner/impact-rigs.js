import * as THREE from './vendor/three.module.min.js';
import {normalizeFrame} from './multi-fatigue-rigs.js';

// GIANTbike FRM·20/21. x runs from rear axle to front axle; all dimensions
// here are metres and illustrative. Only the released frame assembly rotates.
export function buildImpactRig(factory, specimen, mode) {
  if (mode !== 'forward' && mode !== 'backward') throw new Error('Unknown falling-frame setup');
  const forward = mode === 'forward';
  const {model, span, bb, seat, seatAxis,head} = normalizeFrame(factory, specimen);
  const root = new THREE.Group();
  root.name = forward ? 'FRM21-falling-frame' : 'FRM20-reverse-falling-frame';
  const finish = (color,metalness=.45) => new THREE.MeshStandardMaterial({color,metalness,roughness:.43});
  const aluminium = finish(0x97a6ac), dark = finish(0x33454d), green = finish(0x247a68);
  const yellow = finish(0xeaac3e), blue = finish(0x427e92), ballast = finish(0x425468);
  const steel = finish(0xabb9bd,.68), rubber = finish(0x354046,.08);

  function part(parent,name,geometry,material,x,y,z) {
    const mesh = new THREE.Mesh(geometry,material);
    mesh.name=name; mesh.position.set(x,y,z); parent.add(mesh); return mesh;
  }
  function block(parent,name,mat,x,y,z,width,height,depth) {
    return part(parent,name,new THREE.BoxGeometry(width,height,depth),mat,x,y,z);
  }
  function pin(parent,name,mat,x,y,z,radius,length) {
    const mesh=part(parent,name,new THREE.CylinderGeometry(radius,radius,length,32),mat,x,y,z);
    mesh.rotation.x=Math.PI/2; return mesh;
  }
  function rod(parent,name,mat,from,to,radius) {
    const start=new THREE.Vector3(...from), end=new THREE.Vector3(...to);
    const dir=end.clone().sub(start);
    const mesh=part(parent,name,new THREE.CylinderGeometry(radius,radius,dir.length(),16),mat,0,0,0);
    mesh.position.addVectors(start,end).multiplyScalar(.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize());return mesh;
  }

  const pivotX=forward?0:span, strikeX=forward?span:0;
  const bedY=.24, spacerHeight=forward?0:.095, axleY=.59+spacerHeight, rollerRadius=.046;
  const bedLength=span+1;
  for(const z of [-.29,.29]) {
    block(root,'extruded-base-rail',aluminium,span/2,bedY-.09,z,bedLength,.18,.13);
    for(const offset of [-.043,.040])
      block(root,'rail-slot',dark,span/2,bedY-.09+offset,z+Math.sign(z)*.066,bedLength-.01,.009,.003);
    for(const x of [-.37,span+.37]) {
      block(root,'leveling-foot',rubber,x,.026,z,.15,.036,.15);
      rod(root,'leveling-screw',steel,[x,.043,z],[x,.1,z],.027);
    }
  }
  for(const x of [-.32,pivotX,strikeX,span+.32])
    block(root,'base-crossmember',dark,x,bedY-.078,0,.11,.14,.55);
  for(const x of [pivotX,strikeX]) {
    block(root,'mounting-plate',steel,x,bedY+.018,0,.34,.036,.72);
    for(const dx of [-.13,.13])for(const z of [-.28,.28])
      block(root,'rail-clamp',dark,x+dx,bedY+.047,z,.034,.023,.04);
    if(!forward) {
      // A93 raises the striking table and bearing pedestal as a pair.
      for(const z of [-.17,.17])
        block(root,'A93-spacer-foot',blue,x,bedY+.036+spacerHeight/2,z,.275,spacerHeight,.12);
      block(root,'A93-spacer-bridge',blue,x,bedY+.036+spacerHeight-.012,0,.275,.024,.43);
    }
  }
  const supportBottom=bedY+.036+spacerHeight;
  const strikeDeck=axleY-rollerRadius;
  block(root,'impact-anvil-body',dark,strikeX,(supportBottom+strikeDeck-.035)/2,0,.31,
        strikeDeck-.035-supportBottom,.36);
  const anvil=block(root,'steel-impact-face',steel,strikeX,strikeDeck-.0175,0,.39,.035,.42);
  for(const z of [-.158,.158]) {
    const height=axleY-supportBottom;
    block(root,'bearing-pedestal',aluminium,pivotX,supportBottom+height/2,z,.12,height,.068);
    block(root,'bearing-foot',green,pivotX,supportBottom+.02,z,.24,.04,.11);
    pin(root,'bearing-housing',green,pivotX,axleY,z,.071,.084);
    pin(root,'bearing-ring',steel,pivotX,axleY,z+Math.sign(z)*.046,.046,.012);
  }
  pin(root,'pivot-axle',yellow,pivotX,axleY,0,.021,.45);

  const pivot=new THREE.Group();pivot.name='drop-pivot';pivot.position.set(pivotX,axleY,0);
  root.add(pivot);
  const assembly=new THREE.Group();assembly.name='weighted-frame';assembly.position.x=-pivotX;
  pivot.add(assembly);assembly.add(model);
  if(specimen?.motor) assembly.add(specimen.motor.clone(true));
  // Replace the road fork by an illustrative A33 impact fork. The public
  // bare-frame factory puts only its fork blade in the metal material batch.
  model.traverse(part=>{
    if(specimen ? /^FORK(?:_|\s|\||$)/i.test(part.name) : part.userData.visualPart==='metal')
      part.visible=false;
  });
  const frontHub=new THREE.Vector3(span,0,0);
  const steeringAxis=head.clone().sub(frontHub).normalize();
  const crown=head.clone().addScaledVector(steeringAxis,-.16);
  const steererTop=head.clone().addScaledVector(steeringAxis,.055);
  rod(assembly,'A33-steerer',steel,crown.toArray(),steererTop.toArray(),.016);
  pin(assembly,'A33-crown',dark,crown.x,crown.y,0,.033,.164);
  for(const z of [-.065,.065]) {
    rod(assembly,'A33-rigid-fork-leg',aluminium,[crown.x,crown.y,z],[span,0,z],.024);
    pin(assembly,'impact-fork-axle-eye',dark,span,0,z,.035,.041);
  }
  // Fixtures and the two ballast stacks rotate with the specimen.
  const top=seat.clone().addScaledVector(seatAxis,.13);
  rod(assembly,'seatpost-adapter',steel,seat.toArray(),top.toArray(),.019);
  function loadStack(name,point,radius) {
    pin(assembly,name+'-shaft',steel,point.x,point.y,0,.017,.35);
    for(const sign of [-1,1]) {
      for(let j=0;j<3;j++)
        pin(assembly,name+'-plate',ballast,point.x,point.y,sign*(.102+.023*j),radius,.0215);
      pin(assembly,name+'-lock',steel,point.x,point.y,sign*.167,.027,.017);
    }
  }
  loadStack('A31-BB',bb,.102);
  loadStack('A63-seatpost',top,.085);
  const roller=pin(assembly,'striking-roller',yellow,strikeX,0,0,rollerRadius,.15);
  const rollerPin=pin(assembly,'roller-axle',steel,strikeX,0,0,.018,.25);
  // A36 at the rotation axis tracks the pitch of the frame.
  block(assembly,'A36-angle-encoder-arm',aluminium,pivotX,.045,.222,.035,.12,.024);
  pin(assembly,'A36-angle-encoder',blue,pivotX,0,.24,.037,.026);

  // Drop-height scale is behind the contact point, clear of the swinging frame.
  const gaugeX=strikeX+(forward?.25:-.25);
  block(root,'scale-foot',dark,gaugeX,bedY+.022,-.26,.15,.044,.13);
  block(root,'displacement-scale',aluminium,gaugeX,(bedY+1.55)/2,-.26,.042,1.55-bedY,.035);
  for(let i=0;i<20;i++) {
    const major=i%4===0;
    block(root,'gauge-tick',dark,gaugeX,strikeDeck+i*.045,-.24,major?.038:.021,.004,.003);
  }
  const heightTab=block(root,'height-pointer',yellow,gaugeX,strikeDeck,-.217,.092,.015,.018);
  // The hoist winds above the striking end. The short chain stays attached
  // to the release head while the frame falls independently.
  const towerY=1.81, barZ=-.47;
  for(const x of [-.39,span+.39]) {
    block(root,'hoist-column',aluminium,x,(towerY+bedY)/2,barZ,.059,towerY-bedY,.059);
    block(root,'column-foot',dark,x,bedY-.035,-.35,.12,.07,.3);
  }
  block(root,'hoist-crossbeam',aluminium,span/2,towerY,barZ,span+.9,.075,.075);
  const hoistX=strikeX+(forward?-.035:.035);
  block(root,'hoist-overarm',dark,hoistX,towerY-.015,-.23,.12,.063,.5);
  pin(root,'lifting-drum',green,hoistX,towerY-.07,0,.057,.145);
  const cable=rod(root,'lifting-line',dark,[0,0,0],[0,1,0],.0035);
  const hook=block(root,'release-head',blue,hoistX,.9,0,.027,.044,.03);
  const lineTop=new THREE.Vector3(hoistX,towerY-.11,0),hookTip=new THREE.Vector3();
  const direction=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
  const hitParts=[roller,rollerPin,anvil];
  function update(sample) {
    const angle=THREE.MathUtils.degToRad(Math.max(0,Number(sample.angle)||0));
    pivot.rotation.z=angle*(forward?1:-1);
    heightTab.position.y=strikeDeck+span*Math.sin(angle);
    if(sample.impactPhase==='ready') {
      hookTip.set(pivotX+(strikeX-pivotX)*Math.cos(angle),axleY+span*Math.sin(angle)+rollerRadius+.022,0);
    }else{
      hookTip.set(hoistX,towerY-.22,0);
    }
    hook.position.copy(hookTip);direction.subVectors(lineTop,hookTip);
    cable.position.addVectors(lineTop,hookTip).multiplyScalar(.5);
    cable.scale.y=direction.length();cable.quaternion.setFromUnitVectors(up,direction.normalize());
    yellow.emissive.setHex(sample.impactPhase==='contact'?0x441e00:0);
  }
  update({angle:0});
  const dropMasses=[{mass:50,x:bb.x,y:bb.y},{mass:30,x:top.x,y:top.y}];
  return {root,hitParts,update,span,dropMasses,aim:[span/2,(axleY+.34),0]};
}
