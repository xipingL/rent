# YeaRent 电瓶车租赁管理系统 — 产品需求文档（PRD）

> **文档版本**：v1.0（基于代码逆向梳理）  
> **代码基线**：`origin/superpowers` 分支（commit `56baf23`，更新至 2026-05-03）  
> **应用版本**：v1.0.0  
> **整理日期**：2026-12-17  

---

## 1. 产品概述

### 1.1 产品定位
**YeaRent（电瓶车租赁管理系统）** 是一款面向电瓶车租赁门店/个体商家的轻量级 B 端微信小程序。系统基于微信云开发构建，围绕门店日常经营核心闭环——**车辆入库管理 → 租车登记 → 续租延期 → 到期提醒 → 还车结算 → 数据统计与操作追溯**，帮助商家替代纸质台账，实现车辆状态实时掌控与租期自动化管理。

### 1.2 目标用户与使用场景
- **核心用户**：中小型电瓶车租赁商家 / 门店经营者（通过微信静默登录自动创建独立商家空间，各商家数据按 `openId` 相互隔离）。
- **典型场景**：
  1. 新车入库建档，留存车架号、牌照号、电池型号与车辆实拍照片；
  2. 客户到店租车，登记身份信息、拍照留底、设定租期并自动计算归还时间；
  3. 租赁期内实时查看剩余租期，客户申请续租时一键延长租期；
  4. 订单到期由云端定时任务自动变更状态并推送微信订阅消息提醒；
  5. 客户还车时对比租出车况照片、上传还车验车照片并完成结算释放车辆；
  6. 通过统计看板与历史订单/操作日志复盘门店运营情况。

### 1.3 技术架构概览
| 维度 | 实现方案 |
| :--- | :--- |
| 前端框架 | 微信小程序原生框架（基础库 `3.15.0`，启用 `lazyCodeLoading`、自定义 TabBar、主包 + 双分包架构） |
| UI 组件库 | Vant WeApp `v0.5.29`（弹窗、时间选择器、多列滚轮选择器、底部导航栏等） |
| 图表可视化 | 原生 Canvas 2D 自绘贝塞尔平滑折线图与点击气泡提示（注：仓库虽引入 `echarts-for-weixin`/`ec-canvas`，但统计页当前未调用） |
| 后端服务 | 微信云开发（云数据库 + 云存储 + Node.js 云函数 `wx-server-sdk`） |
| 定时任务 | 云函数 `checkExpiredRentals` 配置每分钟定时触发器（`0 * * * * *`） |

---

## 2. 信息架构与页面地图

### 2.1 分包与路由结构

```text
主包 (TabBar 4 页)
├── pages/home/home                         首页（数据概览 + 核心业务入口）
├── pages/orders/orders                     订单（进行中 / 待结算订单监控）
├── pages/stats/stats                       统计（今日 / 本周 / 本月运营看板）
└── pages/profile/profile                   我的（个人资料 + 历史订单 + 操作记录）

车辆分包 (subPackages/car)
├── pages/garage/garage                     我的车库（普通管理模式 / 业务选车模式）
├── pages/car-add/car-add                   新增车辆
├── pages/garage-detail/garage-detail       车辆详情（含该车历史租聘记录）
└── pages/garage-edit/garage-edit           编辑车辆

订单分包 (subPackages/order)
├── pages/rental/rental                     租聘车辆（新建首单）
├── pages/renew/renew                       续租车辆（新建续租单）
├── pages/settle/settle                     结算还车
├── pages/order-history/order-history       历史订单查询
└── pages/operation-log/operation-log       操作审计日志
```

### 2.2 核心业务导航流

```mermaid
flowchart LR
    Home["首页"] -->|"我的车库"| GarageNormal["车库（管理模式）"]
    Home -->|"租聘 (carStatus=0)"| GarageSelect0["车库（选空闲车）"] --> Rental["租聘页面"]
    Home -->|"续租 (carStatus=1)"| GarageSelect1["车库（选租聘中车）"] --> Renew["续租页面"]
    Home -->|"结算 (carStatus=2)"| GarageSelect2["车库（选待结算车）"] --> Settle["结算页面"]
    Home -->|"添加车辆"| CarAdd["新增车辆"]
    Home -->|"历史订单"| OrderHistory["历史订单"]
    Home -->|"数据统计"| Stats["统计页 (Tab)"]

    GarageNormal -->|"点击卡片"| CarDetail["车辆详情"] -->|"编辑"| CarEdit["编辑车辆"]
    GarageNormal -->|"卡片按钮: 租聘/续租/结算/编辑"| Rental
    Orders["订单页 (Tab)"] -->|"续租"| Renew
    Orders -->|"结算"| Settle
    Profile["我的 (Tab)"] --> OrderHistory
    Profile --> OpLog["操作记录"]
```

