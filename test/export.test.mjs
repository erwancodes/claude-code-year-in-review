import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gzipSync } from 'node:zlib';
import { validatePng } from '../.claude/skills/claude-code-year-in-review/scripts/render.mjs';

const cli = fileURLToPath(new URL('../.claude/skills/claude-code-year-in-review/scripts/review.mjs', import.meta.url));
const run = (home, output) => promisify(execFile)(process.execPath, [
  cli, '--year', '2025', '--claude-home', home, '--output', output,
], {windowsHide:true, timeout:90000});

async function temporaryDirectory(t) {
  const parent = await realpath(tmpdir());
  const dir = await mkdtemp(join(parent, 'recap-export-'));
  t.after(async () => {
    assert.equal(dirname(dir), parent);
    assert.ok(basename(dir).startsWith('recap-export-'));
    await rm(dir, {recursive:true, force:true});
  });
  return dir;
}

test('rejects incomplete or incorrectly sized browser captures', async () => {
  const png = await readFile(new URL('../preview.png', import.meta.url));
  assert.doesNotThrow(() => validatePng(png));
  assert.throws(() => validatePng(png.subarray(0, -12)), /incomplete poster/);
  const wrongSize = Buffer.from(png);
  wrongSize.writeUInt32BE(1024, 16);
  assert.throws(() => validatePng(wrongSize), /incomplete poster/);
  png[0] = 0;
  assert.throws(() => validatePng(png), /incomplete poster/);
});

test('the CLI rejects existing or invalid destinations before opening history', async t => {
  const dir = await temporaryDirectory(t);
  const missing = join(dir, 'missing profile');
  const output = join(dir, 'existing.png');
  await writeFile(output, 'keep');
  await assert.rejects(run(missing, output), /PNG already exists/);
  await assert.rejects(run(missing, join(dir, 'bad.jpg')), /ending in .png/);
  assert.equal(await readFile(output, 'utf8'), 'keep');
});

test('the CLI renders a full-sized poster from a synthetic gzip transcript', async t => {
  const dir = await temporaryDirectory(t);
  const home = join(dir, 'sample profile');
  const project = join(home, 'projects', '-sample');
  await mkdir(project, {recursive:true});
  const timestamp = new Date(2025, 6, 3, 10).toISOString();
  const sessionId = '44444444-4444-4444-8444-444444444444';
  const rows = [
    {type:'user', uuid:'u1', sessionId, timestamp, cwd:'/sample', message:{role:'user', content:'Please review the sample'}},
    {type:'assistant', uuid:'u2', sessionId, timestamp, message:{id:'msg_sample', model:'claude-sonnet-4-5', usage:{input_tokens:100, output_tokens:20}}},
  ];
  await writeFile(join(project, sessionId + '.jsonl.gz'), gzipSync(rows.map(row => JSON.stringify(row)).join('\n')));
  const output = join(dir, 'output folder', 'poster.png');
  const {stdout} = await run(home, output);
  assert.match(stdout, /Verified 1 prompt across 24 hourly bars/);
  const png = await readFile(output);
  validatePng(png);
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1122, 2048]);
});
