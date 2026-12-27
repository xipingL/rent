# 微信云开发部署、安全规则与索引配置指引

> 适用于 **YeaRent 二手电动车合规管理与租赁小程序 v2.0**

---

## 1. 上线前四步接入流程

1. **填写云环境 ID**：打开 `miniprogram/config/constants.js`，将 `CLOUD_ENV` 填入你的微信云开发环境 ID（留空时自动启用本地演示模式）。
2. **创建 6 个云数据库集合**：在微信云开发控制台 → 数据库中创建以下集合：
   - `user`
   - `store`
   - `car`
   - `rental`
   - `sale`
   - `operation_log`
3. **上传部署 3 个云函数**（右键云函数目录 → **上传并部署：云端安装依赖**）：
   - `cloudfunctions/getOpenId`
   - `cloudfunctions/storeAuthNotify`
   - `cloudfunctions/checkExpiredRentals`（同时上传触发器配置 `config.json`）
4. **配置订阅消息模板**：在微信公众平台申请 3 个订阅消息模板并填入 `miniprogram/config/constants.js` 的 `SUBSCRIBE_TEMPLATES`（及 `storeAuthNotify` / `checkExpiredRentals` 环境变量）：
   - `RENTAL_EXPIRE`：租赁到期提醒（参数 `car_number2`、`time3`、`time6`）
   - `STORE_AUTH_RESULT`：门店认证结果通知（参数 `thing1`、`phrase2`、`thing3`）
   - `ADMIN_PENDING_REVIEW`：新门店待审核提醒（参数 `thing1`、`time2`）

---

## 2. 初始化超级管理员账号

1. 超级管理员首次打开小程序，系统会自动在 `user` 集合创建一条 `role: "merchant"` 的记录。
2. 在云开发控制台 → 数据库 → `user` 集合中找到该管理员记录，将 `role` 字段手动修改为 `"admin"`。
3. 重新打开小程序即自动进入 **超管审批工作台**（仅管理门店认证与启停，不可查看各店业务明细）。

---

## 3. 云数据库安全规则（防客户端抓包越权）

在云开发控制台 → 数据库 → 各集合 → **权限设置 → 自定义安全规则** 中配置：

### 3.1 `user` 集合
```json
{
  "read": "doc.openId == auth.openid",
  "write": "doc.openId == auth.openid"
}
```

### 3.2 `store` 集合
> 门店仅读写自己提交的认证记录；超管审核写入通过云函数 `storeAuthNotify`（管理员权限）完成，读操作允许超管查询。
```json
{
  "read": "doc.ownerOpenId == auth.openid || get('database.user.$(auth.openid)').role == 'admin'",
  "write": "doc.ownerOpenId == auth.openid"
}
```
*(若 `user` 集合主键 `_id` 未使用 `openId`，超管读列表也可统一通过云函数代理，将 `store.read` 收敛为 `doc.ownerOpenId == auth.openid`。)*

### 3.3 `car`、`rental`、`sale` 集合（严格按本人/本门店隔离，超管不可读）
```json
{
  "read": "doc.create_by == auth.openid",
  "write": "doc.create_by == auth.openid"
}
```

### 3.4 `operation_log` 集合（仅本人只读与追加）
```json
{
  "read": "doc.operator == auth.openid",
  "create": "doc.operator == auth.openid",
  "update": false,
  "delete": false
}
```

---

## 4. 推荐数据库索引

| 集合 | 索引字段 | 排序 | 用途 |
| :--- | :--- | :---: | :--- |
| `user` | `openId`（唯一索引） | 升序 | 启动静默登录查询 |
| `store` | `ownerOpenId`（唯一索引） | 升序 | 门店准入门禁校验 |
| `store` | `status` + `submitTime` | 升/降 | 超管按状态分组审核 |
| `car` | `storeId` + `is_delete` + `status` | 升序 | 车库筛选与首页统计 |
| `car` | `storeId` + `plateNo` + `is_delete` | 升序 | 同门店车牌唯一校验 |
| `rental` | `storeId` + `is_delete` + `startTime` | 升/升/降 | 五维出租查询与历史列表 |
| `rental` | `status` + `is_delete` + `expireTime` | 升序 | `checkExpiredRentals` 定时巡检 |
| `sale` | `storeId` + `is_delete` + `saleTime` | 升/升/降 | 五维销售/新车主查询 |
| `operation_log` | `storeId` + `createTime` | 升/降 | 操作审计日志时间轴 |
