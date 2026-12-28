/* Days, puzzle numbers, streaks and the share text. Pure functions, no DOM. */
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BLUFFProgress = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const DAY = 864e5;
  /* The day changes at 00:00 UTC for everyone, so every time zone gets the same puzzle. */
  const dateOf = now => new Date(now).toISOString().slice(0, 10);
  const msToReset = now => DAY - (now % DAY);

  /* Finds today's puzzle. The number is its position in the schedule, so it never shifts. */
  function today(schedule, now) {
    const date = dateOf(now), days = schedule.days, i = days.findIndex(d => d.date === date);
    const live = (n, extra) => ({ state: 'live', number: n + 1, id: (days[n] || {}).puzzle, date, tease: (days[n + 1] || {}).tease || '', ...extra });
    if (i >= 0) return live(i);
    /* Before launch, "previewFrom" runs the same puzzles early for testers. Their scores are kept apart. */
    const early = schedule.previewFrom ? Math.round((Date.parse(date) - Date.parse(schedule.previewFrom)) / DAY) : -1;
    if (date < days[0].date && early >= 0 && early < days.length) return live(early, { preview: true });
    if (date < days[0].date) return { state: 'soon', date, opens: days[0].date };
    /* After the last day it starts over from "loopFrom", so there is always a name tag. The numbers keep counting up. */
    if (Number.isInteger(schedule.loopFrom) && date > days[days.length - 1].date) {
      const from = schedule.loopFrom, n = Math.round((Date.parse(date) - Date.parse(days[0].date)) / DAY), at = k => days[k < days.length ? k : from + (k - days.length) % (days.length - from)];
      return live(n, { id: at(n).puzzle, tease: at(n + 1).tease || '' });
    }
    const past = days.filter(d => d.date < date);
    return { state: 'empty', date, past: past.map(d => d.puzzle), hasMore: past.length < days.length };
  }

  const blankStats = () => ({ streak: 0, best: 0, played: 0, won: 0, last: 0 });
  const isCount = n => Number.isInteger(n) && n >= 0;
  const cleanStats = s => s && ['streak', 'best', 'played', 'won', 'last'].every(k => isCount(s[k])) ? s : blankStats();

  /* Streaks follow puzzle numbers, not dates: a day with no puzzle can't break one. */
  function record(stats, number, win) {
    const s = { ...cleanStats(stats) };
    if (s.last >= number) return s; // already counted
    s.streak = win ? (s.last === number - 1 ? s.streak + 1 : 1) : 0;
    s.best = Math.max(s.best, s.streak);
    s.played++; if (win) s.won++;
    s.last = number;
    return s;
  }
  /* A streak you haven't kept up shows as 0, even before you play again. */
  const currentStreak = (stats, number) => { const s = cleanStats(stats); return s.last >= number - 1 ? s.streak : 0; };

  /* The pills, in a form that can be pasted anywhere: believed, suspicious, exposed, never got there. */
  const pasted = (log, win, total = 5) => log.map((x, i) => !win && i === log.length - 1 ? '🟥' : x.free || x.kind === 'niche' ? '🟨' : '🟧').join('') + '⬜'.repeat(Math.max(0, total - log.length));

  const MARK = { niche: ':)', basic: ':/', unsure: ':/', late: ':|', wrong: ':O', bluff: ';)' };
  /* A win by someone who seems to really know this: every scored answer was a good one, with no suspicions and no bluff.
   * In the warm-up an obvious answer is fine too, because real fans say those first. */
  const genuine = (log, win) => !!win && log.every((x, i) => x.kind === 'niche' || (i === 0 && x.free && x.kind === 'basic'));
  /* The exchange people may choose to share: how they got caught or, for winners, their closest call. */
  function moment(questions, log, win) {
    const slip = x => !x.free && x.kind !== 'niche';
    let i = log.length - 1;
    const bluff = win ? log.findIndex(x => x.kind === 'bluff') : -1; // the one he fell for beats any close call
    if (bluff >= 0) return { ask: questions[bluff].ask, answer: log[bluff].answer, reply: log[bluff].text, win };
    if (win) while (i >= 0 && !(slip(log[i]) && log[i].answer)) i--;
    return i < 0 || !slip(log[i]) ? null : { ask: questions[i].ask, answer: log[i].answer, reply: log[i].text, win };
  }
  /* Nothing here gives away a question or an answer unless the player adds their moment.
   * "max" is for sites with a length limit: the question goes first, then the moment. */
  function shareText({ number, identity, log, win, streak, url, moment: m, exposed, preview, max = Infinity }) {
    // A wrong first answer has no suspicions to mention. Really knowing it is worth bragging about, so that one says 0.
    const sus = log.filter(x => !x.free && x.kind !== 'niche' && x.kind !== 'wrong').length, count = genuine(log, win) || sus ? ', ' + sus + (sus === 1 ? ' suspicion' : ' suspicions') : '';
    const build = (withAsk, withMoment) => {
      const head = ['Shtick ' + (preview ? 'preview ' : '') + '#' + number + ': ' + identity,
        pasted(log, win),
        (genuine(log, win) ? 'Wasn’t even faking' : win ? sus ? 'Marcus mostly bought it' : 'Marcus bought it' : 'Exposed on question ' + log.length) + count,
        streak > 1 ? streak + ' days undetected' : '',
        exposed ? exposed + '% of people got exposed today' : ''].filter(Boolean).join('\n');
      const scene = m && withMoment ? [withAsk ? 'Marcus: ' + m.ask : '', 'Me: ' + (m.answer || '...'), 'Marcus: ' + m.reply].filter(Boolean).join('\n') : '';
      return [head, scene, url ? 'Can you fake it? ' + url : ''].filter(Boolean).join('\n\n');
    };
    return [build(true, true), build(false, true), build(false, false)].find((t, i) => i === 2 || t.length <= max);
  }
  /* "81% of people got exposed today." Says nothing until enough people have played for it to mean something. */
  function crowd(s, minimum = 20) {
    if (!s || !isCount(s.played) || !isCount(s.exposed) || s.played < minimum || s.exposed > s.played) return null;
    const by = Array.isArray(s.byQuestion) ? s.byQuestion : [], top = Math.max(0, ...by);
    return { exposed: Math.round(s.exposed / s.played * 100), worst: top ? by.indexOf(top) + 1 : 0 };
  }

  /* Rejects a saved game that is damaged or from another puzzle. */
  function validRun(run, number, total) {
    return !!run && run.number === number && isCount(run.i) && run.i < total && isCount(run.sus) && run.sus <= 3 &&
      Array.isArray(run.log) && run.log.length <= total && run.log.every(x => x && MARK[x.kind]) &&
      ['ask', 'react', 'done'].includes(run.phase) && (run.phase !== 'ask' || (Number.isFinite(run.ends) && run.log.length === run.i)) &&
      (run.phase === 'ask' || run.log.length === run.i + 1);
  }

  return { dateOf, msToReset, today, record, currentStreak, cleanStats, shareText, validRun, moment, genuine, crowd, MARK };
});
