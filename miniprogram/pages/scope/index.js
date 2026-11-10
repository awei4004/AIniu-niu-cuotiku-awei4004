const api = require('../../services/api');
const storage = require('../../utils/storage');
const knowledge = require('../../services/knowledge-domain');
const domain = require('../../services/study-domain');
Page({
  data: { students: [], studentIndex: 0, studentId: '', subjects: ['数学', '语文'], subjectIndex: 0,
    catalogs: [], catalogIndex: 0, catalogLabels: ['新增并核对教材目录'], catalog: null, semester: '',
    publisher: '人民教育出版社', edition: '', source: '', grade: 2, volumeIndex: 0, volumes: ['上册', '下册'],
    units: [{ id: 'u1', name: '', skills: [{ id: 's1_1', name: '', knowledgePointIds: [] }] }],
    learnedUnitIds: [], verified: false, verifiedAt: domain.dateOf(Date.now()), points: [],
    newCatalog: true, busy: false, loading: true, error: '', saved: false },
  onLoad(options) { this.initialStudent = options.studentId; this.setData({ subjectIndex: options.subject === 'chinese' ? 1 : 0 }); this.load(); },
  async load() {
    this.setData({ loading: true, error: '' });
    try {
      const [students, overview, catalogs] = await Promise.all([api.call('student.list'), api.call('user.bootstrap'), api.call('curriculum.list')]);
      const selected = students.find((s) => s._id === (this.initialStudent || this.data.studentId || overview.user.currentStudentId)) || students[0];
      this.setData({ students, studentId: selected ? selected._id : '', studentIndex: Math.max(0, students.indexOf(selected)), catalogs,
        points: [{ id: '', name: '暂不关联通用知识点' }].concat(knowledge.list(this.subject())) });
      await this.loadScope();
    } catch (e) { this.setData({ error: e.message }); }
    finally { this.setData({ loading: false }); }
  },
  subject() { return this.data.subjectIndex === 0 ? 'math' : 'chinese'; },
  async loadScope() {
    const available = this.data.catalogs.filter((c) => c.subject === this.subject());
    this.availableCatalogs = available;
    this.setData({ catalogLabels: ['新增并核对教材目录'].concat(available.map((c) => `${c.publisher} ${c.grade}年级${c.volume === 'upper' ? '上' : '下'}册 · ${c.edition}`)),
      catalogIndex: 0, newCatalog: true, catalog: null, learnedUnitIds: [], semester: '', saved: false,
      points: [{ id: '', name: '暂不关联通用知识点' }].concat(knowledge.list(this.subject())) });
    if (!this.data.studentId) return;
    const ctx = await api.call('scope.current', { studentId: this.data.studentId, subject: this.subject() });
    if (ctx.scope) {
      this.setData({ catalogIndex: available.findIndex((c) => c._id === ctx.catalog._id) + 1,
        catalog: ctx.catalog, newCatalog: false, semester: ctx.scope.semester, learnedUnitIds: ctx.scope.learnedUnitIds });
      this.syncChecks();
    }
  },
  async changeStudent(e) { if (this.data.busy) return; const i = Number(e.detail.value); this.setData({ studentIndex: i, studentId: this.data.students[i]._id }); await this.safeScope(); },
  async changeSubject(e) { if (this.data.busy) return; this.setData({ subjectIndex: Number(e.detail.value) }); await this.safeScope(); },
  async safeScope() { try { await this.loadScope(); } catch (e) { this.setData({ error: e.message }); } },
  changeCatalog(e) {
    const index = Number(e.detail.value);
    this.catalogRequestId = null;
    this.setData({ catalogIndex: index, newCatalog: index === 0, catalog: index ? this.availableCatalogs[index - 1] : null,
      learnedUnitIds: [], saved: false }); this.syncChecks();
  },
  input(e) { this.setData({ [e.currentTarget.dataset.field]: e.detail.value, saved: false }); this.catalogRequestId = null; },
  volume(e) { this.setData({ volumeIndex: Number(e.detail.value) }); this.catalogRequestId = null; },
  grade(e) { this.setData({ grade: Number(e.detail.value) + 1 }); this.catalogRequestId = null; },
  verify(e) { this.setData({ verified: e.detail.value.includes('yes') }); this.catalogRequestId = null; },
  unitInput(e) {
    const units = JSON.parse(JSON.stringify(this.data.units)); const { unit, skill } = e.currentTarget.dataset;
    if (skill === undefined) units[unit].name = e.detail.value; else units[unit].skills[skill].name = e.detail.value;
    this.setData({ units }); this.catalogRequestId = null;
  },
  mapPoint(e) {
    const units = JSON.parse(JSON.stringify(this.data.units)); const { unit, skill } = e.currentTarget.dataset;
    const p = this.data.points[Number(e.detail.value)];
    units[unit].skills[skill].knowledgePointIds = p.id ? [p.id] : [];
    units[unit].skills[skill].pointLabel = p.name;
    this.setData({ units }); this.catalogRequestId = null;
  },
  addUnit() { const units = this.data.units.slice(); if (units.length >= 30) return;
    const id = `u${units.length + 1}`; units.push({ id, name: '', skills: [{ id: `${id}_s1`, name: '', knowledgePointIds: [] }] }); this.setData({ units }); this.catalogRequestId = null; },
  addSkill(e) { const units = JSON.parse(JSON.stringify(this.data.units)); const unit = units[Number(e.currentTarget.dataset.unit)];
    if (unit.skills.length >= 30) return; unit.skills.push({ id: `${unit.id}_s${unit.skills.length + 1}`, name: '', knowledgePointIds: [] }); this.setData({ units }); this.catalogRequestId = null; },
  removeUnit(e) {
    if (this.data.units.length <= 1 || this.data.busy) return;
    const units = this.data.units.filter((u, i) => i !== Number(e.currentTarget.dataset.unit));
    this.renumber(units);
  },
  removeSkill(e) {
    if (this.data.busy) return;
    const units = JSON.parse(JSON.stringify(this.data.units)); const unit = units[Number(e.currentTarget.dataset.unit)];
    if (unit.skills.length <= 1) return;
    unit.skills.splice(Number(e.currentTarget.dataset.skill), 1); this.renumber(units);
  },
  renumber(units) {
    units.forEach((u, i) => { u.id = `u${i + 1}`; u.skills.forEach((s, j) => { s.id = `${u.id}_s${j + 1}`; }); });
    this.setData({ units, verified: false }); this.catalogRequestId = null;
  },
  learned(e) { this.setData({ learnedUnitIds: e.detail.value, saved: false }); this.syncChecks(); },
  allUnits() {
    wx.showModal({ title: '确认学习进度', content: '确认本册全部单元都已学过？', success: (r) => {
      if (r.confirm) { this.setData({ learnedUnitIds: this.data.catalog.units.map((u) => u.id), saved: false }); this.syncChecks(); }
    } });
  },
  syncChecks() { if (this.data.catalog) this.setData({ catalog: { ...this.data.catalog, units: this.data.catalog.units.map((u) => ({ ...u, checked: this.data.learnedUnitIds.includes(u.id) })) } }); },
  async save() {
    if (this.data.busy || !this.data.studentId) return;
    this.setData({ busy: true, error: '' });
    try {
      let catalog = this.data.catalog;
      if (this.data.newCatalog) {
        if (!this.data.verified) throw new Error('请对照实际教材核对版次、目录与技能后勾选确认');
        this.catalogRequestId = this.catalogRequestId || storage.makeId('catalog');
        catalog = await api.call('curriculum.save', { requestId: this.catalogRequestId, subject: this.subject(),
          publisher: this.data.publisher, grade: Number(this.data.grade), volume: this.data.volumeIndex ? 'lower' : 'upper',
          edition: this.data.edition, source: this.data.source, verifiedAt: this.data.verifiedAt, verified: true, units: this.data.units });
        this.setData({ catalogs: this.data.catalogs.concat(catalog), catalog, newCatalog: false, learnedUnitIds: [] });
        this.availableCatalogs = this.data.catalogs.filter((c) => c.subject === this.subject());
        this.setData({ catalogLabels: ['新增并核对教材目录'].concat(this.availableCatalogs.map((c) => `${c.publisher} · ${c.edition}`)), catalogIndex: this.availableCatalogs.findIndex((c) => c._id === catalog._id) + 1 });
        this.syncChecks();
      }
      await api.call('scope.save', { studentId: this.data.studentId, subject: this.subject(), catalogId: catalog._id,
        semester: this.data.semester, learnedUnitIds: this.data.learnedUnitIds });
      this.setData({ saved: true });
      wx.showToast({ title: '学习范围已保存', icon: 'success' });
    } catch (e) { this.setData({ error: e.message }); }
    finally { this.setData({ busy: false }); }
  }
});
