import type { Metadata } from "next";
import { Suspense } from "react";
import { Card } from "@/components/ui";
import { DEMO_SIGN_IN } from "@/lib/ops";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage(props: PageProps<"/ops/login">) {
  return (
    <div className="mx-auto max-w-md pt-6">
      <Card className="p-7 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-teal-700">
          Care team console
        </p>
        <h1 className="mt-2 font-display text-3xl text-teal-800">Sign in</h1>
        <p className="mt-2 text-[0.95rem] leading-relaxed text-muted">
          For Care Navigation and operations. Every change you make is saved with your name.
        </p>
        <Suspense>
          <Expired searchParams={props.searchParams} />
        </Suspense>
        <LoginForm demo={DEMO_SIGN_IN.passcode ? DEMO_SIGN_IN : undefined} />
        <p className="mt-6 border-t border-teal-800/10 pt-4 text-xs leading-relaxed text-muted">
          Demo access: the details are filled in, so just sign in. Change the name if you like;
          it&rsquo;s saved with every change you make. A real deployment would use single sign-on
          with roles.
        </p>
      </Card>
    </div>
  );
}

async function Expired({
  searchParams,
}: {
  searchParams: PageProps<"/ops/login">["searchParams"];
}) {
  const { expired } = await searchParams;
  if (!expired) return null;
  return (
    <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-teal-900">
      Your session ended. Please sign in again.
    </p>
  );
}
