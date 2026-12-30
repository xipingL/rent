const i18n = require('../../i18n/index');

Component({
  properties: {
    label: { type: String, value: '' },
    required: { type: Boolean, value: false },
    hint: { type: String, value: '' },
    single: { type: Boolean, value: false },
    maxCount: { type: Number, value: 6 },
    // single 模式传 String，多图模式传 Array<String>
    value: { type: null, value: null },
    placeholder: { type: String, value: '' },
    readonly: { type: Boolean, value: false },
  },

  data: {
    list: [],
    tOpt: '选填',
    tReplace: '重拍/更换',
    tNotUploaded: '未上传',
    tNoPhoto: '暂无照片',
    tDefaultPh: '点击上传',
  },

  lifetimes: {
    attached() {
      this.syncI18n();
      this._unsub = i18n.subscribe(() => this.syncI18n());
    },
    detached() {
      if (this._unsub) {
        this._unsub();
        this._unsub = null;
      }
    },
  },

  observers: {
    'single, value': function (single, value) {
      if (single) {
        this.setData({ list: value ? [value] : [] });
      } else {
        this.setData({ list: Array.isArray(value) ? value.filter(Boolean) : [] });
      }
    },
  },

  methods: {
    syncI18n() {
      this.setData({
        tOpt: i18n.t('common.optional'),
        tReplace: i18n.t('comp.replacePhoto'),
        tNotUploaded: i18n.t('comp.notUploaded'),
        tNoPhoto: i18n.t('common.noPhoto'),
        tDefaultPh: i18n.t('comp.uploadClick'),
      });
    },

    onChoose() {
      if (this.data.readonly) return;
      const remain = this.data.single ? 1 : Math.max(1, this.data.maxCount - this.data.list.length);
      const handlePaths = (paths) => {
        if (!paths || paths.length === 0) return;
        if (this.data.single) {
          this.triggerEvent('change', { value: paths[0] });
        } else {
          const next = [...this.data.list, ...paths].slice(0, this.data.maxCount);
          this.triggerEvent('change', { value: next });
        }
      };

      if (wx.chooseMedia) {
        wx.chooseMedia({
          count: remain,
          mediaType: ['image'],
          sizeType: ['compressed'],
          sourceType: ['album', 'camera'],
          success: (res) => {
            const paths = (res.tempFiles || []).map((f) => f.tempFilePath);
            handlePaths(paths);
          },
        });
      } else {
        wx.chooseImage({
          count: remain,
          sizeType: ['compressed'],
          sourceType: ['album', 'camera'],
          success: (res) => handlePaths(res.tempFilePaths || []),
        });
      }
    },

    onPreview(e) {
      const idx = Number(e.currentTarget.dataset.index);
      const urls = this.data.list;
      if (!urls.length) return;
      wx.previewImage({
        current: urls[idx] || urls[0],
        urls,
      });
    },

    onRemove(e) {
      const idx = Number(e.currentTarget.dataset.index);
      if (this.data.single) {
        this.triggerEvent('change', { value: '' });
      } else {
        const next = this.data.list.filter((_, i) => i !== idx);
        this.triggerEvent('change', { value: next });
      }
    },
  },
});
