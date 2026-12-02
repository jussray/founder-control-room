import { collectCloudflareBuild } from '../src/lib/cloudflareBuildObservation.ts';
import { pathToFileURL } from 'node:url';

/** Operator-only read command. No deploy-token fallback or caller-defined URL. */
export async function runBuildEvidence(env, fetcher = fetch) {
  const subject = { repo: env.FCR_BUILD_REPOSITORY, head: env.FCR_BUILD_HEAD };
  const target = { accountId: env.FCR_BUILD_ACCOUNT_ID, workerTag: env.FCR_BUILD_WORKER_TAG, branch: env.FCR_BUILD_BRANCH, buildUuid: env.FCR_BUILD_UUID };
  const observation = await collectCloudflareBuild(subject, target, env.FCR_WORKERS_CI_READ_TOKEN, fetcher);
  const receipt = observation.evidence ? { ...observation, repository: subject.repo, head: subject.head, branch: target.branch, workerTag: target.workerTag, buildUuid: target.buildUuid } : observation;
  return { exitCode: observation.outcome === 'pass' ? 0 : observation.outcome === 'fail' ? 1 : 2, receipt };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { exitCode, receipt } = await runBuildEvidence(process.env);
  process.stdout.write(JSON.stringify(receipt) + '\n');
  process.exitCode = exitCode;
}
