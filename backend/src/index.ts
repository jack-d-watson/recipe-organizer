import path from 'path';
import { createApp } from './app';
import { fetchPage } from './import/fetchPage';

const PORT = Number(process.env.PORT) || 4000;
const DATA_DIR = process.env.DATA_DIR || path.resolve(__dirname, '../data');

createApp({ dataDir: DATA_DIR, fetchPage }).listen(PORT, () => {
  console.log(`Backend listening on port ${PORT}`);
});
