import pathlib, sys, plistlib, shutil, re
root=pathlib.Path(__file__).resolve().parents[1]
platform=sys.argv[1]
if platform=='android':
    p=root/'android/app/src/main/AndroidManifest.xml'
    s=p.read_text(encoding='utf-8')
    for permission in ['INTERNET','ACCESS_COARSE_LOCATION','ACCESS_FINE_LOCATION','FOREGROUND_SERVICE','FOREGROUND_SERVICE_LOCATION','POST_NOTIFICATIONS','VIBRATE']:
        name='android.permission.'+permission
        if name not in s:
            s=s.replace('</manifest>',f'    <uses-permission android:name="{name}" />\n</manifest>')
    s=s.replace('@mipmap/ic_launcher_round','@drawable/bso_launcher').replace('@mipmap/ic_launcher','@drawable/bso_launcher')
    if 'android:name=".TripService"' not in s:
        s=s.replace('</application>','    <service android:name=".TripService" android:exported="false" android:foregroundServiceType="location" />\n    </application>',1)
    if 'android:name=".TransitWidget"' not in s:
        s=s.replace('</application>','    <receiver android:name=".TransitWidget" android:exported="true"><intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter><meta-data android:name="android.appwidget.provider" android:resource="@xml/bso_widget_info" /></receiver>\\n    </application>',1)
    p.write_text(s,encoding='utf-8')
    java=p.parent/'java/br/com/lupotec/busqueseuonibus'
    for source in sorted((root/'native/android').glob('*.java')):
        shutil.copy2(source,java/source.name)
    activity=java/'MainActivity.java'
    code=activity.read_text(encoding='utf-8')
    if 'registerPlugin(TripPlugin.class)' not in code:
        if re.search(r'void\s+onCreate\s*\(',code):
            code,n=re.subn(r'(void\s+onCreate\s*\([^)]*\)\s*\{)',r'\1\n        registerPlugin(TripPlugin.class);',code,count=1)
        else:
            code,n=re.subn(r'(class\s+MainActivity\s+extends\s+BridgeActivity\s*\{)',r'\1\n    @Override public void onCreate(android.os.Bundle savedInstanceState) {\n        registerPlugin(TripPlugin.class);\n        super.onCreate(savedInstanceState);\n    }\n',code,count=1)
        if n!=1: raise RuntimeError('MainActivity: não foi possível registrar TripPlugin')
        activity.write_text(code,encoding='utf-8')
    res=p.parent/'res'
    layout=res/'layout'; layout.mkdir(exist_ok=True)
    xml=res/'xml'; xml.mkdir(exist_ok=True)
    (layout/'bso_widget.xml').write_text('<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android" android:id="@+id/bso_widget_root" android:layout_width="match_parent" android:layout_height="match_parent" android:orientation="vertical" android:padding="12dp" android:background="#07535B"><TextView android:id="@+id/bso_widget_title" android:layout_width="match_parent" android:layout_height="wrap_content" android:textColor="#FFFFFF" android:textStyle="bold" android:textSize="16sp" android:maxLines="1"/><TextView android:id="@+id/bso_widget_rows" android:layout_width="match_parent" android:layout_height="0dp" android:layout_weight="1" android:textColor="#FFFFFF" android:textSize="13sp" android:maxLines="5"/><TextView android:id="@+id/bso_widget_time" android:layout_width="match_parent" android:layout_height="wrap_content" android:textColor="#D5F1EE" android:textSize="11sp"/></LinearLayout>',encoding='utf-8')
    (xml/'bso_widget_info.xml').write_text('<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android" android:minWidth="180dp" android:minHeight="100dp" android:updatePeriodMillis="0" android:initialLayout="@layout/bso_widget" android:resizeMode="horizontal|vertical" android:widgetCategory="home_screen" />',encoding='utf-8')
    drawable=res/'drawable'; drawable.mkdir(exist_ok=True)
    adaptive=res/'drawable-v26'; adaptive.mkdir(exist_ok=True)
    foreground='''<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
    <path android:fillColor="#FFFFFF" android:pathData="M35,30 Q54,25 73,30 Q78,32 78,39 L78,72 Q78,77 73,77 L73,83 L64,83 L64,77 L44,77 L44,83 L35,83 L35,77 Q30,77 30,72 L30,39 Q30,32 35,30 Z"/>
    <path android:fillColor="#174B65" android:pathData="M36,38 L72,38 L72,55 L36,55 Z M39,62 A4,4 0,1 0,47 62 A4,4 0,1 0,39 62 M61,62 A4,4 0,1 0,69 62 A4,4 0,1 0,61 62"/>
    <path android:fillColor="#D87832" android:pathData="M43,33 L65,33 L65,36 L43,36 Z"/>
    </vector>'''
    (drawable/'bso_bus_foreground.xml').write_text(foreground,encoding='utf-8')
    (drawable/'bso_notification.xml').write_text('''<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24"><path android:fillColor="#FFFFFF" android:fillType="evenOdd" android:pathData="M4,5 Q4,2 12,2 Q20,2 20,5 L20,18 L18,18 L18,21 L15,21 L15,18 L9,18 L9,21 L6,21 L6,18 L4,18 Z M6,6 L6,12 L18,12 L18,6 Z M7,14 L7,16 L9,16 L9,14 Z M15,14 L15,16 L17,16 L17,14 Z"/></vector>''',encoding='utf-8')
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
