/**
 * The page's appearance section: body measures, each body part's type, colors, and the character's existing breasts,
 * cocks and vaginas. Body part types come from the game (game-data.json's `appearance`), and every value is written
 * where the game loads it and where it keeps an older copy (see setPaths).
 */
import { getPath, setPaths } from "./edits.ts";
import { GAME_DATA, type GameType } from "./game-data.ts";
import type { SaveData } from "./save-schema.ts";

const TYPES = GAME_DATA.appearance;

/** A body part picked from a list. `paths` are where the save keeps it, the one the game loads first. */
interface PartField {
	label: string;
	list: string;
	paths: string[];
	/** Text the game derives from the type, cleared so it describes the new type instead of the old one. */
	clear?: string[];
}

const PARTS: PartField[] = [
	{ label: "Hair", list: "hair", paths: ["hairType"] },
	{ label: "Hair style", list: "hairStyle", paths: ["hairStyle"] },
	{ label: "Beard style", list: "beard", paths: ["beardStyle"] },
	{ label: "Face", list: "face", paths: ["facePart.type", "faceType"] },
	{ label: "Eyes", list: "eyes", paths: ["eyeType"] },
	{ label: "Ears", list: "ears", paths: ["earType"] },
	{ label: "Tongue", list: "tongue", paths: ["tongueType"] },
	{ label: "Horns", list: "horns", paths: ["hornType"] },
	{ label: "Antennae", list: "antennae", paths: ["antennae"] },
	{ label: "Gills", list: "gills", paths: ["gillType"] },
	{ label: "Arms", list: "arms", paths: ["arms.type", "arms", "armType"] },
	{ label: "Claws", list: "claws", paths: ["clawsPart.type", "clawType"] },
	{ label: "Lower body", list: "lowerBody", paths: ["lowerBodyPart.type", "lowerBody"] },
	{ label: "Rear body", list: "rearBody", paths: ["rearBody"] },
	{ label: "Tail", list: "tail", paths: ["tail.type", "tailType"] },
	// The game loads `wings` first and then sets the type again from wingType.
	{ label: "Wings", list: "wings", paths: ["wingType", "wings.type"] },
	{ label: "Skin", list: "skin", paths: ["skin.base.type"], clear: ["skin.base.desc", "skin.base.adj"] },
	{ label: "Skin covering (fur, scales...)", list: "skin", paths: ["skin.coat.type"], clear: ["skin.coat.desc", "skin.coat.adj"] },
	{ label: "How much the covering covers", list: "skinCoverage", paths: ["skin.coverage"] },
];

interface NumberField {
	label: string;
	paths: string[];
	min?: number;
}

const MEASURES: NumberField[] = [
	{ label: "Femininity (0–100)", paths: ["femininity"], min: 0 },
	{ label: "Height (inches)", paths: ["tallness"], min: 1 },
	{ label: "Muscle tone (0–100)", paths: ["tone"], min: 0 },
	{ label: "Thickness (0–100)", paths: ["thickness"], min: 0 },
	{ label: "Hips", paths: ["hipRating"], min: 0 },
	{ label: "Butt", paths: ["buttRating"], min: 0 },
	{ label: "Hair length (inches)", paths: ["hairLength"], min: 0 },
	{ label: "Beard length (inches)", paths: ["beardLength"], min: 0 },
	{ label: "Horn count / length", paths: ["horns"], min: 0 },
	{ label: "Leg count", paths: ["lowerBodyPart.legCount", "legCount"], min: 0 },
	{ label: "Tail count", paths: ["tail.count"], min: 0 },
	{ label: "Balls", paths: ["balls"], min: 0 },
	{ label: "Ball size (inches)", paths: ["ballSize"], min: 0 },
];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
	const element = Object.assign(document.createElement(tag), props);
	element.append(...children);
	return element;
}

/** A select of a body part's types, keeping a value this game version doesn't list. */
function typeSelect(types: GameType[], value: number, onChange: (value: number) => void): HTMLSelectElement {
	const select = el("select");
	select.append(...types.map((type) => new Option(type.name, String(type.value))));
	if (!types.some((type) => type.value === value)) select.append(new Option(`unknown (${value})`, String(value)));
	select.value = String(value);
	select.addEventListener("change", () => onChange(Number(select.value)));
	return select;
}

function numberInput(value: number, min: number | undefined, onChange: (value: number) => void): HTMLInputElement {
	const box = el("input", { type: "number", step: "any", value: String(value) });
	if (min !== undefined) box.min = String(min);
	box.addEventListener("change", () => {
		const number = Number(box.value);
		if (box.value.trim() === "" || !Number.isFinite(number) || (min !== undefined && number < min)) box.value = String(value);
		else onChange((value = number));
	});
	return box;
}

function textInput(value: string, onChange: (value: string) => void): HTMLInputElement {
	const box = el("input", { value });
	box.addEventListener("change", () => onChange(box.value));
	return box;
}

