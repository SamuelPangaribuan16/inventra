"use client";

import { useState } from "react";
import { X } from "lucide-react";
import AssetDetail from "./AssetDetail";
import AuthModal from "./AuthModal";
import Content from "./Content";
import Dialogs, { type Dialog } from "./Dialogs";
import Sidebar from "./Sidebar";
import { getNotifications, getWarnings } from "./summary";
import Topbar from "./Topbar";
import { DEMO_MODE, type View } from "./types";
import { useFilters, useNow } from "./useFilters";
import { useSession } from "./useSession";

function Banners({
	notice,
	onDismiss,
}: {
	notice: string;
	onDismiss: () => void;
}) {
	return (
		<>
			{DEMO_MODE && (
				<div className="demo-banner" role="note">
					Mode demo: data contoh. Pendaftaran, pengelolaan
					akun, dan unggah lampiran dimatikan.
				</div>
			)}
			{notice && (
				<div className="notice-bar" role="status">
					<span>{notice}</span>
					<button
						type="button"
						onClick={onDismiss}
						aria-label="Tutup pemberitahuan"
					>
						<X size={15} />
					</button>
				</div>
			)}
		</>
	);
}

function useWorkspace() {
	const session = useSession();
	const now = useNow();
	const [view, setView] = useState<View>("dashboard");
	const [dialog, setDialog] = useState<Dialog | null>(null);
	const [notice, setNotice] = useState("");
	const { assets, borrowing } = session.data;
	const filters = useFilters(assets.assets, now);
	const warnings = getWarnings(
		assets.assets,
		borrowing.borrowings,
		now,
	);
	const notifications = getNotifications(
		borrowing.requests,
		borrowing.borrowings,
		warnings,
		{ view: setView, quick: (quick) => filters.update({ quick }) },
	);

	async function logout() {
		const result = await session.logout();
		if (result.ok) setView("dashboard");
		return result;
	}

	return {
		session,
		view,
		setView,
		dialog,
		setDialog,
		notice,
		setNotice,
		filters,
		warnings,
		notifications,
		logout,
	};
}

type Workspace = ReturnType<typeof useWorkspace>;

function Main({
	space,
	onMenu,
}: {
	space: Workspace;
	onMenu: () => void;
}) {
	const { session } = space;
	return (
		<main>
			<Topbar
				view={space.view}
				user={session.user}
				notifications={space.notifications}
				onMenu={onMenu}
				onPassword={() => space.setDialog({ kind: "password" })}
				onLogout={space.logout}
			/>
			<Banners
				notice={space.notice}
				onDismiss={() => space.setNotice("")}
			/>
			<section className="content">
				<Content
					view={space.view}
					user={session.user}
					data={session.data}
					filters={space.filters}
					warnings={space.warnings}
					onView={space.setView}
					onDialog={space.setDialog}
					onNotice={space.setNotice}
				/>
			</section>
		</main>
	);
}

function Overlays({ space }: { space: Workspace }) {
	const { session, dialog } = space;
	const { assets, users } = session.data;
	return (
		<>
			{session.loginOpen && (
				<AuthModal
					expired={session.expired}
					onSignIn={session.signIn}
				/>
			)}
			{dialog && (
				<Dialogs
					dialog={dialog}
					user={session.user}
					data={session.data}
					onClose={() => space.setDialog(null)}
					onNotice={space.setNotice}
					onExpired={session.expire}
				/>
			)}
			{assets.selected && (
				<AssetDetail
					key={assets.selected.id}
					asset={assets.selected}
					user={session.user}
					users={users.users}
					onClose={() => assets.setSelected(null)}
					onChanged={assets.load}
					onExpired={session.expire}
				/>
			)}
		</>
	);
}

export default function InventraApp() {
	const space = useWorkspace();
	const [menuOpen, setMenuOpen] = useState(false);
	return (
		<div className="app-shell">
			{menuOpen && (
				<button
					className="sidebar-overlay"
					aria-label="Tutup menu"
					onClick={() => setMenuOpen(false)}
				/>
			)}
			<Sidebar
				open={menuOpen}
				view={space.view}
				assetCount={space.session.data.assets.assets.length}
				onView={space.setView}
			/>
			<Main space={space} onMenu={() => setMenuOpen(true)} />
			<Overlays space={space} />
		</div>
	);
}
