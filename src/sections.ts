/**
 * The page's perk, mutation and item browser sections. Each takes the save being edited and changes it in place
 * through edits.ts.
 */
import { addPerk, addToInventory, emptySlots, findPerk, mutationTier, perkList, removePerk, setMutationTier } from "./edits.ts";
import { GAME_DATA, type GameItem, type GamePerk, ITEM_CATEGORIES } from "./game-data.ts";
import type { Perk, SaveData } from "./save-schema.ts";

/** Creates an element with properties and children. */
function el<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	props: Partial<HTMLElementTagNameMap[K]> & { className?: string } = {},
	...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
	const element = Object.assign(document.createElement(tag), props);
	element.append(...children);
	return element;
}

const PERKS_BY_ID = new Map(GAME_DATA.perks.map((perk) => [perk.id, perk]));
const MUTATIONS_BY_ID = new Map(GAME_DATA.mutations.map((mutation) => [mutation.id, mutation]));
export const ITEMS_BY_ID = new Map(GAME_DATA.items.map((item) => [item.id, item]));

const GROUP_LABELS: Record<GamePerk["group"], string> = { tree: "Perk", super: "Super perk", other: "Story / race" };

/** How many results a search lists at most, so typing stays quick. */
const MAX_RESULTS = 60;

/** True when every word of the query is in one of the texts, case ignored. */
function matches(query: string, ...texts: string[]): boolean {
	const haystack = texts.join(" ").toLowerCase();
	return query.toLowerCase().split(/\s+/).filter(Boolean).every((word) => haystack.includes(word));
}

function numberBox(value: number, set: (value: number) => void): HTMLInputElement {
	const box = el("input", { type: "number", step: "any", value: String(value ?? 0), className: "value" });
	box.addEventListener("change", () => {
		const number = Number(box.value);
		if (box.value.trim() === "" || !Number.isFinite(number)) box.value = String(value ?? 0);
		else set((value = number));
	});
	return box;
}

// --- Perks ----------------------------------------------------------------------------------------------------------

export function renderPerks(data: SaveData): HTMLElement {
	const section = el("div");
	const summary = el("p");
	const table = el("table", { className: "perks" });
	const search = el("input", { type: "search", placeholder: "Search perks by name or effect" });
	const group = el("select");
	group.append(
		new Option("All perks", ""),
		new Option("Perks (level-up)", "tree"),
		new Option("Super perks", "super"),
		new Option("Story / race perks", "other"),
	);
	const results = el("ul", { className: "results" });

	// The character's perks. Mutations are listed in their own section.
	const drawOwned = () => {
		const owned = perkList(data).filter((perk) => perk && !MUTATIONS_BY_ID.has(perk.id));
		summary.textContent = `${owned.length} perks. Hover a name for what it does. The values are what each perk keeps; most perks leave them at 0.`;
		table.innerHTML = "<thead><tr><th>Perk</th><th>Kind</th><th>value1</th><th>value2</th><th>value3</th><th>value4</th><th></th></tr></thead>";
		const body = table.createTBody();
		for (const perk of [...owned].sort((a, b) => perkName(a).localeCompare(perkName(b)))) {
			const known = PERKS_BY_ID.get(perk.id);
			const row = body.insertRow();
			row.insertCell().append(
				el("span", { title: known?.desc ?? "Not in this editor's perk list: an older or newer game version's perk." }, perkName(perk)),
				...(known && known.name !== perk.id ? [el("small", {}, ` ${perk.id}`)] : []),
			);
			row.insertCell().textContent = known ? GROUP_LABELS[known.group] : "Unknown";
			for (const key of ["value1", "value2", "value3", "value4"] as const) {
				row.insertCell().append(numberBox(perk[key], (value) => (perk[key] = value)));
			}
			const remove = el("button", { type: "button", textContent: "Remove" });
			remove.addEventListener("click", () => {
				removePerk(data, perk.id);
				drawOwned();
				update();
			});
			row.insertCell().append(remove);
		}
	};

	// Perks to add: those the character doesn't have.
	const update = () => {
		const found = GAME_DATA.perks.filter((perk) =>
			(!group.value || perk.group === group.value) && !findPerk(data, perk.id) && matches(search.value, perk.name, perk.id, perk.desc));
		results.replaceChildren(...found.slice(0, MAX_RESULTS).map((perk) => {
			const add = el("button", { type: "button", textContent: "Add" });
			add.addEventListener("click", () => {
				addPerk(data, perk.id);
				drawOwned();
				update();
			});
			return el("li", {},
				add, " ", el("b", {}, perk.name), ` · ${GROUP_LABELS[perk.group]}`,
				el("div", { className: "desc" }, perk.desc || "(no description)"),
				...(perk.reqs.length ? [el("div", { className: "reqs" }, `Normally needs: ${perk.reqs.join(", ")}`)] : []));
		}));
		if (found.length > MAX_RESULTS) results.append(el("li", { className: "more" }, `${found.length - MAX_RESULTS} more: narrow the search.`));
		if (!found.length) results.append(el("li", { className: "more" }, "No perk matches."));
	};
	search.addEventListener("input", update);
	group.addEventListener("change", update);
	drawOwned();
	update();
	section.append(
		summary,
		el("div", { className: "scroll" }, table),
		el("h3", {}, "Add a perk"),
		el("p", { className: "note" }, "Perks added here skip their requirements. Story and race perks are normally given by events, a race or an item: the game may expect more than the perk itself."),
		el("div", { className: "toolbar" }, search, group),
		results,
	);
	return section;
}

