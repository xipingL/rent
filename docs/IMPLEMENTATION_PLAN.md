# YeaRent 电瓶车租赁管理系统 — `orca` 分支从零重构开发计划

> **目标分支**：`orca`（基于 `main` 微信云开发模板从零构建）  
> **需求依据**：[docs/PRD.md](./PRD.md)  
> **视觉依据**：[DESIGN.md](../DESIGN.md)（基于 `awesome-design-md` `wise` 风格）  
> **规划原则**：完整继承 `PRD.md` 定义的 v1.0 核心业务闭环，同时在架构设计阶段一次性根治 `PRD.md` 第 7 节列出的全部 14 项 P0/P1/P2 历史缺陷，并统一使用“租赁”文案。

---

## 1. 重构架构升级要点（对比旧版 `superpowers`）

| 维度 | 旧版痛点 | `orca` 新架构方案 |
| :--- | :--- | :--- |
| 数据访问层 | 页面内散落大量 `db.collection()` 直连查询，无分页（20 条截断） | 新增 `miniprogram/services/` 统一服务层（`carService`、`rentalService`、`statsService`、`logService`、`storageService`），内置分页/批量拉取（`skip + limit` 循环）与统一错误处理 |
| 核心写操作与安全 | 客户端直接改多表（无原子保障、易抓包越权） | 关键复合事务（租车/续租/结算/删车）支持走云函数或在服务层统一封装并补全云数据库 `_openid` 安全规则文档；彻底修复 `create_by` 遗漏 |
| 工具与格式化 | 各页面重复拷贝 `formatDate`、且 `renew.wxml` / `garage-detail.wxml` 出现未格式化或调用 JS 方法 Bug | 新增 `miniprogram/utils/`（`date.js`、`status.js`、`validator.js`、`format.wxs`），所有日期与状态文案统一通过纯函数或 WXS 渲染 |
| 视觉体系 | 样式零散、Emoji 图标混用、紫/粉/青多种色调不统一 | 落地 `DESIGN.md`（Wise 风格）：`app.wxss` 全局 CSS Tokens + 统一卡片/按钮/徽章组件样式 + Vant WeApp 图标替代 Emoji |
| 订阅消息与定时任务 | 缺 `openapi` 权限声明、未分页（100 条上限）、续租后 `car.status` 未恢复 | 补全 `checkExpiredRentals/config.json` 权限配置 + 100 条分批扫描；续租过期车同步恢复 `car.status = 1`；订单页展示车辆聚合最新到期时间 |
| 图片与存储 | 头像存临时 URL 会过期；编辑页用 `startsWith('http://tmp/')` 真机失效；删除漏清图 | 数据库统一仅存云存储 `fileID`（展示时统一批量换取临时 URL）；编辑页以 `!path.startsWith('cloud://')` 兼容 `wxfile://` 等全端临时路径；结算无图存 `[]` |

---

## 2. 目标目录结构规划

```text
├── DESIGN.md                                 # 视觉设计规范（Wise 风格）
├── docs/
│   ├── PRD.md                                # 产品需求文档
│   ├── IMPLEMENTATION_PLAN.md                # 本重构实施计划
│   └── CLOUD_SECURITY_RULES.md               # 云数据库权限规则与索引配置指引
├── cloudfunctions/
│   ├── getOpenId/                            # 静默获取用户 openId
│   └── checkExpiredRentals/                  # 每分钟定时检测过期订单 + 订阅提醒（含 openapi 权限与分批查询）
└── miniprogram/
    ├── app.js / app.json / app.wxss          # 启动初始化（Promise 化 ready）、全局 Design Tokens
    ├── config/
    │   └── constants.js                      # 状态枚举、模板 ID、快捷租期、分页大小常量
    ├── utils/
    │   ├── date.js                           # 日期格式化、剩余/超时计算、自然周/月边界
    │   ├── validator.js                      # 表单与手机号校验
    │   └── format.wxs                        # WXML 状态文本、状态样式类名映射
    ├── services/
    │   ├── auth.js                           # waitForOpenId、用户初始化与资料更新
    │   ├── storage.js                        # 统一上传、批量 getTempFileURL、安全删除云文件
    │   ├── car.js                            # 车辆分页/全量查询、新增、编辑、软删除（可选级联校验）
    │   ├── rental.js                         # 租车、续租（含状态恢复）、结算、当前/历史订单聚合查询
    │   ├── log.js                            # 操作日志写入与查询（关联车名/已删车兜底）
    │   └── stats.js                          # 首页与统计页指标汇总（真实 deletedCars、完整自然月天数）
    ├── components/
    │   ├── page-header/                      # 统一顶部导航栏（适配状态栏高度 + 返回按钮 + 操作槽）
    │   ├── status-pill/                      # 统一语义状态胶囊
    │   ├── empty-state/                      # 统一空状态卡片
    │   └── duration-picker/                  # 租车与续租复用的快捷时长 + 自定义年/月/日选择器组件
    ├── custom-tab-bar/                       # Wise 风格底部胶囊高亮 TabBar
    ├── pages/
    │   ├── home/                             # 首页（深炭黑 KPI 卡 + 2×2 核心入口 + 快捷操作）
    │   ├── orders/                           # 订单监控页（onShow 刷新 + 聚合最新续租到期时间 + scrollToOrder）
    │   ├── stats/                            # 统计页（今日/本周/本月 + Wise 配色 Canvas 2D 折线图）
    │   └── profile/                          # 个人中心（fileID 头像 + 昵称编辑 + 历史订单/操作记录入口）
    └── subPackages/
        ├── car/pages/
        │   ├── garage/                       # 我的车库（管理模式 / 业务选车模式 + 数量角标）
        │   ├── car-add/                      # 新增车辆
        │   ├── garage-detail/                # 车辆详情（WXS 状态渲染 + 租车历史）
        │   └── garage-edit/                  # 编辑车辆（真机路径兼容）
        └── order/pages/
            ├── rental/                       # 租赁车辆
            ├── renew/                        # 续租车辆（过期恢复状态 + 格式化日期）
            ├── settle/                       # 结算还车（照片可删 + 空图 [] 修复）
            ├── order-history/                # 历史订单（关键词 + 日期范围 + 分页加载）
            └── operation-log/                # 操作记录（多条件筛选 + 分页加载）
```

