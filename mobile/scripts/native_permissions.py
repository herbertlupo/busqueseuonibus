import pathlib, sys, plistlib
root=pathlib.Path(__file__).resolve().parents[1]
platform=sys.argv[1]
if platform=='android':
    p=root/'android/app/src/main/AndroidManifest.xml'
    s=p.read_text(encoding='utf-8')
    for permission in ['INTERNET','ACCESS_COARSE_LOCATION','ACCESS_FINE_LOCATION']:
        name='android.permission.'+permission
        if name not in s:
            s=s.replace('</manifest>',f'    <uses-permission android:name="{name}" />\n</manifest>')
    p.write_text(s,encoding='utf-8')
elif platform=='ios':
    p=root/'ios/App/App/Info.plist'
    with p.open('rb') as f: data=plistlib.load(f)
    msg='Usamos sua localização para localizar pontos de ônibus próximos.'
    data['NSLocationWhenInUseUsageDescription']=msg
    data['NSLocationAlwaysAndWhenInUseUsageDescription']=msg
    with p.open('wb') as f: plistlib.dump(data,f,sort_keys=False)
    p=root/'ios/App/App/PrivacyInfo.xcprivacy'
    if not p.exists():
        with p.open('wb') as f:
            plistlib.dump({'NSPrivacyTracking':False,'NSPrivacyTrackingDomains':[],'NSPrivacyCollectedDataTypes':[],'NSPrivacyAccessedAPITypes':[{'NSPrivacyAccessedAPIType':'NSPrivacyAccessedAPICategoryUserDefaults','NSPrivacyAccessedAPITypeReasons':['CA92.1']}]},f)
else: raise ValueError(platform)
print('Permissões configuradas: '+platform)
