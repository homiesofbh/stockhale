"use client";

import { useEffect, useRef, useState } from "react";
import {
  acknowledgeAttachmentQueue,
  discardOrphanedAttachments,
  retryAttachmentDeletions,
  retryAttachmentQueue,
} from "@/lib/stockwell/attachment-client";
import {
  assignReturnNumbers,
  returnNotesWithNumbers,
  type Attachment,
  type Expense,
  type Store,
  type Trade,
} from "@/lib/stockwell/model";
import type { Cache } from "@/lib/stockwell/workspace";

type WorkspaceSyncController = {
  cache: Cache | null;
  commit: (next: Store, module: string, action: string) => Promise<unknown>;
};

export function useWorkspaceAttachmentSync(
  workspace: WorkspaceSyncController,
  onStoreSynced: (next: Store) => void,
) {
  const [attachmentSyncError, setAttachmentSyncError] = useState<{
    module?: string;
    message: string;
  } | null>(null);
  const [returnBackfillError, setReturnBackfillError] = useState("");
  const returnBackfillAttempt = useRef("");

  useEffect(() => {
    const cache = workspace.cache;
    if (
      !cache ||
      cache.queue.length ||
      cache.workspace.member.role !== "owner" ||
      !navigator.onLine
    ) {
      return;
    }
    const store = cache.workspace.store;
    const returns = assignReturnNumbers(store.returns);
    const numbersChanged = returns.some(
      (item, index) => item.number !== store.returns[index]?.number,
    );
    const payments = store.payments.map((payment) => ({
      ...payment,
      notes: returnNotesWithNumbers(payment, returns),
    }));
    const notesChanged = payments.some(
      (payment, index) => payment.notes !== store.payments[index]?.notes,
    );
    if (!numbersChanged && !notesChanged) {
      returnBackfillAttempt.current = "";
      setReturnBackfillError("");
      return;
    }
    const moduleName = numbersChanged ? "Returns & Damage" : "Payments";
    const attempt = `${cache.workspace.id}/${cache.revision}/${moduleName}`;
    if (returnBackfillAttempt.current === attempt) return;
    returnBackfillAttempt.current = attempt;
    const next = numbersChanged ? { ...store, returns } : { ...store, payments };
    void workspace
      .commit(
        next,
        moduleName,
        numbersChanged
          ? "Assigned return numbers to existing returns."
          : "Updated automatic refund references to return numbers.",
      )
      .catch((reason: unknown) => {
        if (returnBackfillAttempt.current === attempt) {
          returnBackfillAttempt.current = "";
        }
        setReturnBackfillError(
          reason instanceof Error
            ? reason.message
            : "Return references could not be updated.",
        );
      });
  }, [workspace.cache]);

  useEffect(() => {
    const retry = async () => {
      const currentCache = workspace.cache;
      if (!navigator.onLine || !currentCache) return;
      let attachmentModule: string | undefined;
      try {
        const identity = {
          workspaceId: currentCache.workspace.id,
          actorId: currentCache.workspace.member.id,
        };
        await retryAttachmentDeletions(identity);
        const cachedStore = currentCache.workspace.store;
        await discardOrphanedAttachments(identity, (item) => {
          const records: Array<Pick<Expense | Trade, "id" | "attachments">> =
            item.recordType === "expense"
              ? cachedStore.expenses
              : cachedStore.purchases;
          return records.some(
            (record) =>
              record.id === item.recordId &&
              record.attachments?.some(
                (attachment) => attachment.id === item.pendingId,
              ),
          );
        });
        await retryAttachmentQueue(identity, async (completed) => {
          const activeCache = workspace.cache;
          if (!activeCache) return;
          const byModule = new Map<"Expenses" | "Purchases", typeof completed>();
          for (const item of completed) {
            const moduleName =
              item.recordType === "expense" ? "Expenses" : "Purchases";
            byModule.set(moduleName, [...(byModule.get(moduleName) || []), item]);
          }
          for (const [moduleName, items] of byModule) {
            attachmentModule = moduleName;
            const latestCache = workspace.cache;
            if (!latestCache) break;
            const base = latestCache.workspace.store;
            const collection =
              moduleName === "Expenses" ? base.expenses : base.purchases;
            const attached = items.filter(
              (item) =>
                item.workspaceId === latestCache.workspace.id &&
                (!item.actorId ||
                  item.actorId === latestCache.workspace.member.id) &&
                collection.some(
                  (record) =>
                    record.id === item.recordId &&
                    (record.attachments || []).some(
                      (attachment) => attachment.id === item.pendingId,
                    ),
                ),
            );
            if (!attached.length) continue;
            const needsUpdate = attached.some((item) => {
              const record = collection.find(
                (candidate) => candidate.id === item.recordId,
              );
              const current = record?.attachments?.find(
                (attachment) => attachment.id === item.pendingId,
              );
              const uploaded: Attachment = {
                id: item.id,
                key: item.key,
                name: item.name,
                contentType: item.contentType,
                size: item.size,
                status: item.status,
                uploadedAt: item.uploadedAt,
              };
              return JSON.stringify(current) !== JSON.stringify(uploaded);
            });
            if (needsUpdate) {
              const replaceAttachments = <T extends { id: string; attachments?: Attachment[] }>(
                list: T[],
              ): T[] =>
                list.map((record) =>
                  record.id && attached.some((item) => item.recordId === record.id)
                    ? {
                        ...record,
                        attachments: (record.attachments || []).map((attachment) => {
                          const match = attached.find(
                            (item) => item.pendingId === attachment.id,
                          );
                          return match || attachment;
                        }),
                      }
                    : record,
                );
              const next: Store =
                moduleName === "Expenses"
                  ? { ...base, expenses: replaceAttachments(base.expenses) }
                  : { ...base, purchases: replaceAttachments(base.purchases) };
              await workspace.commit(
                next,
                moduleName,
                "Offline attachments uploaded.",
              );
            }
            await acknowledgeAttachmentQueue(
              attached.map((item) => item.pendingId),
            );
          }
          if (workspace.cache) {
            onStoreSynced(workspace.cache.workspace.store);
          }
          setAttachmentSyncError(null);
        });
      } catch (reason) {
        setAttachmentSyncError({
          module: attachmentModule,
          message:
            reason instanceof Error
              ? reason.message
              : "Attachment sync could not finish. Pending files remain on this device.",
        });
      }
    };
    window.addEventListener("online", retry);
    void retry();
    return () => window.removeEventListener("online", retry);
  }, [workspace.cache]);

  return { attachmentSyncError, returnBackfillError };
}
