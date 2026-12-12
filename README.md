# CoCX-TS Save Editor

A save editor for [CoCX-TS](https://github.com/krasteriii/CoCX-TS), the TypeScript port of CoCX.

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
```

`test/saves/Jay.coc` is a save the Flash game wrote, copied from CoCX-TS `test/saves/`. It isn't covered by this
repository's code license: its game data belongs to the Corruption of Champions / CoCX authors (see CoCX-TS `NOTICE`).
