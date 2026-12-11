import { z } from 'zod';
import type { RecipeDraft } from './types';

const minutes = z.number().int().nonnegative().optional();
const optionalText = z.string().optional();

// Annotated with RecipeDraft so the compiler keeps this schema and types.ts in step.
export const recipeDraftSchema: z.ZodType<RecipeDraft> = z.object({
  title: z.string().trim().min(1, 'Title is required.'),
  description: optionalText,
  servings: optionalText,
  prepMinutes: minutes,
  cookMinutes: minutes,
  totalMinutes: minutes,
  ingredients: z.array(
    z.object({
      raw: z.string().trim().min(1, 'Ingredient lines cannot be empty.'),
      quantity: z.number().optional(),
      unit: optionalText,
      item: optionalText,
      group: optionalText,
    }),
  ),
  techniques: z.array(
    z.object({
      kind: z.enum(['step', 'note']),
      text: z.string().trim().min(1, 'Steps and notes cannot be empty.'),
    }),
  ),
  category: optionalText,
  cuisine: optionalText,
  tags: z.array(z.string()),
  approximateCost: z.number().nonnegative().optional(),
  source: z.object({
    type: z.enum(['url', 'text', 'pdf', 'manual']),
    value: optionalText,
  }),
});
