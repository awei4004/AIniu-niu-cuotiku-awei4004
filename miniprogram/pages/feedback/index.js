const api = require('../../services/api');
const config = require('../../config/env');
const storage = require('../../utils/storage');
Page({
  data: { categories: ['教材分类', '打印文件', '结果记录', '其他'], index: 0, message: '', busy: false, error: '',
    local: !config.cloudEnvId, summary: null },
  onLoad() {
    api.call('trial.summary').then((summary) => this.setData({ summary })).catch((e) => this.setData({ error: e.message }));
  },
  category(e) { this.setData({ index: Number(e.detail.value) }); this.requestId = null; },
  message(e) { this.setData({ message: e.detail.value }); this.requestId = null; },
  async submit() {
    if (this.data.busy || !this.data.message.trim()) return;
    this.setData({ busy: true, error: '' });
    this.requestId = this.requestId || storage.makeId('feedback');
    try {
      await api.call('feedback.create', { requestId: this.requestId, category: ['classification', 'printing', 'results', 'other'][this.data.index], message: this.data.message });
      this.setData({ message: '' }); this.requestId = null;
      wx.showToast({ title: '反馈已保存', icon: 'success' });
    } catch (e) { this.setData({ error: e.message }); }
    finally { this.setData({ busy: false }); }
  }
});
