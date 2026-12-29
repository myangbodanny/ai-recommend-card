import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pageHandler } from '../lib/og.js';

let html;
const readIndex = () => (html ??= readFileSync(join(process.cwd(), 'public', 'index.html'), 'utf8'));
export default pageHandler(readIndex, { selfBase: `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || 'ai-recommend-card.vercel.app'}` });
