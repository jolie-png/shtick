/* The difficulty rubric: easy to enter, hard to survive.
 * Every puzzle follows it by position. The targets are guesses to test, not benchmarks:
 * compare them with real results using tools/playtest.js, then adjust. */
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BLUFFRubric = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const RUBRIC = [
    { level: 'Very easy', tests: 'General cultural awareness', target: [90, 95], warmup: true },
    { level: 'Easy', tests: 'Familiar names, objects or concepts', target: [80, 90] },
    { level: 'Medium', tests: 'Basic knowledge of the niche', target: [65, 80] },
    { level: 'Challenging', tests: 'Beyond the surface', target: [50, 65] },
    { level: 'Hard', tests: 'Genuine familiarity', target: [35, 50] }
  ];
  const GOALS = { reachQ3: [70, 100], reachQ5: [40, 100], survive: [15, 30], nextDay: [30, 100] };
  const isWarmup = i => !!(RUBRIC[i] && RUBRIC[i].warmup);
  /* The warm-up is a normal question, except that an obvious answer is free. */
  const suspicion = (kind, i) => kind === 'niche' || kind === 'wrong' || (kind === 'basic' && isWarmup(i)) ? 0 : 1;
  return { RUBRIC, GOALS, isWarmup, suspicion };
});
