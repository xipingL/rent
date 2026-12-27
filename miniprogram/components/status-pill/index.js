const CAR_MAP = {
  0: { text: '空闲在库', cls: 'pill-positive' },
  1: { text: '租赁中', cls: 'pill-info' },
  2: { text: '待结算', cls: 'pill-warning' },
  3: { text: '维修中', cls: 'pill-neutral' },
  4: { text: '已售出', cls: 'pill-dark' },
};

const RENTAL_MAP = {
  0: { text: '租赁中', cls: 'pill-info' },
  1: { text: '待结算', cls: 'pill-warning' },
  2: { text: '已结算', cls: 'pill-neutral' },
};

const STORE_MAP = {
  unsubmitted: { text: '未提交', cls: 'pill-neutral' },
  pending: { text: '审核中', cls: 'pill-warning' },
  approved: { text: '已认证', cls: 'pill-positive' },
  rejected: { text: '已驳回', cls: 'pill-negative' },
  disabled: { text: '已停用', cls: 'pill-dark' },
};

Component({
  properties: {
    domain: { type: String, value: 'car' }, // 'car' | 'rental' | 'store' | 'custom'
    status: { type: null, value: 0 },
    text: { type: String, value: '' },
    tone: { type: String, value: 'neutral' }, // 'positive' | 'info' | 'warning' | 'negative' | 'dark' | 'neutral'
  },
  data: {
    label: '',
    cls: 'pill-neutral',
  },
  observers: {
    'domain, status, text, tone': function (domain, status, text, tone) {
      if (domain === 'custom') {
        this.setData({ label: text, cls: `pill-${tone}` });
        return;
      }
      const map = domain === 'rental' ? RENTAL_MAP : (domain === 'store' ? STORE_MAP : CAR_MAP);
      const item = map[status] || { text: text || '未知', cls: 'pill-neutral' };
      this.setData({ label: text || item.text, cls: item.cls });
    },
  },
});
