<?php
// Đọc stdin (một phần dữ liệu) rồi gửi vào kho tạm trên Vibe. Dùng với: ... | split -b 12m --filter='php stash.php TOKEN NAME' -
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
[$_, $token, $name] = $argv + [null, '', ''];
$part = getenv('FILE') ?: 'x';
$data = stream_get_contents(STDIN);
$payload = json_encode(['photoFiles' => [['path' => "data/_mig/$name.$part", 'b64' => base64_encode($data)]]]);
for ($t = 1; $t <= 6; $t++) {
    $ch = curl_init('https://sensegroup.vn/pos/__import?token=' . rawurlencode($token));
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $payload, CURLOPT_HTTPHEADER => ['Content-Type: application/json'], CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 600]);
    $r = curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    if ($code === 200) break; sleep(10 * $t);
}
fwrite(STDERR, "$part $code\n");
