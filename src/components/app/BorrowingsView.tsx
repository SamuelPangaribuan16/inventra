"use client";

import { PackagePlus, Users } from "lucide-react";
import AssetRequests, {
	type AssetRequestItem,
} from "@/components/AssetRequests";
import { errorText, send } from "./client";
import { formatDate, type Borrowing, type SessionUser } from "./types";

type Props = {
	user: SessionUser | null;
	borrowings: Borrowing[];
	requests: AssetRequestItem[];
	onRequest: () => void;
	onBorrow: () => void;
	onReload: () => Promise<void>;
	onChanged: () => Promise<void>;
	onError: (message: string) => void;
};

const STATUS_TEXT: Record<Borrowing["status"], string> = {
	PENDING: "Menunggu",
	OWNER_APPROVED: "Menunggu ACC",
	APPROVED: "Disetujui",
	OVERDUE: "Terlambat",
	REJECTED: "Ditolak",
	RETURNED: "Kembali",
};

type Flag = "canDecide" | "canCancel" | "canConfirm" | "canReturn";
type Decision = { action: string; condition?: string };
type Button = [Flag, string, "primary" | "secondary", Decision];

const reject = { action: "REJECT" };
const back = (condition: string) => ({ action: "RETURN", condition });

const BUTTONS: Button[] = [
	["canDecide", "Tolak", "secondary", reject],
	["canDecide", "Setujui", "primary", { action: "APPROVE" }],
	["canCancel", "Batalkan", "secondary", reject],
	["canConfirm", "ACC peminjaman", "primary", { action: "CONFIRM" }],
	["canReturn", "Rusak", "secondary", back("DAMAGED")],
	["canReturn", "Servis", "secondary", back("IN_SERVICE")],
	["canReturn", "Kembalikan", "primary", back("AVAILABLE")],
];

type CardProps = {
	borrowing: Borrowing;
	onDecide: (id: string, decision: Decision) => void;
};

function Actions({ borrowing, onDecide }: CardProps) {
	const tone = borrowing.status.toLowerCase();
	return (
		<div className="borrowing-actions">
			<span className={`borrow-status ${tone}`}>
				{STATUS_TEXT[borrowing.status]}
			</span>
			{BUTTONS.filter(([flag]) => borrowing[flag]).map(
				([, label, kind, decision]) => (
					<button
						key={label}
						className={`${kind}-button`}
						onClick={() => onDecide(borrowing.id, decision)}
					>
						{label}
					</button>
				),
			)}
		</div>
	);
}

function Borrower({ borrowing }: { borrowing: Borrowing }) {
	const { name, company } = borrowing.borrower;
	return (
		<strong>
			{name}
			{company ? ` (${company.name})` : ""}
		</strong>
	);
}

function Card({ borrowing, onDecide }: CardProps) {
	const { asset } = borrowing;
	return (
		<article className="borrowing-card">
			<div className="borrowing-main">
				<strong>{asset.name}</strong>
				<span>
					{asset.code} - milik {asset.company.name}
				</span>
				<p>{borrowing.purpose || "Tanpa tujuan peminjaman"}</p>
			</div>
			<div className="borrowing-meta">
				<span>Peminjam</span>
				<Borrower borrowing={borrowing} />
				<span>Tenggat</span>
				<strong>{formatDate(borrowing.dueAt)}</strong>
			</div>
			<Actions borrowing={borrowing} onDecide={onDecide} />
		</article>
	);
}

function Header(props: Props) {
	const role = props.user?.role;
	return (
		<div className="panel-header">
			<div>
				<h2>Daftar peminjaman</h2>
				<p>{props.borrowings.length} pengajuan ditemukan</p>
			</div>
			{role !== "MANAGEMENT" && (
				<div className="header-actions">
					{role === "EMPLOYEE" && (
						<button
							className="secondary-button"
							onClick={props.onRequest}
						>
							<PackagePlus size={17} />
							Minta barang
						</button>
					)}
					<button
						className="primary-button"
						onClick={props.onBorrow}
					>
						<Users size={17} />
						Ajukan peminjaman
					</button>
				</div>
			)}
		</div>
	);
}

export default function BorrowingsView(props: Props) {
	async function decide(id: string, decision: Decision) {
		const url = `/api/borrowings/${id}`;
		const result = await send(url, "PATCH", decision);
		if (!result.ok) {
			props.onError(
				errorText(result, "Peminjaman gagal diproses."),
			);
		}
		await props.onChanged();
	}

	return (
		<section className="panel">
			<Header {...props} />
			<AssetRequests
				requests={props.requests}
				onChanged={props.onReload}
			/>
			<div className="borrowing-list">
				{props.borrowings.map((borrowing) => (
					<Card
						key={borrowing.id}
						borrowing={borrowing}
						onDecide={decide}
					/>
				))}
				{props.borrowings.length === 0 && (
					<div className="empty-state">
						Belum ada pengajuan peminjaman.
					</div>
				)}
			</div>
		</section>
	);
}
