import type { Metadata } from "next";
import { Desk } from "@/components/app/Desk";

export const metadata: Metadata = { title: "Scanner", description: "See every open token approval of a Robinhood Chain wallet, with the reasons behind each label, and revoke the ones you no longer want.", alternates: { canonical: "/app" } };
export default function Page() {
  return <Desk />;
}
