import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const image = process.env.GATEWAY_TEST_IMAGE || 'shoploc-frontend';
const config = fileURLToPath(new URL('../nginx.conf', import.meta.url));
const tempDir = mkdtempSync(join(tmpdir(), 'shoploc-gateway-test-'));
const mockConfig = join(tempDir, 'mock.conf');
let containerId;

const mock = `
server {
  listen 8080;
  client_max_body_size 0;
  location / {
    default_type text/plain;
    return 200 "$request_method|$request_uri|$http_x_city";
  }
}
`;

const checks = String.raw`
set -eu
fail() { echo "$1" >&2; exit 1; }
base='http://127.0.0.1'
i=0
until wget -qO /dev/null --header='Host: lille.shoploc.local' "$base/api/products"; do
  i=$((i + 1))
  [ "$i" -lt 10 ] || fail 'Nginx ne répond pas.'
  sleep 1
done

response="$(wget -qO- --header='Host: lille.shoploc.local' --header='X-City: paris' "$base/api/articles/article/images/image?size=small")"
[ "$response" = 'GET|/api/articles/article/images/image?size=small|lille' ] || fail 'Routage image ou ville incorrect.'
response="$(wget -qO- --header='Host: lille.shoploc.local' "$base/api/products?page=1")"
[ "$response" = 'GET|/api/products?page=1|lille' ] || fail 'Routage du catalogue incorrect.'
response="$(wget -qO- --header='Host: lille.shoploc.local' "$base/api/cart?include=items")"
[ "$response" = 'GET|/api/cart?include=items|lille' ] || fail 'Routage du panier incorrect.'

# Connexion : la première tentative et une rafale de 5 passent, la suivante reçoit 429
for n in 1 2 3 4 5 6; do
  response="$(wget -qO- --header='Host: lille.shoploc.local' --header='X-City: paris' --post-data='{}' "$base/api/users/auth/login")" || fail "Connexion $n refusée avant la limite."
  [ "$response" = 'POST|/api/users/auth/login|lille' ] || fail 'Routage de la connexion ou ville incorrect.'
done
status="$(wget -SO /dev/null --header='Host: lille.shoploc.local' --post-data='{}' "$base/api/users/auth/login" 2>&1 || true)"
printf '%s\n' "$status" | grep -q 'HTTP/1.1 429' || fail 'Limite des connexions non appliquée.'
response="$(wget -qO- --header='Host: lille.shoploc.local' "$base/api/users/me")"
[ "$response" = 'GET|/api/users/me|lille' ] || fail 'Limite des connexions appliquée aux autres routes.'

dd if=/dev/zero bs=1024 count=2049 2>/dev/null | tr '\000' x >/tmp/upload-2m
dd if=/dev/zero bs=1024 count=3073 2>/dev/null | tr '\000' x >/tmp/upload-over-3m
response="$(wget -qO- --header='Host: lille.shoploc.local' --post-file=/tmp/upload-2m "$base/api/stores/store/articles/article/images")"
[ "$response" = 'POST|/api/stores/store/articles/article/images|lille' ] || fail 'Envoi image rejeté ou mal routé.'
status="$(wget -SO /dev/null --header='Host: lille.shoploc.local' --post-file=/tmp/upload-over-3m "$base/api/stores/store/articles/article/images" 2>&1 || true)"
printf '%s\n' "$status" | grep -q 'HTTP/1.1 413' || fail 'Limite de 3 Mo non appliquée aux images.'
status="$(wget -SO /dev/null --header='Host: lille.shoploc.local' --post-file=/tmp/upload-2m "$base/api/stores/store/articles" 2>&1 || true)"
printf '%s\n' "$status" | grep -q 'HTTP/1.1 413' || fail 'Limite des autres routes modifiée.'
status="$(wget -SO /dev/null --header='Host: unknown.example' "$base/api/articles/article/images/image" 2>&1 || true)"
printf '%s\n' "$status" | grep -q 'HTTP/1.1 404' || fail 'Hôte inconnu accepté.'
echo 'Tests de la passerelle réussis.'
`;

try {
    writeFileSync(mockConfig, mock);
    containerId = execFileSync('docker', [
        'run', '-d', '--rm', '--network', 'none',
        '--add-host', 'store-service-lille:127.0.0.1',
        '--add-host', 'user-service-lille:127.0.0.1',
        '--add-host', 'order-service-lille:127.0.0.1',
        '--mount', `type=bind,source=${config},target=/etc/nginx/conf.d/default.conf,readonly`,
        '--mount', `type=bind,source=${mockConfig},target=/etc/nginx/conf.d/mock.conf,readonly`,
        '--entrypoint', 'nginx', image, '-g', 'daemon off;',
    ], { encoding: 'utf8' }).trim();
    const output = execFileSync('docker', ['exec', '-i', containerId, 'sh', '-s'], {
        input: checks,
        encoding: 'utf8',
    });
    process.stdout.write(output);
} finally {
    try {
        if (containerId) execFileSync('docker', ['stop', containerId], { stdio: 'ignore' });
    } finally {
        if (existsSync(mockConfig)) unlinkSync(mockConfig);
        rmdirSync(tempDir);
    }
}
