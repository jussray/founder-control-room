import hashlib
import io
import json
import unittest
import zipfile

from codex_review_archive import verify_archive


def digest(data):
    return 'sha256:' + hashlib.sha256(data).hexdigest()


def fixture():
    patch = b'diff --git a/src/a.ts b/src/a.ts\n'
    subject = dict(schemaVersion=1, provenance='FOUNDER_DISPATCH_PROVIDER_READBACK',
                   repository='jussray/founder-control-room', pullRequest=12,
                   baseSha='a'*40, headSha='b'*40, reviewId=34, commentId=56,
                   recurrenceFingerprint='sha256:'+'c'*64,
                   findingPathHash=digest(b'src/a.ts'), repairKey='sha256:'+'d'*64,
                   authority='LOCAL_CANDIDATE_ONLY', modelPassLimit=1,
                   authorizesMerge=False, authorizesDeploy=False)
    receipt = dict(subject, state='LOCAL_REGRESSION_VERIFIED_REVIEW_REQUIRED',
                   patchSha256=digest(patch)[7:], verificationRun='100',
                   scope=dict(source='src/a.ts', regression='src/a.test.ts'),
                   red=dict(assertions=2, passed=1, failed=1),
                   green=dict(assertions=2, passed=2, failed=0),
                   focusedRegressionVerified=True, fullCiVerified=False,
                   remoteCommitVerified=False, rootCauseIndependentlyVerified=False,
                   councilApproved=False, executiveApproved=False,
                   productionVerified=False, tokenUsage='UNKNOWN',
                   nextGate='FCR_AUTHENTICATED_PR_REPAIR_PROPOSAL')
    return subject, receipt, patch


def archive(receipt, patch, extra=None):
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('review-repair-receipt.json', json.dumps(receipt))
        z.writestr('staged.patch', patch)
        if extra:
            z.writestr(extra, b'extra')
    return stream.getvalue()


class ArchiveTests(unittest.TestCase):
    def test_valid(self):
        s, r, p = fixture()
        a = archive(r, p)
        self.assertEqual(verify_archive(a, digest(a), s, '100')['state'], 'ARCHIVE_CONTENT_BOUND')

    def test_bad_archive_digest(self):
        s, r, p = fixture()
        with self.assertRaises(ValueError):
            verify_archive(archive(r, p), 'sha256:'+'0'*64, s, '100')

    def test_changed_patch(self):
        s, r, p = fixture()
        a = archive(r, p+b'changed')
        with self.assertRaises(ValueError):
            verify_archive(a, digest(a), s, '100')

    def test_wrong_subject_or_authority(self):
        for field, value in [('headSha','f'*40), ('reviewId', 35), ('authorizesMerge', True), ('councilApproved', True), ('verificationRun','101'), ('schemaVersion',True)]:
            with self.subTest(field=field):
                s, r, p = fixture()
                r[field] = value
                a = archive(r, p)
                with self.assertRaises(ValueError):
                    verify_archive(a, digest(a), s, '100')

    def test_bad_scope_or_regression(self):
        for field, value in [('scope',dict(source='src/b.ts',regression='src/b.test.ts')), ('red',dict(assertions=2,passed=2,failed=0)), ('green',dict(assertions=2,passed=1,failed=1)), ('green',dict(assertions=3,passed=3,failed=0))]:
            with self.subTest(field=field):
                s, r, p = fixture()
                r[field] = value
                a = archive(r, p)
                with self.assertRaises(ValueError):
                    verify_archive(a, digest(a), s, '100')

    def test_extra_or_oversize_entry(self):
        s, r, p = fixture()
        for a in [archive(r,p,'../unexpected'), archive(r,b'x'*131073)]:
            with self.assertRaises(ValueError):
                verify_archive(a, digest(a), s, '100')

if __name__ == '__main__':
    unittest.main()
