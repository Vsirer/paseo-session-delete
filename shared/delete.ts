import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const deleteSessionTargetSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{4,128}$/),
  provider: z.string().optional(),
  cwd: z.string().optional(),
  sessionId: z.string().nullable().optional(),
});

export type DeleteSessionTarget = z.infer<typeof deleteSessionTargetSchema>;

export const deleteSessionsRpc = defineRpc({
  name: "sessions.delete",
  input: z.object({
    items: z.array(deleteSessionTargetSchema).min(1).max(200),
    cleanProviderFiles: z.boolean().default(true),
  }),
  output: z.object({
    deletedIds: z.array(z.string()),
    failed: z.array(
      z.object({
        id: z.string(),
        error: z.string(),
      }),
    ),
    cleanedProviderFiles: z.number(),
  }),
});
