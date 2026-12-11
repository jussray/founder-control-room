import { runHistoryPilotCli } from './publishingHistoryPilot.mjs';
try {
  const summary=await runHistoryPilotCli({args:process.argv.slice(2),env:process.env});
  console.log(JSON.stringify(summary));
} catch {
  console.error('Publishing history pilot failed; inspect the local policy, private input permissions, key and storage. No publication authorized.');
  process.exitCode=1;
}
