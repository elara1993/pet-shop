// server.js  爪爪星球 PetPlanet - 宠物商城（Express + SQLite）
const path = require('path')
const crypto = require('crypto')
const express = require('express')
const Database = require('better-sqlite3')

const fs = require('fs')
const app = express()
app.use(express.json({ limit: '10mb' }))
// HTML 不缓存：避免浏览器拿到旧版本页面
app.use((req, res, next) => {
  if (req.path.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
  next()
})
app.use(express.static(path.join(__dirname, 'public')))
// 商品图片上传目录（静态服务）
const UPLOAD_DIR = path.join(__dirname, 'uploads')
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true })
app.use('/uploads', express.static(UPLOAD_DIR))

const DB_PATH = path.join(__dirname, 'petshop.db')
const db = new Database(DB_PATH)
db.pragma('journal_mode = WAL')

// ---------- 管理员鉴权 ----------
const ADMIN = (process.env.ADMIN_PASSWORD ? 'admin' : 'admin') + ':' + (process.env.ADMIN_PASSWORD || 'admin123')
// 默认管理员：admin / admin123（可用环境变量 ADMIN_PASSWORD 覆盖密码）
const ADMIN_USER = process.env.ADMIN_USER || 'admin'
const ADMIN_PASS = process.env.ADMIN_PASSWORD || 'admin123'

// 建令牌表 + 校验中间件
db.exec(`CREATE TABLE IF NOT EXISTS admin_tokens ( token TEXT PRIMARY KEY, username TEXT, created_at INTEGER )`)
function makeToken() { return crypto.randomBytes(24).toString('hex') }
function adminAuth(req, res, next) {
  const h = req.headers['authorization'] || ''
  const token = h.startsWith('Bearer ') ? h.slice(7) : (req.query.token || '')
  const t = db.prepare('SELECT * FROM admin_tokens WHERE token=?').get(token)
  if (!t) return res.status(401).json({ ok: false, msg: '未登录或登录已过期' })
  req.admin = t.username
  next()
}
app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body || {}
  if (username !== ADMIN_USER || password !== ADMIN_PASS)
    return res.status(400).json({ ok: false, msg: '管理员账号或密码错误' })
  const token = makeToken()
  db.prepare('INSERT INTO admin_tokens (token,username,created_at) VALUES (?,?,?)').run(token, username, Date.now())
  res.json({ ok: true, token, username })
})
app.post('/api/admin/logout', adminAuth, (req, res) => {
  const h = req.headers['authorization'] || ''
  const token = h.startsWith('Bearer ') ? h.slice(7) : ''
  db.prepare('DELETE FROM admin_tokens WHERE token=?').run(token)
  res.json({ ok: true })
})

