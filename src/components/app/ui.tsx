"use client";

import { X } from "lucide-react";
import type { Status } from "./types";

const statusColor: Record<Status, string> = {
	Tersedia: "green",
	Dipakai: "blue",
	Dipinjam: "purple",
	Servis: "orange",
	Rusak: "red",
	"Dihapus buku": "gray",
};

export function StatusBadge({ status }: { status: Status }) {
	return (
		<span className={`status-badge ${statusColor[status]}`}>
			<i />
			{status}
		</span>
	);
}

type ModalProps = {
	title: string;
	subtitle: string;
	onClose: () => void;
	className?: string;
	backdrop?: string;
	children: React.ReactNode;
};

export function Modal(props: ModalProps) {
	const { onClose, className = "", backdrop = "" } = props;
	return (
		<div
			className={`modal-backdrop ${backdrop}`}
			role="presentation"
			onMouseDown={(event) =>
				event.target === event.currentTarget && onClose()
			}
		>
			<div className={`modal ${className}`}>
				<div className="modal-header">
					<div>
						<h2>{props.title}</h2>
						<p>{props.subtitle}</p>
					</div>
					<button onClick={onClose} aria-label="Tutup">
						<X size={20} />
					</button>
				</div>
				{props.children}
			</div>
		</div>
	);
}

type FormProps = {
	onData: (data: Record<string, string>) => void;
	children: React.ReactNode;
};

/** Form tanpa reload halaman; nilai field diteruskan sebagai objek. */
export function Form({ onData, children }: FormProps) {
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				const data = new FormData(event.currentTarget);
				onData(
					Object.fromEntries(data) as Record<string, string>,
				);
			}}
		>
			{children}
		</form>
	);
}

export function ErrorText({ message }: { message: string }) {
	if (!message) return null;
	return <div className="login-error">{message}</div>;
}

type ActionsProps = {
	onCancel: () => void;
	label: string;
	busy?: boolean;
	disabled?: boolean;
};

export function ModalActions(props: ActionsProps) {
	const { busy = false, disabled = false } = props;
	return (
		<div className="modal-actions">
			<button
				type="button"
				className="secondary-button"
				onClick={props.onCancel}
			>
				Batal
			</button>
			<button
				type="submit"
				className="primary-button"
				disabled={busy || disabled}
			>
				{busy ? "Menyimpan..." : props.label}
			</button>
		</div>
	);
}

type PasswordProps = { name: string; label: string; current?: boolean };

export function PasswordField(props: PasswordProps) {
	return (
		<label>
			{props.label}
			<input
				name={props.name}
				type="password"
				required
				minLength={props.current ? undefined : 10}
				maxLength={128}
				autoComplete={
					props.current ? "current-password" : "new-password"
				}
			/>
		</label>
	);
}

export function Options({ values }: { values: string[] }) {
	return values.map((value) => <option key={value}>{value}</option>);
}

export function CompanyOptions({
	companies,
}: {
	companies: { id: string; name: string }[];
}) {
	return companies.map((item) => (
		<option key={item.id} value={item.id}>
			{item.name}
		</option>
	));
}
