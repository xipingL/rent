# YeaRent 二手电动车合规管理与租赁系统 — 产品需求文档（PRD v2.0）

> **文档版本**：v2.0（`orca` 分支需求对齐确认版）  
> **适用端**：微信小程序（微信云开发）  
> **商业边界**：纯门店管理与合规登记工具，**不包含租金、押金、支付方式及任何资金交易功能**  
> **更新日期**：2026-12-17  

---

## 1. 产品概述

### 1.1 产品定位
**YeaRent** 是一款面向二手电动车经营门店的 **回收 · 租赁 · 销售 · 全链路溯源一体化小程序**。  
系统在原有电瓶车租赁管理（车库、租车、续租、结算、到期提醒、统计、审计日志）的基础上，全面融入 **门店实名资质认证与超管审批**、**二手车回收建档（原车主与合法来源凭证）**、**二手车销售登记（新车主与转让协议）** 及 **全链路五维综合查询**，打通“门店资质 → 车辆回收/入库 → 出租/续租/还车 → 售出归档”完整数据链。

### 1.2 角色与权限模型

| 角色 | 身份识别方式 | 核心权限范围 | 数据隔离规则 |
| :--- | :--- | :--- | :--- |
| **未认证门店** | 微信静默登录（`openId`） | 仅可见**单一门店认证提交/审核状态窗口**，禁止访问任何业务功能页 | 仅读写本人提交的 `store` 认证记录 |
| **已认证门店（商家）** | `store.status === 'approved'` | 使用全部门店业务：首页、车库、回收/入库、租赁/续租/结算、二手车销售、五维查询、订单监控、数据统计、操作日志、门店资料查看 | 全表按 `storeId` 严格隔离（单人单店默认 `storeId = store._id`，数据结构预留多店员扩展能力） |
| **超级管理员** | 预设管理员 `openId`（`user.role === 'admin'`） | 接收新门店认证订阅通知；审核门店资质（通过 / 驳回并填原因）；管理已认证门店的**启用 / 停用**状态 | **仅管理门店认证与启停状态，不查看各门店具体车辆、车主、租客、出售业务明细** |

---

## 2. 信息架构与核心业务闭环

### 2.1 全链路数据关联模型

```mermaid
flowchart LR
    Store["门店认证与基础信息<br/>(store)"] --> Car["车辆档案<br/>(car · 回收/自有入库)"]
    Car -->|"sourceType=acquisition"| Origin["原车主与合规协议<br/>(登记人/身份证/转让协议/承诺书)"]
    Car -->|"status: 0→1→2→0"| Rental["租赁 / 续租 / 结算链<br/>(rental · 租客/人车合影/还车照)"]
    Car -->|"status: 0→4 (终态)"| Sale["二手车销售记录<br/>(sale · 新车主/使用区域/转让协议)"]
    Car -.-> Query["五维综合查询中心<br/>(车辆/原车主/新车主/出租/出售)"]
    Rental -.-> Query
    Sale -.-> Query
    Car -.-> Log["操作审计日志<br/>(operation_log)"]
    Rental -.-> Log
    Sale -.-> Log
```

### 2.2 小程序入口与门禁分流规则

```mermaid
flowchart TD
    Launch["启动小程序 · getOpenId 静默登录"] --> RoleCheck{"是否超级管理员?"}
    RoleCheck -->|"是"| AdminHome["超管工作台<br/>(待审核门店 / 已认证门店启停)"]
    RoleCheck -->|"否"| StoreCheck{"查询当前 openId 门店认证状态"}
    StoreCheck -->|"未提交 / 审核中 / 已驳回 / 已停用"| AuthGate["门店认证单窗口<br/>(填报/查看进度/修改重提)"]
    StoreCheck -->|"approved (已通过且启用)"| MerchantApp["门店业务主界面 (TabBar)"]
```

### 2.3 页面结构规划（门店端 + 超管端）

