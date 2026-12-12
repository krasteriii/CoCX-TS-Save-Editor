# CoCX-TS Save Editor

A save editor for [CoCX-TS](https://github.com/krasteriii/CoCX-TS), the TypeScript port of CoCX.

## Editor page

`index.html` with `src/app.ts`: open a `.coc` from the game's **Save to File** (older builds of the game saved with no
extension, and the editor opens those too: it reads the file's contents, not its name), edit the character's numbers, core
stats and inventory, and download a `.coc` to load with **Load File**. Build it with `npm run build`, which bundles
`src/` into `dist/app.js`, then open `index.html`, by double-clicking it or from a server (for example `npx serve .`).
Until it's built, the page says so.

Beyond the numbers, the page edits:

- **Appearance**: height, femininity, tone, thickness, hips, butt, hair and beard length, leg, horn and tail counts; the
  type of each body part (hair, face, eyes, ears, tongue, horns, antennae, gills, arms, claws, lower body, rear body,
  tail, wings, skin and its covering), with the game's own names for each type; the colors of each body material; and
  the existing breasts, cocks and vaginas. A body part the game keeps twice (`facePart.type` and the older `faceType`)
  is written to both. It sets types only: no transformation runs.
- **Perks and super perks**: the character's perks with their four values, and a search to add any perk the game has,
  filtered by kind (level-up perks, super perks, story and race perks). Added perks skip their requirements.
- **Mutations**: each organ slot with its mutations and a tier for each (a mutation is a perk whose `value1` is its tier).
  The game rebuilds a mutation's stat bonuses when it loads the save.
- **Items**: a browser of every item the game has, by category (melee weapons, armor and clothing, consumables...) and
  type (dagger, mace/hammer, clothing, heavy armor...), with a search, that puts an item in the first empty unlocked
  slot. Consumables can be filtered by the race they turn the character into (Dog: the canine peppers; Cat: whisker
  fruit...). Items tied to an NPC or a story event (for example Valeria's goo armor, the Aether twins, Marble's milk) are
  hidden unless you ask for them, with a warning: using or equipping one runs that NPC's scenes or changes the story's
  flags, so on a character who hasn't got there it will probably break the save.

Core stats are edited in `data.stats`: the game loads str, tou, spe, int, wis and lib from there and ignores the
top-level copies.

## Save file codec

`src/codec.ts` reads and writes saves in AMF3, the format Flash's `ByteArray.writeObject` writes and CoCX-TS keeps:

- `decode(bytes)` / `encode(value)`: a `.coc` file.
- `decodeStorage(text)` / `encodeStorage(value)`: a save slot as CoCX-TS keeps it in the browser's `localStorage`, one
  character per byte.

What `decode` reads, `encode` writes back byte for byte, including the order Flash wrote each object's keys in, class
names, and arrays with named properties (each `itemSlotN`). See the comment at the top of the file for the details.

## Game data

`src/game-data.json` holds the perks, mutations and items the page offers, read from the game itself by
`scripts/extract-game-data.ts`. Rerun it when the game changes:

```sh
node scripts/extract-game-data.ts <CoCX-TS checkout> <upstream CoCX checkout>
```

It converts upstream with CoCX-TS's converter, starts the converted game in Node up to its main menu and reads its perk
and item libraries. Super perks are the ones PlayerInfo's super perk menu creates. An item is marked as tied to the story
when its own code calls an NPC's or a place's scenes outright, or writes a story flag (`flags[kFLAGS...] = ...`); the
lists at the top of `riskOf` leave out hooks every transformation touches, and `ALWAYS_RISKY` and `NEVER_RISKY` correct
it by hand. A consumable's races are found by trying it: it's used 20 times on fresh human characters, and the races
whose score rose the most are kept (see the comment above `USES`). Items that need another race first, like Unicorn,
get none. Like `test/saves/Jay.coc`, the names and descriptions in the file are the game's content (see CoCX-TS
`NOTICE`), not covered by this repository's code license.

## Development

Needs Node 22.18 or later, which runs the `.ts` files directly.

```sh
npm install
npm test
npm run typecheck
npm run build
```

`test/saves/Jay.coc` is a save the Flash game wrote, copied from CoCX-TS `test/saves/`. It isn't covered by this
repository's code license: its game data belongs to the Corruption of Champions / CoCX authors (see CoCX-TS `NOTICE`).
