"use client";
import { Button } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-xl px-5 py-16 text-center sm:px-8">
      <h1 className="font-display text-4xl text-teal-800">Something went wrong on our side</h1>
      <p className="mt-3 text-teal-900/80">
        Please try again in a moment. If you need support right now, call or text{" "}
        <a href="tel:988" className="font-semibold underline">
          988
        </a>
        .
      </p>
      <Button size="lg" className="mt-8" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