```text
主包
├── pages/auth-gate/auth-gate               门店认证单窗口（未认证/审核中/已驳回/已停用唯一入口）
├── pages/home/home                         首页（核心 KPI + 回收/租赁/续租/结算/销售/查询快捷入口）
├── pages/orders/orders                     订单（进行中 / 待结算租赁倒计时监控）
├── pages/stats/stats                       统计（今日 / 本周 / 本月运营看板）
└── pages/profile/profile                   我的（门店资质/基础信息、头像昵称、查询入口、操作记录）

车辆分包 (subPackages/car)
├── pages/garage/garage                     我的车库（管理模式 / 业务选车模式）
├── pages/car-add/car-add                   车辆入库（Tab 切换：二手车回收建档 / 门店自有车入库）
├── pages/garage-detail/garage-detail       车辆详情（档案 + 前世今生时间轴：来源/租赁历史/售出记录）
└── pages/garage-edit/garage-edit           编辑车辆信息

业务分包 (subPackages/business)
├── pages/rental/rental                     门店二手电动车租赁（新签）
├── pages/renew/renew                       续租车辆
├── pages/settle/settle                     还车结算
├── pages/sale/sale                         门店二手车销售录入（新增）
├── pages/query-center/query-center         五维综合查询中心（车辆/原车主/新车主/出租/出售）
└── pages/operation-log/operation-log       操作审计日志

管理分包 (subPackages/admin)
├── pages/admin-home/admin-home             超管工作台（待审核 / 已通过 / 已驳回 / 已停用门店列表）
└── pages/admin-review/admin-review         门店认证资料审核详情页（通过 / 驳回 / 启停）
```

---

## 3. 核心状态机设计

### 3.1 门店认证状态（`store.status`）

| 状态值 | 含义 | 前端表现 |
| :--- | :--- | :--- |
| `unsubmitted` | 未提交认证 | 展示门店认证+基础信息填报表单 |
| `pending` | 审核中 | 展示“认证审核中”状态页与已填资料摘要，不可修改，等待超管审批 |
| `approved` | 已通过（正常经营） | 放行进入门店业务主界面（TabBar） |
| `rejected` | 已驳回 | 展示驳回原因，预填历史资料，允许修改后重新提交 |
| `disabled` | 已停用 | 拦截业务访问，提示“门店已被管理员停用，请联系管理员” |

### 3.2 车辆状态机（`car.status`）

| 状态码 | 状态名称 | 允许操作 | 禁止操作 |
| :---: | :--- | :--- | :--- |
| `0` | 空闲在库 | 租赁、出售、标记维修、编辑、删除 | 续租、结算 |
| `1` | 租赁中 | 续租、提前结算、编辑基础信息 | 再次租赁、出售、标记维修、**删除** |
| `2` | 待结算 | 续租（恢复为 `1`）、结算（恢复为 `0`）、编辑基础信息 | 再次租赁、出售、标记维修、**删除** |
| `3` | 维修/停用 | 恢复为空闲（`0`）、编辑、删除 | 租赁、出售、续租、结算 |
| `4` | 已售出（终态） | 仅查看详情与五维查询溯源 | 租赁、续租、结算、再次出售、维修、编辑、**删除** |

```mermaid
stateDiagram-v2
    [*] --> 空闲_0: 二手车回收建档 / 自有车入库
    空闲_0 --> 租赁中_1: 办理租赁 (rental)
    空闲_0 --> 维修中_3: 商家标记维修/停用
    维修中_3 --> 空闲_0: 维修完成恢复在库
    空闲_0 --> 已售出_4: 办理二手车销售 (sale)
    租赁中_1 --> 待结算_2: 云函数检测到无有效租单到期
    租赁中_1 --> 空闲_0: 商家提前还车结算 (settle)
    待结算_2 --> 空闲_0: 商家办理还车结算 (settle)
    待结算_2 --> 租赁中_1: 商家办理续租 (renew · 同步恢复状态)
    已售出_4 --> [*]: 终态锁定 · 永久留档溯源
```

### 3.3 租赁订单状态与类型（`rental.status` & `rental.type`）
- **订单类型 (`type`)**：`0` = 首次租赁，`1` = 续租（通过 `parentRentalId` 关联上一笔订单）。
- **订单状态 (`status`)**：
  - `0`（租赁中）→ 到达 `expireTime` 后由定时云函数置为 `1`（待结算）；
  - `0` 或 `1` → 结算时该车下全部未结算订单统一更新为 `2`（已结算）。

---

## 4. 功能模块详细需求

### 4.1 门店认证与基础信息（模块一）

#### 4.1.1 门店认证窗口（`pages/auth-gate/auth-gate`）
未通过认证的商家登录后强制停留在本页面，一次性采集**资质验证信息**与**门店基础信息**：

