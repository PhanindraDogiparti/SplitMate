
require('dotenv').config();

const express = require('express');
const logger = require('morgan');
const cors = require('cors');

const config = require('./config');
const { errorHandler } = require('./utils/errors');
const { initializeDatabase } = require('./config/database');
const apiRouter = require('./routes');

const app = express();

// ==========================================
// CORS CONFIGURATION
// ==========================================

const normalizeOrigin = (origin) =>
  origin.trim().replace(/\/+$/, '');

const configuredOrigins = (config.clientWebUrl || '')
  .split(',')
  .map(normalizeOrigin)
  .filter(Boolean);

const allowedOrigins = [
  'https://split-mate-ot4d.vercel.app',
  ...configuredOrigins,

  // Local development
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
  'http://127.0.0.1:5175',
].filter((origin, index, self) => self.indexOf(origin) === index);

// Allow other SplitMate Vercel deployments
const isSplitMateVercelOrigin = (origin) =>
  /^https:\/\/split-mate(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(origin);

// Allow local network origins only outside production
const isLocalLanOrigin = (origin) =>
  /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/i.test(
    origin
  );

const corsOptions = {
  origin: (origin, callback) => {
    // Allow requests without an Origin header
    if (!origin) {
      return callback(null, true);
    }

    const normalizedOrigin = normalizeOrigin(origin);

    const isAllowed =
      allowedOrigins.includes(normalizedOrigin) ||
      isSplitMateVercelOrigin(normalizedOrigin) ||
      (config.nodeEnv !== 'production' &&
        isLocalLanOrigin(normalizedOrigin));

    if (isAllowed) {
      return callback(null, true);
    }

    console.error('Blocked CORS Origin:', origin);

    return callback(new Error('Not allowed by CORS'));
  },

  methods: [
    'GET',
    'POST',
    'PUT',
    'PATCH',
    'DELETE',
    'OPTIONS',
  ],

  allowedHeaders: [
    'Content-Type',
    'Authorization',
  ],

  credentials: true,

  optionsSuccessStatus: 204,
};

// ==========================================
// DATABASE INITIALIZATION
// ==========================================

app.locals.initializeDatabase = initializeDatabase;

// ==========================================
// SECURITY HEADERS
// ==========================================

app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader(
    'Referrer-Policy',
    'strict-origin-when-cross-origin'
  );

  next();
});

// ==========================================
// MIDDLEWARE
// ==========================================

app.use(logger('dev'));

// CORS must execute before API routes
app.use(cors(corsOptions));

// Explicitly handle preflight requests
app.options(/.*/, cors(corsOptions));

// Request body parsing
app.use(express.json({ limit: '1mb' }));

app.use(
  express.urlencoded({
    extended: false,
    limit: '1mb',
  })
);

// ==========================================
// API ROUTES
// ==========================================

app.use('/api/v1', apiRouter);

// API 404 handler
app.use('/api/v1', (req, res) => {
  res.status(404).json({
    success: false,
    message: 'API endpoint not found.',
  });
});

// ==========================================
// GLOBAL ERROR HANDLER
// ==========================================

app.use(errorHandler);

// ==========================================
// EXPORT APP
// ==========================================

module.exports = app;
