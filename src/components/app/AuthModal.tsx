"use client";

import { useState } from "react";
import { Laptop } from "lucide-react";
import { call, errorText, send, useAction } from "./client";
import { DEMO_MODE, type Company, type SessionUser } from "./types";
import { CompanyOptions, ErrorText, Form, PasswordField } from "./ui";

type LoginProps = {
	expired: boolean;
	success: string;
	onSignIn: (user: SessionUser) => void;
	onRegister: () => void;
};

const EXPIRED = "Sesi berakhir. Silakan masuk kembali.";

function LoginForm(props: LoginProps) {
	const action = useAction();
	const [tried, setTried] = useState(false);

	async function login(values: Record<string, string>) {
		setTried(true);
		const done = await action.run(
			() => send("/api/auth/login", "POST", values),
			"Login gagal.",
		);
		if (done) props.onSignIn(done.data.user);
	}

	const notice = props.expired && !tried ? EXPIRED : "";
	return (
		<Form onData={login}>
			<h2>Masuk ke akun</h2>
			<p>Masukkan email dan password akun Anda.</p>
			{props.success && (
				<div className="registration-success">
					{props.success}
				</div>
			)}
			<ErrorText message={action.error || notice} />
			<label>
				Email
				<input
					name="email"
					type="email"
					required
					autoComplete="username"
				/>
			</label>
			<label>
				Password
				<input
					name="password"
					type="password"
					required
					autoComplete="current-password"
				/>
			</label>
			<button
				type="submit"
				className="primary-button login-submit"
			>
				Masuk
			</button>
			{!DEMO_MODE && (
				<button
					type="button"
					className="auth-switch"
					onClick={props.onRegister}
				>
					Belum punya akun? Daftar sebagai karyawan
				</button>
			)}
		</Form>
	);
}

type RegisterProps = {
	companies: Company[];
	loadError: string;
	onDone: (message: string) => void;
	onBack: () => void;
};

function IdentityFields({ companies }: { companies: Company[] }) {
	return (
		<>
			<label>
				Nama lengkap
				<input
					name="name"
					required
					minLength={2}
					maxLength={120}
					autoComplete="name"
				/>
			</label>
			<label>
				Email
				<input
					name="email"
					type="email"
					required
					autoComplete="email"
				/>
			</label>
			<label>
				Perusahaan
				<select name="companyId" required defaultValue="">
					<option value="" disabled>
						Pilih PT
					</option>
					<CompanyOptions companies={companies} />
				</select>
			</label>
		</>
	);
}

function RegisterForm(props: RegisterProps) {
	const action = useAction();

	async function register(values: Record<string, string>) {
		const done = await action.run(
			() => send("/api/auth/register", "POST", values),
			"Pendaftaran gagal.",
		);
		if (done) props.onDone(done.data.message);
	}

	return (
		<Form onData={register}>
			<h2>Daftar akun karyawan</h2>
			<p>
				Akun baru perlu disetujui Admin PT sebelum dapat
				digunakan.
			</p>
			<ErrorText message={action.error || props.loadError} />
			<IdentityFields companies={props.companies} />
			<PasswordField name="password" label="Password" />
			<PasswordField
				name="confirmPassword"
				label="Konfirmasi password"
			/>
			<button
				type="submit"
				className="primary-button login-submit"
				disabled={props.companies.length === 0}
			>
				Daftar
			</button>
			<button
				type="button"
				className="auth-switch"
				onClick={props.onBack}
			>
				Kembali ke login
			</button>
		</Form>
	);
}

function useRegistration() {
	const [mode, setMode] = useState<"login" | "register">("login");
	const [companies, setCompanies] = useState<Company[]>([]);
	const [loadError, setLoadError] = useState("");
	const [success, setSuccess] = useState("");

	async function begin() {
		setLoadError("");
		setSuccess("");
		setMode("register");
		const result = await call("/api/auth/register");
		if (result.ok) {
			setCompanies(result.data.companies);
			return;
		}
		setLoadError(
			errorText(result, "Daftar perusahaan tidak dapat dimuat."),
		);
	}

	function finish(message: string) {
		setSuccess(message);
		setMode("login");
	}

	const back = () => setMode("login");
	return { mode, companies, loadError, success, begin, finish, back };
}

export default function AuthModal({
	expired,
	onSignIn,
}: {
	expired: boolean;
	onSignIn: (user: SessionUser) => void;
}) {
	const registration = useRegistration();
	return (
		<div className="modal-backdrop login-backdrop">
			<div className="modal login-modal">
				<div className="login-brand">
					<div className="brand-mark">
						<Laptop size={20} />
					</div>
					<div>
						<strong>Inventra</strong>
						<span>Inventaris Aset IT</span>
					</div>
				</div>
				{registration.mode === "login" ? (
					<LoginForm
						expired={expired}
						success={registration.success}
						onSignIn={onSignIn}
						onRegister={registration.begin}
					/>
				) : (
					<RegisterForm
						companies={registration.companies}
						loadError={registration.loadError}
						onDone={registration.finish}
						onBack={registration.back}
					/>
				)}
			</div>
		</div>
	);
}
