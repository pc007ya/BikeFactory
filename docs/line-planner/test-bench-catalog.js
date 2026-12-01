// IDs are also stored in planner configurations and used in the test-bench URL.
export const benchNames=Object.freeze({
  horizontal:'水平力疲勞', pedal:'踩踏疲勞', seat:'中管疲勞',
  disc:'後碟煞座疲勞', forward:'前倒衝擊', backward:'後倒衝擊'
});
export function benchMode(operation) {
  return Object.hasOwn(benchNames,operation?.testMode)?operation.testMode:'horizontal';
}
