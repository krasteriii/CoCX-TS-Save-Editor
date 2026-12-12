/**
 * The save file codec: AMF3, the format Flash's ByteArray.writeObject writes and CoCX-TS keeps using, both for a
 * .coc file and for a save slot in the browser's localStorage (one character per byte).
 *
 * Ported from ByteArray.readObject and writeObject in CoCX-TS src/as3/builtins.ts, with one addition an editor needs:
 * what decode reads, encode writes back byte for byte. AMF3 leaves a few things to the writer that a plain JavaScript
 * value doesn't keep, so decode remembers them for each object and array it creates, and encode uses them:
 * - the order the keys were written in. Flash writes an object's keys in its hash order, and JavaScript lists index
 *   keys ("1024") first, in numeric order, so without it the flags array would come out shuffled.
 * - a class name and sealed members, which an object of a class registered with registerClassAlias is written with.
 * - a number written as a double although it's a whole number, which encode would otherwise write as an integer.
 * An object or array the editor adds has none of this and is written as CoCX-TS writes it. A key the editor adds goes
 * after the ones read, and one it deletes is left out.
 *
 * Values come back as plain data: undefined, null, booleans, numbers, strings, arrays (with any named properties, as
 * each itemSlotN is an array holding id, quantity and unlocked), plain objects, and Externalized for the one
 * externalizable value a save holds, an enum constant (see Externalized). Shared references come back shared.
 */

/**
 * An instance of an externalizable class, which AMF3 writes as its class name and whatever its writeExternal writes.
 * The only kind a save holds is an enum constant (CoC's Enum, as LatexGirl keeps a CockTypesEnum, registered as "CockTypesEnum", in
 * flags[GOO_DICK_TYPE]), whose writeExternal writes its index as a 32-bit integer, so that's how every one is read.
 * Another kind throws in decode, since only its class knows how long it is.
 */
export class Externalized {
	className: string;
	index: number;

	constructor(className: string, index: number) {
		this.className = className;
		this.index = index;
	}
}

/** Class names of externalizable classes decode reads as Externalized. Add one here if a save holds another enum. */
export const ENUM_CLASSES: ReadonlySet<string> = new Set(["CockTypesEnum"]);

/** What decode remembers about an object or array, so encode writes it back as it was. */
interface Shape {
	/** Dynamic keys in the order they were written; for an array, its named (associative) keys. */
	keys: string[];
	/** Set for an object written with a class name or sealed members. */
	traits?: Traits;
	/** Keys whose value was written as a double although it's a whole number. */
	doubles?: Set<string>;
}

interface Traits {
	className: string;
	names: string[];
	dynamic: boolean;
}

const shapes = new WeakMap<object, Shape>();

/** A property as AS3 sets one, so a "__proto__" key read from a file is a property and doesn't change the prototype. */
const define = (object: object, key: string, value: unknown) =>
	Object.defineProperty(object, key, { value, writable: true, enumerable: true, configurable: true });

/** Does this whole number fit AMF3's 29-bit signed integer, which is how it's written unless decode saw a double? */
const fitsInt = (n: number) => Number.isInteger(n) && n >= -0x10000000 && n < 0x10000000 && !Object.is(n, -0);

