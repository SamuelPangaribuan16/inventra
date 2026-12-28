/**
 * Utilitas CSV sisi klien: ekspor (BOM agar terbaca di Excel) dan
 * impor.
 */

export function toCsv(rows: (string | number | null | undefined)[][]) {
	const escape = (value: string | number | null | undefined) => {
		let text =
			value === null || value === undefined ? "" : String(value);
		// Cegah formula injection saat dibuka di Excel/Sheets.
		if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
		return `"${text.replace(/"/g, '""')}"`;
	};
	return (
		"\uFEFF" +
		rows.map((row) => row.map(escape).join(",")).join("\r\n")
	);
}

export function downloadFile(
	filename: string,
	content: string,
	type = "text/csv;charset=utf-8;",
) {
	const url = URL.createObjectURL(new Blob([content], { type }));
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = filename;
	anchor.click();
	URL.revokeObjectURL(url);
}

type Parser = {
	rows: string[][];
	row: string[];
	cell: string;
	quoted: boolean;
};

function endCell(state: Parser) {
	state.row.push(state.cell);
	state.cell = "";
}

function endRow(state: Parser) {
	endCell(state);
	if (state.row.some((value) => value.trim() !== "")) {
		state.rows.push(state.row);
	}
	state.row = [];
}

/** Mengembalikan jumlah karakter tambahan yang sudah terpakai. */
function readQuoted(state: Parser, char: string, next?: string) {
	if (char !== '"') {
		state.cell += char;
		return 0;
	}
	if (next === '"') {
		state.cell += '"';
		return 1;
	}
	state.quoted = false;
	return 0;
}

function readPlain(state: Parser, char: string, delimiter: string) {
	if (char === '"') state.quoted = true;
	else if (char === delimiter) endCell(state);
	else if (char === "\n") endRow(state);
	else state.cell += char;
}

function detectDelimiter(text: string) {
	const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
	const semicolons = firstLine.match(/;/g)?.length ?? 0;
	const commas = firstLine.match(/,/g)?.length ?? 0;
	return semicolons > commas ? ";" : ",";
}

/**
 * Parser CSV sederhana: mendukung tanda kutip, baris baru dalam sel,
 * pemisah koma atau titik koma.
 */
export function parseCsv(input: string): string[][] {
	const text = input.replace(/^\uFEFF/, "");
	const delimiter = detectDelimiter(text);
	const state: Parser = {
		rows: [],
		row: [],
		cell: "",
		quoted: false,
	};
	for (let i = 0; i < text.length; i += 1) {
		const char = text[i];
		if (state.quoted) {
			i += readQuoted(state, char, text[i + 1]);
		} else if (char === "\r") {
			endRow(state);
			if (text[i + 1] === "\n") i += 1;
		} else {
			readPlain(state, char, delimiter);
		}
	}
	endRow(state);
	return state.rows;
}

export const IMPORT_HEADERS = [
	"kode_pt",
	"nama",
	"kategori",
	"serial_number",
	"lokasi",
	"tanggal_perolehan",
	"harga_perolehan",
	"garansi_sampai",
	"catatan",
] as const;

export const IMPORT_TEMPLATE = toCsv([
	[...IMPORT_HEADERS],
	[
		"MJA",
		"Laptop Staf Baru",
		"Laptop",
		"SN-CONTOH-001",
		"Jakarta - Lantai 2",
		"2026-01-15",
		"12500000",
		"2029-01-15",
		"Contoh baris, hapus sebelum impor",
	],
]);

/**
 * Ubah baris CSV (dengan header) menjadi objek yang cocok dengan API
 * impor.
 */
export function csvToImportRows(rows: string[][]) {
	if (rows.length < 2)
		return {
			error: "File kosong atau hanya berisi header.",
			rows: [] as Record<string, string>[],
		};
	const header = rows[0].map((value) => value.trim().toLowerCase());
	const missing = ["kode_pt", "nama", "kategori"].filter(
		(name) => !header.includes(name),
	);
	if (missing.length)
		return {
			error: `Kolom wajib tidak ada: ${missing.join(", ")}.`,
			rows: [],
		};
	const index = (name: string) => header.indexOf(name);
	const map: Record<string, string> = {
		companyCode: "kode_pt",
		name: "nama",
		category: "kategori",
		serialNumber: "serial_number",
		location: "lokasi",
		purchaseDate: "tanggal_perolehan",
		purchasePrice: "harga_perolehan",
		warrantyUntil: "garansi_sampai",
		notes: "catatan",
	};
	const result = rows.slice(1).map((cells) => {
		const item: Record<string, string> = {};
		for (const [key, column] of Object.entries(map)) {
			const position = index(column);
			const value =
				position >= 0 ? (cells[position] ?? "").trim() : "";
			if (value !== "")
				item[key] =
					key === "purchasePrice"
						? value.replace(/[^\d.]/g, "")
						: value;
		}
		return item;
	});
	return { error: "", rows: result };
}
