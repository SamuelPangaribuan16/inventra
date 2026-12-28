"use client";

import { send, useAction } from "./client";
import type { ManagedUser } from "./types";
import {
	ErrorText,
	Form,
	Modal,
	ModalActions,
	PasswordField,
} from "./ui";

export function PasswordModal({
	onClose,
	onDone,
}: {
	onClose: () => void;
	onDone: (message: string) => void;
}) {
	const action = useAction();

	async function change(values: Record<string, string>) {
		const done = await action.run(
			() => send("/api/auth/password", "POST", values),
			"Password gagal diganti.",
		);
		if (!done) return;
		onClose();
		onDone(done.data?.message || "Password berhasil diganti.");
	}

	return (
		<Modal
			title="Ganti password"
			subtitle="Sesi di perangkat lain akan berakhir"
			onClose={onClose}
		>
			<Form onData={change}>
				<ErrorText message={action.error} />
				<PasswordField
					name="currentPassword"
					label="Password saat ini"
					current
				/>
				<PasswordField
					name="newPassword"
					label="Password baru"
				/>
				<PasswordField
					name="confirmPassword"
					label="Konfirmasi password baru"
				/>
				<p className="form-hint">
					Minimal 10 karakter dan berbeda dari password saat
					ini.
				</p>
				<ModalActions
					onCancel={onClose}
					label="Ganti password"
					busy={action.busy}
				/>
			</Form>
		</Modal>
	);
}

export function ResetModal({
	target,
	onClose,
	onDone,
}: {
	target: ManagedUser;
	onClose: () => void;
	onDone: (message: string) => void;
}) {
	const action = useAction();

	async function reset({ newPassword }: Record<string, string>) {
		const body = { action: "RESET_PASSWORD", newPassword };
		const done = await action.run(
			() => send(`/api/users/${target.id}`, "PATCH", body),
			"Password gagal direset.",
		);
		if (!done) return;
		onDone(
			`Password ${target.name} direset. ` +
				"Sampaikan password baru lewat kanal yang aman.",
		);
		onClose();
	}

	return (
		<Modal
			title="Reset password"
			subtitle={`${target.name} · ${target.email}`}
			onClose={onClose}
		>
			<Form onData={reset}>
				<ErrorText message={action.error} />
				<PasswordField
					name="newPassword"
					label="Password baru"
				/>
				<p className="form-hint">
					Pengguna akan keluar dari semua perangkat. Sampaikan
					password baru lewat kanal yang aman, dan minta
					pengguna menggantinya setelah masuk.
				</p>
				<ModalActions
					onCancel={onClose}
					label="Reset password"
					busy={action.busy}
				/>
			</Form>
		</Modal>
	);
}