| 分组 | 字段名 | 控件/类型 | 是否必填 | 校验/说明 |
| :--- | :--- | :--- | :---: | :--- |
| **门店基础信息** | 填报时间 (`submitTime`) | 系统自动生成 | 自动 | 提交时写入服务端时间 |
| | 门店名称 (`storeName`) | 文本输入 | 必填 | 用于展示与超管辨识门店 |
| | 门店区域 (`region`) | 省/市/区三级选择器 | 必填 | 使用小程序 `picker mode="region"` |
| | 街道/乡镇 (`street`) | 文本输入 | 必填 | 详细至街道/乡镇及门牌 |
| | 填报人姓名 (`reporterName`) | 文本输入 | 必填 | 非空校验 |
| | 填报人手机号 (`reporterPhone`) | 手机号输入 | 必填 | 11 位手机号正则 `/^1[3-9]\d{9}$/` |
| **资质认证信息** | 营业执照照片 (`businessLicense`) | 拍照/相册单选 | 必填 | 压缩上传至云存储 `store-auth/` |
| | 法人姓名 (`legalPersonName`) | 文本输入 | 必填 | 非空校验 |
| | 法人电话 (`legalPersonPhone`) | 手机号输入 | 必填 | 11 位手机号校验 |
| | 法人身份证照片 (`legalIdCardFront` / `legalIdCardBack`) | 拍照/相册（正反两面） | 必填 | 压缩上传至 `store-auth/` |

- **提交流程与双向通知**：
  1. 校验全部必填项；
  2. 调用 `wx.requestSubscribeMessage` 引导门店订阅**“审核结果通知”**模板消息（拒绝订阅仍允许提交）；
  3. 上传证件照片 → 写入/更新 `store` 文档（`status: 'pending'`）；
  4. 调用云函数通知超级管理员（发送待审核订阅消息给预设超管 `openId`）；
  5. 页面切换为“审核中”卡片态；认证通过后，商家可在“个人中心 → 门店信息”查看资质，并允许修改基础信息（街道、填报人姓名/电话等非核心资质字段）。

#### 4.1.2 超级管理员审批端（`subPackages/admin`）
- **工作台列表 (`admin-home`)**：
  - 顶部状态分组 Tab：`待审核`（带红点数量）/ `已通过` / `已驳回` / `已停用`；
  - 卡片展示门店名称、门店区域+街道、法人姓名/电话、提交时间、状态标签；
  - 顶部提供“订阅待审核提醒”按钮，方便超管随时补充订阅消息配额。
- **审核详情页 (`admin-review`)**：
  - 展示完整基础信息与资质信息（营业执照、法人身份证正反面支持 `wx.previewImage` 高清放大核验）；
  - 待审核状态操作：
    - **审核通过**：将 `store.status` 更新为 `approved`，记录 `reviewedBy`、`reviewTime`，并向门店发送审核通过订阅消息；
    - **驳回申请**：弹窗填写驳回原因（必填），更新 `store.status = 'rejected'` 与 `rejectReason`，发送驳回订阅消息；
  - 已通过 / 已停用状态操作：支持一键切换 **停用门店** / **重新启用**。
- **权限隔离保障**：超管端**不提供**任何业务数据（车库/车主/订单/销售）查询入口，数据库安全规则层面同样禁止超管跨店读取业务集合。

---

### 4.2 车辆入库与车库管理（模块二）

#### 4.2.1 车辆入库（`subPackages/car/pages/car-add`）
支持顶部切换两种入库模式，默认选中 **“二手车回收建档”**：

1. **模式 A：二手电动车回收建档（`sourceType = 'acquisition'`，主流程）**
   - **车辆基础信息**：
     - 车款名（`name`，必填）、品牌（`brand`，必填）、牌照号（`plateNo`，必填，**校验同门店内未删除车辆不重复**）；
     - 车架号（`frameNo`，必填）、颜色（`color`，选填）、电池型号（`battery`，选填）、备注（`note`，选填）。
   - **车辆影像采集（合规必填）**：
     - 车辆 **前照**（`photoFront`，必填）、**侧照**（`photoSide`，必填）、**后照**（`photoBack`，必填）——系统默认取“前照”作为车辆封面图（也支持单独指定封面）；
     - **车架号照片**（`frameNoPhoto`，必填）；
     - **牌照号照片**（`plateNoPhoto`，必填）；
     - 补充车辆照片（`extraPhotos`，选填，最多 6 张）。
   - **原车主与合法来源凭证（合规必填）**：
     - 登记人/原车主姓名（`originOwnerName`，必填）；
     - 原车主电话（`originOwnerPhone`，必填，11 位校验）；
     - 原车主身份证照片（`originOwnerIdFront` / `originOwnerIdBack`，必填）；
     - **转让协议照片（车主与门店）**（`acquisitionAgreementPhotos`，必填，支持多张，最多 6 张）；
     - **合法来源承诺书照片（车主）**（`legalCommitmentPhotos`，必填，支持多张，最多 6 张）。

