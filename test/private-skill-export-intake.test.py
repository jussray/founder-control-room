import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import zipfile
import stat
from unittest.mock import patch

ORIGINAL = '\n'.join([
"Allocate amber orchard parcels according to rainfall measurements and orchard boundary contour records.",
"Enumerate durable copper greenhouse labels alongside winter planting rotation and irrigation reservoir identifiers.",
"Preserve walnut harvest crates through temperature stabilization and humidity correction before deliberate storage.",
"Calculate willow drainage separation with contour geometry and sediment deposition across neighboring terraces.",
"Prepare cedar greenhouse inspections through calibrated frost sensors and seasonal airflow evaluation charts.",
"Bind maple restoration snapshots to verified nursery transplant notices and consolidated meadow plot coordinates."
]).encode()
LEGAL = '\n'.join([
"Copyright remains exclusively with the respective authors and licensors of the underlying materials.",
"Permission is hereby granted without fee to anyone obtaining copies of this documentation.",
"Commercial use requires explicit written consent unless otherwise specified by applicable licensing provisions.",
"The documentation is provided without warranties of merchantability fitness or applicability to particular circumstances.",
"Recipients acknowledge responsibility for compliance with relevant local regulations and jurisdiction specific obligations.",
"Neither contributors nor copyright holders shall be liable for damages arising from reliance on these materials."
]).encode()

