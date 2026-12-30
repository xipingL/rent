# YeaRent 二手电动车合规管理与租赁小程序（v2.0）

面向二手电动车经营门店的一体化微信小程序，采用 **Apple 极简高留白视觉设计体系** 与通俗门店日常用语，内置 **汉语（默认）/ 吉尔吉斯语（Кыргызча）/ 乌兹别克语（O‘zbekcha）三语实时切换**，覆盖 **门店资料认证门禁（冷启动直达）与管理员审核 → 二手车收车登记 / 自有车入库 → 办理租赁 / 续租 / 到期提醒 / 还车结算 → 二手车销售录入 → 查询记录（按车/原车主/新车主/出租/出售）→ 经营统计与操作记录**。

> 本版本定位为**纯合规登记与门店车辆台账工具**，不涉及租金、押金、支付方式及资金交易；零 npm 依赖，微信开发者工具开箱即跑。

---

## 快速体验与运行

1. **零配置本地演示预览**：使用微信开发者工具直接导入本项目根目录即可运行。当 `miniprogram/config/constants.js` 中的 `CLOUD_ENV` 为空时，自动启用内置演示数据；在「我的」页面或未授权门禁页可一键切换预览 **未授权欢迎页 / 填表 / 审核中 / 未通过 / 已停用 / 已认证门店端 / 管理员审核端** 全部 17 个页面。
2. **浏览器直接查看 17 页交互设计稿**：双击打开 [docs/ui-preview.html](./docs/ui-preview.html)。
3. **接入真实微信云开发**：按 [docs/CLOUD_SECURITY_RULES.md](./docs/CLOUD_SECURITY_RULES.md) 填入 `CLOUD_ENV`、建集合、配置安全规则并上传 3 个云函数。
4. **运行端到端自动化测试**：
   ```bash
   node tests/run-tests.js
   ```

---

## 核心文档导航

- 产品需求文档（研发版）：[docs/PRD.md](./docs/PRD.md)
- 老板审阅版需求说明书（图文 PDF）：[docs/二手电动车管理小程序-需求说明书.pdf](./docs/二手电动车管理小程序-需求说明书.pdf)
- 视觉设计规范（Apple 极简风格）：[DESIGN.md](./DESIGN.md)
- 17 页离线交互设计稿：[docs/ui-preview.html](./docs/ui-preview.html)
- 云开发安全规则与部署指引：[docs/CLOUD_SECURITY_RULES.md](./docs/CLOUD_SECURITY_RULES.md)

---

## 目录结构

```text
├── DESIGN.md                        # Apple 极简风格视觉设计规范与通俗用词表
├── docs/                            # PRD、老板审阅版 PDF、UI 预览稿、云安全规则
├── tests/run-tests.js               # 端到端核心业务逻辑自动化测试
├── cloudfunctions/
│   ├── getOpenId/                   # 静默登录与角色识别
│   ├── storeAuthNotify/             # 门店认证提交提醒管理员 + 审核结果通知门店
│   └── checkExpiredRentals/         # 每分钟分批巡检到期租单 + 微信订阅提醒
└── miniprogram/
    ├── config/constants.js          # 环境配置、状态枚举、订阅模板、快捷租期
    ├── utils/                       # 日期顺延计算、手机号/身份证校验
    ├── services/                    # 鉴权、存储、车辆、租赁、销售、日志、统计服务（突破 20 条分页）
    ├── components/                  # 5 个原生通用组件 + custom-tab-bar
    ├── pages/                       # 主包 5 页：auth-gate（冷启动首屏）/ home / orders / stats / profile
    └── subPackages/
        ├── car/pages/               # 车库 4 页：garage / car-add / garage-detail / garage-edit
        ├── business/pages/          # 业务 6 页：rental / renew / settle / sale / query-center / operation-log
        └── admin/pages/             # 管理员 2 页：admin-home / admin-review
```
