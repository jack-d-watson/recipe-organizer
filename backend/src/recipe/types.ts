// Recipe data shapes shared by the backend and (type-only) the frontend.
// Keep this file free of imports so the frontend can use it without backend dependencies.

export interface Recipe {
  id: string; // UUID
  title: string;
  description?: string;
  servings?: string; // free text, e.g. "2 dozen cookies"
  prepMinutes?: number;
  cookMinutes?: number;
  totalMinutes?: number;
  ingredients: Ingredient[]; // in display order
  techniques: Technique[]; // in display order
  category?: string; // free text, e.g. "Dessert"
  cuisine?: string; // free text, e.g. "American"
  tags: string[]; // lowercase, no duplicates
  approximateCost?: number; // USD, entered by hand
  source: { type: 'url' | 'text' | 'pdf' | 'manual'; value?: string }; // URL or file name
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
}

export interface Ingredient {
  id: string; // UUID, stable across edits
  raw: string; // the line as written; always kept
  quantity?: number; // best-effort parse of raw
  unit?: string; // canonical singular name, e.g. "cup", "tablespoon"
  item?: string;
  group?: string; // e.g. "Frosting"
}

export interface Technique {
  id: string; // UUID, stable across edits
  kind: 'step' | 'note';
  text: string;
}

export interface ChangeLogEntry {
  id: string; // UUID
  editId: string; // UUID shared by every entry from one save
  recipeId: string;
  changedAt: string; // ISO 8601
  reason: string; // e.g. "High elevation"
  target: 'ingredient' | 'technique' | 'field';
  targetId: string; // ingredient or technique id, or a Recipe field name such as "cookMinutes"
  before?: string; // absent when a line was added
  after?: string; // absent when a line was removed
}

export type DraftIngredient = Omit<Ingredient, 'id'>;
export type DraftTechnique = Omit<Technique, 'id'>;

export type RecipeDraft = Omit<Recipe, 'id' | 'createdAt' | 'updatedAt' | 'ingredients' | 'techniques'> & {
  ingredients: DraftIngredient[];
  techniques: DraftTechnique[];
};

export interface ImportResult {
  draft: RecipeDraft;
  warnings: string[];
}