2. **模式 B：门店自有车入库（`sourceType = 'self_owned'`，便捷通道）**
   - 仅 **车款名**、**牌照号**（同门店唯一校验）为必填项；
   - 品牌、车架号、颜色、电池型号、备注及车辆照片均为选填；
   - 隐藏原车主信息、转让协议与合法来源承诺书区块。

- **提交结果**：写入 `car` 文档（初始 `status: 0`, `is_delete: false`, `storeId`, `create_by`）→ 写入 `operation_log(action: 'create')` → 跳转车库。

#### 4.2.2 我的车库（`subPackages/car/pages/garage`）
- **管理模式**（无 `selectMode` 参数）：
  - 筛选 Tab：`全部` / `空闲` / `租赁中` / `待结算` / `维修中` / `已售出`（展示各状态数量角标）；
  - 顶部支持按车牌号/车款名/车架号快捷搜索，以及右上角 `+` 入库按钮；
  - 卡片展示封面图、状态标签、来源标签（回收车/自有车）、车款名、品牌、车牌号、车架号、颜色/电池；
  - 卡片操作按钮按状态动态呈现：
    - `空闲(0)`：`租赁`、`出售`、`维修`、`编辑`、`删除`；
    - `租赁中(1)` / `待结算(2)`：`续租`、`结算`、`编辑`；
    - `维修中(3)`：`恢复空闲`、`编辑`、`删除`；
    - `已售出(4)`：仅`查看详情`（全操作锁定）。
- **业务选车模式**（从首页点击“租赁 / 续租 / 结算 / 销售”进入）：
  - 租赁/销售 → 仅筛 `status = 0`（空闲）；
  - 续租 → 筛 `status in [1, 2]`（租赁中与待结算均允许续租）；
  - 结算 → 筛 `status in [1, 2]`（默认置顶 `待结算(2)`，也支持对 `租赁中(1)` 提前结算）；
  - 顶部展示选车提示与车牌/车架号检索框，点击卡片直接进入目标业务表单。
- **删除规则**：严格校验仅 `status === 0`（空闲）或 `status === 3`（维修中）可删除；二次确认后软删除 `car`（`is_delete: true`），同步清理不再被历史订单/销售记录引用的冗余图片，写入 `operation_log(action: 'delete')`。

#### 4.2.3 车辆详情与编辑（`garage-detail` / `garage-edit`）
- **车辆详情 (`garage-detail`)**：
  - 使用 WXS 正确渲染 5 态状态标签；支持所有照片点击放大预览；
  - **全生命周期时间轴**：
    1. **入库/回收档案**：若为回收车，完整展示原车主姓名/电话、身份证照片、转让协议、合法来源承诺书、车架号照与牌照照；
    2. **历次租赁记录**：倒序展示每次租车/续租/结算记录及人车合影、还车照；
    3. **售出归档**：若已售出，展示新车主姓名/电话/身份证/使用区域及门店转让协议。
- **编辑车辆 (`garage-edit`)**：`已售出(4)` 车辆禁止编辑；非售出车辆可更新基础信息与照片，兼容全端临时路径判断（`!p.startsWith('cloud://')`），写入 `operation_log(action: 'update')`。

---

### 4.3 门店二手电动车租赁、续租与结算（模块三）

#### 4.3.1 门店二手电动车租赁（`subPackages/business/pages/rental`）
- **车辆自动拉取**：选择 `status === 0` 的空闲车后，页面自动带出并只读展示：
  - 车辆品牌 / 车款名、车架号（号码 + 照片）、牌照号（号码 + 照片）、车辆前/侧/后照片。
- **租客与租期表单（无金额/支付字段）**：
  | 字段 | 是否必填 | 规则说明 |
  | :--- | :---: | :--- |
  | 租客姓名 (`renterName`) | 必填 | 非空校验 |
  | 租客电话 (`renterPhone`) | 必填 | 11 位手机号校验 |
  | 租客身份证照片 (`idCardFront` / `idCardBack`) | 必填 | 正反两面拍照/相册上传 |
  | **人车合影照片** (`personCarPhoto`) | **必填** | 租客与该电动车同框合影（合规核心留存） |
  | 租出车况补充照 (`vehiclePhotos`) | 选填 | 最多 6 张；未传时默认关联车辆档案中的前/侧/后照片 |
  | 租赁开始日期/时间 (`startTime`) | 必填 | 默认当前时间，支持前后调整（最早可选 7 天前） |
  | 租赁时长 (`durationUnit` + `durationValue`) | 必填 | **同时支持按月与按天**：快捷选项 `7天 / 15天 / 1个月 / 3个月 / 6个月 / 12个月` + 自定义（年/月/日 3 列滚轮） |
  | 租赁结束时间 (`expireTime`) | 自动计算 | 按月按自然月顺延（如 3 月 15 日 + 1 月 = 4 月 15 日，月末自动对齐），按天顺延对应天数 |
  | 备注 (`remark`) | 选填 | 车辆配件（头盔、充电器、钥匙数量等）说明 |
