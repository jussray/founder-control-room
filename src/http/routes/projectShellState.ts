import { Router } from 'express';
import { supabase } from '../../lib/supabaseClient.js';
import { readProjectShellState } from '../../lib/projectShellState.js';
import { getProjectShell } from '../../config/projectShells.js';
import { requireFounder, type FounderRequest } from '../middleware/requireFounder.js';

export const projectShellStateRouter = Router();

projectShellStateRouter.get('/:slug/shell-state', requireFounder, async (req: FounderRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const { data: project, error } = await supabase
    .from('projects')
    .select('id, slug, name, status')
    .eq('slug', req.params.slug)
    .maybeSingle();

  if (error) return res.status(503).json({ error: 'project_registry_unavailable' });
  if (!project) return res.status(404).json({ error: `No project registered with slug ${req.params.slug}` });

  const definition = getProjectShell(project.slug);
  const canonical = await readProjectShellState(project.id);
  return res.json({
    contract: 'fcr/project-shell-state@v1',
    project,
    definition: definition ?? null,
    canonical,
  });
});
