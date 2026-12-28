"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Printer } from "lucide-react";

type Props = {
	assetId: string;
	code: string;
	name: string;
	company: string;
};

export function assetLink(assetId: string) {
	const id = encodeURIComponent(assetId);
	return `${window.location.origin}/?asset=${id}`;
}

const ENTITIES: Record<string, string> = {
	"&": "&amp;",
	"<": "&lt;",
	">": "&gt;",
	'"': "&quot;",
	"'": "&#39;",
};

function esc(value: string) {
	return value.replace(/[&<>"']/g, (char) => ENTITIES[char]);
}

const LABEL_CSS = [
	"body{font-family:Arial,sans-serif;margin:0;display:grid;",
	"place-items:center;height:100vh}",
	".label{border:2px solid #17213a;border-radius:10px;",
	"padding:14px 18px;text-align:center;width:240px}",
	"img{width:200px;height:200px}",
	"h1{font-size:18px;margin:8px 0 2px}",
	"p{margin:2px 0;font-size:12px;color:#444}",
].join("");

/** Dokumen cetak; semua teks dari data di-escape. */
function labelHtml(
	dataUrl: string,
	code: string,
	name: string,
	company: string,
) {
	return [
		`<!doctype html><title>Label ${esc(code)}</title>`,
		`<style>${LABEL_CSS}</style>`,
		`<div class="label"><img src="${dataUrl}" alt="QR">`,
		`<h1>${esc(code)}</h1><p>${esc(name)}</p>`,
		`<p>${esc(company)}</p></div>`,
		"<script>window.onload=function(){window.print()}</script>",
	].join("");
}

/** QR code yang mengarah ke detail aset, dengan tombol cetak label. */
export default function QrLabel({
	assetId,
	code,
	name,
	company,
}: Props) {
	const [dataUrl, setDataUrl] = useState("");

	useEffect(() => {
		let cancelled = false;
		QRCode.toDataURL(assetLink(assetId), {
			margin: 1,
			width: 240,
			errorCorrectionLevel: "M",
		})
			.then((url) => {
				if (!cancelled) setDataUrl(url);
			})
			.catch(() => {
				if (!cancelled) setDataUrl("");
			});
		return () => {
			cancelled = true;
		};
	}, [assetId]);

	function printLabel() {
		if (!dataUrl) return;
		const popup = window.open("", "_blank", "width=420,height=520");
		if (!popup) return;
		popup.document.write(labelHtml(dataUrl, code, name, company));
		popup.document.close();
	}

	return (
		<div className="qr-box">
			{/* Data URL dari QR, tidak perlu optimasi next/image. */}
			{dataUrl ? (
				// eslint-disable-next-line @next/next/no-img-element
				<img
					src={dataUrl}
					alt={`QR code ${code}`}
					width={96}
					height={96}
				/>
			) : (
				<div className="qr-placeholder" />
			)}
			<div>
				<strong>Label QR aset</strong>
				<span>
					Scan untuk membuka detail aset ini (perlu login).
				</span>
				<button
					type="button"
					className="secondary-button"
					onClick={printLabel}
					disabled={!dataUrl}
				>
					<Printer size={14} />
					Cetak label
				</button>
			</div>
		</div>
	);
}
