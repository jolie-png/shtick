/* The game: screens, timer, saving. Content lives in /content, rules for answers in grading.js. */
(function () {
  'use strict';
  const { grade, normalize, terms } = BLUFFGrading;
  const { blocked } = BLUFFBlocked;
  const P = BLUFFProgress;
  const { isWarmup, suspicion } = BLUFFRubric;
  const { react } = BLUFFDialogue;
  const STAND_BY = true; // the once-a-round "stand by it" bluff, plus one chance to change an answer instead. Set to false for a plain free retry.
  const SECONDS = 20, SLOW = 40, MAX_SUS = 2, RETRY_SECONDS = 8, HURRY = 5; // the timer turns red and counts for the last few
  const $ = id => document.getElementById(id);

  /* ---- Marcus, drawn in a few lines ---- */
  const HEAD = '<path d="M27 44c-3 20 2 45 24 46 21 1 27-24 23-47"/><path d="M25 43C23 24 36 17 51 17S79 24 77 42Q50 37 25 43z"/><path d="M51 17V10M51 17C41 22 38 31 39 39M51 17C61 22 64 31 63 39"/><path d="M51 10C45 4 35 4 33 8C35 13 45 13 51 10C57 4 67 3 69 7C67 12 57 13 51 10z"/>';
  const LOOK = {
    lean: '<circle class="dot" cx="34" cy="62" r="3.5"/><circle class="dot" cx="55" cy="62" r="3.5"/><path d="M34 53l12 1M55 49c3-5 9-5 12-1M44 76l14-3"/>', // squinting at your tag
    idle: '<circle class="dot" cx="40" cy="58" r="3.5"/><circle class="dot" cx="61" cy="58" r="3.5"/><path d="M43 75c5 1 10 1 15-1"/>',
    good: '<path d="M35 59c2-4 8-4 10 0M56 59c2-4 8-4 10 0M40 72c5 7 16 7 21-1"/>',
    sus: '<circle class="dot" cx="40" cy="60" r="3.5"/><circle class="dot" cx="61" cy="59" r="3.5"/><path d="M34 53l12 1M55 49c3-5 9-5 12-1M44 76l14-3"/>',
    mad: '<circle class="dot" cx="41" cy="61" r="3.5"/><circle class="dot" cx="60" cy="61" r="3.5"/><path d="M34 51l12 5M67 51l-12 5M42 77c5-4 12-4 17 0"/>',
    out: '<circle cx="39" cy="59" r="6"/><circle cx="62" cy="59" r="6"/><circle class="dot" cx="41" cy="61" r="2"/><circle class="dot" cx="64" cy="61" r="2"/><path d="M45 77c0-7 11-7 11 0s-11 7-11 0z"/>',
    caught: '<circle cx="39" cy="59" r="6"/><circle cx="62" cy="59" r="6"/><circle class="dot" cx="37" cy="61" r="2"/><circle class="dot" cx="60" cy="61" r="2"/><path d="M45 77c0-7 11-7 11 0s-11 7-11 0z"/>', // the same, looking the other way
    fake: '<circle class="dot" cx="45" cy="57" r="3.5"/><circle class="dot" cx="66" cy="57" r="3.5"/><path d="M34 49c3-3 8-4 11-3M57 46c4-1 8 0 11 3M40 75c3-4 6 3 9 0s6 3 9 0 5 2 6 0M84 52c-4 6-5 8-5 10a5 5 0 0 0 10 0c0-2-1-4-5-10z"/>', // he has no idea either
    sorry: '<circle class="dot" cx="36" cy="61" r="3.5"/><circle class="dot" cx="57" cy="61" r="3.5"/><path d="M32 53c3-1 6-3 7-6M55 47c2 3 6 5 10 6M39 75c4 4 11 4 15-1"/>', // a sheepish little smile: you really did know
    bored: '<path d="M34 60c2 3 9 3 11 0M56 60c2 3 9 3 11 0M84 42h9l-9 10h9M97 26h6l-6 7h6"/><ellipse cx="50.5" cy="76" rx="5" ry="6.5"/>' // you took so long he fell asleep
  };
  // While you play, he looks over at your name tag. (When you're caught, his eyes are already on it.)
  const face = (look, atTag) => '<svg class="face" viewBox="0 0 100 100" aria-hidden="true">' + HEAD + (atTag && look !== 'out' ? '<g transform="translate(4 0)">' + LOOK[look] + '</g>' : LOOK[look]) + '</svg>';
  const RESTING = ['idle', 'sus', 'mad', 'out'];           // his mood by suspicion count
  const TRAIL = { niche: 'good', basic: 'sus', unsure: 'sus', late: 'bored', wrong: 'out' };
  // Nothing in a warm-up looks like a mistake unless it was one.
  const look = x => x.kind === 'late' ? 'bored' : x.kind === 'bluff' ? 'fake' : !x.free ? TRAIL[x.kind] : x.kind === 'basic' ? 'good' : 'idle';
  /* Names on tags shrink to fit, so the tag needs to know how long the name is. */
  const together = text => text.replace(/ (?=\d)/g, '\u00a0'); // keeps “Formula 1” on one line
  const name = (el, text) => { el.textContent = together(text); el.closest('.sticker').style.setProperty('--n', text.length > 20 ? text.length / 2 + 4 : text.length); }; // long ones get two lines
  const hand = text => { const s = document.createElement('span'); s.className = 'hand'; s.textContent = text; return s; };

  /* The pills on top: yellow is believed, orange is suspicious, red is the answer that got you exposed. */
  const PILL = { believed: '#ffc93c', suspicious: '#ff9238', exposed: '#f4604a', ahead: '#e8e8e8' };
  const verdict = (x, i) => run.out && i === run.log.length - 1 ? 'exposed' : x.free || x.kind === 'niche' ? 'believed' : 'suspicious';
  function pills() {
    const total = puzzle.questions.length, done = run.log.map(verdict), asking = run.phase === 'ask';
    $('pills').innerHTML = Array.from({ length: total }, (_, i) => '<i class="' + (done[i] || (asking && i === run.i ? 'now' : '')) + '"></i>').join('');
    $('pills').setAttribute('aria-label', (asking ? 'Question ' + (run.i + 1) + ' of ' + total + '. ' : '') + (done.length ? 'So far: ' + done.join(', ') + '.' : ''));
  }

  /* ---- saving: falls back to memory if the browser blocks storage ---- */
  const memory = {};
  let saves = true;
  const store = {
    get(key) {
      if (key in memory) return memory[key];
      try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); delete memory[key]; }
      catch (e) { memory[key] = value; saves = false; }
    }
  };
  // Preview games before launch never touch real streaks.
  const early = () => day && day.preview ? 'preview:' : '';
  const statsKey = () => 'shtick:' + early() + 'stats', runKey = n => 'shtick:' + early() + 'run:' + n;

  let schedule, day, puzzle, run = null, practice = false, ticker = null, spoken = 0, shuffle = 0, ended = 0, pin = 0; // pin: the puzzle's number, when it was opened by its own link

  const show = id => {
    ['intro', 'game', 'result', 'message'].forEach(s => $(s).classList.toggle('hidden', s !== id));
    $('pills').classList.toggle('hidden', id !== 'game' && id !== 'result');
    const tests = !!(schedule && schedule.replay); // a test site: tap the name to go back to the start, and settings stay in reach during a round
    $('gear').classList.toggle('hidden', id === 'game' && !tests); // not while the clock is running
    // The daily game is one try. Only a puzzle opened by its own link, a playtest, or a test site ("replay": true in schedule.json) can be replayed.
    const replays = !!pin || testing || tests; $('again').classList.toggle('hidden', !replays);
    $('home').classList.toggle('hidden', id !== 'game' || !replays || tests); $('home').textContent = 'replay';
    if (tests) logo();
  };
  /* The clock keeps going while you're away, so leaving a question is never a way to buy time. */
  function logo() {
    if ($('logo')) return;
    const b = document.createElement('button'); b.id = 'logo'; b.textContent = 'shtick'; b.setAttribute('aria-label', 'shtick, back to the start');
    b.addEventListener('click', () => { if (document.body.classList.contains('setting')) setting(false); if (puzzle && $('intro').classList.contains('hidden') && $('message').classList.contains('hidden')) home(); });
    document.querySelector('header b').replaceChildren(b);
  }
  const roundMs = () => (run && run.secs || SECONDS) * 1000; // a round keeps the clock it started with
  const move = (el, name) => { el.classList.remove('nod', 'no'); void el.offsetWidth; el.classList.add(name); };
  /* A round opened by its own link is remembered only in this tab, so a refresh keeps the result without touching the daily game. */
  const tab = { key: () => 'shtick:link:' + puzzle.id,
    get() { try { const r = JSON.parse(sessionStorage.getItem(this.key())); return r && P.validRun(r, r.number, puzzle.questions.length) ? r : null; } catch (e) { return null; } },
    set(r) { try { sessionStorage.setItem(this.key(), JSON.stringify(r)); } catch (e) { /* storage is off */ } } };
  /* The corner stays empty in a normal game. It only speaks up when a round is practice. The number is on what people share. */
  const corner = text => { $('edition').textContent = text; $('edition').classList.add('hidden'); };
  const save = () => { if (pin) return tab.set(run); if (!practice) store.set(runKey(day.number), run); };
  const say = text => { $('live').textContent = text; };
  /* ---- playtesting: add ?playtest to the address, or ?playtest=film-bro for one puzzle.
   * Nothing is sent anywhere. Testers copy a report and pass it on themselves. ---- */
  const query = new URLSearchParams(location.search), testing = query.has('playtest'), testOnly = query.get('playtest') || '';
  const TESTER = 'shtick:tester';
  function tester() {
    let id = store.get(TESTER);
    if (!id) { id = Math.random().toString(36).slice(2, 8); store.set(TESTER, id); }
    return id;
  }
  const report = () => 'BLUFF' + JSON.stringify({
    tester: tester(), date: P.dateOf(Date.now()), puzzle: puzzle.id, daily: !testOnly, known: Number($('known').value),
    win: run.win, log: run.log.map(x => ({ kind: x.kind, answer: x.answer, secs: x.secs })), unfair: $('unfair').value.trim()
  });

  const loadRun = () => {
    const r = store.get(runKey(day.number));
    return P.validRun(r, day.number, puzzle.questions.length) ? r : null;
  };

  /* ---- loading ---- */
  async function load(path) {
    if (window.BLUFF_INLINE) return window.BLUFF_INLINE[path];  // the single-file build
    const res = await fetch('content/' + path, { cache: 'no-cache' });
    if (!res.ok) throw new Error(path + ' ' + res.status);
    return res.json();
  }
  const loadPuzzle = id => load('puzzles/' + id + '.json');

  function message(title, text, label, action) {
    show('message'); clearInterval(ticker);
    $('mtitle').textContent = title; $('mtext').textContent = text;
    $('mbutton').classList.toggle('hidden', !label);
    $('mbutton').textContent = label || ''; $('mbutton').onclick = action || null;
  }

  async function start() {
    try {
      schedule = await load('schedule.json');
      day = P.today(schedule, Date.now());
      if (testOnly) {
        if (!schedule.days.some(d => d.puzzle === testOnly)) return message('Who?', 'There’s no puzzle called “' + testOnly + '.”');
        puzzle = await loadPuzzle(testOnly); return begin(true);
      }
      if (day.state === 'live') puzzle = await loadPuzzle(day.id);
      // A permanent link to one puzzle: ?puzzle=arsenal-fan. On that puzzle's own day, it's just the daily game.
      const id = query.get('puzzle') || schedule.pinned || '', at = schedule.days.findIndex(d => d.puzzle === id);
      if (at >= 0 && !(day.state === 'live' && !day.preview && day.id === id)) {
        puzzle = await loadPuzzle(id); pin = at + 1; fromHome = () => begin(true); dress(); corner(edition());
        const kept = tab.get(); if (!kept) return reveal(true);
        practice = true; run = kept; if (run.phase === 'done') return results();
        show('game'); return draw();
      }
    } catch (e) {
      return message('Marcus is running late.', 'The game didn’t load. Check your connection and try again.', 'try again', () => location.reload());
    }
    if (day.state === 'soon') return message('Not yet.', 'The first party is on ' + new Date(day.opens + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' }) + '. Work on your story.');
    if (day.state === 'empty') return message('No party today.',
      day.hasMore ? 'There’s no new puzzle today. Your streak is safe, and there’s another one coming.' : 'You’ve seen every puzzle so far. New ones are being written, and your streak is safe until then.',
      'replay an old one', async () => {
        try { puzzle = await loadPuzzle(day.past[Math.floor(Math.random() * day.past.length)]); begin(true); }
        catch (e) { $('mtext').textContent = 'That one didn’t load. Try again in a moment.'; }
      });

    corner(edition());
    dress();
    run = loadRun();
    if (!run) reveal();
    else if (run.phase === 'done') results();
    else { show('game'); draw(); }
  }

  const dress = () => {
    $('really').textContent = 'Today you’re ' + puzzle.today + '.';
    $('wearing').textContent = puzzle.today;
    $('setup').textContent = puzzle.setup;
  };

  /* The start page again, whenever you want it. The first round of the day is the real one, so if it's
   * still going you pick it back up (its clock never stopped). Once it's done, you play for practice. */
  let fromHome = null;
  function home() {
    const real = day.state === 'live' && !testOnly && !pin, saved = real ? loadRun() : null, going = saved && saved.phase !== 'done';
    clearInterval(ticker); say(''); $('susp').textContent = ''; practice = false; run = saved; dress();
    fromHome = going ? () => { show('game'); draw(); $(run.phase !== 'ask' ? 'next' : run.close ? 'yeah' : run.doubt ? 'stand' : 'answer').focus(); scrollTo(0, 0); } : () => begin(!real || !!saved);
    reveal(true);
    $('start').textContent = going ? 'keep going' : START;
    corner(pin || (real && (going || !saved)) ? edition() : 'practice');
    if (saved && !going) { $('home').textContent = 'my result'; $('home').classList.remove('hidden'); }
    $('role').focus({ preventScroll: true }); scrollTo(0, 0);
  }
  const START = $('start').textContent;

  /* ---- the reveal ---- */
  const DECOYS = ['a mime', 'a dentist', 'a duke', 'a mall Santa', 'a beekeeper', 'a wedding DJ', 'a hand model', 'a ventriloquist', 'a substitute teacher', 'yourself'];
  /* Once he has popped up, he says his line. The first time ever, he is introduced before that. */
  let cues = [];
  const cue = (ms, fn) => cues.push(setTimeout(fn, ms)), hush = () => { cues.forEach(clearTimeout); cues = []; for (const id of ['meet', 'quip']) $(id).classList.remove('on'); };
  const metKey = () => 'shtick:' + early() + 'met';
  function speak(quiet) {
    const MET = metKey(), first = !store.get(MET), quip = $('quip').classList, meet = $('meet').classList;
    hush(); store.set(MET, true);
    if (!first) return cue(quiet ? 200 : 1900, () => quip.add('on'));
    const from = quiet ? 200 : 1900; // he slides in at 1.2 seconds
    cue(from, () => meet.add('on')); cue(from + 1700, () => meet.remove('on')); cue(from + 2100, () => quip.add('on'));
  }
  function reveal(again) {
    const intro = $('intro'), seen = 'shtick:' + early() + 'seen', final = puzzle.today;
    show('intro'); hush();
    const land = quiet => {
      clearTimeout(timer); name($('shown'), final); box.style.minHeight = '';
      removeEventListener('pointerdown', skip); removeEventListener('keydown', skip);
      intro.classList.remove('revealing', 'blank'); if (!quiet) intro.classList.add('land');
      if (!again) store.set(seen, day.number);
      speak(quiet);
    };
    let timer = 0, n = 0; const box = $('shown').parentElement;
    const skip = () => land();
    // Once a day, and never for people who have asked for less motion.
    if ((!again && store.get(seen) === day.number) || matchMedia('(prefers-reduced-motion: reduce)').matches) return land(true);
    name($('shown'), final); box.style.minHeight = box.offsetHeight + 'px'; // the tag keeps one size the whole time
    intro.classList.remove('land'); intro.classList.add('revealing');
    addEventListener('pointerdown', skip); addEventListener('keydown', skip);
    const next = () => {
      if (n === DECOYS.length) { intro.classList.add('blank'); timer = setTimeout(land, 260); return; }
      name($('shown'), DECOYS[n] + (n === DECOYS.length - 1 ? '...' : ''));
      n++; timer = setTimeout(next, n === DECOYS.length ? 850 : 80 + n * 14); // "yourself..." gets a beat
    };
    next();
  }
  const edition = () => pin ? '#' + pin : (day.preview ? 'preview ' : '') + '#' + day.number;

  /* ---- playing ---- */
  function begin(isPractice) {
    if (!isPractice) {
      if (P.dateOf(Date.now()) !== day.date) return location.reload(); // the day changed while this tab was open
      const saved = loadRun();                                        // or the game was started in another tab
      if (saved) { run = saved; practice = false; return run.phase === 'done' ? results() : (show('game'), draw()); }
    }
    practice = isPractice; shuffle = Math.floor(Math.random() * 1000); // so replaying a puzzle sounds different
    run = { number: day.number, i: 0, sus: 0, log: [], redo: true, phase: 'ask', secs: settings.slow ? SLOW : SECONDS }; run.ends = Date.now() + roundMs();
    save(); show('game'); draw(); $('answer').focus(); scrollTo(0, 0);
    $('tag').classList.add('stuck');
  }

  let refit = () => {}; // set below, once the page knows how tall the screen is with a keyboard open
  function draw() {
    const q = puzzle.questions[run.i], last = run.log[run.i], asking = run.phase === 'ask', total = puzzle.questions.length;
    pills();
    corner(practice && !pin ? 'practice' : edition());
    $('wearing').textContent = together(puzzle.today); $('tag').style.setProperty('--n', puzzle.today.length > 15 ? puzzle.today.length / 2 + 3 : puzzle.today.length);
    const worn = run.out ? 'off' : ['on', 'slip', 'slipping'][run.sus];
    $('tag').className = worn;
    $('tag').setAttribute('aria-label', 'Your name tag says ' + puzzle.today + '. ' + { on: 'It’s on straight.', slip: 'It’s slipping.', slipping: 'It’s barely on.', off: 'It’s falling off.' }[worn]);
    $('susp').textContent = 'Suspicion ' + run.sus + ' of ' + MAX_SUS + '.';
    $('face').innerHTML = face(run.out ? 'out' : last && (last.kind === 'niche' || last.kind === 'late' || last.free) ? look(last) : RESTING[run.sus], true);
    const closing = asking && !!run.close, doubting = asking && !closing && !!run.doubt; $('close').classList.toggle('hidden', !closing); $('doubt').className = !doubting ? 'hidden' : run.changed ? 'staring' : '';
    $('asking').classList.toggle('hidden', !asking || doubting || closing);
    $('after').classList.toggle('hidden', asking);
    clearInterval(ticker);
    if (closing) {
      $('typed').replaceChildren('You said ', hand(run.close.answer)); $('guess').textContent = 'Wait, ' + run.close.name + '?'; $('face').innerHTML = face('sus', true); return;
    }
    if (doubting) {
      $('claim').replaceChildren('You said ', hand(run.doubt)); $('what').textContent = WHAT[(day.number + run.i) % WHAT.length];
      $('face').innerHTML = face('sus', true); if (run.changed) bluff(1200); return;
    }
    if (asking) {
      $('said').textContent = q.lead; $('ask').textContent = q.ask;
      $('huh').textContent = !isWarmup(run.i) && isWarmup(run.i - 1) ? 'Warm-up’s over. Obvious answers count against you now.' : '';
      $('answer').value = ''; spoken = 0;
      tick(); ticker = setInterval(tick, 100); refit();
      return;
    }
    $('yours').replaceChildren('You said ', last.answer ? hand(last.answer) : 'nothing');
    $('heard').classList.toggle('hidden', !last.heard); if (last.heard) { const b = document.createElement('b'); b.textContent = last.heard; $('heard').replaceChildren('He heard ', b); }
    $('react').textContent = last.text;
    const left = MAX_SUS - run.sus;
    const free = { basic: 'Obvious, but right. He buys it.', bluff: run.changed ? 'He buys it. That was your one bluff.' : 'He has no idea. He buys it.' }[last.kind];
    const why = { basic: 'Too basic. ', late: 'Too slow. ' }[last.kind];
    $('note').textContent = last.free ? free : last.kind === 'niche' ? 'He buys it.' : last.kind === 'wrong' ? 'That’s just wrong. You’re exposed.'
      : why + (left <= 0 ? 'That’s two. You’re exposed.' : run.i === total - 1 ? 'But he’s out of questions.' : left === 1 ? 'One more and your name tag’s off.' : 'Your name tag’s slipping.');
    $('next').textContent = run.out || run.i === total - 1 ? 'see how it ended' : !last.free && last.kind !== 'niche' ? 'act natural' : 'keep it up';
  }

  const msLeft = () => Math.min(roundMs(), Math.max(0, run.ends - Date.now()));
  function tick() {
    if (!run || run.phase !== 'ask' || run.doubt || run.close) return;
    const left = msLeft(), secs = Math.ceil(left / 1000);
    $('clock').textContent = secs;
    $('time').style.transform = 'scaleX(' + left / roundMs() + ')';
    for (const mark of [10, 5]) if (secs <= mark && secs > 0 && spoken !== mark && (!spoken || spoken > mark)) { spoken = mark; say(secs + ' seconds left'); }
    const count = secs <= HURRY && secs > 0 ? String(secs) : '', shown = $('count');
    $('form').classList.toggle('hurry', secs <= HURRY);
    if (shown.textContent !== count) { shown.textContent = count; shown.classList.remove('beat'); void shown.offsetWidth; if (count) shown.classList.add('beat'); }
    if (!left) settle('late', '');
  }

  /* His lines are written for three steps: a first doubt, one slip left, and done. */
  const mood = kind => run.sus >= MAX_SUS ? 3 : kind === 'niche' && run.sus === MAX_SUS - 1 ? 2 : run.sus;
  function settle(kind, answer, got) {
    if (run.phase !== 'ask') return; // one answer per question, however fast you tap
    const cost = suspicion(kind, run.i), free = !cost && kind !== 'niche' && kind !== 'wrong';
    run.sus += cost;
    // Everything he has said this round is in the log, and the log is saved. So a refresh can't make him repeat himself.
    const { text } = react({ puzzle, index: run.i, got, kind: free && kind === 'basic' ? 'warm' : kind, sus: mood(kind), used: run.log.map(x => x.text), seed: practice ? shuffle : day.number });
    run.log.push({ kind, answer, text, free, secs: Math.round((roundMs() - msLeft()) / 100) / 10, ...(got && got.heard ? { heard: got.heard, as: got.name } : {}) });
    run.out = kind === 'wrong' || run.sus >= MAX_SUS;
    run.phase = 'react';
    save(); draw(); move($('face'), kind === 'niche' || (free && kind === 'basic') ? 'nod' : 'no');
    say($('yours').textContent + '. ' + (got && got.heard ? $('heard').textContent + '. ' : '') + 'Marcus says: ' + text + ' ' + $('note').textContent);
    // Held back briefly so a held Enter key can't skip his comeback.
    setTimeout(() => { if (run.phase === 'react') $('next').focus({ preventScroll: true }); }, 400);
  }

  /* A slur is thrown out before anything else sees it: not graded, saved, shown or shared. The clock keeps going. */
  function refuse() {
    const box = $('answer'), form = $('form'), mine = run, at = run.i;
    box.readOnly = true; form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
    say('That can’t be used. The box is empty again.'); // only for screen readers, which can't show the shake
    setTimeout(() => { box.readOnly = false; form.classList.remove('shake'); if (run !== mine || run.i !== at || run.phase !== 'ask') return; box.value = ''; box.focus(); }, 420);
  }
  $('answer').addEventListener('input', () => { if ($('huh').textContent === 'Say something.') $('huh').textContent = ''; });
  function huh(text) { $('huh').textContent = text; $('answer').select(); move($('face'), 'no'); }

  /* "leclerk" was heard as Charles Leclerc: the name as it should be written, if the puzzle has it. */
  function proper(q, got) {
    const { niche, basic } = NAMES(q), all = [...niche, ...basic], names = got.entry.split('|').map(normalize), me = normalize(got.name), full = all.find(n => normalize(n) === me);
    const mine = all.filter(n => names.includes(normalize(n)) && (' ' + normalize(n) + ' ').includes(' ' + me + ' '));
    return full || mine[0] || got.name;
  }
  function wait(answer, meant) {
    const left = msLeft(), name = proper(puzzle.questions[run.i], meant);
    run.asked = run.i; run.close = { answer, name, kind: meant.kind, as: meant.name, left };
    $('answer').blur(); save(); draw(); move($('face'), 'no'); scrollTo(0, 0);
    say('You said ' + answer + '. Marcus says: Wait, ' + name + '?');
    setTimeout(() => { if (run.close) $('yeah').focus({ preventScroll: true }); }, 400); // so a held Enter key can't choose
  }
  const answered = () => { const c = run.close; delete run.close; run.ends = Date.now() + c.left; return c; };
  $('yeah').addEventListener('click', () => {
    if (!run.close) return;
    const c = answered(), got = { ...grade(puzzle.questions[run.i], c.as), heard: c.name }; settle(got.kind, c.answer, got);
  });
  $('nope').addEventListener('click', () => {
    if (!run.close) return;
    const c = answered(); save(); draw(); $('answer').value = c.answer; $('answer').focus(); stumped(c.answer);
  });

  /* An answer he doesn't recognize. Standing by it always works, but only once a round. Changing it is also once a round,
   * and saves the bluff for later. If he doubts another answer after that, there's nothing left to choose, so the bluff is used by itself.
   * The clock waits, and is only topped up when there's a change to make, so nobody can stall. */
  const WHAT = ['Sorry, what?', 'A what now?', 'Say that again?', 'Is that a real thing?'];
  function doubt(answer) {
    run.doubt = answer; run.left = run.changed ? msLeft() : Math.max(msLeft(), RETRY_SECONDS * 1000);
    $('answer').blur(); save(); draw(); move($('face'), 'no'); scrollTo(0, 0);
    say('You said ' + answer + '. Marcus says: ' + $('what').textContent + ' He’s not so sure about that. Are you?');
    setTimeout(() => { if (run.doubt) $('stand').focus({ preventScroll: true }); }, 400); // so a held Enter key can't choose
  }
  $('change').addEventListener('click', () => {
    if (!run.doubt || run.changed) return;
    run.changed = true; delete run.doubt; run.ends = Date.now() + run.left; save(); draw(); $('answer').focus();
  });
  let staring = [];
  function bluff(wait) {
    const mine = run, still = () => run === mine && run.doubt && $('doubt').classList.contains('staring');
    staring.forEach(clearTimeout); $('doubt').className = 'staring';
    const stare = () => { if (still()) $('what').textContent = '...'; };
    if (wait) staring = [setTimeout(stare, wait)]; else { stare(); staring = []; }
    staring.push(setTimeout(() => { // he stares at you for a moment
      if (!still()) return;
      const answer = run.doubt, { text } = react({ puzzle, index: run.i, kind: 'bluff', sus: run.sus, used: run.log.map(x => x.text), seed: practice ? shuffle : day.number });
      run.log.push({ kind: 'bluff', answer, text, free: true, secs: Math.round((roundMs() - Math.min(run.left, roundMs())) / 100) / 10 });
      run.redo = false; delete run.doubt; run.phase = 'react'; save(); draw(); move($('face'), 'nod');
      say('Marcus says: ' + text + ' ' + $('note').textContent);
      setTimeout(() => { if (run.phase === 'react') $('next').focus({ preventScroll: true }); }, 400);
    }, wait + 1500));
  }
  $('stand').addEventListener('click', () => { if (run.doubt && !$('doubt').className) bluff(0); });

  /* The same answer, or another spelling of it, can't be used for two questions in a round. It costs nothing but time. */
  function said(got) {
    if (got.kind !== 'niche' && got.kind !== 'basic') return false;
    const names = e => e.split('|').map(normalize), now = names(got.entry);
    return run.log.some((x, i) => { const was = x.answer && grade(puzzle.questions[i], x.as || x.answer); return was && was.entry && names(was.entry).some(n => now.includes(n)); });
  }

  $('form').addEventListener('submit', e => {
    e.preventDefault();
    if (run.phase !== 'ask') return;
    if (!msLeft()) return tick();
    const q = puzzle.questions[run.i], answer = $('answer').value.trim();
    if (blocked(answer) && !terms(q).some(t => t.key === normalize(answer))) return refuse(); // unless it's a real answer here, like a sewing term
    let got = grade(q, answer);
    // Nearly there, but he isn't sure: he asks, once per question, and the clock waits. After that, it's just something he doesn't know.
    if (got.kind === 'close') {
      if (run.asked !== run.i && !said(got.meant)) return wait(answer, got.meant);
      got = { kind: 'unknown' };
    }
    if (got.fixed) got.heard = proper(q, got);
    if (got.kind === 'empty') { $('answer').value = ''; huh('Say something.'); return $('answer').focus(); }
    if (got.kind === 'many') return huh('One answer. Pick your favorite.');
    if (said(got)) return huh('You already said that one.');
    if (got.kind === 'unknown') return stumped(answer);
    settle(got.kind, answer, got);
  });
  function stumped(answer) {
    if (run.redo && STAND_BY) return doubt(answer);
    if (run.redo) { // the first unrecognized answer is free, with enough time left to use it
      run.redo = false;
      run.ends = Math.max(run.ends, Date.now() + RETRY_SECONDS * 1000);
      save(); tick();
      return huh('Sorry, what? I don’t know that one. Try another, just this once.');
    }
    return huh('Never heard of it. Try another.'); // a deep cut is never a suspicion, but the clock keeps going, so nonsense still loses
  }

  $('next').addEventListener('click', () => {
    if (run.phase !== 'react') return;
    if (run.out || run.i === puzzle.questions.length - 1) return finish();
    run.i++; run.phase = 'ask'; run.ends = Date.now() + roundMs();
    save(); draw(); $('answer').focus(); scrollTo(0, 0);
  });

  /* ---- the end ---- */
  function finish() {
    run.phase = 'done'; run.win = !run.out; ended = Date.now();
    if (!practice) store.set(statsKey(), P.record(store.get(statsKey()), day.number, run.win));
    save(); results(); $('result').classList.add('fresh'); $('ending').focus({ preventScroll: true });
  }

  const site = () => schedule.siteUrl || (location.protocol.startsWith('http') ? location.origin + location.pathname.replace(/index\.html$/, '') : '');
  const link = () => pin && !schedule.pinned && site() ? site() + '?puzzle=' + puzzle.id : site();
  let world = null; // how everyone else did today, if a stats server is set up
  const moment = () => P.moment(puzzle.questions, run.log, run.win);
  const shareText = (max, joke) => P.shareText({
    number: pin || day.number, identity: puzzle.identity, log: run.log, win: run.win, preview: day.preview && !pin,
    streak: pin ? 0 : P.currentStreak(store.get(statsKey()), day.number), url: link(), max,
    moment: joke ? moment() : null, exposed: world && world.exposed
  });

  /* Plain links: no scripts or trackers from any of these sites. Bluesky counts to 300, Threads to 500. */
  const SITES = [
    ['Threads', t => 'https://www.threads.net/intent/post?text=' + t(490)],
    ['Bluesky', t => 'https://bsky.app/intent/compose?text=' + t(290)], ['WhatsApp', t => 'https://wa.me/?text=' + t()],
    ['Facebook', () => link() && 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(link())], ['Text', t => 'sms:?&body=' + t()]
  ];
  function posts() {
    const items = SITES.map(([name, href]) => {
      const url = href(max => encodeURIComponent(shareText(max))); if (!url) return null;
      const a = document.createElement('a'); a.href = url; a.textContent = name === 'Text' ? 'a text' : name;
      if (!url.startsWith('sms:')) { a.target = '_blank'; a.rel = 'noopener'; }
      return a;
    }).filter(Boolean);
    $('posts').replaceChildren(...items.flatMap((a, i) => i ? [i === items.length - 1 ? ' or ' : ', ', a] : [a]));
    $('pic').classList.add('hidden');
  }

  /* ---- the picture, for places that only take pictures ---- */
  const W = 1080, H = 1350;
  let picFile = null;
  function drawing(look) {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 100 100"><g fill="none" stroke="#1f1a14" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">' +
      (HEAD + LOOK[look]).replace(/class="dot"/g, 'fill="#1f1a14" stroke="none"') + '</g></svg>';
    return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
  }
  const PLAIN = 'Bricolage, sans-serif', HAND = 'Shantell, cursive', INK = '#1f1a14';
  async function paint() {
    await Promise.all(['400 40px Bricolage', '600 40px Bricolage', '800 40px Bricolage', '700 40px Shantell'].map(f => document.fonts.load(f)));
    const c = document.createElement('canvas'), x = c.getContext('2d'), pad = 84, m = moment(); // the picture tells the joke, the text stays free of spoilers
    c.width = W; c.height = H;
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.textBaseline = 'top';
    /* Writes centered, wrapped text, shrinking until it fits the lines it's given. Returns the bottom edge. */
    const write = (text, cx, y, size, font, most, wide = W - pad * 2, least = 26) => {
      for (;; size -= 2) {
        x.font = font.replace('$', size + 'px');
        const lines = [''];
        for (const word of text.split(' ')) { const t = (lines.at(-1) + ' ' + word).trim(); if (x.measureText(t).width <= wide || !lines.at(-1)) lines[lines.length - 1] = t; else lines.push(word); }
        const fits = lines.length <= most && lines.every(l => x.measureText(l).width <= wide);
        if (fits || size <= least) { lines.slice(0, most).forEach((l, i) => x.fillText(l, cx, y + i * size * 1.16, wide)); return y + Math.min(lines.length, most) * size * 1.16; }
      }
    };
    /* A name tag, tilted around its own middle. */
    const tag = (cx, cy, w, h, turn, color, top, inside) => {
      const foot = h - w * .065;
      x.save(); x.translate(cx, cy); x.rotate(turn * Math.PI / 180); x.translate(-w / 2, -h / 2);
      x.beginPath(); x.roundRect(0, 0, w, h, w * .075); x.fillStyle = color; x.fill();
      x.lineWidth = 9; x.strokeStyle = INK; x.stroke();
      x.fillStyle = '#fff'; x.fillRect(4, top, w - 8, foot - top);
      x.beginPath(); x.moveTo(0, top); x.lineTo(w, top); x.moveTo(0, foot); x.lineTo(w, foot); x.stroke();
      x.fillStyle = INK; inside(w); x.restore();
    };
    x.fillStyle = INK; x.textAlign = 'left'; x.font = '800 62px ' + PLAIN; x.fillText('shtick', pad, 66);
    x.textAlign = 'right'; x.font = '400 40px ' + PLAIN; x.fillStyle = '#6b655d'; x.fillText(edition(), W - pad, 82); x.textAlign = 'center';
    puzzle.questions.forEach((_, i) => { // the same pills as on screen
      const gap = 16, n = puzzle.questions.length, w = (W - pad * 2 - gap * (n - 1)) / n;
      x.fillStyle = PILL[run.log[i] ? verdict(run.log[i], i) : 'ahead']; x.beginPath(); x.roundRect(pad + i * (w + gap), 162, w, 18, 9); x.fill();
    });
    x.fillStyle = INK;
    if (run.win) {
      const him = await drawing(winner()); x.save(); x.translate(W - 130, 400); x.rotate(-16 * Math.PI / 180); x.drawImage(him, -215, -215, 430, 430); x.restore();
      const two = puzzle.today.length > 20;
      tag(W / 2, 680, 760, 400, -4, PILL.believed, 150, w => {
        write('HELLO', w / 2, 24, 78, '800 $ ' + PLAIN, 1); write(still(), w / 2, 102, 36, '600 $ ' + PLAIN, 1);
        write(puzzle.today, w / 2, two ? 172 : 204, two ? 72 : 90, '700 $ ' + HAND, two ? 2 : 1, w - 60, 50);
      });
    } else {
      const him = await drawing('caught'); x.save(); x.translate(W - 130, 400); x.rotate(-16 * Math.PI / 180); x.drawImage(him, -205, -205, 410, 410); x.restore();
      tag(455, 680, 700, 420, -9, PILL.exposed, 104, w => {
        write('HELLO', w / 2, 24, 62, '800 $ ' + PLAIN, 1);
        write(puzzle.today, w / 2, 132, 62, '700 $ ' + HAND, 1, w - 70, 24);
        const long = Math.min(w - 70, x.measureText(puzzle.today).width) / 2 + 12;
        x.lineWidth = 11; x.lineCap = x.lineJoin = 'round'; x.beginPath(); x.moveTo(w / 2 - long, 172); x.quadraticCurveTo(w / 2, 150, w / 2 + long, 158); x.quadraticCurveTo(w / 2, 160, w / 2 - long + 24, 184); x.stroke();
        write('a liar', w / 2, 220, 108, '700 $ ' + HAND, 1);
      });
    }
    if (m) {
      x.fillStyle = '#6b655d'; let y = write(m.ask, W / 2, 972, 42, '400 $ ' + PLAIN, 2) + 8;
      x.fillStyle = INK; y = write(m.answer || '...', W / 2, y, 58, '700 $ ' + HAND, 1) + 14;
      write('“' + m.reply + '”', W / 2, y, 56, '800 $ ' + PLAIN, 2, W - pad * 2, 36);
    } else {
      const y = write(ending(), W / 2, 956, 104, '800 $ ' + PLAIN, 1) + 14;
      write(real() ? puzzle.questions.length + ' for ' + puzzle.questions.length + ', no suspicions.' : run.win ? 'I got away with all ' + puzzle.questions.length + '.' : 'I lasted ' + (run.log.length - 1) + ' of ' + puzzle.questions.length + '.', W / 2, y, 50, '400 $ ' + PLAIN, 1);
    }
    x.fillStyle = '#6b655d';
    write(link() ? 'Can you fake it? ' + link().replace(/^https?:\/\/|\/$/g, '') : 'Prove it. Or just don’t get caught.', W / 2, H - 100, 38, '400 $ ' + PLAIN, 1, W - pad * 2, 22);
    return new Promise(ok => c.toBlob(ok, 'image/png'));
  }
  async function showPicture() {
    $('picture').textContent = 'drawing...';
    try {
      const blob = await paint(), url = URL.createObjectURL(blob);
      picFile = new File([blob], 'shtick-' + day.number + '.png', { type: 'image/png' });
      $('picimg').src = url; $('picimg').alt = 'Your result as a picture: ' + $('ending').textContent;
      $('picsave').href = url; $('picsave').download = picFile.name;
      $('picshare').classList.toggle('hidden', !(navigator.canShare && navigator.canShare({ files: [picFile] })));
      $('pic').classList.remove('hidden'); $('pic').scrollIntoView({ block: 'nearest' }); say('Your picture is ready.');
      $('picture').textContent = 'make a picture';
    } catch (e) { $('picture').textContent = 'couldn’t draw it, take a screenshot'; }
  }

  /* ---- how everyone did: one anonymous count per finished game, no answers and no ID ---- */
  async function everyone() {
    const base = schedule.statsUrl; world = null; $('crowd').classList.add('hidden');
    if (!base || practice || !day.number) return;
    const id = (day.preview ? 'p' : '') + day.number, mine = run;
    try {
      if (!mine.sent) {
        const r = await fetch(base, { method: 'POST', body: JSON.stringify({ day: id, question: mine.log.length, win: mine.win }) });
        if (r.ok) { mine.sent = true; store.set(runKey(day.number), mine); }
      }
      const r = await fetch(base + '?day=' + id); if (!r.ok) return;
      world = P.crowd(await r.json());
      if (!world || practice || run !== mine) return;
      $('crowd').textContent = world.exposed + '% of people got exposed today.' + (mine.win ? ' Not you.' : world.worst ? ' Most of them on question ' + world.worst + '.' : '');
      $('crowd').classList.remove('hidden'); posts();
    } catch (e) { /* the game works fine without it */ }
  }
  const canShare = !!navigator.share && matchMedia('(pointer: coarse)').matches;

  const winner = () => run.sus ? 'lean' : real() ? 'sorry' : 'good'; // he only smiles if you fooled him completely
  const shareLabel = () => real() ? 'share the proof' : run.win ? 'share the shtick' : 'share the shame';

  const real = () => P.genuine(run.log, run.win), ending = () => real() ? 'Wait. You weren’t faking?' : run.win ? run.sus ? 'He mostly bought it.' : 'He bought the shtick.' : 'Exposed.';
  const still = () => real() ? 'turns out I really am' : 'somehow I’m still'; // on the name tag, after a win
  /* The answer lists, best ones first. Long lists open the rest with a tap. */
  const FEW = 8, MANY = 14, NAMES = q => q.shown || { niche: q.safe, basic: q.basic.map(e => e.split('|')[0].trim()) };
  function listed(q) {
    const { niche, basic } = NAMES(q);
    return [['he’d buy it', niche], ['too obvious', basic]].map(([label, all]) => {
      const gap = all.some(x => x.includes(',')) ? ' · ' : ', '; // “no, Mikey, no” is one answer
      const p = document.createElement('p'), h = document.createElement('span'), names = document.createElement('span');
      h.className = 'kind ' + (all === niche ? 'yes' : 'meh'); h.textContent = label; names.textContent = (all.length > MANY ? all.slice(0, FEW) : all).join(gap); p.append(h, names);
      if (all.length > MANY) {
        const b = document.createElement('button'); b.className = 'link'; b.textContent = 'see all ' + all.length; b.setAttribute('aria-label', 'see all ' + all.length + ', ' + label + ': ' + q.ask);
        b.addEventListener('click', () => { names.textContent = all.join(gap); b.remove(); }); p.append(' ', b);
      }
      return p;
    });
  }
  function results() {
    show('result'); $('result').classList.remove('fresh'); clearInterval(ticker); say('');
    const stats = P.cleanStats(store.get(statsKey())), total = puzzle.questions.length, survived = run.win ? total : run.log.length - 1;
    const last = run.log[run.log.length - 1];
    pills();
    corner(practice && !pin ? 'practice' : edition());
    $('endtag').innerHTML = run.win
      ? '<div class="badge"><div class="side">' + face(winner()) + '</div><div class="sticker" role="img"><p class="hello">HELLO</p><p class="sub">' + still() + '</p><p class="name hand"><span class="who-am-i"></span></p></div></div>'
      : '<div class="fallen"><div class="side">' + face('caught') + '</div><div class="sticker" role="img"><p class="hello">HELLO</p><div class="name hand"><span class="was"><span class="who-am-i"></span><svg viewBox="0 0 156 22" preserveAspectRatio="none" aria-hidden="true"><path d="M4 13C44 6 100 5 151 8C104 9 56 12 14 18"/></svg></span><br>a liar</div></div></div>';
    name($('endtag').querySelector('.who-am-i'), puzzle.today);
    $('endtag').querySelector('.sticker').setAttribute('aria-label', run.win ? 'Your name tag still says ' + puzzle.today + '.' : 'Your name tag fell off. ' + puzzle.today + ' is crossed out, and it says a liar.');
    $('ending').textContent = ending();
    if (real()) $('detail').textContent = 'All ' + total + ', and not one suspicion. ' + puzzle.host.name + ' owes you an apology.';
    else if (run.win) $('detail').textContent = run.sus ? 'You made it through all ' + total + ', but ' + puzzle.host.name + ' has his eye on you.' : 'You got away with all ' + total + '. ' + puzzle.host.name + ' has no idea.';
    else $('detail').replaceChildren('You lasted ' + survived + ' of ' + total + ', then said ', last.answer ? hand(last.answer) : 'nothing', '.');
    const m = moment();
    $('scene').classList.toggle('hidden', !m);
    if (m) { $('sme').textContent = (m.win ? 'Your closest call: ' : 'You said ') + '“' + (m.answer || '...') + '”'; $('shim').textContent = '“' + m.reply + '”'; }
    const slips = run.sus ? run.sus + (run.sus === 1 ? ' suspicion' : ' suspicions') : '', wrong = last.kind === 'wrong'; // a wrong answer ends it on the spot, however few suspicions there were
    // The big text above already says how far you got, so this only says why.
    $('line').textContent = run.win ? (slips || 'No suspicions') + '.' : wrong ? (slips ? slips + ', then a wrong answer.' : 'A wrong answer gave you away.') : slips + ' gave you away.';
    $('streaks').textContent = 'Streak ' + P.currentStreak(stats, day.number) + ', best ' + stats.best;
    $('streaks').classList.toggle('hidden', practice);
    const quiet = practice && !pin && !schedule.replay; $('sharing').classList.add('hidden'); $('share').classList.toggle('hidden', quiet); $('extras').textContent = pin ? 'what you should’ve said' : 'streaks and answers'; $('share').textContent = shareLabel();
    $('more').open = false;
    $('joke').classList.toggle('hidden', !m); // a flawless win has no joke to tell
    $('saving').classList.toggle('hidden', saves || practice);
    $('recap').replaceChildren(...run.log.map((x, n) => {
      const q = puzzle.questions[n], li = document.createElement('li'), b = document.createElement('b');
      b.textContent = q.ask;
      const how = { niche: 'He bought it.', basic: 'Obvious.', bluff: 'Not on the list.', wrong: 'Wrong.' }[x.kind], p = document.createElement('p');
      p.append('You said ', x.answer ? hand(x.answer) : 'nothing', '. ' + (x.heard ? 'He heard ' + x.heard + '. ' : '') + (x.answer && how || '')); li.append(b, p, ...listed(q));
      if ((x.kind === 'unsure' || x.kind === 'bluff') && schedule.feedbackUrl) {
        const a = document.createElement('a');
        a.href = schedule.feedbackUrl + encodeURIComponent('Missing answer: "' + x.answer + '" (' + puzzle.identity + ', question ' + (n + 1) + ')');
        a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'That’s a real answer, tell us';
        li.append(' ', a);
      }
      return li;
    }));
    $('playtest').classList.toggle('hidden', !testing || (practice && !testOnly)); $('report').textContent = 'Copy my report';
    if (!practice || pin || schedule.replay) posts();
    countdown(); scrollTo(0, 0); everyone();
  }

  function countdown() {
    if (pin) { // someone who came for one puzzle: show them there's another every day
      if (schedule.pinned && !schedule.home) return $('countdown').replaceChildren(); // a page with only this puzzle has nowhere else to go
      const a = document.createElement('a'); a.href = schedule.home || site() || '?'; a.textContent = 'play today’s name tag'; if (schedule.home) { a.target = '_blank'; a.rel = 'noopener'; }
      return $('countdown').replaceChildren(a);
    }
    const m = Math.ceil(P.msToReset(Date.now()) / 6e4);
    const streak = run && run.phase === 'done' && !practice ? P.currentStreak(store.get(statsKey()), day.number) : 0; // worth showing once it's a streak
    $('countdown').textContent = (streak > 1 ? 'Streak ' + streak + '. ' : '') + 'New name tag in ' + Math.floor(m / 60) + 'h ' + (m % 60) + 'm.';
  }

  async function copy(button, text = shareText()) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; }
    catch (e) {
      const box = document.createElement('textarea');
      box.value = text; box.style.position = 'fixed'; document.body.append(box); box.select();
      try { ok = document.execCommand('copy'); } catch (e2) { /* shown below */ }
      box.remove();
    }
    const done = !ok ? 'Couldn’t copy. Screenshot it!' : 'copied!', label = button.dataset.label || button.textContent;
    button.dataset.label = label; button.textContent = done; clearTimeout(button.timer);
    button.timer = setTimeout(() => { if (button.textContent === done) button.textContent = label; delete button.dataset.label; }, 2000); // then it can be used again
    say(button.textContent);
  }
  $('share').addEventListener('click', async () => {
    $('sharing').classList.remove('hidden'); $('sharing').scrollIntoView({ block: 'nearest' }); // more ways to share, right under the button
    if (!canShare) return copy($('share'));
    try { await navigator.share({ text: shareText() }); }
    catch (e) { if (e.name !== 'AbortError') copy($('share')); }
  });
  $('joke').addEventListener('click', () => copy($('joke'), shareText(undefined, true)));
  $('picture').addEventListener('click', showPicture);
  const closePicture = () => { $('pic').classList.add('hidden'); $('picture').focus({ preventScroll: true }); $('sharing').scrollIntoView({ block: 'nearest' }); };
  $('picclose').addEventListener('click', closePicture);
  $('pic').addEventListener('keydown', e => { if (e.key === 'Escape') closePicture(); });
  $('picshare').addEventListener('click', async () => {
    try { await navigator.share({ files: [picFile], text: shareText() }); } catch (e) { const b = $('picshare'); if (e.name === 'AbortError' || e.name === 'InvalidStateError') return; b.textContent = 'couldn’t share, save it instead'; say(b.textContent); clearTimeout(b.timer); b.timer = setTimeout(() => { b.textContent = 'share picture'; }, 3000); }
  });
  $('playtest').addEventListener('submit', e => { e.preventDefault(); copy($('report'), report()); });
  $('start').addEventListener('click', () => fromHome ? fromHome() : begin(false));
  $('home').addEventListener('click', () => $('intro').classList.contains('hidden') ? home() : results());
  $('again').addEventListener('click', home);

  /* ---- settings ---- */
  const SETTINGS = 'shtick:settings', settings = Object.assign({}, store.get(SETTINGS));
  function wear() {
    const root = document.documentElement.classList;
    root.toggle('dark', !!settings.dark); root.toggle('shapes', !!settings.shapes);
    document.querySelector('meta[name="theme-color"]').content = settings.dark ? '#1a1714' : '#ffffff';
    document.querySelectorAll('.secs').forEach(el => { el.textContent = settings.slow ? SLOW : SECONDS; });
    for (const id of ['dark', 'slow', 'shapes']) $(id).checked = !!settings[id];
  }
  /* Settings and "how to play" both cover the page and leave it as it was. */
  function setting(open, which = 'settings') {
    // The page underneath is hidden while settings are open, and showing it again would replay its entrance: his line first, then his face.
    if (open) { $('intro').classList.remove('land'); $('result').classList.remove('fresh'); }
    document.body.classList.toggle('setting', open); $('settings').classList.toggle('hidden', !open || which !== 'settings'); $('help').classList.toggle('hidden', !open || which !== 'help'); $('ask-how').classList.toggle('hidden', open); $('ask-how').setAttribute('aria-expanded', open && which === 'help');
    $('gear').textContent = open ? 'done' : 'settings'; $('gear').setAttribute('aria-expanded', open); scrollTo(0, 0);
  }
  $('ask-how').addEventListener('click', () => { setting(true, 'help'); $('helptitle').focus({ preventScroll: true }); });
  $('gear').addEventListener('click', () => {
    setting(!document.body.classList.contains('setting'));
    if (!document.body.classList.contains('setting') && !$('game').classList.contains('hidden') && !$('asking').classList.contains('hidden')) $('answer').focus(); // straight back to typing
  });
  addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('setting')) setting(false); });
  for (const id of ['dark', 'slow', 'shapes']) $(id).addEventListener('change', () => { settings[id] = $(id).checked; store.set(SETTINGS, settings); wear(); });
  wear();

  /* ---- keeping up with the clock, other tabs and the phone keyboard ---- */
  function newDay() {
    if (!schedule || pin) return;
    if (run && run.phase !== 'done') return; // let people finish the game they started
    if (P.dateOf(Date.now()) === day.date) return countdown();
    if (!ended || Date.now() - ended > 36e5) return location.reload();
    // You only just finished, so your result stays put until you're ready.
    if ($('countdown').querySelector('button')) return;
    const b = document.createElement('button'); b.className = 'link'; b.textContent = 'get the new name tag'; b.addEventListener('click', () => location.reload());
    $('countdown').replaceChildren(b);
  }
  setInterval(newDay, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (run && run.phase === 'ask') tick(); newDay(); } });
  addEventListener('storage', e => { // the same game open in two tabs
    if (practice || pin || !day || day.state !== 'live' || e.key !== runKey(day.number)) return;
    const saved = loadRun(); if (!saved) return;
    run = saved; run.phase === 'done' ? results() : (show('game'), draw());
  });
  if (window.visualViewport) {
    const full = () => Math.max(innerHeight, document.documentElement.clientHeight);
    let tallest = full();
    const fit = () => {
      if (visualViewport.scale > 1.05) return; // pinch zoom, not a keyboard
      tallest = visualViewport.width === fit.width ? Math.max(tallest, visualViewport.height) : visualViewport.height;
      fit.width = visualViewport.width;
      const typing = (document.activeElement === $('answer') && matchMedia('(pointer: coarse)').matches && visualViewport.height < tallest - 120);
      const has = document.body.classList; has.toggle('typing', typing); has.toggle('tight', typing && visualViewport.height < 440); has.remove('tiny', 'bare');
      // Marcus and your tag stay as long as the question, the box and the timer still fit under them.
      // On a small phone he goes first, and the top bar only if it still doesn't fit.
      const over = () => typing && $('huh').parentElement.getBoundingClientRect().bottom + scrollY > visualViewport.height;
      if (over()) has.add('tiny'); if (over()) has.add('bare');
    };
    visualViewport.addEventListener('resize', fit); fit(); refit = fit;
  }

  document.querySelectorAll('[data-face]').forEach(el => { el.innerHTML = face(el.dataset.face); });
  start();
})();
