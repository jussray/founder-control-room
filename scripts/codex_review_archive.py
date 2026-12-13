"""Validate an exact GitHub repair archive without extracting or executing it."""
import hashlib
import io
import json
import re
import sys
import zipfile
from pathlib import Path


MAX_ARCHIVE = 1048576
LIMITS = {'review-repair-receipt.json': 32768, 'staged.patch': 131072}
FLAGS = ('fullCiVerified', 'remoteCommitVerified', 'rootCauseIndependentlyVerified',
         'councilApproved', 'executiveApproved', 'productionVerified')


def digest(data):
    return 'sha256:' + hashlib.sha256(data).hexdigest()


def require(condition):
    if not condition:
        raise ValueError('CODEX_ARCHIVE_EVIDENCE_MISMATCH')


def unique_object(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs))
    return obj


def parse(data):
    return json.loads(data, object_pairs_hook=unique_object)


def verify_archive(raw, expected_digest, subject, run_id):
    require(0 < len(raw) <= MAX_ARCHIVE and digest(raw) == expected_digest)
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        entries = z.infolist()
        require(len(entries) == 2 and {e.filename for e in entries} == LIMITS.keys())
        for e in entries:
            require(not e.is_dir() and 0 < e.file_size <= LIMITS[e.filename])
        receipt = parse(z.read('review-repair-receipt.json'))
        patch = z.read('staged.patch')
    require(isinstance(receipt, dict) and isinstance(subject, dict))
    require(set(receipt) == set(subject) | {'state','patchSha256','verificationRun','scope','red','green',
            'focusedRegressionVerified','tokenUsage','nextGate'} | set(FLAGS))
    require(all(k in receipt and type(receipt[k]) is type(v) and receipt[k] == v for k,v in subject.items()))
    require(receipt['state'] == 'LOCAL_REGRESSION_VERIFIED_REVIEW_REQUIRED' and receipt['verificationRun'] == run_id)
    require(receipt['patchSha256'] == digest(patch)[7:] and 0 < len(patch) <= LIMITS['staged.patch'])
    require(receipt['focusedRegressionVerified'] is True and all(receipt[k] is False for k in FLAGS))
    require(subject.get('authorizesMerge') is False and subject.get('authorizesDeploy') is False)
    require(receipt['tokenUsage'] == 'UNKNOWN' and receipt['nextGate'] == 'FCR_AUTHENTICATED_PR_REPAIR_PROPOSAL')
    scope = receipt['scope']
    require(isinstance(scope, dict) and set(scope) == {'source','regression'})
    source = scope['source']
    require(isinstance(source, str) and bool(re.fullmatch(r'src/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\.ts', source)))
    require(scope['regression'] == source[:-3]+'.test.ts' and digest(source.encode()) == subject.get('findingPathHash'))
    for counts in (receipt['red'], receipt['green']):
        require(isinstance(counts, dict) and set(counts) == {'assertions','passed','failed'})
        require(all(type(n) is int and 0 <= n <= 10000 for n in counts.values()))
        require(counts['assertions'] > 0 and counts['passed'] + counts['failed'] == counts['assertions'])
    require(receipt['red']['failed'] > 0 and receipt['green']['failed'] == 0)
    require(receipt['red']['assertions'] == receipt['green']['assertions'])
    return {'state':'ARCHIVE_CONTENT_BOUND','archiveDigest':expected_digest,'patchSha256':receipt['patchSha256'],
            'verificationRun':run_id,'repairKey':subject['repairKey'],'artifactBytesVerifiedInRunner':True,
            'regressionReexecuted':False,'authorizesMerge':False,'authorizesDeploy':False}


def main():
    archive, expected_digest, subject_file, run_id = sys.argv[1:]
    with Path(archive).open('rb') as f:
        raw = f.read(MAX_ARCHIVE+1)
    with Path(subject_file).open('rb') as f:
        subject = parse(f.read(32769))
    print(json.dumps(verify_archive(raw, expected_digest, subject, run_id), separators=(',', ':')))


if __name__ == '__main__':
    try:
        main()
    except Exception:
        sys.exit('CODEX_ARCHIVE_EVIDENCE_MISMATCH')
