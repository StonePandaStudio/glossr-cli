import { z } from 'zod';

export const PullEntrySchema = z
  .object({
    slug: z.string().min(1).optional(),
    url: z.string().url().optional(),
    key: z.string().min(1),
    output: z.string().min(1),
  })
  .refine(
    (d) => (d.slug !== undefined) !== (d.url !== undefined),
    { message: "each pull entry must have exactly one of 'slug' or 'url'" }
  );

export const GlossrConfigSchema = z.object({
  baseUrl: z
    .string()
    .url()
    .optional()
    .default('https://api.glossr.tech/api/v1'),
  pulls: z.array(PullEntrySchema).min(1),
});