---

## 3. 核心业务规则与状态机

### 3.1 车辆状态流转（`car.status`）

| 状态码 | 状态名称 | 含义 | 可执行业务操作 |
| :---: | :--- | :--- | :--- |
| `0` | 空闲 | 车辆在库可出租 | 租聘、编辑、删除 |
| `1` | 租聘中 | 车辆已租出且在租期内 | 续租、结算（提前还车）、编辑、删除 |
| `2` | 待结算 | 租期已到期，等待还车结算 | 续租、结算、编辑、删除 |

```mermaid
stateDiagram-v2
    [*] --> 空闲_0: 新增车辆入库
    空闲_0 --> 租聘中_1: 商家办理租车 (rental)
    租聘中_1 --> 待结算_2: 云函数检测订单全部到期 (checkExpiredRentals)
    租聘中_1 --> 空闲_0: 商家提前办理结算 (settle)
    待结算_2 --> 空闲_0: 商家办理还车结算 (settle)
    待结算_2 --> 租聘中_1: 续租后应恢复为租聘中（当前代码待修复）
```

### 3.2 订单状态与类型（`rental.status` & `rental.type`）

- **订单类型（`type`）**：
  - `0`：首次租聘单（包含完整租车人信息、身份证照片、租出车辆照片及订阅 `renterOpenId`）。
  - `1`：续租单（通过 `parentRentalId` 串联上一笔订单，起租时间顺延自上一笔订单的 `expireTime`，不重复存储租车人姓名与手机号）。
- **订单状态（`status`）**：
  - `0`（租聘中）→ 到达 `expireTime` 后由定时任务 `checkExpiredRentals` 置为 `1`（待结算）；
  - `0` 或 `1` → 商家完成结算后，该车辆下所有未结算订单（含首单及关联续租单）统一置为 `2`（已结算），写入 `settleTime`、`settlePhotos`、`remark`。

### 3.3 账号与数据隔离规则
- **静默登录**：小程序 `App.onLaunch` 自动调用云函数 `getOpenId` 获取微信 `OPENID`，存入 `globalData.openId`。
- **自动建档**：获取 `openId` 后查询 `user` 集合；若不存在则自动写入默认商家记录（`name: "商家用户"`, `avatar: ""`）。
- **数据隔离**：
  - 车辆（`car`）和订单（`rental`）写入时记录 `create_by = openId`，查询时强制按 `create_by` 和 `is_delete: false` 过滤；
  - 车辆详情、编辑、删除及租车/续租/结算页加载时校验 `vehicle.create_by === openId`，非本人车辆拦截并返回上一页；
  - 操作日志（`operation_log`）写入 `operator = openId`，查询时仅返回本人日志。

---

## 4. 功能模块详细需求

### 4.1 首页（`pages/home/home`）
- **定位**：商家工作台，展示实时核心指标与高频业务快捷入口。
- **页面元素与逻辑**：
  1. **加载等待**：`onShow` 时检查 `globalData.openId`，未就绪则每 500ms 轮询等待；就绪后拉取统计数据。
  2. **顶部品牌与数据概览卡**：
     - 标题 `YeaRent` / 副标题 `商家电瓶车租聘管理平台`；
     - 3 项实时统计指标：
       - **在租车辆**：当前商家未删除且 `status === 1` 的车辆数；
       - **空闲车辆**：当前商家未删除且 `status === 0` 的车辆数；
       - **今日订单**：当前商家未删除且 `createTime >= 今日 00:00:00` 的订单总数（含首次租聘与续租）。
  3. **核心功能区**：
     - **我的车库**：跳转车库普通管理模式；
     - **租聘**：跳转车库选择模式（`carStatus=0`，仅筛空闲车）；
     - **续租**：跳转车库选择模式（`carStatus=1`，仅筛租聘中车）；
     - **结算**：跳转车库选择模式（`carStatus=2`，仅筛待结算车）。
  4. **快捷操作列表**：
     - **添加车辆** → `subPackages/car/pages/car-add/car-add`；
     - **历史订单** → `subPackages/order/pages/order-history/order-history`；
     - **数据统计** → `wx.switchTab` 至 `pages/stats/stats`。

