"use client";

import { useEffect, useState } from "react";
import { call, send } from "./client";
import type { SessionUser } from "./types";
import { useData } from "./useData";

/** Muat ulang berkala agar pengajuan baru muncul di ikon lonceng. */
function usePolling(active: boolean, load: () => Promise<void>) {
	useEffect(() => {
		if (!active) return;
		const timer = window.setInterval(() => void load(), 30000);
		return () => window.clearInterval(timer);
	}, [active]);
}

export function useSession() {
	const [user, setUser] = useState<SessionUser | null>(null);
	const [loginOpen, setLoginOpen] = useState(false);
	const [expired, setExpired] = useState(false);

	function showLogin() {
		setUser(null);
		setExpired(true);
		setLoginOpen(true);
	}

	const data = useData(showLogin);

	function expire() {
		data.assets.setSelected(null);
		showLogin();
	}
	usePolling(user !== null, data.borrowing.load);

	function signIn(next: SessionUser) {
		setUser(next);
		setExpired(false);
		setLoginOpen(false);
		data.loadAll();
	}

	useEffect(() => {
		void call("/api/auth/me").then((result) => {
			if (result.ok && result.data?.user)
				signIn(result.data.user);
			else setLoginOpen(true);
		});
	}, []);

	async function logout() {
		const result = await send("/api/auth/logout", "POST");
		if (!result.ok) return result;
		setUser(null);
		data.clearAll();
		setExpired(false);
		setLoginOpen(true);
		return result;
	}

	return { user, loginOpen, expired, data, signIn, logout, expire };
}