- **提交流程**：校验表单 → 请求商家到期提醒订阅消息 → 上传照片至 `rental/` → 新增 `rental(type: 0, status: 0)` → 更新 `car.status = 1` → 写入 `operation_log(rent)` → 跳转车库或订单页。

#### 4.3.2 续租车辆（`subPackages/business/pages/renew`）
- 加载该车当前周期全部未结算订单（`status in [0, 1]`），格式化展示每次起止时间与剩余/超时时长；
- 续租时长同样支持 **按月与按天快捷 + 自定义**，基于最新一条订单的 `expireTime` 自动推算新结束时间；
- 提交时：新增续租记录（`type: 1, status: 0, parentRentalId: latestRental._id`）；**若原车为 `待结算(2)`，同步将 `car.status` 恢复为 `1`（租赁中）**；同时请求商家补充一次到期订阅消息配额；写入 `operation_log(renew)`。

#### 4.3.3 还车结算（`subPackages/business/pages/settle`）
- 展示租客信息、本次租赁及续租明细、租出时的车辆照片与人车合影（供对照核验）；
- 上传还车验车照片（选填，最多 6 张，支持增删；不传时严格存空数组 `[]`）；填写还车备注（车况、配件归还说明，无金额字段）；
- 提交时：将该车下全部 `status in [0, 1]` 订单更新为 `status: 2`（已结算），写入 `settleTime`、`settlePhotos`、`settleRemark`；将 `car.status` 重置为 `0`（空闲）；写入 `operation_log(settle)`。

---

### 4.4 门店二手车销售录入（模块四 · 新增）

- **页面路径**：`subPackages/business/pages/sale`
- **前置校验**：仅 `car.status === 0`（空闲在库）的车辆可办理出售。
- **车辆信息自动拉取（只读回显）**：
  - 车辆品牌 / 车款名、车辆前/侧/后照片、车架号照片及号码、牌照号照片及号码（同时保存快照至 `sale` 记录，确保永久溯源一致）。
- **新车主与交易凭证表单（无金额/支付字段）**：
  | 字段 | 是否必填 | 规则说明 |
  | :--- | :---: | :--- |
  | 新车主姓名 (`buyerName`) | 必填 | 非空校验 |
  | 新车主电话 (`buyerPhone`) | 必填 | 11 位手机号校验 |
  | 新车主身份证号 (`buyerIdCardNo`) | 选填/推荐 | 18 位身份证号格式校验（可与照片配合检索） |
  | 新车主身份证照片 (`buyerIdCardFront` / `buyerIdCardBack`) | 必填 | 正反两面拍照/相册上传 |
  | 住址 / 使用区域 (`buyerAddress` + `buyerRegion`) | 必填 | 区域选择 + 详细住址/使用区域 |
  | **转让协议照片（门店与新车主）** (`saleAgreementPhotos`) | **必填** | 拍照/相册多选，最多 6 张 |
  | 销售时间 (`saleTime`) | 默认当前 | 可选择日期时间 |
  | 备注 (`remark`) | 选填 | 移交配件说明 |
- **提交流程**：表单校验 → 二次确认弹窗（提示“确认售出后该车辆将锁定为已售出，不可再出租或删除”）→ 上传照片至 `sale/` → 新增 `sale` 记录 → 更新 `car.status = 4`（已售出）→ 写入 `operation_log(action: 'sale')` → 跳转车辆详情或车库。

---

### 4.5 五维综合查询中心（模块五 · 数据链打通）

- **页面路径**：`subPackages/business/pages/query-center`（首页与“我的”均有直达入口，替代并升级旧版单一历史订单页）
- **通用能力**：严格按当前门店 `storeId` 隔离数据；全维度支持**关键词模糊搜索 + 起止日期筛选 + 触底分页加载**（彻底消除 20 条查询截断）。
- **五大查询 Tab**：

