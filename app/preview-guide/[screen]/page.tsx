import { notFound } from "next/navigation";
import { GuideCapturePreview } from "@/components/stockwell/guide-capture-preview";
import { isDevelopment } from "@/lib/config/env";
import { previewGuideScreenSchema } from "@/lib/validation/workspace.schema";

export const metadata = { robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function Page({
  params,
}: {
  params: Promise<{ screen: string }>;
}) {
  if (!isDevelopment()) notFound();
  const { screen } = await params;
  const parsed = previewGuideScreenSchema.safeParse(screen);
  if (!parsed.success) notFound();
  return <GuideCapturePreview screen={parsed.data} />;
}
