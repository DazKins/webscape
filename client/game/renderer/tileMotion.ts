// Each confirmed step takes one tick. Ease into the first step to keep a
// small reserve for packet jitter without waiting to start or predicting a
// destination. Subsequent steps consume the unused fraction of the frame.
export default class TileMotion {
  x: number;
  z: number;
  private toX: number;
  private toZ: number;
  private dx = 0;
  private dz = 0;
  private elapsed = 0;
  private reserve = 0;
  private progress = 1;

  constructor(x: number, z: number) {
    this.x = this.toX = x;
    this.z = this.toZ = z;
  }

  get moving() { return this.progress < 1; }
  get heading() { return Math.atan2(this.dx, this.dz); }

  // Return distance travelled along the path, including both sides of a turn.
  update(x: number, z: number, deltaSeconds: number, tickSeconds: number): number {
    const next = x !== this.toX || z !== this.toZ;
    if (Math.abs(x - this.toX) > 1 || Math.abs(z - this.toZ) > 1) {
      // Teleport or missed updates. Never interpolate through intervening walls.
      this.x = this.toX = x;
      this.z = this.toZ = z;
      this.progress = 1;
      return 0;
    }
    if (!this.moving && !next) return 0;

    let remaining = Math.max(0, deltaSeconds);
    let distance = 0;
    if (this.moving) {
      const used = Math.min(remaining, tickSeconds + this.reserve - this.elapsed);
      distance = this.advance(used, tickSeconds);
      remaining -= used;
    }
    if (!this.moving && next) {
      this.dx = x - this.toX;
      this.dz = z - this.toZ;
      this.toX = x;
      this.toZ = z;
      this.elapsed = this.progress = 0;
      this.reserve = distance > 0 ? 0 : Math.min(0.07, tickSeconds * 0.15);
      distance += this.advance(remaining, tickSeconds);
    }
    return distance;
  }

  private advance(seconds: number, tickSeconds: number) {
    this.elapsed += seconds;
    // Integrate a linear acceleration ramp, reaching full speed after 2r.
    const travelTime = this.elapsed < 2 * this.reserve
      ? this.elapsed ** 2 / (4 * this.reserve)
      : this.elapsed - this.reserve;
    const previous = this.progress;
    this.progress = travelTime >= tickSeconds - 1e-9 ? 1 : travelTime / tickSeconds;
    this.x = this.toX - this.dx * (1 - this.progress);
    this.z = this.toZ - this.dz * (1 - this.progress);
    return (this.progress - previous) * Math.hypot(this.dx, this.dz);
  }
}
