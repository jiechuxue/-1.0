// 简易 mysqldump：导出 practice 库的表结构 + 数据
const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');

const CFG = { host: '127.0.0.1', port: 3306, user: 'root', password: 'root', database: 'practice' };
const OUT = path.join(__dirname, 'practice.sql');

function esc(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (v instanceof Date) return `'${v.toISOString().slice(0, 19).replace('T', ' ')}'`;
  if (Buffer.isBuffer(v)) return `_binary'${v.toString('binary').replace(/[\0]/g, '')}'`;
  // mysql2 会把 JSON 列自动解析成 JS 对象/数组，这里必须重新序列化
  if (typeof v === 'object') return `'${JSON.stringify(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r')}'`;
  return `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\x1a/g, '\\Z')}'`;
}

(async () => {
  const conn = await mysql.createConnection({ ...CFG, multipleStatements: true, charset: 'utf8mb4' });
  const [tables] = await conn.query('SHOW TABLES');
  const names = tables.map((r) => Object.values(r)[0]);
  let out = `-- practice dump ${new Date().toISOString()}\nSET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS=0;\n\n`;
  out += `CREATE DATABASE IF NOT EXISTS \`practice\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;\nUSE \`practice\`;\n\n`;

  for (const t of names) {
    const [[create]] = await conn.query(`SHOW CREATE TABLE \`${t}\``);
    out += `DROP TABLE IF EXISTS \`${t}\`;\n${create['Create Table']};\n\n`;
    const [rows] = await conn.query(`SELECT * FROM \`${t}\``);
    if (rows.length) {
      const cols = Object.keys(rows[0]).map((c) => `\`${c}\``).join(',');
      out += `INSERT INTO \`${t}\` (${cols}) VALUES\n`;
      const lines = rows.map((r) => '(' + Object.values(r).map(esc).join(',') + ')');
      out += lines.join(',\n') + ';\n\n';
    }
    console.log(`${t}: ${rows.length} rows`);
  }
  out += 'SET FOREIGN_KEY_CHECKS=1;\n';
  fs.writeFileSync(OUT, out, 'utf8');
  console.log('written:', OUT);
  await conn.end();
})().catch((e) => { console.error(e); process.exit(1); });
