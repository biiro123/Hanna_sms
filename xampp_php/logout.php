<?php
declare(strict_types=1);
require_once __DIR__ . '/config/db.php';
require_once __DIR__ . '/includes/auth.php';

$user = current_user();
if ($user) {
    log_activity($pdo, (int) $user['id'], $user['username'], $user['role'], 'LOGOUT', 'auth', null, 'Signed out of HANNA SMS.');
}
$_SESSION = [];
session_destroy();
header('Location: login.php');
exit;
