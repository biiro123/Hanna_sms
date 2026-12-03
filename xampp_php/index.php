<?php
declare(strict_types=1);
require_once __DIR__ . '/config/db.php';
require_once __DIR__ . '/includes/auth.php';

$user = require_auth();
$isFinanceAuthorized = in_array($user['role'], ['admin', 'bursar'], true);

$totalStudents = (int) $pdo->query("SELECT COUNT(*) FROM students WHERE status = 'Active'")->fetchColumn();
$totalStaff = (int) $pdo->query("SELECT COUNT(*) FROM staff WHERE status = 'Active'")->fetchColumn();
$totalFees = $isFinanceAuthorized ? (int) $pdo->query('SELECT COALESCE(SUM(amount_paid), 0) FROM finance_payments')->fetchColumn() : null;
$totalExpenses = $isFinanceAuthorized ? (int) $pdo->query('SELECT COALESCE(SUM(amount), 0) FROM expenses')->fetchColumn() : null;

$logs = [];
if ($user['role'] === 'admin') {
    $logs = $pdo->query('SELECT created_at, username, user_role, action, module, details FROM activity_logs ORDER BY id DESC LIMIT 15')->fetchAll();
}
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>HANNA SMS — Dashboard</title>
  <link rel="stylesheet" href="assets/style.css">
</head>
<body>
  <header class="topbar">
    <strong>HANNA SMS</strong>
    <div class="user-meta">
      <span><?= h($user['full_name']) ?> · <?= h(strtoupper($user['role'])) ?></span>
      <a href="logout.php" class="btn-outline">Sign Out</a>
    </div>
  </header>
  <main class="container">
    <h2>School Overview</h2>
    <div class="kpi-grid">
      <div class="card"><span>Active Students</span><strong><?= $totalStudents ?></strong></div>
      <div class="card"><span>Active Staff</span><strong><?= $totalStaff ?></strong></div>
      <?php if ($isFinanceAuthorized): ?>
        <div class="card"><span>Fees Collected</span><strong>UGX <?= number_format($totalFees) ?></strong></div>
        <div class="card"><span>Expenses</span><strong>UGX <?= number_format($totalExpenses) ?></strong></div>
        <div class="card"><span>Net Balance</span><strong>UGX <?= number_format($totalFees - $totalExpenses) ?></strong></div>
      <?php endif; ?>
    </div>

    <?php if ($user['role'] === 'admin'): ?>
      <section class="panel">
        <h3>Recent Audit Logs</h3>
        <table>
          <thead><tr><th>Time</th><th>User</th><th>Action</th><th>Module</th><th>Details</th></tr></thead>
          <tbody>
            <?php foreach ($logs as $log): ?>
              <tr>
                <td><?= h($log['created_at']) ?></td>
                <td><?= h($log['username']) ?> (<?= h($log['user_role']) ?>)</td>
                <td><?= h($log['action']) ?></td>
                <td><?= h($log['module']) ?></td>
                <td><?= h($log['details']) ?></td>
              </tr>
            <?php endforeach; ?>
          </tbody>
        </table>
      </section>
    <?php endif; ?>
  </main>
</body>
</html>
