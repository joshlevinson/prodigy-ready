# Ashfall

A turn-based RPG where the attack mechanic is answering reading questions. Built for a
13-year-old reading below grade level, on the theory that the only thing that closes a gap
like that is volume of practice at the right difficulty — and that a kid who is four years
behind will not do that practice unless it's wrapped in something he actually wants to play.

## Two rules the code is built around

**Nothing ever shows a grade level to the player.** Zones are named *Ashfall Reach*, not
"Grade 4". Passages are about esports economics and forensics, written simply — the text
gets easier, the subject matter never gets younger. A 13-year-old who senses remediation
stops playing, and a game he won't play teaches nothing.

**A wrong answer is content, not punishment.** First miss shows a reteach line, removes one
distractor, and hands control straight back with no damage taken. Only a second miss lets
the enemy swing. Losing a fight costs gold and nothing else.

## Running it

```bash
npm install
npm run db:migrate        # create the SQLite database
npm run db:seed           # skill taxonomy + zones
npm run content:fixtures  # 29 hand-authored starter questions
npm run dev               # http://localhost:3000
```

Create a character, and you're in a fight. `1`-`4` to answer, `Enter` to continue.

## How difficulty works

Elo-style, on a logit scale. Each skill has an ability estimate per player; each item has a
difficulty seeded from the grade band it was written for, which then drifts toward what it
actually turns out to be. Selection targets items the player has a **~77.5% chance** of
getting right — hard enough to be worth doing, easy enough to keep going.

Three things were tuned by simulation rather than guesswork, and two of them were bugs the
simulation caught:

- **The bank has to extend ~1.65 grade bands *below* the reader.** A grade-4 reader's ideal
  item sits at band 2.3. With a floor of band 3, only 34% of questions landed in the target
  zone. Lowering the floor took that to 98%.
- **Selection needs an exploration term.** Favoring the weakest skill starves the skills we
  know least about — they keep their cold-start estimate forever. This showed up as an
  0.89-logit error on an under-sampled skill; with the fix it's 0.06.
- **Hinted answers count at half credit.** Full credit inflates ability, which pushes
  difficulty up, which quietly makes the game unfair.

```bash
npm run sim    # readable convergence report
npm test       # the same scenarios as assertions, across 8 seeds
```

## Content pipeline

Generation runs offline through the Batch API (half price, no rate-limit handling) and
writes to `content/generated/`. Nothing reaches the database without passing `validate.ts`.

```bash
export ANTHROPIC_API_KEY=sk-ant-...        # or: ant auth login
npm run content:generate -- --per-band 10  # -> content/generated/items-<ts>.jsonl
npm run content:validate -- content/generated/items-<ts>.jsonl
npm run content:import   -- content/generated/items-<ts>.approved.jsonl
npm run content:report                     # coverage grid, shows the holes
```

`validate.ts` is the only thing standing between a generated item and the player, so it
ends with a **blind judge**: a second model answers each item without being shown the key,
and rates ambiguity. If it disagrees with the key, the item is wrong or genuinely arguable
and doesn't ship. Mechanical checks run first because they're free — negation stems,
all-of-the-above, answers guessable from their length, near-duplicates, and a rebalance of
the answer-key distribution (a bank where the answer is always B teaches pattern-matching).

Budget roughly **$40** for a full first bank of ~2,500 items.

> The generation and judge scripts typecheck and are structurally complete, but have not
> been run against the live API yet — there were no credentials on this machine. Expect to
> shake out prompt-level issues on the first real run; start with `--per-band 2` on one
> skill and read the output before committing to a full batch.

## Layout

```
src/server/engine/    pure functions, no I/O — elo, selection, battle, review scheduling
src/server/repo/      ALL database access (the portability seam)
src/content/          skill taxonomy, item schema, enemy catalog
scripts/generate/     offline content pipeline
scripts/simulate.ts   synthetic-student convergence harness
content/fixtures/     hand-authored starter bank + quality reference
```

## Moving to Supabase later

Prisma needs a literal `provider`, so there's no switch to flip — portability comes from
constraints the schema already follows: cuid string PKs (never autoincrement), no `Json`
columns or native enums, `DateTime` for all times, no `$queryRaw`, and every query behind
`src/server/repo/`. Migrating is then: change the provider, regenerate the initial
migration, run a data copy. `prisma/schema.prisma` documents the contract.

Player identity goes through `src/server/auth/currentProfile.ts` for the same reason —
profile-picker now, real auth later, one file.

## Status

Playable. Battle loop, adaptive selection, spaced review, and the parent dashboard all work
end to end against the real database.

Not built yet: the overworld map, XP/gold/leveling persistence (rewards are calculated and
displayed but not yet written back), gear and companions, and passage dungeons — the schema
and battle UI both support passages, there just aren't any passages generated yet.
