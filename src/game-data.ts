/**
 * What the editor knows about the game's perks, mutations and items, read from the game by
 * scripts/extract-game-data.ts into game-data.json. Rerun that script when the game changes.
 */
import json from "./game-data.json" with { type: "json" };

export interface GamePerk {
	/** The id saves store in `perks[].id`. */
	id: string;
	name: string;
	desc: string;
	/**
	 * "tree": offered on level-up once its requirements are met. "super": bought with super perk points.
	 * "other": given by the story, a race, a history or an item, never chosen from a menu.
	 */
	group: "tree" | "super" | "other";
	/** Requirements as the level-up menu lists them. */
	reqs: string[];
}

/** A mutation: a perk whose `value1` is its tier, 1 to maxTier. */
export interface GameMutation {
	/** The perk id, e.g. "Equine Muscle IM". */
	id: string;
	/** Its name without the tier suffix. */
	name: string;
	/** The body slot it takes, e.g. "Muscles". */
	slot: string;
	maxTier: number;
	/** What each tier gives, tier 1 first. Empty where the description needs a running game. */
	tiers: string[];
}

export interface GameItem {
	/** The id saves store in an item slot. */
	id: string;
	name: string;
	short: string;
	/** The game's category: weapon, weaponranged, armor, undergarment, consumable, useable... */
	category: string;
	/** The type line of its tooltip: "Dagger", "Clothing", "Armor (Heavy)"... Empty for most consumables. */
	type: string;
	value: number;
	desc: string;
	/** Set when the item is tied to an NPC or the story, and why: the editor hides it unless asked. */
	risky?: string;
	legendary?: boolean;
	/** For a transformative item, the races it turns the character into, most first. */
	races?: string[];
}

/** One type of a body part (or a hair style, a skin coverage...): the number saves store, and its name. */
export interface GameType {
	value: number;
	name: string;
}

export interface GameData {
	/** The game version the data was read from. */
	source: string;
	perks: GamePerk[];
	mutations: GameMutation[];
	items: GameItem[];
	/** Body part types by part: face, eyes, arms, lowerBody, tail, skin, materials, cock, vagina... */
	appearance: Record<string, GameType[]>;
}

export const GAME_DATA = json as GameData;

/** Item categories in the order the browser shows them, with their labels. */
export const ITEM_CATEGORIES: Record<string, string> = {
	weapon: "Melee weapons",
	weaponranged: "Ranged weapons",
	flyingsword: "Flying swords",
	shield: "Shields",
	armor: "Armor and clothing",
	undergarment: "Undergarments",
	headjewelry: "Head accessories",
	necklace: "Necklaces",
	jewelry: "Rings",
	miscjewelry: "Misc accessories",
	vehicle: "Vehicles",
	consumable: "Consumables",
	useable: "Materials and useables",
	other: "Other",
};