| 查询 Tab | 检索条件 | 列表展示与详情穿透 |
| :--- | :--- | :--- |
| **1. 车辆信息查询** | 车牌号、车架号、品牌/车款名、车辆状态（5 态）、来源（回收/自有） | 展示车辆卡片与当前状态；点击进入车辆详情，一站式查看“回收来源 → 租赁记录 → 出售去向”完整链路 |
| **2. 原车主信息查询** | 原车主姓名、原车主电话、车牌号/车架号、回收时间范围 | 展示原车主姓名/电话、对应车辆及回收时间；点击查看身份证照片、转让协议、合法来源承诺书及车辆当前状态 |
| **3. 新车主信息查询** | 新车主姓名、新车主电话、使用区域/住址、车牌号、出售时间范围 | 展示新车主姓名/电话/使用区域、所购车辆及售出时间；点击查看新车主证件照与门店转让协议 |
| **4. 出租信息查询** | 租客姓名、租客电话、车牌号/车架号、订单状态（租赁中/待结算/已结算）、起租日期范围 | 整合原历史订单查询；展示租客信息、起止/结算时间、租期（月/天）、状态；点击查看身份证、人车合影、租出/还车照片及续租链 |
| **5. 出售信息查询** | 车牌号、车架号、新车主姓名/电话、出售日期范围 | 按售出时间倒序展示全部售出单；点击查看完整车辆快照、新车主信息及转让协议 |

---

### 4.6 首页、订单监控、统计看板与个人中心

1. **首页 (`pages/home/home`)**：
   - 展示门店名称与认证标识；
   - 核心指标卡：在租车辆、空闲车辆、待结算车辆、今日新增订单（含今日新租/续租）；
   - 核心业务入口：我的车库、**回收/入库**、**租赁**、**续租**、**结算**、**二手车销售**；
   - 快捷入口：**综合查询中心**、数据统计、操作记录。
2. **当前订单监控 (`pages/orders/orders`)**：
   - `onShow` 自动刷新；按车辆聚合进行中租赁周期（展示**最新续租后的真实到期时间**，解决旧版只看首单到期时间的缺陷）；
   - 分组展示：`待结算`（置顶，红色超时计数）与 `租赁中`（每分钟前端差量刷新倒计时）；
   - 支持订阅消息点击传入 `id` 后通过 `scrollToOrder` 自动滚动高亮目标订单；提供一键“续租”“结算”。
3. **数据统计看板 (`pages/stats/stats`)**：
   - 保留 **今日 / 本周 / 本月** 三个 Tab（不含金额维度）；
   - 统计指标：
     - 今日：车辆 5 态分布（空闲/租赁中/待结算/维修中/已售出）、今日新增/回收车辆、今日出租单、今日售出车辆、车辆总数；
     - 本周 / 本月：累计出租单数、新增回收车辆数、售出车辆数、删除车辆数（真实统计不再写死 0）、近 7 天 / 完整自然月（28~31 天）租赁订单趋势折线图（Canvas 2D + 点击气泡）、本月热门出租车型 TOP5。
4. **个人中心 (`pages/profile/profile`)**：
   - 商家头像（数据库仅存 `fileID`，展示时换取临时 URL，防过期裂图）、昵称编辑；
   - 门店认证状态徽章 + 查看/维护门店基础信息；
   - 入口菜单：综合查询中心、操作记录、订阅消息提醒设置；版本号展示。
5. **操作审计日志 (`subPackages/business/pages/operation-log`)**：
   - 覆盖操作类型：`create`（车辆入库/回收）、`update`（编辑车辆）、`delete`（删除车辆）、`maintenance`（维修状态变更）、`rent`（租赁）、`renew`（续租）、`settle`（还车结算）、`sale`（二手车销售）；
   - 支持按操作类型、关键词、日期范围筛选与触底分页加载。

---

### 4.7 云函数与自动化任务

| 云函数名 | 触发方式 | 核心职责 |
| :--- | :--- | :--- |
| `getOpenId` | 小程序启动调用 | 返回微信 `openId` 及当前用户角色（普通门店 / 超级管理员） |
| `storeAuthNotify` | 门店提交认证 / 超管审批时调用 | 1. 门店提交认证后，向所有超管 `openId` 发送“待审核门店提醒”订阅消息；<br>2. 超管点击通过/驳回时，服务端校验超管身份 → 更新 `store` 状态 → 向申请门店 `openId` 发送“审核结果通知”订阅消息 |
| `checkExpiredRentals` | 定时触发（`0 * * * * *`，每分钟） | 1. 分批拉取（突破 100 条上限）全部 `status=0, is_delete=false` 订单，筛选 `expireTime < now`；<br>2. 批量将过期订单置为 `status=1`（待结算）；<br>3. 检查关联车辆是否已无 `status=0` 有效租单，若无则将 `car.status` 置为 `2`（待结算）；<br>4. 向对应门店 `create_by` 发送到期提醒订阅消息（`config.json` 明确声明 `permissions.openapi: ["subscribeMessage.send"]`） |

---

## 5. 数据模型设计（微信云数据库）

