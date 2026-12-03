<?php
declare(strict_types=1);

if (session_status() === PHP_SESSION_NONE) {
    session_set_cookie_params([
        'httponly' => true,
        'samesite' => 'Lax',
        'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
    ]);
    session_start();
}

function h(string $value): string {
    return htmlspecialchars($value, ENT_QUOTES, 'UTF-8');
}

function current_user(): ?array {
    return $_SESSION['hanna_user'] ?? null;
}

function require_auth(): array {
    $user = current_user();
    if (!$user) {
        header('Location: login.php');
        exit;
    }
    return $user;
}

function require_role(array $allowed_roles): array {
    $user = require_auth();
    if (!in_array($user['role'], $allowed_roles, true)) {
        http_response_code(403);
        exit('Access denied for your current role.');
    }
    return $user;
}

function log_activity(PDO $pdo, ?int $user_id, string $username, string $role, string $action, string $module, ?string $target_id, string $details): void {
    $ip = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
    $stmt = $pdo->prepare(
        'INSERT INTO activity_logs (user_id, username, user_role, action, module, target_id, details, ip_address)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    $stmt->execute([$user_id, $username, $role, $action, $module, $target_id, $details, $ip]);
}
