/* What Marcus says. Pure functions, no DOM.
 *
 * react({ puzzle, index, got, kind, sus, used, seed }) picks one line, most specific first:
 *   1. answer     a joke written for this exact answer, or another spelling of it
 *   2. question   a line written for this question ("says" in the puzzle file)
 *   3. character  a line from today's identity ("reactions" in the puzzle file)
 *   4. suspicion  a line about how suspicious he already is
 *   5. generic    a line that works anywhere
 *   6. silence    a stage direction, if everything above has been said
 *
 * "used" is every line already said this round, so nothing is said twice. The game reads it
 * from the saved round itself, which is why a refresh can't make him repeat himself.
 *
 * Kinds: niche, basic, wrong, late, unsure, and "warm" for an obvious answer in a warm-up,
 * which costs nothing and so must never sound like a mistake.
 */
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BLUFFDialogue = api;
})(typeof self !== 'undefined' ? self : this, function () {
  /* By suspicion after the answer. Three is the end of the round. */
  const SUSPICION = {
    niche: [
      ["I had a whole speech ready. I don't get to use it.", "Nothing on you so far. Annoying."],
      ["That buys you some time.", "I'm un-squinting one eye."],
      ["You're one slip from the door, and you say THAT? Fine.", "Living dangerously. Still living."],
      ["Saved it."]],
    basic: [[], ["One eyebrow. That's how it starts.", "I'm making a small note."], ["That's two eyebrows now.", "I've stopped blinking, if you hadn't noticed."], ["That's the second time I've squinted. I'm done squinting.", "I ran out of benefit of the doubt."]],
    unsure: [[], ["I'll be thinking about that one all night.", "I'm going to need to see some paperwork."], ["Twice now you've made me reach for my phone.", "I've asked two people. We're all confused."], ["I wanted to believe you. I really did.", "We'll never know. That's the problem."]],
    late: [["No rush. It's only a conversation.", "Warm-up's for warming up, I guess."], ["Did you just check your phone?", "I watched you leave your own body."], ["You keep looking at the exit.", "I can hear you Googling."], ["And... that's the last awkward pause I had in me.", "Your silence finally finished its sentence."]],
    wrong: [["And we'd only just met.", "You had zero strikes. ZERO."], ["I had a feeling. A small one. It just got big.", "So THAT'S what that was."], ["I knew it. I've known for ages.", "You were hanging by a thread. That was scissors."], ["There it is."]]
  };
  const GENERIC = {
    /* You stood by an answer he doesn't know, so now he's the one faking it. Never says whether it's real. */
    bluff: ["Right. Yeah. I knew that.", "Oh, THAT one. Sure.", "Of course. Classic.", "I was just testing you.", "Everyone knows that. Ask anyone. Not me.", "Yes. That. The famous one.", "I've heard good things.", "That was going to be my guess.", "I'm nodding. Please don't ask me why.", "My cousin mentioned that once. I think.", "I'll look it up later. I won't, but I said it.", "You looked me right in the eye. Fine."],
    niche: ["Look at you.", "Now I have to be nice to you.", "I checked your face. Nothing. Impressive.", "That's going to bother me all night.", "Who told you that?", "I hate how fast you said that.", "Alright, alright. Next one.", "You didn't even blink.", "My follow-up question just left.", "I'd high-five you, but I'm holding a grudge."],
    warm: ["Everyone starts somewhere.", "Sure. That was the easy one.", "Fine. You've been outside before.", "Okay. We're just warming up.", "Yep. That's one of them.", "Stretch first. Good.", "Nobody ever got caught on that one.", "Right down the middle."],
    basic: ["You said that like it was a secret.", "The first thing in everyone's head. Including yours.", "That one comes with the brochure.", "I could've gotten that from a taxi.", "Correct, in the way that water is wet.", "My phone suggested that before you did.", "You're not lying. You're just not trying.", "I've heard toddlers go deeper.", "That's the trailer. I asked about the movie.", "Safe. Very safe. Suspiciously safe."],
    unsure: ["That's either brilliant or a sneeze.", "Spell it. Actually, don't.", "I nodded, but I want you to know I was lying.", "You said that with a LOT of confidence.", "I'm writing that on my hand for later.", "New to me. Which worries one of us.", "I've never heard those sounds in that order.", "Let's both pretend I know what that is.", "I'll ask someone. Quietly.", "Interesting. Suspicious, but interesting."],
    late: ["Hello? Is this thing on?", "I went and got a snack. You're still here.", "You look like a paused video.", "That pause had its own pause.", "My ice melted.", "I've had shorter relationships.", "Blink if you need help.", "A stranger just asked me if you're okay.", "I aged. You watched.", "Somewhere, a clock is embarrassed for you."],
    wrong: ["Oh, buddy.", "I heard a record scratch. In my heart.", "I'm not mad. I'm telling everyone, but I'm not mad.", "That sentence should have stayed inside.", "I need you to hear what you just said.", "The room got quiet. That was you.", "Well, that was fun while it lasted.", "I'll get your coat."]
  };
  /* True of any answer, so none of these can contradict the result. */
  const SILENCE = ['(Marcus says nothing. Loudly.)', '(Marcus slowly puts down his drink.)', '(Marcus looks at you, then at the ceiling.)', '(Marcus hums one long note.)', '(Marcus adjusts his hat for a while.)', '(Marcus takes a very small sip.)', '(Marcus looks over your shoulder, then back.)', '(Marcus opens his mouth and closes it again.)', '(Marcus taps the table twice.)', '(Marcus nods at someone who isn’t there.)', '(Marcus folds a napkin into a smaller napkin.)', '(Marcus breathes in through his nose.)'];

  const words = s => String(s).toLowerCase().replace(/['’]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const SMALL = new Set('a an the i im ive id ill is it its thats that this to of and or in on for with you your youre me my so very just okay hm fine'.split(' '));
  /* The same joke with a word changed still counts as the same joke. */
  function similar(a, b) {
    const x = words(a), y = words(b);
    if (x.join(' ') === y.join(' ')) return true;
    const p = new Set(x.filter(w => !SMALL.has(w))), q = new Set(y.filter(w => !SMALL.has(w)));
    if (p.size < 2 || q.size < 2) return false;
    const both = [...p].filter(w => q.has(w)).length;
    return both / (p.size + q.size - both) >= 0.6;
  }

  const list = v => Array.isArray(v) ? v : [];
  function pools({ puzzle, index, got, kind, sus }) {
    const says = ((puzzle.questions[index] || {}).says) || {}, own = puzzle.reactions || {}, level = Math.max(0, Math.min(3, sus || 0));
    const plain = kind === 'warm' ? 'basic' : kind; // a question's line for an obvious answer is written to work either way
    return [
      ['answer', got && got.line ? [got.line] : []],
      ['question', list(says[plain])],
      ['character', kind === 'warm' ? [] : list(own[kind])], // those tease you for being basic, and a warm-up is free
      ['suspicion', list((SUSPICION[kind] || [])[level])],
      ['generic', list(GENERIC[kind])],
      ['silence', SILENCE]
    ];
  }
  function react(o) {
    const used = list(o.used), seed = o.seed || 0, fresh = t => !used.some(u => similar(u, t)), start = t => words(t)[0];
    const recent = used.slice(-2).map(start);
    for (const [from, lines] of pools(o)) {
      const left = lines.filter(fresh); if (!left.length) continue;
      const varied = left.filter(t => !recent.includes(start(t))), pool = varied.length ? varied : left; // not "Okay." three times running
      return { text: pool[(seed + o.index) % pool.length], from };
    }
    return { text: '...', from: 'silence' };
  }
  return { react, similar, pools, SUSPICION, GENERIC, SILENCE };
});
