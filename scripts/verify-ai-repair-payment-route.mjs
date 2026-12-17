import { execFileSync } from 'node:child_process';

const MONEY = /(?:jusspay|stripe|shopify|payment|billing|commerce|checkout|merchant|payout|refund|fulfillment|webhook|entitlement|automatictax|automatic_tax|taxrate|tax_rate|taxbehavior|tax_behavior|paidorder|paid_order|priceid|price_id|price_map|receipt)/i;
const OPAQUE = /^(?:Binary files |GIT binary patch|Submodule |(?:old|new|new file|deleted file) mode (?:120000|160000))/m;
const DIFF = ['diff', '--no-renames', '--no-ext-diff', '--no-textconv', '--no-color', '--no-relative'];

function readGit(...args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
}

const files = readGit(...DIFF, '--name-only', '-z', 'HEAD', '--').split('\0').filter(Boolean);
if (!files.length) throw new Error('No repair candidate; refusing to select a write route.');
// Include unchanged context in touched files: a generic control-flow edit can
// change a nearby payment path without editing payment-specific words.
const patch = readGit(...DIFF, '--unified=1000000', 'HEAD', '--');
const touchedMoney = patch.split('\n').some((line) => /^[ +\-]/.test(line) && MONEY.test(line));
const review = files.some((path) => MONEY.test(path)) || OPAQUE.test(patch) || touchedMoney;
process.stdout.write(review ? 'review-required\n' : 'ordinary-code\n');
