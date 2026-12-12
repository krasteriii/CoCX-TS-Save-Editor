import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { decode, decodeStorage, encode, encodeStorage, Externalized } from "../src/codec.ts";

// A level-102 character from CoCX-Xianxia 0.9a.1007, written by Flash's ByteArray.writeObject (from CoCX-TS test/saves).
const jay = new Uint8Array(readFileSync(new URL("saves/Jay.coc", import.meta.url)));

test("a .coc file the Flash game wrote reads, and writes back byte for byte", () => {
	const save = decode(jay);
	const { data } = save;
	assert.equal(Object.keys(data).length, 216);
	assert.equal(data.short, "Jay");
	assert.equal(data.level, 102);
	assert.equal(data.gems, 75061);
	assert.equal(data.flags[1024], 3);
	assert.deepEqual(encode(save), jay);
});

test("an item slot is an array whose values are named properties, and they survive a round trip", () => {
	const { data } = decode(jay);
	assert.ok(Array.isArray(data.itemSlot1));
	assert.equal(data.itemSlot41.id, "NOTHING!");
	const slot = Object.assign([], { id: "GobAle", quantity: 3, unlocked: true });
	const copy = decode(encode({ itemSlot1: slot }));
	assert.ok(Array.isArray(copy.itemSlot1));
	assert.deepEqual({ ...copy.itemSlot1 }, { id: "GobAle", quantity: 3, unlocked: true });
});

test("the localStorage value, one character per byte, reads and writes back as the .coc bytes do", () => {
	const text = Array.from(jay, (b) => String.fromCharCode(b)).join("");
	const save = decodeStorage(text);
	assert.equal(save.data.short, "Jay");
	assert.equal(encodeStorage(save), text);
	// A slot CoCX-TS stored as JSON, before it stored AMF3, still reads.
	assert.deepEqual(decodeStorage(`{"exists":true,"flags":[null,5]}`), { exists: true, flags: [null, 5] });
	assert.throws(() => decodeStorage("Ā"), RangeError);
});

test("an edited save keeps every value it didn't change, and its keys' order, with new keys last", () => {
	const save = decode(jay);
	const before = Object.keys(save.data);
	save.data.gems = 999999;
	save.data.short = "Jaÿ ☃";
	save.data.flags[5] = 1.5;
	save.data.newKey = "added";
	delete save.data.exists;
	const edited = decode(encode(save));
	assert.equal(edited.data.gems, 999999);
	assert.equal(edited.data.short, "Jaÿ ☃");
	assert.equal(edited.data.flags[5], 1.5);
	assert.deepEqual(Object.keys(edited.data), [...before.filter((k) => k !== "exists"), "newKey"]);
	const untouched = decode(jay);
	assert.deepEqual(edited.data.flags[1024], untouched.data.flags[1024]);
	assert.deepEqual(edited.data.itemSlot41, untouched.data.itemSlot41);
});

test("values a save can hold come back as they were written", () => {
	const shared = { a: 1 };
	const holes = [1, , 3];
	const value = { n: [0, -1, 0x0fffffff, 0x10000000, -0x10000001, 0.5, NaN, Infinity], s: ["", "x", "x"], u: undefined, z: null, t: true, f: false, shared, again: shared, holes, ["__proto__"]: 7 };
	const copy = decode(encode(value));
	assert.deepEqual(copy.n, value.n);
	assert.deepEqual(copy.s, value.s);
	assert.equal(copy.again, copy.shared, "a shared object stays shared");
	assert.equal(1 in copy.holes, false, "an array hole stays a hole");
	assert.equal(copy.holes[2], 3);
	assert.equal(Object.getPrototypeOf(copy), Object.prototype, "a __proto__ key is a property");
	assert.ok(Object.hasOwn(copy, "__proto__"));
	assert.ok("u" in copy && copy.u === undefined);
});

test("an enum constant, as LatexGirl stores one in the flags, reads and writes as Flash writes it", () => {
	const dog = new Uint8Array([0x0a, 0x07, 0x1b, ...new TextEncoder().encode("CockTypesEnum"), 0, 0, 0, 2]);
	const value = decode(dog);
	assert.ok(value instanceof Externalized);
	assert.equal(value.index, 2);
	assert.deepEqual(encode(value), dog);
	assert.deepEqual(encode(new Externalized("CockTypesEnum", 2)), dog);
});

test("a broken file throws rather than reading as something else", () => {
	assert.throws(() => decode(jay.subarray(0, jay.length - 1)), RangeError);
	assert.throws(() => decode(new Uint8Array([...jay, 0])), RangeError, "bytes after the value");
	assert.throws(() => decode(new Uint8Array([0x0a, 0x07, 0x07, 0x46, 0x6f, 0x6f])), TypeError, "an unknown externalizable class");
	assert.throws(() => decode(new Uint8Array([0x06, 0x00])), RangeError, "a string reference to nothing");
	assert.throws(() => encode(new Date()), TypeError);
});
