const api = require('../../services/api');
const images = require('../../services/image-client');
const storage = require('../../utils/storage');
const knowledge = require('../../services/knowledge-domain');
const studyDomain = require('../../services/study-domain');

const SUBJECT_OPTIONS = [
  { value: 'chinese', label: '语文' },
  { value: 'math', label: '数学' }
];
const QUESTION_TYPES = ['选择题', '填空题', '计算题', '应用题', '阅读题', '作文题', '其他'];
const DIFFICULTIES = [
  { value: 'easy', label: '基础' },
  { value: 'normal', label: '一般' },
  { value: 'hard', label: '提高' }
];
const MASTERY_OPTIONS = [
  { value: 'new', label: '待复习' },
  { value: 'reviewing', label: '复习中' },
  { value: 'familiar', label: '较熟悉' },
  { value: 'mastered', label: '已掌握' }
];
const OCR_TERMINAL_CODES = ['FILE_INVALID', 'NOT_FOUND', 'VALIDATION_ERROR', 'CONFLICT',
  'AI_NOT_CONFIGURED', 'OCR_NOT_CONFIGURED', 'INVALID_AI_OUTPUT', 'OCR_EMPTY', 'OCR_TOO_LONG',
  'OCR_AUTH_FAILED', 'OCR_RATE_LIMITED', 'FORBIDDEN'];

