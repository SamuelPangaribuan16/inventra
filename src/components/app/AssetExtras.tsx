"use client";

import { useEffect, useState } from "react";
import { ArrowDownToLine } from "lucide-react";
import { call } from "./client";
import type { Asset } from "./types";

type Attachment = {
	id: string;
	name: string;
	size: number;
	createdAt: string;
	downloadUrl: string;
};

type HistoryItem = {
	id: string;
	action: string;
	notes: string | null;
	createdAt: string;
	actor: { name: string } | null;
};

const ACTION_LABELS: Record<string, string> = {
	CREATED: "Aset ditambahkan",
	UPDATED: "Data aset diperbarui",
	ASSIGNED: "Aset diserahkan",
	RETURNED: "Aset dikembalikan",
	BORROW_REQUESTED: "Peminjaman diajukan",
	BORROW_APPROVED: "Peminjaman disetujui",
	BORROW_REJECTED: "Peminjaman ditolak",
	BORROW_RETURNED: "Aset dikembalikan dari peminjaman",
	DAMAGED: "Aset dilaporkan rusak",
	SERVICED: "Aset dikirim ke servis",
	RETIRED: "Aset dihapus buku",
};

const ACCEPT = [
	".jpg",
	".jpeg",
	".png",
	".webp",
	".pdf",
	"image/jpeg",
	"image/png",
	"image/webp",
	"application/pdf",
].join(",");

function useAttachments(asset: Asset) {
	const [items, setItems] = useState<Attachment[]>([]);
	const [loading, setLoading] = useState(false);
	const base = `/api/assets/${asset.id}/attachments`;

	async function load() {
		setLoading(true);
		const result = await call(base);
		const list = result.ok ? result.data.attachments : [];
		setItems(list as Attachment[]);
		setLoading(false);
	}

	async function upload(file: File) {
		setLoading(true);
		const body = new FormData();
		body.set("file", file);
		body.set("name", file.name);
		const result = await call(base, { method: "POST", body });
		if (result.ok) await load();
		setLoading(false);
	}

	async function remove(id: string) {
		const result = await call(`${base}/${id}`, {
			method: "DELETE",
		});
		if (result.ok) await load();
	}

	useEffect(() => {
		const first = window.setTimeout(() => void load());
		return () => window.clearTimeout(first);
	}, [asset]);

	return { items, loading, upload, remove };
}

function Attachment({
	item,
	canEdit,
	onRemove,
}: {
	item: Attachment;
	canEdit: boolean;
	onRemove: (id: string) => void;
}) {
	const size = Math.max(1, Math.round(item.size / 1024));
	const date = new Date(item.createdAt).toLocaleDateString("id-ID");
	return (
		<div className="attachment-row">
			<div>
				<strong>{item.name}</strong>
				<span>
					{size} KB - {date}
				</span>
			</div>
			<a href={item.downloadUrl}>Unduh</a>
			{canEdit && (
				<button type="button" onClick={() => onRemove(item.id)}>
					Hapus
				</button>
			)}
		</div>
	);
}

function UploadButton({ onFile }: { onFile: (file: File) => void }) {
	return (
		<label className="attachment-upload">
			<input
				type="file"
				accept={ACCEPT}
				onChange={(event) => {
					const file = event.target.files?.[0];
					if (file) onFile(file);
					event.target.value = "";
				}}
			/>
			<ArrowDownToLine size={15} /> Unggah lampiran
		</label>
	);
}

export function Attachments({
	asset,
	canEdit,
}: {
	asset: Asset;
	canEdit: boolean;
}) {
	const { items, loading, upload, remove } = useAttachments(asset);
	const none = items.length === 0 && !loading;
	return (
		<>
			<div className="history-title">
				<strong>Lampiran aset</strong>
				<span>
					{loading ? "Memuat..." : `${items.length} file`}
				</span>
			</div>
			<div className="attachment-section">
				{canEdit && <UploadButton onFile={upload} />}
				{items.map((item) => (
					<Attachment
						key={item.id}
						item={item}
						canEdit={canEdit}
						onRemove={remove}
					/>
				))}
				{none && (
					<p className="attachment-empty">
						Belum ada foto atau nota untuk aset ini.
					</p>
				)}
			</div>
		</>
	);
}

/** Dimuat ulang tiap 15 detik selama detail aset terbuka. */
function useHistory(asset: Asset, onExpired: () => void) {
	const [items, setItems] = useState<HistoryItem[]>([]);
	const [loading, setLoading] = useState(false);

	async function load() {
		setLoading(true);
		const result = await call(`/api/assets/${asset.id}/history`);
		setLoading(false);
		if (result.status === 401) return onExpired();
		const list = result.ok ? result.data.history : [];
		setItems(list as HistoryItem[]);
	}

	useEffect(() => {
		const first = window.setTimeout(() => void load());
		const timer = window.setInterval(() => void load(), 15000);
		return () => {
			window.clearTimeout(first);
			window.clearInterval(timer);
		};
	}, [asset]);

	return { items, loading };
}

function Entry({ item }: { item: HistoryItem }) {
	const actor = item.actor?.name;
	const when = new Date(item.createdAt).toLocaleString("id-ID", {
		day: "numeric",
		month: "short",
		year: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
	return (
		<div className="timeline">
			<i />
			<div>
				<strong>
					{ACTION_LABELS[item.action] || item.action}
				</strong>
				<p>
					{item.notes || `Dicatat oleh ${actor || "Sistem"}`}
				</p>
				<small>
					{actor ? `${actor} - ` : ""}
					{when}
				</small>
			</div>
		</div>
	);
}

export function History({
	asset,
	onExpired,
}: {
	asset: Asset;
	onExpired: () => void;
}) {
	const { items, loading } = useHistory(asset, onExpired);
	const none = items.length === 0 && !loading;
	return (
		<>
			<div className="history-title">
				<strong>Riwayat terakhir</strong>
				<span>
					{loading ? "Memuat..." : "Diperbarui otomatis"}
				</span>
			</div>
			{none && (
				<div className="timeline empty-timeline">
					<div>
						<strong>Belum ada riwayat</strong>
						<p>Perubahan aset akan tercatat di sini.</p>
					</div>
				</div>
			)}
			{items.map((item) => (
				<Entry key={item.id} item={item} />
			))}
		</>
	);
}
