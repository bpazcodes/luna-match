"use client";
/** Buttons that move the care journey forward: complete a session, book the next, re-match. */
import { useRouter } from "next/navigation";
import { type ReactNode, useState, useTransition } from "react";
import { bookNextSession, completeSession, requestRematch } from "@/app/actions";
import { Button, Spinner } from "@/components/ui";

const ACTIONS = { complete: completeSession, next: bookNextSession, rematch: requestRematch };

export function CareButton({
  action,
  bookingId,
  children,
  variant = "primary",
}: {
  action: keyof typeof ACTIONS;
  bookingId: string;
  children: ReactNode;
  variant?: "primary" | "secondary";
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div>
      <Button
        variant={variant}
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await ACTIONS[action](bookingId);
            if (result?.error) setError(result.error);
            else router.refresh();
          })
        }
      >
        {pending && <Spinner />} {children}
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-clay-700">
          {error}
        </p>
      )}
    </div>
  );
}
