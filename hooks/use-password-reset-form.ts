"use client";

import { useEffect, useState, type FormEvent } from "react";
import { workspaceRequest } from "@/lib/stockwell/workspace-request";
import {
  requestPasswordResetSchema,
  resetPasswordSchema,
} from "@/lib/validation/auth.schema";

export function useForgotPasswordForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const email = String(new FormData(event.currentTarget).get("email") || "");
      const parsed = requestPasswordResetSchema.parse({ email });
      await workspaceRequest({
        action: "request-password-reset",
        email: parsed.email,
      });
      setSent(true);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not request a password reset.",
      );
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, sent, submit };
}

export function useResetPasswordForm() {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    setToken(new URLSearchParams(location.search).get("token") || "");
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const password = String(data.get("password") || "");
    setError("");
    if (!token) {
      setError("This password-reset link is invalid or has expired.");
      return;
    }
    if (password !== data.get("confirmPassword")) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const parsed = resetPasswordSchema.parse({ token, password });
      await workspaceRequest({
        action: "reset-password",
        token: parsed.token,
        password: parsed.password,
      });
      setComplete(true);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not reset your password.",
      );
    } finally {
      setBusy(false);
    }
  }

  return {
    token,
    busy,
    error,
    complete,
    showPassword,
    setShowPassword,
    submit,
  };
}
