import * as T from './vendor/three.module.min.js';
import {buildFatigueMachine} from './fatigue-machine.js';
import {buildCyclicRig} from './multi-fatigue-rigs.js';
import {buildImpactRig} from './impact-rigs.js';

export function createTestBench(factory,specimen,mode='horizontal') {
  if(mode==='forward'||mode==='backward')return buildImpactRig(factory,specimen,mode);
  if(mode!=='horizontal')return buildCyclicRig(factory,specimen,mode);
  const machine=buildFatigueMachine(factory,specimen);
  const {work,span,slide,arrow,axleY}=machine;
  const direction=new T.Vector3();
  return {...machine,aim:[.83,1.14,0],update(sample,gain=10){
    const dx=sample.displacement*.001*gain;
    work.scale.x=1+dx/span;
    slide.position.x=span+dx;
    arrow.visible=Math.abs(sample.force)>.01;
    arrow.position.set(span+dx,axleY+.095,.15);
    arrow.setDirection(direction.set(sample.force<0?-1:1,0,0));
  }};
}
