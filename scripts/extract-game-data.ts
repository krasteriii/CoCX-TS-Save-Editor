/**
 * Writes src/game-data.json: the perks, super perks, mutations and items the editor offers, read from the game itself.
 *
 *     node scripts/extract-game-data.ts <CoCX-TS checkout> <upstream CoCX checkout>
 *
 * It converts upstream with CoCX-TS's converter into a temporary folder, starts the converted game in Node as CoCX-TS's
 * converter/test/game.test.ts does, and reads the game's own perk and item libraries, so names, ids and descriptions are
 * the ones the game uses. The upstream checkout needs classes/ and the files the game embeds (content/, img/images.xml,
 * res/icons.xml, res/model.xml, res/model2.xml); images and fonts aren't read.
 *
 * Which items are hidden by default (`risky`) is decided from upstream's AS3, not the running game: see riskOf below.
 */
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import type { GameData, GameItem, GameMutation, GamePerk, GameType } from "../src/game-data.ts";

const [cocxTs, upstream] = process.argv.slice(2).map((path) => resolve(path));
if (!cocxTs || !upstream) {
	console.error("Usage: node scripts/extract-game-data.ts <CoCX-TS checkout> <upstream CoCX checkout>");
	process.exit(1);
}
const OUTPUT = new URL("../src/game-data.json", import.meta.url);
const classes = join(upstream, "classes/classes");

// --- Convert and start the game -------------------------------------------------------------------------------------

const { ENTRY_POINT, loadUpstream } = await import(pathToFileURL(join(cocxTs, "converter/corpus.ts")).href);
const { convertFile, EMBEDDED_FILES_MODULE, embeddedFilesModule, LOAD_ORDER_MODULE, loadOrderModule } = await import(pathToFileURL(join(cocxTs, "converter/emit.ts")).href);

const dir = mkdtempSync(join(tmpdir(), "cocx-editor-data-"));
let game: any;
let coc: any;
/** The game's own AS3 helpers, for its ByteArray. */
let as3: any;
try {
	const corpus = loadUpstream(upstream);
	const reachable = corpus.reachableFrom(ENTRY_POINT);
	cpSync(join(cocxTs, "src/as3"), join(dir, "as3"), { recursive: true });
	for (const file of reachable) {
		const out = convertFile(corpus, file);
		mkdirSync(dirname(join(dir, out.path)), { recursive: true });
		writeFileSync(join(dir, out.path), out.code);
	}
	writeFileSync(join(dir, LOAD_ORDER_MODULE), loadOrderModule(corpus, reachable));
	writeFileSync(join(dir, EMBEDDED_FILES_MODULE), embeddedFilesModule(corpus, reachable));

	const flash = await import(pathToFileURL(join(dir, "as3/flash/display.ts")).href);
	const { loadEmbeddedFiles } = await import(pathToFileURL(join(dir, "as3/embed.ts")).href);
	const { EMBEDDED_FILES } = await import(pathToFileURL(join(dir, EMBEDDED_FILES_MODULE)).href);
	await loadEmbeddedFiles(
		async (path: string) => /\.(png|jpe?g|gif)$/i.test(path) ? new flash.BitmapData(32, 32, true, 0) : new Uint8Array(readFileSync(join(upstream, path))),
		EMBEDDED_FILES.filter(([path]: [string]) => !/\.(ttf|otf)$/i.test(path)),
	);
	game = await import(pathToFileURL(join(dir, LOAD_ORDER_MODULE)).href);
	as3 = await import(pathToFileURL(join(dir, "as3/builtins.ts")).href);
	// The item libraries are built by CoC's constructor, so the game has to start, up to its main menu.
	new flash.Stage(1420, 800).createRoot(game.CoC);
	coc = game.CoC.instance;
	while (!coc.mainView?.bottomButtons.some((b: any) => b.visible)) await sleep(10);
}
finally {
	rmSync(dir, { recursive: true, force: true });
}

/** Calls `read`, and gives "" when it throws: some descriptions read the player or game state. */
function safe(read: () => unknown): string {
	try {
		const value = read();
		return typeof value === "string" ? value : "";
	}
	catch {
		return "";
	}
}
/** The game's text markup, reduced to plain text. */
const plain = (text: string) => text.replace(/<[^>]*>/g, "").replace(/\[\/?font[^\]]*\]/g, "").replace(/\s+\n/g, "\n").trim();

// --- Upstream sources, for super perks and item risk ----------------------------------------------------------------

