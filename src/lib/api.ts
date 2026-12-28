import { Prisma, Role } from "@prisma/client";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { getSession, type SessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const ADMIN_ROLES: Role[] = [Role.SUPER_ADMIN, Role.ADMIN_PT];

export class ApiError extends Error {
	constructor(
		message: string,
		public readonly status: number,
		public readonly errors?: unknown,
	) {
		super(message);
	}
}

export function fail(status: number, message: string): never {
	throw new ApiError(message, status);
}

export function ensure(
	condition: unknown,
	status: number,
	message: string,
): asserts condition {
	if (!condition) fail(status, message);
}

export async function requireUser() {
	const user = await getSession();
	ensure(user, 401, "Belum login.");
	return user;
}

/** Super Admin, atau Admin PT untuk PT tersebut. */
export function isAdminOf(user: SessionUser, companyId: string | null) {
	if (user.role === Role.SUPER_ADMIN) return true;
	return user.role === Role.ADMIN_PT && companyId === user.companyId;
}

/** Admin PT dan Karyawan hanya boleh menjangkau PT-nya sendiri. */
export function canReachCompany(user: SessionUser, companyId: string) {
	const scoped =
		user.role === Role.ADMIN_PT || user.role === Role.EMPLOYEE;
	return !scoped || companyId === user.companyId;
}

export async function parseBody<T>(
	request: Request,
	schema: z.ZodType<T>,
	message: string,
	withDetails = true,
): Promise<T> {
	const parsed = schema.safeParse(
		await request.json().catch(() => null),
	);
	if (parsed.success) return parsed.data;
	const details = withDetails ? parsed.error.flatten() : undefined;
	throw new ApiError(message, 400, details);
}

export function serializable<T>(
	work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
	return prisma.$transaction(work, {
		isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
	});
}

export async function lockAsset(
	tx: Prisma.TransactionClient,
	id: string,
) {
	await tx.$queryRaw`
		SELECT "id" FROM "Asset" WHERE "id" = ${id} FOR UPDATE`;
}

export function hasPrismaCode(error: unknown, code: string) {
	if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
		return false;
	}
	return error.code === code;
}

type ConflictMessages = { duplicate?: string; busy?: string };

function errorResponse(error: unknown, messages: ConflictMessages) {
	if (error instanceof ApiError) {
		return NextResponse.json(
			{ message: error.message, errors: error.errors },
			{ status: error.status },
		);
	}
	const known = [
		["P2002", messages.duplicate],
		["P2034", messages.busy],
	] as const;
	for (const [code, message] of known) {
		if (message && hasPrismaCode(error, code)) {
			return NextResponse.json({ message }, { status: 409 });
		}
	}
	throw error;
}

/** Membungkus handler agar ApiError dan konflik Prisma menjadi JSON. */
export function route<A extends unknown[]>(
	handler: (...args: A) => Promise<Response>,
	messages: ConflictMessages = {},
) {
	return async(...args: A) => {
		try {
			return await handler(...args);
		} catch (error) {
			return errorResponse(error, messages);
		}
	};
}
