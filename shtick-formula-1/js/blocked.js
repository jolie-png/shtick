/* Slurs can't be used as answers. The words are stored scrambled (as hashes), so this file never shows them.
 * Ordinary swearing is allowed. To add a word: node tools/block.js "the word" (or --anywhere to catch it inside longer words).
 * Typing "insert slur" triggers it too, for testing. */
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BLUFFBlocked = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const WORDS = new Set(['fu5v0zg2os', 'dkebjtdhd6', '1ct4zgvqf8r', '1u5ek0wddmw', '1dkpu1e3h91', 'imfsc8650a', '22fr05k01e7', '1vl275z5yti', '19a2e3s82q', 'w3g2hkyjfd', '1xyqhs569k1', '6vbo9yzxyw', 'eotlyw2iov', 'yhr0050u11', '1q9n7kfeeuk', '1i59lhb4cz0', '22e7u64cj4n', 'xj1zw0wt7r', 'niyzzy487q', '2bfho0lj1lc', '26fvka3ogss', '1bynkd1flav', '29cnd1n04uo', '203f4cis43s', '89kik537ra', '2fzwpxkwblw', 'ktib8huldj', 'z8e4cdlrtk', '29io4u9y554', '1ip27wbhlw9', 'lkif9zpg6a', '1ydro4no1s9', '2eypc49hohs', '23sri1w9frr', '1y96kffli5o', '18l69yy60mx', 'pcr288bzie', '1bjkaffbj0s', '10336doizlw', '1bmcq9wfvyb', '1mvk3ss0qf8', 'lyh689d9ja', 'qhok1luba5', 'gra83xbcef', '1rul80yf70', '1vz3s9yz58k', '1pwum1sq543', 'ktdy0yozki', 'l2tqv6dg0e', '1dvrk8uanjy', 'ez9fuo8te9', 'fczestqpo1', '1xrcwerfzyj', '2fahsm5gkbd', '11bouund450', '1l3oha6hxp7', '1z2u8h6o51e', 'kowxeolftt', 'wuz5s7g7il', 'o26wh2jrbz', 'tke2fk5yjv', '6dovtsllww', '2fx1r69oo35', 'fg97xf8ydg', '1pr4610zgsn', '12t7ucwkuup', '21m2kayp8h4', '2974rs2qyq2', '25gch0qp5r9', '117xot3dw34', '1p6cy4zsvq', '1aj488857gv', '1yth28o5o1g', '1xy06lirf0c', '2chipyvz955', '12oicjyf6g8', 'pwgrswrf7h', '27u0r0vbre2', '1ntllclsdhj', 'vx6iat0hp5', '25f4j2kjv9d', '1dylxaaq2bw', '4kpeibl57', '233xw2wzclm'/*words*/]);       // only as a whole word or phrase
  const ANYWHERE = new Set(['1v69wiafw66', 'sdjvstrtpy', '29u8h1v8scb', '18b6iv5080t', '1lqdfqfhsbt', '1stcheg892i', '26nec7tswvo', '21f97jcn91r', 'g68s6r4hz6', '10a0ak9cbhu', '1dj5yen5g8j', '2an9oh2fhrj', '29krqq48gq9', '1xjt7483gnh', '1enfn78e0uw', '1gu0i3xwkf2', '1e6k4c1kr4', 'jxl1levyv6', '151e9p12p1s', 'yu7ia21spl', 'u9sbtn2ctk', '2ghi1g53rqk', '1qgsn85ny3y', '16xmqfxze3k', 'nfbfdvsr9d', 'odwcrgc5sr'/*anywhere*/]); // even inside a longer word, or with spaces between the letters
  const LENGTHS = [11, 13, 10, 12, 8, 6, 7, 5, 9/*lengths*/];
  /* Ordinary words and names that happen to contain one. */
  const FINE = /\b(maine[ -]coons?|coon[ -]?cats?|coon[ -]?hounds?|doo[ -]?wop|homo[ -](sapiens|erectus)|honky[ -]?tonks?|(ma)?kaffir[ -]limes?|(dick[ -]|jerry[ -])?van[ -]dyke|spick?[ -]and[ -]span|chinks?[ -]in[ -](the|his|her|my|your)[ -]armou?r|snigger\w*|sniglets?|niggard\w*)\b/g;
  const LOOKS = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', 9: 'g', '@': 'a', $: 's', '!': 'i', '|': 'i', '+': 't', '€': 'e' };
  function hash(text) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }
  const plain = text => String(text).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f\u200b-\u200f\u2060\ufeff]/g, '');
  const whole = w => [w, w.replace(/s$/, '')].some(x => x && WORDS.has(hash(x)));
  const inside = w => LENGTHS.some(n => { for (let i = 0; i + n <= w.length; i++) if (ANYWHERE.has(hash(w.slice(i, i + n)))) return true; return false; });
  function check(text) {
    const words = text.replace(FINE, ' ').split(/[^a-z]+/).filter(Boolean);
    const spaced = words.map(w => w.length === 1 ? w : ' ' + w + ' ').join('').split(' ').filter(w => w.length > 2); // s p a c e d  o u t
    const split = words.flatMap((w, i) => [w + words[i + 1], w + words[i + 1] + words[i + 2]].slice(0, Math.max(0, Math.min(2, words.length - 1 - i)))); // or cut in two or three
    return [...words, ...spaced].some(w => whole(w) || inside(w)) || split.some(w => whole(w) || ANYWHERE.has(hash(w)) || ANYWHERE.has(hash(w.replace(/s$/, ''))));
  }
  function blocked(answer) {
    const text = plain(answer), read = text.replace(/[013456789@$!|+€]/g, c => LOOKS[c]);
    return [text, read].some(t => check(t) || check(t.replace(/([a-z])\1{2,}/g, '$1$1')) || check(t.replace(/([a-z])\1{2,}/g, '$1')) || check(t.replace(/[-_.*'’]/g, '')));
  }
  return { blocked, hash, plain };
});
