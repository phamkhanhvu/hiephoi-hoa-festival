<?php
// Sao lưu một thư mục web (kèm CSDL WordPress nếu có) trên host cũ, mã hoá, gửi từng phần sang kho tạm trên Vibe.
// Chạy: php bak.php <token> <mật khẩu mã hoá> <tên> <thư mục> [thư mục...]
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
[$_, $token, $pass, $name] = array_slice($argv, 0, 4) + [null, '', '', ''];
$dirs = array_slice($argv, 4);
if (!$token || !$pass || !preg_match('/^[a-z0-9.-]+$/', $name) || !$dirs) { echo "usage: php bak.php <token> <pass> <name> <dir>...\n"; exit(1); }
$home = getenv('HOME');
$tmp = sys_get_temp_dir() . '/bak-' . $name; @mkdir($tmp, 0700, true);
chdir($home);
foreach ($dirs as $d) {
    $cf = "$home/$d/wp-config.php";
    if (!is_file($cf)) continue;
    $c = file_get_contents($cf);
    $g = function ($k) use ($c) { preg_match("/define\(\s*['\"]" . $k . "['\"]\s*,\s*['\"]([^'\"]*)['\"]/", $c, $m); return $m[1] ?? ''; };
    $out = "$tmp/db-" . preg_replace('/[^a-z0-9.-]/', '_', $d) . '.sql';
    system(sprintf('mysqldump --single-transaction --default-character-set=utf8mb4 -h %s -u %s -p%s %s > %s 2>/dev/null', escapeshellarg($g('DB_HOST')), escapeshellarg($g('DB_USER')), escapeshellarg($g('DB_PASSWORD')), escapeshellarg($g('DB_NAME')), escapeshellarg($out)));
    echo "db $d: ", @filesize($out), " bytes\n";
}
$list = implode(' ', array_map('escapeshellarg', $dirs));
$ex = getenv('BAK_NO_UPLOADS') ? "--exclude='*/wp-content/uploads' --exclude='*/wp-content/cache' --exclude='*/wp-content/*backup*' " : '';
system("tar czf $tmp/files.tgz $ex$list 2>/dev/null");
$bin = "$tmp.bin";
system("tar cf - -C $tmp . | openssl enc -aes-256-cbc -pbkdf2 -pass pass:" . escapeshellarg($pass) . " -out $bin");
$size = filesize($bin); echo "encrypted: $size bytes\n";
$fh = fopen($bin, 'rb'); $i = 0;
while (!feof($fh)) {
    $chunk = fread($fh, 12 * 1048576); if ($chunk === '' || $chunk === false) break;
    $payload = json_encode(['photoFiles' => [['path' => "data/_mig/$name.part" . sprintf('%03d', $i), 'b64' => base64_encode($chunk)]]]);
    $ch = curl_init('https://sensegroup.vn/pos/__import?token=' . rawurlencode($token));
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $payload, CURLOPT_HTTPHEADER => ['Content-Type: application/json'], CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 600]);
    for ($try = 1; $try <= 6; $try++) {
        $r = curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        if ($code === 200) break;
        sleep(10 * $try);
    }
    echo "part $i: ", $code, ' ', $r === false ? curl_error($ch) : $r, "\n";
    sleep(1);
    $i++;
}
fclose($fh);
system('rm -rf ' . escapeshellarg($tmp) . ' ' . escapeshellarg($bin));
echo "DONE $name parts=$i\n";
