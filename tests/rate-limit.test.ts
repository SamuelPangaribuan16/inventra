import { test } from "node:test";
import assert from "node:assert/strict";
import {
	blockedFor,
	getClientIp,
	recordHit,
	resetKey,
	MINUTE,
} from "../src/lib/rate-limit";

const key = () => `unit:${Math.random().toString(36).slice(2)}`;

test("belum diblokir sebelum mencapai batas", () => {
	const k = key();
	const t = 1_000_000;
	for (let i = 0; i < 4; i++) recordHit(k, 15 * MINUTE, t);
	assert.equal(blockedFor(k, 5, t), null);
});

test(
	"diblokir tepat saat mencapai batas, dengan sisa " + "waktu",
	() => {
		const k = key();
		const t = 1_000_000;
		for (let i = 0; i < 5; i++) recordHit(k, 15 * MINUTE, t);
		assert.equal(blockedFor(k, 5, t), 900);
		assert.equal(blockedFor(k, 5, t + 10 * MINUTE), 300);
	},
);

test(
	"jendela kedaluwarsa membuka blokir dan " + "menghitung ulang",
	() => {
		const k = key();
		const t = 1_000_000;
		for (let i = 0; i < 5; i++) recordHit(k, MINUTE, t);
		assert.ok(blockedFor(k, 5, t + 30_000));
		assert.equal(blockedFor(k, 5, t + MINUTE + 1), null);
		recordHit(k, MINUTE, t + MINUTE + 1);
		assert.equal(blockedFor(k, 5, t + MINUTE + 2), null);
	},
);

test("resetKey menghapus hitungan", () => {
	const k = key();
	for (let i = 0; i < 5; i++) recordHit(k, MINUTE);
	assert.ok(blockedFor(k, 5));
	resetKey(k);
	assert.equal(blockedFor(k, 5), null);
});

test("kunci berbeda tidak saling memengaruhi", () => {
	const a = key();
	const b = key();
	for (let i = 0; i < 5; i++) recordHit(a, MINUTE);
	assert.ok(blockedFor(a, 5));
	assert.equal(blockedFor(b, 5), null);
});

test(
	"IP klien diambil dari entri paling kanan " +
		"X-Forwarded-For (tidak bisa dipalsukan klien)",
	() => {
		const request = new Request("http://x.test", {
			headers: { "x-forwarded-for": "6.6.6.6, 203.0.113.9" },
		});
		assert.equal(getClientIp(request), "203.0.113.9");
	},
);

test(
	"IP klien memakai X-Real-IP jika tidak ada " +
		"X-Forwarded-For, dan 'unknown' jika tidak ada " +
		"keduanya",
	() => {
		assert.equal(
			getClientIp(
				new Request("http://x.test", {
					headers: { "x-real-ip": "198.51.100.4" },
				}),
			),
			"198.51.100.4",
		);
		assert.equal(
			getClientIp(new Request("http://x.test")),
			"unknown",
		);
	},
);