FILE = Path(__file__).resolve().parents[1] / "scripts/private-skill-export-intake.py"
spec = importlib.util.spec_from_file_location("private_intake", FILE)
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class PrivateIntakeTests(unittest.TestCase):
    def test_zip_digest_and_no_extraction(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "skill.zip"
            with zipfile.ZipFile(p, "w") as z:
                z.writestr("folder/SKILL.md", b"abc")
                z.writestr("folder/extra.txt", b"xyz")
            self.assertEqual(m.intake(p)[0], ("folder/SKILL.md", b"abc"))
            self.assertEqual(m.fingerprint(b"abc")["gitBlob"], "f2ba8f84ab5c1bce84a7b441cb1959cfc7093b7f")
            self.assertFalse((Path(d) / "folder").exists())

    def test_archive_rejects_traversal_alias_symlink_and_nonregular(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "skill.zip"
            for bad in ["../SKILL.md", "/SKILL.md", "a\\\\SKILL.md", "a/%2e/SKILL.md", "a//SKILL.md", "a/./SKILL.md"]:
                with zipfile.ZipFile(p, "w") as z:
                    z.writestr(bad, b"x")
                with self.assertRaises(ValueError):
                    m.intake(p)
            with zipfile.ZipFile(p, "w") as z:
                z.writestr("a/SKILL.md", b"x")
                z.writestr("A/skill.md", b"y")
            with self.assertRaisesRegex(ValueError, "duplicate_archive_path"):
                m.intake(p)
            with zipfile.ZipFile(p, "w") as z:
                info=zipfile.ZipInfo("SKILL.md")
                info.create_system=3
                info.external_attr=(stat.S_IFLNK | 0o777) << 16
                z.writestr(info, b"elsewhere")
            with self.assertRaisesRegex(ValueError, "archive_nonregular_entry"):
                m.intake(p)
            with zipfile.ZipFile(p, "w") as z:
                z.writestr("a", b"x")
                z.writestr("a/SKILL.md", b"y")
            with self.assertRaisesRegex(ValueError, "archive_file_directory_alias"):
                m.intake(p)
            for order in [("collision", "collision/dir/"), ("collision/dir/", "collision")]:
                with zipfile.ZipFile(p, "w") as z:
                    z.writestr("SKILL.md", b"x")
                    for entry in order:z.writestr(entry, b"" if entry.endswith("/") else b"y")
                with self.assertRaisesRegex(ValueError,"archive_file_directory_alias"):
                    m.intake(p)

    def test_archive_size_and_count(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"skill.zip"
            with zipfile.ZipFile(p,"w",compression=zipfile.ZIP_DEFLATED) as z:
                z.writestr("SKILL.md", b"x"*(m.MAX_FILE+1))
            with self.assertRaisesRegex(ValueError,"archive_byte_bound"):
                m.intake(p)
            with zipfile.ZipFile(p,"w") as z:
                for i in range(m.MAX_FILES+1):z.writestr(f"{i}/SKILL.md", b"x")
            with self.assertRaisesRegex(ValueError,"archive_entry_bound"):
                m.intake(p)

    def test_raw_baseline_binding_similarity_and_output(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            data=ORIGINAL
            revised=data.replace(b"meadow plot coordinates.",b"meadow plot coordinates with measurements.")
            input_path=root/"SKILL.md"
            input_path.write_bytes(revised)
            commit="a"*40
            source=root/"sources"/"owner"/"project"/commit/"skills"/"SKILL.md"
            source.parent.mkdir(parents=True)
            source.write_bytes(data)
            record={"repository":"owner/project","commit":commit,"path":"skills/SKILL.md",
                    "exactCommitVerified":True,"fingerprint":m.fingerprint(data)}
            baseline=root/"baseline.json"
            baseline.write_text(json.dumps({"sourceEntries":[record]}))
            sources,_=m.read_owner_sources(baseline, root/"sources")
            match=m.compare(m.intake(input_path),sources)[0]["candidates"][0]
            self.assertEqual(match["status"],"similarity_review_candidate")
            self.assertGreaterEqual(match["similarity"],.95)
            self.assertEqual(m.compare(m.intake(input_path),sources,"1.00")[0]["candidates"],[])
            with self.assertRaisesRegex(ValueError,"invalid_similarity_threshold"):
                m.compare(m.intake(input_path),sources,"0.90")
            with self.assertRaisesRegex(ValueError,"invalid_similarity_threshold"):
                m.compare(m.intake(input_path),sources,"0.949999")
            self.assertEqual(m.compare([("SKILL.md",data)],sources)[0]["candidates"][0]["status"],"exact_bytes_observed")
            self.assertEqual(m.compare([("SKILL.md",b"unrelated short phrase")],sources)[0]["candidates"],[])
            output=root/"private.json"
            args=[sys.executable,str(FILE),"--input",str(input_path),"--output",str(output),
                  "--owner-baseline",str(baseline),"--owner-source-root",str(root/"sources")]
            subprocess.run(args,check=True)
            content=json.loads(output.read_text())
            self.assertFalse(content["usageVerified"])
            self.assertFalse(content["ownershipVerified"])
            self.assertFalse(content["authorizesExecution"])
            self.assertFalse(content["inventoryComplete"])
            self.assertNotIn("word0",output.read_text())
            self.assertEqual(stat.S_IMODE(output.stat().st_mode),0o600)
            self.assertNotEqual(subprocess.run(args,capture_output=True).returncode,0)
            source.write_bytes(b"incorrect")
            with self.assertRaisesRegex(ValueError,"owner_source_digest_mismatch"):
                m.read_owner_sources(baseline,root/"sources")

    def test_similarity_95_boundary_and_exact(self):
        original=ORIGINAL
        below=original.replace(b"meadow plot coordinates.",b"meadow plot coordinates and release measurements.")
        edge=original.replace(b"meadow plot coordinates.",b"meadow plot coordinates with measurements.")
        at=edge.replace(b"with measurements.",b"with measurements and release records.")
        rec={"repository":"owner/project","commit":"a"*40,"path":"skills/SKILL.md"}
        source=[(rec,original)]
        result=m.run_similarity_bridge([original.decode()],below.decode(),10)
        self.assertEqual(result[0]["jaccardBps"],9482)
        self.assertEqual(result[0]["status"],"insufficient_distinctive_overlap")
        self.assertEqual(m.compare([("SKILL.md",below)],source,"0.95")[0]["candidates"],[])
        edge_result=m.compare([("SKILL.md",at)],[(rec,edge)],"0.95")[0]["candidates"]
        self.assertEqual(edge_result[0]["similarity"],0.95)
        self.assertEqual(edge_result[0]["strictEvidence"]["jaccardBps"],9500)
        self.assertEqual(m.compare([("SKILL.md",at)],[(rec,edge)],"0.950001")[0]["candidates"],[])
        self.assertEqual(m.compare([("SKILL.md",edge)],source,"0.95")[0]["candidates"][0]["similarity"],0.9649)
        self.assertEqual(m.compare([("SKILL.md",original)],source,"1.00")[0]["candidates"][0]["status"],"exact_bytes_observed")
        for invalid in ["0.90","0.949999","1.000001","NaN","0.9"]:
            with self.assertRaisesRegex(ValueError,"invalid_similarity_threshold"):
                m.compare([("SKILL.md",original)],source,invalid)

    def test_legal_boilerplate_and_bridge_unavailable(self):
        rec={"repository":"owner/project","commit":"a"*40,"path":"skills/SKILL.md"}
        changed=LEGAL.replace(b"these materials.",b"these documents.")
        appendix=LEGAL+b"\nAppendix"
        for candidate in [changed,appendix]:
            strict=m.run_similarity_bridge([LEGAL.decode()],candidate.decode(),10)
            self.assertEqual(strict[0]["status"],"insufficient_distinctive_content")
            self.assertEqual(m.compare([("SKILL.md",candidate)],[(rec,LEGAL)])[0]["candidates"],[])
        with patch.object(m,"BRIDGE",Path("/unlikely-missing-bridge.mjs")):
            result=m.compare([("SKILL.md",changed)],[(rec,LEGAL)])[0]
            self.assertEqual(result["status"],"similarity_unverified")
            self.assertEqual(result["unverifiedNonexactCount"],1)
            self.assertEqual(result["candidates"],[])
            self.assertEqual(m.compare([("SKILL.md",LEGAL)],[(rec,LEGAL)])[0]["candidates"][0]["status"],"exact_bytes_observed")
        with patch.object(m,"run_similarity_bridge",return_value=None):
            self.assertEqual(m.compare([("SKILL.md",changed)],[(rec,LEGAL)])[0]["status"],"similarity_unverified")

    def test_source_symlink_and_no_verified_flag(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d); path=root/"owner"/"project"/("a"*40)/"SKILL.md"
            path.parent.mkdir(parents=True)
            real=root/"real"
            real.write_bytes(b"abc")
            path.symlink_to(real)
            baseline=root/"baseline.json"
            record={"repository":"owner/project","commit":"a"*40,"path":"SKILL.md",
                    "exactCommitVerified":True,"fingerprint":m.fingerprint(b"abc")}
            baseline.write_text(json.dumps({"sourceEntries":[record]}))
            with self.assertRaises(OSError):
                m.read_owner_sources(baseline,root)
            record["exactCommitVerified"]=False
            baseline.write_text(json.dumps({"sourceEntries":[record]}))
            with self.assertRaisesRegex(ValueError,"unverified_owner_source"):
                m.read_owner_sources(baseline,root)

if __name__=="__main__":
    unittest.main(verbosity=2)