Page({
  data: {
    questionId: '',
    isEditing: false,
    students: [],
    studentLabels: [],
    studentIndex: 0,
    subjectOptions: SUBJECT_OPTIONS,
    subjectIndex: 0,
    questionTypes: ['不指定'].concat(QUESTION_TYPES),
    questionTypeIndex: 0,
    difficulties: DIFFICULTIES,
    difficultyIndex: 1,
    masteryOptions: MASTERY_OPTIONS,
    masteryIndex: 0,
    questionText: '',
    chapter: '',
    studentAnswer: '',
    correctAnswer: '',
    errorReason: '',
    knowledgePoints: '',
    studyClassification: { status: 'unclassified' }, studyScope: null, studyCatalog: null, studySkills: [],
    studySelectedIds: [], studyEvidence: '', studyError: '', errorOptions: [{ id: '', name: '错因待确认' }].concat(studyDomain.reasons),
    errorIndex: 0, errorCategory: '', errorCategoryConfirmed: false, requiresFigure: false, figureIndependentConfirmed: false,
    knowledgePointIds: [], knowledgeOptions: knowledge.list('chinese'), knowledgePickerIndex: 0,
    selectedKnowledge: [], knowledgeReviewStatus: 'unclassified',
    analysis: '',
    formError: '',
    loading: true,
    saving: false,
    cloudMode: false, sourceFileId: '', imageUrl: '', imageError: '', imageBusy: false,
    photoAiMode: false, ocrFields: null, ocrWarning: '', candidateSubjectIndex: 0, candidateTypeIndex: 0,
    uploadProgress: 0, uploadPending: false, ocrBusy: false, ocrUncertain: false,
    ocrStatus: '', ocrError: '', ocrText: '', candidateTaskId: '', candidateProvider: '',
    ocrTaskId: '', ocrReviewed: false, questionVersion: 1
  },

  onLoad(options) {
    this.saveRequestId = storage.makeId('question');
    this.setData({ questionId: options.id || '', isEditing: Boolean(options.id),
      initialStudentId: options.studentId || '', cloudMode: images.cloudEnabled(),
      photoAiMode: Boolean(images.localAiEnabled && images.localAiEnabled()) });
    this.loadForm(options.id || '', options.studentId || '');
  },

  loadForm(questionId, initialStudentId) {
    Promise.all([
      api.call('student.list'),
      api.call('user.bootstrap'),
      questionId ? api.call('question.detail', { questionId }) : Promise.resolve(null)
    ]).then(([students, overview, question]) => {
      const selectedStudentId = question ? question.studentId : (initialStudentId || (overview.user && overview.user.currentStudentId || ''));
      const studentIndex = Math.max(0, students.findIndex((item) => item._id === selectedStudentId));
      const nextData = {
        students,
        studentLabels: students.map((item) => item.name),
        studentIndex,
        loading: false
      };
      if (question) Object.assign(nextData, questionToForm(question, students));
      this.setData(nextData);
      this.refreshKnowledge();
      this.loadStudy();
      if (nextData.sourceFileId) {
        this.refreshImage();
        this.ocrRequest = wx.getStorageSync(`ocr_recovery_${nextData.sourceFileId}`) || null;
        if (this.ocrRequest && this.ocrRequest.fileId === nextData.sourceFileId) this.recoverOcr();
      }
    }).catch((error) => {
      this.setData({ loading: false, formError: error.message || '加载失败' });
    });
  },

  onInput(event) {
    const field = event.currentTarget.dataset.field;
    this.setData({ [field]: event.detail.value, formError: '' });
    if (field === 'knowledgePoints') {
      this.setData({ knowledgePointIds: [], selectedKnowledge: [], knowledgeReviewStatus: 'unclassified' });
    }
    if (field === 'questionText' && this.data.studyClassification.catalogId) {
      this.setData({ studyClassification: Object.assign({}, this.data.studyClassification, { status: 'pending' }),
        figureIndependentConfirmed: false });
    }
  },

  onStudentChange(event) {
    if (this.data.ocrBusy || this.data.ocrUncertain) return;
    this.setData({ studentIndex: Number(event.detail.value), formError: '' });
    this.resetStudy(); this.loadStudy();
  },

  onSubjectChange(event) {
    if (this.data.ocrBusy || this.data.ocrUncertain) return;
    this.setData({ subjectIndex: Number(event.detail.value), formError: '',
      knowledgePoints: '', knowledgePointIds: [], knowledgeReviewStatus: 'unclassified' });
    this.refreshKnowledge();
    this.resetStudy(); this.loadStudy();
  },

  resetStudy() { this.setData({ studyClassification: { status: 'unclassified' }, studySelectedIds: [], studyEvidence: '', studyError: '' }); },
  async loadStudy() {
    if (!api.call) return;
    const student = this.data.students[this.data.studentIndex]; if (!student) return;
    const key = `${student._id}:${this.data.subjectIndex}`; this.studyLoadKey = key;
    try {
      const ctx = await api.call('scope.current', { studentId: student._id, subject: SUBJECT_OPTIONS[this.data.subjectIndex].value });
      if (this.studyLoadKey !== key || !ctx) return;
      const classification = this.data.studyClassification;
      const same = !!ctx.scope && classification.catalogId === ctx.scope.catalogId && classification.semester === ctx.scope.semester;
      this.setData({ studyScope: ctx.scope, studyCatalog: ctx.catalog,
        studySelectedIds: same ? classification.skillIds || [] : [],
        historicalStudy: !!classification.catalogId && !same,
        studySkills: studyDomain.skills(ctx.catalog).map((s) => ({ ...s, checked: same && (classification.skillIds || []).includes(s.id),
          learned: ctx.scope.learnedUnitIds.includes(s.unitId) })), studyError: '' });
    } catch (e) { this.setData({ studyError: e.message || '学习范围加载失败' }); }
  },
  chooseStudySkills(event) {
    const values = event.detail.value;
    const chosen = (this.data.studySelectedIds || []).filter((id) => values.includes(id));
    values.forEach((id) => { if (!chosen.includes(id)) chosen.push(id); });
    if (chosen.length > 8) { this.setData({ studyError: '最多选择8个必要技能' }); return; }
    const first = this.data.studySkills.find((s) => s.id === chosen[0]);
    this.setData({ studySelectedIds: chosen, historicalStudy: false,
      studySkills: this.data.studySkills.map((s) => ({ ...s, checked: chosen.includes(s.id) })), studyClassification: first ? {
      catalogId: this.data.studyCatalog._id, catalogVersion: this.data.studyCatalog.version,
      semester: this.data.studyScope.semester, unitId: first.unitId, skillIds: chosen, status: 'pending', evidence: this.data.studyEvidence
    } : { status: 'unclassified' }, studyError: '' });
  },
  studyEvidenceInput(event) {
    this.setData({ studyEvidence: event.detail.value, studyClassification: Object.assign({}, this.data.studyClassification,
      { evidence: event.detail.value, status: this.data.studyClassification.catalogId ? 'pending' : 'unclassified' }) });
  },
  confirmStudy() {
    if (this.data.ocrBusy || this.data.ocrUncertain || this.data.saving) return;
    if (this.data.studyClassification.skillIds && this.data.studyClassification.skillIds.length) {
      this.setData({ studyClassification: Object.assign({}, this.data.studyClassification, { status: 'confirmed' }) });
    }
  },
  async suggestStudy() {
    const student = this.data.students[this.data.studentIndex]; if (!student) return;
    try {
      const ctx = await api.call('classification.candidates', { studentId: student._id,
        subject: SUBJECT_OPTIONS[this.data.subjectIndex].value, knowledgePointIds: this.data.knowledgePointIds });
      this.setData({ studySuggestions: ctx.candidates, studyError: ctx.candidates.length ? '' : '未匹配到候选技能，请对照题干手动选择' });
    } catch (e) { this.setData({ studyError: e.message }); }
  },
  errorCategoryChange(event) { const index = Number(event.detail.value);
    this.setData({ errorIndex: index, errorCategory: this.data.errorOptions[index].id, errorCategoryConfirmed: index > 0 }); },
  figureChange(event) { this.setData({ requiresFigure: event.detail.value, figureIndependentConfirmed: false }); },
  figureConfirmed(event) { this.setData({ figureIndependentConfirmed: event.detail.value.includes('yes') }); },
  openScope() { const student = this.data.students[this.data.studentIndex]; if (student) wx.navigateTo({ url: `/pages/scope/index?studentId=${encodeURIComponent(student._id)}` }); },
  onShow() { if (this.data.students.length) this.loadStudy(); },

  refreshKnowledge() {
    const points = knowledge.list(SUBJECT_OPTIONS[this.data.subjectIndex].value);
    this.setData({ knowledgeOptions: [{ id: '', label: '选择知识点' }].concat(points.map((point) => Object.assign({}, point,
      { label: `${point.domain} / ${point.category} / ${point.name}` }))), knowledgePickerIndex: 0,
    selectedKnowledge: this.data.knowledgePointIds.map((id) => points.find((point) => point.id === id)).filter(Boolean) });
  },

  selectKnowledge(event) {
    if (this.data.saving || this.data.ocrBusy || this.data.ocrUncertain) return;
    const point = this.data.knowledgeOptions[Number(event.detail.value)];
    if (!point || !point.id || this.data.knowledgePointIds.includes(point.id)) return;
    if (this.data.knowledgePointIds.length >= 4) {
      this.setData({ formError: '每道题最多选择4个知识点' }); return;
    }
    this.setKnowledge(this.data.knowledgePointIds.concat(point.id));
  },

  removeKnowledge(event) {
    if (this.data.saving || this.data.ocrBusy || this.data.ocrUncertain) return;
    this.setKnowledge(this.data.knowledgePointIds.filter((id) => id !== event.currentTarget.dataset.id));
  },

  setKnowledge(ids) {
    const normalized = knowledge.normalize({ knowledgePointIds: ids, knowledgeReviewStatus: 'confirmed' },
      SUBJECT_OPTIONS[this.data.subjectIndex].value, { strict: true });
    this.setData(Object.assign({}, normalized, { formError: '' }));
    this.refreshKnowledge();
  },

  confirmKnowledge() {
    if (this.data.saving || this.data.ocrBusy || this.data.ocrUncertain) return;
    if (this.data.knowledgePointIds.length) this.setData({ knowledgeReviewStatus: 'confirmed' });
  },

  choosePhoto(event) {
    if (this.data.imageBusy || this.data.ocrBusy || this.data.ocrUncertain || this.data.saving) return;
    this.setData({ imageBusy: true, imageError: '', uploadProgress: 0 });
    images.choose(event.currentTarget.dataset.source).then((selection) => {
      this.pendingImage = { selection, requestId: storage.makeId('upload'), state: {} };
      this.ocrRequest = null;
      this.setData({ imageUrl: selection.path, sourceFileId: '', uploadPending: true,
        ocrText: '', ocrFields: null, ocrWarning: '', candidateTaskId: '', ocrTaskId: '', ocrReviewed: false, ocrStatus: '', ocrError: '' });
      return this.uploadImage();
    }).catch((error) => {
      if (!/cancel/.test(error.errMsg || '')) this.setData({ imageError: error.message || error.errMsg || '无法选择图片，请检查相册或相机权限' });
    }).finally(() => this.setData({ imageBusy: false }));
  },

  uploadImage() {
    const pending = this.pendingImage;
    return images.upload(pending.selection, { requestId: pending.requestId, state: pending.state,
      onProgress: (value) => this.setData({ uploadProgress: value }) }).then((file) => {
      this.setData({ sourceFileId: file._id, uploadPending: false, imageError: '' });
      this.pendingImage = null;
      return this.refreshImage();
    });
  },

  retryUpload() {
    if (!this.pendingImage || this.data.imageBusy || this.data.saving) return;
    this.setData({ imageBusy: true, imageError: '' });
    this.uploadImage().catch((error) => this.setData({ imageError: error.message || error.errMsg || '上传失败，请重试' }))
      .finally(() => this.setData({ imageBusy: false }));
  },

  refreshImage() {
    const fileId = this.data.sourceFileId;
    return api.call('file.access', { fileId }).then((result) => {
      if (this.data.sourceFileId === fileId) this.setData({ imageUrl: result.url, imageError: '' });
    }).catch((error) => {
      if (this.data.sourceFileId === fileId) this.setData({ imageError: error.message || '原图暂时无法预览' });
    });
  },

  onImageError(event) {
    if (event.currentTarget.dataset.src !== this.data.imageUrl) return;
    this.setData({ imageUrl: '', imageError: '原图加载失败，请重新加载或重新选择图片；仍可手动录入题目' });
  },

  retryImage() {
    if (this.data.sourceFileId && !this.data.imageBusy) return this.refreshImage();
  },

  previewImage() {
    const preview = () => wx.previewImage({ urls: [this.data.imageUrl],
      fail: () => this.setData({ imageError: '原图暂时无法预览，请重新加载或重新选择图片' }) });
    if (!this.data.sourceFileId) {
      if (this.data.imageUrl) preview();
      return;
    }
    this.refreshImage().then(() => {
      if (!this.data.imageError && this.data.imageUrl) preview();
    });
  },

  removeImage() {
    if (this.data.imageBusy || this.data.ocrBusy || this.data.ocrUncertain || this.data.saving) return;
    wx.showModal({ title: '移除原图', content: '确认从这道错题中移除原图？', success: (result) => {
      if (!result.confirm) return;
      this.pendingImage = null;
      this.ocrRequest = null;
      this.setData({ sourceFileId: '', imageUrl: '', imageError: '', uploadPending: false,
        ocrTaskId: '', ocrReviewed: false, ocrText: '', ocrFields: null, ocrWarning: '', candidateTaskId: '', ocrError: '', ocrStatus: '' });
    } });
  },

  recognizeImage() {
    if (!this.data.sourceFileId || this.data.imageBusy || this.data.ocrBusy || this.data.saving) return;
    if (this.data.ocrUncertain) { this.recoverOcr(); return; }
    const start = () => {
      this.ocrRequest = { fileId: this.data.sourceFileId, subject: SUBJECT_OPTIONS[this.data.subjectIndex].value,
        studentId: (this.data.students[this.data.studentIndex] || {})._id,
        grade: (this.data.students[this.data.studentIndex] || {}).grade, requestId: storage.makeId('ocr') };
      wx.setStorageSync(`ocr_recovery_${this.data.sourceFileId}`, this.ocrRequest);
      this.setData({ ocrBusy: true, ocrError: '', ocrStatus: '正在识别',
        ocrText: '', ocrFields: null, ocrWarning: '', candidateTaskId: '' });
      api.call('ocr.recognize', this.ocrRequest).then((task) => this.acceptTask(task))
        .catch((error) => this.ocrFailure(error)).finally(() => this.setData({ ocrBusy: false }));
    };
    if (this.data.cloudMode || this.data.photoAiMode) {
      this.setData({ ocrBusy: true });
      wx.showModal({ title: '图片文字识别', content: this.data.photoAiMode
        ? '原图将通过电脑端发送至配置的识别服务；识别文字将交给 AI 分析知识点。确认继续？'
        : '原图将提交至腾讯云文字识别服务。请确认图片可用于识别。',
        success: (result) => { if (result.confirm) start(); else this.setData({ ocrBusy: false }); },
        fail: () => this.setData({ ocrBusy: false }) });
    }
    else start();
  },

  recoverOcr() {
    if (!this.ocrRequest || this.data.ocrBusy) return;
    this.setData({ ocrBusy: true, ocrError: '' });
    api.call('task.get', { type: 'ocr', requestId: this.ocrRequest.requestId }).then((task) => this.acceptTask(task)).catch((error) => {
      if (error.code === 'NOT_FOUND') {
        // Reuse the original identifier even if the initial request arrives after this query.
        return api.call('ocr.recognize', this.ocrRequest).then((task) => this.acceptTask(task))
          .catch((failure) => this.ocrFailure(failure));
      }
      else this.ocrFailure(error);
    }).finally(() => this.setData({ ocrBusy: false }));
  },

  ocrFailure(error) {
    const message = error.message || error.errMsg || '识别请求失败';
    if (OCR_TERMINAL_CODES.includes(error.code)) {
      wx.removeStorageSync(`ocr_recovery_${this.data.sourceFileId}`);
      this.setData({ ocrUncertain: false, ocrStatus: '识别失败', ocrError: message });
      return;
    }
    this.setData({ ocrUncertain: true, ocrStatus: '等待查询',
      ocrError: `${message}。原任务结果尚未确认，请恢复连接后查询原任务；仍可手动保存` });
  },

  acceptTask(task) {
    if (task.status === 'completed') {
      this.ocrStudyRef = task.studyRef || null;
      wx.removeStorageSync(`ocr_recovery_${this.data.sourceFileId}`);
      const fields = task.result.fields || null;
      this.setData({ ocrUncertain: false, ocrStatus: task.result.provider === 'demo' ? '演示结果（非图片识别）' : '识别完成 · 待校对',
        ocrText: task.result.text, ocrFields: fields, ocrWarning: task.result.warning || '', candidateTaskId: task._id,
        candidateSubjectIndex: fields ? Math.max(0, SUBJECT_OPTIONS.findIndex((item) => item.value === fields.subject)) : 0,
        candidateTypeIndex: fields ? Math.max(0, this.data.questionTypes.indexOf(fields.questionType)) : 0,
        candidateProvider: task.result.provider, ocrError: '' });
    } else if (task.status === 'failed') {
      wx.removeStorageSync(`ocr_recovery_${this.data.sourceFileId}`);
      this.setData({ ocrUncertain: false, ocrStatus: '识别失败', ocrError: task.error });
    } else {
      this.setData({ ocrUncertain: true, ocrStatus: '识别进行中', ocrError: '任务仍在运行，请稍后查询' });
    }
  },

  changeOcrText(event) { this.setData({ ocrText: event.detail.value }); },

  changeOcrField(event) {
    const field = event.currentTarget.dataset.field;
    if (!this.data.ocrFields || !['chapter', 'knowledgePoints'].includes(field)) return;
    this.setData({ ocrFields: Object.assign({}, this.data.ocrFields, { [field]: event.detail.value },
      field === 'knowledgePoints' ? { knowledgePointIds: [], knowledgeReviewStatus: 'unclassified' } : {}) });
  },

  changeOcrSubject(event) {
    const index = Number(event.detail.value);
    if (!this.data.ocrFields || !SUBJECT_OPTIONS[index]) return;
    const changed = this.data.ocrFields.subject !== SUBJECT_OPTIONS[index].value;
    this.setData({ candidateSubjectIndex: index,
      ocrFields: Object.assign({}, this.data.ocrFields, { subject: SUBJECT_OPTIONS[index].value }) });
    if (!changed) return;
    this.setData({ ocrFields: Object.assign({}, this.data.ocrFields, {
      knowledgePointIds: [], knowledgeReviewStatus: 'unclassified' }) });
  },

  changeOcrType(event) {
    const index = Number(event.detail.value);
    if (!this.data.ocrFields || !this.data.questionTypes[index]) return;
    this.setData({ candidateTypeIndex: index,
      ocrFields: Object.assign({}, this.data.ocrFields, { questionType: index ? this.data.questionTypes[index] : '' }) });
  },

  applyOcr() {
    if (!this.data.ocrText.trim() || this.data.ocrBusy || this.data.saving) return;
    if (this.data.ocrUncertain || !this.data.candidateTaskId) return;
    const fields = this.data.ocrFields;
    const changes = { questionText: this.data.ocrText, ocrTaskId: this.data.candidateTaskId,
      ocrReviewed: true, ocrStatus: fields ? '已校对并填入题目和分类' : '已校对并填入题目' };
    if (fields) Object.assign(changes, {
      subjectIndex: this.data.candidateSubjectIndex, questionTypeIndex: this.data.candidateTypeIndex,
      chapter: fields.chapter, knowledgePoints: fields.knowledgePoints,
      knowledgePointIds: fields.knowledgePointIds || [], knowledgeReviewStatus: fields.knowledgePointIds && fields.knowledgePointIds.length ? 'pending' : 'unclassified'
    });
    const apply = () => {
      this.setData(changes); this.refreshKnowledge(); this.resetStudy();
      Promise.resolve(this.loadStudy()).then(() => {
        const candidate = fields && fields.textbookCandidate;
        const ref = this.ocrStudyRef; const scope = this.data.studyScope;
        if (!candidate || !ref || !scope || ref.catalogId !== scope.catalogId || ref.semester !== scope.semester) return;
        const selected = candidate.skillIds || [];
        if (!selected.length || selected.some((id) => !this.data.studySkills.some((s) => s.id === id))) return;
        this.setData({ studyEvidence: candidate.evidence || '' });
        this.chooseStudySkills({ detail: { value: selected } });
      });
    };
    const overwrites = ['questionText', 'chapter', 'knowledgePoints'].some((key) =>
      changes[key] !== undefined && this.data[key].trim() && changes[key] !== this.data[key])
      || fields && (changes.subjectIndex !== this.data.subjectIndex
        || this.data.questionTypeIndex > 0 && changes.questionTypeIndex !== this.data.questionTypeIndex);
    if (overwrites) {
      wx.showModal({ title: '替换已有内容', content: fields ? '确认用校对后的题目和知识点分类替换表单中的对应内容？'
        : '题目已有文字，确认用校对后的识别文本替换？', success: (result) => { if (result.confirm) apply(); } });
    } else apply();
  },

  onQuestionTypeChange(event) {
    this.setData({ questionTypeIndex: Number(event.detail.value), formError: '' });
  },

  onDifficultyChange(event) {
    this.setData({ difficultyIndex: Number(event.detail.value), formError: '' });
  },

  onMasteryChange(event) {
    this.setData({ masteryIndex: Number(event.detail.value), formError: '' });
  },

  saveQuestion() {
    if (this.data.saving || this.data.loading || this.data.imageBusy || this.data.ocrBusy) return;
    if (this.data.uploadPending) { this.setData({ formError: '请重试图片上传，或移除图片后保存' }); return; }
    if (!this.data.students.length) {
      this.setData({ formError: '请先添加学生档案' });
      return;
    }
    if (!String(this.data.questionText || '').trim()) {
      this.setData({ formError: '请输入题目内容' });
      return;
    }
    const payload = {
      studentId: this.data.students[this.data.studentIndex]._id,
      subject: SUBJECT_OPTIONS[this.data.subjectIndex].value,
      questionType: this.data.questionTypeIndex ? this.data.questionTypes[this.data.questionTypeIndex] : '',
      difficulty: DIFFICULTIES[this.data.difficultyIndex].value,
      mastery: MASTERY_OPTIONS[this.data.masteryIndex].value,
      questionText: this.data.questionText,
      chapter: this.data.chapter,
      studentAnswer: this.data.studentAnswer,
      correctAnswer: this.data.correctAnswer,
      errorReason: this.data.errorReason,
      knowledgePoints: this.data.knowledgePoints,
      analysis: this.data.analysis,
      studyClassification: this.data.studyClassification, errorCategory: this.data.errorCategory,
      errorCategoryConfirmed: this.data.errorCategoryConfirmed, requiresFigure: this.data.requiresFigure,
      figureIndependentConfirmed: this.data.figureIndependentConfirmed,
      knowledgePointIds: this.data.knowledgePointIds, knowledgeReviewStatus: this.data.knowledgeReviewStatus,
      sourceFileId: this.data.sourceFileId, ocrTaskId: this.data.ocrTaskId, ocrReviewed: this.data.ocrReviewed
    };
    const action = this.data.isEditing ? 'question.update' : 'question.create';
    if (this.data.isEditing) Object.assign(payload, { questionId: this.data.questionId, expectedVersion: this.data.questionVersion });
    else payload.requestId = this.saveRequestId;
    this.setData({ saving: true, formError: '' });
    const persist = () => api.call(action, payload);
    const check = !this.data.isEditing ? api.call('question.duplicates', payload).then((duplicates) => {
      if (!duplicates || !duplicates.length) return persist();
      return new Promise((resolve, reject) => wx.showModal({ title: '发现疑似重复错题', content: `已有${duplicates.length}道相同题干，是否仍另存一道？`,
        success: (r) => { if (r.confirm) persist().then(resolve, reject); else reject(new Error('已取消重复录入')); }, fail: reject }));
    }) : persist();
    check.then(() => {
      wx.showToast({ title: this.data.isEditing ? '已更新' : '已保存', icon: 'success' });
      setTimeout(() => wx.navigateBack(), 350);
    }).catch((error) => {
      this.setData({ saving: false, formError: error.message || '保存失败' });
    });
  }
});

