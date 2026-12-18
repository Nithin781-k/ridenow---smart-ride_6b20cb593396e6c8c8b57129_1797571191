const express = require('express');
const mongoose = require('mongoose');
const { getDatabaseStatus } = require('../config/db');

const router = express.Router();

async function checkLiveDatabaseStatus() {
  const state = getDatabaseStatus();
  if (state !== 'connected' || !mongoose.connection.db) {
    return state;
  }

  let timeoutId;
  try {
    await Promise.race([
      mongoose.connection.db.admin().command({ ping: 1 }),
      new Promise((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error('Database ping timeout')), 1500);
        if (typeof timeoutId.unref === 'function') timeoutId.unref();
      }),
    ]);
    return 'connected';
  } catch {
    return 'disconnected';
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * GET /api/health
 * Reports Express server and live MongoDB ping health.
 */
router.get('/', async (_req, res) => {
  const database = await checkLiveDatabaseStatus();
  res.status(200).json({
    success: true,
    message: 'RideFlow API is running',
    status: database === 'connected' ? 'OK' : 'DEGRADED',
    database,
    uptime: Number(process.uptime().toFixed(2)),
    timestamp: new Date().toISOString(),
  });
});

module.exports = router;