> 所有业务集合均预留 `storeId` 字段（单人单店阶段自动关联 `store._id`），便于未来平滑扩展至“一店多店员”。所有图片字段统一存储云存储 **`fileID`**，禁止将限时 `tempFileURL` 持久化写入数据库。

### 5.1 `user`（用户集合）
| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `_id` | string | 主键 |
| `openId` | string | 微信唯一标识 |
| `role` | string | `merchant`（默认门店用户） / `admin`（超级管理员） |
| `storeId` | string | 关联门店 `store._id`（认证提交后绑定） |
| `name` | string | 昵称（默认“商家用户”） |
| `avatar` | string | 头像云存储 `fileID` |
| `createTime` / `updateTime` | Date | 创建/更新时间 |

### 5.2 `store`（门店认证与基础信息集合 · 新增）
| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `_id` | string | 门店 ID（即各业务表的 `storeId`） |
| `ownerOpenId` | string | 申请门店微信 `openId` |
| `storeName` | string | 门店名称 |
| `region` | string[] | 门店区域 `[省, 市, 区]` |
| `street` | string | 街道 / 乡镇及详细地址 |
| `reporterName` | string | 填报人姓名 |
| `reporterPhone` | string | 填报人手机号 |
| `businessLicense` | string | 营业执照照片 `fileID` |
| `legalPersonName` | string | 法人姓名 |
| `legalPersonPhone` | string | 法人电话 |
| `legalIdCardFront` | string | 法人身份证正面 `fileID` |
| `legalIdCardBack` | string | 法人身份证反面 `fileID` |
| `status` | string | `pending` / `approved` / `rejected` / `disabled` |
| `rejectReason` | string | 驳回原因 |
| `submitTime` | Date | 填报/重提时间 |
| `reviewedBy` | string | 审核超管 `openId` |
| `reviewTime` | Date | 审核时间 |
| `createTime` / `updateTime` | Date | 创建/更新时间 |

### 5.3 `car`（车辆与回收档案集合）
| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `_id` | string | 车辆 ID |
| `storeId` | string | 所属门店 ID |
| `sourceType` | string | `acquisition`（二手车回收） / `self_owned`（门店自有车） |
| `name` | string | 车款名称（必填） |
| `brand` | string | 车辆品牌 |
| `frameNo` | string | 车架号 |
| `plateNo` | string | 牌照号（必填，同门店未删唯一） |
| `color` / `battery` / `note` | string | 颜色、电池型号、备注 |
| `image` | string | 封面图 `fileID`（默认取 `photoFront`） |
| `photoFront` / `photoSide` / `photoBack` | string | 车辆前 / 侧 / 后照片 `fileID` |
| `frameNoPhoto` / `plateNoPhoto` | string | 车架号照片、牌照号照片 `fileID` |
| `extraPhotos` | string[] | 其他补充车辆照片 `fileID[]` |
| `originOwnerName` | string | 原车主/登记人姓名（回收模式必填） |
| `originOwnerPhone` | string | 原车主电话（回收模式必填） |
| `originOwnerIdFront` / `originOwnerIdBack` | string | 原车主身份证正反面 `fileID` |
| `acquisitionAgreementPhotos` | string[] | 转让协议（车主与门店）`fileID[]` |
| `legalCommitmentPhotos` | string[] | 合法来源承诺书（车主）`fileID[]` |
| `acquisitionTime` | Date | 回收登记时间 |
| `status` | number | `0`=空闲，`1`=租赁中，`2`=待结算，`3`=维修中，`4`=已售出 |
| `is_delete` | boolean | 软删除标记 |
| `create_by` | string | 创建人 `openId` |
| `createTime` / `updateTime` | Date | 创建/更新时间 |

