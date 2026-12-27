import type { NextFunction, Request, Response } from 'express';
import { readEffectiveDesiredState } from '../../switchboard/store.js';

export function requirePortfolioSwitchOn(switchId: string) {
  return async (_req: Request, res: Response, next: NextFunction) => {
    const unavailable = () => res.status(503).set('Cache-Control', 'no-store').json({
      error: 'switchboard_state_unavailable',
      switchId,
      detail: 'Founder switch state could not be verified.',
    });
    let desiredState: unknown;
    try {
      desiredState = await readEffectiveDesiredState(switchId);
    } catch {
      return unavailable();
    }
    if (desiredState === 'off') {
      return res.status(423).set('Cache-Control', 'no-store').json({
        error: 'founder_switch_off',
        switchId,
        desiredState: 'off',
        detail: 'Founder Control Room blocked this execution because its governing switch is OFF.',
      });
    }
    // An unreadable or malformed authority value is not an explicit founder OFF.
    // Never expose runtime data or upstream diagnostics in the public error.
    if (desiredState !== 'on') return unavailable();
    return next();
  };
}