// ---------- 建表 ----------
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  phone TEXT,
  pass_hash TEXT NOT NULL,
  created_at INTEGER
);
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  price REAL NOT NULL,
  unit TEXT DEFAULT '件',
  stock INTEGER DEFAULT 0,
  desc TEXT DEFAULT '',
  image TEXT DEFAULT '',
  tags TEXT DEFAULT '',
  inStock INTEGER DEFAULT 1,
  created_at INTEGER,
  updated_at INTEGER
);
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_id INTEGER,
  total REAL,
  customer_name TEXT,
  customer_phone TEXT,
  customer_addr TEXT,
  customer_note TEXT,
  status TEXT DEFAULT 'pending',
  created_at INTEGER
);
CREATE TABLE IF NOT EXISTS order_items (
  order_id TEXT,
  product_id TEXT,
  category TEXT,
  name TEXT,
  unit TEXT,
  qty INTEGER,
  price REAL
);
`)

// ---------- 迁移：为已有数据库补充 updated_at 列并回填 ----------
function migrateUpdatedAt() {
  const cols = db.prepare('PRAGMA table_info(products)').all().map(c => c.name)
  if (!cols.includes('updated_at')) {
    db.prepare('ALTER TABLE products ADD COLUMN updated_at INTEGER').run()
  }
  db.prepare('UPDATE products SET updated_at=COALESCE(created_at, ?) WHERE updated_at IS NULL').run(Date.now())
}
migrateUpdatedAt()

// ---------- 预置宠物示例商品 ----------
function seedProductsIfEmpty() {
  const n = db.prepare('SELECT COUNT(*) c FROM products').get().c
  if (n > 0) return
  const now = Date.now()
  const ins = db.prepare(`INSERT INTO products (id,category,name,price,unit,stock,desc,image,tags,inStock,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,1,?,?)`)
  // 品类: 食品 food / 玩具 toy / 用品 supply / 医疗 medical
  const seed = [
    ['pf01','food','全价犬粮（成犬 2kg）',88,'袋',120,'高蛋白全价犬粮，适用于 1 岁以上成犬，均衡营养。','dog','狗粮,成犬'],
    ['pf02','food','全价猫粮（全龄 500g）',45,'袋',150,'全龄通用猫粮，添加牛磺酸，呵护心脏与视力。','cat','猫粮,全龄'],
    ['pf03','food','冻干鸡肉零食（50g）',29,'包',200,'纯肉冻干，0 添加，狗狗猫咪都爱吃。','treat','零食,冻干'],
    ['pf04','food','幼猫湿粮罐（85g×12）',99,'箱',60,'高水分湿粮，适合幼猫补水与营养。','catwet','湿粮,幼猫'],
    ['pf05','food','营养膏（狗用 100g）',39,'支',80,'日常营养补充，增强免疫力，改善毛发。','supplement','营养,狗'],
    ['pt01','toy','耐咬橡胶磨牙玩具',25,'件',300,'天然橡胶材质，耐咬耐磨，磨牙洁齿。','chew','磨牙,耐咬'],
    ['pt02','toy','猫抓柱（剑麻款）',68,'件',80,'剑麻绳缠绕，满足猫咪磨爪天性，保护家具。','cat','猫抓,磨爪'],
    ['pt03','toy','互动逗猫棒',19,'件',250,'羽毛逗猫棒，增强人宠互动，消耗猫咪精力。','cat','逗猫,互动'],
    ['pt04','toy','漏食球益智玩具',35,'件',140,'边玩边漏食，减缓进食速度，益智解闷。','puzzle','益智,漏食'],
    ['ps01','supply','自动喂食器（2.5L）',158,'台',45,'定时定量自动喂食，出门无忧，缺水提醒。','feeder','喂食器,自动'],
    ['ps02','supply','宠物智能饮水机（1.5L）',128,'台',50,'循环过滤净水，猫咪狗狗都爱喝。','water','饮水机,净水'],
    ['ps03','supply','猫砂（豆腐砂 6L×4）',79,'箱',90,'低尘结团快，可冲马桶，环保豆腐砂。','cat','猫砂,豆腐砂'],
    ['ps04','supply','航空箱（M 号）',88,'件',60,'坚固透气，外出托运必备，安全舒适。','carrier','航空箱,出行'],
    ['ps05','supply','宠物梳毛器（针梳）',29,'件',180,'防静电设计，轻松去浮毛，按摩舒适。','brush','梳毛,针梳'],
    ['pm01','medical','宠物驱虫药（体内外一体）',45,'支',70,'一体驱虫，每月一次，温和安全。','worm','驱虫,一体'],
    ['pm02','medical','碘伏消毒液（100ml）',15,'瓶',120,'伤口清洁消毒，外出划伤急救必备。','firstaid','消毒,急救'],
    ['pm03','medical','宠物益生菌（猫用）',49,'盒',95,'调节肠道菌群，改善软便呕吐。','probiotic','益生菌,猫'],
    ['pm04','medical','耳部清洁喷雾',32,'瓶',88,'温和配方，日常耳道清洁，预防耳螨。','ear','耳部,清洁'],
    ['pm05','medical','宠物维生素片',55,'盒',65,'补充多种维生素，增强体质，改善毛色。','vitamin','维生素,营养']
  ]
  for (const r of seed) ins.run(...r, now, now)
}
seedProductsIfEmpty()

// ---------- 商品接口 ----------
// 列表：支持 category 分类 + q 关键词筛选 + 只看有货 inStock
app.get('/api/products', (req, res) => {
  const { category, q, inStock } = req.query
  let sql = 'SELECT * FROM products WHERE 1=1'
  const args = []
  if (category && category !== 'all') { sql += ' AND category=?'; args.push(category) }
  if (q) {
    sql += ' AND (name LIKE ? OR tags LIKE ? OR desc LIKE ?)'
    args.push('%' + q + '%', '%' + q + '%', '%' + q + '%')
  }
  if (inStock === '1') sql += ' AND inStock=1'
  sql += ' ORDER BY updated_at DESC, created_at DESC, rowid DESC'
  const rows = db.prepare(sql).all(...args)
  res.json(rows.map(r => ({ ...r, inStock: !!r.inStock })))
})

app.get('/api/products/:id', (req, res) => {
  const r = db.prepare('SELECT * FROM products WHERE id=?').get(req.params.id)
  if (!r) return res.status(404).json({ ok: false, msg: '商品不存在' })
  res.json({ ...r, inStock: !!r.inStock })
})

// 商品数据导入（供你后续替换示例数据）
// 传入数组：[{id?,category,name,price,unit?,stock?,desc?,image?,tags?}]
// 若不带 id 则自动生成；带 id 且已存在则覆盖更新
app.post('/api/products/seed', (req, res) => {
  const list = Array.isArray(req.body) ? req.body : (req.body && Array.isArray(req.body.items) ? req.body.items : null)
  if (!list) return res.status(400).json({ ok: false, msg: '请传入商品数组（或 {items:[]}）' })
  const now = Date.now()
  const up = db.prepare(`
    INSERT INTO products (id,category,name,price,unit,stock,desc,image,tags,inStock,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,1,?,?)
    ON CONFLICT(id) DO UPDATE SET
      category=excluded.category, name=excluded.name, price=excluded.price,
      unit=excluded.unit, stock=excluded.stock, desc=excluded.desc,
      image=excluded.image, tags=excluded.tags, updated_at=excluded.updated_at
  `)
  const run = db.transaction((rows) => {
    let added = 0
    for (const raw of rows) {
      if (!raw.name || raw.price == null || isNaN(raw.price)) continue
      const id = raw.id || 'pc' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
      up.run(
        id,
        raw.category || 'other',
        raw.name,
        parseFloat(raw.price),
        raw.unit || '件',
        Math.max(0, parseInt(raw.stock, 10) || 0),
        raw.desc || '',
        raw.image || '',
        raw.tags || '',
        now,
        now
      )
      added++
    }
    return added
  })
  const added = run(list)
  res.json({ ok: true, added, total: db.prepare('SELECT COUNT(*) c FROM products').get().c })
})

app.delete('/api/products/all', (req, res) => {
  db.prepare('DELETE FROM products').run()
  res.json({ ok: true })
})

// ---------- 管理后台接口 ----------
// 新增商品（自动生成 id）
app.post('/api/products/create', adminAuth, (req, res) => {
  const b = req.body || {}
  if (!b.name || b.price == null || isNaN(b.price)) return res.status(400).json({ ok: false, msg: '名称与价格必填' })
  const id = 'pc' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
  db.prepare(`INSERT INTO products (id,category,name,price,unit,stock,desc,image,tags,inStock,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,1,?,?)`).run(
    id, b.category || 'other', b.name, parseFloat(b.price), b.unit || '件',
    Math.max(0, parseInt(b.stock, 10) || 0), b.desc || '', b.image || '', b.tags || '', Date.now(), Date.now()
  )
  res.json({ ok: true, id })
})

// 编辑商品
app.put('/api/products/:id', adminAuth, (req, res) => {
  const p = db.prepare('SELECT * FROM products WHERE id=?').get(req.params.id)
  if (!p) return res.status(404).json({ ok: false, msg: '商品不存在' })
  const b = req.body || {}
  const upd = db.prepare(`UPDATE products SET category=?,name=?,price=?,unit=?,stock=?,desc=?,image=?,tags=?,inStock=?,updated_at=? WHERE id=?`)
  upd.run(
    b.category ?? p.category,
    b.name ?? p.name,
    b.price != null ? parseFloat(b.price) : p.price,
    b.unit ?? p.unit,
    b.stock != null ? Math.max(0, parseInt(b.stock, 10) || 0) : p.stock,
    b.desc != null ? b.desc : p.desc,
    b.image != null ? b.image : p.image,
    b.tags != null ? b.tags : p.tags,
    b.inStock != null ? (b.inStock ? 1 : 0) : p.inStock,
    Date.now(),
    req.params.id
  )
  res.json({ ok: true })
})

// 删除单个商品
app.delete('/api/products/:id', adminAuth, (req, res) => {
  db.prepare('DELETE FROM products WHERE id=?').run(req.params.id)
  res.json({ ok: true })
})

// 快速补库存 / 上下架
app.post('/api/products/:id/manage', adminAuth, (req, res) => {
  const p = db.prepare('SELECT * FROM products WHERE id=?').get(req.params.id)
  if (!p) return res.status(404).json({ ok: false, msg: '商品不存在' })
  const b = req.body || {}
  if (b.action === 'restock') {
    const stock = Math.max(0, parseInt(b.stock, 10))
    if (isNaN(stock)) return res.status(400).json({ ok: false, msg: '库存需为数字' })
    db.prepare('UPDATE products SET stock=?, inStock=1, updated_at=? WHERE id=?').run(stock, Date.now(), req.params.id)
  } else if (b.action === 'toggle') {
    db.prepare('UPDATE products SET inStock=?, updated_at=? WHERE id=?').run(p.inStock ? 0 : 1, Date.now(), req.params.id)
  } else {
    return res.status(400).json({ ok: false, msg: '未知操作' })
  }
  res.json({ ok: true })
})

// 后台统计概览
app.get('/api/admin/stats', adminAuth, (req, res) => {
  const prodCount = db.prepare('SELECT COUNT(*) c FROM products').get().c
  const lowStock = db.prepare('SELECT COUNT(*) c FROM products WHERE stock<=5 AND inStock=1').get().c
  const orderCount = db.prepare('SELECT COUNT(*) c FROM orders').get().c
  const revenue = db.prepare(`SELECT COALESCE(SUM(total),0) s FROM orders WHERE status!='done' OR 1`).get().s
  const revenueDone = db.prepare(`SELECT COALESCE(SUM(total),0) s FROM orders WHERE status='done'`).get().s
  const userCount = db.prepare('SELECT COUNT(*) c FROM users').get().c
  const byStatus = {}
  for (const r of db.prepare('SELECT status, COUNT(*) c FROM orders GROUP BY status').all()) byStatus[r.status] = r.c
  res.json({ prodCount, lowStock, orderCount, revenue: Math.round(revenue * 100) / 100, revenueDone: Math.round(revenueDone * 100) / 100, userCount, byStatus })
})

// 后台订单状态设置
app.post('/api/admin/orders/:id/status', adminAuth, (req, res) => {
  const st = req.body && req.body.status
  if (!['pending','out','done'].includes(st)) return res.status(400).json({ ok: false, msg: '状态非法' })
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(req.params.id)
  if (!o) return res.status(404).json({ ok: false, msg: '订单不存在' })
  db.prepare('UPDATE orders SET status=? WHERE id=?').run(st, req.params.id)
  res.json({ ok: true, status: st })
})

// 后台用户明细
app.get('/api/admin/users', adminAuth, (req, res) => {
  const list = db.prepare('SELECT id,username,phone,created_at FROM users ORDER BY created_at DESC').all()
  res.json(list.map(u => ({ ...u, createdStr: new Date(u.created_at).toLocaleString() })))
})

// 后台删除用户
app.delete('/api/admin/users/:id', adminAuth, (req, res) => {
  db.prepare('DELETE FROM users WHERE id=?').run(req.params.id)
  res.json({ ok: true })
})

// 商品图片上传（需管理员登录）
// 请求体：{ "dataUrl": "data:image/png;base64,..." }
// 返回：{ ok, url: "/uploads/xxx.png" }
const IMG_MIME = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif'
}
const IMG_MAX_BYTES = 5 * 1024 * 1024 // 5MB
app.post('/api/admin/upload', adminAuth, (req, res) => {
  const { dataUrl } = req.body || {}
  if (!dataUrl || typeof dataUrl !== 'string') return res.status(400).json({ ok: false, msg: '缺少图片数据' })
  const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/)
  if (!m) return res.status(400).json({ ok: false, msg: '图片格式不正确（仅支持 png/jpg/webp/gif）' })
  const ext = IMG_MIME[m[1]]
  if (!ext) return res.status(400).json({ ok: false, msg: '不支持的图片类型：' + m[1] })
  let buf
  try { buf = Buffer.from(m[2], 'base64') } catch (e) { return res.status(400).json({ ok: false, msg: '图片数据无法解析' }) }
  if (buf.length === 0) return res.status(400).json({ ok: false, msg: '图片为空' })
  if (buf.length > IMG_MAX_BYTES) return res.status(400).json({ ok: false, msg: '图片超过 5MB，请压缩后上传' })
  const name = 'img' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) + ext
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf)
  res.json({ ok: true, url: '/uploads/' + name, size: buf.length })
})

// ---------- 用户注册 / 登录（演示） ----------
function hash(pw) {
  return crypto.createHash('sha256').update(pw).digest('hex')
}
app.post('/api/auth/register', (req, res) => {
  const { username, password, phone = '' } = req.body
  if (!username || !password) return res.status(400).json({ ok: false, msg: '用户名与密码必填' })
  try {
    db.prepare('INSERT INTO users (username,phone,pass_hash,created_at) VALUES (?,?,?,?)')
      .run(username, phone, hash(password + username), Date.now())
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) return res.status(400).json({ ok: false, msg: '用户名已存在' })
    throw e
  }
  res.json({ ok: true, user: { username } })
})

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body
  if (!username || !password) return res.status(400).json({ ok: false, msg: '用户名与密码必填' })
  const u = db.prepare('SELECT * FROM users WHERE username=?').get(username)
  if (!u || u.pass_hash !== hash(password + username)) return res.status(400).json({ ok: false, msg: '用户名或密码错误' })
  res.json({ ok: true, user: { username: u.username, phone: u.phone } })
})

// 简单会话校验（演示用）
app.get('/api/auth/me', (req, res) => {
  const u = db.prepare('SELECT username FROM users WHERE username=?').get(req.query.username || '')
  res.json({ ok: !!u, user: u || null })
})

// ---------- 订单接口 ----------
app.get('/api/orders', (req, res) => {
  const orders = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all()
  for (const o of orders) {
    o.items = db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id)
    o.createdStr = new Date(o.created_at).toLocaleString()
  }
  res.json(orders)
})

app.get('/api/orders/:id', (req, res) => {
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(req.params.id)
  if (!o) return res.status(404).json({ ok: false, msg: '订单不存在' })
  o.items = db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id)
  o.createdStr = new Date(o.created_at).toLocaleString()
  res.json(o)
})

app.post('/api/orders', (req, res) => {
  const { items = [], customer = {}, userId = null } = req.body
  if (!customer.name || !customer.phone) return res.status(400).json({ ok: false, msg: '姓名与电话必填' })
  if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ ok: false, msg: '购物车为空' })

  const getProduct = db.prepare('SELECT * FROM products WHERE id=?')
  const updStock = db.prepare('UPDATE products SET stock=?, inStock=CASE WHEN ? > 0 THEN 1 ELSE 0 END WHERE id=?')
  const insertOrder = db.prepare(`INSERT INTO orders (id,user_id,total,customer_name,customer_phone,customer_addr,customer_note,status,created_at)
    VALUES (?,?,?,?,?,?,?, 'pending', ?)`)
  const insertItem = db.prepare(`INSERT INTO order_items (order_id,product_id,category,name,unit,qty,price) VALUES (?,?,?,?,?,?,?)`)

  const doOrder = db.transaction(() => {
    let total = 0
    const normItems = []
    for (const it of items) {
      const qty = Math.max(1, parseInt(it.qty, 10) || 1)
      const p = getProduct.get(it.productId)
      if (!p) throw new Error('商品不存在：' + (it.name || it.productId))
      if (!p.inStock) throw new Error(p.name + ' 已缺货')
      if (p.stock < qty) throw new Error(p.name + ' 库存不足（剩余 ' + p.stock + p.unit + '）')
      total += p.price * qty
      normItems.push({ p, qty })
    }
    const orderId = 'o' + Date.now()
    insertOrder.run(orderId, userId, total, customer.name, customer.phone,
      customer.addr || '', customer.note || '', Date.now())
    for (const { p, qty } of normItems) {
      const left = p.stock - qty
      updStock.run(left, left, p.id)
      insertItem.run(orderId, p.id, p.category, p.name, p.unit, qty, p.price)
    }
    return { ok: true, orderId, total: Math.round(total * 100) / 100 }
  })
  try {
    const result = doOrder()
    res.json(result)
  } catch (e) {
    res.status(400).json({ ok: false, msg: e.message })
  }
})

// 推进订单状态
app.post('/api/orders/:id/advance', (req, res) => {
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(req.params.id)
  if (!o) return res.status(404).json({ ok: false, msg: '订单不存在' })
  const next = { pending: 'out', out: 'done' }[o.status]
  if (!next) return res.json({ ok: true, status: o.status })
  db.prepare('UPDATE orders SET status=? WHERE id=?').run(next, req.params.id)
  res.json({ ok: true, status: next })
})

// ---------- 启动 ----------
const PORT = process.env.PORT || 3001
app.listen(PORT, () => console.log('爪爪星球 PetPlanet 已启动: http://localhost:' + PORT))
