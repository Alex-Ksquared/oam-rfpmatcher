import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PairEditor } from "@/components/bank/pair";
import { Page } from "@/components/shell/page";
import { can } from "@/lib/permissions";
import { requireUser } from "@/server/auth/session";
import { bankOptions, getPair, listVersions } from "@/server/bank/service";
import { AppError } from "@/server/errors";

export const metadata: Metadata = { title: "Bank pair" };

export default async function PairPage({ params }: { params: Promise<{ pairId: string }> }) {
  const user = await requireUser();
  const { pairId } = await params;
  if (!z.uuid().safeParse(pairId).success) notFound();
  const pair = await getPair(pairId).catch((e) => { if (e instanceof AppError && e.code === "not_found") notFound(); throw e; });
  const [versions, options] = await Promise.all([listVersions(pairId), bankOptions()]);
  return <Page width="wide"><PairEditor key={pair.version} pair={pair} versions={versions} options={options} canApprove={can(user.role, "bank.approve")} /></Page>;
}
