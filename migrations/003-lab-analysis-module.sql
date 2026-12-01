CREATE TABLE IF NOT EXISTS lab_acquisition_state (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  CONSTRAINT chk_lab_acquisition_state_singleton CHECK (id = 1)
);

INSERT IGNORE INTO lab_acquisition_state (id) VALUES (1);

CREATE TABLE IF NOT EXISTS lab_analyses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  name VARCHAR(100) NOT NULL,
  sample_identifier VARCHAR(100) NOT NULL,
  interval_value INT UNSIGNED NOT NULL,
  interval_unit ENUM('seconds','minutes','hours','days') NOT NULL,
  interval_seconds INT UNSIGNED NOT NULL,
  auto_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  status ENUM('active','paused') NOT NULL DEFAULT 'paused',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  next_run_at DATETIME DEFAULT NULL,
  last_run_at DATETIME DEFAULT NULL,
  INDEX idx_lab_analyses_schedule (status, next_run_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_lab_analysis_interval CHECK (interval_value > 0 AND interval_seconds BETWEEN 1 AND 31536000)
);

CREATE TABLE IF NOT EXISTS lab_analysis_runs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  analysis_id INT NOT NULL,
  ph DECIMAL(4,2) DEFAULT NULL,
  classification ENUM('strong_acid','acid','neutral','base','strong_base') DEFAULT NULL,
  color CHAR(7) DEFAULT NULL,
  measured_at DATETIME DEFAULT NULL,
  source ENUM('automatic','manual') NOT NULL,
  status ENUM('pending','completed','failed') NOT NULL DEFAULT 'pending',
  error_message VARCHAR(255) DEFAULT NULL,
  requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at DATETIME DEFAULT NULL,
  INDEX idx_lab_runs_analysis (analysis_id, requested_at, id),
  INDEX idx_lab_runs_pending (status, requested_at, id),
  FOREIGN KEY (analysis_id) REFERENCES lab_analyses(id) ON DELETE CASCADE
);
