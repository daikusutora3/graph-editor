// Keep the sequence stable so a failing case can be replayed from its seed.
export function nextSeed(seed: number) {
  return (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
}

export function seededRandom(seed: number) {
  return () => {
    seed = nextSeed(seed);
    return seed / 2 ** 32;
  };
}
