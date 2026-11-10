const api = require('../../services/api');
const storage = require('../../utils/storage');
const domain = require('../../services/study-domain');
const pdf = require('../../services/export-client');
Page({
  data: { preview: null, paper: null, papers: [], count: 5, title: '错题复习', allowOutside: false,
    busy: false, loading: true, error: '', results: domain.results, attempt: null, attempts: [], attemptIndex: 0,
    performedOn: domain.dateOf(Date.now()), today: domain.dateOf(Date.now()), rows: [], submitted: false,
    exportTask: null, progress: 0, wrongCount: 0 },
  async onLoad(options) {
    this.filter = {};
    try { if (options.filter) this.filter = JSON.parse(decodeURIComponent(options.filter)); }
    catch (e) { this.setData({ error: '复习范围无效', loading: false }); return; }
    this.setData({ canPreview: !!this.filter.studentId });
    if (options.paperId) this.paperId = decodeURIComponent(options.paperId);
    await this.load();
  },
  async load() {
    this.setData({ loading: true, error: '' });
    try {
      if (this.paperId) {
        const paper = await api.call('paper.detail', { paperId: this.paperId });
        this.setData({ paper }); this.filter = { studentId: paper.studentId, subject: paper.subject };
        await this.loadAttempts();
      } else if (this.filter.studentId) await this.preview();
      const papers = await api.call('paper.list', { studentId: this.filter.studentId || '' });
      this.setData({ papers: papers.map((p) => ({ ...p, dateLabel: domain.dateOf(p.createdAt) })) });
    } catch (e) { this.setData({ error: e.message }); }
    finally { this.setData({ loading: false }); }
  },
  async preview() {
    const result = await api.call('paper.preview', { ...this.filter, count: Number(this.data.count), allowOutside: this.data.allowOutside });
    this.setData({ preview: result });
  },
  async refreshPreview() {
    if (this.data.busy) return; this.createRequest = null;
    this.setData({ busy: true, error: '' });
    try { await this.preview(); } catch (e) { this.setData({ error: e.message }); }
    finally { this.setData({ busy: false }); }
  },
  count(e) { this.setData({ count: e.detail.value, preview: null }); this.createRequest = null; },
  title(e) { this.setData({ title: e.detail.value }); this.createRequest = null; },
  outside(e) {
    if (!e.detail.value) { this.setData({ allowOutside: false }); this.refreshPreview(); return; }
    wx.showModal({ title: '放宽复习范围', content: '将显示未学、其他学期和范围待确认的题目。请逐题检查，创建卷子前还需确认。',
      success: (r) => { this.setData({ allowOutside: r.confirm }); if (r.confirm) this.refreshPreview(); } });
  },
  async create() {
    if (this.data.busy || !this.data.preview || !this.data.preview.questions.length) return;
    const start = async () => {
      this.setData({ busy: true, error: '' });
      try {
        const key = `paper_create_${this.filter.studentId}`;
        const settings = { ...this.filter, count: Number(this.data.count), title: this.data.title,
          allowOutside: this.data.allowOutside, outsideConfirmed: this.data.allowOutside,
          previewToken: this.data.preview.previewToken,
          questionIds: this.data.preview.questions.map((q) => q._id) };
        const saved = wx.getStorageSync(key);
        if (saved && JSON.stringify(saved.settings) === JSON.stringify(settings)) this.createRequest = saved.requestId;
        this.createRequest = this.createRequest || storage.makeId('paper');
        wx.setStorageSync(key, { settings, requestId: this.createRequest });
        const paper = await api.call('paper.create', { ...settings, requestId: this.createRequest });
        this.paperId = paper._id; this.setData({ paper, preview: null });
        wx.removeStorageSync(key); await this.loadAttempts();
      } catch (e) { this.setData({ error: e.message }); }
      finally { this.setData({ busy: false }); }
    };
    if (this.data.allowOutside) wx.showModal({ title: '确认新增范围的题目',
      content: this.data.preview.questions.map((q, i) => `${i + 1}. ${q.rangeLabel}：${q.questionText.slice(0, 50)}`).join('\n'),
      success: (r) => { if (r.confirm) start(); } });
    else await start();
  },
  async export(e) {
    if (this.data.busy || !this.data.paper) return;
    this.setData({ busy: true, error: '', progress: 0 });
    const template = e.currentTarget.dataset.template;
    const key = `paper_pdf_${this.data.paper._id}_${template}`;
    let recovery = wx.getStorageSync(key) || { requestId: storage.makeId('paperpdf') };
    wx.setStorageSync(key, recovery);
    try {
      let task;
      if (recovery.taskId) task = await api.call('task.get', { type: 'export', taskId: recovery.taskId });
      else task = await api.call('export.create', { requestId: recovery.requestId, paperId: this.data.paper._id,
        studentId: this.data.paper.studentId, template, answerLines: 6, includeImages: false });
      recovery = { ...recovery, taskId: task._id }; wx.setStorageSync(key, recovery);
      if (task.status === 'failed') task = await api.call('export.retry', { taskId: task._id });
      this.setData({ exportTask: task });
      task = await pdf.finish(task, this, (progress) => this.setData({ progress }));
      this.setData({ exportTask: task, progress: task.status === 'completed' ? 100 : this.data.progress });
      if (task.status === 'failed') throw new Error(task.error || '导出失败，可重试');
      if (task.status === 'running') throw new Error('文件仍在生成，请稍后点击同一版本查询');
      await pdf.open(task._id);
    } catch (e) { this.setData({ error: e.message || e.errMsg || '导出未完成，点击同一版本可恢复原任务' }); }
    finally { this.setData({ busy: false }); }
  },
  async openPdf() { if (!this.data.exportTask || this.data.busy) return;
    try { await pdf.open(this.data.exportTask._id); } catch (e) { this.setData({ error: e.message || e.errMsg }); } },
  async loadAttempts(selectedId) {
    const attempts = await api.call('paper.attempt.list', { paperId: this.paperId });
    const index = Math.max(0, attempts.findIndex((a) => a._id === selectedId));
    this.setData({ attempts: attempts.map((a, i) => ({ ...a, label: `${attempts.length - i}次作答 · ${a.performedOn || '未填写日期'} · ${a.status === 'submitted' ? '已提交' : '草稿'}` })), attemptIndex: index });
    if (attempts.length) this.acceptAttempt(attempts[index]); else this.setData({ attempt: null, rows: [], submitted: false });
  },
  acceptAttempt(attempt) {
    const wrongGroups = new Map();
    this.data.paper.questions.forEach((q, i) => {
      if (attempt.results[i] !== 'wrong') return;
      const unit = this.data.paper.catalog && this.data.paper.catalog.units.find((u) => u.id === (q.studyClassification || {}).unitId);
      const name = unit ? unit.name : '教材归属待确认';
      wrongGroups.set(name, (wrongGroups.get(name) || 0) + 1);
    });
    this.setData({ attempt, performedOn: attempt.performedOn || domain.dateOf(Date.now()), submitted: attempt.status === 'submitted',
      wrongGroups: [...wrongGroups].map(([name, count]) => ({ name, count })),
      rows: this.data.paper.questions.map((q, i) => ({ ...q, resultIndex: Math.max(0, domain.results.findIndex((r) => r.id === attempt.results[i])) })),
      wrongCount: attempt.results.filter((r) => r === 'wrong').length });
  },
  chooseAttempt(e) { const index = Number(e.detail.value); this.setData({ attemptIndex: index }); this.acceptAttempt(this.data.attempts[index]); },
  async startAttempt() {
    if (this.data.busy) return;
    const start = async () => {
      this.setData({ busy: true, error: '' });
      const key = `paper_attempt_start_${this.paperId}`;
      const requestId = wx.getStorageSync(key) || storage.makeId('attempt'); wx.setStorageSync(key, requestId);
      try {
        const attempt = await api.call('paper.attempt.start', { paperId: this.paperId, requestId });
        wx.removeStorageSync(key); await this.loadAttempts(); this.acceptAttempt(attempt);
      } catch (e) { this.setData({ error: e.message }); }
      finally { this.setData({ busy: false }); }
    };
    if (this.data.attempt) wx.showModal({ title: '新的一次纸上复习', content: '再次做同一份卷子会建立独立作答记录；修改上次判定请直接改判。确认开始新的一次？', success: (r) => { if (r.confirm) start(); } });
    else await start();
  },
  changeResult(e) {
    const rows = this.data.rows.slice(); const index = Number(e.currentTarget.dataset.index);
    rows[index] = { ...rows[index], resultIndex: Number(e.detail.value) }; this.setData({ rows, submitted: false });
  },
  changeDate(e) { this.setData({ performedOn: e.detail.value, submitted: false }); },
  async saveResults(e) {
    if (this.data.busy || !this.data.attempt) return;
    this.setData({ busy: true, error: '' });
    try {
      const attempt = await api.call('paper.attempt.save', { attemptId: this.data.attempt._id,
        expectedVersion: this.data.attempt.version, performedOn: this.data.performedOn,
        results: this.data.rows.map((r) => domain.results[r.resultIndex].id), submit: e.currentTarget.dataset.submit === 'yes' });
      this.acceptAttempt(attempt); await this.loadAttempts(attempt._id);
      wx.showToast({ title: attempt.status === 'submitted' ? '结果已更新' : '草稿已保存', icon: 'success' });
    } catch (e) { this.setData({ error: e.message }); }
    finally { this.setData({ busy: false }); }
  },
  againWrong() {
    const ids = this.data.rows.filter((q) => domain.results[q.resultIndex].id === 'wrong').map((q) => q._id);
    wx.navigateTo({ url: `/pages/papers/index?filter=${encodeURIComponent(JSON.stringify({ studentId: this.data.paper.studentId,
      subject: this.data.paper.subject, onlyQuestionIds: ids }))}` });
  },
  openPaper(e) { wx.navigateTo({ url: `/pages/papers/index?paperId=${encodeURIComponent(e.currentTarget.dataset.id)}` }); },
  dashboard() { wx.navigateTo({ url: `/pages/dashboard/index?studentId=${encodeURIComponent(this.filter.studentId || '')}` }); }
});
