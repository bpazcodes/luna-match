"use client";
/**
 * Thin bar pinned to the top of every page: says this is a demo and links across to the
 * other side of the prototype (Care team console from the patient app, and back).
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { ArrowRightIcon } from "@/components/ui";

export function DemoBar() {
  return (
    <div className="sticky top-0 z-40 bg-teal-900 text-paper">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-5 py-2 text-xs sm:px-8 sm:text-sm">
        <p className="min-w-0">
          <span className="mr-2 rounded-full bg-amber-400 px-2 py-0.5 text-[0.7rem] font-bold uppercase tracking-wider text-teal-900">
            Demo
          </span>
          <span className="hidden sm:inline">
            Candidate prototype for LunaJoy&rsquo;s technical challenge. All clinicians are
            fictional.
          </span>
          <span className="sm:hidden">Fictional clinicians</span>
        </p>
        <Suspense fallback={<CrossLink toConsole />}>
          <PathAwareLink />
        </Suspense>
      </div>
    </div>
  );
}

function PathAwareLink() {
  const onConsole = usePathname().startsWith("/ops");
  return <CrossLink toConsole={!onConsole} />;
}

function CrossLink({ toConsole }: { toConsole: boolean }) {
  return (
    <Link
      href={toConsole ? "/ops" : "/"}
      className="inline-flex shrink-0 items-center gap-1 font-semibold text-amber-300 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-amber-300 [&_svg]:size-4"
    >
      {toConsole ? (
        <>
          <span className="sm:hidden">Care team console</span>
          <span className="hidden sm:inline">Open the Care team console</span>
        </>
      ) : (
        <>
          <span className="sm:hidden">Patient app</span>
          <span className="hidden sm:inline">Back to the patient app</span>
        </>
      )}
      <ArrowRightIcon />
    </Link>
  );
}
