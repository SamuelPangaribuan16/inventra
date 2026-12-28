import { downloadFile, toCsv } from "@/lib/csv";
import type { Asset } from "./types";

function blank(value: string) {
	return value === "-" ? "" : value;
}

type Column = [string, (asset: Asset) => string | number];

const columns: Column[] = [
	["Kode aset", (a) => a.code],
	["Nama", (a) => a.name],
	["Kategori", (a) => a.category],
	["PT", (a) => a.company],
	["Pemegang", (a) => a.holder],
	["Lokasi", (a) => a.location],
	["Status", (a) => a.status],
	["Serial number", (a) => blank(a.serial)],
	["Tanggal perolehan", (a) => a.purchaseDate],
	["Garansi sampai", (a) => blank(a.warranty)],
];

export function exportCsv(assets: Asset[], showPrice: boolean) {
	const price: Column[] = showPrice
		? [["Harga perolehan", (a) => a.purchasePrice ?? ""]]
		: [];
	const chosen: Column[] = [
		...columns,
		...price,
		["Catatan", (a) => a.notes],
	];
	const header = chosen.map(([title]) => title);
	const rows = assets.map((asset) =>
		chosen.map(([, read]) => read(asset)),
	);
	downloadFile("daftar-aset.csv", toCsv([header, ...rows]));
}
