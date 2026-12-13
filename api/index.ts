import type { IncomingMessage, ServerResponse } from "http";
import { createExpressApp } from "../server.ts";

let appPromise: ReturnType<typeof createExpressApp> | null = null;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (!appPromise) {
    appPromise = createExpressApp({ mountStaticAndVite: false }).catch((err) => {
      appPromise = null;
      throw err;
    });
  }
  const { app } = await appPromise;
  return app(req as any, res as any);
}
