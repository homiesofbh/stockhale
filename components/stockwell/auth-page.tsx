import { redirect } from "next/navigation";
import { isPublicSignupDisabled } from "@/lib/config/env";
import { ROUTES } from "@/lib/config/routes";
import { getServerSession } from "@/services/auth.service";
import { AuthPageClient } from "./auth-page-client";

export async function AuthPage({
  signup = false,
  team = false,
}: {
  signup?: boolean;
  team?: boolean;
}) {
  if (!team) {
    const session = await getServerSession().catch(() => null);
    if (session) redirect(ROUTES.workspace);
  }
  return (
    <AuthPageClient
      signup={signup}
      team={team}
      allowPublicSignup={!isPublicSignupDisabled()}
    />
  );
}
