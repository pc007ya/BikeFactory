import * as T from './vendor/three.module.min.js';
import {createTestBench} from './test-bench.js';
import {createSceneModel} from './scene-model.js';

export function createRig(host,specimen,onPick,mode='horizontal') {
  const renderer=new T.WebGLRenderer({antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  const canvas=renderer.domElement;
  host.prepend(canvas);
  const scene=new T.Scene(),perspective=new T.PerspectiveCamera(32,1,.02,100);
  const orthographic=new T.OrthographicCamera(-2,2,2,-2,.02,100);
  scene.background=new T.Color(0xe1e9e6);
  scene.add(new T.HemisphereLight(0xffffff,0xa9a99a,2.4));
  const light=new T.DirectionalLight(0xfff4dd,2.6);
  light.position.set(-1,4,3);scene.add(light);

  // Each fixture owns its workpiece clone. Source GLB buffers remain reusable.
  const borrowed=new Set();
  for(const part of [specimen?.model,specimen?.motor])part?.traverse(o=>{
    if(o.geometry)borrowed.add(o.geometry);
    for(const m of [].concat(o.material||[]))borrowed.add(m);
  });
  const factory=createSceneModel();
  const local=specimen?{...specimen,model:specimen.model.clone(true),motor:specimen.motor?.clone(true)}:null;
  const machine=createTestBench(factory,local,mode);
  scene.add(machine.root);
  const floor=new T.Mesh(new T.PlaneGeometry(40,40),new T.MeshStandardMaterial({color:0xcbd5d0}));
  floor.rotation.x=-Math.PI/2;scene.add(floor);
  const grid=new T.GridHelper(10,40,0xb6c3bd,0xc0cdc6);grid.position.y=.001;scene.add(grid);
  const box=new T.Box3().setFromObject(machine.root);
  const size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
  const focus=machine.aim?new T.Vector3(...machine.aim):center;
  const yawHome=mode==='pedal'?.60:mode==='seat'?.50:mode==='disc'?Math.PI-.38:.27;
  const ray=new T.Raycaster();
  let view='operator',yaw=yawHome,pitch=.19,zoom=1,drag=null,disposed=false;
  let camera=perspective,width=0,height=0;
  function draw(){
    if(disposed||!host.clientWidth||!host.clientHeight)return;
    const w=host.clientWidth,h=host.clientHeight,aspect=w/h;
    if(w!==width||h!==height){renderer.setSize(w,h,false);width=w;height=h;}
    if(view==='operator'){
      camera=perspective;camera.aspect=aspect;
      const hFit=Math.max(size.y*.55,1.1),wFit=Math.max(size.x*.48,1.14);
      const radius=zoom*Math.max(hFit,wFit/aspect)/Math.tan(T.MathUtils.degToRad(16));
      const aim=focus;
      camera.position.set(aim.x+radius*Math.sin(yaw)*Math.cos(pitch),aim.y+radius*Math.sin(pitch),aim.z+radius*Math.cos(yaw)*Math.cos(pitch));
      camera.up.set(0,1,0);camera.lookAt(aim);
    }else{
      camera=orthographic;
      const side=view==='side',top=view==='top';
      const half=zoom*.55*Math.max(top?size.z:size.y,(side||top?size.x:size.z)/aspect,.6);
      Object.assign(camera,{left:-half*aspect,right:half*aspect,top:half,bottom:-half});
      camera.position.copy(center);
      if(side)camera.position.z+=mode==='disc'?-8:8;else if(top)camera.position.y+=8;else camera.position.x+=8;
      camera.up.set(0,top?0:1,top?-1:0);camera.lookAt(center);
    }
    camera.updateProjectionMatrix();renderer.render(scene,camera);
  }
  const observer=new ResizeObserver(draw);observer.observe(host);
  canvas.onpointerdown=e=>{drag={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY};canvas.setPointerCapture(e.pointerId);};
  canvas.onpointermove=e=>{
    if(!drag)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)>4){
      if(view!=='operator'){
        yaw=view==='front'?Math.PI/2:0;pitch=view==='top'?1.48:0;view='operator';
      }
      yaw-=dx*.008;pitch=T.MathUtils.clamp(pitch+dy*.006,-.10,1.48);draw();
    }
    drag.x=e.clientX;drag.y=e.clientY;
  };
  canvas.onpointerup=e=>{
    if(drag&&Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)<6){
      const rect=canvas.getBoundingClientRect();
      ray.setFromCamera({x:2*(e.clientX-rect.left)/rect.width-1,y:1-2*(e.clientY-rect.top)/rect.height},camera);
      if(ray.intersectObjects(machine.hitParts,true).length)onPick();
    }
    drag=null;
  };
  canvas.onpointercancel=()=>{drag=null;};
  canvas.addEventListener('wheel',e=>{e.preventDefault();zoom=T.MathUtils.clamp(zoom*Math.exp(e.deltaY*.001),.45,2.4);draw();},{passive:false});
  draw();
  return {
    dropMasses:machine.dropMasses,
    update(sample,gain){machine.update(sample,gain);draw();},
    view(value){view=value===true?'side':value||'operator';yaw=yawHome;pitch=.19;zoom=1;draw();},
    dispose(){
      disposed=true;observer.disconnect();
      const assets=new Set();
      scene.traverse(o=>{
        if(o.geometry)assets.add(o.geometry);
        for(const m of [].concat(o.material||[]))assets.add(m);
      });
      for(const asset of assets)if(!borrowed.has(asset))asset.dispose();
      renderer.dispose();renderer.forceContextLoss();canvas.remove();
    }
  };
}