/** Reads the one AMF3 value `bytes` holds: the whole of a .coc file. Throws if it's broken or has bytes left over. */
export function decode(bytes: Uint8Array): any {
	let position = 0;
	const strings: string[] = [];
	const objects: object[] = [];
	const traits: (Traits & { externalizable: boolean })[] = [];
	const utf8 = new TextDecoder("utf-8", { fatal: true });

	const take = (count: number) => {
		if (position + count > bytes.length) throw new RangeError("The save ends in the middle of a value");
		return bytes.subarray(position, position += count);
	};
	const byte = () => take(1)[0];
	// A save file comes from the player, so a broken one throws rather than reading as something else.
	const ref = <T>(table: T[], index: number): T => {
		if (index >= table.length) throw new RangeError(`The save refers to entry ${index} of a table of ${table.length}`);
		return table[index];
	};
	// AMF3's variable-length 29-bit unsigned integer: 7 bits a byte with the high bit set when more follow, 8 in a 4th.
	const u29 = () => {
		let n = 0;
		for (let i = 0; i < 3; i++) {
			const b = byte();
			if (b < 0x80) return n << 7 | b;
			n = n << 7 | b & 0x7f;
		}
		return n << 8 | byte();
	};
	const string = () => {
		const u = u29();
		if (!(u & 1)) return ref(strings, u >> 1);
		const s = utf8.decode(take(u >> 1));
		if (s) strings.push(s);
		return s;
	};
	/** Reads the value of `key` into `object`, noting a whole number written as a double. */
	const member = (object: object, key: string, shape: Shape) => {
		const marker = bytes[position];
		const value = read();
		define(object, key, value);
		if (marker === 0x05 && fitsInt(value)) (shape.doubles ??= new Set()).add(key);
	};
	const dynamicMembers = (object: object, shape: Shape) => {
		for (let key = string(); key; key = string()) {
			shape.keys.push(key);
			member(object, key, shape);
		}
	};
	const read = (): any => {
		const marker = byte();
		switch (marker) {
			case 0x00: return undefined;
			case 0x01: return null;
			case 0x02: return false;
			case 0x03: return true;
			case 0x04: {
				const n = u29();
				return n & 0x10000000 ? n - 0x20000000 : n;
			}
			case 0x05: {
				const b = take(8);
				return new DataView(b.buffer, b.byteOffset, 8).getFloat64(0);
			}
			case 0x06: return string();
			case 0x09: {
				const u = u29();
				if (!(u & 1)) return ref(objects, u >> 1);
				const array: any[] = [];
				const shape: Shape = { keys: [] };
				objects.push(array);
				shapes.set(array, shape);
				dynamicMembers(array, shape);
				for (let i = 0; i < u >> 1; i++) member(array, String(i), shape);
				return array;
			}
			case 0x0a: {
				const u = u29();
				if (!(u & 1)) return ref(objects, u >> 1);
				let type;
				if (!(u & 2)) type = ref(traits, u >> 2);
				else {
					type = { className: string(), externalizable: (u & 4) !== 0, dynamic: (u & 8) !== 0, names: [] as string[] };
					// One at a time, so a count read from a broken file runs out of bytes before it allocates.
					if (!type.externalizable) for (let i = u >> 4; i > 0; i--) type.names.push(string());
					traits.push(type);
				}
				if (type.externalizable) {
					if (!ENUM_CLASSES.has(type.className)) throw new TypeError(`The save holds a ${type.className}, which the editor can't read`);
					const object = new Externalized(type.className, 0);
					objects.push(object);
					const b = take(4);
					object.index = new DataView(b.buffer, b.byteOffset, 4).getInt32(0);
					return object;
				}
				const object = {};
				const shape: Shape = { keys: [] };
				if (type.className || type.names.length || !type.dynamic) shape.traits = { className: type.className, names: type.names, dynamic: type.dynamic };
				objects.push(object);
				shapes.set(object, shape);
				for (const name of type.names) member(object, name, shape);
				if (type.dynamic) dynamicMembers(object, shape);
				return object;
			}
			default: throw new TypeError(`The save holds AMF3 type ${marker}, which the editor can't read`);
		}
	};
	const value = read();
	if (position !== bytes.length) throw new RangeError(`The save has ${bytes.length - position} bytes after its value`);
	return value;
}

