// "Latest request wins": a guard for async work whose result should be dropped if a newer
// request started while it was in flight (for example two preset loads, slow one finishing last).

export interface Ticket {
  /** True while no newer request has begun. Check it after every await. */
  isCurrent(): boolean;
}

export class LatestOnly {
  private newest = 0;

  begin(): Ticket {
    const mine = ++this.newest;
    return { isCurrent: () => mine === this.newest };
  }
}
