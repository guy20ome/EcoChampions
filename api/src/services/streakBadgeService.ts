import mysql from 'mysql2/promise';
import { pool } from '../db.js';

// Update user streak: if the user logged data in the previous month, the streak
// continues from the stored streak; otherwise it resets to 1.
export async function updateStreak(userId: number, year: number, month: number): Promise<void> {
  // Check if user has logs in the previous month
  let prevYear = year;
  let prevMonth = month - 1;
  if (prevMonth < 1) {
    prevMonth = 12;
    prevYear = year - 1;
  }

  const [prevRows] = await pool.execute<mysql.RowDataPacket[]>(
    `SELECT COUNT(*) AS cnt FROM pollution_logs
     WHERE user_id = :uid AND log_year = :y AND log_month = :m`,
    { uid: userId, y: prevYear, m: prevMonth },
  );
  const prevCount = Number(prevRows[0].cnt);
  const currentStreak = prevCount > 0 ? await getCurrentStreak(userId) + 1 : 1;

  // Update users.streak
  await pool.execute(
    `UPDATE users SET streak = :streak WHERE id = :uid`,
    { streak: currentStreak, uid: userId },
  );

  // Check if 12-month streak reached
  if (currentStreak === 12) {
    await awardBadge(userId, '12_month_streak');
  }
}

// Check and award a badge for the given condition (idempotent)
export async function checkStreakBadge(userId: number, streakValue?: number): Promise<void> {
  // Award 12_month_streak when streak reaches 12
  if (streakValue === 12) {
    await awardBadge(userId, '12_month_streak');
  }
}

// Award first_report badge (called when first log is detected)
export async function handleFirstReport(userId: number): Promise<void> {
  await awardBadge(userId, 'first_report');
}

// Get current streak for a user
export async function getCurrentStreak(userId: number): Promise<number> {
  const [rows] = await pool.execute<mysql.RowDataPacket[]>(
    `SELECT streak FROM users WHERE id = :uid`,
    { uid: userId },
  );
  return Number(rows[0].streak);
}

// Award a badge to a user (idempotent)
async function awardBadge(userId: number, badgeCode: string): Promise<void> {
  // Check if user already has this badge
  const [existing] = await pool.execute<mysql.RowDataPacket[]>(
    `SELECT 1 FROM user_badges WHERE user_id = :uid AND badge_code = :code`,
    { uid: userId, code: badgeCode },
  );
  if (existing.length > 0) return;

  // Insert badge
  await pool.execute(
    `INSERT INTO user_badges (user_id, badge_code) VALUES (:uid, :code)`,
    { uid: userId, code: badgeCode },
  );
}

// Award significant_improvement badge (called when a >=25% improvement is detected)
export async function handleSignificantImprovement(userId: number): Promise<void> {
  await awardBadge(userId, 'significant_improvement');
}
