import type { Metadata } from "next";
import { AuthFrame } from "../../frame";
import { RedeemLink } from "./redeem";

export const metadata: Metadata = { title: "Sign in" };
export default async function LinkPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  return <AuthFrame><RedeemLink token={(await searchParams).token ?? ""} /></AuthFrame>;
}