---

### 4.2 车辆管理模块（`subPackages/car`）

#### 4.2.1 我的车库（`garage`）
- **双模式交互**：
  - **普通管理模式**（无 `carStatus` 参数）：
    - 顶部标题“我的车库”，右侧 `+` 按钮跳转新增车辆；
    - 提供 4 个筛选 Tab：`全部` / `空闲` / `租聘中` / `待结算`；
    - 车辆卡片展示封面图（自动换取云存储临时链接）、状态角标、车款名、品牌、车架号、颜色、牌照号、电池型号、备注；
    - 点击卡片进入车辆详情；底部操作栏按状态动态展示：
      - 空闲（`0`）：`租聘`、`编辑`、`删除`；
      - 租聘中（`1`）/ 待结算（`2`）：`续租`、`结算`、`编辑`、`删除`。
  - **业务选车模式**（带 `carStatus=0|1|2` 参数）：
    - 导航栏标题分别设为“租聘”/“续租”/“结算”，页头标题显示“选择车辆”；
    - 隐藏筛选 Tab 和卡片操作按钮，顶部展示引导提示（如“点击卡片选择要租聘的车辆”）；
    - 自动仅过滤对应状态车辆，点击整张卡片直接携带 `id` 跳转对应操作页（`rental` / `renew` / `settle`）。
- **空状态处理**：数据加载完成后列表为空时展示空状态插图（`全部` 用 `empty-car.png`，其余筛选项用 `empty-car-notfont.png`）。
- **删除逻辑**：二次确认弹窗 → 校验归属权限 → 删除云存储中的封面及车辆照片 → 数据库软删除（`is_delete: true`）→ 写入 `operation_log(action: 'delete')` → 立即刷新本地列表。

#### 4.2.2 新增车辆（`car-add`）
- **表单字段与校验规则**：
  | 字段 | 控件 | 是否必填 | 校验/限制 |
  | :--- | :--- | :---: | :--- |
  | 封面图片（`image`） | 相册/拍照单选 | 必填 | 压缩上传，路径 `vehicle-covers/{ts}-{rand}.jpg` |
  | 车款名（`name`） | 文本输入 | 必填 | 非空校验 |
  | 品牌（`brand`） | 文本输入 | 必填 | 非空校验 |
  | 车架号（`frameNo`） | 文本输入 | 必填 | 非空校验（不校验唯一性） |
  | 牌照号（`plateNo`） | 文本输入 | 必填 | 非空校验（不校验唯一性） |
  | 颜色（`color`） | 文本输入 | 必填 | 非空校验 |
  | 电池型号（`battery`） | 文本输入 | 必填 | 非空校验 |
  | 备注（`note`） | 文本输入 | 选填 | 默认为空字符串 |
  | 车辆照片（`photos`） | 相册/拍照多选 | 必填 | 至少 1 张，单次最多选 9 张，支持删除，路径 `vehicle-photos/...` |
- **提交流程**：表单校验 → 先传封面图 → 批量上传车辆照片 → 写入 `car`（`status: 0, is_delete: false, create_by: openId`）→ 写入 `operation_log(action: 'create')` → 提示成功 1.5s 后 `redirectTo` 至车库。

#### 4.2.3 车辆详情（`garage-detail`）
- **权限拦截**：仅车辆创建者可查看，否则提示“无权查看此车辆”并返回。
- **展示内容**：
  - 顶部编辑（✏️）与删除（🗑️）按钮；
  - 车辆封面与状态角标；
  - 基础信息网格（车款名、品牌、车架号、牌照号、颜色、电池型号、备注）；
  - 车辆照片网格（换取云存储临时链接）；
  - **租聘记录列表**：按 `createTime` 倒序展示该车所有历史与进行中订单（租车人姓名、手机号、起租时间、到期时间或已结算时的结算时间、租期天数）。