### 5.4 `rental`（租赁与续租订单集合 · 无金额字段）
| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `_id` | string | 订单 ID |
| `storeId` | string | 所属门店 ID |
| `carId` | string | 关联 `car._id` |
| `carSnapshot` | object | 车辆摘要快照 `{ name, brand, plateNo, frameNo }`（便于查询与展示） |
| `type` | number | `0`=首次租赁，`1`=续租 |
| `parentRentalId` | string | 续租关联的上一笔 `rental._id` |
| `rootRentalId` | string | 本次租赁周期首单 `_id`（便于按周期聚合与查询） |
| `renterName` / `renterPhone` | string | 租客姓名与手机号（首单与续租均冗余存储，简化多维查询） |
| `idCardFront` / `idCardBack` | string | 租客身份证正反面 `fileID` |
| `personCarPhoto` | string | **人车合影照片 `fileID`**（首单必填） |
| `vehiclePhotos` | string[] | 租出车况照片 `fileID[]` |
| `startTime` / `expireTime` | Date | 租赁开始时间 / 自动计算的结束时间 |
| `durationUnit` | string | `month` / `day` / `custom` |
| `durationValue` | number | 对应单位数值（如 `3` 个月） |
| `durationDays` | number | 换算天数（便于展示与统计） |
| `status` | number | `0`=租赁中，`1`=待结算，`2`=已结算 |
| `settleTime` | Date | 结算时间 |
| `settlePhotos` | string[] | 还车验车照片 `fileID[]`（无图存 `[]`） |
| `remark` / `settleRemark` | string | 租出备注 / 还车结算备注 |
| `notifyOpenId` | string | 到期订阅提醒接收者（操作商家 `openId`） |
| `is_delete` | boolean | 软删除标记 |
| `create_by` | string | 操作人 `openId` |
| `createTime` | Date | 创建时间 |

### 5.5 `sale`（二手车销售记录集合 · 新增 · 无金额字段）
| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `_id` | string | 销售记录 ID |
| `storeId` | string | 所属门店 ID |
| `carId` | string | 关联 `car._id` |
| `carSnapshot` | object | 售出时车辆完整摘要快照 `{ name, brand, plateNo, frameNo, photoFront, photoSide, photoBack, frameNoPhoto, plateNoPhoto }` |
| `buyerName` | string | 新车主姓名 |
| `buyerPhone` | string | 新车主电话 |
| `buyerIdCardNo` | string | 新车主身份证号（选填） |
| `buyerIdCardFront` / `buyerIdCardBack` | string | 新车主身份证正反面 `fileID` |
| `buyerRegion` | string[] | 新车主使用区域 `[省, 市, 区]` |
| `buyerAddress` | string | 新车主详细住址/使用区域 |
| `saleAgreementPhotos` | string[] | 转让协议（门店与新车主）`fileID[]` |
| `saleTime` | Date | 销售时间 |
| `remark` | string | 销售备注 |
| `is_delete` | boolean | 软删除标记 |
| `create_by` | string | 操作人 `openId` |
| `createTime` | Date | 创建时间 |

### 5.6 `operation_log`（操作审计日志集合）
| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `_id` | string | 日志 ID |
| `storeId` | string | 所属门店 ID |
| `operator` | string | 操作人 `openId` |
| `action` | string | `create` / `update` / `delete` / `maintenance` / `rent` / `renew` / `settle` / `sale` |
| `collection` | string | `car` / `rental` / `sale` |
| `record_id` | string | 目标记录 `_id` |
| `car_id` | string | 关联车辆 `_id` |
| `remark` | string | 业务可读备注 |
| `createTime` | Date | 操作时间 |

### 5.7 云存储目录规范
| 目录前缀 | 用途 |
| :--- | :--- |
| `store-auth/` | 门店营业执照、法人身份证正反面 |
| `car-media/` | 车辆前/侧/后照、车架号照、牌照号照、补充照 |
| `car-acquisition/` | 原车主身份证、回收转让协议、合法来源承诺书 |
| `rental/` | 租客身份证、人车合影、租出车况照 |
| `settle/` | 还车验车结算照片 |
| `sale/` | 新车主身份证、门店与新车主转让协议 |
| `user-avatar/` | 商家用户头像 |

---

## 6. 工程质量与安全基线（从设计期根治历史缺陷）

1. **突破查询上限**：客户端全部列表/查询/统计接入分页或分批拉取；云函数 `checkExpiredRentals` 改为 `skip + limit(100)` 全量分页扫描。
2. **云端安全规则**：为 `store`、`car`、`rental`、`sale`、`operation_log`、`user` 配置微信云数据库权限规则，防止客户端抓包跨店读写；超管审批动作必须经云函数二次校验 `role === 'admin'`。
3. **状态一致性**：
   - 已过期车辆续租时同步恢复 `car.status = 1`；
   - 仅允许对 `空闲(0)` 车辆发起租赁或出售，且服务端/提交前再次复检状态防并发冲突；
   - 仅允许删除 `空闲(0)` 或 `维修中(3)` 车辆。
4. **媒体与渲染健壮性**：
   - 全表仅存云存储 `fileID`，渲染前批量换取临时 URL；
   - 编辑页判断新选本地图片统一用 `!path.startsWith('cloud://')`，兼容真机 `wxfile://`；
   - 模板中一律采用 WXS 或预处理字符串渲染日期与状态，禁止在 WXML 中直接调用 Page JS 方法；
   - 全项目统一使用“**租赁**”二字，消除“租聘”错别字。
