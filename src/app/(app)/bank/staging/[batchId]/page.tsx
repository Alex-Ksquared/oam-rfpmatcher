import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { StagingReview } from "@/components/bank/staging";
import { Page } from "@/components/shell/page";
import { can } from "@/lib/permissions";
import { requireUser } from "@/server/auth/session";
import { bankOptions } from "@/server/bank/service";
import { getBatch } from "@/server/bank/staging";
import { AppError } from "@/server/errors";

export const metadata: Metadata = { title: "Review before adding to the bank" };

export default async function StagingPage({ params }: { params: Promise<{ batchId: string }> }) {
  const user = await requireUser("bank.commit");
  const { batchId } = await params;
  if (!z.uuid().safeParse(batchId).success) notFound();
  const [batch, options] = await Promise.all([getBatch(batchId).catch((e) => { if (e instanceof AppError && e.code === "not_found") notFound(); throw e; }), bankOptions()]);
  return <Page width="full"><StagingReview batchId={batchId} initial={JSON.parse(JSON.stringify(batch))} options={options} canApprove={can(user.role, "bank.approve")} /></Page>;
}
