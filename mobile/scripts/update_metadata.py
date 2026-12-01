import hashlib,json,os,pathlib
def write_metadata(mobile,www):
    files=['package-lock.json','capacitor.config.json','scripts/native_permissions.py']+sorted(str(p.relative_to(mobile)).replace('\\','/') for p in (mobile/'native').rglob('*.java'))
    platform=os.environ.get('BSO_PLATFORM','android')
    if platform not in ('android','ios'): raise RuntimeError('Plataforma inválida')
    if platform=='ios':
        files=['package-lock.json','capacitor.config.json','scripts/native_permissions.py']+sorted(str(p.relative_to(mobile)).replace('\\','/') for p in (mobile/'native/ios').rglob('*') if p.is_file())
    digest=hashlib.sha256()
    if platform=='ios':
        digest.update(b'bso-ios-v1:spm:deployment17')
        digest.update((mobile.parent/'.github/workflows/mobile-ios.yml').read_bytes())
    for name in files:
        p=mobile/name
        if not p.exists(): raise RuntimeError('Execute npm install antes do build: '+name)
        digest.update(name.encode());digest.update(p.read_bytes())
    public=os.environ.get('BSO_OTA_PUBLIC_KEY','')
    digest.update(public.encode())
    meta={'schema':1,'sequence':int(os.environ.get('BSO_SEQUENCE','0')),'version':os.environ.get('BSO_VERSION','dev-local'),'abi':digest.hexdigest(),'publicKey':public}
    if platform=='ios': meta['platform']='ios'
    (www/'update-build.json').write_text(json.dumps(meta),encoding='utf-8')
    return meta
