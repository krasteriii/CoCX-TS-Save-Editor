import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { decode, encode } from "../src/codec.ts";
import { addPerk, addToInventory, emptySlots, findPerk, mutationTier, removePerk, setMutationTier } from "../src/edits.ts";
import { GAME_DATA } from "../src/game-data.ts";
import type { SaveFile } from "../src/save-schema.ts";

const jay = () => decode(new Uint8Array(readFileSync(new URL("saves/Jay.coc", import.meta.url)))) as SaveFile;

test("a perk is added once, as the game saves one, and survives a round trip", () => {
	const save = jay();
	assert.equal(findPerk(save.data, "Affinity (Gnome)"), undefined);
	assert.ok(addPerk(save.data, "Affinity (Gnome)"));
	assert.ok(!addPerk(save.data, "Affinity (Gnome)"), "the game keeps one of each perk");
	const copy = decode(encode(save)) as SaveFile;
	assert.deepEqual({ ...findPerk(copy.data, "Affinity (Gnome)") }, { id: "Affinity (Gnome)", value1: 0, value2: 0, value3: 0, value4: 0 });
	assert.ok(removePerk(copy.data, "Affinity (Gnome)"));
	assert.equal(findPerk(copy.data, "Affinity (Gnome)"), undefined);
});

test("a mutation's tier is its perk's value1, and tier 0 removes it", () => {
	const { data } = jay();
	assert.equal(mutationTier(data, "Equine Muscle IM"), 0);
	setMutationTier(data, "Equine Muscle IM", 2);
	assert.equal(findPerk(data, "Equine Muscle IM")?.value1, 2);
	setMutationTier(data, "Equine Muscle IM", 4);
	assert.equal(mutationTier(data, "Equine Muscle IM"), 4);
	setMutationTier(data, "Equine Muscle IM", 0);
	assert.equal(findPerk(data, "Equine Muscle IM"), undefined);
});

test("an item goes into the first unlocked empty slot, which stays an array", () => {
	const { data } = jay();
	const free = emptySlots(data);
	assert.ok(free.length > 0);
	const n = addToInventory(data, "P.Pipe ", 1);
	assert.equal(n, free[0]);
	const slot = data[`itemSlot${n}` as "itemSlot1"];
	assert.ok(Array.isArray(slot));
	assert.equal(slot.id, "P.Pipe ");
	while (emptySlots(data).length) addToInventory(data, "GobAle", 1);
	assert.equal(addToInventory(data, "GobAle", 1), 0, "no slot left");
});

test("the game data lists perks, super perks, mutations and items, with story items marked", () => {
	assert.ok(GAME_DATA.perks.some((perk) => perk.group === "super" && perk.name === "Survival Training"));
	assert.ok(GAME_DATA.mutations.some((mutation) => mutation.id === "Equine Muscle IM" && mutation.maxTier === 4));
	assert.ok(GAME_DATA.items.some((item) => item.category === "weapon" && item.type === "Dagger"));
	assert.ok(GAME_DATA.items.find((item) => item.id === "GooArmr")?.risky, "Valeria is an NPC");
	assert.ok(!GAME_DATA.items.find((item) => item.id === "P.Pipe ")?.risky);
	assert.deepEqual(GAME_DATA.items.find((item) => item.id === "CanineP")?.races, ["Dog"], "a canine pepper turns you into a dog");
	assert.ok(GAME_DATA.items.find((item) => item.id === "Reptlum")?.races?.includes("Lizard"));
});

test("a body part's type is written to its object and to its older top-level key, and nowhere it doesn't exist", async () => {
	const { getPath, setPaths } = await import("../src/edits.ts");
	const { data } = jay();
	assert.equal(setPaths(data, ["facePart.type", "faceType"], 6), 2);
	assert.equal(getPath(data, "facePart.type"), 6);
	assert.equal(data.faceType, 6);
	// Jay keeps arms as an object, so a path that expects the number there is left alone.
	assert.equal(setPaths(data, ["arms.type", "arms", "armType"], 5), 2);
	assert.deepEqual({ ...(data.arms as object) }, { type: 5 });
	assert.equal(setPaths(data, ["noSuchPart.type", "noSuchKey"], 1), 0);
	assert.ok(!("noSuchKey" in data));
	const copy = decode(encode({ data })) as SaveFile;
	assert.equal(getPath(copy.data, "facePart.type"), 6);
});
