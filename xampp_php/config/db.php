<?php
declare(strict_types=1);

$db_host = getenv('HANNA_DB_HOST') ?: '127.0.0.1';
$db_name = getenv('HANNA_DB_NAME') ?: 'hanna_sms';
$db_user = getenv('HANNA_DB_USER') ?: 'root';
$db_pass = getenv('HANNA_DB_PASS') ?: '';

try {
    $pdo = new PDO(
        "mysql:host={$db_host};dbname={$db_name};charset=utf8mb4",
        $db_user,
        $db_pass,
        [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]
    );
} catch (PDOException $e) {
    http_response_code(500);
    exit('Database connection failed. Ensure MySQL is running in XAMPP and database "hanna_sms" is imported.');
}