#### 4.2.4 编辑车辆（`garage-edit`）
- **权限与加载**：携带 `id` 进入，校验 `create_by === openId`；回填车辆基本信息、封面与照片（最多 9 张）。
- **必填校验**：编辑模式下仅强制校验车款名（`name`）与牌照号（`plateNo`）非空。
- **增量图片上传**：保留已有 `cloud://` 文件 ID，仅上传新选择的临时文件；更新 `car` 记录与 `updateTime`，写入 `operation_log(action: 'update')`，1.5s 后返回上一页。

---

### 4.3 租赁、续租与结算模块（`subPackages/order`）

#### 4.3.1 租聘车辆（`rental`）
- **前置校验**：校验车辆存在、归属当前商家、且 `car.status === 0`（空闲），否则弹窗提示并返回。
- **表单内容与规则**：
  1. **车辆摘要卡片**：展示车款名、牌照号、颜色、电池型号、“空闲车辆”标签。
  2. **租车人信息**：
     - 姓名（必填，去首尾空格）；
     - 手机号（必填，输入时自动过滤非数字并截断 11 位，提交时正则校验 `/^1[3-9]\d{9}$/`）；
     - 身份证正面、反面照片（均必填，支持拍照/相册，压缩上传）。
  3. **车辆照片**：选填，最多 9 张；页面明确提示“若未上传，系统将使用车辆档案中的默认图片作为订单中的车辆照片”。
  4. **租聘时间信息**：
     - **起租时间**：默认当前时间，使用 `van-datetime-picker` 选择，可选最小时间为 7 天前；
     - **租聘时长**：默认 7 天；支持快捷选项 `1天 / 3天 / 7天 / 15天 / 30天 / 自定义`；
     - **自定义时长**：3 列滚轮选择器（`0~10年`、`0~12月`、`0~31天`），换算公式：`总天数 = 年×365 + 月×30 + 天`；
     - **预计归还时间（`expireTime`）**：根据 `startTime + duration × 86400000ms` 自动实时计算并展示。
- **提交流程**：
  1. 校验表单；
  2. 调用 `wx.requestSubscribeMessage` 请求到期通知订阅授权（模板 ID：`Kpp_Cw-mOX28aKmWmvfcE-XCmi8YtkpU6_el84_4Ttc`），无论用户同意或拒绝均进入保存流程；
  3. 并发上传身份证正反面及车辆照片至 `rental/` 目录；
  4. 新增 `rental` 文档（`type: 0, status: 0, is_delete: false, create_by: openId`）；
  5. 并行更新 `car.status = 1` 与写入 `operation_log(action: 'rent', remark: "{姓名}，{起租日}至{到期日}")`；
  6. 完成后 `redirectTo` 至车库页。

#### 4.3.2 续租车辆（`renew`）
- **前置加载**：校验车辆归属；查询该车辆下所有 `status in [0, 1]` 且未删除的订单（按 `createTime` 升序），自动将首次租聘单（`type=0`）的租车人姓名/手机号补全到所有续租单展示对象中。
- **核心展示**：
  - 车辆摘要卡片；
  - **剩余/超时时间提醒条**：基于最新一条订单的 `expireTime` 与当前时间对比，未过期显示“剩余可使用：剩余 X天 X小时”，已过期显示“已超时：已过期 X天 X小时”（已过期仍允许续租）；
  - **当前租聘信息列表**：列出本次周期内所有首次租聘与历史续租记录（类型、天数、起租/到期时间、租车人）。
- **续租设置**：
  - 快捷时长：`1天 / 3天 / 7天 / 15天 / 30天 / 自定义`（默认 1 天），自定义同样支持年/月/日 3 列选择；
  - 新到期时间：在最新一条订单 `expireTime` 基础上顺延 `actualDuration` 天。
- **提交流程**：校验存在有效订单且续租天数 > 0 → 新增 `rental` 记录（`type: 1, status: 0, parentRentalId: latestRental._id, startTime: latestRental.expireTime, expireTime: 新到期时间`）→ 写入 `operation_log(action: 'renew')` → `redirectTo` 至车库。

