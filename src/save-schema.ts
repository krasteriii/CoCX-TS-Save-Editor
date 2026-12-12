/**
 * Types for a decoded CoCX save (.coc file or SharedObject), as Flash's
 * ByteArray.writeObject wrote it in AMF3.
 *
 * Based on decoding CoCX-TS test/saves/Jay.coc (CoCX-Xianxia 0.9a.1007, level 102)
 * with CoCX-TS's own ByteArray.readObject. That save has 216 keys under `data`.
 * The fields an editor needs are typed here; every other key is kept as-is
 * through the index signature, so a decode/edit/encode round trip loses nothing.
 */

/**
 * Flash wrote some records as an Array with named properties instead of an
 * Object (an item slot, a key item, a breast row...). AMF3 keeps both the
 * (empty) dense part and the named part, and the decoder hands back a real
 * JavaScript array carrying those properties. Keep it an array when writing
 * it back, or the encoded save will not match what Flash wrote.
 */
export type AmfArray<Props, Item = unknown> = Item[] & Props;

/** One inventory or storage slot. Decoded as an AmfArray. */
export interface ItemSlotProps {
	/** Item id, e.g. "ELCryst". An empty slot is "NOTHING!". */
	id: string;
	quantity: number;
	/** Whether the slot is unlocked. Slots past the unlocked count are false. */
	unlocked: boolean;
}
export type ItemSlot = AmfArray<ItemSlotProps>;

/** A storage chest slot. Unused gear and pearl storage slots carry `id: null`. */
export type StorageSlot = AmfArray<Omit<ItemSlotProps, "id"> & { id: string | null }>;

/** The id an empty item slot holds. */
export const EMPTY_ITEM_ID = "NOTHING!";

/** A perk. Decoded as a plain Object. */
export interface Perk {
	/** Perk name, e.g. "Acclimation". */
	id: string;
	value1: number;
	value2: number;
	value3: number;
	value4: number;
}

/** A status effect. Decoded as a plain Object. */
export interface StatusAffect {
	/** Status name, e.g. "Knows Lightning Bolt". */
	statusAffectName: string;
	value1: number;
	value2: number;
	value3: number;
	value4: number;
}

/** A key item. Decoded as an AmfArray. */
export interface KeyItemProps {
	/** Key item name, e.g. "Air Sylph Core". */
	keyName: string;
	value1: number;
	value2: number;
	value3: number;
	value4: number;
}
export type KeyItem = AmfArray<KeyItemProps>;

/** The eight core stats, in the order the game shows them. */
export const PRIMARY_STATS = ["str", "tou", "spe", "inte", "wis", "lib", "sens", "cor"] as const;
export type PrimaryStat = (typeof PRIMARY_STATS)[number];

/** Number of inventory slots a save holds: itemSlot1 .. itemSlot50. */
export const ITEM_SLOT_COUNT = 50;
/** Slot numbers 1..50, written out so every slot is a known, required key. */
export type ItemSlotNumber =
	1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10
	| 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20
	| 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30
	| 31 | 32 | 33 | 34 | 35 | 36 | 37 | 38 | 39 | 40
	| 41 | 42 | 43 | 44 | 45 | 46 | 47 | 48 | 49 | 50;
export type ItemSlotKey = `itemSlot${ItemSlotNumber}`;
/** Key of inventory slot n, counted from 1. The caller keeps n within 1..ITEM_SLOT_COUNT. */
export const itemSlotKey = (n: number): ItemSlotKey => `itemSlot${n}` as ItemSlotKey;

/**
 * Equipment slots. Each holds an item id string; an empty slot holds that
 * slot's own placeholder id (examples from Jay.coc in the comments).
 */
export const EQUIPMENT_SLOTS = [
	"weaponId", // "Fists  " (empty, with two trailing spaces)
	"weaponOffId", // "Fists  "
	"weaponRangeId", // "WardBow"
	"weaponFlyingSwordsId", // "W.HalfM"
	"armorId", // "nothing"
	"upperGarmentId", // "EW.Cors"
	"lowerGarmentId", // "nounder"
	"shieldId", // "noshild"
	"headJewelryId", // "noheadjewel"
	"necklaceId", // "noneckjewel"
	"jewelryId", // "SpirRng"
	"jewelryId2",
	"jewelryId3",
	"jewelryId4",
	"miscJewelryId", // "MinPBag"
	"miscJewelryId2", // "Snowboa"
	"vehiclesId", // "novehicle"
] as const;
export type EquipmentSlot = (typeof EQUIPMENT_SLOTS)[number];

type PrimaryStats = { [K in PrimaryStat]: number };
type EquipmentIds = { [K in EquipmentSlot]: string };
type ItemSlots = { [K in ItemSlotKey]: ItemSlot };

/** The `data` object of a save: the character and the world. */
export interface SaveData extends PrimaryStats, EquipmentIds, ItemSlots {
	/** True for a used slot. */
	exists: boolean;
	/** Game version that wrote the save, e.g. "1.0.2_mod_Xianxia_v0.9a.1007 (<b></b>)". */
	version: string;
	/** Character name. */
	short: string;
	notes: string;

	HP: number;
	lust: number;
	fatigue: number;
	mana: number;
	soulforce: number;
	wrath: number;
	hunger: number;

	level: number;
	XP: number;
	gems: number;

	statPoints: number;
	perkPoints: number;
	superPerkPoints: number;
	ascensionPerkPoints: number;

	days: number;
	hours: number;
	minutes: number;

	perks: Perk[];
	statusAffects: StatusAffect[];
	keyItems: KeyItem[];

	itemStorage: StorageSlot[];
	gearStorage: StorageSlot[];
	pearlStorage: StorageSlot[];

	/**
	 * Kept raw: a sparse array indexed by flag number (Jay.coc sets flag 1024 to 3).
	 * Unset flags are holes or undefined.
	 */
	flags: unknown[];
	/** Kept raw: per-scene save state, keyed by scene name (e.g. "CombatUI"). */
	ss: Record<string, unknown>;

	/** Every other key the game wrote, kept untouched. */
	[key: string]: unknown;
}

/** The root object of a .coc file or SharedObject: `{ data: SaveData }`. */
export interface SaveFile {
	data: SaveData;
	[key: string]: unknown;
}
