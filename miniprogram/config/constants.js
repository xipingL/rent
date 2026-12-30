// 已接入真实微信云开发环境 ID；如需切换回本地演示模式，将其置为空字符串即可
const CLOUD_ENV = 'cloud1-9ghcuy8xb9383cfc';

const CAR_STATUS = {
  IDLE: 0,
  RENTING: 1,
  PENDING_SETTLE: 2,
  MAINTENANCE: 3,
  SOLD: 4,
};

const CAR_STATUS_TEXT = {
  0: '空闲在库',
  1: '租赁中',
  2: '待结算',
  3: '维修中',
  4: '已售出',
};

const RENTAL_STATUS = {
  RENTING: 0,
  PENDING_SETTLE: 1,
  SETTLED: 2,
};

const RENTAL_STATUS_TEXT = {
  0: '租赁中',
  1: '待结算',
  2: '已结算',
};

const STORE_STATUS = {
  UNSUBMITTED: 'unsubmitted',
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  DISABLED: 'disabled',
};

const STORE_STATUS_TEXT = {
  unsubmitted: '未提交',
  pending: '审核中',
  approved: '已认证',
  rejected: '已驳回',
  disabled: '已停用',
};

const ACTION_TEXT = {
  create: '车辆入库',
  update: '编辑车辆',
  delete: '删除车辆',
  maintenance: '维修变更',
  rent: '办理租赁',
  renew: '办理续租',
  settle: '还车结算',
  sale: '二手车销售',
};

const DURATION_PRESETS = [
  { key: '7d', label: '7天', unit: 'day', value: 7 },
  { key: '15d', label: '15天', unit: 'day', value: 15 },
  { key: '1m', label: '1个月', unit: 'month', value: 1 },
  { key: '3m', label: '3个月', unit: 'month', value: 3 },
  { key: '6m', label: '6个月', unit: 'month', value: 6 },
  { key: '12m', label: '12个月', unit: 'month', value: 12 },
];

const SUBSCRIBE_TEMPLATES = {
  RENTAL_EXPIRE: 'Kpp_Cw-mOX28aKmWmvfcE-XCmi8YtkpU6_el84_4Ttc',
  STORE_AUTH_RESULT: 'REPLACE_WITH_AUTH_RESULT_TEMPLATE_ID',
  ADMIN_PENDING_REVIEW: 'REPLACE_WITH_ADMIN_REVIEW_TEMPLATE_ID',
};

module.exports = {
  CLOUD_ENV,
  CAR_STATUS,
  CAR_STATUS_TEXT,
  RENTAL_STATUS,
  RENTAL_STATUS_TEXT,
  STORE_STATUS,
  STORE_STATUS_TEXT,
  ACTION_TEXT,
  DURATION_PRESETS,
  SUBSCRIBE_TEMPLATES,
};
