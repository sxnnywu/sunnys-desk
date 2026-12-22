import { randomUUID } from "node:crypto";
import { scheduleClock, type Schedule } from "../lib/schedule";
import { validDesk } from "../lib/deskFormat";
import { migrateShelf } from "../lib/shelf";
import { emptyExtras, type ExtrasData } from "../lib/extrasData";
import type { Activity } from "../lib/logs";
import { digest, type Grant } from "./mcpAuth";
import { mutateDesk } from "./storage";

export type ExtraReceipt = {
  key: string;
  fingerprint: string;
  expires: number;
  result: Record<string, unknown>;
};

type Desk = {
  data: { logs: Activity[]; schedule?: Schedule };
  extras?: ExtrasData;
};

// Only the originating grant with the same enabled permission and identical
// arguments can retry an operation. Receipts never go into exported backups.
export async function writeExtra(
  grant: Grant,
  scope: string,
  requestId: string,
  payload: unknown,
  update: (data: {
    extras: ExtrasData;
    logs: Activity[];
    today: string;
  }) => Record<string, unknown>,
) {
  if (
    !grant.active ||
    !grant.available?.includes(scope) ||
    !grant.permissions?.includes(scope)
  )
    throw new RangeError(
      "Enable this permission in Desk settings → Connections.",
    );
  const key = digest(JSON.stringify([grant.id, scope, requestId]));
  const fingerprint = digest(JSON.stringify(payload));
  const record = await mutateDesk((current) => {
    const receipts = (current.receipts ?? []).filter(
      (r) => r.expires > Date.now(),
    );
    const existing = receipts.find((r) => r.key === key);
    if (existing) {
      if (fingerprint !== existing.fingerprint)
        throw new RangeError(
          "This request ID was already used with different details.",
        );
      return current;
    }
    if (!validDesk(current.document)) throw Error("Planner unavailable");
    const original = current.document as Desk;
    const data = structuredClone({
      extras: { ...emptyExtras, ...original.extras },
      logs: original.data.logs,
    });
    if (scope === "shelf:manage")
      Object.assign(data.extras, migrateShelf(data.extras));
    const result = update({
      ...data,
      today: scheduleClock(original.data.schedule).today,
    });
    const document = {
      ...original,
      extras: data.extras,
      data: { ...original.data, logs: data.logs },
    };
    if (
      !validDesk(document) ||
      Buffer.byteLength(JSON.stringify(document)) > 3500000
    )
      throw new RangeError("This entry would exceed the desk limits.");
    return {
      ...current,
      version: randomUUID(),
      document,
      receipts: [
        { key, fingerprint, expires: Date.parse(grant.expiresAt), result },
        ...receipts.slice(0, 99),
      ],
    };
  });
  const saved = record.receipts?.find((r) => r.key === key);
  if (!saved) throw Error("Missing saved entry");
  return saved.result;
}
