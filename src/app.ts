/**
 * The editor page: open a .coc from the game's Save to File, edit the character's stats
 * and inventory, and download the result. Everything else in the save passes through untouched: the page edits the
 * decoded object in place and encodes that same object again.
 */
import { decode, encode } from "./codec.ts";
import {
	EMPTY_ITEM_ID,
	ITEM_SLOT_COUNT,
	itemSlotKey,
	type ItemSlot,
	type SaveData,
	type SaveFile,
	STAT_STORE_KEYS,
	type StoredStat,
} from "./save-schema.ts";
import { renderAppearance } from "./appearance.ts";
import { ITEMS_BY_ID, renderItemBrowser, renderMutations, renderPerks } from "./sections.ts";

/** The file that's open. */
interface Opened {
	fileName: string;
	root: SaveFile;
}

/**
 * Fields the game reads back from the top level of `data` when it loads. str, tou, spe, int, wis and lib aren't among
 * them: those load from `data.stats`, so they're edited there (STORED_STATS below).
 */
const FIELDS: { group: string; fields: { key: string; label: string; type: "number" | "text" }[] }[] = [
	{
		group: "Character",
		fields: [
			{ key: "short", label: "Name", type: "text" },
			{ key: "level", label: "Level", type: "number" },
			{ key: "XP", label: "XP", type: "number" },
			{ key: "gems", label: "Gems", type: "number" },
			{ key: "statPoints", label: "Stat points", type: "number" },
			{ key: "perkPoints", label: "Perk points", type: "number" },
			{ key: "superPerkPoints", label: "Super perk points", type: "number" },
			{ key: "ascensionPerkPoints", label: "Ascension perk points", type: "number" },
			{ key: "days", label: "Day", type: "number" },
			{ key: "hours", label: "Hour", type: "number" },
		],
	},
	{
		group: "Resources",
		fields: [
			{ key: "HP", label: "HP", type: "number" },
			{ key: "lust", label: "Lust", type: "number" },
			{ key: "fatigue", label: "Fatigue", type: "number" },
			{ key: "mana", label: "Mana", type: "number" },
			{ key: "soulforce", label: "Soulforce", type: "number" },
			{ key: "wrath", label: "Wrath", type: "number" },
			{ key: "hunger", label: "Hunger", type: "number" },
			{ key: "cor", label: "Corruption", type: "number" },
		],
	},
];

/** The stats the game loads from `data.stats`, each with a core and a trained value. */
const STORED_STATS: Record<StoredStat, string> = {
	str: "Strength",
	tou: "Toughness",
	spe: "Speed",
	inte: "Intelligence",
	wis: "Wisdom",
	lib: "Libido",
};

let opened: Opened | null = null;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function editedData(): SaveData {
	if (!opened) throw new Error("No save is open");
	return opened.root.data;
}

async function openFile(file: File): Promise<void> {
	const bytes = new Uint8Array(await file.arrayBuffer());
	// AMF3 starts with its object marker, 0x0A. A "{" is a cocx-saves.json from the console snippet earlier versions had.
	if (bytes[0] === 0x7b) throw new Error("This is a backup from the console snippet, which the editor no longer opens. Load the save in the game and use Save to File.");
	const root = decode(bytes) as SaveFile;
	if (!root || typeof root.data !== "object") throw new Error("This file doesn't hold a save.");
	opened = { fileName: file.name, root };
	render();
}

/** A labelled input bound to `get`/`set`. A number field ignores what doesn't parse, so a typo can't store NaN. */
function input(label: string, type: "number" | "text", get: () => unknown, set: (value: string | number) => void): HTMLLabelElement {
	const wrapper = document.createElement("label");
	const box = document.createElement("input");
	box.type = type;
	if (type === "number") box.step = "any";
	box.value = String(get() ?? "");
	box.addEventListener("change", () => {
		if (type === "text") return set(box.value);
		const value = Number(box.value);
		if (box.value.trim() === "" || !Number.isFinite(value)) box.value = String(get() ?? "");
		else set(value);
	});
	wrapper.append(label, box);
	return wrapper;
}

function renderStats(data: SaveData): HTMLElement {
	const section = document.createElement("section");
	for (const { group, fields } of FIELDS) {
		const fieldset = document.createElement("fieldset");
		fieldset.append(Object.assign(document.createElement("legend"), { textContent: group }));
		for (const { key, label, type } of fields) {
			// Fields the save doesn't have are left out rather than added.
			if (!(key in data)) continue;
			fieldset.append(input(label, type, () => data[key], (value) => (data[key] = value)));
		}
		section.append(fieldset);
	}

	const fieldset = document.createElement("fieldset");
	fieldset.append(Object.assign(document.createElement("legend"), { textContent: "Primary stats (core / trained)" }));
	for (const [name, label] of Object.entries(STORED_STATS) as [StoredStat, string][]) {
		// A save from before the stat store has no data.stats; the game then rebuilds the stats itself.
		const stat = data.stats?.[STAT_STORE_KEYS[name]];
		if (!stat?.core || !stat?.train) continue;
		const row = document.createElement("div");
		row.className = "pair";
		row.append(
			input(`${label} core`, "number", () => stat.core.value, (value) => (stat.core.value = value as number)),
			input("trained", "number", () => stat.train.value, (value) => (stat.train.value = value as number)),
		);
		fieldset.append(row);
	}
	if (fieldset.childElementCount > 1) section.append(fieldset);
	return section;
}

