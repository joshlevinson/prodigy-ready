# Ashfall

A monster-collecting RPG where the attack mechanic is answering reading questions. Built
for a 13-year-old reading below grade level, on the theory that the only thing that closes
a gap like that is volume of practice at the right difficulty — and that a kid four years
behind will not do that practice unless it's wrapped in something he actually wants to play.

## The rules the code is built around

**The decision comes before the question.** Pick a move, *then* the question appears, *then*
the move resolves. The first version collapsed those into one step — answer, number goes
down — and it was boring because there was no decision anywhere in it. Prodigy gets this
right: answering earns Magic Points, and the game is what you spend them on.

**Richness between questions, silence during them.** While a question is on screen nothing
animates and nothing flashes. Gamification research is consistent that game elements at the
moment of learning act as *seductive details* — they raise cognitive load and compete with
the thing you're trying to teach. All the spectacle waits until after the answer.

**A wrong answer is content, not punishment.** First miss gives a reteach line, removes one
distractor, and hands control straight back with no damage taken. Only a second miss lets
the enemy swing. Losing a fight costs gold and nothing else.

**Nothing ever shows him a grade level.** Zones are named *The Shallows* and *Thornwood*.
Passages are about forensics and deep-sea predators, written simply — the text gets easier,
the subject matter never gets younger.

## Running it

```bash
npm install
npm run db:migrate
npm run db:seed           # 33 skills, 5 zones
npm run content:fixtures  # 45 hand-authored starter questions
npm run dev               # http://localhost:3000
```

Create a character → world map → pick a zone → fight. `1`-`4` to answer, `Enter` to continue.

## How a battle works

You have up to three creatures. Each contributes its element's spells to your spellbook.

- **Focus** is the resource. Start with 2, gain **+2** per clean answer, **+1** after a hint,
  **0** on a miss. `Strike` costs nothing so there is always a legal move.
- **Elements** form a ring — `ember → frost → ooze → bone → storm → ember`. Each beats the
  next (2×) and loses to the previous (½×).
- The load-bearing consequence: **a correct answer with the wrong element does less damage
  than a plain Strike.** Reading well is necessary and no longer sufficient.
- Weaken a wild creature below half health and **Snare** appears. Catching costs Focus, so
  collecting competes with damage.

Storm and bone have no starter line — **the only route to a third of the type chart is
catching something**, which is what makes the collection loop load-bearing rather than
decorative.

## Balance is measured, not guessed

```bash
npm run sim          # adaptive engine convergence
npm run sim:battle   # fight length, win rate, Focus stranding
npm test             # both, as assertions
```

Every number below was wrong on the first pass and found by simulation:

- **Enemies need their own stat scaling.** Species `baseAttack` was written as *collectible
  power* (how cool is a megalodon), not encounter difficulty. Used raw, a reader answering
  77% correctly lost **half** their fights.
- **Attack scale is tuned against the struggling reader, not the average one.** A sharper
  0.48 gives a nicer-looking 83% win rate at 77% accuracy — but drops a 60%-accuracy reader
  to 58%. He is the player this exists for. At 0.42 a struggling reader still wins ~73%.
- **The content bank must extend ~1.65 grade bands *below* the reader.** With a floor of
  band 3, only 34% of questions landed in the productive-struggle zone. Band 2 took it to 98%.
- **Selection needs an exploration term**, or it starves the skills it knows least about.
- **The catch window was unreachable at 30% health** — anyone strong enough to fight in a
  zone overkills straight past it. Now 50%, with a squared curve.

## Content pipeline

Generation runs offline through the Batch API and writes to `content/generated/`. Nothing
reaches the database without passing `validate.ts`.

```bash
export ANTHROPIC_API_KEY=sk-ant-...
npm run content:generate -- --per-band 10
npm run content:validate -- content/generated/items-<ts>.jsonl
npm run content:import   -- content/generated/items-<ts>.approved.jsonl
npm run content:report                     # coverage grid per skill per band
```

`validate.ts` ends with a **blind judge**: a second model answers each item without being
shown the key and rates ambiguity. Disagreement means the item is wrong or genuinely
arguable, and it doesn't ship. Mechanical checks run first — negation stems, all-of-the-above,
answers guessable from their length, near-duplicates, and an answer-key rebalance.

> **Not yet run against the live API** — there were no credentials on this machine. Start
> with `--per-band 2` on one skill and read the output before funding a full batch (~$40).

**This is the main thing standing between the current build and real play.** Each zone holds
6–11 hand-authored questions and a fight uses 6–10, so he will see repeats almost immediately.

## The asset layer is data, not code

The art is still moving — evolution sprites for caught creatures, less photorealistic
backgrounds, and a player figure are all planned. So:

- **`src/content/assets.ts` is the only file that knows a path.** Everything resolves
  through it; a swap is a manifest edit. A test walks it and fails on missing files.
- **Always `.webp`, never `.png`.** The PNGs have no alpha — they sit on solid white and
  render as boxes over the background. A test fails the build on any `.png` reference.
- **Evolution is a property of every species**, not a starter privilege. Wild species
  declare one stage today; adding art later is a data edit with no code change.
- **`<PlayerFigure>` already has its slot**, footprint, z-order and pose states, and the
  projectile origin is anchored to it. It renders nothing until art lands.
- **Background compositing is per-zone tunable values**, so stylised replacements need a
  number change rather than a rewrite.

Sound is synthesised at runtime with Web Audio (`src/lib/audio.ts`) — no files, no
licensing, and every sound is a number you can change.

## Layout

```
src/server/engine/     pure functions — elo, selection, battle, review, progression
src/server/repo/       ALL database access (the portability seam)
src/content/           skills, creatures, elements, spells, zones, bounties, assets
src/components/        Sprite, battle VFX, HUD, spell picker
scripts/generate/      offline content pipeline
scripts/simulate*.ts   convergence and balance harnesses
content/fixtures/      45 hand-authored items + the quality reference
```

## Moving to Supabase later

Prisma needs a literal `provider`, so portability comes from constraints the schema already
follows: cuid string PKs, no `Json` columns or native enums, `DateTime` everywhere, no
`$queryRaw`, every query behind `src/server/repo/`. Migrating is: change the provider,
regenerate the initial migration, copy the data.

## Status

Playable end to end: world map, five zones, elemental combat with a Focus economy, catching,
a bestiary, team management with coverage display, evolution, daily bounties, and a parent
dashboard. 140 tests.

Not built: passage dungeons (the schema and battle UI support them; no passages generated
yet), zone questlines and bosses, gear and shops, and the generated content bank.
