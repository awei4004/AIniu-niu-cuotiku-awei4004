const api = require('../../services/api');
const domain = require('../../services/study-domain');
Page({
  data: { students: [], studentIndex: 0, studentId: '', subjectIndex: 0, subjects: ['数学', '语文'],
    views: [{ id: 'unit', name: '教材单元' }, { id: 'skill', name: '教学技能' }, { id: 'type', name: '题型' }, { id: 'reason', name: '错因' }],
    view: 'unit', from: '', to: '', report: null, groupId: '', detail: [], selectedIds: [],
    scopeLabel: '学习范围待设置', skills: [], selectedSkills: [], batchEvidence: '', batchEditing: false,
    loading: true, error: '' },
  onLoad(options) { this.initialStudent = options.studentId || ''; },
  onShow() { this.load(); },
  subject() { return this.data.subjectIndex === 0 ? 'math' : 'chinese'; },
  async load() {
    const epoch = (this.epoch || 0) + 1; this.epoch = epoch;
    this.setData({ loading: true, error: '' });
    try {
      const [students, overview] = await Promise.all([api.call('student.list'), api.call('user.bootstrap')]);
      if (epoch !== this.epoch) return;
      const selected = students.find((s) => s._id === (this.data.studentId || this.initialStudent || overview.user.currentStudentId)) || students[0];
      this.setData({ students, studentId: selected ? selected._id : '', studentIndex: Math.max(0, students.indexOf(selected)) });
      if (!selected) { this.setData({ report: null, loading: false }); return; }
      const report = await api.call('dashboard.get', this.filters());
      if (epoch !== this.epoch) return;
      const max = Math.max(1, ...report.groups.map((g) => g.count));
      report.groups = report.groups.map((g) => ({ ...g, width: Math.round(g.count / max * 100) }));
      const scopeLabel = report.catalog ? `${report.catalog.publisher} · ${report.catalog.grade}年级${report.catalog.volume === 'upper' ? '上册' : '下册'} · ${report.catalog.edition} · ${report.scope.semester}` : '学习范围待设置';
      this.setData({ report, scopeLabel, loading: false, selectedIds: [], batchEditing: false,
        skills: domain.skills(report.catalog), learnedLabel: report.catalog ? report.catalog.units.filter((u) => report.scope.learnedUnitIds.includes(u.id)).map((u) => u.name).join('、') || '尚未勾选已学单元' : '待家长确认' });
      this.showDetails();
    } catch (e) { if (epoch === this.epoch) this.setData({ error: e.message, loading: false }); }
  },
  filters() { return { studentId: this.data.studentId, subject: this.subject(), view: this.data.view, from: this.data.from, to: this.data.to }; },
  changeStudent(e) { const i = Number(e.detail.value); this.setData({ studentIndex: i, studentId: this.data.students[i]._id, groupId: '' }); this.load(); },
  changeSubject(e) { this.setData({ subjectIndex: Number(e.detail.value), groupId: '' }); this.load(); },
  changeView(e) { this.setData({ view: e.currentTarget.dataset.id, groupId: '' }); this.load(); },
  changeDate(e) { this.setData({ [e.currentTarget.dataset.field]: e.detail.value }); this.load(); },
  clearDates() { this.setData({ from: '', to: '' }); this.load(); },
  selectGroup(e) { this.setData({ groupId: e.currentTarget.dataset.id || '', selectedIds: [] }); this.showDetails(); },
  pending() { this.setData({ groupId: '__pending', selectedIds: [] }); this.showDetails(); },
  showDetails() {
    const report = this.data.report; if (!report) return;
    this.setData({ detail: report.questions.filter((q) => this.data.groupId === '__pending' ? q.rangeStatus === 'unknown'
      : !this.data.groupId || q.groupId === this.data.groupId).map((q) => ({ ...q, checked: false })) });
  },
  selected(e) { this.setData({ selectedIds: e.detail.value, batchEditing: false,
    detail: this.data.detail.map((q) => ({ ...q, checked: e.detail.value.includes(q._id) })) }); },
  openQuestion(e) { wx.navigateTo({ url: `/pages/questions/form?id=${encodeURIComponent(e.currentTarget.dataset.id)}` }); },
  scope() { wx.navigateTo({ url: `/pages/scope/index?studentId=${encodeURIComponent(this.data.studentId)}&subject=${this.subject()}` }); },
  paper() {
    const filter = { ...this.filters(), pendingOnly: this.data.groupId === '__pending', groupId: this.data.groupId === '__pending' ? '' : this.data.groupId };
    wx.navigateTo({ url: `/pages/papers/index?filter=${encodeURIComponent(JSON.stringify(filter))}` });
  },
  batch() {
    if (!this.data.skills.length) { this.setData({ error: '请先设置并核对教材目录' }); return; }
    if (!this.data.selectedIds.length || this.data.selectedIds.length > 20) { this.setData({ error: '请选择1至20道需要校对的题目' }); return; }
    this.setData({ batchEditing: true, selectedSkills: [] });
  },
  chooseSkills(e) { this.setData({ selectedSkills: e.detail.value }); },
  evidence(e) { this.setData({ batchEvidence: e.detail.value }); },
  saveBatch() {
    const chosen = this.data.selectedSkills;
    if (!chosen.length) { this.setData({ error: '请选择全部必要技能' }); return; }
    const rows = this.data.detail.filter((q) => this.data.selectedIds.includes(q._id));
    const first = this.data.skills.find((s) => s.id === chosen[0]);
    wx.showModal({ title: `确认修改${rows.length}道题的归属`, content: rows.map((q, i) => `${i + 1}. ${q.questionText.slice(0, 45)}`).join('\n')
      + '\n目标：' + first.unitName + ' / ' + chosen.map((id) => this.data.skills.find((s) => s.id === id).name).join('、'),
    success: async (r) => { if (!r.confirm) return; this.setData({ loading: true });
      try {
        const versions = {}; rows.forEach((q) => { versions[q._id] = q.version || 1; });
        await api.call('classification.batch', { ...this.filters(), questionIds: rows.map((q) => q._id), versions, confirm: true,
          studyClassification: { catalogId: this.data.report.catalog._id, semester: this.data.report.scope.semester,
            unitId: first.unitId, skillIds: chosen, status: 'confirmed', evidence: this.data.batchEvidence } });
        await this.load();
      } catch (e) { this.setData({ error: e.message, loading: false }); }
    } });
  }
});
