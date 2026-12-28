"use client";

import { useEffect, useSyncExternalStore } from "react";

type Theme = "light" | "dark";

function readTheme(): Theme {
	return document.documentElement.dataset.theme === "dark"
		? "dark"
		: "light";
}

function subscribeTheme(callback: () => void) {
	window.addEventListener("inventra-theme", callback);
	return () => window.removeEventListener("inventra-theme", callback);
}

function applyTheme(next: Theme) {
	document.documentElement.dataset.theme = next;
	window.dispatchEvent(new Event("inventra-theme"));
}

function preferredTheme(): Theme {
	const stored = window.localStorage.getItem("inventra-theme");
	if (stored === "dark" || stored === "light") return stored;
	const query = "(prefers-color-scheme: dark)";
	return window.matchMedia(query).matches ? "dark" : "light";
}

export function useTheme() {
	const theme = useSyncExternalStore(
		subscribeTheme,
		readTheme,
		() => "light" as const,
	);

	useEffect(() => {
		applyTheme(preferredTheme());
	}, []);

	function toggleTheme() {
		const next = theme === "dark" ? "light" : "dark";
		applyTheme(next);
		window.localStorage.setItem("inventra-theme", next);
	}

	return { theme, toggleTheme };
}