#### 4.3.3 结算还车（`settle`）
- **前置加载**：校验车辆归属；查询该车所有 `status in [0, 1]` 的未删除订单（按 `createTime` 升序），拉取首次租聘时留存的 `vehiclePhotos` 临时链接。
- **页面内容**：
  - 车辆摘要卡片 + 租车人信息；
  - 本次租赁周期内全部首次租聘及续租记录明细；
  - **租聘时车辆照片**（供还车查验车况对比）；
  - **结算照片**（选填，最多上传 6 张，存储至 `settle/` 目录）；
  - **结算备注**（选填多行文本，记录车况、扣款或归还说明）。
- **提交流程**：上传结算照片 → 批量将该车辆下所有未结算 `rental` 记录更新为 `status: 2` 并写入 `settleTime`、`settlePhotos`、`remark` → 将 `car.status` 重置为 `0`（空闲）→ 写入 `operation_log(action: 'settle')` → `redirectTo` 至车库。

---

### 4.4 订单管理模块

#### 4.4.1 当前订单页（`pages/orders/orders`，Tab 2）
- **查询范围**：查询当前商家 `type === 0`（首次租聘单）、`status !== 2`、`is_delete === false` 的订单，按 `expireTime` 升序排列（最紧急/最先到期的排在前面），并关联车辆封面图、车名、牌照号。
- **分组展示**：
  - **待结算组（`status === 1`）**：红色/橙色警示角标 + 数量徽标，展示“已超时 X天X小时X分钟”，提供`结算`按钮；
  - **租聘中组（`status === 0`）**：绿色状态角标 + 数量徽标，展示“剩余时间 X天X小时X分钟”，提供`续租`与`结算`按钮；
  - 两组均无数据时展示“暂无进行中的订单”。
- **实时倒计时**：启动 60 秒间隔定时器（`setInterval(..., 60000)`），仅对文本发生变化的订单做差量 `setData` 更新，页面卸载时销毁定时器。
- **订阅消息落地**：支持接收 URL 参数 `options.id` 作为高亮目标订单（注：当前 `scrollToOrder` 方法尚未实现，详见第 7 节）。

#### 4.4.2 历史订单页（`subPackages/order/pages/order-history`）
- **查询范围**：查询当前商家全部未删除的 `rental` 记录（包含租聘中/待结算/已结算、首单与续租单），按 `startTime` 倒序排列。
- **搜索与筛选**：
  - **关键词搜索**（点击“搜索”按钮触发，服务端数据库查询）：不区分大小写正则模糊匹配 **车辆名称**、**牌照号** 或 **租车人姓名**；
  - **起止日期筛选**（选择即触发）：按订单 `startTime` 过滤（起始日 `00:00:00` 至截止日 `23:59:59.999`），内置非法区间校验（起始时间不能晚于截止时间）。
- **卡片信息**：车辆缩略图、车款名、牌照号、订单状态标签（租聘中/待结算/已结算）、实际租期天数（已结算按 `settleTime - startTime` 向上取整，未结算按 `expireTime - startTime` 向上取整）、起租日期、到期/结算日期、租车人姓名与手机号（续租单自动回溯父订单补齐）。

---

### 4.5 数据统计模块（`pages/stats/stats`，Tab 3）

提供 **今日 / 本周 / 本月** 三个时间维度 Tab：

| Tab 维度 | 展示模块与统计口径 |
| :--- | :--- |
| **今日** | 1. **车辆状态分布**：当前在库车辆中 `租聘中(1)` / `空闲(0)` / `待结算(2)` 数量；<br>2. **今日概况**：今日新增车辆数（`car.createTime >= 今日0点`）、车辆总数。 |
| **本周** | 1. **本周累计订单**：本周一 00:00 至今创建的全部未删除订单数；<br>2. **近 7 天订单趋势图**：Canvas 2D 绘制周一~周日平滑面积折线图，点击数据点（命中半径 40px）弹出气泡显示“周X · N单”；<br>3. **本周概况**：本周新增车辆数。 |
| **本月** | 1. **本月累计订单**：本月 1 日 00:00 至今创建的全部未删除订单数；<br>2. **近 30 天订单趋势图**：Canvas 2D 绘制 1日~30日平滑面积折线图（X 轴每 5 天标注），支持点击数据点弹出气泡；<br>3. **本月概况**：本月新增车辆数；<br>4. **热门车型 TOP5**：按本月订单中 `carId` 出现频次降序统计前 5 辆车及其出租次数。 |