const sourceFiles = new Map<string, string>();
(function walk(folder: string) {
	for (const name of readdirSync(folder)) {
		const path = join(folder, name);
		if (statSync(path).isDirectory()) walk(path);
		else if (name.endsWith(".as") && !sourceFiles.has(basename(name, ".as"))) sourceFiles.set(basename(name, ".as"), path);
	}
})(classes);
const sourceCache = new Map<string, string>();
function source(className: string): string {
	const path = sourceFiles.get(className);
	if (!path) return "";
	if (!sourceCache.has(path)) sourceCache.set(path, readFileSync(path, "utf8"));
	return sourceCache.get(path)!;
}
/** A class member's text, from its declaration to the next member's. */
function member(className: string, pattern: string): string {
	const text = source(className);
	const start = new RegExp(pattern).exec(text);
	if (!start) return "";
	const rest = text.slice(start.index + start[0].length);
	const next = /\n\s*(public|private|protected|override)\s/.exec(rest);
	return start[0] + (next ? rest.slice(0, next.index) : rest);
}

// --- Perks ----------------------------------------------------------------------------------------------------------

/** Super perks: what PlayerInfo's super perk menu creates right after spending a super perk point. */
const superPerkNames = new Set(
	[...source("PlayerInfo").matchAll(/superPerkPoints--;\s*player\.createPerk\(PerkLib\.(\w+)/g)].map((match) => match[1]),
);
const superPerks = new Set([...superPerkNames].map((name) => game.PerkLib[name]).filter(Boolean));
const treePerks = new Set(game.PerkTree.obtainablePerks());

const perks: GamePerk[] = [];
const mutations: GameMutation[] = [];
for (const perk of game.PerkType.getPerkLibrary().values()) {
	if (perk instanceof game.IMutationPerkType) {
		// MutationTemplate and deprecated mutations have no slot.
		if (!perk.slot) continue;
		const tiers: string[] = [];
		for (let tier = 1; tier <= perk.maxLvl; tier++) tiers.push(plain(safe(() => perk.mDesc(null, tier))));
		mutations.push({
			id: perk.id,
			name: perk.mName,
			slot: game.IMutationPerkType.Slots[perk.slot]?.name ?? perk.slot,
			maxTier: perk.maxLvl,
			tiers,
		});
		continue;
	}
	const desc = plain(safe(() => perk.desc()) || safe(() => perk.longDesc));
	perks.push({
		id: perk.id,
		name: plain(safe(() => perk.name()) || perk.id),
		desc,
		group: superPerks.has(perk) ? "super" : treePerks.has(perk) ? "tree" : "other",
		reqs: (perk.requirements ?? []).map((req: any) => plain(String(req.text ?? ""))).filter(Boolean),
	});
}
perks.sort((a, b) => a.name.localeCompare(b.name));
mutations.sort((a, b) => a.slot.localeCompare(b.slot) || a.name.localeCompare(b.name));

// --- Items ----------------------------------------------------------------------------------------------------------

/**
 * Story and NPC hooks that make an item risky to hand out from the editor: the item's code runs an NPC's or a place's
 * scenes, or reads quest flags, so using or equipping it assumes the story got there. Matched in the item's own code:
 * its declaration in its library, its own class if it has one, and the Mutations functions it calls.
 *
 * The lists below leave out hooks that every transformation or ordinary item touches.
 */
const HARMLESS_SCENES = new Set(["inventory", "combat", "setItemsChecks", "campMakeWinions", "campUpgrades", "camp"]);
const HARMLESS_FLAGS = new Set([
	"TIMES_TRANSFORMED", "HYPER_HAPPY", "SPIRIT_STONES", "HAIR_GROWTH_STOPPED_BECAUSE_LIZARD", "PREGNANCY_CORRUPTION",
	"PC_FETISH", "BIKINI_ARMOR_BONUS", "SOULFORCE_STORED_IN_AYO_ARMOR", "INCREASED_HAIR_GROWTH_SERUM_TIMES_APPLIED",
	"INCREASED_HAIR_GROWTH_TIME_REMAINING", "MINOTAUR_CUM_ADDICTION_STATE", "MINOTAUR_CUM_ADDICTION_TRACKER",
	"MINOTAUR_CUM_REALLY_ADDICTED_STATE", "PC_KNOWS_ABOUT_BLACK_EGGS", "DISCUSSED_LUBE_SPRAY",
	"ACHIEVEMENT_PROGRESS_HAMMER_TIME", "TIMES_BEATEN_SERAPH_WITHOUT_LOSING", "EASTER_BUNNY_EGGS_STORED",
]);
/** Item ids hidden whatever their code says, with why. */
const ALWAYS_RISKY: Record<string, string> = {
	DbgWand: "a debugging tool, not an item the game gives out",
};
/** Item ids the checks above flag, but whose hook is only a transformation that lives in a scene's file. */
const NEVER_RISKY = new Set(["SatyrWn"]);
/** The base classes items share. An item of one of these has no code of its own beyond its declaration. */
const SHARED_CLASSES = new Set([
	"SimpleConsumable", "SimpleUseable", "Weapon", "WeaponRange", "FlyingSwords", "Armor", "Undergarment", "MiscJewelry",
	"HeadJewelry", "Necklace", "Jewelry", "Shield", "Vehicles",
]);

function riskOf(item: any, lib: string, prop: string): string | undefined {
	if (ALWAYS_RISKY[item.id]) return ALWAYS_RISKY[item.id];
	if (NEVER_RISKY.has(item.id)) return undefined;
	let code = member(lib, `(public|private|protected)\\s+(static\\s+)?(const|var)\\s+${prop}\\b`);
	const own = item.constructor.name;
	if (!SHARED_CLASSES.has(own)) code += source(own);
	for (const [, fn] of code.matchAll(/\b(?:m|mutations)\.(\w+)/g)) code += member("Mutations", `function\\s+${fn}\\s*\\(`);
	// A scene called outright: one only asked about in a condition ("if Exgartuan is there...") changes nothing.
	const scenes = new Set<string>();
	for (const match of code.matchAll(/SceneLib\.(\w+)/g)) {
		const before = code.slice(code.lastIndexOf("\n", match.index) + 1, match.index);
		if (HARMLESS_SCENES.has(match[1]) || /\bif\s*\([^)]*$|(&&|\|\||[!?])\s*$/.test(before)) continue;
		scenes.add(match[1]);
	}
	// A story flag written: reading one only picks a line of text or a bonus.
	const flags = new Set(
		[...code.matchAll(/(?:\+\+|--)?\s*flags\[kFLAGS\.(\w+)\]\s*(=(?!=)|\+=|-=|\+\+|--)?/g)]
			.filter((match) => match[0].startsWith("++") || match[0].startsWith("--") || match[2])
			.map((match) => match[1])
			.filter((name) => !HARMLESS_FLAGS.has(name)),
	);
	const reasons: string[] = [];
	if (scenes.size) reasons.push(`runs scenes of ${[...scenes].join(", ")}`);
	if (flags.size) reasons.push(`changes story flags ${[...flags].join(", ")}`);
	return reasons.length ? reasons.join("; ") : undefined;
}

/** A weapon's class ("Dagger", "Mace/Hammer"), or else the "Type: ..." line of the item's tooltip ("Clothing", "Armor (Heavy)"). */
function typeOf(item: any): string {
	if (item instanceof game.Weapon && item.type) return item.type;
	if (item instanceof game.WeaponRange && item.perk) return item.perk;
	try {
		for (const [, text] of item.effectDescriptionParts() as [number, string][]) {
			const match = /^Type:\s*(.+)$/.exec(plain(String(text)));
			if (match) return match[1].trim();
		}
	}
	catch {}
	if (typeof item.type === "string" && item.type) return item.type;
	return "";
}

// Which library (ConsumableLib, WeaponLib...) and constant each item is declared as.
const declaredAs = new Map<any, { lib: string; prop: string }>();
for (const lib of Object.values(coc) as any[]) {
	if (!lib || typeof lib !== "object") continue;
	for (const [prop, item] of Object.entries(lib)) {
		if (item instanceof game.ItemType && !declaredAs.has(item)) declaredAs.set(item, { lib: lib.constructor.name, prop });
	}
}

const items: GameItem[] = [];
for (const item of game.ItemType.getItemLibrary().values()) {
	// Placeholders (empty slots, fists) and items made at run time aren't offered.
	if (item.isNothing || item.isDynamicItem) continue;
	const declared = declaredAs.get(item);
	if (!declared) continue;
	const entry: GameItem = {
		id: item.id,
		name: plain(safe(() => item.longName) || item.id),
		short: plain(safe(() => item.shortName)),
		category: item.category,
		type: typeOf(item),
		value: Number(safe(() => String(item.value))) || 0,
		desc: plain(safe(() => item.description)),
	};
	const risk = riskOf(item, declared.lib, declared.prop);
	if (risk) entry.risky = risk;
	if (item.tags?.Legendary) entry.legendary = true;
	items.push(entry);
}
// --- Which race each transformative item turns the character into ------------------------------------------------

/**
 * Found by trying them: each consumable is used 20 times on a fresh human (twice as a woman, twice as a man, with a
 * seeded Math.random so the result is the same on every run), and the races whose score rose the most are its races.
 * A race counts when its score rose by at least MIN_RACE_GAIN on average and by at least 70% of the top race's rise,
 * which keeps races that only share a body part out. The fresh character lives in Jay's world (test/saves/Jay.coc):
 * some transformations read the game's state, which a new game wouldn't have set up yet.
 *
 * Items that need another race first (Unicorn, Alicorn...) find none from a human, and are left without races.
 */
const USES = 20;
const MIN_RACE_GAIN = 4;
{
	const jay = new as3.ByteArray();
	for (const byte of readFileSync(new URL("../test/saves/Jay.coc", import.meta.url))) jay.writeByte(byte);
	jay.position = 0;
	coc.saves.loadGameObject(jay.readObject());
	let seed = 1;
	Math.random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
	const races: any[] = game.Races.AllEnabledRaces;
	const scores = (player: any) => races.map((race) => {
		try {
			return player.racialScore(race);
		}
		catch {
			return 0;
		}
	});
	const byId = new Map(items.map((entry) => [entry.id, entry]));
	for (const item of game.ItemType.getItemLibrary().values()) {
		const entry = byId.get(item.id);
		if (entry?.category !== "consumable") continue;
		const gain = races.map(() => 0);
		for (let trial = 0; trial < 4; trial++) {
			const player = new game.Player();
			if (trial % 2) {
				player.createBreastRow(3);
				player.createVagina();
			}
			else {
				player.createBreastRow(0);
				player.createCock();
				player.balls = 2;
				player.ballSize = 1;
			}
			coc.player = player;
			const before = scores(player);
			try {
				for (let use = 0; use < USES; use++) item.useItem();
			}
			catch {
				// What it did before failing still counts.
			}
			scores(player).forEach((score, i) => (gain[i] += (score - before[i]) / 4));
		}
		const top = Math.max(...gain);
		if (top < MIN_RACE_GAIN) continue;
		entry.races = races.map((race, i) => [race.name as string, gain[i]] as const)
			.filter(([, rise]) => rise >= top * 0.7)
			.sort((a, b) => b[1] - a[1])
			.slice(0, 4)
			.map(([name]) => name);
	}
}

items.sort((a, b) => a.category.localeCompare(b.category) || a.type.localeCompare(b.type) || a.name.localeCompare(b.name));

// --- Appearance ----------------------------------------------------------------------------------------------------

/** A body part's types as the game lists them. A name two types share gets the type's id after it. */
function typeList(list: any[]): GameType[] {
	const types = list.filter(Boolean).map((type: any) => ({ value: Number(type.value), id: String(type.id ?? ""), name: plain(String(type.name ?? type.id)) }));
	const names = types.map((type) => type.name);
	return types.map(({ value, id, name }) => ({ value, name: names.indexOf(name) !== names.lastIndexOf(name) && id ? `${name} (${id.toLowerCase()})` : name }));
}
const cockTypes = (Object.values(game.CockTypesEnum) as any[])
	.filter((value) => value && typeof value === "object" && "Index" in value)
	.sort((a, b) => a.Index - b.Index)
	.map((value) => ({ value: value.Index, name: plain(String(value.DisplayName || value.Name)) }));
const appearance: Record<string, GameType[]> = {
	hair: typeList(game.Hair.Types),
	hairStyle: typeList(game.Hair.Styles),
	beard: typeList(game.Beard.Types),
	face: typeList(game.Face.Types),
	eyes: typeList(game.Eyes.Types),
	ears: typeList(game.Ears.Types),
	tongue: typeList(game.Tongue.Types),
	horns: typeList(game.Horns.Types),
	antennae: typeList(game.Antennae.Types),
	gills: typeList(game.Gills.Types),
	arms: typeList(game.Arms.Types),
	claws: typeList(game.Claws.Types),
	lowerBody: typeList(game.LowerBody.Types),
	rearBody: typeList(game.RearBody.Types),
	tail: typeList(game.Tail.Types),
	wings: typeList(game.Wings.Types),
	skin: typeList(game.Skin.SkinTypes),
	skinCoverage: typeList(game.Skin.CoverageTypes),
	materials: typeList(game.BodyMaterial.Types),
	cock: cockTypes,
	vagina: typeList(game.VaginaClass.Types),
};

const data: GameData = {
	source: `CoCX ${plain(String(coc.ver ?? "")).replace(/\s*\(\s*\)$/, "")}`.trim(),
	perks,
	mutations,
	items,
	appearance,
};
// One entry per line, so a game update shows up in a diff as the entries it changed.
const lines = (list: unknown[]) => list.map((entry) => `\t\t${JSON.stringify(entry)}`).join(",\n");
writeFileSync(OUTPUT, `{\n\t"source": ${JSON.stringify(data.source)},\n\t"perks": [\n${lines(perks)}\n\t],\n\t"mutations": [\n${lines(mutations)}\n\t],\n\t"items": [\n${lines(items)}\n\t],\n\t"appearance": {\n${Object.entries(appearance).map(([part, types]) => `\t\t${JSON.stringify(part)}: ${JSON.stringify(types)}`).join(",\n")}\n\t}\n}\n`);
console.log(`Wrote ${OUTPUT.pathname}: ${perks.length} perks (${perks.filter((p) => p.group === "super").length} super), ${mutations.length} mutations, ${items.length} items (${items.filter((i) => i.risky).length} hidden by default)`);
process.exit(0);
