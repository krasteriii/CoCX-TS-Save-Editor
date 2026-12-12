# CoCX-TS Save Editor

A save editor for [CoCX-TS](https://github.com/krasteriii/CoCX-TS), the TypeScript port of CoCX.

## Editor page

`index.html` with `src/app.ts`: open a `.coc` from the game's **Save to File** (older builds of the game saved with no
extension, and the editor opens those too: it reads the file's contents, not its name), edit the character's numbers, core
stats and inventory, and download a `.coc` to load with **Load File**. Build it with `npm run build`, which bundles
`src/` into `dist/app.js`, then open `index.html`, by double-clicking it or from a server (for example `npx serve .`).
Until it's built, the page says so.

The game keeps its slots in its own page's `localStorage`, which the editor can't read from another address. The page
has two console snippets to paste into the game's tab: one exports every slot to `cocx-saves.json`, which the editor
also opens and saves, and one imports that file back.

Beyond the numbers, the page edits:

- **Perks and super perks**: the character's perks with their four values, and a search to add any perk the game has,
  filtered by kind (level-up perks, super perks, story and race perks). Added perks skip their requirements.
- **Mutations**: each organ slot with its mutations and a tier for each (a mutation is a perk whose `value1` is its tier).
  The game rebuilds a mutation's stat bonuses when it loads the save.
- **Items**: a browser of every item the game has, by category (melee weapons, armor and clothing, consumables...) and
  type (dagger, mace/hammer, clothing, heavy armor...), with a search, that puts an item in the first empty unlocked
  slot. Items tied to an NPC or a story event (for example Valeria's goo armor, the Aether twins, Marble's milk) are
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
it by hand. Like `test/saves/Jay.coc`, the names and descriptions in the file are the game's content (see CoCX-TS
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
