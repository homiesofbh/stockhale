import { isPublicSignupDisabled } from "@/lib/config/env";
import { AuthPageClient } from "./auth-page-client";

export function AuthPage({
  signup = false,
  team = false,
}: {
  signup?: boolean;
  team?: boolean;
}) {
  return (
    <AuthPageClient
      signup={signup}
      team={team}
      allowPublicSignup={!isPublicSignupDisabled()}
    />
  );
}
