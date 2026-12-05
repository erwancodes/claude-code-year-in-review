import { createHash } from 'node:crypto';
import { countWords, personalText, signature } from './language.mjs';

export const digest = value => createHash('sha256').update(value).digest('base64url').slice(0, 22);

export function timestamp(value) {
  if (typeof value === 'string' && !/^\d+$/.test(value)) return Date.parse(value);
  const number = Number(value);
  return number < 1e11 ? number * 1000 : number;
}

// Anthropic usage reports fresh input, cache writes and cache reads separately.
// Every token the model read or wrote counts once.
export function usage(usage) {
  if (!usage || typeof usage !== 'object') return 0;
  const value = ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens']
    .reduce((sum, key) => sum + (Number(usage[key]) || 0), 0);
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
}

// Worktrees and subfolders of one checkout count as a single workspace.
// Only an opaque digest is kept, never the path.
export function workspace(cwd) {
  if (typeof cwd !== 'string' || !cwd) return;
  const path = cwd.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase()
    .replace(/\/\.(?:claude|git)\/worktrees\/[^/]+.*$/, '');
  return digest(path);
}

function calendarDay(date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}

function longestStreak(days) {
  let previous;
  let length = 0;
  let longest = 0;
  for (const day of [...days].sort((a, b) => a - b)) {
    length = previous + 1 === day ? length + 1 : 1;
    longest = Math.max(longest, length);
    previous = day;
  }
  return longest;
}

function modelName(model) {
  const match = /^claude-(?:\d[\d-]*-)?(opus|sonnet|haiku|fable)/i.exec(model ?? '');
  return match && match[1][0].toUpperCase() + match[1].slice(1).toLowerCase();
}

export class Review {
  constructor(year, now = Date.now()) {
    this.year = year;
    this.start = new Date(year, 0, 1).getTime();
    this.end = Math.min(now, new Date(year + 1, 0, 1).getTime());
    this.threads = new Map();
    this.responses = new Set();
    this.models = new Map();
    this.prompts = new Set();
    this.messages = [];
    this.actions = new Set();
    this.codeByLanguage = new Map();
    this.warnings = new Set();
    this.tokens = 0;
  }

  contains(time) {
    return time >= this.start && time < this.end;
  }

  thread(id) {
    if (!this.threads.has(id)) this.threads.set(id, { id });
    return this.threads.get(id);
  }

  response(thread, id, amount, model) {
    if (!amount) return;
    // Resumed and forked sessions copy earlier responses. Count each API response once.
    if (id) {
      if (this.responses.has(id)) return;
      this.responses.add(id);
    }
    this.tokens += amount;
    const name = modelName(model);
    if (name) this.models.set(name, (this.models.get(name) ?? 0) + amount);
  }

  prompt(thread, time, text, { id, source, workspace } = {}) {
    if (!this.contains(time)) return;
    const message = personalText(text);
    if (!message) return;
    const hash = digest(message.replace(/\s+/g, ' '));
    // Resumed sessions replay earlier prompts with their original time and ID.
    const identity = id ? 'id/' + id + '/' + hash : thread.id + '/' + time + '/' + hash;
    const replay = 'time/' + time + '/' + hash;
    if (this.prompts.has(identity) || this.prompts.has(replay)) return;
    this.prompts.add(identity);
    this.prompts.add(replay);
    // Retain only public vocabulary counts, never the prompt text.
    const words = new Map();
    countWords(words, message);
    this.messages.push({time, workspace: workspace ?? thread.workspace, words, source});
  }

  patch(thread, time, id, changes) {
    if (!this.contains(time) || !changes.length) return;
    // Tool results are replayed into resumed sessions. Tool use IDs are global.
    const identity = id ? 'action/' + id : thread.id + '/' + time + '/' + digest(JSON.stringify(changes));
    if (this.actions.has(identity)) return;
    this.actions.add(identity);
    for (const {language, added, removed} of changes) {
      const current = this.codeByLanguage.get(language) ?? {added: 0, removed: 0};
      current.added += added;
      current.removed += removed;
      this.codeByLanguage.set(language, current);
    }
  }

  finish() {
    const hours = Array(24).fill(0);
    const days = new Set();
    const workspaces = new Set();
    const words = new Map();
    for (const {time, workspace, words: counts} of this.messages) {
      const date = new Date(time);
      hours[date.getHours()]++;
      days.add(calendarDay(date));
      if (workspace) workspaces.add(workspace);
      for (const [word, n] of counts) words.set(word, (words.get(word) ?? 0) + n);
    }
    const prompts = this.messages.length;
    if (!prompts) {
      throw new Error('No personal prompts found for ' + this.year +
        '. Check the year, the local Claude Code profile and read access to ~/.claude/projects.');
    }
    let added = 0;
    let removed = 0;
    let topLanguage;
    let most = 0;
    for (const [language, code] of this.codeByLanguage) {
      added += code.added;
      removed += code.removed;
      // Independent streams can finish in any order. Resolve ties consistently.
      if (code.added > most || (most && code.added === most && language < topLanguage)) {
        most = code.added;
        topLanguage = language;
      }
    }
    const [topModel] = [...this.models].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0] ?? [];
    return {
      year: this.year,
      through: new Date(this.end - 1),
      tokens: this.tokens,
      topModel,
      projects: workspaces.size || null,
      projectLabel: 'workspaces used',
      prompts,
      days: days.size,
      streak: longestStreak(days),
      added, removed, topLanguage,
      share: most ? most / added : 0,
      signature: signature(words, hours, prompts),
      hours,
      peak: hours.indexOf(Math.max(...hours)),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'local time',
    };
  }
}
