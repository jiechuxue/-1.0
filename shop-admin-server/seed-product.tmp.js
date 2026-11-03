const mysql = require('mysql2/promise');

(async () => {
  const conn = await mysql.createConnection({
    host: '127.0.0.1',
    port: 3306,
    user: 'root',
    password: 'root',
    database: 'practice',
  });

  const code = 'SP202609301200340501';
  const name = '星曜·全能本 Pro 16';
  const basePrice = 6999;
  const merchantId = 32;
  const imgMain = '/uploads/2026/09/29/7364a8efe583cac410071b840161031010ca.jpg';
  const imgA = '/uploads/2026/09/29/7e65dc8699ebc5dcfd0342f4b1b8a5f7.png';
  const imgB = '/uploads/2026/09/29/7d108ec8aa37773a31a3a7a1abcce772d.png';
  const imgC = '/uploads/2026/09/29/d9defa2ebba4de1ee10f578232a82c2d.png';

  const specs = [
    { name: '云暮白 16G+512G', price: 6999, stock: 30, image: imgA },
    { name: '云暮白 16G+1T', price: 7599, stock: 25, image: imgA },
    { name: '云暮白 32G+1T', price: 8599, stock: 12, image: imgA },
    { name: '曜石黑 16G+512G', price: 6999, stock: 28, image: imgB },
    { name: '曜石黑 16G+1T', price: 7599, stock: 20, image: imgB },
    { name: '曜石黑 32G+1T', price: 8599, stock: 10, image: imgB },
    { name: '星河银 16G+512G', price: 7099, stock: 22, image: imgC },
    { name: '星河银 16G+1T', price: 7699, stock: 18, image: imgC },
    { name: '星河银 32G+1T', price: 8699, stock: 9, image: imgC },
    { name: '星河银 32G+2T', price: 9699, stock: 6, image: imgC },
  ];

  const [r] = await conn.execute(
    `INSERT INTO products
      (\`name\`, \`merchantId\`, \`productId\`, \`price\`, \`description\`, \`condition\`, \`category\`, \`categories\`, \`stock\`, \`image\`, \`images\`, \`status\`, \`shelfAt\`)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      name,
      merchantId,
      code,
      basePrice,
      '2.8K 星云屏 · 酷睿 Ultra 9 + RTX 5060 · 全能办公创作，10 种配置随心选。',
      'new',
      '电脑办公',
      JSON.stringify(['电脑办公', '笔记本']),
      100,
      imgMain,
      JSON.stringify([imgA, imgB, imgC]),
      'on',
      new Date(),
    ]
  );
  const selfId = Number(r.insertId);
  console.log('inserted id =', selfId);

  const selfItem = {
    productId: selfId,
    productNo: code,
    productName: name,
    merchantId,
    price: basePrice,
    stock: 100,
    image: imgMain,
    quantity: 1,
  };
  const monitor = { productId: 47, productNo: 'MZ20260924002', productName: '戴尔 UltraSharp 27英寸 4K 显示器', merchantId, price: 2499, stock: 60, image: '/uploads/2026/09/24/795944fb4a1a8ca9195e3335390fed3c.png', quantity: 1 };
  const mouse = { productId: 48, productNo: 'MZ20260924003', productName: '罗技 MX Master 3S 无线鼠标', merchantId, price: 699, stock: 120, image: '/uploads/2026/09/24/9bb65dcf3792a977986ac5a82de7c67c.png', quantity: 1 };
  const keyboard = { productId: 49, productNo: 'MZ20260924004', productName: '樱桃 MX Board 机械键盘 108键', merchantId, price: 459, stock: 88, image: '/uploads/2026/09/24/92b74d97424bdf3365514baebe288813.png', quantity: 1 };
  const cam = { productId: 63, productNo: 'MZ20260924018', productName: '罗技 C920 Pro 高清直播摄像头', merchantId, price: 499, stock: 70, image: '/uploads/2026/09/24/7f6e10426dd2896f5cb21e2fd96d176de.png', quantity: 1 };

  const bundles = [
    { name: '官方标配', items: [selfItem] },
    { name: '办公套装', price: 7899, items: [selfItem, keyboard, mouse] },
    { name: '影音娱乐套装', price: 9499, items: [selfItem, monitor, cam] },
    { name: '全能套装', price: 10999, items: [selfItem, monitor, keyboard, mouse, cam] },
  ];

  await conn.execute(
    'UPDATE products SET specs = ?, bundles = ? WHERE id = ?',
    [JSON.stringify(specs), JSON.stringify(bundles), selfId]
  );
  console.log('specs =', specs.length, ', bundles =', bundles.length);
  await conn.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});