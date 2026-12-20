require('dotenv').config();
const crypto = require('crypto');

const nodeEnv = process.env.NODE_ENV || 'development';
const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret && nodeEnv === 'production') {
  throw new Error('JWT_SECRET environment variable is required in production.');
}

module.exports = {
  port: process.env.PORT || 5001,
  nodeEnv,
  clientWebUrl: process.env.CLIENT_WEB_URL || 'http://localhost:5173',

  turso: {
    url: process.env.TURSO_DATABASE_URL,
    authToken: process.env.TURSO_AUTH_TOKEN,
  },

  jwt: {
    secret: jwtSecret || crypto.randomBytes(32).toString('hex'),
    expiresIn: '7d',
  },

  bcrypt: {
    saltRounds: 12,
  },

  email: {
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT) || 587,
    secure: false,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
    from: process.env.SMTP_FROM,
  },

  otp: {
    length: 6,
    expiryMinutes: 10,
    maxAttempts: 3,
  },
};