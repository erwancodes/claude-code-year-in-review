# Claude Code Year in Review

How many tokens did you eat this year? Which typo kept coming back? When did you send the most prompts?

Get one **1122 × 2048 PNG** made from your own local Claude Code history. The poster is in English and ends with a 24-hour activity chart.

## Paste this into Claude Code

Open Claude Code on the computer where you usually use it. Copy this one line into a chat.

```text
Use https://github.com/erwancodes/claude-code-year-in-review to generate my Claude Code Year in Review from my local history and show me the PNG.
```

<details>
<summary>En français</summary>

```text
Utilise https://github.com/erwancodes/claude-code-year-in-review pour générer mon bilan Claude Code de l’année à partir de mon historique local et montre-moi le PNG.
```

</details>

For a one-time recap, Claude Code can clone this repository into a temporary directory, read [SKILL.md](.claude/skills/claude-code-year-in-review/SKILL.md), and run the generator. Ask for a specific year if you like. The default is January 1 through today in your local time zone.

<p align="center">
  <a href="preview.png"><img src="preview.png" width="430" alt="Example poster showing a chrome terminal key eating orange tokens, coding stats, a typo, a clock and a 24-hour activity chart"></a>
  <br>
  <em>Example made with fictional data.</em>
</p>

## Keep the skill

To use it from any project, copy the skill folder into your personal skills:

```sh
git clone --depth 1 https://github.com/erwancodes/claude-code-year-in-review.git
cp -r claude-code-year-in-review/.claude/skills/claude-code-year-in-review ~/.claude/skills/
```

Then, in any Claude Code chat: `/claude-code-year-in-review` or `Generate my Claude Code year in review and show me the PNG.`

## Run it yourself

Use Node.js 22 or newer and a local Chrome, Chromium or Edge browser. The generator uses built-in Node modules only. The artwork, clock face and fonts ship with the skill.

```sh
git clone --depth 1 https://github.com/erwancodes/claude-code-year-in-review.git
cd claude-code-year-in-review
node .claude/skills/claude-code-year-in-review/scripts/review.mjs
```

The PNG goes into the current directory as `claude-code-year-in-review-YYYY.png`. If the file exists, choose another name with `--output`. The generator checks the destination before scanning and verifies the dimensions and final PNG marker before saving. Large histories can take a minute or two.

| Option | Purpose |
| --- | --- |
| `--year YYYY` | Choose a calendar year. |
| `--output FILE.png` | Choose a fresh filename for the poster. |
| `--claude-home DIR` | Read a specific local profile. Defaults to `CLAUDE_CONFIG_DIR` or `~/.claude`. |
| `--browser PATH` | Use a particular Chromium executable. |

## How the numbers work

The generator reads the session transcripts in `~/.claude/projects` (including subagent transcripts) and the prompt history in `~/.claude/history.jsonl`. It renders a local page in a temporary browser profile. Raw conversations stay on your machine. The poster contains aggregate counts, a time zone, a model family and words selected from a fixed public vocabulary. Project names, paths, account details and prompt excerpts are excluded.

| Metric | What counts |
| --- | --- |
| Tokens | Every API response once, by message ID: fresh input, cache writes, cache reads and output. Subagent runs count. Resumed or forked sessions that replay earlier responses do not count them twice. |
| Projects | Distinct working folders where you sent prompts. Git worktrees under `.claude/worktrees` count as their main checkout. |
| Activity | Messages you typed, grouped by local calendar day and hour. Tool results, hidden context, slash command output, compaction summaries, subagent turns and notifications are excluded. Prompts from `history.jsonl` fill in sessions whose transcript was pruned. Streaks use consecutive calendar days. |
| Code | Added and removed lines from successful `Edit`, `MultiEdit` and `Write` results in recognized languages. The scanner filters generated files and dependencies. Shell writes and manual edits are absent. |
| Typo | A recurring typo paired with its correct spelling. A limited vocabulary keeps the text shareable. Common words or day and night counts fill this section when a pair is unavailable. |

Claude Code deletes transcripts older than `cleanupPeriodDays` (30 days by default). Tokens and code changes only cover the transcripts still on disk. To keep a full year, raise `cleanupPeriodDays` in `~/.claude/settings.json`. Local counts can differ from billing totals. An empty profile produces an explanation.

## Test the generator

Run the history tests with Node.js 22+. The export tests also require a local Chrome, Chromium or Edge browser.

```sh
node --test test/recap.test.mjs
node --test test/export.test.mjs
```

The tests use temporary synthetic profiles. GitHub Actions checks UTC, Paris, New York and Kathmandu on pull requests and pushes to `main`, and renders a sample PNG in Chrome.

## Credits

Adapted for Claude Code from [anisayari/codex-year-in-review](https://github.com/anisayari/codex-year-in-review), which makes the same poster from Codex history. The poster design, artwork and layout come from that project. This is an independent community project, not affiliated with Anthropic or OpenAI. The bundled fonts use the SIL Open Font License. [DM Sans](.claude/skills/claude-code-year-in-review/assets/OFL-DM-Sans.txt) · [Space Mono](.claude/skills/claude-code-year-in-review/assets/OFL-Space-Mono.txt)
