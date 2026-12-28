"use client";

import { send, useAction } from "./client";
import { CATEGORIES, type Asset, type Company } from "./types";
import {
	CompanyOptions,
	ErrorText,
	Form,
	Modal,
	ModalActions,
	Options,
} from "./ui";

type CompanyState = {
	companies: Company[];
	loading: boolean;
	error: string;
};

type Defaults = {
	serial?: string;
	warranty?: string;
	purchaseDate?: string;
	purchasePrice?: number | string;
	location?: string;
	notes?: string;
};

function SerialField({ value }: { value?: string }) {
	return (
		<label>
			Serial number
			<input
				name="serial"
				placeholder="Opsional"
				defaultValue={value}
			/>
		</label>
	);
}

function WarrantyField({ value }: { value?: string }) {
	return (
		<label>
			Garansi sampai
			<input name="warranty" type="date" defaultValue={value} />
		</label>
	);
}

function PurchaseFields({ values }: { values: Defaults }) {
	return (
		<div className="form-grid">
			<label>
				Tanggal perolehan
				<input
					name="purchaseDate"
					type="date"
					defaultValue={values.purchaseDate}
				/>
			</label>
			<label>
				Harga perolehan (Rp)
				<input
					name="purchasePrice"
					type="number"
					min="0"
					step="1"
					placeholder="Opsional"
					defaultValue={values.purchasePrice}
				/>
			</label>
		</div>
	);
}

function NotesField({ value }: { value?: string }) {
	return (
		<label>
			Catatan
			<input
				name="notes"
				maxLength={1000}
				placeholder="Opsional"
				defaultValue={value}
			/>
		</label>
	);
}

function assetBody(
	values: Record<string, string>,
	empty: null | undefined,
) {
	const read = (key: string) => values[key]?.trim() || empty;
	return {
		name: values.name?.trim(),
		category: values.category,
		serialNumber: read("serial"),
		location: read("location"),
		warrantyUntil: read("warranty"),
		purchaseDate: read("purchaseDate"),
		purchasePrice: read("purchasePrice"),
		notes: read("notes"),
	};
}

function CompanyHint({ state }: { state: CompanyState }) {
	if (state.error) return <ErrorText message={state.error} />;
	if (state.loading || state.companies.length > 0) return null;
	return (
		<p className="form-hint">
			Belum ada PT aktif. Super Admin perlu menambahkan PT
			terlebih dahulu di menu Perusahaan.
		</p>
	);
}

function isBlocked(state: CompanyState) {
	return (
		state.loading ||
		state.companies.length === 0 ||
		Boolean(state.error)
	);
}

function OwnerFields({ state }: { state: CompanyState }) {
	return (
		<div className="form-grid">
			<label>
				Perusahaan
				<select
					name="companyId"
					required
					defaultValue=""
					disabled={isBlocked(state)}
				>
					<option value="" disabled>
						{state.loading
							? "Memuat daftar PT..."
							: "Pilih PT pemilik aset"}
					</option>
					<CompanyOptions companies={state.companies} />
				</select>
			</label>
			<label>
				Kategori
				<select name="category" required>
					<Options values={CATEGORIES} />
				</select>
			</label>
		</div>
	);
}

type AddProps = {
	companies: CompanyState;
	onClose: () => void;
	onSaved: () => Promise<void>;
};

export function AddAssetModal(props: AddProps) {
	const action = useAction();

	async function add(values: Record<string, string>) {
		const body = {
			...assetBody(values, undefined),
			companyId: values.companyId,
		};
		const done = await action.run(
			() => send("/api/assets", "POST", body),
			"Aset gagal disimpan. Periksa data lalu coba lagi.",
		);
		if (!done) return;
		props.onClose();
		await props.onSaved();
	}

	return (
		<Modal
			title="Tambah aset baru"
			subtitle="Kode aset dibuat otomatis"
			onClose={props.onClose}
		>
			<Form onData={add}>
				<ErrorText message={action.error} />
				<label>
					Nama aset
					<input
						name="name"
						required
						placeholder="Contoh: Laptop Staf Admin"
					/>
				</label>
				<OwnerFields state={props.companies} />
				<CompanyHint state={props.companies} />
				<div className="form-grid">
					<SerialField />
					<WarrantyField />
				</div>
				<PurchaseFields values={{}} />
				<label>
					Lokasi atau ruangan
					<input
						name="location"
						placeholder="Contoh: Jakarta - Lantai 2"
					/>
				</label>
				<NotesField />
				<ModalActions
					onCancel={props.onClose}
					label="Simpan aset"
					busy={action.busy}
					disabled={isBlocked(props.companies)}
				/>
			</Form>
		</Modal>
	);
}

function blank(value: string) {
	return value === "-" ? "" : value;
}

function EditFields({ asset }: { asset: Asset }) {
	return (
		<>
			<label>
				Nama aset
				<input name="name" required defaultValue={asset.name} />
			</label>
			<div className="form-grid">
				<label>
					Kategori
					<select
						name="category"
						defaultValue={asset.category}
					>
						<Options values={CATEGORIES} />
					</select>
				</label>
				<SerialField value={blank(asset.serial)} />
			</div>
			<PurchaseFields
				values={{
					purchaseDate: asset.purchaseDate,
					purchasePrice: asset.purchasePrice ?? "",
				}}
			/>
			<div className="form-grid">
				<WarrantyField value={blank(asset.warranty)} />
				<label>
					Lokasi
					<input
						name="location"
						defaultValue={blank(asset.location)}
					/>
				</label>
			</div>
			<NotesField value={asset.notes} />
		</>
	);
}

type EditProps = {
	asset: Asset;
	onClose: () => void;
	onSaved: () => Promise<void>;
};

export function EditAssetModal({ asset, onClose, onSaved }: EditProps) {
	const action = useAction();

	async function save(values: Record<string, string>) {
		const url = `/api/assets/${asset.id}`;
		const done = await action.run(
			() => send(url, "PATCH", assetBody(values, null)),
			"Perubahan gagal disimpan.",
		);
		if (!done) return;
		onClose();
		await onSaved();
	}

	return (
		<Modal
			title="Ubah data aset"
			subtitle={asset.code}
			backdrop="edit-backdrop"
			onClose={onClose}
		>
			<Form onData={save}>
				<ErrorText message={action.error} />
				<EditFields asset={asset} />
				<ModalActions
					onCancel={onClose}
					label="Simpan perubahan"
					busy={action.busy}
				/>
			</Form>
		</Modal>
	);
}
