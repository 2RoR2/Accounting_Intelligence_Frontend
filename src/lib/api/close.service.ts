import { download, get, openInNewTab, post } from "./client";
import { normaliseBooks, type BooksCheck } from "@/features/common/close/books-balance-contract";
import { normaliseClose, type CloseState } from "@/features/common/close/close-contract";
import {
  normaliseBoard, normalisePack, normalisePacks, packFileName, type BoardState, type EvidencePack,
} from "@/features/common/close/board-contract";
import { normaliseFigures, type PackFigures } from "@/features/common/close/pack-figures-contract";

/**
 * Month-end close assistant (backend docs/api/close-assistant.md). The page works with AI_ASSIST off: the two AI checks
 * then come back as "off". Sign-off is a local admin's decision; it closes the period for posting and posts nothing.
 */
export const getClose = async (period?: string): Promise<CloseState> =>
  normaliseClose(await get<unknown>(period ? `/api/close/${encodeURIComponent(period)}` : "/api/close"));

/** FE-14: the five books-balance checks for a month (backend docs/specs/LED-02.md). Reads only. */
export const getBooksBalance = async (period: string): Promise<BooksCheck[]> =>
  normaliseBooks(await get<unknown>(`/api/close/${encodeURIComponent(period)}/books-balance`));

export interface SignOffResult { period: { code: string; status: string }; signedOffBy: string; signedOffAt: string; score: { label: string } }

export const signOffClose = (period: string, note: string): Promise<SignOffResult> =>
  post<SignOffResult>(`/api/close/${encodeURIComponent(period)}/sign-off`, note.trim() ? { note: note.trim() } : {});

/**
 * The close board (backend docs/specs/AG-34.md). Both writes answer with the board. They are not in the client's list of
 * retry-safe writes, so a timeout is never repeated by itself: the page reads the board again to see what was recorded.
 */
const BOARD = "/api/agents/close-board";
export const getCloseBoard = async (period: string): Promise<BoardState> =>
  normaliseBoard(await get<unknown>(`${BOARD}?period=${encodeURIComponent(period)}`));

const stepPath = (period: string, key: string) => `${BOARD}/${encodeURIComponent(period)}/steps/${encodeURIComponent(key)}`;
export const signCloseStep = async (period: string, key: string, expectedRevision: number, note: string): Promise<BoardState> =>
  normaliseBoard(await post<unknown>(`${stepPath(period, key)}/sign`, { expectedRevision, ...(note.trim() ? { note: note.trim() } : {}) }));
export const reopenCloseStep = async (period: string, key: string, expectedRevision: number, reason: string): Promise<BoardState> =>
  normaliseBoard(await post<unknown>(`${stepPath(period, key)}/reopen`, { expectedRevision, reason: reason.trim() }));

/** Evidence packs (backend docs/specs/EVD-01.md). A build stores a new version; no pack is ever changed. */
const PACKS = "/api/agents/evidence-packs";
const packPath = (id: string, file = "") => `${PACKS}/${encodeURIComponent(id)}${file}`;
export const getEvidencePacks = async (): Promise<EvidencePack[]> => normalisePacks(await get<unknown>(`${PACKS}?limit=200`));
export const getEvidencePack = async (id: string): Promise<EvidencePack> => normalisePack(await get<unknown>(packPath(id)));
export const buildEvidencePack = async (asOf: string, bankAccountRef?: string): Promise<EvidencePack> =>
  normalisePack(await post<unknown>(PACKS, { template: "bank_reconciliation", asOf, ...(bankAccountRef ? { bankAccountRef } : {}) }));
export const openPackPage = (pack: EvidencePack) => openInNewTab(packPath(pack.id, "/page"), packFileName(pack, "pdf"));
export const downloadPackPage = (pack: EvidencePack) => download(packPath(pack.id, "/page"), packFileName(pack, "pdf"));
export const downloadPackWorkbook = (pack: EvidencePack) => download(packPath(pack.id, "/workbook"), packFileName(pack, "xlsx"));

/** FE-13: a pack's stored figures; with `figure`, one page of the entries that make it. */
export const getPackFigures = async (id: string, figure?: string, offset = 0): Promise<PackFigures> =>
  normaliseFigures(await get<unknown>(`${packPath(id, "/figures")}${figure ? `?figure=${encodeURIComponent(figure)}&offset=${offset}` : ""}`));
