import type { Metadata } from "next";
import { Assets } from "./Assets";

export const metadata: Metadata = { title: "Assets · Zhadina Budget" };

export default function AssetsPage() {
  return <Assets />;
}
