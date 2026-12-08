// How things in the station view move. A trace only says where the part is at each step; shown
// as-is the part would teleport from pose to pose. A Glide follows those poses the way a real
// stage does: it speeds up, slows down and stops on the target, with no jump and no overshoot.

/** Closer than this to the target (in scene units or radians) counts as arrived. */
const ARRIVED = 1e-4;

export class Glide {
  /** Where things are drawn right now. */
  readonly values: Float64Array;
  private velocity: Float64Array;
  private target: Float64Array;
  private rate: number;

  /** `settleSeconds`: about a quarter of the time a move takes (90 % is done after four of them). */
  constructor(size: number, settleSeconds: number) {
    this.values = new Float64Array(size);
    this.velocity = new Float64Array(size);
    this.target = new Float64Array(size);
    this.rate = 1 / settleSeconds;
  }

  /** Head for a new target from wherever the values are now, keeping the current speed. */
  aim(target: ArrayLike<number>): void {
    this.target.set(target);
  }

  /** Be at the target right now, at rest. */
  snap(target: ArrayLike<number>): void {
    this.target.set(target);
    this.values.set(target);
    this.velocity.fill(0);
  }

  /** Move for `seconds`. Returns true while there is still some way to go. */
  advance(seconds: number): boolean {
    // A critically damped spring, solved exactly for the whole time step, so a slow frame can
    // not make it overshoot or blow up.
    const w = this.rate;
    const decay = Math.exp(-w * seconds);
    let moving = false;
    for (let i = 0; i < this.values.length; i++) {
      const offset = this.values[i] - this.target[i];
      const push = this.velocity[i] + w * offset;
      const next = (offset + push * seconds) * decay;
      const speed = (this.velocity[i] - w * push * seconds) * decay;
      if (Math.abs(next) < ARRIVED && Math.abs(speed) < ARRIVED * w) {
        this.values[i] = this.target[i];
        this.velocity[i] = 0;
      } else {
        this.values[i] = this.target[i] + next;
        this.velocity[i] = speed;
        moving = true;
      }
    }
    return moving;
  }
}
