import type { Metadata } from "next";
import { IntakeFlow } from "./intake-flow";

export const metadata: Metadata = { title: "Find your match" };

export default function IntakePage() {
  return (
    <div className="mx-auto max-w-2xl px-5 pb-10 sm:px-8">
      <IntakeFlow />
    </div>
  );
}
