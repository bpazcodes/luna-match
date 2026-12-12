import Link from "next/link";
import { buttonClasses } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-5 py-16 text-center sm:px-8">
      <h1 className="font-display text-4xl text-teal-800">We couldn&rsquo;t find that page</h1>
      <p className="mt-3 text-teal-900/80">
        The link may be out of date, or the demo data was reset.
      </p>
      <Link href="/intake" className={`${buttonClasses("primary", "lg")} mt-8`}>
        Start a new match
      </Link>
    </div>
  );
}
