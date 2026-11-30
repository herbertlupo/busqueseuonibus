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
    s=s.replace('@mipmap/ic_launcher_round','@drawable/bso_launcher').replace('@mipmap/ic_launcher','@drawable/bso_launcher')
    p.write_text(s,encoding='utf-8')
    res=p.parent/'res'
    drawable=res/'drawable'; drawable.mkdir(exist_ok=True)
    adaptive=res/'drawable-v26'; adaptive.mkdir(exist_ok=True)
    foreground='''<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
    <path android:fillColor="#FFFFFF" android:pathData="M35,30 Q54,25 73,30 Q78,32 78,39 L78,72 Q78,77 73,77 L73,83 L64,83 L64,77 L44,77 L44,83 L35,83 L35,77 Q30,77 30,72 L30,39 Q30,32 35,30 Z"/>
    <path android:fillColor="#174B65" android:pathData="M36,38 L72,38 L72,55 L36,55 Z M39,62 A4,4 0,1 0,47 62 A4,4 0,1 0,39 62 M61,62 A4,4 0,1 0,69 62 A4,4 0,1 0,61 62"/>
    <path android:fillColor="#D87832" android:pathData="M43,33 L65,33 L65,36 L43,36 Z"/>
    </vector>'''
    (drawable/'bso_bus_foreground.xml').write_text(foreground,encoding='utf-8')
    legacy=foreground.replace('<path android:fillColor="#FFFFFF"','<path android:fillColor="#174B65" android:pathData="M0,0 L108,0 L108,108 L0,108 Z"/><path android:fillColor="#FFFFFF"',1)
    (drawable/'bso_launcher.xml').write_text(legacy,encoding='utf-8')
    (adaptive/'bso_launcher.xml').write_text('''<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/bso_icon_background"/><foreground android:drawable="@drawable/bso_bus_foreground"/></adaptive-icon>''',encoding='utf-8')
    values=res/'values';values.mkdir(exist_ok=True)
    (values/'bso_icon.xml').write_text('<resources><color name="bso_icon_background">#174B65</color></resources>',encoding='utf-8')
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
