# 爪爪星球 · PetPlanet 宠物商城

一个前后端完整的宠物商城 Web 应用：商品分类浏览 / 搜索、商品详情、购物车、下单结算（事务扣库存）、用户登录注册（演示）。

- 品牌：爪爪星球 PetPlanet（温暖可爱卡通风）
- 技术栈：Node.js + Express + better-sqlite3（前端原生 JS 单页应用，无构建工具）

## 目录结构

```
pet-shop/
├── server.js          # 后端：建表 + 预置商品 + 全部 API（含管理员鉴权）
├── package.json
├── petshop.db         # SQLite 数据库（首次启动自动创建并预置商品）
├── public/
│   ├── index.html     # 前端商城单页应用
│   └── admin.html     # 管理后台（管理员登录后使用）
└── README.md
```

## 快速开始

```bash
cd pet-shop
npm install
npm start        # 默认 http://localhost:3001
```

浏览器打开 http://localhost:3001 即可使用。

> 端口可用环境变量覆盖：`PORT=8080 npm start`

## 管理后台

访问地址：http://localhost:3001/admin.html

默认管理员账号：`admin` / `admin123`。登录后可在环境变量中覆盖：

```bash
ADMIN_USER=boss ADMIN_PASSWORD=你的密码 npm start
```

后台功能：

- **数据统计**：商品总数、低库存（≤5）、订单总数、累计销售额、注册用户数
- **商品管理**：新增 / 编辑 / 删除 / 上架下架 / 快速补库存，支持搜索与分类筛选；**支持商品图片上传**（png/jpg/webp/gif，≤5MB，也可粘贴图片 URL）
- **订单管理**：查看全部订单及明细，推进状态（待发货 → 已发货 → 已完成）
- **用户管理**：查看注册用户明细，可删除

后台所有写接口（商品增删改、库存、订单状态、用户）均需 `Authorization: Bearer <token>`；登录 `POST /api/admin/login` 获取 token。未登录访问返回 401。

> 提示：当前为演示级鉴权（固定账号 + 内存 token 表）。正式上线建议改为环境变量注入强密码、token 过期策略，并在 HTTPS 下运行。

## 数据说明

首次启动会在 `petshop.db` 中自动预置 19 件宠物示例商品，覆盖 4 大品类：

| 品类 | key | 示例 |
|------|-----|------|
| 食品 | `food` | 全价犬粮 / 全价猫粮 / 冻干零食 |
| 玩具 | `toy` | 磨牙玩具 / 猫抓柱 / 逗猫棒 |
| 用品 | `supply` | 自动喂食器 / 饮水机 / 猫砂 |
| 医疗 | `medical` | 驱虫药 / 碘伏 / 益生菌 |

## 替换为你自己的商品数据

两种方式，任选其一：

### 方式一：调用导入接口（推荐，不改代码）

清空现有商品后导入你的数据：

```bash
# 1) 清空全部商品（可选）
curl -X DELETE http://localhost:3001/api/products/all

# 2) 导入你的商品（数组，字段可选）
curl -X POST http://localhost:3001/api/products/seed \
  -H "Content-Type: application/json" \
  -d '[
    {"category":"food","name":"我的犬粮","price":100,"unit":"袋","stock":50,
     "desc":"描述","tags":"狗粮,成犬","image":"dog"},
    {"category":"toy","name":"我的玩具","price":30,"unit":"件","stock":99}
  ]'
```

字段说明（`category`/`name`/`price` 必填，其余可选）：

| 字段 | 必填 | 说明 |
|------|------|------|
| `id` | 否 | 自定义主键；不带则自动生成。带 `id` 且已存在则覆盖更新 |
| `category` | 是 | `food` / `toy` / `supply` / `medical` / `other` |
| `name` | 是 | 商品名 |
| `price` | 是 | 价格（数字） |
| `unit` | 否 | 计量单位，默认「件」 |
| `stock` | 否 | 库存，默认 0 |
| `desc` | 否 | 描述 |
| `image` | 否 | 商品图片：`/uploads/xxx.png`（后台上传后得到）或 `https://…` 外链；留空则显示中性占位图 |
| `tags` | 否 | 逗号分隔的标签，用于搜索匹配 |

> 你只需把商品数据（名称、品类、价格、库存、描述等）发给我，我就能帮你填进数据库，或直接按上面的接口导入。

### 方式二：直接改 `server.js` 里的 seed

`seedProductsIfEmpty()` 函数中有一组示例数据，替换它再删除 `petshop.db` 重启即可。

## 后端 API 一览

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/products` | 商品列表。支持 `category`、`q`（关键词）、`inStock=1` 参数 |
| GET | `/api/products/:id` | 商品详情 |
| POST | `/api/products/seed` | 导入/更新商品（数组或 `{items:[]}`） |
| DELETE | `/api/products/all` | 清空全部商品 |
| POST | `/api/auth/register` | 用户注册 |
| POST | `/api/auth/login` | 用户登录 |
| GET | `/api/auth/me?username=x` | 会话校验（演示） |
| POST | `/api/products/create` | 新增商品（需管理员登录） |
| PUT | `/api/products/:id` | 编辑商品（需管理员登录） |
| DELETE | `/api/products/:id` | 删除单个商品（需管理员登录） |
| POST | `/api/products/:id/manage` | 补库存/上下架（需管理员登录） |
| POST | `/api/admin/login` | 管理员登录（返回 token） |
| POST | `/api/admin/logout` | 管理员退出 |
| GET | `/api/admin/stats` | 后台统计概览（需管理员登录） |
| GET | `/api/admin/users` | 注册用户明细（需管理员登录） |
| DELETE | `/api/admin/users/:id` | 删除用户（需管理员登录） |
| POST | `/api/admin/orders/:id/status` | 设置订单状态（需管理员登录） |
| POST | `/api/admin/upload` | 上传商品图片（需管理员登录）。请求体 `{dataUrl:"data:image/png;base64,..."}`，返回 `{ok,url:"/uploads/xxx.png"}` |
| GET | `/uploads/<文件>` | 访问已上传的商品图片（静态） |
| GET | `/api/orders` | 订单列表（含明细） |
| GET | `/api/orders/:id` | 订单详情 |
| POST | `/api/orders` | 下单（事务扣库存） |
| POST | `/api/orders/:id/advance` | 推进订单状态 pending→out→done |

## 购物车说明

购物车保存在浏览器 `localStorage`（key: `pet_cart`），纯前端演示；下单时通过 `POST /api/orders` 落库并扣减库存。登录用户也存于 `localStorage`（key: `pet_user`）。

## 上线部署

这是一个标准 Node.js 服务，部署到任意支持 Node 的环境即可：

```bash
cd pet-shop
npm install --production
npm start            # 建议用 pm2 / systemd / Docker 守护
```

数据库为本地 SQLite 文件（`petshop.db`），备份该文件即可备份数据。
