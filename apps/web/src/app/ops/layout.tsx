import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { default: "Care team console", template: "%s · Care team console" },
  robots: { index: false },
};

export default function OpsLayout({ children }: LayoutProps<"/ops">) {
  return <div className="mx-auto w-full max-w-5xl px-5 pb-10 sm:px-8">{children}</div>;
}
