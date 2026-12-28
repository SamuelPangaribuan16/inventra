"use client";

import { useEffect, useState } from "react";
import { call, send, useAction } from "./client";
import { CATEGORIES } from "./types";
import { ErrorText, Form, Modal, ModalActions, Options } from "./ui";

type Props = { onClose: () => void; onSaved: () => Promise<void> };

function useSubmit(url: string, fallback: string, props: Props) {
	const action = useAction();

	async function submit(values: Record<string, string>) {
		const body = {
			...values,
			purpose: values.purpose || undefined,
			dueAt: new Date(values.dueAt).toISOString(),
		};
		const done = await action.run(
			() => send(url, "POST", body),
			fallback,
		);
		if (!done) return;
		props.onClose();
		await props.onSaved();
	}

	return { ...action, submit };
}

export function RequestModal(props: Props) {
	const form = useSubmit(
		"/api/requests",
		"Permintaan gagal dikirim.",
		props,
	);
	return (
		<Modal
			title="Minta barang"
			subtitle={
				"Admin PT akan mencarikan asetnya, " +
				"termasuk dari PT lain"
			}
			onClose={props.onClose}
		>
			<Form onData={form.submit}>
				<ErrorText message={form.error} />
				<label>
					Jenis barang
					<select name="category" required defaultValue="">
						<option value="" disabled>
							Pilih jenis barang
						</option>
						<Options values={CATEGORIES} />
					</select>
				</label>
				<label>
					Dipakai sampai
					<input
						name="dueAt"
						type="datetime-local"
						required
					/>
				</label>
				<label>
					Keperluan
					<input
						name="purpose"
						maxLength={500}
						required
						placeholder="Contoh: HP untuk tugas lapangan"
					/>
				</label>
				<ModalActions onCancel={props.onClose} label="Kirim" />
			</Form>
		</Modal>
	);
}

type Borrowable = {
	id: string;
	code: string;
	name: string;
	companyId: string;
	company: { name: string };
};

function useBorrowable(
	onError: (message: string) => void,
	onExpired: () => void,
) {
	const [assets, setAssets] = useState<Borrowable[]>([]);
	useEffect(() => {
		void call("/api/assets/borrowable").then((result) => {
			if (result.status === 401) return onExpired();
			if (!result.ok) return onError("Daftar aset gagal dimuat.");
			setAssets(result.data.assets as Borrowable[]);
		});
	}, []);
	return assets;
}

function GroupedOptions({ assets }: { assets: Borrowable[] }) {
	const groups = new Map(
		assets.map((asset) => [asset.companyId, asset.company.name]),
	);
	return [...groups].map(([companyId, companyName]) => (
		<optgroup key={companyId} label={companyName}>
			{assets
				.filter((asset) => asset.companyId === companyId)
				.map((asset) => (
					<option key={asset.id} value={asset.id}>
						{asset.code} - {asset.name}
					</option>
				))}
		</optgroup>
	));
}

export function BorrowModal(props: Props & { onExpired: () => void }) {
	const form = useSubmit(
		"/api/borrowings",
		"Pengajuan peminjaman gagal.",
		props,
	);
	const assets = useBorrowable(form.setError, () => {
		props.onClose();
		props.onExpired();
	});
	return (
		<Modal
			title="Ajukan peminjaman"
			subtitle="Pilih aset tersedia dan tenggat pengembalian"
			onClose={props.onClose}
		>
			<Form onData={form.submit}>
				<ErrorText message={form.error} />
				<label>
					Aset
					<select name="assetId" required defaultValue="">
						<option value="">Pilih aset tersedia</option>
						<GroupedOptions assets={assets} />
					</select>
				</label>
				<label>
					Tenggat pengembalian
					<input
						name="dueAt"
						type="datetime-local"
						required
					/>
				</label>
				<label>
					Tujuan peminjaman
					<input
						name="purpose"
						placeholder="Contoh: Rapat di cabang lain"
					/>
				</label>
				<ModalActions onCancel={props.onClose} label="Ajukan" />
			</Form>
		</Modal>
	);
}
