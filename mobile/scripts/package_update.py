import base64,hashlib,json,pathlib,subprocess,sys,zipfile
root=pathlib.Path('www')
out=pathlib.Path('dist')
meta=json.loads((root/'update-build.json').read_text(encoding='utf-8'))
if not meta.get('publicKey') or meta['sequence']<=0:raise RuntimeError('Build não assinado')
zip_path=out/'web-bundle.zip'
with zipfile.ZipFile(zip_path,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
    for p in sorted(root.rglob('*')):
        if p.is_file():z.write(p,p.relative_to(root).as_posix())
prefix='bso-ios-' if meta.get('platform')=='ios' else 'bso-mobile-'
manifest={'schema':1,'sequence':meta['sequence'],'version':meta['version'],'tag':prefix+str(meta['sequence']),'abi':meta['abi'],'sha256':hashlib.sha256(zip_path.read_bytes()).hexdigest()}
if meta.get('platform')=='ios': manifest['platform']='ios'
payload=json.dumps(manifest,separators=(',',':')).encode()
signature=subprocess.run(['openssl','dgst','-sha256','-sign',sys.argv[1]],input=payload,stdout=subprocess.PIPE,check=True).stdout
(out/'update.json').write_text(json.dumps({'payload':base64.b64encode(payload).decode(),'signature':base64.b64encode(signature).decode()}),encoding='utf-8')
