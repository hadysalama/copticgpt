"""Verify the compiled app's packaged assets against this build's dist tree."""
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path, PurePosixPath
from zipfile import ZipFile
import json
import re


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def verify(archive, dist):
    names = archive.namelist()
    private = re.compile(
        r"(^|/)(\.env(\.|$)|\.local/|references/)|"
        r"\.(pdf|epub|docx|sqlite3?|p12|pem|key|keystore|jks|gguf|litertlm|e5pack)$",
        re.I,
    )
    credentials = re.compile(
        rb"pcsk_[\w-]{16,}|sk-or-v\d+-[\w-]{16,}|(?:PINECONE|OPENROUTER)_API_KEY|"
        rb"-----BEGIN [A-Z ]*PRIVATE KEY-----|postgres(?:ql)?://[^\s:/]+:[^\s@]+@"
    )
    require(len(set(names)) == len(names), "Duplicate file names in archive")
    require(not any(private.search(path) for path in names), "Possible private file in archive")
    entries = [p for p in names if p.endswith('/public/index.html')]
    require(len(entries) == 1, "The compiled app needs exactly one bundled web entry point")
    base = entries[0].removesuffix('index.html')
    root = base.removesuffix('public/')
    if root == 'assets/':
        for abi in ('arm64-v8a', 'x86_64'):
            require(f'lib/{abi}/liblitertlm_jni.so' in names, 'Missing LiteRT-LM runtime for ' + abi)
    else:
        require(root.endswith('.app/'), 'Unknown app bundle')
        require(root + 'Frameworks/CLiteRTLM.framework/CLiteRTLM' in names, 'Missing embedded iOS LiteRT-LM')
    config = json.loads(archive.read(root + 'capacitor.config.json'))
    require(config.get('loggingBehavior') == 'none', 'Native bridge logging must be disabled')
    require(not config.get('server', {}).get('url'), 'Web content must be loaded from the package')
    for filename in names:
        path = PurePosixPath(filename)
        require(not path.is_absolute() and '..' not in path.parts, 'Unexpected archive path')
        previous = b''
        with archive.open(filename) as f:
            while chunk := f.read(1024 * 1024):
                data = previous + chunk
                require(not credentials.search(data), "Possible server credential in archive")
                previous = data[-512:]
    required = [
        'index.html', 'bible/en.json', 'bible/ar.json', 'bible/cop.json', 'bible/fathers.json',
        'fonts/NotoSansCoptic-Regular.ttf', 'fonts/OFL.txt',
        *[f'bible/early-{i}.json' for i in range(8)],
        'runtime/voice-v1/transformers.min.js', 'runtime/voice-v1/ort.min.js',
        'runtime/voice-v1/ort-wasm-simd-threaded.jsep.wasm',
        'runtime/voice-v1/ort-wasm-simd-threaded.jsep.js', 'runtime/voice-v1/phonemizer.js',
    ]
    require(all(base + path in names for path in required), 'Missing bundled study or speech file')
    count = 0
    for path in dist.rglob('*'):
        if not path.is_file():
            continue
        relative = path.relative_to(dist).as_posix()
        require(not private.search(relative) and not path.is_symlink(), 'Unexpected build file')
        require(base + relative in names, 'Missing app file ' + relative)
        expected = sha256(path.read_bytes()).digest()
        require(sha256(archive.read(base + relative)).digest() == expected, 'Changed app file ' + relative)
        count += 1
    require(count >= len(required), 'Check the location of dist')
    print(f'Checked {count} bundled files, native runtime, bridge settings and archive contents.')


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('app', type=Path, help='Android APK or zipped iOS Simulator app')
    parser.add_argument('--dist', type=Path, default=Path('dist'))
    args = parser.parse_args()
    with ZipFile(args.app) as package:
        verify(package, args.dist)
