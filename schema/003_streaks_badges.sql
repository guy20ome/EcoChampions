-- Phase 3: Streaks & Badges
-- Run after 002_explanations.sql

USE ecology_champions;

-- Add streak column to users table
ALTER TABLE users 
ADD COLUMN streak INT NOT NULL DEFAULT 0;

-- Create badges table
CREATE TABLE IF NOT EXISTS badges (
  code VARCHAR(50) PRIMARY KEY,
  label VARCHAR(100) NOT NULL,
  description TEXT,
  icon_url VARCHAR(255),
  criteria TEXT -- JSON description of how to earn
) ENGINE=InnoDB;

-- Create user_badges table
CREATE TABLE IF NOT EXISTS user_badges (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  badge_code VARCHAR(50) NOT NULL,
  earned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_user_badge_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uq_user_badge (user_id, badge_code)
) ENGINE=InnoDB;

-- Seed initial badges
INSERT INTO badges (code, label, description, icon_url, criteria) VALUES
  ('first_report', 'First Reporter', 'Submitted your first monthly pollution report', '/icons/first_report.svg', '{"event": "first_report"}'),
  ('12_month_streak', 'Consistency Master', 'Logged data for 12 consecutive months', '/icons/streak.svg', '{"streak": 12}'),
  ('significant_improvement', 'Big Change Maker', 'Achieved ≥25% improvement in any indicator', '/icons/change.svg', '{"pct_change": 25}'),
  ('combined_champion', 'Top Contributor', 'Ranked in top 10 combined scores for 3+ months', '/icons/champion.svg', '{"rank": "top_10", "duration": 90}')
ON DUPLICATE KEY UPDATE label = VALUES(label), description = VALUES(description), icon_url = VALUES(icon_url), criteria = VALUES(criteria);

-- Indexes
CREATE INDEX idx_user_badges_user ON user_badges(user_id);