---

### 4.6 个人中心与操作日志模块

#### 4.6.1 个人中心（`pages/profile/profile`，Tab 4）
- **商家资料**：
  - 头像展示与更换（点击头像选图/拍照 → 上传云存储 `user-avatar/{openId}-{ts}.jpg` → 更新 `user.avatar`）；
  - 商家名称展示与修改（点击 ✏️ 弹出可编辑 `wx.showModal` → 更新 `user.name`）。
- **功能菜单**：
  - **历史订单** → 跳转 `order-history`；
  - **操作记录** → 跳转 `operation-log`。
- **底部版本信息**：`电瓶车租赁管理系统 v1.0.0`。

#### 4.6.2 操作记录（`subPackages/order/pages/operation-log`）
- **记录覆盖范围**：覆盖 6 类核心写操作——`create`（创建车辆）、`update`（编辑车辆）、`delete`（删除车辆）、`rent`（租车）、`renew`（续租）、`settle`（结算）。
- **友好文案组装**：加载日志后批量关联 `car` 集合（含已软删除记录），自动拼装可读业务描述：
  - 示例：`张三 租 雅迪DT3[A88888]，2026-04-01至2026-04-08`、`张三 续租 雅迪DT3[A88888]，续租7天`、`张三 归还 雅迪DT3[A88888]`；
  - 若车辆已软删除，自动降级显示 `创建车辆（车辆已删除）` 等提示。
- **筛选能力**（前端内存组合过滤）：
  - 操作类型下拉选择（全部 / 6 种类型）；
  - 备注关键词模糊搜索；
  - 起始/截止日期范围选择（含日期合法性校验）。

---

### 4.7 云端后台服务（Cloud Functions）

| 云函数名 | 触发方式 | 核心职责 |
| :--- | :--- | :--- |
| `getOpenId` | 小程序启动调用 | 通过 `cloud.getWXContext()` 返回当前用户 `openId` |
| `checkExpiredRentals` | 定时触发（`0 * * * * *`，每分钟） | 1. 查询所有 `status=0, is_delete=false` 的订单；<br>2. 筛选 `expireTime < Date.now()` 的过期订单；<br>3. 批量查询对应车牌号，并发向 `rental.renterOpenId` 发送订阅消息提醒（携带车牌号、起租时间、到期时间，点击跳转 `pages/orders/orders?id={rentalId}`）；<br>4. 批量将过期订单 `status` 更新为 `1`（待结算）；<br>5. 检查涉及车辆是否仍有 `status=0` 订单，若无则将 `car.status` 更新为 `2`（待结算）。 |

---

## 5. 数据模型设计

### 5.1 `car`（车辆集合）
| 字段名 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `_id` | string | 系统生成 | 车辆唯一 ID |
| `name` | string | 是 | 车款名称（如“雅迪DT3”） |
| `brand` | string | 是 | 品牌（如“雅迪”） |
| `frameNo` | string | 是 | 车架号 |
| `plateNo` | string | 是 | 牌照号（如“A88888”） |
| `color` | string | 是 | 车辆颜色 |
| `battery` | string | 是 | 电池型号 |
| `note` | string | 否 | 备注信息 |
| `image` | string | 是 | 封面图片云存储 `fileID` |
| `photos` | string[] | 是 | 车辆照片云存储 `fileID` 数组 |
| `status` | number | 是 | `0`=空闲，`1`=租聘中，`2`=待结算 |
| `is_delete` | boolean | 是 | 软删除标记（`false`=有效，`true`=已删除） |
| `create_by` | string | 是 | 所属商家 `openId` |
| `createTime` | Date | 是 | 创建时间（服务端时间） |
| `updateTime` | Date | 否 | 最近更新时间（编辑时写入） |

