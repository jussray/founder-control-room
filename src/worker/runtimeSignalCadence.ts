// Separate deployment proof from the shared minute cadence for other jobs.
// Use the provider's scheduled time so a delayed delivery cannot shift the window.
const DEPLOYMENT_SIGNAL_INTERVAL_MINUTES = 15;

export function shouldPublishDeploymentSignal(scheduledTime: number): boolean {
  return Number.isSafeInteger(scheduledTime) && scheduledTime >= 0
    && Math.floor(scheduledTime / 60_000) % DEPLOYMENT_SIGNAL_INTERVAL_MINUTES === 0;
}