/** Writes `value` as AMF3, as Flash's ByteArray.writeObject does: the bytes of a .coc file. */
export function encode(value: unknown): Uint8Array {
	let out = new Uint8Array(1 << 16);
	let length = 0;
	const push = (b: number) => {
		if (length === out.length) {
			const bigger = new Uint8Array(out.length * 2);
			bigger.set(out);
			out = bigger;
		}
		out[length++] = b & 0xff;
	};
	// Each call has its own reference tables, as in Flash.
	const strings = new Map<string, number>();
	const objects = new Map<object, number>();
	// Each traits entry by its index: written with the first object that has it, and referred to after.
	const traitsTable = new Map<string, number>();
	const utf8 = new TextEncoder();

	const u29 = (n: number) => {
		if (n >= 0x200000) {
			push(n >> 22 | 0x80), push(n >> 15 | 0x80), push(n >> 8 | 0x80), push(n);
			return;
		}
		if (n >= 0x4000) push(n >> 14 | 0x80);
		if (n >= 0x80) push(n >> 7 | 0x80);
		push(n & 0x7f);
	};
	const string = (s: string) => {
		const ref = strings.get(s);
		if (ref !== undefined) return u29(ref << 1);
		if (s) strings.set(s, strings.size);
		const b = utf8.encode(s);
		u29(b.length << 1 | 1);
		for (const x of b) push(x);
	};
	const double = (n: number) => {
		push(0x05);
		const view = new DataView(new ArrayBuffer(8));
		view.setFloat64(0, n);
		for (let i = 0; i < 8; i++) push(view.getUint8(i));
	};
	/** `value[key]`, written as a double if decode read it as one. */
	const member = (object: any, key: string, shape: Shape | undefined) => {
		const v = object[key];
		if (typeof v === "number" && shape?.doubles?.has(key)) return double(v);
		write(v);
	};
	/** The dynamic keys to write: those decode read that are still there, in their order, then any new ones. */
	const orderedKeys = (present: string[], shape: Shape | undefined) => {
		if (!shape) return present;
		const left = new Set(present);
		const keys = shape.keys.filter((k) => left.delete(k));
		return keys.concat(present.filter((k) => left.has(k)));
	};
	const dynamicMembers = (object: any, keys: string[], shape: Shape | undefined) => {
		for (const key of keys) string(key), member(object, key, shape);
		string("");
	};
	const writeTraits = (key: string, header: number, className: string, names: string[]) => {
		const ref = traitsTable.get(key);
		if (ref !== undefined) return u29(ref << 2 | 1);
		traitsTable.set(key, traitsTable.size);
		u29(header), string(className);
		for (const name of names) string(name);
	};
	const write = (value: any): void => {
		if (value === undefined || typeof value === "function") return push(0x00);
		if (value === null) return push(0x01);
		if (typeof value === "boolean") return push(value ? 0x03 : 0x02);
		if (typeof value === "number") {
			if (!fitsInt(value)) return double(value);
			push(0x04);
			return u29(value & 0x1fffffff);
		}
		if (typeof value === "string") return push(0x06), string(value);
		const isArray = Array.isArray(value);
		const isExternal = value instanceof Externalized;
		if (!isArray && !isExternal && Object.prototype.toString.call(value) !== "[object Object]") {
			throw new TypeError(`Writing ${Object.prototype.toString.call(value)} as AMF3 isn't supported`);
		}
		push(isArray ? 0x09 : 0x0a);
		const ref = objects.get(value);
		if (ref !== undefined) return u29(ref << 1);
		objects.set(value, objects.size);
		const shape = shapes.get(value);
		if (isExternal) {
			writeTraits(`e:${value.className}`, 0x07, value.className, []);
			for (let shift = 24; shift >= 0; shift -= 8) push(value.index >> shift);
			return;
		}
		if (!isArray) {
			const t = shape?.traits ?? { className: "", names: [], dynamic: true };
			const header = t.names.length << 4 | (t.dynamic ? 0x08 : 0) | 0x03;
			writeTraits(JSON.stringify([t.className, t.dynamic, t.names]), header, t.className, t.names);
			for (const name of t.names) member(value, name, shape);
			if (!t.dynamic) return;
			const sealed = new Set(t.names);
			return dynamicMembers(value, orderedKeys(Object.keys(value).filter((k) => !sealed.has(k)), shape), shape);
		}
		// The dense part runs up to the first hole; every other key is written by name.
		let dense = 0;
		while (dense < value.length && dense in value) dense++;
		u29(dense << 1 | 1);
		const named = Object.keys(value).filter((k) => !(/^\d+$/.test(k) && Number(k) < dense));
		dynamicMembers(value, orderedKeys(named, shape), shape);
		for (let i = 0; i < dense; i++) member(value, String(i), shape);
	};
	write(value);
	return out.slice(0, length);
}

/**
 * Reads a save slot as CoCX-TS keeps it in localStorage: AMF3, one character per byte. A slot stored as JSON, as
 * CoCX-TS did before it stored AMF3, reads too.
 */
export function decodeStorage(text: string): any {
	if (text.startsWith("{")) return JSON.parse(text);
	const bytes = new Uint8Array(text.length);
	for (let i = 0; i < text.length; i++) {
		const c = text.charCodeAt(i);
		if (c > 0xff) throw new RangeError(`Character ${i} of the stored save isn't a byte`);
		bytes[i] = c;
	}
	return decode(bytes);
}

/** Writes `value` as CoCX-TS stores a save slot in localStorage: AMF3, one character per byte. */
export function encodeStorage(value: unknown): string {
	const bytes = encode(value);
	let text = "";
	// In pieces, since fromCharCode takes its bytes as arguments and a save has tens of thousands.
	for (let i = 0; i < bytes.length; i += 0x2000) text += String.fromCharCode(...bytes.subarray(i, i + 0x2000));
	return text;
}
