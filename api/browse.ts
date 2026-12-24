// Vercel function entry point for the reader egress (see server/egress.ts).
import { handleBrowse } from '../server/egress';

export default async function handler(req: any, res: any) {
  await handleBrowse(req, res);
}
