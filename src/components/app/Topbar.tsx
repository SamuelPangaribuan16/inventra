"use client";

import { useState } from "react";
import {
	Bell,
	ChevronDown,
	KeyRound,
	LogOut,
	Menu,
	Moon,
	Sun,
} from "lucide-react";
import { errorText, type ApiResult } from "./client";
import type { Notification } from "./summary";
import {
	DEMO_MODE,
	initials,
	type SessionUser,
	type View,
} from "./types";
import { useTheme } from "./useTheme";

const TITLES: Record<View, [string, string]> = {
	dashboard: [
		"Dashboard",
		"Ringkasan inventaris aset IT semua perusahaan",
	],
	borrowings: [
		"Peminjaman",
		"Pengajuan, persetujuan, tenggat, dan pengembalian aset",
	],
	companies: [
		"Perusahaan",
		"Kelola daftar perusahaan peserta inventaris",
	],
	users: ["Pengguna", "Kelola akun dan hak akses pengguna"],
};

function ThemeButton() {
	const { theme, toggleTheme } = useTheme();
	const dark = theme === "dark";
	const label = dark ? "Mode terang" : "Mode gelap";
	return (
		<button
			className="icon-button"
			aria-label={label}
			title={label}
			onClick={toggleTheme}
		>
			{dark ? <Sun size={18} /> : <Moon size={18} />}
		</button>
	);
}

function BellMenu({
	items,
	onClose,
}: {
	items: Notification[];
	onClose: () => void;
}) {
	return (
		<div className="bell-menu" role="menu">
			<strong>Notifikasi</strong>
			{items.map((item) => (
				<button
					key={item.key}
					role="menuitem"
					onClick={() => {
						item.run();
						onClose();
					}}
				>
					{item.text}
				</button>
			))}
			{items.length === 0 && (
				<p>Tidak ada peringatan saat ini.</p>
			)}
		</div>
	);
}

function NotificationBell({ items }: { items: Notification[] }) {
	const [open, setOpen] = useState(false);
	return (
		<div className="bell-wrap">
			<button
				className="icon-button"
				aria-label="Notifikasi"
				aria-expanded={open}
				onClick={() => setOpen((value) => !value)}
			>
				<Bell size={19} />
				{items.length > 0 && <span />}
			</button>
			{open && (
				<BellMenu
					items={items}
					onClose={() => setOpen(false)}
				/>
			)}
		</div>
	);
}

function Profile({ user }: { user: SessionUser | null }) {
	const name = user?.name ?? "";
	return (
		<div className="profile">
			<div className="avatar">{initials(name) || "--"}</div>
			<div>
				<strong>{name || "Belum login"}</strong>
				<span>Inventra account</span>
			</div>
			<ChevronDown size={16} />
		</div>
	);
}

type Props = {
	view: View;
	user: SessionUser | null;
	notifications: Notification[];
	onMenu: () => void;
	onPassword: () => void;
	onLogout: () => Promise<ApiResult>;
};

function useLogout(onLogout: Props["onLogout"]) {
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);

	async function logout() {
		setError("");
		setBusy(true);
		const result = await onLogout();
		setBusy(false);
		if (result.ok) return;
		setError(
			errorText(result, "Tidak dapat keluar. Silakan coba lagi."),
		);
	}

	return { error, busy, logout };
}

function AccountButtons({
	busy,
	onPassword,
	onLogout,
}: {
	busy: boolean;
	onPassword: () => void;
	onLogout: () => void;
}) {
	return (
		<>
			{!DEMO_MODE && (
				<button className="logout-button" onClick={onPassword}>
					<KeyRound size={15} />
					Ganti password
				</button>
			)}
			<button
				className="logout-button"
				onClick={onLogout}
				disabled={busy}
			>
				<LogOut size={15} />
				{busy ? "Keluar..." : "Keluar"}
			</button>
		</>
	);
}

export default function Topbar(props: Props) {
	const { error, busy, logout } = useLogout(props.onLogout);
	const [title, subtitle] = TITLES[props.view];
	return (
		<header className="topbar">
			<button
				className="mobile-menu"
				aria-label="Menu"
				onClick={props.onMenu}
			>
				<Menu size={21} />
			</button>
			<div>
				<h1>{title}</h1>
				<p>{subtitle}</p>
			</div>
			<div className="top-actions">
				<ThemeButton />
				<NotificationBell items={props.notifications} />
				<Profile user={props.user} />
				{props.user && (
					<AccountButtons
						busy={busy}
						onPassword={props.onPassword}
						onLogout={logout}
					/>
				)}
			</div>
			{error && (
				<div className="logout-error" role="alert">
					{error}
				</div>
			)}
		</header>
	);
}
