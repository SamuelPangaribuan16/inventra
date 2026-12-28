import { BorrowStatus } from "@prisma/client";

/**
 * Status yang masih "memegang" aset: belum selesai, jadi aset tidak
 * boleh diajukan lagi.
 */
export const OPEN_BORROW_STATUSES: BorrowStatus[] = [
	BorrowStatus.PENDING,
	BorrowStatus.OWNER_APPROVED,
];

/**
 * Status yang membuat permintaan karyawan dianggap sedang/sudah
 * dipenuhi.
 */
export const ACTIVE_REQUEST_STATUSES: BorrowStatus[] = [
	...OPEN_BORROW_STATUSES,
	BorrowStatus.APPROVED,
	BorrowStatus.OVERDUE,
	BorrowStatus.RETURNED,
];
