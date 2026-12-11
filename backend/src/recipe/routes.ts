import { Router } from 'express';
import { recipeDraftSchema } from './schema';
import type { RecipeStore } from './store';

export function recipesRouter(store: RecipeStore): Router {
  const router = Router();

  router.post('/', async (req, res, next) => {
    const parsed = recipeDraftSchema.safeParse(req.body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const where = issue.path.join('.');
      res.status(400).json({ error: where ? `${where}: ${issue.message}` : issue.message });
      return;
    }
    try {
      res.status(201).json({ recipe: await store.save(parsed.data) });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
