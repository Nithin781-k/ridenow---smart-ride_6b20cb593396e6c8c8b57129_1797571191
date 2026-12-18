require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');
const { connectDB } = require('./config/db');
const { validateServerEnv } = require('./config/env');
const { buildCorsOptions, createCorsOriginValidator } = require('./config/cors');
const healthRoutes = require('./routes/healthRoutes');
const authRoutes = require('./routes/authRoutes');
const rideRoutes = require('./routes/rideRoutes');
const driverRoutes = require('./routes/driverRoutes');
const operatorRoutes = require('./routes/operatorRoutes');
const publicScheduleRoutes = require('./routes/publicScheduleRoutes');
const busBookingRoutes = require('./routes/busBookingRoutes');
const adminRoutes = require('./routes/adminRoutes');
const accountRoutes = require('./routes/accountRoutes');
const reviewRoutes = require('./routes/reviewRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const supportRoutes = require('./routes/supportRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const paymentController = require('./controllers/paymentController');
const { cleanupExpiredHolds } = require('./services/busBookingService');
const { initSocketServer } = require('./socket');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const socketCorsOrigin = createCorsOriginValidator();

// Configure proxy trust so req.ip & rate limiting work accurately behind reverse proxies
const trustProxyRaw = process.env.TRUST_PROXY;
if (trustProxyRaw !== undefined && trustProxyRaw !== '') {
  if (trustProxyRaw === 'true') {
    app.set('trust proxy', 1);
  } else if (trustProxyRaw === 'false') {
    app.set('trust proxy', false);
  } else {
    const parsedHops = Number(trustProxyRaw);
    app.set('trust proxy', Number.isNaN(parsedHops) ? trustProxyRaw : parsedHops);
  }
} else if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

// Allow requests only from explicitly configured frontend origins
app.use(cors(buildCorsOptions()));

// Razorpay webhook MUST receive exact raw body bytes before express.json() parses the payload
app.post(
  '/api/payments/razorpay/webhook',
  express.raw({ type: 'application/json', limit: '64kb' }),
  paymentController.webhook
);

// Parse incoming JSON request bodies and cookies
app.use(express.json({ limit: '10kb' }));
app.use(cookieParser());

// Health check, authentication, ride, driver & admin endpoints
app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/rides', rideRoutes);
app.use('/api/driver', driverRoutes);
app.use('/api/operator', operatorRoutes);
app.use('/api/schedules', publicScheduleRoutes);
app.use('/api/bus-bookings', busBookingRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/account', accountRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/payments', paymentRoutes);

// 404 and centralized error handling
app.use(notFound);
app.use(errorHandler);

/**
 * Connects to MongoDB first, then starts the HTTP server with graceful shutdown.
 */
async function startServer() {
  try {
    validateServerEnv();
    await connectDB();

    const server = app.listen(PORT, () => {
      console.log(`RideFlow server running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
    });

    const io = initSocketServer(server, { corsOrigin: socketCorsOrigin });

    let holdSweepRunning = false;
    const holdSweepTimer = setInterval(() => {
      if (holdSweepRunning) return;
      holdSweepRunning = true;
      cleanupExpiredHolds()
        .catch((sweepErr) => {
          console.error(`Hold cleanup sweep error: ${sweepErr.message}`);
        })
        .finally(() => {
          holdSweepRunning = false;
        });
    }, 60_000);
    holdSweepTimer.unref();

    const shutdown = async (signal) => {
      console.log(`${signal} received. Shutting down gracefully...`);
      clearInterval(holdSweepTimer);
      io.close();
      const forceTimer = setTimeout(() => {
        console.error('Forced shutdown after graceful timeout');
        process.exit(1);
      }, 10_000);
      forceTimer.unref();

      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
      server.close(async () => {
        clearTimeout(forceTimer);
        await mongoose.connection.close();
        process.exit(0);
      });
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));

    return server;
  } catch (error) {
    console.error(`Startup aborted: ${error.message}`);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = { app, startServer };
