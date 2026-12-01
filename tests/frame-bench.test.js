import {test} from 'node:test';
import assert from 'node:assert/strict';
import {benchMode,benchNames} from '../docs/line-planner/test-bench-catalog.js';
import {defaultSpan,endOf,isDrop,parseRecording,simulated,toCsv} from '../docs/line-planner/fatigue-data.js';
import {createSceneModel} from '../docs/line-planner/scene-model.js';
import {exampleConfig,validateConfig} from '../docs/line-planner/simulation.js';
import {createTestBench} from '../docs/line-planner/test-bench.js';

test('legacy horizontal configuration and five-column instrument export remain loadable',()=>{
  assert.equal(benchMode({visualType:'fatigue'}),'horizontal');
  const recording=parseRecording('time_s,cycle,target_N,force_N,displacement_mm\n0,0,0,0,0\n1,1,300,294,1.47');
  assert.equal(recording.mode,'horizontal');
  assert.equal(recording.rows[1].displacement,1.47);
});

for(const mode of Object.keys(benchNames)){
  test(mode+' fixture mounts, responds to its signal and round trips its recording',()=>{
    const factory=createSceneModel(),machine=createTestBench(factory,null,mode);
    const config={mode,amplitude:300,cycles:2,frequency:1,span:defaultSpan,angle:14,dropMasses:machine.dropMasses};
    assert.deepEqual(simulated(-.001,config),simulated(0,config));
    const duration=endOf(config),times=[0,duration*.21,duration*.72,duration];
    const samples=times.map(t=>simulated(t,config));
    const signature=()=>{machine.root.updateMatrixWorld(true);const numbers=[];
      machine.root.traverse(obj=>{numbers.push(...obj.matrixWorld.elements);});
      assert.ok(numbers.every(Number.isFinite));return numbers;};
    machine.update(samples[0],10);const initial=signature();
    machine.update(samples[1],10);assert.notDeepEqual(signature(),initial);
    assert.ok(machine.hitParts.length>0);
    const replay=parseRecording(toCsv(samples,mode));assert.equal(replay.mode,mode);
    for(const s of replay.rows){machine.update(s,replay.gain);signature();}
    if(isDrop(mode)){
      assert.equal(samples.at(-1).impactPhase,'contact');
      assert.ok(samples[0].displacement>samples[1].displacement);
      assert.ok(Math.abs(samples.at(-1).displacement)<.001);
    }
    const configWithBench=exampleConfig(),op=configWithBench.stations[0].operations[0];
    Object.assign(op,{visualType:'fatigue',testMode:mode});
    assert.deepEqual(validateConfig(configWithBench),[]);
    const inventory=factory.sync(configWithBench);
    assert.ok(inventory.machines.some(m=>m.category==='fatigue'));
    factory.dispose();
  });
}
