import pathlib
import sys
import tempfile
import unittest
import zipfile
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "scripts"))
from fetch_gtfs import validate, REQUIRED

class GTFSUpdateCheck(unittest.TestCase):
    def test_invalid_zip_or_missing_tables_is_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = pathlib.Path(tmp) / "feed.zip"
            with zipfile.ZipFile(p, "w") as z:
                z.writestr("routes.txt", "route_id,route_type\n1,3\n")
            with self.assertRaises(ValueError):
                validate(p)
    def test_required_table_headers_and_nonempty_rows(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = pathlib.Path(tmp) / "feed.zip"
            with zipfile.ZipFile(p, "w") as z:
                for name, fields in REQUIRED.items():
                    fields = sorted(fields)
                    z.writestr(name, ",".join(fields) + "\n" + ",".join("3" if f == "route_type" else "1" for f in fields) + "\n")
                z.writestr("calendar.txt", "service_id\n1\n")
            self.assertEqual(validate(p)["routes.txt"], 1)
