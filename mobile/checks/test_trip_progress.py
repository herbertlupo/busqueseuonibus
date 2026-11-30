import pathlib, subprocess, tempfile, unittest

class TripProgressTest(unittest.TestCase):
    def test_native_matching(self):
        mobile=pathlib.Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory() as out:
            subprocess.run(['javac','-encoding','UTF-8','-d',out,str(mobile/'native/android/TripProgress.java'),str(mobile/'checks/TripProgressCheck.java')],check=True)
            subprocess.run(['java','-cp',out,'br.com.lupotec.busqueseuonibus.TripProgressCheck'],check=True)
