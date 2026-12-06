-- HANNA SMS (Hanna School Management System) MySQL / MariaDB Schema for XAMPP
-- Import via phpMyAdmin into database: hanna_sms

CREATE DATABASE IF NOT EXISTS `hanna_sms` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `hanna_sms`;

CREATE TABLE IF NOT EXISTS `users` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `username` VARCHAR(64) NOT NULL UNIQUE,
  `full_name` VARCHAR(120) NOT NULL,
  `role` ENUM('admin', 'bursar', 'teacher') NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `assigned_class` VARCHAR(80) DEFAULT NULL,
  `status` ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `staff` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `staff_id` VARCHAR(32) NOT NULL UNIQUE,
  `full_name` VARCHAR(120) NOT NULL,
  `role` ENUM('Teacher', 'Bursar', 'Administrator', 'Support Staff') NOT NULL,
  `assigned_class_subjects` VARCHAR(160) NOT NULL,
  `qualification` VARCHAR(160) NOT NULL DEFAULT '',
  `qualification_pdf` VARCHAR(255) DEFAULT NULL,
  `passport_photo` VARCHAR(255) DEFAULT NULL,
  `phone_number` VARCHAR(32) NOT NULL,
  `email` VARCHAR(120) NOT NULL,
  `monthly_salary` INT NOT NULL DEFAULT 0,
  `status` ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `classes` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `class_name` VARCHAR(40) NOT NULL,
  `stream` VARCHAR(40) NOT NULL DEFAULT '',
  `class_teacher_id` INT DEFAULT NULL,
  `termly_tuition_fee` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `uniq_class_stream` (`class_name`, `stream`),
  CONSTRAINT `fk_class_teacher` FOREIGN KEY (`class_teacher_id`) REFERENCES `staff`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `students` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `admission_number` VARCHAR(40) NOT NULL UNIQUE,
  `full_name` VARCHAR(120) NOT NULL,
  `gender` ENUM('Male', 'Female') NOT NULL,
  `date_of_birth` DATE NOT NULL,
  `class_id` INT NOT NULL,
  `guardian_name` VARCHAR(120) NOT NULL,
  `guardian_phone` VARCHAR(32) NOT NULL,
  `admission_date` DATE NOT NULL,
  `passport_photo` VARCHAR(255) DEFAULT NULL,
  `fee_balance` INT NOT NULL DEFAULT 0,
  `status` ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_student_class` FOREIGN KEY (`class_id`) REFERENCES `classes`(`id`) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `finance_payments` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `receipt_number` VARCHAR(40) NOT NULL UNIQUE,
  `student_id` INT NOT NULL,
  `term_year` VARCHAR(40) NOT NULL,
  `amount_paid` INT NOT NULL,
  `payment_method` ENUM('Cash', 'Mobile Money', 'Bank Deposit') NOT NULL,
  `payment_date` DATE NOT NULL,
  `recorded_by` VARCHAR(120) NOT NULL,
  `notes` TEXT,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_payment_student` FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `expenses` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `expense_code` VARCHAR(40) NOT NULL UNIQUE,
  `title` VARCHAR(180) NOT NULL,
  `category` ENUM('Salaries', 'Utilities', 'Food & Kitchen', 'Stationery', 'Maintenance', 'Other') NOT NULL,
  `amount` INT NOT NULL,
  `expense_date` DATE NOT NULL,
  `approved_by` VARCHAR(120) NOT NULL,
  `notes` TEXT,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `academic_marks` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `student_id` INT NOT NULL,
  `term_year` VARCHAR(40) NOT NULL,
  `exam_name` VARCHAR(80) NOT NULL,
  `english_score` TINYINT UNSIGNED NOT NULL,
  `math_score` TINYINT UNSIGNED NOT NULL,
  `science_score` TINYINT UNSIGNED NOT NULL,
  `sst_score` TINYINT UNSIGNED NOT NULL,
  `english_grade` VARCHAR(4) NOT NULL,
  `math_grade` VARCHAR(4) NOT NULL,
  `science_grade` VARCHAR(4) NOT NULL,
  `sst_grade` VARCHAR(4) NOT NULL,
  `total_marks` SMALLINT UNSIGNED NOT NULL,
  `aggregate_score` TINYINT UNSIGNED NOT NULL,
  `division` VARCHAR(20) NOT NULL,
  `recorded_by` VARCHAR(120) NOT NULL,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uniq_student_exam` (`student_id`, `term_year`, `exam_name`),
  CONSTRAINT `fk_marks_student` FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `activity_logs` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT DEFAULT NULL,
  `username` VARCHAR(64) NOT NULL,
  `user_role` VARCHAR(32) NOT NULL,
  `action` VARCHAR(64) NOT NULL,
  `module` VARCHAR(40) NOT NULL,
  `target_id` VARCHAR(64) DEFAULT NULL,
  `details` TEXT NOT NULL,
  `ip_address` VARCHAR(45) NOT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Sample Ugandan Primary School Data
INSERT IGNORE INTO `staff` (`id`, `staff_id`, `full_name`, `role`, `assigned_class_subjects`, `qualification`, `phone_number`, `email`, `monthly_salary`, `status`) VALUES
(1, 'STF-001', 'Mr. Ssemakula David', 'Administrator', 'Headteacher - Administration', 'Master of Education Leadership', '+256 772 410 890', 'headteacher@hannaprimary.ac.ug', 2400000, 'Active'),
(2, 'STF-002', 'Ms. Namukasa Esther', 'Bursar', 'School Bursar - Tuition & Payroll', 'Bachelor of Commerce (Accounting)', '+256 701 552 318', 'bursar@hannaprimary.ac.ug', 1550000, 'Active'),
(3, 'STF-003', 'Mrs. Nakato Grace', 'Teacher', 'P7 Blue - Mathematics & Science', 'Bachelor of Education (Primary)', '+256 774 889 120', 'g.nakato@hannaprimary.ac.ug', 1200000, 'Active'),
(4, 'STF-004', 'Mr. Okello Patrick', 'Teacher', 'P7 Red - English & SST', 'Diploma in Primary Education', '+256 782 334 901', 'p.okello@hannaprimary.ac.ug', 1150000, 'Active'),
(5, 'STF-005', 'Ms. Tumusiime Sarah', 'Teacher', 'P6 North - Science & SST', 'Bachelor of Education (Science)', '+256 704 219 640', 's.tumusiime@hannaprimary.ac.ug', 1050000, 'Active'),
(6, 'STF-006', 'Mr. Mugisha Brian', 'Teacher', 'P5 East - Mathematics & English', 'Grade III Teacher Certificate', '+256 779 612 405', 'b.mugisha@hannaprimary.ac.ug', 980000, 'Active');

INSERT IGNORE INTO `classes` (`id`, `class_name`, `stream`, `class_teacher_id`, `termly_tuition_fee`) VALUES
(1, 'Baby Class', 'Sunbeam', NULL, 320000),
(2, 'Middle Class', 'Star', NULL, 340000),
(3, 'Top Class', 'Crest', NULL, 360000),
(4, 'P1', 'North', NULL, 380000),
(5, 'P2', 'North', NULL, 380000),
(6, 'P3', 'East', NULL, 400000),
(7, 'P4', 'West', NULL, 420000),
(8, 'P5', 'East', 6, 450000),
(9, 'P6', 'North', 5, 480000),
(10, 'P7', 'Blue', 3, 550000),
(11, 'P7', 'Red', 4, 550000);