---

## 3. 分阶段开发里程碑

### Phase 1：工程底座、依赖与设计系统（预计 1 轮迭代）
- [ ] **清理模板残留**：移除 `pages/index`、`pages/example`、`components/cloudTipModal`、`cloudfunctions/quickstartFunctions` 等 QuickStart 示例文件。
- [ ] **依赖与构建配置**：在 `miniprogram/package.json` 引入 `vant-weapp`（或 `@vant/weapp`），配置 `project.config.json`（`packNpmManually`、基础库 `3.15.0`）、`app.json`（主包 + 双分包 + `custom-tab-bar` + 按需注册 Vant 组件）。
- [ ] **落地 Design System**：按 `DESIGN.md` 编写 `miniprogram/app.wxss` 全局 CSS Variables、基础按钮/卡片/输入框/徽章样式；实现 `custom-tab-bar`、`page-header`、`status-pill`、`empty-state` 基础组件。
- [ ] **核心基础设施**：实现 `config/constants.js`、`utils/date.js`、`utils/validator.js`、`utils/format.wxs`、`services/auth.js`（`app.waitForReady()` Promise 机制，取代首页 `setTimeout` 轮询）、`services/storage.js`、`services/log.js`。
- [ ] **验收标准**：小程序可正常编译启动，静默登录获取 `openId` 并初始化 `user` 记录，4 个空壳 Tab 页可顺畅切换且底部胶囊高亮与状态栏适配无错位。

### Phase 2：车辆管理全链路（预计 1 轮迭代）
- [ ] **实现 `services/car.js`**：支持按 `create_by` 分批拉取全部车辆（突破 20 条上限）、按条件查询、新增、更新、软删除（同步清理云存储图片，并检查是否有进行中订单给出明确风险提示或联动策略）。
- [ ] **新增车辆 (`car-add`)**：完整必填校验、封面+多图（最多 9 张）压缩上传、写入 `car` 与 `operation_log(create)`。
- [ ] **我的车库 (`garage`)**：实现管理模式（4 Tab 筛选 + 各状态计数）与选择模式（首页带 `carStatus=0|1|2` 进入，整卡点击直达业务页）；实现删除二次确认与权限校验。
- [ ] **车辆详情 (`garage-detail`)**：使用 WXS 正确渲染状态胶囊；展示完整档案、照片预览（支持 `wx.previewImage` 放大查看）、该车历史租赁记录。
- [ ] **编辑车辆 (`garage-edit`)**：修复真机临时文件路径判断（`!p.startsWith('cloud://')`），增量上传新图并更新 `updateTime` 与 `operation_log(update)`。
- [ ] **验收标准**：完成增、查、改、删车辆与双模式选车闭环；真机换图正常；操作日志正确记录。

