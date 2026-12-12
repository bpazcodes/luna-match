import { Suspense } from "react";
import { OpsNav, OpsNavLinks } from "@/components/ops/ops-nav";
import { operatorName } from "@/lib/ops";
import { signOut } from "../actions";

export default function ConsoleLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <div className="flex flex-col gap-3 border-b border-teal-800/10 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="font-display text-lg text-teal-800">Care team console</span>
        </div>
        <Suspense>
          <Operator />
        </Suspense>
      </div>
      <div className="mt-4">
        <Suspense fallback={<OpsNavLinks pathname={null} />}>
          <OpsNav />
        </Suspense>
      </div>
      <div className="mt-6">{children}</div>
    </div>
  );
}

async function Operator() {
  const name = await operatorName();
  return (
    <form action={signOut} className="flex items-center gap-3 text-sm text-muted">
      <span>
        Signed in as <span className="font-semibold text-teal-900">{name}</span>
      </span>
      <button
        type="submit"
        className="font-semibold text-teal-700 underline-offset-2 hover:underline"
      >
        Sign out
      </button>
    </form>
  );
}
