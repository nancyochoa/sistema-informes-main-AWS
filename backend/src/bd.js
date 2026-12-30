// Conexión con MySQL o MariaDB.
const mysql = require('mysql2/promise');

const datosConexion = () => ({
  host: process.env.BD_SERVIDOR || '127.0.0.1',
  port: Number(process.env.BD_PUERTO || 3306),
  user: process.env.BD_USUARIO || 'root',
  password: process.env.BD_CLAVE || '',
  charset: 'utf8mb4',
  // MySQL 8 usa caching_sha2_password: sin TLS, mysql2 necesita la clave pública
  // RSA del servidor para cifrar la contraseña. Se permite porque en Docker la
  // app y la BD hablan por la red interna (el puerto 3306 no está publicado).
  allowPublicKeyRetrieval: true,
});

const crearPool = () => mysql.createPool({
  ...datosConexion(),
  database: process.env.BD_NOMBRE || 'informes',
  connectionLimit: 10,
  dateStrings: true, // las fechas llegan como '2026-12-18'
});

module.exports = { datosConexion, crearPool };
