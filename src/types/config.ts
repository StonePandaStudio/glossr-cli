import type { GlossrConfigSchema, PullEntrySchema } from '../config/schema';
import type { z } from 'zod';

export type GlossrConfig = z.infer<typeof GlossrConfigSchema>;
export type PullEntry = z.infer<typeof PullEntrySchema>;
