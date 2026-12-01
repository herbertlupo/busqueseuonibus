import os,pathlib,subprocess,sys,tempfile,unittest
class AndroidVersionTest(unittest.TestCase):
    def test_release_version_and_monotonic_internal_code(self):
        script=pathlib.Path(__file__).resolve().parents[1]/'scripts/android_version.py'
        with tempfile.TemporaryDirectory() as d:
            gradle=pathlib.Path(d)/'android/app/build.gradle'
            gradle.parent.mkdir(parents=True)
            gradle.write_text('defaultConfig {\n    versionCode 1\n    versionName "0.0.1"\n}\n',encoding='utf-8')
            for sequence in (72,73):
                subprocess.run([sys.executable,str(script)],cwd=d,env={**os.environ,'BSO_SEQUENCE':str(sequence),'BSO_VERSION':f'1.0.{sequence}'},check=True)
                result=gradle.read_text(encoding='utf-8')
                self.assertIn(f'versionCode {1000+sequence}',result)
                self.assertIn(f'versionName "1.0.{sequence}"',result)
