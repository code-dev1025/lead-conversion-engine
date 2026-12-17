import type { Metadata } from "next";
import { Console } from "@/components/console/Console";

export const metadata: Metadata = {
  title: "Control Room · Lead Conversion Engine",
};

export default function ConsolePage() {
  return <Console />;
}
