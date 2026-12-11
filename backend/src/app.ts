import express, { Express } from 'express';
import type { FetchPage } from './import/fetchPage';
import { importRouter } from './import/routes';
import { recipesRouter } from './recipe/routes';
import { createRecipeStore } from './recipe/store';

export interface AppDeps {
  dataDir: string;
  fetchPage: FetchPage;
}

export function createApp(deps: AppDeps): Express {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api/import', importRouter(deps));
  app.use('/api/recipes', recipesRouter(createRecipeStore(deps.dataDir)));

  return app;
}
