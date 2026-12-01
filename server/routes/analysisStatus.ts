import type { Express } from 'express';
import { loadDemoReference } from '../../lib/demoReferenceStore';
export function registerAnalysisStatus(app: Express) {
  app.get('/api/analysis/status', async (_req, res) => {
    const provider = process.env.AI_PROVIDER || 'auto';
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      provider, geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      ollamaConfigured: Boolean(process.env.OLLAMA_MODEL),
      fallback: 'tactical-engine', reference: await loadDemoReference(),
      note: 'Configuration is not a live provider health check. Signals are experimental, not cheating verdicts.',
    });
  });
}