function questionToForm(question, students) {
  const classified = knowledge.normalize(question, question.subject);
  const difficultyIndex = Math.max(0, DIFFICULTIES.findIndex((item) => item.value === question.difficulty));
  const masteryIndex = Math.max(0, MASTERY_OPTIONS.findIndex((item) => item.value === question.mastery));
  const questionTypeIndex = Math.max(0, ['不指定'].concat(QUESTION_TYPES).findIndex((item) => item === question.questionType));
  return {
    studentIndex: Math.max(0, students.findIndex((item) => item._id === question.studentId)),
    subjectIndex: Math.max(0, SUBJECT_OPTIONS.findIndex((item) => item.value === question.subject)),
    questionTypeIndex,
    difficultyIndex,
    masteryIndex,
    questionText: question.questionText || '',
    chapter: question.chapter || '',
    studentAnswer: question.studentAnswer || '',
    correctAnswer: question.correctAnswer || '',
    errorReason: question.errorReason || '',
    knowledgePoints: question.knowledgePoints || '',
    studyClassification: question.studyClassification || { status: 'unclassified' },
    studySelectedIds: question.studyClassification && question.studyClassification.skillIds || [],
    studyEvidence: question.studyClassification && question.studyClassification.evidence || '',
    errorCategory: question.errorCategory || '', errorCategoryConfirmed: question.errorCategoryConfirmed === true,
    errorIndex: Math.max(0, studyDomain.reasons.findIndex((r) => r.id === question.errorCategory) + 1),
    requiresFigure: question.requiresFigure === true, figureIndependentConfirmed: question.figureIndependentConfirmed === true,
    knowledgePointIds: classified.knowledgePointIds,
    knowledgeReviewStatus: question.knowledgeReviewStatus === 'confirmed' && classified.knowledgePointIds.length
      ? 'confirmed' : classified.knowledgeReviewStatus,
    analysis: question.analysis || '',
    sourceFileId: question.sourceFileId || '', ocrTaskId: question.ocrTaskId || '',
    ocrReviewed: question.ocrReviewed === true, questionVersion: question.version || 1
  };
}
