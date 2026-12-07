<?php
declare(strict_types=1);
require_once __DIR__ . '/config/db.php';
require_once __DIR__ . '/includes/auth.php';

if (current_user()) {
    header('Location: index.php');
    exit;
}

$userCount = (int) $pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
$error = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if ($userCount === 0 && isset($_POST['setup_admin'])) {
        $username = strtolower(trim((string) ($_POST['username'] ?? '')));
        $fullName = trim((string) ($_POST['full_name'] ?? ''));
        $password = (string) ($_POST['password'] ?? '');

        if (strlen($username) < 3 || strlen($password) < 6 || $fullName === '') {
            $error = 'Enter a valid username, full name, and password (min 6 characters).';
        } else {
            $hash = password_hash($password, PASSWORD_DEFAULT);
            $stmt = $pdo->prepare(
                'INSERT INTO users (username, full_name, role, password_hash, assigned_class, status)
                 VALUES (?, ?, "admin", ?, "All Classes", "Active")'
            );
            $stmt->execute([$username, $fullName, $hash]);
            $newId = (int) $pdo->lastInsertId();
            session_regenerate_id(true);
            $_SESSION['hanna_user'] = [
                'id' => $newId,
                'username' => $username,
                'full_name' => $fullName,
                'role' => 'admin',
            ];
            log_activity($pdo, $newId, $username, 'admin', 'BOOTSTRAP_ADMIN', 'auth', (string) $newId, 'Initialized admin account.');
            header('Location: index.php');
            exit;
        }
    } else {
        $username = strtolower(trim((string) ($_POST['username'] ?? '')));
        $password = (string) ($_POST['password'] ?? '');
        $stmt = $pdo->prepare('SELECT id, username, full_name, role, password_hash, status FROM users WHERE username = ?');
        $stmt->execute([$username]);
        $user = $stmt->fetch();

        if (!$user || !password_verify($password, $user['password_hash'])) {
            log_activity($pdo, $user['id'] ?? null, $username, $user['role'] ?? 'unknown', 'LOGIN_FAILED', 'auth', null, 'Invalid login attempt.');
            $error = 'Invalid username or password.';
        } elseif ($user['status'] !== 'Active') {
            $error = 'Account is inactive.';
        } else {
            session_regenerate_id(true);
            $_SESSION['hanna_user'] = [
                'id' => (int) $user['id'],
                'username' => $user['username'],
                'full_name' => $user['full_name'],
                'role' => $user['role'],
            ];
            log_activity($pdo, (int) $user['id'], $user['username'], $user['role'], 'LOGIN_SUCCESS', 'auth', null, 'Signed into HANNA SMS.');
            header('Location: index.php');
            exit;
        }
    }
}
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Sign In — HANNA SMS</title>
  <link rel="stylesheet" href="assets/style.css">
</head>
<body class="auth-body">
  <main class="auth-card">
    <h1>HANNA SMS</h1>
    <p class="subtitle">Hanna Islamic Primary School · P.O Box 1, Butaleja, Uganda</p>
    <?php if ($error !== ''): ?>
      <div class="alert-error"><?= h($error) ?></div>
    <?php endif; ?>

    <?php if ($userCount === 0): ?>
      <form method="post" class="stack">
        <input type="hidden" name="setup_admin" value="1">
        <label>Headteacher Full Name
          <input type="text" name="full_name" required value="Mr. Ssemakula David">
        </label>
        <label>System Username
          <input type="text" name="username" required value="headteacher">
        </label>
        <label>Password (min 6 chars)
          <input type="password" name="password" required minlength="6">
        </label>
        <button type="submit" class="btn-primary">Complete First-Run Setup</button>
      </form>
    <?php else: ?>
      <form method="post" class="stack">
        <label>Username
          <input type="text" name="username" required autocomplete="username">
        </label>
        <label>Password
          <input type="password" name="password" required autocomplete="current-password">
        </label>
        <button type="submit" class="btn-primary">Sign In</button>
      </form>
    <?php endif; ?>
  </main>
</body>
</html>
