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

Core stats are edited in `data.stats`: the game loads str, tou, spe, int, wis and lib from there and ignores the
top-level copies.

## Save file codec

`src/codec.ts` reads and writes saves in AMF3, the format Flash's `ByteArray.writeObject` writes and CoCX-TS keeps:

- `decode(bytes)` / `encode(value)`: a `.coc` file.
- `decodeStorage(text)` / `encodeStorage(value)`: a save slot as CoCX-TS keeps it in the browser's `localStorage`, one
  character per byte.

What `decode` reads, `encode` writes back byte for byte, including the order Flash wrote each object's keys in, class
names, and arrays with named properties (each `itemSlotN`). See the comment at the top of the file for the details.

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
