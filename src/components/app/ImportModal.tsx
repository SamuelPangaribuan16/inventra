"use client";

import { useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine } from "lucide-react";
import {
	csvToImportRows,
	downloadFile,
	IMPORT_TEMPLATE,
	parseCsv,
} from "@/lib/csv";
import { errorText, send } from "./client";
import { Modal } from "./ui";

type RowError = { row: number; message: string };
type Report = {
	rows: Record<string, string>[];
	message: string;
	errors: RowError[];
};

const empty: Report = { rows: [], message: "", errors: [] };

const failed = (message: string): Report => ({ ...empty, message });

async function readFile(file: File): Promise<Report> {
	if (file.size > 1024 * 1024) {
		return failed("File terlalu besar (maksimal 1 MB).");
	}
	const parsed = csvToImportRows(parseCsv(await file.text()));
	if (parsed.error) return failed(parsed.error);
	if (parsed.rows.length > 500) {
		return failed("Maksimal 500 baris per impor.");
	}
	return {
		...empty,
		rows: parsed.rows,
		message: `${parsed.rows.length} baris siap diimpor.`,
	};
}

function summary(created: number, errors: RowError[]) {
	const rejected = errors.length
		? `, ${errors.length} baris ditolak`
		: "";
	return `${created} aset berhasil diimpor${rejected}.`;
}

function useImport(onSaved: () => Promise<void>) {
	const [report, setReport] = useState(empty);
	const [busy, setBusy] = useState(false);

	async function choose(file: File | undefined) {
		setReport(empty);
		if (file) setReport(await readFile(file));
	}

	async function submit() {
		setBusy(true);
		const { rows } = report;
		const result = await send("/api/assets/import", "POST", {
			rows,
		});
		setBusy(false);
		const created = result.data?.createdCount;
		if (typeof created !== "number") {
			const message = errorText(result, "Impor gagal.");
			setReport({ rows, message, errors: [] });
			return;
		}
		const errors = result.data.errors || [];
		setReport({
			rows: created > 0 ? [] : rows,
			message: summary(created, errors),
			errors,
		});
		if (created > 0) await onSaved();
	}

	return { ...report, busy, choose, submit };
}

function ErrorList({ errors }: { errors: RowError[] }) {
	if (errors.length === 0) return null;
	return (
		<ul className="import-errors">
			{errors.slice(0, 20).map((item) => (
				<li key={`${item.row}-${item.message}`}>
					Baris {item.row}: {item.message}
				</li>
			))}
			{errors.length > 20 && (
				<li>… dan {errors.length - 20} lainnya</li>
			)}
		</ul>
	);
}

type State = ReturnType<typeof useImport>;

function ImportBody({ state }: { state: State }) {
	const tone = state.errors.length
		? "login-error"
		: "registration-success";
	return (
		<div className="import-body">
			<p className="form-hint">
				Kolom wajib: <b>kode_pt</b>, <b>nama</b>,{" "}
				<b>kategori</b>. Kolom lain opsional. Format tanggal
				YYYY-MM-DD. Excel: simpan sebagai CSV.
			</p>
			<button
				type="button"
				className="secondary-button"
				onClick={() =>
					downloadFile(
						"template-impor-aset.csv",
						IMPORT_TEMPLATE,
					)
				}
			>
				<ArrowDownToLine size={15} />
				Unduh template
			</button>
			<label className="attachment-upload">
				<input
					type="file"
					accept=".csv,text/csv"
					onChange={(event) => {
						void state.choose(event.target.files?.[0]);
						event.target.value = "";
					}}
				/>
				<ArrowUpFromLine size={15} />
				Pilih file CSV
			</label>
			{state.message && (
				<div className={tone}>{state.message}</div>
			)}
			<ErrorList errors={state.errors} />
		</div>
	);
}

export default function ImportModal({
	onClose,
	onSaved,
}: {
	onClose: () => void;
	onSaved: () => Promise<void>;
}) {
	const state = useImport(onSaved);
	const count = state.rows.length;
	return (
		<Modal
			title="Impor aset dari CSV"
			subtitle="Maksimal 500 baris, kode aset dibuat otomatis"
			onClose={onClose}
		>
			<ImportBody state={state} />
			<div className="modal-actions import-actions">
				<button
					type="button"
					className="secondary-button"
					onClick={onClose}
				>
					Tutup
				</button>
				<button
					type="button"
					className="primary-button"
					disabled={count === 0 || state.busy}
					onClick={state.submit}
				>
					{state.busy
						? "Mengimpor..."
						: `Impor ${count || ""} baris`}
				</button>
			</div>
		</Modal>
	);
}
