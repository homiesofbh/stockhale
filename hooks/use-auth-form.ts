"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ROUTES } from "@/lib/config/routes";
import { CACHE_VERSION, migrateCache } from "@/lib/stockwell/cache-migrations";
import { cacheKey, type Workspace } from "@/lib/stockwell/workspace";
import { workspaceRequest } from "@/lib/stockwell/workspace-request";

type AuthWorkspaceResponse = Workspace & {
  compactAuth?: boolean;
};

export function useAuthForm({
  signup,
  team,
  allowPublicSignup,
}: {
  signup: boolean;
  team: boolean;
  allowPublicSignup: boolean;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [invite, setInvite] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const teamSignup = signup && (team || Boolean(invite));
  const publicSignupUnavailable = signup && !team && !invite && !allowPublicSignup;

  useEffect(() => {
    setInvite(new URLSearchParams(location.search).get("invite") || "");
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const data = Object.fromEntries(new FormData(e.currentTarget));
    try {
      if (signup && data.password !== data.confirmPassword) {
        throw new Error("Passwords do not match.");
      }
      if (team && !invite) {
        throw new Error("Open the signup link provided by your workspace owner.");
      }
      const w = (await workspaceRequest({
        ...Object.fromEntries(
          Object.entries(data).filter(([key]) => key !== "confirmPassword"),
        ),
        invite,
        action: teamSignup ? "team-signup" : signup ? "signup" : "signin",
        compactAuth: true,
      })) as AuthWorkspaceResponse;
      if (!w.id) {
        throw new Error(
          "Sign-in succeeded but StockHale could not identify your workspace. Please retry.",
        );
      }
      const existing = localStorage.getItem(cacheKey(w.id));
      const cached = existing ? migrateCache(JSON.parse(existing)) : null;
      if (!w.member) {
        throw new Error(
          "StockHale could not identify your workspace membership. Please sign in again.",
        );
      }
      if (w.compactAuth === true) {
        if (cached?.queue.length && cached.workspace.member.id !== w.member.id) {
          throw new Error(
            "Sign in as the user who created the pending changes before switching accounts.",
          );
        }
        if (!cached || cached.workspace.member.id !== w.member.id) {
          const snapshot = (await workspaceRequest()) as Workspace;
          if (snapshot.id !== w.id || snapshot.member?.id !== w.member.id) {
            throw new Error(
              "The active workspace changed. Please sign in again.",
            );
          }
          localStorage.setItem(
            cacheKey(w.id),
            JSON.stringify({
              version: CACHE_VERSION,
              workspace: snapshot,
              revision: snapshot.revision,
              queue: [],
            }),
          );
          localStorage.setItem("stockhale.active", w.id);
          location.assign(ROUTES.workspace);
          return;
        }
        localStorage.setItem(
          cacheKey(w.id),
          JSON.stringify({
            ...cached,
            workspace: { ...cached.workspace, member: w.member },
          }),
        );
        localStorage.setItem("stockhale.active", w.id);
        location.assign(ROUTES.workspace);
        return;
      }
      if (cached?.queue?.length && cached.workspace.member.id !== w.member.id) {
        throw new Error(
          "Pending records belong to another user. Sign in as that user to sync them first.",
        );
      }
      const workspace =
        w.locked && cached && cached.workspace.member.id === w.member.id
          ? {
              ...w,
              store: cached.workspace.store,
              revision: cached.workspace.revision,
            }
          : w;
      localStorage.setItem(
        cacheKey(w.id),
        JSON.stringify(
          cached?.queue?.length
            ? {
                ...cached,
                workspace: {
                  ...workspace,
                  store: cached.workspace.store,
                  revision: cached.revision,
                },
              }
            : {
                version: CACHE_VERSION,
                workspace,
                revision: workspace.revision,
                queue: [],
              },
        ),
      );
      localStorage.setItem("stockhale.active", w.id);
      location.assign(ROUTES.workspace);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not sign in");
    } finally {
      setBusy(false);
    }
  }

  return {
    error,
    busy,
    invite,
    showPassword,
    setShowPassword,
    teamSignup,
    publicSignupUnavailable,
    submit,
  };
}
