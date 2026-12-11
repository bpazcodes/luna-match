import type { Hook } from "@hono/zod-openapi";
import { z } from "@hono/zod-openapi";

export const ErrorSchema = z
  .object({
    error: z.string().openapi({ example: "invalid_request" }),
    message: z.string(),
    issues: z
      .array(z.object({ path: z.string(), message: z.string() }))
      .optional()
      .openapi({ description: "Validation problems, one per field" }),
  })
  .openapi("Error");

/** Turns zod validation failures into a readable 400 with one issue per field. */
// biome-ignore lint/suspicious/noExplicitAny: shared by routes with different env types
export const validationHook: Hook<any, any, any, any> = (result, c) => {
  if (result.success) return;
  const issues = result.error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
  return c.json(
    { error: "invalid_request", message: "Some fields are missing or invalid.", issues },
    400,
  );
};

export function notFound(what: string) {
  return { error: "not_found", message: `${what} not found` } as const;
}