### Phase 3：租赁、续租、结算与云端定时任务（预计 1~2 轮迭代）
- [ ] **抽象 `duration-picker` 组件**：统一租赁与续租页的快捷天数（1/3/7/15/30/自定义）及年/月/日 3 列选择器逻辑。
- [ ] **实现 `services/rental.js`**：封装首单创建、续租单创建、整周期批量结算、进行中订单按车聚合（以最新有效/续租单计算真实到期时间）。
- [ ] **租赁页 (`rental`)**：车辆空闲校验、租车人表单与手机号正则校验、身份证正反面必传、车况照选传（兜底回退车辆档案照）、订阅消息请求、创建首单 + 改车状态为 `1` + 写日志。
- [ ] **续租页 (`renew`)**：格式化展示当前租赁/续租链条、剩余或超时时长提示；提交续租单时，若车辆原为 `status=2`（已到期待结算）**同步恢复 `car.status = 1`** 并处理过期父单状态。
- [ ] **结算页 (`settle`)**：对比展示租出车况照片；结算照片支持增删（最多 6 张），无照片时正确存 `[]`；批量结清该车下所有 `status in [0, 1]` 订单并重置 `car.status = 0`。
- [ ] **云函数实现**：
  - `cloudfunctions/getOpenId`：返回 `openId`；
  - `cloudfunctions/checkExpiredRentals`：补充 `config.json` 中 `permissions.openapi: ["subscribeMessage.send"]` 与 `0 * * * * *` 定时触发器；改为分批拉取突破 100 条限制；处理并发发信与车辆状态流转。
- [ ] **验收标准**：完整跑通“空闲 → 租赁 → 续租 → 定时过期变待结算 → 再次续租恢复租赁中 / 结算归还变空闲”全状态机路径。

### Phase 4：首页工作台、订单监控、统计看板与个人中心（预计 1 轮迭代）
- [ ] **首页 (`home`)**：Wise 反色深炭黑 KPI 卡（在租 / 空闲 / 待结算 / 今日订单）+ 2×2 核心功能入口 + 快捷操作列表（修复 `switchTab` 跳转）。
- [ ] **当前订单页 (`orders`)**：监听 `onShow` 自动刷新；按车聚合最新到期时间；每分钟差量刷新倒计时；实现 `scrollToOrder(id)` 响应订阅消息直达高亮。
- [ ] **历史订单页 (`order-history`)**：支持车名/车牌/租车人关键词搜索 + 起止日期范围校验 + 触底分页加载；续租单完整补全租车人信息。
- [ ] **数据统计页 (`stats`)**：今日 / 本周 / 本月三维度统计（补齐真实 `deletedCars`、完整自然月 28~31 天、今日订单数）；使用 Wise 配色重写 Canvas 2D 平滑折线图与点击气泡提示；展示热门车型 TOP5。
- [ ] **个人中心 (`profile`) & 操作记录 (`operation-log`)**：头像改为存储 `fileID`（展示时换取临时 URL，永不裂图）；昵称编辑；操作日志支持类型/关键词/日期筛选与分页加载。
- [ ] **验收标准**：4 个 Tab 页与 2 个查询页在 >20 条模拟数据下均无截断、无闪烁、无控制台报错。

### Phase 5：安全加固、联调验收与文档收尾（预计 0.5 轮迭代）
- [ ] **云端安全规则**：输出 `docs/CLOUD_SECURITY_RULES.md`，提供 `car` / `rental` / `user` / `operation_log` 的微信云数据库安全规则 JSON 及建议索引（`car(create_by, is_delete, status)`、`rental(create_by, is_delete, status, expireTime)`、`operation_log(operator, createTime)`）。
- [ ] **全量回归测试**：对照 `PRD.md` 与核心测试用例表（42+ 场景 + 新增 P0 回归用例：>20 条分页、过期续租恢复状态、真机编辑换图、无图结算、订阅消息直达）逐项验证。
- [ ] **文案与包体体检**：全仓检索确认无“租聘”错别字、无冗余 `ec-canvas` 等未使用依赖，核查主包与分包体积。

---

## 4. 风险与前置依赖确认（开工前需注意）

1. **云环境 ID 配置**：当前 `main` 模板中 `miniprogram/app.js` 的 `env` 为空字符串，本地联调前需填入实际微信云开发环境 ID，并在微信开发者工具中完成 `npm 构建` 与云函数上传部署。
2. **订阅消息语义确认**：当前模板 ID 为 `Kpp_Cw-mOX28aKmWmvfcE-XCmi8YtkpU6_el84_4Ttc`，消息发送给当前操作商家（提醒商家跟进到期车辆）；如需改为提醒租客，需要租客端扫码授权流程（属于后续扩展需求，当前仍按“提醒商家”语义清晰标注）。
3. **Vant WeApp 版本选择**：旧版使用已停更的 `vant-weapp@0.5.29`，重构时建议升级至官方维护的 `@vant/weapp`（`^1.11.x`），兼容基础库 `3.15.0` 且支持 CSS 变量主题定制。
