import { randomUUID } from 'crypto';
import { mkdir, rename, writeFile } from 'fs/promises';
import { join } from 'path';
import { parseIngredientLine } from '../parse/ingredient';
import type { Recipe, RecipeDraft } from './types';

export interface RecipeStore {
  save(draft: RecipeDraft): Promise<Recipe>;
}

function normalizeTags(tags: string[]): string[] {
  return [...new Set(tags.map((tag) => tag.trim().toLowerCase()).filter(Boolean))];
}

export function createRecipeStore(dataDir: string): RecipeStore {
  const recipesDir = join(dataDir, 'recipes');

  return {
    async save(draft) {
      const now = new Date().toISOString();
      const recipe: Recipe = {
        id: randomUUID(),
        ...draft,
        // Re-parse so quantities always match the line as last edited.
        ingredients: draft.ingredients.map(({ raw, group }) => {
          const groupName = group?.trim();
          return { id: randomUUID(), ...parseIngredientLine(raw), ...(groupName ? { group: groupName } : {}) };
        }),
        techniques: draft.techniques.map(({ kind, text }) => ({ id: randomUUID(), kind, text })),
        tags: normalizeTags(draft.tags),
        createdAt: now,
        updatedAt: now,
      };

      await mkdir(recipesDir, { recursive: true });
      const file = join(recipesDir, `${recipe.id}.json`);
      // Write then rename, so a crash never leaves a half-written recipe.
      await writeFile(`${file}.tmp`, `${JSON.stringify(recipe, null, 2)}\n`);
      await rename(`${file}.tmp`, file);
      return recipe;
    },
  };
}
