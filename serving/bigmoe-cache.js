'use strict';

class BigMoeByteLRU {
  constructor(capacityMiB) {
    this.capacityMiB = capacityMiB;
    this.usedMiB = 0;
    this.entries = new Map();
    this.evictions = 0;
  }

  access(key, sizeMiB) {
    if (this.entries.has(key)) {
      const size = this.entries.get(key);
      this.entries.delete(key);
      this.entries.set(key, size);
      return true;
    }
    // Bound floating-point summation error at exact fractional-MiB fits.
    const limit = this.capacityMiB * (1 + Number.EPSILON * (this.entries.size + 2));
    if (!(this.capacityMiB > 0) || sizeMiB > limit) return false;
    while (this.usedMiB + sizeMiB > limit && this.entries.size) {
      const oldestKey = this.entries.keys().next().value;
      const oldestSize = this.entries.get(oldestKey);
      this.entries.delete(oldestKey);
      this.usedMiB -= oldestSize;
      this.evictions++;
    }
    this.entries.set(key, sizeMiB);
    this.usedMiB = Math.min(this.capacityMiB, this.usedMiB + sizeMiB);
    return false;
  }
}
