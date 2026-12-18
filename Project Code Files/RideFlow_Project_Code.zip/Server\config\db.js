const dns = require('node:dns');
const mongoose = require('mongoose');

const READY_STATES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let listenersRegistered = false;

/**
 * Redacts MongoDB connection strings from error messages so credentials are never logged.
 */
function sanitizeDbError(message) {
  if (!message) return 'Unknown database error';
  return message.replace(/mongodb(\+srv)?:\/\/[^\s]+/gi, 'mongodb$1://<redacted>');
}

function getDatabaseStatus() {
  return READY_STATES[mongoose.connection.readyState] || 'unknown';
}

/**
 * Connects Mongoose to MongoDB Atlas using MONGO_URI from environment variables.
 */
async function connectDB() {
  const mongoUri = process.env.MONGO_URI ? process.env.MONGO_URI.trim() : '';

  if (!mongoUri) {
    throw new Error('MONGO_URI is not defined in Server/.env');
  }

  if (!listenersRegistered) {
    mongoose.connection.on('error', (err) => {
      console.error(`MongoDB runtime error: ${sanitizeDbError(err.message)}`);
    });

    mongoose.connection.on('disconnected', () => {
      console.warn('MongoDB disconnected');
    });

    listenersRegistered = true;
  }

  const connectOptions = {
    maxPoolSize: 20,
    serverSelectionTimeoutMS: 10_000,
    socketTimeoutMS: 45_000,
  };
  const isDevDnsFallbackAllowed = process.env.NODE_ENV !== 'production';
  let appliedPublicDns = false;

  if (isDevDnsFallbackAllowed) {
    const currentDnsServers = dns.getServers();
    const loopbackOnly =
      currentDnsServers.length === 0 ||
      currentDnsServers.every(
        (srv) => srv === '127.0.0.1' || srv === '::1' || srv === '::ffff:127.0.0.1'
      );
    if (loopbackOnly) {
      dns.setServers(['8.8.8.8', '1.1.1.1']);
      appliedPublicDns = true;
    }
  }

  try {
    const conn = await mongoose.connect(mongoUri, connectOptions);
    console.log(`MongoDB connected: ${conn.connection.host}`);
    return conn;
  } catch (error) {
    const isSrvDnsError = /(querySrv|queryTxt)\s+(ECONNREFUSED|ETIMEOUT|ENOTFOUND)/i.test(
      error?.message || ''
    );
    if (isDevDnsFallbackAllowed && !appliedPublicDns && isSrvDnsError) {
      try {
        dns.setServers(['8.8.8.8', '1.1.1.1']);
        const conn = await mongoose.connect(mongoUri, connectOptions);
        console.log(`MongoDB connected: ${conn.connection.host}`);
        return conn;
      } catch (retryError) {
        throw new Error(`MongoDB connection failed: ${sanitizeDbError(retryError.message)}`);
      }
    }
    throw new Error(`MongoDB connection failed: ${sanitizeDbError(error.message)}`);
  }
}

module.exports = {
  connectDB,
  getDatabaseStatus,
};