### 5.2 `rental`（租聘订单集合）
| 字段名 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `_id` | string | 系统生成 | 订单唯一 ID |
| `carId` | string | 是 | 关联 `car._id` |
| `type` | number | 是 | `0`=首次租聘，`1`=续租 |
| `parentRentalId` | string | 续租必填 | 续租关联的上一笔 `rental._id` |
| `renterName` | string | 首单必填 | 租车人姓名 |
| `renterPhone` | string | 首单必填 | 租车人 11 位手机号 |
| `renterOpenId` | string | 否 | 订阅消息接收者 OpenID（当前写入操作商家 `openId`） |
| `idCardFront` | string | 首单必填 | 身份证正面云存储 `fileID` |
| `idCardBack` | string | 首单必填 | 身份证反面云存储 `fileID` |
| `vehiclePhotos` | string[] | 首单写入 | 租出时车辆照片 `fileID` 数组（未传时回退为 `car.photos`） |
| `startTime` | Date | 是 | 起租时间 |
| `duration` | number | 是 | 租聘时长（天） |
| `expireTime` | Date | 是 | 预计到期时间 |
| `status` | number | 是 | `0`=租聘中，`1`=待结算，`2`=已结算 |
| `settleTime` | Date | 结算写入 | 结算时间（服务端时间） |
| `settlePhotos` | string[] | 结算写入 | 结算还车照片 `fileID` 数组 |
| `remark` | string | 结算写入 | 结算备注 |
| `is_delete` | boolean | 是 | 软删除标记 |
| `create_by` | string | 是 | 操作商家 `openId` |
| `createTime` | Date | 是 | 创建时间 |

### 5.3 `user`（用户集合）
| 字段名 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `_id` | string | 系统生成 | 用户记录 ID |
| `openId` | string | 是 | 微信 `openId` |
| `name` | string | 是 | 商家名称（默认 `"商家用户"`） |
| `avatar` | string | 否 | 头像地址（默认 `""`） |
| `createTime` | Date | 是 | 注册时间 |
| `updateTime` | Date | 否 | 更新时间 |

### 5.4 `operation_log`（操作日志集合）
| 字段名 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `_id` | string | 系统生成 | 日志 ID |
| `operator` | string | 是 | 操作人 `openId` |
| `action` | string | 是 | `create` / `update` / `delete` / `rent` / `renew` / `settle` |
| `collection` | string | 是 | 目标集合：`car` / `rental` |
| `record_id` | string | 是 | 目标记录 `_id` |
| `car_id` | string | 是 | 关联车辆 `_id` |
| `remark` | string | 否 | 原始业务备注（供日志页格式化解析） |
| `createTime` | Date | 是 | 操作时间 |

### 5.5 云存储目录规划
| 路径前缀 | 用途 |
| :--- | :--- |
| `vehicle-covers/` | 车辆封面图 |
| `vehicle-photos/` | 车辆档案照片及编辑上传照片 |
| `rental/` | 租车身份证正反面照片、租出车辆照片 |
| `settle/` | 还车结算照片 |
| `user-avatar/` | 商家用户头像 |

---

## 6. 非功能性需求

- **视觉规范**：品牌主色 `#00D4AA`（青绿色），页面背景 `#F8F9FA`，卡片圆角与阴影风格统一；车辆状态色区分明确（空闲/租聘中/待结算）。
- **包体积优化**：启用 `lazyCodeLoading: "requiredComponents"`，按业务域拆分车辆与订单双分包，降低首次冷启动体积。
- **交互体验**：关键写操作均配备 Loading 态防误触；列表/详情图片自动批量调用 `wx.cloud.getTempFileURL` 换取链接；订单页倒计时采用差量比对避免无意义重渲染。

---

## 7. 现状代码审计发现（已知缺陷与技术债）

基于 `origin/superpowers` 源码逐文件核查，以下问题建议在下一迭代优先修复：

### 7.1 P0 — 阻断/数据正确性问题
1. **云数据库 20 条/100 条查询上限截断**：客户端 `.get()` 默认最多返回 20 条记录、云函数默认 100 条。目前车库、首页统计、订单页、历史订单、操作日志、统计页及 `checkExpiredRentals` 均未做分页或分批拉取，一旦商家车辆或订单超过 20 条（全量进行中订单超过 100 条）将出现漏查、漏统计、漏发过期提醒。
2. **已过期车辆续租后状态不一致**：车辆因到期变为 `car.status = 2`（待结算）后，商家为其办理续租时，`renew.js` 仅新增一条 `rental(status=0)`，**未将 `car.status` 改回 `1`**，导致车辆仍停留在“待结算”状态；同时 `orders.js` 只查询 `type=0` 的首次订单，续租后订单页展示的仍是首单已过期的 `expireTime`，而非最新续租到期时间。
3. **缺少云端数据库安全规则**：数据隔离完全依赖前端 `where({ create_by: openId })` 与客户端判断，存在抓包篡改越权读写风险；此外 `garage-edit.js` 的新增模式分支未写入 `create_by`。
4. **真机编辑图片无法上传**：`garage-edit.js` 仅通过 `startsWith('http://tmp/')` 识别新选图片，真机（尤其 iOS）临时路径常以 `wxfile://` 开头，会导致编辑换图时跳过上传直接把临时路径写入数据库。

