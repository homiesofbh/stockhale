import { WorkspaceApp } from "@/components/stockwell/workspace-app";
import { requireWorkspaceSession } from "@/services/auth.service";

export const metadata = {
  title: "Workspace | StockHale",
  description: "Manage your StockHale store workspace.",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function Page() {
  await requireWorkspaceSession();
  return <WorkspaceApp />;
}
