import { AdminPage } from "@/components/stockwell/admin-page";
import { requirePlatformAdminSession } from "@/services/auth.service";

export const metadata = {
  title: "Administration | StockHale",
  description: "Manage StockHale accounts, plans, and activity.",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function Page() {
  await requirePlatformAdminSession();
  return <AdminPage />;
}
