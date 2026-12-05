import { createReadStream } from 'node:fs';
import { lstat, readdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { Review, timestamp, usage, workspace } from './metrics.mjs';
import { editChanges } from './changes.mjs';

const UUID = /[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/i;
const MAX_RECORD = 32 * 1024 * 1024;
const HEAD = 400;
const incomplete = 'Some records were unreadable or incomplete. The poster uses the readable records.';

async function filesIn(dir, review) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code !== 'ENOENT') review.warnings.add('Part of the session archive was inaccessible.');
    return [];
  }
  const files = [];
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await filesIn(path, review));
    if (entry.isFile() && /\.jsonl(?:\.gz)?$/.test(entry.name)) files.push(path);
  }
  return files;
}

// Work in bounded chunks. Large embedded screenshots and tool output never need
// JSON decoding unless the record itself is relevant.
export async function readLines(path, review, visit, relevant) {
  const chunkSize = 512 * 1024;
  const streams = [createReadStream(path, { highWaterMark: chunkSize })];
  if (path.endsWith('.gz')) streams.push(createGunzip());
  let fragments = [];
  let length = 0;
  let skip = false;
  let complete = true;
  function line(bytes) {
    if (!bytes.length) return;
    if (relevant && !relevant(bytes.toString('latin1', 0, HEAD))) return;
    let event;
    try {
      event = JSON.parse(bytes.toString('utf8'));
    } catch {
      review.warnings.add(incomplete);
      complete = false;
      return;
    }
    if (event && typeof event === 'object') visit(event);
  }
  function consume(chunk) {
    let start = 0;
    while (start < chunk.length) {
      const end = chunk.indexOf(10, start);
      const part = chunk.subarray(start, end < 0 ? chunk.length : end);
      if (relevant && !length && end < 0 && part.length >= HEAD) skip = !relevant(part.toString('latin1', 0, HEAD));
      length += part.length;
      if (!skip && length <= MAX_RECORD) {
        if (end < 0 || fragments.length) fragments.push(part);
        if (end >= 0) line(fragments.length ? Buffer.concat(fragments, length) : part);
      } else if (!skip) {
        review.warnings.add(incomplete);
        complete = false;
        fragments = [];
        skip = true;
      }
      if (end < 0) break;
      fragments = [];
      length = 0;
      skip = false;
      start = end + 1;
    }
  }
  const sink = new Writable({
    write(chunk, encoding, done) {
      try { consume(chunk); done(); } catch (error) { done(error); }
    },
  });
  try {
    await pipeline(...streams, sink);
    if (length && !skip) line(Buffer.concat(fragments, length));
  } catch (error) {
    if (!error.code || error.code.startsWith('ERR_INVALID')) throw error;
    review.warnings.add(incomplete);
    complete = false;
  }
  return complete;
}

function contentText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter(block => block?.type === 'text' && typeof block.text === 'string')
    .map(block => block.text).join('\n');
}

function isToolResult(content) {
  return Array.isArray(content) && content.some(block => block?.type === 'tool_result');
}

// A prompt is something a person typed: not tool output, hidden context,
// a compaction summary, a subagent turn or a system notification.
function isHumanTurn(event) {
  if (event.isMeta || event.isSidechain || event.isCompactSummary || event.isVisibleInTranscriptOnly) return false;
  if (event.userType && event.userType !== 'external') return false;
  if (event.origin?.kind && event.origin.kind !== 'human') return false;
  if (typeof event.turnOrigin === 'string' && event.turnOrigin !== 'human') return false;
  if (event.toolUseResult !== undefined || isToolResult(event.message?.content)) return false;
  return true;
}

async function scanSession(file, review) {
  // Subagent transcripts live in <session>/subagents/ and belong to their parent session.
  const [sessionId] = file.replaceAll('\\', '/').split('/').reverse()
    .map(part => part.match(UUID)?.[0]).filter(Boolean);
  const fallback = review.thread(sessionId ?? basename(file));

  function record(event) {
    const time = timestamp(event.timestamp);
    if (!Number.isFinite(time)) return;
    const thread = event.sessionId ? review.thread(event.sessionId) : fallback;
    thread.workspace ??= workspace(event.cwd);
    if (event.type === 'assistant') {
      const message = event.message;
      if (!message?.usage || !review.contains(time)) return;
      // A response is split into one record per content block, each repeating the same usage.
      const id = message.id || event.requestId || event.uuid;
      review.response(thread, id, usage(message.usage), message.model);
      return;
    }
    if (event.type !== 'user') return;
    const result = event.toolUseResult;
    if (result && typeof result === 'object' && !Array.isArray(result)) {
      const changes = editChanges(result);
      if (changes.length) {
        const id = event.message?.content?.find?.(block => block?.tool_use_id)?.tool_use_id ?? event.uuid;
        review.patch(thread, time, id, changes);
      }
      return;
    }
    if (!isHumanTurn(event)) return;
    review.prompt(thread, time, contentText(event.message?.content), {id: event.promptId ?? event.uuid, source: 'session', workspace: workspace(event.cwd)});
  }

  // Skip bulky bookkeeping records (snapshots, request blobs) without decoding them.
  const relevant = head => !/^\{"type":"(?:api-request|file-history-snapshot|data-flow|queue-operation|attachment|tools-used|summary)/.test(head);
  return readLines(file, review, record, relevant);
}

export async function collect(home, year, onProgress = () => {}, now = Date.now()) {
  const review = new Review(year, now);
  try {
    await readdir(home);
  } catch {
    throw new Error('Cannot read the local Claude Code profile. Run on the computer with your history or pass --claude-home DIR.');
  }
  const files = (await filesIn(join(home, 'projects'), review)).sort();
  const queue = files.values();
  let finished = 0;
  async function scan() {
    for (const file of queue) {
      await scanSession(file, review);
      finished++;
      if (files.length >= 100 && (finished % 100 === 0 || finished === files.length)) onProgress(finished, files.length);
    }
  }
  await Promise.all(Array.from({length: Math.min(4, files.length)}, scan));
  // Claude Code prunes old transcripts, but the prompt history file keeps what you typed.
  // Use it only for sessions whose transcript is gone, so no prompt counts twice.
  const transcripts = new Set(review.threads.keys());
  const path = join(home, 'history.jsonl');
  const stat = await lstat(path).catch(() => undefined);
  if (stat?.isFile()) {
    await readLines(path, review, row => {
      if (row.sessionId && transcripts.has(row.sessionId)) return;
      const thread = review.thread(row.sessionId ?? 'cli-history/' + (row.project ?? ''));
      thread.workspace ??= workspace(row.project);
      review.prompt(thread, timestamp(row.timestamp), row.display, {source: 'history', workspace: workspace(row.project)});
    });
  }
  return { stats: review.finish(), warnings: [...review.warnings] };
}