function perkName(perk: Perk): string {
	return PERKS_BY_ID.get(perk.id)?.name ?? perk.id;
}

// --- Mutations ------------------------------------------------------------------------------------------------------

export function renderMutations(data: SaveData): HTMLElement {
	const section = el("div");
	const bySlot = new Map<string, typeof GAME_DATA.mutations>();
	for (const mutation of GAME_DATA.mutations) bySlot.set(mutation.slot, [...(bySlot.get(mutation.slot) ?? []), mutation]);

	const showAll = el("input", { type: "checkbox" });
	const list = el("div", { className: "mutations" });
	const draw = () => {
		list.replaceChildren();
		for (const [slot, mutations] of bySlot) {
			const shown = mutations.filter((mutation) => showAll.checked || mutationTier(data, mutation.id) > 0);
			const fieldset = el("fieldset", {}, el("legend", {}, `${slot} (${mutations.filter((m) => mutationTier(data, m.id) > 0).length} of ${mutations.length})`));
			for (const mutation of shown) {
				const tier = el("select");
				tier.append(new Option("None", "0"));
				for (let n = 1; n <= mutation.maxTier; n++) tier.append(new Option(`Tier ${n}`, String(n)));
				const current = mutationTier(data, mutation.id);
				// A tier past what this game version knows is kept, and shown as it is.
				if (current > mutation.maxTier) tier.append(new Option(`Tier ${current}`, String(current)));
				tier.value = String(current);
				const desc = el("div", { className: "desc" });
				const describe = () => (desc.textContent = mutation.tiers[Number(tier.value) - 1] ?? (Number(tier.value) ? "" : mutation.tiers[0] ? `Tier 1: ${mutation.tiers[0]}` : ""));
				tier.addEventListener("change", () => {
					setMutationTier(data, mutation.id, Number(tier.value));
					describe();
				});
				describe();
				fieldset.append(el("label", { className: "mutation" }, el("span", {}, mutation.name), tier, desc));
			}
			if (!shown.length) fieldset.append(el("span", { className: "note" }, "None"));
			list.append(fieldset);
		}
	};
	showAll.addEventListener("change", draw);
	draw();
	section.append(
		el("p", { className: "note" }, "A mutation is a perk whose value1 is its tier. The game normally limits how many mutations each organ can hold; the editor doesn't, and the game rebuilds their stat bonuses when it loads the save."),
		el("label", { className: "inline" }, showAll, " Show every mutation, not only the ones the character has"),
		list,
	);
	return section;
}

// --- Item browser ---------------------------------------------------------------------------------------------------

const RISK_WARNING =
	"These items are tied to an NPC or a story event: using or equipping one runs that NPC's scenes or changes the " +
	"story's flags, as if you had reached that point of the story.\n\n" +
	"Adding them to a character who hasn't will PROBABLY BREAK THE SAVE. Keep a copy of the original file.\n\n" +
	"Show them anyway?";

