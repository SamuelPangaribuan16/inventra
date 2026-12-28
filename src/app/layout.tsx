import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
	variable: "--font-geist-sans",
	subsets: ["latin"],
});

const geistMono = Geist_Mono({
	variable: "--font-geist-mono",
	subsets: ["latin"],
});

export const metadata: Metadata = {
	title: "Inventra - Inventaris Aset IT",
	description: "Sistem inventaris aset IT multi-perusahaan",
};

const bodyFonts = [
	geistSans.variable,
	geistMono.variable,
	"h-full antialiased",
].join(" ");

export default function RootLayout({ children }: LayoutProps<"/">) {
	return (
		<html lang="en" className={bodyFonts}>
			<body className="min-h-full flex flex-col">{children}</body>
		</html>
	);
}