### 7.2 P1 — 功能与交互缺陷
5. **车辆详情页状态标签不显示**：`garage-detail.wxml` 直接调用 `{{getStatusText(vehicle.status)}}`，WXML 不支持直接调用 Page JS 方法（需改用 WXS 或在 `setData` 时计算 `statusText`）。
6. **订单页未在 `onShow` 刷新 & `scrollToOrder` 未定义**：`orders.js` 仅在 `onLoad` 加载数据，从续租/结算返回或切换 Tab 时列表不会刷新；点击订阅消息跳转时调用 `this.scrollToOrder(...)` 但该方法未实现，会触发运行时异常。
7. **订阅消息配置与接收人语义**：`checkExpiredRentals/config.json` 未声明 `permissions.openapi: ["subscribeMessage.send"]`（云函数调用订阅消息可能报权限错误）；另 `rental.js` 将 `renterOpenId` 写入当前操作商家的 `openId`，提醒实际发给商家而非租客（若产品意图为“提醒商家”，建议字段与文案明确为商家提醒）。
8. **结算页两处实现瑕疵**：
   - 未上传结算照片时，`settle.js` 使用 `[Promise.resolve([])]` 导致写入数据库的 `settlePhotos` 为 `[[]]` 而非 `[]`；
   - `settle.wxml` 的结算照片网格缺少删除按钮（JS 已实现 `deleteSettlePhoto` 但模板未绑定）。
9. **续租页日期未格式化**：`renew.wxml` 直接渲染 `item.startTime` / `item.expireTime` 原始对象，在真机/开发者工具中可能显示异常，需格式化为 `YYYY-MM-DD HH:mm`。
10. **删除车辆与弹窗提示不一致**：`garage.js` 删除弹窗提示“相关订单也将被删除！”，实际仅软删 `car` 表，未同步处理关联 `rental`；`garage-detail.js` 删除车辆未清理云存储图片。
11. **商家头像存储临时链接会过期**：`profile.js` 将 `getTempFileURL` 返回的限时链接直接存入 `user.avatar`，过期后头像裂图（应存云存储 `fileID`）。

### 7.3 P2 — 体验与代码清理
12. **统计页口径补全**：`deletedCars` 写死为 `0`；本月趋势图固定截取前 30 天（31 号订单未展示）；`todayOrdersRes` 查询后未写入 `todayStats`；未使用的 `ec-canvas` / `echarts.js` 可清理以减小分包体积。
13. **无效跳转代码**：`home.js` 中 `goToOrders()` 对 TabBar 页面调用了 `wx.navigateTo`（应为 `wx.switchTab`）。
14. **文案规范**：多处页面文案将“租赁”写作“租聘”，建议全局统一修正为“租赁”。

---

## 8. 后续产品演进规划（Roadmap）

结合代码仓库 TODO 与业务完整度，建议分阶段推进：

| 阶段 | 核心规划项 |
| :--- | :--- |
| **V1.1 稳定性与安全加固** | 修复第 7 节全部 P0/P1 缺陷；为车库/订单/日志接入分页加载与云函数聚合统计；配置云数据库安全规则（`_openid` 权限控制）或将核心写操作收敛至云函数；统一“租赁”文案。 |
| **V1.2 财务与计费闭环** | 新增租金定价体系（日租/周租/月租单价）、押金管理（收取/扣款/退还）；支持逾期费用自动计算规则；结算页生成费用明细清单。 |
| **V1.3 经营赋能与扩展** | 商家经营报表导出（Excel/CSV）；用户反馈模块（提交反馈、回复与邮件通知）；车辆维修/保养/换电记录管理；支持多店员协同与角色权限划分。 |
