const d = require('./study-domain');
const { error, requestId } = require('./image-domain');
const exportRules = require('./export-domain');
const clone = (value) => JSON.parse(JSON.stringify(value));

function createService(repo) {
  async function owned(tx, table, user, id) {
    const row = await tx.get(table, id);
    if (!row || row.ownerId !== user._id) throw error('NOT_FOUND', '记录不存在或无权访问');
    return row;
  }
  async function context(tx, user, data) {
    const head = await tx.get('study_scope_heads', repo.id(user._id, `current:${data.studentId}:${data.subject}`));
    const scopes = head ? [] : await tx.list('study_scopes', user._id);
    const scope = head ? await owned(tx, 'study_scopes', user, head.scopeId)
      : scopes.find((s) => s.studentId === data.studentId && s.subject === data.subject && s.active);
    const catalog = scope ? await owned(tx, 'textbook_catalogs', user, scope.catalogId) : null;
    return { scope: scope || null, catalog };
  }
  async function state(tx, user) {
    const [questions, records, generated, paperRecords] = await Promise.all(['wrong_questions', 'practice_records', 'generated_questions', 'paper_results'].map((t) => tx.list(t, user._id)));
    return { questions, records: records.concat(paperRecords), generated };
  }
  async function validate(tx, user, data) {
    const extra = d.questionExtras(data);
    const c = extra.studyClassification;
    const catalog = c.catalogId ? await owned(tx, 'textbook_catalogs', user, c.catalogId) : null;
    if (catalog && catalog.subject !== data.subject) throw error('VALIDATION_ERROR', '教材学科与题目不一致');
    extra.studyClassification = d.classification(c, catalog);
    return extra;
  }
  async function preview(tx, user, data) {
    await owned(tx, 'students', user, data.studentId);
    if (!['math', 'chinese'].includes(data.subject)) throw error('VALIDATION_ERROR', '请选择学科');
    if (data.from) d.date(data.from);
    if (data.to) d.date(data.to);
    if (data.from && data.to && data.from > data.to) throw error('VALIDATION_ERROR', '开始日期不能晚于结束日期');
    const ctx = await context(tx, user, data);
    const source = await state(tx, user);
    const count = data.count === undefined ? 5 : Number(data.count);
    if (!Number.isInteger(count) || count < 1 || count > 20) throw error('VALIDATION_ERROR', '题量应为1至20道');
    const selected = d.filtered(source.questions, data).filter((q) => d.inDates(d.dateOf(q.createdAt), data));
    const only = data.onlyQuestionIds === undefined ? null : d.ids(data.onlyQuestionIds, 20);
    const candidates = selected.filter((q) => (!only || only.includes(q._id)) && (!data.pendingOnly || d.range(q, ctx.scope, ctx.catalog) === 'unknown')
      && (!data.groupId || d.groupKey(q, data.view || 'unit', ctx.scope, ctx.catalog) === data.groupId));
    const excluded = { scope: 0, figure: 0 };
    const available = candidates.filter((q) => {
      if ((q.requiresFigure || /(?:如图|下图|看图|图中)/.test(q.questionText)) && !q.figureIndependentConfirmed) { excluded.figure += 1; return false; }
      if (d.range(q, ctx.scope, ctx.catalog) !== 'learned' && data.allowOutside !== true) { excluded.scope += 1; return false; }
      return true;
    });
    const history = (id) => source.records.filter((r) => r.questionKind === 'original' && r.questionId === id && r.status !== 'draft'
      && !['unfilled', 'not_done', ''].includes(r.resultStatus))
      .sort((a, b) => (b.performedOn || '').localeCompare(a.performedOn || '') || new Date(b.submittedAt) - new Date(a.submittedAt));
    const priority = (q) => { const r = history(q._id); return !r.length ? 0 : r[0].resultStatus === 'wrong' ? 1 : 2; };
    available.sort((a, b) => priority(a) - priority(b) || Number(b.createdAt) - Number(a.createdAt));
    const unique = [...new Map(available.map((q) => [q._id, q])).values()];
    const chosen = unique.slice(0, count);
    for (const question of chosen) {
      const current = await owned(tx, 'wrong_questions', user, question._id);
      if (JSON.stringify(current) !== JSON.stringify(question)) throw error('CONFLICT', '题目正在修改，请重新预览');
    }
    const previewToken = JSON.stringify([ctx.scope && [ctx.scope._id, ctx.scope.version], ctx.catalog && [ctx.catalog._id, ctx.catalog.version],
      chosen.map((q) => [q._id, q.version || 1, q.updatedAt || q.createdAt])]);
    return { ...ctx, previewToken, available: unique.length, requested: count, excluded,
      questions: chosen.map((q) => ({ ...q, rangeStatus: d.range(q, ctx.scope, ctx.catalog),
        rangeLabel: d.rangeLabels[d.range(q, ctx.scope, ctx.catalog)] })) };
  }
  async function execute(tx, user, action, data) {
    if (action === 'classification.validate') return validate(tx, user, data);
    if (action === 'student.studyRelated') return (await tx.list('review_papers', user._id)).some((p) => p.studentId === data.studentId);
    if (action === 'trial.summary') {
      const events = await tx.list('trial_events', user._id);
      return { count: events.length, steps: [...new Set(events.map((e) => e.step))].map((step) => ({ step,
        count: events.filter((e) => e.step === step).length,
        totalDurationMs: events.filter((e) => e.step === step).reduce((n, e) => n + e.durationMs, 0) })) };
    }
    if (action === 'curriculum.list') return tx.list('textbook_catalogs', user._id);
    if (action === 'curriculum.save') {
      const fields = d.catalogFields(data);
      const id = repo.id(user._id, `catalog:${requestId(data.requestId)}`);
      const previous = await tx.get('textbook_catalogs', id);
      const fingerprint = JSON.stringify(fields);
      if (previous) {
        if (previous.fingerprint !== fingerprint) throw error('CONFLICT', '目录已保存，请为修改后的目录创建新版本');
        return previous;
      }
      const row = { ...fields, _id: id, ownerId: user._id, version: 1, fingerprint, createdAt: Date.now() };
      await tx.put('textbook_catalogs', row);
      return row;
    }
    if (action === 'scope.list') return (await tx.list('study_scopes', user._id)).filter((s) => !data.studentId || s.studentId === data.studentId);
    if (action === 'scope.current') return context(tx, user, data);
    if (action === 'scope.save') {
      await owned(tx, 'students', user, data.studentId);
      const catalog = await owned(tx, 'textbook_catalogs', user, data.catalogId);
      if (!catalog.verified || catalog.subject !== data.subject) throw error('VALIDATION_ERROR', '请先核对当前学科的教材目录');
      const learnedUnitIds = d.ids(data.learnedUnitIds || [], 30);
      if (learnedUnitIds.some((id) => !catalog.units.some((unit) => unit.id === id))) throw error('VALIDATION_ERROR', '已学单元不在教材目录中');
      const semester = d.text(data.semester, '学期', 40);
      const id = repo.id(user._id, `scope:${data.studentId}:${data.subject}:${semester}:${catalog._id}`);
      const all = await tx.list('study_scopes', user._id);
      for (const s of all.filter((s) => s.studentId === data.studentId && s.subject === data.subject && s.active && s._id !== id)) {
        await tx.put('study_scopes', { ...s, active: false });
      }
      const previous = await tx.get('study_scopes', id);
      if (data.expectedVersion !== undefined && data.expectedVersion !== (previous ? previous.version : 0)) throw error('CONFLICT', '学习范围已更新，请刷新');
      const scope = { _id: id, ownerId: user._id, studentId: data.studentId, subject: data.subject, semester,
        catalogId: catalog._id, catalogVersion: catalog.version, learnedUnitIds, active: true,
        version: (previous ? previous.version : 0) + 1, updatedAt: Date.now() };
      await tx.put('study_scopes', scope);
      await tx.put('study_scope_heads', { _id: repo.id(user._id, `current:${data.studentId}:${data.subject}`), ownerId: user._id, scopeId: id });
      return scope;
    }
    if (action === 'question.duplicates') {
      const text = String(data.questionText || '').replace(/\s+/g, '');
      return (await tx.list('wrong_questions', user._id)).filter((q) => !q.deletedAt && q.studentId === data.studentId
        && q.subject === data.subject && q._id !== data.questionId && q.questionText.replace(/\s+/g, '') === text);
    }
    if (action === 'classification.candidates') {
      const ctx = await context(tx, user, data);
      const points = d.ids(data.knowledgePointIds || [], 4);
      if (!ctx.catalog || !ctx.catalog.verified) return { ...ctx, candidates: [] };
      return { ...ctx, candidates: d.skills(ctx.catalog).filter((s) => s.knowledgePointIds.some((id) => points.includes(id)))
        .map((s) => ({ ...s, learned: ctx.scope.learnedUnitIds.includes(s.unitId),
          evidence: '通用知识点与教材技能映射匹配；需对照题干人工确认' })) };
    }
    if (action === 'classification.batch') {
      const questionIds = d.ids(data.questionIds, 20);
      if (!questionIds.length || data.confirm !== true) throw error('VALIDATION_ERROR', '请预览并确认需要修改的题目');
      const rows = [];
      for (const id of questionIds) {
        const q = await owned(tx, 'wrong_questions', user, id);
        if (q.deletedAt || q.studentId !== data.studentId || q.subject !== data.subject) throw error('VALIDATION_ERROR', '批量分类不能跨学生或学科');
        if (!data.versions || data.versions[id] !== (q.version || 1)) throw error('CONFLICT', '题目已修改，请重新校对');
        rows.push({ ...q, ...await validate(tx, user, { ...q, studyClassification: data.studyClassification }),
          version: (q.version || 1) + 1, updatedAt: Date.now() });
      }
      for (const q of rows) await tx.put('wrong_questions', q);
      return rows;
    }
    if (action === 'dashboard.get') {
      await owned(tx, 'students', user, data.studentId);
      if (data.from) d.date(data.from);
      if (data.to) d.date(data.to);
      if (data.from && data.to && data.from > data.to) throw error('VALIDATION_ERROR', '开始日期不能晚于结束日期');
      const ctx = await context(tx, user, data);
      return { ...ctx, ...d.aggregate(await state(tx, user), data, ctx.scope, ctx.catalog) };
    }
    if (action === 'paper.preview') return preview(tx, user, data);
    if (action === 'paper.create') {
      const id = repo.id(user._id, `paper:${requestId(data.requestId)}`);
      const fingerprint = JSON.stringify({ studentId: data.studentId, subject: data.subject, view: data.view || 'unit',
        groupId: data.groupId || '', count: Number(data.count || 5), from: data.from || '', to: data.to || '',
        allowOutside: data.allowOutside === true, pendingOnly: data.pendingOnly === true, previewToken: data.previewToken,
        title: data.title || '错题复习', questionIds: data.questionIds || [], onlyQuestionIds: data.onlyQuestionIds || [] });
      const existing = await tx.get('review_papers', id);
      if (existing) {
        if (existing.fingerprint !== fingerprint) throw error('CONFLICT', '组卷编号已用于其他设置');
        return existing;
      }
      const result = await preview(tx, user, data);
      const expected = d.ids(data.questionIds || [], 20);
      if (data.previewToken !== result.previewToken) throw error('CONFLICT', '题目内容或学习范围已变，请重新预览');
      if (!expected.length || JSON.stringify(expected) !== JSON.stringify(result.questions.map((q) => q._id))) throw error('CONFLICT', '推荐题目或学习范围已变，请重新预览');
      if (data.allowOutside === true && data.outsideConfirmed !== true) throw error('VALIDATION_ERROR', '请确认卷中未学或待确认的题目');
      const student = await owned(tx, 'students', user, data.studentId);
      const row = { _id: id, ownerId: user._id, requestId: data.requestId, fingerprint, studentId: student._id,
        title: d.text(data.title || '错题复习', '标题', 40), subject: data.subject,
        student: { _id: student._id, name: student.name, grade: student.grade }, scope: result.scope,
        catalog: result.catalog, questions: result.questions.map((q, index) => ({ ...clone(q), questionNumber: index + 1, questionKind: 'original' })),
        createdAt: Date.now() };
      if (JSON.stringify(row).length > 80000) throw error('EXPORT_LIMIT', '内容较长，请减少题目数量');
      await tx.put('review_papers', row);
      return row;
    }
    if (action === 'paper.list') return (await tx.list('review_papers', user._id)).filter((p) => !data.studentId || p.studentId === data.studentId)
      .sort((a, b) => b.createdAt - a.createdAt).map((p) => ({ _id: p._id, title: p.title, count: p.questions.length,
        studentId: p.studentId, createdAt: p.createdAt }));
    if (action === 'paper.detail') return owned(tx, 'review_papers', user, data.paperId);
    if (action === 'paper.export') {
      const paper = await owned(tx, 'review_papers', user, data.paperId);
      if (paper.studentId !== data.studentId) throw error('VALIDATION_ERROR', '卷子与学生不匹配');
      const fields = { ...data, title: paper.title, questionIds: paper.questions.map((q) => q._id) };
      const snapshot = exportRules.snapshot(fields, paper.student, paper.questions.map((q) => ({ ...q, deletedAt: undefined })));
      snapshot.paperNumber = paper._id;
      snapshot.scope = paper.scope;
      snapshot.studyLabel = paper.catalog ? `${paper.catalog.publisher} ${paper.catalog.grade}年级${paper.catalog.volume === 'upper' ? '上册' : '下册'} · ${paper.catalog.edition} · ${paper.scope.semester}` : '教材范围待确认';
      return snapshot;
    }
    if (action === 'paper.attempt.list') {
      await owned(tx, 'review_papers', user, data.paperId);
      return (await tx.list('paper_attempts', user._id)).filter((a) => a.paperId === data.paperId).sort((a, b) => b.createdAt - a.createdAt);
    }
    if (action === 'paper.attempt.start') {
      const paper = await owned(tx, 'review_papers', user, data.paperId);
      const id = repo.id(user._id, `attempt:${requestId(data.requestId)}`);
      const existing = await tx.get('paper_attempts', id);
      if (existing) {
        if (existing.paperId !== paper._id) throw error('CONFLICT', '作答编号已用于其他卷子');
        return existing;
      }
      const row = { _id: id, ownerId: user._id, paperId: paper._id, studentId: paper.studentId,
        version: 1, status: 'draft', performedOn: '', results: paper.questions.map(() => ''), createdAt: Date.now() };
      await tx.put('paper_attempts', row);
      return row;
    }
    if (action === 'paper.attempt.save') {
      const attempt = await owned(tx, 'paper_attempts', user, data.attemptId);
      const paper = await owned(tx, 'review_papers', user, attempt.paperId);
      const performedOn = d.date(data.performedOn);
      if (performedOn > d.dateOf(Date.now())) throw error('VALIDATION_ERROR', '实际作答日期不能晚于今天');
      if (!Array.isArray(data.results) || data.results.length !== paper.questions.length
        || data.results.some((v) => !d.results.some((r) => r.id === v))) throw error('VALIDATION_ERROR', '请按卷子题号填写有效结果');
      const fingerprint = JSON.stringify([performedOn, data.results, data.submit === true]);
      if (attempt.fingerprint === fingerprint) return attempt;
      if (attempt.version !== data.expectedVersion) throw error('CONFLICT', '本次结果已更新，请刷新后改判');
      if (attempt.status === 'submitted' && data.submit !== true) throw error('VALIDATION_ERROR', '已提交结果请用提交改判保存');
      const status = data.submit === true ? 'submitted' : 'draft';
      const next = { ...attempt, performedOn, results: data.results.slice(), status,
        fingerprint, version: attempt.version + 1, updatedAt: Date.now() };
      if (status === 'submitted') {
        for (let index = 0; index < paper.questions.length; index += 1) {
          const q = paper.questions[index];
          const id = repo.id(user._id, `result:${attempt._id}:${index + 1}`);
          await tx.put('paper_results', { _id: id, ownerId: user._id, studentId: paper.studentId,
            questionKind: 'original', questionId: q._id, paperId: paper._id, attemptId: attempt._id, questionNumber: index + 1,
            questionSnapshot: q, resultStatus: data.results[index] || 'unfilled', performedOn,
            submittedAt: Date.now(), status: 'submitted', version: next.version });
        }
      }
      await tx.put('paper_attempts', next);
      return next;
    }
    if (action === 'feedback.create') {
      const id = repo.id(user._id, `feedback:${requestId(data.requestId)}`);
      const row = { _id: id, ownerId: user._id, category: ['classification', 'printing', 'results', 'other'].includes(data.category) ? data.category : 'other',
        message: d.text(data.message, '反馈', 1000), createdAt: Date.now() };
      const previous = await tx.get('trial_feedback', id);
      if (previous) {
        if (previous.category !== row.category || previous.message !== row.message) throw error('CONFLICT', '反馈编号已用于其他内容');
        return { saved: true };
      }
      await tx.put('trial_feedback', row);
      return { saved: true };
    }
    throw error('NOT_FOUND', '暂不支持该操作');
  }
  const measured = ['scope.save', 'classification.batch', 'paper.create', 'paper.export', 'paper.attempt.save'];
  return { call: (action, data, user) => {
    const started = Date.now();
    return repo.transaction(async (tx) => {
      const result = await execute(tx, user, action, data);
      if (measured.includes(action)) {
        const key = action === 'paper.attempt.save' ? `${data.attemptId}:${result.version}`
          : action === 'paper.export' ? `${data.paperId}:${data.template}` : `${result._id || ''}:${result.version || JSON.stringify(data.versions || {})}`;
        const id = repo.id(user._id, `event:${action}:${key}`);
        if (!await tx.get('trial_events', id)) await tx.put('trial_events', { _id: id, ownerId: user._id,
          step: action, durationMs: Math.max(0, Date.now() - started), createdAt: Date.now() });
      }
      return result;
    });
  } };
}
const actions = ['curriculum.list', 'curriculum.save', 'scope.list', 'scope.current', 'scope.save', 'classification.validate',
  'classification.candidates', 'classification.batch', 'question.duplicates', 'dashboard.get', 'paper.preview', 'paper.create',
  'paper.list', 'paper.detail', 'paper.export', 'paper.attempt.list', 'paper.attempt.start', 'paper.attempt.save', 'feedback.create', 'trial.summary', 'student.studyRelated'];
module.exports = { createService, actions };
