// Turns the tracker's probabilities into something steady enough to read along with.

export const FOLLOW = {
  find: 0.9,       // certainty needed to show a place for the first time
  move: 0.93,      // certainty needed to leave the shown place for a distant one
  confirm: 2,      // consecutive readings (0.32 s each) that must agree
  maybe: 0.85,     // two places that together are this likely are offered while searching
  none: 0.9,       // certainty that what is heard is not recitation
  noneFor: 6,      // consecutive readings of that before saying so
};

export class Follower {
  constructor(graph, options = {}) { this.g = graph; this.o = { ...FOLLOW, ...options }; this.reset(); }
  reset() { this.state = "searching"; this.word = -1; this.votes = 0; this.cand = -1; this.quiet = 0; this.log = []; }

  /** `r` is Tracker.read(); `time` in seconds. Returns { state, word, certainty, moved }. */
  update(r, time) {
    const { o, g } = this;
    this.quiet = r.none + r.paused > o.none ? this.quiet + 1 : 0;
    let moved = false;
    if (this.quiet >= o.noneFor) this.state = this.word < 0 ? "searching" : "paused";
    // A reading that is mostly silence or something else says nothing new about the place.
    if (this.quiet) return { state: this.state, word: this.word, certainty: r.p, moved, maybe: [], phrase: r.pPhrase > 0.5 ? r.phrase : -1 };
    const near = this.word >= 0 && this.state !== "searching" && r.word >= this.word - 12 && r.word <= this.word + 12;
    if (near && r.p > 0.5) {
      moved = r.word !== this.word;
      this.word = r.word;
      this.votes = 0;
      this.state = "following";
    } else if (r.p >= (this.word < 0 ? o.find : o.move)) {
      const same = this.cand >= 0 && Math.abs(r.word - this.cand) <= 8;
      this.votes = same ? this.votes + 1 : 1;
      this.cand = r.word;
      if (this.votes >= o.confirm) { this.word = r.word; this.state = "following"; this.votes = 0; moved = true; }
    } else this.votes = 0;
    if (this.state === "following" && moved) this.note(time);
    // Verses that open with the same words cannot be told apart yet; say which ones they are.
    const maybe = this.word < 0 && r.p > 0.3 && r.p + r.pOther > o.maybe ? [r.word, r.other].filter((_, i) => (i ? r.pOther : r.p) > 0.15) : [];
    return { state: this.state, word: this.word, certainty: r.p, moved, maybe, phrase: r.pPhrase > 0.5 ? r.phrase : -1 };
  }

  /** Keeps the list of passages heard: { from, to, start, end } in word indices and seconds. */
  note(time) {
    const { g, log, word } = this, last = log.at(-1);
    const a = g.ayahOfWord[word];
    if (last && a >= last.fromAyah && a <= last.toAyah + 1) { last.toAyah = Math.max(last.toAyah, a); last.end = time; }
    else log.push({ fromAyah: a, toAyah: a, start: time, end: time });
  }
}
