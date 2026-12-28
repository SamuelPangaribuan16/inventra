"use client";

import { KeyRound, UserRound } from "lucide-react";
import { send, useAction } from "./client";
import {
	DEMO_MODE,
	initials,
	isAdmin,
	type ManagedUser,
	type SessionUser,
} from "./types";

const ROLE_TEXT: Record<ManagedUser["role"], string> = {
	SUPER_ADMIN: "Super Admin",
	ADMIN_PT: "Admin PT",
	EMPLOYEE: "Karyawan",
	MANAGEMENT: "Manajemen",
};

function canResetPassword(
	user: SessionUser | null,
	target: ManagedUser,
) {
	if (!user || target.id === user.id) return false;
	if (user.role === "SUPER_ADMIN") return true;
	return user.role === "ADMIN_PT" && target.role === "EMPLOYEE";
}

type CardProps = {
	user: SessionUser | null;
	target: ManagedUser;
	onApprove: (id: string) => void;
	onReset: (target: ManagedUser) => void;
};

function Controls({ user, target, onApprove, onReset }: CardProps) {
	const pending = !target.active && target.role === "EMPLOYEE";
	const resettable = canResetPassword(user, target);
	return (
		<div className="user-controls">
			<span
				className={
					target.active
						? "user-state active"
						: "user-state pending"
				}
			>
				{target.active ? "Aktif" : "Menunggu persetujuan"}
			</span>
			{!DEMO_MODE && pending && (
				<button
					className="primary-button"
					onClick={() => onApprove(target.id)}
				>
					Setujui
				</button>
			)}
			{!DEMO_MODE && resettable && (
				<button
					className="secondary-button small"
					onClick={() => onReset(target)}
				>
					<KeyRound size={13} />
					Reset password
				</button>
			)}
		</div>
	);
}

function Card(props: CardProps) {
	const { target } = props;
	return (
		<article className="management-card user-card">
			<div className="avatar">{initials(target.name)}</div>
			<div>
				<strong>{target.name}</strong>
				<span>{target.email}</span>
			</div>
			<span className="role-badge">{ROLE_TEXT[target.role]}</span>
			<small>{target.company?.name || "Semua PT"}</small>
			<Controls {...props} />
		</article>
	);
}

type Props = {
	user: SessionUser | null;
	users: ManagedUser[];
	onAdd: () => void;
	onReset: (target: ManagedUser) => void;
	onChanged: () => Promise<void>;
};

function Header({ user, users, onAdd }: Props) {
	return (
		<div className="panel-header">
			<div>
				<h2>Daftar pengguna</h2>
				<p>{users.length} akun terdaftar</p>
			</div>
			{!DEMO_MODE && isAdmin(user) && (
				<div className="header-actions">
					<button className="primary-button" onClick={onAdd}>
						<UserRound size={17} />
						Tambah pengguna
					</button>
				</div>
			)}
		</div>
	);
}

export default function UsersView(props: Props) {
	const action = useAction();

	async function approve(id: string) {
		const done = await action.run(
			() =>
				send(`/api/users/${id}`, "PATCH", {
					action: "APPROVE",
				}),
			"Akun tidak dapat disetujui.",
		);
		if (done) await props.onChanged();
	}

	return (
		<section className="panel">
			<Header {...props} />
			{action.error && (
				<div className="management-error">{action.error}</div>
			)}
			<div className="management-list">
				{props.users.map((target) => (
					<Card
						key={target.id}
						user={props.user}
						target={target}
						onApprove={approve}
						onReset={props.onReset}
					/>
				))}
				{props.users.length === 0 && (
					<div className="empty-state">
						Belum ada pengguna yang dapat dikelola.
					</div>
				)}
			</div>
		</section>
	);
}