/** The first path the save has, which is the one the game loads. */
const firstValue = (data: SaveData, paths: string[]) => paths.map((path) => getPath(data, path)).find((value) => typeof value === "number") as number | undefined;

/**
 * The skin's own `type` and the older skinType key say which layer shows: the covering's type once it covers anything,
 * the skin's otherwise. Kept in step after either changes.
 */
function syncSkinType(data: SaveData): void {
	const coverage = Number(getPath(data, "skin.coverage")) || 0;
	const shown = getPath(data, coverage > 0 ? "skin.coat.type" : "skin.base.type");
	if (typeof shown === "number") setPaths(data, ["skin.type", "skinType"], shown);
}

export function renderAppearance(data: SaveData): HTMLElement {
	const section = el("div");

	const measures = el("fieldset", {}, el("legend", {}, "Body"));
	for (const field of MEASURES) {
		const value = firstValue(data, field.paths);
		if (value === undefined) continue;
		measures.append(el("label", {}, field.label, numberInput(value, field.min, (number) => setPaths(data, field.paths, number))));
	}

	const parts = el("fieldset", {}, el("legend", {}, "Body parts"));
	for (const part of PARTS) {
		const value = firstValue(data, part.paths);
		const types = TYPES[part.list];
		if (value === undefined || !types) continue;
		parts.append(el("label", {}, part.label, typeSelect(types, value, (type) => {
			setPaths(data, part.paths, type);
			if (part.clear) setPaths(data, part.clear, "");
			if (part.paths[0].startsWith("skin.")) syncSkinType(data);
		})));
	}

	const colors = el("fieldset", {}, el("legend", {}, "Colors"));
	if (typeof data.eyeColor === "string") colors.append(el("label", {}, "Eyes", textInput(data.eyeColor, (text) => (data.eyeColor = text))));
	// Each material (skin, hair, fur, scales...) has a main and a secondary color.
	const materials = Array.isArray(data.bodyMaterials) ? (data.bodyMaterials as any[]) : [];
	for (const material of materials) {
		if (!material || typeof material !== "object") continue;
		const name = TYPES.materials?.find((type) => type.value === material.type)?.name ?? `material ${material.type}`;
		for (const key of ["color1", "color2"] as const) {
			if (typeof material[key] !== "string") continue;
			colors.append(el("label", {}, `${name[0].toUpperCase()}${name.slice(1)}${key === "color2" ? " (secondary)" : ""}`, textInput(material[key], (text) => (material[key] = text))));
		}
	}

	const sex = el("fieldset", {}, el("legend", {}, "Breasts, cocks and vaginas"));
	const rows = <T>(key: string): T[] => (Array.isArray(data[key]) ? (data[key] as T[]) : []);
	rows<any>("breastRows").forEach((row, i) => {
		if (typeof row?.breastRating === "number") sex.append(el("label", {}, `Breast row ${i + 1}: cup size`, numberInput(row.breastRating, 0, (n) => (row.breastRating = n))));
	});
	rows<any>("cocks").forEach((cock, i) => {
		if (typeof cock?.cockType === "number" && TYPES.cock) sex.append(el("label", {}, `Cock ${i + 1}: type`, typeSelect(TYPES.cock, cock.cockType, (type) => (cock.cockType = type))));
		if (typeof cock?.cockLength === "number") sex.append(el("label", {}, `Cock ${i + 1}: length (inches)`, numberInput(cock.cockLength, 0, (n) => (cock.cockLength = n))));
		if (typeof cock?.cockThickness === "number") sex.append(el("label", {}, `Cock ${i + 1}: thickness (inches)`, numberInput(cock.cockThickness, 0, (n) => (cock.cockThickness = n))));
	});
	rows<any>("vaginas").forEach((vagina, i) => {
		if (typeof vagina?.type === "number" && TYPES.vagina) sex.append(el("label", {}, `Vagina ${i + 1}: type`, typeSelect(TYPES.vagina, vagina.type, (type) => (vagina.type = type))));
		if (typeof vagina?.vaginalWetness === "number") sex.append(el("label", {}, `Vagina ${i + 1}: wetness`, numberInput(vagina.vaginalWetness, 0, (n) => (vagina.vaginalWetness = n))));
		if (typeof vagina?.vaginalLooseness === "number") sex.append(el("label", {}, `Vagina ${i + 1}: looseness`, numberInput(vagina.vaginalLooseness, 0, (n) => (vagina.vaginalLooseness = n))));
	});

	section.append(
		el("p", { className: "note" }, "Changing a body part here sets its type only: the game doesn't run the transformation, so race bonuses update when it next recalculates them. Breasts, cocks and vaginas the character has can be changed, not added or removed."),
		measures,
		parts,
		colors,
	);
	if (sex.childElementCount > 1) section.append(sex);
	return section;
}