/** `onAdd` redraws the inventory table after an item goes into a slot. */
export function renderItemBrowser(data: SaveData, onAdd: () => void): HTMLElement {
	const section = el("div", { className: "browser" });
	const category = el("select");
	for (const [key, label] of Object.entries(ITEM_CATEGORIES)) {
		const count = GAME_DATA.items.filter((item) => item.category === key && !item.risky).length;
		if (count) category.append(new Option(`${label} (${count})`, key));
	}
	const type = el("select");
	// Consumables have no type; they're picked by the race they turn the character into instead.
	const race = el("select", { title: "Transformative items by the race they turn you into" });
	const raceCounts = new Map<string, number>();
	for (const item of GAME_DATA.items) for (const name of item.races ?? []) if (!item.risky) raceCounts.set(name, (raceCounts.get(name) ?? 0) + 1);
	race.append(
		new Option("All consumables", ""),
		new Option(`Transformatives, any race (${GAME_DATA.items.filter((item) => item.races && !item.risky).length})`, "*"),
		...[...raceCounts].sort((a, b) => a[0].localeCompare(b[0])).map(([name, count]) => new Option(`${name} (${count})`, name)),
	);
	const search = el("input", { type: "search", placeholder: "Search by name, id or description" });
	const quantity = el("input", { type: "number", min: "1", value: "1", className: "value", title: "How many to add" });
	const showRisky = el("input", { type: "checkbox" });
	const status = el("p", { className: "status", role: "status" });
	const results = el("ul", { className: "results" });

	const inCategory = () => GAME_DATA.items.filter((item) => item.category === category.value && (showRisky.checked || !item.risky));
	const fillTypes = () => {
		const types = [...new Set(inCategory().map((item) => item.type).filter(Boolean))].sort();
		type.replaceChildren(new Option("All types", ""), ...types.map((name) => new Option(name, name)));
		type.hidden = !types.length;
		race.hidden = category.value !== "consumable";
	};
	const raceMatches = (item: GameItem) => race.hidden || !race.value || (race.value === "*" ? !!item.races : !!item.races?.includes(race.value));
	const update = () => {
		const found = inCategory().filter((item) => (!type.value || item.type === type.value) && raceMatches(item) && matches(search.value, item.name, item.short, item.id, item.desc));
		results.replaceChildren(...found.slice(0, MAX_RESULTS).map((item) => itemRow(item)));
		if (found.length > MAX_RESULTS) results.append(el("li", { className: "more" }, `${found.length - MAX_RESULTS} more: narrow the search or pick a type.`));
		if (!found.length) results.append(el("li", { className: "more" }, "No item matches."));
	};
	const itemRow = (item: GameItem): HTMLLIElement => {
		const add = el("button", { type: "button", textContent: "Add" });
		add.addEventListener("click", () => {
			const count = Math.max(1, Math.trunc(Number(quantity.value)) || 1);
			const slot = addToInventory(data, item.id, count);
			status.textContent = slot
				? `Added ${count} × ${item.short || item.id} to slot ${slot}. ${emptySlots(data).length} empty slots left.`
				: "No empty unlocked slot: empty one in the table below, or unlock one.";
			if (slot) onAdd();
		});
		const details = el("details", {}, el("summary", {}, "Details"), el("div", { className: "desc" }, item.desc || "(no description)"));
		return el("li", { className: item.risky ? "risky" : "" },
			add, " ", el("b", {}, item.short || item.id), ` ${item.name}`, el("small", {}, ` · id ${JSON.stringify(item.id)}${item.type ? ` · ${item.type}` : ""}${item.races ? ` · turns you ${item.races.join(" / ")}` : ""} · ${item.value} gems`),
			...(item.legendary ? [el("span", { className: "tag" }, "Legendary")] : []),
			...(item.risky ? [el("div", { className: "warning" }, `Tied to the story: ${item.risky}.`)] : []),
			details);
	};

	category.addEventListener("change", () => {
		fillTypes();
		update();
	});
	type.addEventListener("change", update);
	race.addEventListener("change", update);
	search.addEventListener("input", update);
	showRisky.addEventListener("change", () => {
		if (showRisky.checked && !confirm(RISK_WARNING)) showRisky.checked = false;
		fillTypes();
		update();
	});
	fillTypes();
	update();

	const riskyCount = GAME_DATA.items.filter((item) => item.risky).length;
	section.append(
		el("div", { className: "toolbar" }, category, type, race, search, el("label", { className: "inline" }, "Quantity ", quantity)),
		el("label", { className: "inline danger" }, showRisky, ` Show ${riskyCount} items tied to NPCs or story events (the save will probably break)`),
		status,
		results,
	);
	return section;
}
