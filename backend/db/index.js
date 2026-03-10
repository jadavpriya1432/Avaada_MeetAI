// db/index.js - PostgreSQL connection pool
const { Pool } = require('pg');
require('dotenv').config();

// Avaada_meet schema (avoids clashing with other app tables in same DB)
const DB_SCHEMA = process.env.DB_SCHEMA || null;

function getConnectionConfig() {
  let databaseUrl = process.env.DATABASE_URL && process.env.DATABASE_URL.trim();
  // Strip ?schema=... from URL so pg uses clean connection string
  if (databaseUrl && databaseUrl.includes('?')) {
    const [base, query] = databaseUrl.split('?');
    const params = new URLSearchParams(query);
    params.delete('schema');
    const rest = params.toString();
    databaseUrl = rest ? `${base}?${rest}` : base;
  }
  if (databaseUrl) {
    const config = {
      connectionString: databaseUrl,
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    };
    // AWS RDS typically requires SSL
    if (databaseUrl.includes('rds.amazonaws.com')) {
      config.ssl = { rejectUnauthorized: false };
    }
    return config;
  }

  const host = process.env.DB_HOST;
  const user = process.env.DB_USER;
  const password = process.env.DB_PASSWORD;
  const database = process.env.DB_NAME;
  const port = parseInt(process.env.DB_PORT || '5432', 10);

  if (!host || !user) {
    throw new Error(
      'Database config missing: set DATABASE_URL or all of DB_HOST, DB_USER, DB_PASSWORD, DB_NAME in .env'
    );
  }

  // Build URL with proper encoding (avoids issues with special chars in password)
  const connectionString =
    'postgresql://' +
    encodeURIComponent(user) +
    ':' +
    encodeURIComponent(password || '') +
    '@' +
    host +
    ':' +
    port +
    '/' +
    encodeURIComponent(database || 'avaada_meet');

  const config = {
    connectionString,
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  };
  if (host.includes('rds.amazonaws.com')) {
    config.ssl = { rejectUnauthorized: false };
  }
  return config;
}

const config = getConnectionConfig();
const rawPool = new Pool(config);

rawPool.on('error', (err) => {
  console.error('Unexpected DB pool error:', err.message);
});

function setSearchPath(client) {
  if (!DB_SCHEMA) return Promise.resolve();
  return client.query(`SET search_path TO "${DB_SCHEMA}"`);
}

const pool = {
  query: function (text, params, callback) {
    if (typeof params === 'function') {
      callback = params;
      params = undefined;
    }
    if (!DB_SCHEMA) return rawPool.query(text, params, callback);
    return rawPool.connect().then((client) => {
      return setSearchPath(client)
        .then(() => client.query(text, params))
        .then((res) => {
          client.release();
          if (callback) callback(null, res);
          return res;
        })
        .catch((err) => {
          client.release();
          if (callback) callback(err);
          throw err;
        });
    }).catch((err) => {
      if (callback) callback(err);
      throw err;
    });
  },
  connect: function () {
    return rawPool.connect().then((client) => {
      return setSearchPath(client).then(() => client);
    });
  },
  on: (...args) => rawPool.on(...args),
};

/**
 * Test DB connectivity (call at startup).
 * @returns {Promise<void>}
 */
async function testConnection() {
  const client = await pool.connect();
  try {
    await client.query('SELECT 1');
    const u = (config.connectionString || '').split('@')[1] || '?';
    console.log('✅ Database connected:', u.split('/')[0], DB_SCHEMA ? `(schema: ${DB_SCHEMA})` : '');
  } finally {
    client.release();
  }
}

module.exports = {
  query: (text, params, callback) => pool.query(text, params, callback),
  getClient: () => pool.connect(),
  pool,
  testConnection,
};
