"use client";

import { send, useAction } from "./client";
import type { Company, SessionUser } from "./types";
import {
	CompanyOptions,
	ErrorText,
	Form,
	Modal,
	ModalActions,
} from "./ui";

type Props = { onClose: () => void; onSaved: () => Promise<void> };

/** Kirim data baru; tutup dan muat ulang bila berhasil. */
function useCreate(url: string, fallback: string, props: Props) {
	const action = useAction();

	async function create(body: Record<string, string | undefined>) {
		const done = await action.run(
			() => send(url, "POST", body),
			fallback,
		);
		if (!done) return;
		props.onClose();
		await props.onSaved();
	}

	return { ...action, create };
}

export function CompanyModal(props: Props) {
	const form = useCreate(
		"/api/companies",
		"Gagal menambah perusahaan.",
		props,
	);
	return (
		<Modal
			title="Tambah perusahaan"
			subtitle="Daftarkan PT baru ke sistem"
			onClose={props.onClose}
		>
			<Form
				onData={(values) =>
					form.create({
						...values,
						city: values.city || undefined,
					})
				}
			>
				<ErrorText message={form.error} />
				<label>
					Nama perusahaan
					<input
						name="name"
						required
						placeholder="Contoh: PT Nusantara Sejahtera"
					/>
				</label>
				<div className="form-grid">
					<label>
						Kode PT
						<input
							name="code"
							required
							maxLength={8}
							placeholder="Contoh: NSA"
						/>
					</label>
					<label>
						Kota
						<input
							name="city"
							placeholder="Contoh: Jakarta"
						/>
					</label>
				</div>
				<ModalActions onCancel={props.onClose} label="Simpan" />
			</Form>
		</Modal>
	);
}

type UserProps = Props & {
	user: SessionUser | null;
	companies: Company[];
};

function RoleFields({ user, companies }: UserProps) {
	const isSuper = user?.role === "SUPER_ADMIN";
	return (
		<div className="form-grid">
			<label>
				Peran
				<select name="role" required defaultValue="EMPLOYEE">
					{isSuper && (
						<>
							<option value="SUPER_ADMIN">
								Super Admin
							</option>
							<option value="ADMIN_PT">Admin PT</option>
						</>
					)}
					<option value="EMPLOYEE">Karyawan</option>
					{isSuper && (
						<option value="MANAGEMENT">Manajemen</option>
					)}
				</select>
			</label>
			<label>
				Perusahaan
				<select name="companyId">
					{user?.role === "ADMIN_PT" ? (
						<option value="">PT sendiri</option>
					) : (
						<>
							<option value="">Pilih PT</option>
							<CompanyOptions companies={companies} />
						</>
					)}
				</select>
			</label>
		</div>
	);
}

export function UserModal(props: UserProps) {
	const form = useCreate(
		"/api/users",
		"Gagal menambah pengguna.",
		props,
	);
	return (
		<Modal
			title="Tambah pengguna"
			subtitle="Buat akun dengan peran dan cakupan PT"
			onClose={props.onClose}
		>
			<Form
				onData={(values) =>
					form.create({
						...values,
						companyId: values.companyId || undefined,
					})
				}
			>
				<ErrorText message={form.error} />
				<label>
					Nama lengkap
					<input name="name" required minLength={2} />
				</label>
				<label>
					Email
					<input name="email" type="email" required />
				</label>
				<label>
					Password
					<input
						name="password"
						type="password"
						required
						minLength={10}
					/>
				</label>
				<RoleFields {...props} />
				<ModalActions onCancel={props.onClose} label="Simpan" />
			</Form>
		</Modal>
	);
}
