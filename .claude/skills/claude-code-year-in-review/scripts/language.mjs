// Only words in this public vocabulary may be printed. Never quote arbitrary log text.
const pairs = [
  ['teh', 'the'], ['taht', 'that'], ['adn', 'and'], ['hte', 'the'],
  ['jsut', 'just'], ['thsi', 'this'], ['wiht', 'with'], ['shoudl', 'should'],
  ['woudl', 'would'], ['becuase', 'because'], ['recieve', 'receive'],
  ['seperate', 'separate'], ['definately', 'definitely'], ['funtion', 'function'],
  ['retrun', 'return'], ['improt', 'import'], ['comit', 'commit'], ['upadte', 'update'],
  ['jsute', 'juste'], ['poru', 'pour'], ['puor', 'pour'], ['avce', 'avec'],
  ['fiare', 'faire'], ['veus', 'veux'], ['puex', 'peux'], ['ttu', 'tu'],
  ['comem', 'comme'], ['ausis', 'aussi'], ['mias', 'mais'], ['mercu', 'merci'],
  ['qeu', 'que'], ['peutx', 'peux'], ['pouruqoi', 'pourquoi'], ['fodler', 'folder'],
  ['quieor', 'quiero'], ['proque', 'porque'], ['gracais', 'gracias'], ['bittte', 'bitte'],
];
const phrases = [
  'please', 'continue', 'fix', 'again', 'thanks', 'run', 'test', 'check', 'review', 'update',
  'stp', 'merci', 'reprend', 'reprends', 'corrige', 'refais', 'ajoute', 'montre', 'relance',
  'gracias', 'sigue', 'bitte', 'weiter', 'obrigado', 'grazie', 'continua', 'danke',
];
const allowed = new Set([...pairs.flat(), ...phrases]);

export function personalText(input) {
  if (typeof input !== 'string') return '';
  const message = input
    .replace(/<(system-reminder|ide_selection|ide_opened_file|user-prompt-submit-hook|local-command-stdout|local-command-stderr)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/\[(?:Image|Pasted text)[^\]]*\]/gi, ' ').trim();
  if (/^(?:<[^ ]+|Caveat: The messages below|This session is being continued|\[Request interrupted|API Error|You are (?:a|an|the) |\{\s*"|\[\s*\{)/i.test(message)) return '';
  if (!/\p{L}/u.test(message)) return '';
  return message;
}

export function countWords(counts, text) {
  const prose = text.toLowerCase()
    .replace(/\x60\x60\x60[\s\S]*?(?:\x60\x60\x60|$)|~~~[\s\S]*?(?:~~~|$)/g, ' ')
    .replace(/\x60[^\x60\n]+\x60|https?:\/\/\S+|\S+@\S+|(?:[a-z]:)?[\\/]\S+/g, ' ')
    .replace(/^\s*(?:>|at |const |return |function |import |def |class |[|{[]|(?:warn|error|debug)\b).*$/gim, ' ');
  for (const match of prose.matchAll(/[\p{L}\p{N}_]+/gu)) {
    const word = match[0];
    if (allowed.has(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
  }
}

export function signature(counts, hours, total) {
  const byCount = (a, b) => counts.get(b) - counts.get(a);
  const typo = pairs.filter(([wrong, right]) => counts.get(wrong) >= 2 && counts.has(right))
    .sort(([a], [b]) => byCount(a, b))[0];
  if (typo) {
    return {
      title: 'Your signature typo',
      items: typo.map(word => [word, counts.get(word)]),
    };
  }
  const favorites = phrases.filter(word => counts.get(word) >= 2).sort(byCount);
  if (favorites.length >= 2) {
    return {
      title: 'Words on repeat',
      items: favorites.slice(0, 2).map(word => [word, counts.get(word)]),
    };
  }
  const daylight = hours.slice(6, 18).reduce((sum, n) => sum + n, 0);
  return {
    title: 'Day shift or night shift?',
    items: [['06–18h', daylight], ['18–06h', total - daylight]],
    unit: 'prompts',
  };
}
