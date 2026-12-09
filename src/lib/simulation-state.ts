export const SIMULATION_RESET_EVENT = "itsewu:simulation-reset";
export function announceSimulationReset() {
  window.dispatchEvent(new Event(SIMULATION_RESET_EVENT));
}
// A cancelled run may still have an HTTP response in flight. Only the current
// generation is allowed to publish results or continue autoplay.
export function createSimulationEpoch() {
  let generation = 0;
  return { current: () => generation, invalidate: () => ++generation, isCurrent: (value: number) => value === generation };
}
