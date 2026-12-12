/**
 * Changes the editor makes to a save's perks, mutations and inventory, kept apart from the page so tests can run them.
 * Each one edits the decoded save in place, as the page does, so everything it doesn't touch encodes as it was read.
 */
import { EMPTY_ITEM_ID, ITEM_SLOT_COUNT, itemSlotKey, type ItemSlot, type Perk, type SaveData } from "./save-schema.ts";

/** The save's perk list, created empty if the save has none. */
export function perkList(data: SaveData): Perk[] {
	if (!Array.isArray(data.perks)) data.perks = [];
	return data.perks;
}

export function findPerk(data: SaveData, id: string): Perk | undefined {
	return perkList(data).find((perk) => perk?.id === id);
}

/**
 * Adds a perk with the given values, as the game saves one: id, then value1 to value4. Does nothing and returns false
 * if the character already has it, since the game keeps one of each.
 */
export function addPerk(data: SaveData, id: string, values: [number, number, number, number] = [0, 0, 0, 0]): boolean {
	if (findPerk(data, id)) return false;
	perkList(data).push({ id, value1: values[0], value2: values[1], value3: values[2], value4: values[3] });
	return true;
}

/** Removes a perk. Returns whether the character had it. */
export function removePerk(data: SaveData, id: string): boolean {
	const perks = perkList(data);
	const index = perks.findIndex((perk) => perk?.id === id);
	if (index < 0) return false;
	perks.splice(index, 1);
	return true;
}

/** A mutation's tier: its perk's value1, or 0 when the character doesn't have it. */
export function mutationTier(data: SaveData, id: string): number {
	const perk = findPerk(data, id);
	return perk ? Number(perk.value1) || 0 : 0;
}

/**
 * Sets a mutation's tier, as the game's acquireMutation does: the perk with value1 = tier, added if it's missing,
 * removed at tier 0. The game rebuilds a mutation's stat buffs when it loads a save that lacks them.
 */
export function setMutationTier(data: SaveData, id: string, tier: number): void {
	if (tier <= 0) {
		removePerk(data, id);
		return;
	}
	const perk = findPerk(data, id);
	if (perk) perk.value1 = tier;
	else addPerk(data, id, [tier, 0, 0, 0]);
}

/** Inventory slot numbers (1-based) that are unlocked and empty. */
export function emptySlots(data: SaveData): number[] {
	const slots: number[] = [];
	for (let n = 1; n <= ITEM_SLOT_COUNT; n++) {
		const slot = data[itemSlotKey(n)] as ItemSlot | undefined;
		if (slot?.unlocked && (slot.id === EMPTY_ITEM_ID || !slot.id || !slot.quantity)) slots.push(n);
	}
	return slots;
}

/**
 * Puts `quantity` of an item in the first unlocked, empty inventory slot. The slot is edited in place, since it's an
 * array with named properties that has to encode as one. Returns the slot number, or 0 when no slot is free.
 */
export function addToInventory(data: SaveData, id: string, quantity: number): number {
	const [n] = emptySlots(data);
	if (!n) return 0;
	const slot = data[itemSlotKey(n)] as ItemSlot;
	slot.id = id;
	slot.quantity = quantity;
	return n;
}

/** The value at a dotted path such as "skin.base.type", or undefined when any step is missing. */
export function getPath(data: object, path: string): unknown {
	let value: any = data;
	for (const key of path.split(".")) {
		if (value === null || typeof value !== "object") return undefined;
		value = value[key];
	}
	return value;
}

/**
 * Writes `value` at each path whose place already exists: the object it goes in is there, and holds that key or a
 * value of the same kind. The game keeps many body parts twice, as an object (`facePart: {type}`) it loads, and as an
 * older top-level key (`faceType`) it writes for older builds, so both are kept in step. A path whose object is
 * missing is skipped rather than created, and a key holding something else (`arms` is an object in some saves and a
 * number in others) is left alone. Returns how many places were written.
 */
export function setPaths(data: object, paths: string[], value: unknown): number {
	let written = 0;
	for (const path of paths) {
		const keys = path.split(".");
		const last = keys.pop()!;
		const parent = keys.length ? getPath(data, keys.join(".")) : data;
		if (parent === null || typeof parent !== "object") continue;
		const current = (parent as any)[last];
		if (current !== undefined && current !== null && typeof current !== typeof value) continue;
		if (current === undefined && keys.length === 0) continue;
		(parent as any)[last] = value;
		written++;
	}
	return written;
}
