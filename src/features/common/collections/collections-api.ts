/** Collections assistant API calls (backend docs/api/collections.md). Nothing here sends email or messages. */
import { download, get, openInNewTab, post } from "@/lib/api/client";
import {
  normaliseDetail, normaliseDraft, normaliseOverview, statementsFileName, statementsPath,
  type Channel, type CustomerDetail, type Language, type NoteBody, type Overview, type ReminderDraft, type StatementsFormat,
} from "./collections-logic";

const withAsOf = (path: string, asOf?: string) => (asOf ? `${path}${path.includes("?") ? "&" : "?"}asOf=${encodeURIComponent(asOf)}` : path);
const customerPath = (id: string) => `/api/collections/${encodeURIComponent(id)}`;

export const getCollections = async (asOf?: string): Promise<Overview> =>
  normaliseOverview(await get<unknown>(withAsOf("/api/collections", asOf)));

export const getCustomerCollections = async (id: string, asOf?: string): Promise<CustomerDetail> =>
  normaliseDetail(await get<unknown>(withAsOf(customerPath(id), asOf)));

export const getReminder = async (id: string, channel: Channel, language: Language, asOf?: string): Promise<ReminderDraft> =>
  normaliseDraft(await get<unknown>(withAsOf(`${customerPath(id)}/reminder?${new URLSearchParams({ channel, lang: language })}`, asOf)));

/** Records a note (a promise, a dispute, "I sent the reminder"). One audited row; nothing is sent to the customer. */
export const addNote = (id: string, body: NoteBody) => post<unknown>(`${customerPath(id)}/notes`, body);

export const downloadStatements = (period: string, format: StatementsFormat) =>
  download(statementsPath(period, format), statementsFileName(period, format));

export const openStatementPdf = (path: string, name: string) => openInNewTab(path, name);
