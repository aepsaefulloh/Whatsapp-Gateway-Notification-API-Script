// PM2 configuration — alternative to Docker for VPS deployments
// Usage: pm2 start ecosystem.config.js
export default {
  apps: [
    {
      name: 'whatsapp-gateway',
      script: 'dist/main.js',
      interpreter: 'node',
      instances: 1,        // single-instance (SQLite WAL, single session)
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
      },
      // Load .env via dotenv before launch:
      // pm2 start ecosystem.config.js --env production
      // or: node --env-file=.env dist/main.js
    },
  ],
};
