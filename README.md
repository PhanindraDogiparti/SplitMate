# SplitMate 💸

<p align="center">
  <img src="./client/src/assets/hero.png" alt="SplitMate hero artwork" width="420">
</p>

<p align="center">
  <strong>Split expenses fairly. Settle balances easily. Stay stress-free.</strong>
</p>

<p align="center">
  <a href="https://split-mate-ot4d.vercel.app/">
    <img src="https://img.shields.io/badge/Live_Demo-Visit_SplitMate-6C63FF?style=for-the-badge&logo=vercel&logoColor=white" alt="Visit the SplitMate live demo">
  </a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white" alt="React 19">
  <img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Node.js-339933?logo=nodedotjs&logoColor=white" alt="Node.js">
  <img src="https://img.shields.io/badge/Express-000000?logo=express&logoColor=white" alt="Express">
  <img src="https://img.shields.io/badge/Turso-4FF8D2?logo=turso&logoColor=000000" alt="Turso">
</p>

SplitMate is a full-stack group expense tracker for splitting bills, tracking balances, and recording settlements. It supports Equal, Exact, Percentage, and Shares split methods in a responsive React interface, backed by an Express API and a Turso/libSQL database.

## ✨ Features

- Create and join expense groups
- Add friends and manage group members
- Add, edit, and view shared expenses
- Split expenses using Equal, Exact, Percentage, or Shares methods
- Track who owes whom and view simplified settlements
- Record and review settlements
- View group analytics and transaction history
- Register, log in, reset passwords, and verify accounts with OTP
- Receive expense and settlement notifications
- Use dark mode and a responsive mobile-friendly interface
- UPI payment integration — planned for a future release

## 🛠️ Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, React Router |
| Backend | Node.js, Express |
| Database | Turso/libSQL (with local SQLite-compatible files supported) |
| Authentication | JWT, bcrypt |
| Email | Nodemailer and SMTP |
| Validation | Zod |
| Charts | Recharts |
| Icons and animation | Lucide React and Framer Motion |

## 🧰 Project Structure

```text
.
├── client/                 # React + Vite frontend
│   ├── public/
│   └── src/
│       ├── components/
│       └── pages/
├── server/                 # Express API
│   ├── bin/www             # API server entry point
│   ├── db/                 # libSQL client and database schema
│   ├── src/
│   │   ├── controllers/
│   │   ├── routes/
│   │   ├── services/
│   │   └── validators/
│   └── test/               # Node.js test suites
└── README.md
```

## 📋 Prerequisites

- Node.js 20.19+ or 22.12+
- npm
- A Turso database for hosted deployments, or a local libSQL/SQLite-compatible database file for development
- An SMTP account if email delivery and OTP features are required

## 🚀 Local Development

### 1. Clone the repository

```bash
git clone https://github.com/PhanindraDogiparti/SplitMate.git
cd SplitMate
```

### 2. Configure the API

```bash
cd server
npm install
cp .env.example .env
```

Update `server/.env`:

```dotenv
PORT=5001
CLIENT_WEB_URL=http://localhost:5173
TURSO_DATABASE_URL=file:./splitmate.db
JWT_SECRET=replace-with-a-long-random-secret

SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-sender@gmail.com
SMTP_PASS=replace-with-your-google-app-password
SMTP_FROM="SplitMate <your-sender@gmail.com>"
```

For a hosted Turso database, use:

```dotenv
TURSO_DATABASE_URL=libsql://your-database-your-org.turso.io
TURSO_AUTH_TOKEN=replace-with-your-turso-auth-token
```

> `TURSO_AUTH_TOKEN` is only required for remote Turso databases. The `JWT_SECRET` and SMTP values are optional for basic startup, but should be configured for secure authentication and email features.

### 3. Start the API

```bash
cd server
npm start
```

The API will run at `http://localhost:5001`. Database tables are created or updated automatically at startup.

### 4. Start the frontend

Open another terminal:

```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173`.

The Vite development server proxies `/api` requests to `http://127.0.0.1:5001`.

## 🔐 Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | No | API port. Defaults to `5001`. |
| `CLIENT_WEB_URL` | No | Allowed frontend origin. Defaults to `http://localhost:5173`; multiple origins may be comma-separated. |
| `TURSO_DATABASE_URL` | Yes | Turso URL or local `file:` database URL. |
| `TURSO_AUTH_TOKEN` | Remote database | Authentication token for hosted Turso. |
| `JWT_SECRET` | Production | Secret used to sign authentication tokens. |
| `SMTP_HOST` | Email features | SMTP server host. |
| `SMTP_PORT` | Email features | SMTP server port. |
| `SMTP_USER` | Email features | SMTP username. |
| `SMTP_PASS` | Email features | SMTP password or app password. |
| `SMTP_FROM` | Email features | Sender name and address. |

## 📦 Available Scripts

### Frontend

Run from `client/`:

```bash
npm run dev       # Start the Vite development server
npm run build     # Create a production build
npm run preview   # Preview the production build
npm run typecheck # Run TypeScript without emitting files
npm run lint      # Run ESLint
```

### Backend

Run from `server/`:

```bash
npm start # Start the API server
npm run dev # Start the API server
npm test  # Run server test suites
```

## 🌐 API

The base API path is:

```text
http://localhost:5001/api/v1
```

Check API availability:

```bash
curl http://localhost:5001/api/v1/health
```

Main route groups include authentication, friends, groups, transactions, and notifications.

## 🧪 Testing

Run the backend test suites with:

```bash
cd server
npm test
```

Before building or deploying the frontend, run:

```bash
cd client
npm run typecheck
npm run lint
npm run build
```

## ☁️ Production Notes

- Set a strong `JWT_SECRET` and never use the development default in production.
- Use a hosted Turso database and configure `TURSO_AUTH_TOKEN`.
- Set `CLIENT_WEB_URL` to the deployed frontend origin.
- Configure SMTP credentials when password reset and email notification features are enabled.
- Build the frontend with `npm run build`; the output is written to `client/dist`.
- The included `server/vercel.json` configures the Express app for Vercel-style serverless deployment.

## 🤝 Contributing

Contributions are welcome.

1. Fork the repository.
2. Create a feature branch: `git checkout -b feature/your-feature`
3. Make your changes and run the relevant checks.
4. Commit your changes and open a pull request.

## 📄 License

No license file is currently included. Contact the repository owner before reusing or distributing this project.
