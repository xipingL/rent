const i18n = require('../../i18n/index');

const CAR_CLS = {
  0: 'pill-positive',
  1: 'pill-info',
  2: 'pill-warning',
  3: 'pill-neutral',
  4: 'pill-dark',
};

const RENTAL_CLS = {
  0: 'pill-info',
  1: 'pill-warning',
  2: 'pill-neutral',
};

const STORE_CLS = {
  unsubmitted: 'pill-neutral',
  pending: 'pill-warning',
  approved: 'pill-positive',
  rejected: 'pill-negative',
  disabled: 'pill-dark',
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
  lifetimes: {
    attached() {
      this.updateDisplay();
      this._unsub = i18n.subscribe(() => {
        this.updateDisplay();
      });
    },
    detached() {
      if (this._unsub) {
        this._unsub();
        this._unsub = null;
      }
    },
  },
  observers: {
    'domain, status, text, tone': function () {
      this.updateDisplay();
    },
  },
  methods: {
    updateDisplay() {
      const { domain, status, text, tone } = this.properties;
      if (domain === 'custom') {
        this.setData({ label: text, cls: `pill-${tone}` });
        return;
      }
      const clsMap = domain === 'rental' ? RENTAL_CLS : (domain === 'store' ? STORE_CLS : CAR_CLS);
      const keyPrefix = domain === 'rental' ? 'status.rental' : (domain === 'store' ? 'status.store' : 'status.car');
      const translated = i18n.t(`${keyPrefix}.${status}`);
      const fallback = translated && translated !== `${keyPrefix}.${status}` ? translated : i18n.t('common.unknown');
      this.setData({
        label: text || fallback,
        cls: clsMap[status] || 'pill-neutral',
      });
    },
  },
});
