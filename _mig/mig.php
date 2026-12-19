<?php
// Chuyển dữ liệu sensegroup.vn từ host cũ sang Vibe Host. Chạy trên host cũ: php mig.php <token> photo|pos
// Không chứa bí mật: token gõ tay khi chạy.
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
[$_, $token, $what] = $argv + [null, '', ''];
$root = getenv('HOME') . '/sensegroup.vn';
$VIBE = '103.110.128.248';
const FWD = <<<'PHPFWD'
<?php
// POS đã chuyển sang Vibe Host (19/12/2026): file này chỉ chuyển tiếp cho máy còn nhớ địa chỉ host cũ.
$name = basename($_SERVER['SCRIPT_NAME']);
$ch = curl_init('https://sensegroup.vn/pos/' . $name . (empty($_SERVER['QUERY_STRING']) ? '' : '?' . $_SERVER['QUERY_STRING']));
$h = ['Content-Type: ' . ($_SERVER['CONTENT_TYPE'] ?? 'application/json')];
$auth = $_SERVER['HTTP_AUTHORIZATION'] ?? ($_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '');
if ($auth === '' && isset($_SERVER['PHP_AUTH_USER'])) $auth = 'Basic ' . base64_encode($_SERVER['PHP_AUTH_USER'] . ':' . ($_SERVER['PHP_AUTH_PW'] ?? ''));
if ($auth !== '') $h[] = 'Authorization: ' . $auth;
curl_setopt_array($ch, [CURLOPT_RESOLVE => ['sensegroup.vn:443:103.110.128.248'], CURLOPT_POST => true, CURLOPT_POSTFIELDS => file_get_contents('php://input'),
    CURLOPT_HTTPHEADER => $h, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 30]);
$out = curl_exec($ch);
http_response_code($out === false ? 502 : (curl_getinfo($ch, CURLINFO_HTTP_CODE) ?: 502));
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
echo $out === false ? '{"error":"server"}' : $out;
PHPFWD;

function post_vibe($token, $payload) {
    global $VIBE;
    // trước khi sensegroup.vn được gắn trên Vibe: gửi qua địa chỉ mặc định (cookie xem trước)
    $pv = getenv('MIG_PREVIEW');
    $ch = curl_init(($pv ? 'https://festivalhoadalat2026.n2.tinhgon.xyz' : 'https://sensegroup.vn') . '/pos/__import?token=' . rawurlencode($token));
    $opt = [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $payload, CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json'], $pv ? ['Cookie: sgpv=1'] : []),
        CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 300];
    if (!$pv) $opt += [CURLOPT_RESOLVE => ["sensegroup.vn:443:$VIBE"], CURLOPT_SSL_VERIFYPEER => false, CURLOPT_SSL_VERIFYHOST => 0];
    curl_setopt_array($ch, $opt);
    $r = curl_exec($ch);
    echo curl_getinfo($ch, CURLINFO_HTTP_CODE), ' ', $r === false ? curl_error($ch) : $r, "\n";
}

if ($what === 'photo') {
    $base = "$root/photo/data";
    $files = []; $hits = [];
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($base, FilesystemIterator::SKIP_DOTS));
    foreach ($it as $f) {
        $rel = 'data/' . substr($f->getPathname(), strlen($base) + 1);
        $n = $f->getFilename();
        if (in_array($n, ['.htaccess', '.lock', '.cleanup', 'index.html'], true) || substr($n, -8) === '.tmp.php') continue;
        if ($n === 'hits.php') {
            $code = explode('/', $rel)[2];
            $lines = explode("\n", (string) file_get_contents($f->getPathname()));
            array_shift($lines);
            foreach ($lines as $l) if (trim($l) !== '') $hits[] = [$code, $l];
            continue;
        }
        $files[] = ['path' => $rel, 'b64' => base64_encode((string) file_get_contents($f->getPathname()))];
    }
    echo count($files), " files, ", count($hits), " hits\n";
    post_vibe($token, json_encode(['photoFiles' => $files, 'photoHits' => $hits, 'photoReady' => true], JSON_UNESCAPED_SLASHES));
} elseif ($what === 'pos') {
    $cfg = require "$root/pos/config.php";
    $pdo = new PDO('mysql:host=' . $cfg['host'] . ';dbname=' . $cfg['db'] . ';charset=utf8mb4', $cfg['user'], $cfg['pass'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    $docs = [];
    foreach ($pdo->query('SELECT col, id, data FROM pos_docs', PDO::FETCH_ASSOC) as $r) $docs[] = ['col' => $r['col'], 'id' => $r['id'], 'data' => json_decode($r['data'])];
    $vers = [];
    foreach ($pdo->query('SELECT col, v FROM pos_vers', PDO::FETCH_ASSOC) as $r) $vers[$r['col']] = (int) $r['v'];
    echo count($docs), " docs\n";
    post_vibe($token, json_encode(['replace' => true, 'docs' => $docs, 'vers' => $vers], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
} elseif ($what === 'posfwd') {
    foreach (['api.php', 'sepay.php'] as $f) {
        if (!is_file("$root/pos/$f.bak-old")) copy("$root/pos/$f", "$root/pos/$f.bak-old");
        file_put_contents("$root/pos/$f", FWD);
    }
    echo "pos forwarders installed\n";
} else {
    echo "usage: php mig.php <token> photo|pos|posfwd\n";
}
