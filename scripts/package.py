"""Run from the project root after npm run verify. No personal folders or secrets."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json, re, hashlib

root=Path.cwd()
def files(path):
    return [f for f in Path(path).rglob('*') if f.is_file()]
def tree(paths):
    return [p for name in paths.split() for p in files(name)]
shared=list(map(Path,['.env.example','modules.json','LICENSE','README.md','THIRD-PARTY-NOTICES.txt','启动研径.cmd']))+tree('server shared docs')
source=shared+tree('.github scripts tests src public')+list(map(Path,'.gitignore .prettierrc.json package.json package-lock.json index.html tsconfig.json vite.config.ts'.split()))
runtime=shared+tree('dist')+[Path('scripts/migrate.ts')]
assert Path('dist/index.html').is_file()
for m in json.loads(Path('modules.json').read_text('utf8')):
    module=Path('modules')/m['slug']
    source.extend(p for p in files(module) if not set(p.parts)&{'node_modules','dist','.work','data'})
    if m['slug']=='kaoyan':
        assert (module/'dist/index.html').is_file()
        runtime.extend(files(module/'dist')+files(module/'server')+[module/'center.ts',module/'types.ts'])
    else:
        raise ValueError('Add approved runtime files for '+m['slug'])
runtime.extend(p for p in files('node_modules/zod') if (p.name in ('LICENSE','package.json') or p.suffix in ('.js','.cjs')) and not set(p.parts)&{'src','v3','mini','v4-mini'})
for f in Path('docs').glob('*.png'):
    assert f.stat().st_size>5000
for link in re.findall(r'\]\(([^)]+)\)',Path('README.md').read_text('utf8')):
    assert link.startswith('http') or Path(link).exists(),link
for variant,items in [('source',source),('local',runtime)]:
    dest='GradTrail-'+variant+'.zip'
    with ZipFile(dest,'w',compression=ZIP_DEFLATED,compresslevel=7) as z:
        for p in sorted(items):
            assert p.resolve().is_relative_to(root) and not p.is_symlink()
            assert not set(p.parts)&{'.work','.git','data','__pycache__'}
            assert not p.name.startswith('.env') or p.name=='.env.example'
            assert not any(ext in p.name for ext in ['.sqlite','.pem','.log','.db','.zip','.key'])
            if variant=='source': assert not set(p.parts)&{'dist','node_modules'}
            z.write(p,p.as_posix())
        if variant=='local':
            z.writestr('package.json',json.dumps(dict(name='gradtrail-local',private=True,type='module',engines={'node':'>=24'},scripts={'start':'node server/index.ts'})))
            z.writestr('使用说明.txt',('研径 GradTrail · 考研研习室\r\n请完整解压到可写目录。需要 Node.js 24 或更高版本。双击“启动研径.cmd”，保持窗口打开。无需 npm 安装。\r\n访问 http://127.0.0.1:4374/ 。按 Ctrl+C 停止。档案保存在 data 文件夹，请妥善备份。首次注册后自动登录。旧版单人档案归首个注册账号。\r\n使用说明见 README.md。').encode('utf-8-sig'))
    with ZipFile(dest) as z:
        assert z.testzip() is None and len(set(z.namelist()))==len(z.namelist())
        print(dest,len(z.namelist()),Path(dest).stat().st_size,hashlib.sha256(Path(dest).read_bytes()).hexdigest())