function renderInventory(data: SaveData): HTMLElement {
	const table = document.createElement("table");
	table.innerHTML = "<thead><tr><th>#</th><th>Item id</th><th>Item</th><th>Quantity</th><th>Unlocked</th><th></th></tr></thead>";
	const body = table.createTBody();
	for (let n = 1; n <= ITEM_SLOT_COUNT; n++) {
		const slot = data[itemSlotKey(n)] as ItemSlot | undefined;
		if (!slot) continue;
		const row = body.insertRow();
		row.insertCell().textContent = String(n);

		// The slot is an Array with named properties; it's edited in place so it encodes as it did.
		const id = Object.assign(document.createElement("input"), { value: slot.id });
		id.setAttribute("list", "item-ids");
		const quantity = Object.assign(document.createElement("input"), { type: "number", min: "0", value: String(slot.quantity) });
		const unlocked = Object.assign(document.createElement("input"), { type: "checkbox", checked: !!slot.unlocked });
		const clear = Object.assign(document.createElement("button"), { type: "button", textContent: "Empty" });
		const name = document.createElement("span");
		const describe = () => {
			const item = ITEMS_BY_ID.get(slot.id);
			name.textContent = slot.id === EMPTY_ITEM_ID ? "" : item ? item.name : "Unknown id";
			name.title = item?.desc ?? "";
			name.className = item?.risky ? "warning" : "";
		};
		describe();
		id.addEventListener("change", () => {
			// Ids keep their spaces: some, like "P.Pipe ", end with one.
			slot.id = id.value.trim() ? id.value : EMPTY_ITEM_ID;
			id.value = slot.id;
			describe();
		});
		quantity.addEventListener("change", () => {
			const value = Math.trunc(Number(quantity.value));
			if (Number.isFinite(value) && value >= 0) slot.quantity = value;
			quantity.value = String(slot.quantity);
		});
		unlocked.addEventListener("change", () => (slot.unlocked = unlocked.checked));
		clear.addEventListener("click", () => {
			slot.id = id.value = EMPTY_ITEM_ID;
			slot.quantity = 0;
			quantity.value = "0";
			describe();
		});
		for (const control of [id, name, quantity, unlocked, clear]) row.insertCell().append(control);
	}
	return table;
}

/** Offers every item id the game has (except those tied to the story) and every id the save already uses. */
function renderItemIds(data: SaveData): HTMLDataListElement {
	const ids = new Set<string>();
	for (const item of ITEMS_BY_ID.values()) if (!item.risky) ids.add(item.id);
	for (let n = 1; n <= ITEM_SLOT_COUNT; n++) {
		const id = (data[itemSlotKey(n)] as ItemSlot | undefined)?.id;
		if (id) ids.add(id);
	}
	for (const store of ["itemStorage", "gearStorage", "pearlStorage"]) {
		const slots = (data as Record<string, any>)[store];
		if (Array.isArray(slots)) for (const slot of slots) if (typeof slot?.id === "string") ids.add(slot.id);
	}
	const list = Object.assign(document.createElement("datalist"), { id: "item-ids" });
	list.append(...[...ids].sort().map((id) => new Option(ITEMS_BY_ID.get(id)?.name ?? "", id)));
	return list;
}

function render(): void {
	const editor = $("editor");
	if (!opened) {
		editor.hidden = true;
		return;
	}
	const data = editedData();
	editor.hidden = false;
	$("file-name").textContent = opened.fileName;
	$("stats").replaceChildren(renderStats(data));
	$("appearance").replaceChildren(renderAppearance(data));
	$("perks").replaceChildren(renderPerks(data));
	$("mutations").replaceChildren(renderMutations(data));
	const redrawInventory = () => $("inventory").replaceChildren(renderInventory(data), renderItemIds(data));
	redrawInventory();
	// Adding an item redraws only the inventory table, so the browser keeps its search.
	$("item-browser").replaceChildren(renderItemBrowser(data, redrawInventory));
}

function download(bytes: BlobPart, name: string, type: string): void {
	const url = URL.createObjectURL(new Blob([bytes], { type }));
	const link = Object.assign(document.createElement("a"), { href: url, download: name });
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadCoc(): void {
	if (!opened) return;
	const base = opened.fileName.replace(/\.coc$/i, "");
	download(encode(opened.root) as Uint8Array<ArrayBuffer>, `${base}.coc`, "application/octet-stream");
}

function showError(error: unknown): void {
	$("error").textContent = error instanceof Error ? error.message : String(error);
}

// index.html shows a "the script didn't load" message here until the script runs.
showError("");

$<HTMLInputElement>("file").addEventListener("change", async (event) => {
	const file = (event.target as HTMLInputElement).files?.[0];
	if (!file) return;
	showError("");
	try {
		await openFile(file);
	}
	catch (error) {
		opened = null;
		render();
		showError(error);
	}
});
$("download-coc").addEventListener("click", () => {
	try {
		downloadCoc();
	}
	catch (error) {
		showError(error);
	}
});
