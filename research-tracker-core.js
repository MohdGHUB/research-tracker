// Research Tracker demo, core logic. No DOM, no network. Tested with: node --test research-tracker-core.test.js
var RT = (function () {
  'use strict';

  // 15 phases (v2.0, client feedback): two authorship meetings and a Title Page phase were added.
  // Code that means a particular phase uses its key (phaseIdx('stats')), never a fixed number.
  var PHASES = [
    { key: 'concept', name: 'Concept / Medical Question', srName: null, checklist: ['Define the clinical question (PICO)', 'Agree on primary outcome', 'Confirm feasibility with the lead'] },
    { key: 'prelim_review', name: 'Preliminary Literature Review', srName: null, checklist: ['Search PubMed and Google Scholar', 'Summarise 10 to 15 key papers', 'Identify the gap this study fills'] },
    { key: 'authorship1', name: 'First Authorship Meeting', srName: null, checklist: ['Meet with the whole team', 'Agree the division of labour', 'Assign team members to each phase', 'Record the provisional author order'] },
    { key: 'proposal', name: 'Study Proposal Preparation', srName: null, checklist: ['Write background and aims', 'Define methods and sample size', 'Draft data collection sheet', 'Lead review of the proposal'] },
    { key: 'ethics', name: 'Ethical and Research Approval', srName: 'Protocol Registration (e.g. PROSPERO)', checklist: ['Submit to the ethics committee', 'Answer reviewer queries', 'Upload the approval letter'] },
    { key: 'data', name: 'Data Collection', srName: 'Search and Screening', checklist: ['Set up the data sheet', 'Collect data', 'Check completeness and de-identify'] },
    { key: 'authorship2', name: 'Second Authorship Meeting', srName: null, checklist: ['Review each member\'s contribution so far', 'Agree the final author order', 'Confirm roles for analysis and writing'] },
    { key: 'title_page', name: 'Title Page', srName: null, checklist: ['Every author completes their details and ORCID', 'Choose the corresponding author', 'Agree author contributions (CRediT)', 'Download the title page'] },
    { key: 'stats', name: 'Data Processing & Statistical Analysis', srName: null, checklist: ['Clean the dataset', 'Run the planned analysis', 'Prepare tables and figures'] },
    { key: 'manuscript', name: 'Manuscript Preparation', srName: null, checklist: ['Draft introduction and methods', 'Write results from the tables', 'Draft discussion and conclusion'] },
    { key: 'ext_review', name: 'Extensive Literature Review', srName: null, checklist: ['Update the literature search', 'Compare findings with recent studies', 'Add references to the discussion'] },
    { key: 'editing', name: 'Manuscript Editing', srName: null, checklist: ['Co-author review round', 'Resolve comments', 'Check consistency of numbers'] },
    { key: 'finalisation', name: 'Manuscript Finalisation', srName: null, checklist: ['Final read by all authors', 'Conflicts of interest and funding statements', 'Approve the final version'] },
    { key: 'journals', name: 'Journal Hunting and Recommended Journals', srName: null, checklist: ['Review recommended journals', 'Shortlist 2 to 3 journals', 'Pick the target journal'] },
    { key: 'submission', name: 'Submission Process and Editing', srName: null, checklist: ['Format to journal guidelines', 'Write the cover letter', 'Submit and respond to reviewers'] }
  ];
  PHASES.forEach(function (p, i) { p.idx = i + 1; });
  var N = PHASES.length;
  function phaseIdx(key) { var p = PHASES.find(function (x) { return x.key === key; }); if (!p) throw new Error('No phase ' + key); return p.idx; }
  function phaseKey(idx) { return PHASES[idx - 1] ? PHASES[idx - 1].key : null; }

  var TYPES = [
    { key: 'retrospective', label: 'Retrospective' },
    { key: 'prospective', label: 'Prospective' },
    { key: 'clinical_trial', label: 'Clinical Trial' },
    { key: 'case_series', label: 'Case Series' },
    { key: 'case_report', label: 'Case Report' },
    { key: 'systematic_review', label: 'Systematic Review' }
  ];

  // Weeks per phase, in PHASES order (spec 8.8 plus the three phases added in v2.0).
  //                    con pre au1 pro eth  dat au2 tp  sta man ext edi fin jou sub
  var DURATIONS = {
    retrospective:     [1,   2,  1,  3,  6,   8,  1, 0.5, 4,  4,  2,  2,  1,  1,  4],
    prospective:       [2,   2,  1,  4,  8,  26,  1, 0.5, 6,  4,  2,  2,  1,  1,  4],
    clinical_trial:    [3,   4,  1,  8, 12,  52,  1, 0.5, 8,  6,  3,  3,  2,  1,  6],
    case_series:       [1,   1,  1,  2,  4,   6,  1, 0.5, 2,  3,  2,  1,  1,  1,  3],
    case_report:       [0.5, 1, 0.5, 1,  2,   1, 0.5, 0.5, 0.5, 1, 1,  1, 0.5, 0.5, 2],
    systematic_review: [1,   2,  1,  3,  2,   6,  1, 0.5, 4,  4,  1,  2,  1,  1,  4]
  };

  function toUTC(iso) { var p = iso.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function fromUTC(ms) { return new Date(ms).toISOString().slice(0, 10); }
  function addDays(iso, n) { return fromUTC(toUTC(iso) + n * 86400000); }
  function daysBetween(a, b) { return Math.round((toUTC(b) - toUTC(a)) / 86400000); }
  function weeksToDays(w) { return Math.round(w * 7); }
  var MAX_WEEKS = 260;
  function validWeeks(w) { return typeof w === 'number' && w >= 0.5 && w <= MAX_WEEKS; }
  function validIso(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var p = s.split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    return d.getUTCFullYear() === +p[0] && d.getUTCMonth() === +p[1] - 1 && d.getUTCDate() === +p[2];
  }

  function planPhases(startIso, weeks) {
    var out = [], cur = startIso;
    for (var i = 0; i < N; i++) {
      var end = addDays(cur, weeksToDays(weeks[i]));
      out.push({ idx: i + 1, planned_start: cur, planned_end: end });
      cur = end;
    }
    return out;
  }

  function phaseName(idx, type) {
    var p = PHASES[idx - 1];
    return (type === 'systematic_review' && p.srName) ? p.srName : p.name;
  }

  // ---------- lookups ----------
  function today(db) { return db.meta.simulated_today; }
  function project(db, projectId) { return db.projects.find(function (p) { return p.id === projectId; }) || null; }
  function phaseById(db, phaseId) { return db.phases.find(function (p) { return p.id === phaseId; }) || null; }
  function projectPhases(db, projectId) {
    return db.phases.filter(function (p) { return p.project_id === projectId; }).sort(function (a, b) { return a.idx - b.idx; });
  }
  function role(db, projectId, userId) {
    var m = db.project_members.find(function (x) { return x.project_id === projectId && x.user_id === userId; });
    return m ? m.role : null;
  }
  function isLead(db, projectId, userId) { return role(db, projectId, userId) === 'lead'; }
  function isMember(db, projectId, userId) { return role(db, projectId, userId) !== null; }
  function assignees(db, phaseId) {
    return db.phase_assignees.filter(function (a) { return a.phase_id === phaseId; }).map(function (a) { return a.user_id; });
  }
  function plannedLen(ph) { return daysBetween(ph.planned_start, ph.planned_end); }
  function currentPhaseIdx(db, projectId) {
    var a = projectPhases(db, projectId).find(function (p) { return p.status === 'active'; });
    return a ? a.idx : N;
  }

  // ---------- forecast (spec 8.9) ----------
  function forecast(db, projectId) {
    var pr = project(db, projectId), t = today(db), cursor = pr.start_date, out = [];
    projectPhases(db, projectId).forEach(function (ph) {
      var len = plannedLen(ph), start, end, kind;
      if (ph.status === 'done') { start = ph.actual_start; end = ph.actual_end; kind = 'actual'; }
      else if (ph.status === 'active') {
        start = ph.actual_start; end = addDays(start, len);
        if (daysBetween(end, t) > 0) end = t;
        kind = 'forecast';
      } else { start = cursor; end = addDays(cursor, len); kind = 'forecast'; }
      cursor = end;
      out.push({ idx: ph.idx, start: start, end: end, kind: kind });
    });
    return out;
  }

  function summary(db, projectId) {
    var pr = project(db, projectId), phs = projectPhases(db, projectId), fc = forecast(db, projectId);
    var plannedFinish = phs[N - 1].planned_end, forecastFinish = fc[N - 1].end;
    var cur = currentPhaseIdx(db, projectId), daysLeft = null, status;
    if (pr.status === 'completed') status = 'completed';
    else {
      var a = phs[cur - 1];
      daysLeft = daysBetween(today(db), addDays(a.actual_start, plannedLen(a)));
      status = daysLeft < 0 ? 'overdue' : daysLeft <= 7 ? 'due_soon' : 'on_track';
    }
    return { plannedFinish: plannedFinish, forecastFinish: forecastFinish, slipDays: daysBetween(plannedFinish, forecastFinish),
      status: status, currentIdx: cur, daysLeft: daysLeft };
  }

  // ---------- actions ----------
  function fail(msg) { return { ok: false, error: msg }; }
  function maybeNotify() { notify.apply(null, arguments); }

  function canComplete(db, phaseId, userId) {
    var ph = phaseById(db, phaseId);
    if (!ph) return false;
    if (!(ph.status === 'active' || (ph.status === 'done' && ph.reopened))) return false;
    return isLead(db, ph.project_id, userId) || assignees(db, phaseId).indexOf(userId) >= 0;
  }

  function completePhase(db, phaseId, userId) {
    var ph = phaseById(db, phaseId);
    if (!ph) return fail('Phase not found');
    if (!canComplete(db, phaseId, userId)) return fail('You are not assigned to this phase');
    if (ph.status === 'done') { ph.reopened = false; return { ok: true }; }
    var t = today(db), pr = project(db, ph.project_id), name = phaseName(ph.idx, pr.type);
    ph.status = 'done'; ph.actual_end = t;
    maybeNotify(db, pr.id, ph.idx, 'completed', 'Phase ' + ph.idx + ', ' + name + ', is complete.', []);
    if (ph.idx === N) { pr.status = 'completed'; return { ok: true }; }
    var next = projectPhases(db, pr.id)[ph.idx];
    next.status = 'active'; next.actual_start = t;
    maybeNotify(db, pr.id, next.idx, 'activated', 'Phase ' + next.idx + ', ' + phaseName(next.idx, pr.type) + ', is now active.', assignees(db, next.id));
    return { ok: true };
  }

  function reopenPhase(db, phaseId, userId) {
    var ph = phaseById(db, phaseId);
    if (!ph) return fail('Phase not found');
    if (!isLead(db, ph.project_id, userId)) return fail('Only the project lead can reopen a phase');
    if (ph.status !== 'done') return fail('Only completed phases can be reopened');
    ph.reopened = true;
    return { ok: true };
  }

  function setDuration(db, phaseId, weeks, userId) {
    var ph = phaseById(db, phaseId);
    if (!ph) return fail('Phase not found');
    if (!isLead(db, ph.project_id, userId)) return fail('Only the project lead can change durations');
    if (ph.status !== 'upcoming') return fail('Only upcoming phases can be re-planned');
    if (!validWeeks(weeks)) return fail('Duration must be between half a week and ' + MAX_WEEKS + ' weeks');
    var phs = projectPhases(db, ph.project_id);
    ph.planned_end = addDays(ph.planned_start, weeksToDays(weeks));
    for (var i = ph.idx; i < N; i++) {
      var len = plannedLen(phs[i]);
      phs[i].planned_start = phs[i - 1].planned_end;
      phs[i].planned_end = addDays(phs[i].planned_start, len);
    }
    return { ok: true };
  }

  // ---------- editable checklists: the project lead and the phase's assignees ----------
  var MAX_ITEM = 200;
  function canEditPhase(db, phaseId, userId) {
    var ph = phaseById(db, phaseId);
    return !!ph && (isLead(db, ph.project_id, userId) || assignees(db, phaseId).indexOf(userId) >= 0);
  }
  function cleanText(t) { t = String(t == null ? '' : t).trim(); return t && t.length <= MAX_ITEM ? t : null; }
  function addChecklistItem(db, phaseId, text, userId) {
    if (!canEditPhase(db, phaseId, userId)) return fail('Only the lead or people on this phase can edit its checklist');
    var t = cleanText(text); if (!t) return fail('Enter 1 to ' + MAX_ITEM + ' characters');
    phaseById(db, phaseId).checklist.push({ text: t, done: false });
    return { ok: true };
  }
  function renameChecklistItem(db, phaseId, i, text, userId) {
    if (!canEditPhase(db, phaseId, userId)) return fail('Only the lead or people on this phase can edit its checklist');
    var list = phaseById(db, phaseId).checklist;
    if (!(i >= 0 && i < list.length)) return fail('Item not found');
    var t = cleanText(text); if (!t) return fail('Enter 1 to ' + MAX_ITEM + ' characters');
    list[i].text = t;
    return { ok: true };
  }
  function removeChecklistItem(db, phaseId, i, userId) {
    if (!canEditPhase(db, phaseId, userId)) return fail('Only the lead or people on this phase can edit its checklist');
    var list = phaseById(db, phaseId).checklist;
    if (!(i >= 0 && i < list.length)) return fail('Item not found');
    list.splice(i, 1);
    return { ok: true };
  }

  // ---------- team members: project lead only ----------
  var INVITE_COLOURS = ['#5c6b4e', '#7a5c3e', '#55607a', '#7d5566', '#4d6f6a', '#8a6d3b'];
  function userById(db, id) { return db.users.find(function (u) { return u.id === id; }) || null; }
  function addMember(db, projectId, userId, actorId) {
    var pr = project(db, projectId);
    if (!pr) return fail('Project not found');
    if (!isLead(db, projectId, actorId)) return fail('Only the project lead can add people');
    if (!isActiveUser(db, userId)) return fail('Person not found');
    if (isMember(db, projectId, userId)) return fail('Already on this project');
    db.project_members.push({ project_id: projectId, user_id: userId, role: 'member' });
    notify(db, projectId, currentPhaseIdx(db, projectId), 'assigned', 'You were added to ' + pr.title + '.', [userId]);
    return { ok: true };
  }
  // Returns the first problem with an invite as a sentence, or null when it is fine.
  function checkInvite(person) {
    person = person || {};
    var name = String(person.name || '').trim(), email = String(person.email || '').trim();
    if (!name || name.length > 60) return 'Enter a name of up to 60 characters';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Enter a valid email address';
    if (person.provider !== 'google' && person.provider !== 'email') return 'Choose how they will sign in';
    return null;
  }
  // person: { name, email, provider: 'google' | 'email' }. An email that already has an account adds that person.
  function inviteUser(db, projectId, person, actorId) {
    if (!project(db, projectId)) return fail('Project not found');
    if (!isLead(db, projectId, actorId)) return fail('Only the project lead can invite people');
    var problem = checkInvite(person); if (problem) return fail(problem);
    var name = String(person.name).trim().replace(/\s+/g, ' ');
    var email = String(person.email).trim().toLowerCase();
    var existing = findByEmail(db, email);
    if (existing) {
      if (!isMember(db, projectId, existing.id)) addMember(db, projectId, existing.id, actorId);
      return { ok: true, userId: existing.id, existing: true };
    }
    var u = makeUser(db, person);
    addMember(db, projectId, u.id, actorId);
    return { ok: true, userId: u.id };
  }

  // ---------- people directory: anyone signed in can manage it ----------
  function findByEmail(db, email, exceptId) {
    email = String(email || '').trim().toLowerCase();
    return db.users.find(function (u) { return !u.removed && u.id !== exceptId && u.email.toLowerCase() === email; }) || null;
  }
  function nameParts(name) {
    var words = name.replace(/^(dr|prof)\.?\s+/i, '').split(' ');
    return { first: words[0], initials: (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase() };
  }
  function makeUser(db, person) {
    var name = String(person.name).trim().replace(/\s+/g, ' '), parts = nameParts(name);
    var u = { id: newId('u'), name: name, first: parts.first, initials: parts.initials, colour: INVITE_COLOURS[db.users.length % INVITE_COLOURS.length],
      email: String(person.email).trim().toLowerCase(), auth_provider: person.provider, title: String(person.title || '').trim(), invited: true };
    db.users.push(u);
    return u;
  }
  function checkPerson(db, person, exceptId) {
    var problem = checkInvite(person); if (problem) return problem;
    if (String(person.title || '').trim().length > 60) return 'Keep the job title to 60 characters';
    if (findByEmail(db, person.email, exceptId)) return 'Someone with that email is already in the app';
    return null;
  }
  function isActiveUser(db, id) { var u = userById(db, id); return !!u && !u.removed; }
  function people(db) { return db.users.filter(function (u) { return !u.removed; }); }
  function activeProjectCount(db, userId) {
    return db.project_members.filter(function (m) {
      var pr = project(db, m.project_id); return m.user_id === userId && pr && !pr.archived && pr.status !== 'completed';
    }).length;
  }
  function addPerson(db, person, actorId) {
    if (!isActiveUser(db, actorId)) return fail('Sign in first');
    var problem = checkPerson(db, person); if (problem) return fail(problem);
    return { ok: true, userId: makeUser(db, person).id };
  }
  function editPerson(db, userId, person, actorId) {
    if (!isActiveUser(db, actorId)) return fail('Sign in first');
    var u = userById(db, userId); if (!u || u.removed) return fail('Person not found');
    var problem = checkPerson(db, person, userId); if (problem) return fail(problem);
    var name = String(person.name).trim().replace(/\s+/g, ' '), parts = nameParts(name);
    u.name = name; u.first = parts.first; u.initials = parts.initials;
    u.email = String(person.email).trim().toLowerCase(); u.auth_provider = person.provider; u.title = String(person.title || '').trim();
    return { ok: true };
  }
  // Takes them off every project. The user record stays (marked removed) so their old chat messages still show a name.
  function removePerson(db, userId, actorId) {
    if (!isActiveUser(db, actorId)) return fail('Sign in first');
    if (userId === actorId) return fail('You cannot remove yourself');
    var u = userById(db, userId); if (!u || u.removed) return fail('Person not found');
    var led = db.projects.filter(function (p) { return isLead(db, p.id, userId); });
    if (led.length) return fail(u.name + ' leads ' + led.map(function (p) { return p.title; }).join(', ') + '. Make someone else the lead first');
    var alone = [];
    db.projects.forEach(function (p) {
      projectPhases(db, p.id).forEach(function (ph) {
        var who = assignees(db, ph.id);
        if (ph.status !== 'done' && who.length === 1 && who[0] === userId) alone.push('phase ' + ph.idx + ' of ' + p.title);
      });
    });
    if (alone.length) return fail(u.name + ' is the only person on ' + alone.join('; ') + '. Assign someone else first');
    db.project_members = db.project_members.filter(function (m) { return m.user_id !== userId; });
    db.phase_assignees = db.phase_assignees.filter(function (a) { return a.user_id !== userId; });
    u.removed = true;
    return { ok: true };
  }
  function removeMember(db, projectId, userId, actorId) {
    var pr = project(db, projectId);
    if (!pr) return fail('Project not found');
    if (!isLead(db, projectId, actorId)) return fail('Only the project lead can remove people');
    if (!isMember(db, projectId, userId)) return fail('Not on this project');
    if (isLead(db, projectId, userId)) return fail('Make someone else the lead before removing the lead');
    var phs = projectPhases(db, projectId), empty = phs.filter(function (ph) {
      var who = assignees(db, ph.id);
      return ph.status !== 'done' && who.length === 1 && who[0] === userId;
    }).map(function (ph) { return ph.idx; });
    if (empty.length) return fail('Assign someone else to phase ' + empty.join(', ') + ' first, so it is not left without anyone');
    var ids = {}; phs.forEach(function (ph) { ids[ph.id] = true; });
    db.phase_assignees = db.phase_assignees.filter(function (a) { return !(ids[a.phase_id] && a.user_id === userId); });
    db.project_members = db.project_members.filter(function (m) { return !(m.project_id === projectId && m.user_id === userId); });
    return { ok: true };
  }
  function changeLead(db, projectId, newLeadId, actorId) {
    var pr = project(db, projectId);
    if (!pr) return fail('Project not found');
    if (!isLead(db, projectId, actorId)) return fail('Only the project lead can hand over the lead role');
    if (!isMember(db, projectId, newLeadId)) return fail('Add them to the project first');
    if (newLeadId === actorId) return { ok: true };
    db.project_members.forEach(function (m) {
      if (m.project_id !== projectId) return;
      if (m.user_id === newLeadId) m.role = 'lead'; else if (m.role === 'lead') m.role = 'member';
    });
    pr.lead_id = newLeadId;
    var nl = userById(db, newLeadId);
    notify(db, projectId, currentPhaseIdx(db, projectId), 'assigned', (nl ? nl.name : 'Someone') + ' is now the project lead.', [newLeadId]);
    return { ok: true };
  }

  // ---------- authorship meetings: the agreed author order, recorded by the lead ----------
  function setAuthorOrder(db, projectId, meeting, ids, actorId) {
    var pr = project(db, projectId);
    if (!pr) return fail('Project not found');
    if (!isLead(db, projectId, actorId)) return fail('Only the project lead can record the author order');
    if (meeting !== 1 && meeting !== 2) return fail('Unknown meeting');
    if (!Array.isArray(ids) || !ids.length) return fail('Include at least one author');
    var seen = {};
    for (var i = 0; i < ids.length; i++) {
      if (seen[ids[i]]) return fail('Each author can appear only once');
      if (!isMember(db, projectId, ids[i])) return fail('Every author must be on the project team');
      seen[ids[i]] = true;
    }
    pr.authorship = pr.authorship || {};
    pr.authorship[meeting] = { order: ids.slice(), recorded_at: today(db), recorded_by: actorId };
    return { ok: true };
  }
  // The latest agreed order (meeting 2, else 1), without people who have since left. Before any meeting: the team, lead last.
  function authorOrder(db, projectId) {
    var pr = project(db, projectId), a = pr.authorship || {}, m = a[2] ? 2 : a[1] ? 1 : 0;
    if (m) return { meeting: m, ids: a[m].order.filter(function (id) { return isMember(db, projectId, id); }), recorded_at: a[m].recorded_at, recorded_by: a[m].recorded_by };
    var mem = db.project_members.filter(function (x) { return x.project_id === projectId; });
    return { meeting: 0, ids: mem.filter(function (x) { return x.role !== 'lead'; }).concat(mem.filter(function (x) { return x.role === 'lead'; })).map(function (x) { return x.user_id; }) };
  }

  // ---------- author profiles and ORCID iDs ----------
  function checkOrcid(input) {
    var s = String(input || '').trim().replace(/^https?:\/\/(www\.)?orcid\.org\//i, '').replace(/[\s-]/g, '').toUpperCase();
    if (!s) return { ok: true, id: '' };
    if (!/^\d{15}[\dX]$/.test(s)) return { ok: false, error: 'An ORCID iD has 16 characters, like 0000-0002-1825-0097' };
    var total = 0;
    for (var i = 0; i < 15; i++) total = (total + +s[i]) * 2;
    var r = (12 - total % 11) % 11, check = r === 10 ? 'X' : String(r);
    if (check !== s[15]) return { ok: false, error: 'That ORCID iD has a typo. Copy it from your orcid.org page' };
    return { ok: true, id: s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8, 12) + '-' + s.slice(12) };
  }
  function orcidUrl(id) { return 'https://orcid.org/' + id; }
  var PROFILE_LIMITS = { degrees: 80, department: 120, institution: 120, city: 60, country: 60, phone: 30, address: 200 };
  function editProfile(db, userId, fields, actorId) {
    if (!isActiveUser(db, actorId)) return fail('Sign in first');
    var u = userById(db, userId); if (!u || u.removed) return fail('Person not found');
    var out = {};
    for (var k in PROFILE_LIMITS) {
      if (fields[k] === undefined) continue;
      var v = String(fields[k]).trim().replace(/\s+/g, ' ');
      if (v.length > PROFILE_LIMITS[k]) return fail('Keep ' + k + ' to ' + PROFILE_LIMITS[k] + ' characters');
      if (k === 'phone' && v && !/^\+?[\d\s().-]{6,}$/.test(v)) return fail('Enter a phone number using digits, spaces and an optional +');
      out[k] = v;
    }
    if (fields.orcid !== undefined) {
      var o = checkOrcid(fields.orcid); if (!o.ok) return fail(o.error);
      out.orcid = o.id;
    }
    Object.assign(u, out);
    return { ok: true };
  }

  // ---------- title page: settings, assembled data, Word export ----------
  var CREDIT = [
    { key: 'conceptualization', label: 'Conceptualization' }, { key: 'data_curation', label: 'Data curation' },
    { key: 'formal_analysis', label: 'Formal analysis' }, { key: 'funding_acquisition', label: 'Funding acquisition' },
    { key: 'investigation', label: 'Investigation' }, { key: 'methodology', label: 'Methodology' },
    { key: 'project_administration', label: 'Project administration' }, { key: 'resources', label: 'Resources' },
    { key: 'software', label: 'Software' }, { key: 'supervision', label: 'Supervision' },
    { key: 'validation', label: 'Validation' }, { key: 'visualization', label: 'Visualization' },
    { key: 'writing_original', label: 'Writing (original draft)' }, { key: 'writing_review', label: 'Writing (review and editing)' }
  ];
  var TP_LIMITS = { running_title: 100, keywords: 200, word_count: 20, funding: 300, conflicts: 300 };
  function canEditTitlePage(db, projectId, userId) {
    var ph = projectPhases(db, projectId)[phaseIdx('title_page') - 1];
    return isLead(db, projectId, userId) || (!!ph && assignees(db, ph.id).indexOf(userId) >= 0);
  }
  // fields: corresponding, running_title, keywords, word_count, funding, conflicts, contributions {userId: [creditKeys]} (merged per person)
  function setTitlePage(db, projectId, fields, actorId) {
    var pr = project(db, projectId);
    if (!pr) return fail('Project not found');
    if (!canEditTitlePage(db, projectId, actorId)) return fail('Only the lead or people on the Title Page phase can change it');
    var authors = authorOrder(db, projectId).ids, out = {}, k;
    if (fields.corresponding !== undefined) {
      if (authors.indexOf(fields.corresponding) < 0) return fail('The corresponding author must be one of the authors');
      out.corresponding = fields.corresponding;
    }
    for (k in TP_LIMITS) {
      if (fields[k] === undefined) continue;
      var v = String(fields[k]).trim();
      if (v.length > TP_LIMITS[k]) return fail('Keep this to ' + TP_LIMITS[k] + ' characters');
      out[k] = v;
    }
    var keys = CREDIT.map(function (c) { return c.key; }), contrib = null;
    if (fields.contributions) {
      contrib = {};
      for (k in fields.contributions) {
        if (authors.indexOf(k) < 0) return fail('Contributions are only for authors');
        var roles = fields.contributions[k];
        if (!Array.isArray(roles) || roles.some(function (r) { return keys.indexOf(r) < 0; })) return fail('Unknown contribution role');
        contrib[k] = roles.slice();
      }
    }
    var tp = pr.title_page = pr.title_page || {};
    Object.assign(tp, out);
    if (contrib) tp.contributions = Object.assign({}, tp.contributions || {}, contrib);
    return { ok: true };
  }
  var AUTHOR_FIELDS = [['degrees', 'Degrees'], ['department', 'Department'], ['institution', 'Institution'], ['city', 'City'], ['country', 'Country'], ['email', 'Email'], ['orcid', 'ORCID iD']];
  function titlePageData(db, projectId) {
    var pr = project(db, projectId), tp = pr.title_page || {}, ids = authorOrder(db, projectId).ids;
    var authors = ids.map(function (id) {
      var u = userById(db, id) || {};
      return { id: id, name: u.name || '', degrees: u.degrees || '', department: u.department || '', institution: u.institution || '', city: u.city || '',
        country: u.country || '', email: u.email || '', phone: u.phone || '', orcid: u.orcid || '', address: u.address || '' };
    });
    var corrId = ids.indexOf(tp.corresponding) >= 0 ? tp.corresponding : ids.indexOf(pr.lead_id) >= 0 ? pr.lead_id : ids[0];
    var corresponding = authors.find(function (a) { return a.id === corrId; }) || null;
    var labels = {}; CREDIT.forEach(function (c) { labels[c.key] = c.label; });
    var contributions = authors.map(function (a) {
      return { name: a.name, roles: ((tp.contributions || {})[a.id] || []).map(function (r) { return labels[r]; }).filter(Boolean) };
    }).filter(function (c) { return c.roles.length; });
    var missing = [];
    authors.forEach(function (a) {
      var f = AUTHOR_FIELDS.filter(function (x) { return !a[x[0]]; }).map(function (x) { return x[1]; });
      if (a.id === corrId) { if (!a.phone) f.push('Phone'); if (!a.address) f.push('Postal address'); }
      if (f.length) missing.push({ id: a.id, name: a.name, fields: f });
    });
    var extras = {}; for (var k in TP_LIMITS) extras[k] = tp[k] || '';
    return { title: pr.title, authors: authors, corresponding: corresponding, contributions: contributions, extras: extras, missing: missing, complete: !missing.length };
  }

  // Minimal .docx writer: store-method zip with a CRC32 table, no libraries (same approach as the Flats backups).
  var CRC_TABLE = (function () {
    var t = [];
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function zipStore(files) {
    var enc = new TextEncoder(), parts = [], central = [], offset = 0;
    function u16(v) { return [v & 255, (v >>> 8) & 255]; }
    function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
      var common = [].concat(u16(20), u16(0x0800), u16(0), u16(0), u16(0x5A21), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0));
      var local = new Uint8Array([].concat(u32(0x04034b50), common));
      parts.push(local, name, data);
      central.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), common, u16(0), u16(0), u16(0), u32(0), u32(offset))), name);
      offset += local.length + name.length + data.length;
    });
    var cdSize = central.reduce(function (s, p) { return s + p.length; }, 0);
    var end = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(cdSize), u32(offset), u16(0)));
    var all = parts.concat(central, [end]), total = all.reduce(function (s, p) { return s + p.length; }, 0), out = new Uint8Array(total), pos = 0;
    all.forEach(function (p) { out.set(p, pos); pos += p.length; });
    return out;
  }
  function xmlEsc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  // Layout follows the client's sample title page: title, author line, a block per author, corresponding author, CRediT, then journal extras.
  function buildTitlePageDocx(d) {
    var links = [];
    function run(t, o) {
      o = o || {};
      var pr = (o.b ? '<w:b/>' : '') + (o.i ? '<w:i/>' : '') + (o.sz ? '<w:sz w:val="' + o.sz + '"/>' : '') + (o.link ? '<w:color w:val="1F4E79"/><w:u w:val="single"/>' : '');
      var r = '<w:r>' + (pr ? '<w:rPr>' + pr + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + xmlEsc(t) + '</w:t></w:r>';
      if (!o.link) return r;
      links.push(o.link);
      return '<w:hyperlink r:id="rIdL' + links.length + '">' + r + '</w:hyperlink>';
    }
    var br = '<w:r><w:br/></w:r>';
    function para(runs, o) { o = o || {}; return '<w:p><w:pPr>' + (o.center ? '<w:jc w:val="center"/>' : '') + '<w:spacing w:after="' + (o.after == null ? 200 : o.after) + '"/></w:pPr>' + runs.join('') + '</w:p>'; }
    function affiliation(a) { return [a.department, a.institution, a.city, a.country].filter(Boolean).join(', '); }
    var body = [];
    body.push(para([run(d.title, { b: true, sz: 30 })], { center: true, after: 360 }));
    body.push(para([run('Authors and Affiliations:', { b: true, sz: 26 })], { after: 80 }));
    body.push(para([run(d.authors.map(function (a) { return a.name; }).join(', '), { i: true })]));
    d.authors.forEach(function (a) {
      var r = [run('-' + a.name + '.' + (a.degrees ? ' ' + a.degrees + '.' : ''), { b: true })];
      if (affiliation(a)) r.push(br, run(affiliation(a) + '.'));
      if (a.email || a.phone) {
        r.push(br);
        if (a.email) r.push(run(a.email, { link: 'mailto:' + a.email }));
        if (a.phone) r.push(run((a.email ? '.  ' : '') + a.phone + '.'));
      }
      if (a.orcid) r.push(br, run('ORCID '), run(orcidUrl(a.orcid), { link: orcidUrl(a.orcid) }));
      body.push(para(r));
    });
    var c = d.corresponding;
    if (c) {
      body.push(para([run('Corresponding Author:', { b: true, sz: 26 })], { after: 80 }));
      var r = [run(c.name + (c.degrees ? '. ' + c.degrees : '') + '.')];
      if (affiliation(c)) r.push(br, run(affiliation(c) + '.'));
      if (c.address) r.push(br, run('Address: ' + c.address + '.'));
      if (c.email) r.push(br, run('Email: '), run(c.email, { link: 'mailto:' + c.email }));
      if (c.phone) r.push(br, run('Mobile number: ' + c.phone + '.'));
      if (c.orcid) r.push(br, run('ORCID '), run(orcidUrl(c.orcid), { link: orcidUrl(c.orcid) }));
      body.push(para(r));
    }
    if (d.contributions.length) {
      body.push(para([run('Author Contributions (CRediT):', { b: true, sz: 26 })], { after: 80 }));
      var cr = [];
      d.contributions.forEach(function (x) { cr.push(run(x.name, { b: true }), run(': ' + x.roles.join(', ') + '. ')); });
      body.push(para(cr));
    }
    var ex = [['running_title', 'Running title'], ['keywords', 'Keywords'], ['word_count', 'Word count'], ['funding', 'Funding'], ['conflicts', 'Conflicts of interest']]
      .filter(function (e) { return d.extras[e[0]]; });
    ex.forEach(function (e) { body.push(para([run(e[1] + ': ', { b: true }), run(d.extras[e[0]])], { after: 120 })); });
    var W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
    var doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ' + W + '><w:body>' + body.join('') +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>';
    var styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>' +
      '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:rPrDefault>' +
      '<w:pPrDefault><w:pPr><w:spacing w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults></w:styles>';
    var R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    var docRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rIdS" Type="' + R + '/styles" Target="styles.xml"/>' +
      links.map(function (l, i) { return '<Relationship Id="rIdL' + (i + 1) + '" Type="' + R + '/hyperlink" Target="' + xmlEsc(l) + '" TargetMode="External"/>'; }).join('') + '</Relationships>';
    return zipStore([
      { name: '[Content_Types].xml', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>' },
      { name: '_rels/.rels', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="' + R + '/officeDocument" Target="word/document.xml"/></Relationships>' },
      { name: 'word/document.xml', text: doc },
      { name: 'word/styles.xml', text: styles },
      { name: 'word/_rels/document.xml.rels', text: docRels }
    ]);
  }

  // ---------- Google Drive connection (simulated in the demo) ----------
  // Real build: a Google service account reads one shared top folder; the app makes a folder per project and per phase.
  var DRIVE_DEFAULT = { connected: true, folder: 'Research Tracker', folder_id: 'demo-research-tracker',
    owner: 'research.office@example.org', service_account: 'research-tracker@client-project.iam.gserviceaccount.com',
    connected_by: 'u_layla', connected_at: null };
  function driveState(db) {
    if (!db.meta.drive) db.meta.drive = Object.assign({}, DRIVE_DEFAULT, { connected_at: db.meta.seeded_on || today(db) });
    return db.meta.drive;
  }
  function connectDrive(db, folderUrl, actorId) {
    if (!isActiveUser(db, actorId)) return fail('Sign in first');
    var m = String(folderUrl || '').trim().match(/^https:\/\/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([\w-]+)/);
    if (!m) return fail('Paste the link of a Google Drive folder. It starts with https://drive.google.com/drive/folders/');
    var d = driveState(db);
    d.connected = true; d.folder_id = m[1]; d.folder = 'Research Tracker'; d.connected_by = actorId; d.connected_at = today(db);
    return { ok: true };
  }
  function disconnectDrive(db, actorId) {
    if (!isActiveUser(db, actorId)) return fail('Sign in first');
    driveState(db).connected = false;
    return { ok: true };
  }
  function drivePath(db, phaseId) {
    var ph = phaseById(db, phaseId), pr = ph && project(db, ph.project_id);
    if (!pr) return '';
    return driveState(db).folder + ' / ' + pr.title + ' / ' + ('0' + ph.idx).slice(-2) + ' ' + phaseName(ph.idx, pr.type);
  }

  // ---------- archive and delete: project lead only ----------
  function archiveProject(db, projectId, userId) {
    var pr = project(db, projectId);
    if (!pr) return fail('Project not found');
    if (!isLead(db, projectId, userId)) return fail('Only the project lead can archive a project');
    pr.archived = true;
    return { ok: true };
  }
  function unarchiveProject(db, projectId, userId) {
    var pr = project(db, projectId);
    if (!pr) return fail('Project not found');
    if (!isLead(db, projectId, userId)) return fail('Only the project lead can restore a project');
    pr.archived = false;
    return { ok: true };
  }
  function deleteProject(db, projectId, userId) {
    if (!project(db, projectId)) return fail('Project not found');
    if (!isLead(db, projectId, userId)) return fail('Only the project lead can delete a project');
    var phaseIds = {};
    db.phases.forEach(function (p) { if (p.project_id === projectId) phaseIds[p.id] = true; });
    function keep(r) { return r.project_id !== projectId; }
    db.projects = db.projects.filter(function (p) { return p.id !== projectId; });
    ['project_members', 'phases', 'messages', 'notifications', 'ai_log', 'journal_shortlist'].forEach(function (k) { db[k] = db[k].filter(keep); });
    db.phase_assignees = db.phase_assignees.filter(function (a) { return !phaseIds[a.phase_id]; });
    db.documents = db.documents.filter(function (d) { return !phaseIds[d.phase_id]; });
    return { ok: true };
  }

  function assign(db, phaseId, userId, actorId) {
    var ph = phaseById(db, phaseId);
    if (!ph) return fail('Phase not found');
    if (!isLead(db, ph.project_id, actorId)) return fail('Only the project lead can assign people');
    if (!isMember(db, ph.project_id, userId)) return fail('Not a member of this project');
    if (assignees(db, phaseId).indexOf(userId) < 0) {
      db.phase_assignees.push({ phase_id: phaseId, user_id: userId });
      var pr = project(db, ph.project_id);
      maybeNotify(db, pr.id, ph.idx, 'assigned', 'You were assigned to phase ' + ph.idx + ', ' + phaseName(ph.idx, pr.type) + '.', [userId]);
    }
    return { ok: true };
  }

  function unassign(db, phaseId, userId, actorId) {
    var ph = phaseById(db, phaseId);
    if (!ph) return fail('Phase not found');
    if (!isLead(db, ph.project_id, actorId)) return fail('Only the project lead can assign people');
    db.phase_assignees = db.phase_assignees.filter(function (a) { return !(a.phase_id === phaseId && a.user_id === userId); });
    return { ok: true };
  }

  // ---------- notifications (spec 8.10), team-wide, for_user_ids marks "For you" ----------
  var uid = 0;
  function newId(prefix) { uid++; return prefix + Date.now().toString(36) + uid; }

  function notify(db, projectId, phaseIdx, type, text, forUserIds, key, when) {
    if (key && db.notifications.some(function (n) { return n.key === key; })) return null;
    var n = { id: newId('n'), project_id: projectId, phase_idx: phaseIdx, type: type, text: text, for_user_ids: forUserIds || [],
      created_at: when || stamp(today(db), '08:00'), read_by: [], key: key || null };
    db.notifications.push(n);
    return n;
  }

  // Only the latest threshold reached in the window fires, so one big skip never shows
  // "due in 7 days" next to "overdue" for the same phase.
  function runReminders(db, fromIso, toIso) {
    db.phases.filter(function (p) { var pr = project(db, p.project_id); return p.status === 'active' && pr && !pr.archived; }).forEach(function (ph) {
      var due = addDays(ph.actual_start, plannedLen(ph)), last = null;
      for (var d = addDays(fromIso, 1); daysBetween(d, toIso) >= 0; d = addDays(d, 1)) {
        var dl = daysBetween(d, due);
        if (dl === 7 || dl === 3 || dl === 1) last = { dl: dl, d: d };
        else if (dl < 0) { if (!last || last.dl >= 0) last = { dl: -1, d: d }; break; }
      }
      if (!last) return;
      var pr = project(db, ph.project_id), name = phaseName(ph.idx, pr.type), who = assignees(db, ph.id), when = stamp(last.d, '08:00');
      if (last.dl > 0) notify(db, pr.id, ph.idx, 'reminder', 'Phase ' + ph.idx + ', ' + name + ', is due in ' + last.dl + (last.dl === 1 ? ' day.' : ' days.'), who, 'rem:' + ph.id + ':' + last.dl, when);
      else notify(db, pr.id, ph.idx, 'overdue', 'Phase ' + ph.idx + ', ' + name + ', is overdue.', who, 'rem:' + ph.id + ':overdue', when);
    });
  }

  function advanceDays(db, n) {
    var from = today(db);
    db.meta.simulated_today = addDays(from, n);
    runReminders(db, from, db.meta.simulated_today);
    return db;
  }

  function notificationsFor(db, userId) {
    return db.notifications.filter(function (n) { var pr = project(db, n.project_id); return pr && !pr.archived && isMember(db, n.project_id, userId); })
      .sort(function (a, b) {
        var fa = a.for_user_ids.indexOf(userId) >= 0, fb = b.for_user_ids.indexOf(userId) >= 0;
        if (fa !== fb) return fa ? -1 : 1;
        return a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0;
      });
  }
  function unreadCount(db, userId) {
    return notificationsFor(db, userId).filter(function (n) { return n.read_by.indexOf(userId) < 0; }).length;
  }
  function markRead(db, userId, ids) {
    notificationsFor(db, userId).forEach(function (n) {
      if ((!ids || ids.indexOf(n.id) >= 0) && n.read_by.indexOf(userId) < 0) n.read_by.push(userId);
    });
  }

  // ---------- chat (spec 8.11) ----------
  function nowStamp(db) {
    var d = new Date(), hh = ('0' + d.getHours()).slice(-2), mm = ('0' + d.getMinutes()).slice(-2);
    return stamp(today(db), hh + ':' + mm);
  }
  function postMessage(db, projectId, userId, text, phaseIdx) {
    var m = { id: newId('m'), project_id: projectId, user_id: userId, phase_idx: phaseIdx, text: text, created_at: nowStamp(db) };
    db.messages.push(m);
    var author = db.users.find(function (u) { return u.id === userId; });
    var seen = {};
    (text.match(/@([A-Za-z]+)/g) || []).forEach(function (tag) {
      var first = tag.slice(1).toLowerCase();
      var u = db.users.find(function (x) { return x.first.toLowerCase() === first; });
      if (!u || u.id === userId || seen[u.id] || !isMember(db, projectId, u.id)) return;
      seen[u.id] = true;
      notify(db, projectId, phaseIdx, 'mention', (author ? author.name : 'Someone') + ' mentioned you: ' + text, [u.id], null, m.created_at);
    });
    return m;
  }

  // ---------- AI use log (spec 8.12) ----------
  var AI_ACTIONS = {
    cover_letter_check: 'checking the clarity of the cover letter',
    guidelines_check: 'checking the manuscript against the journal author guidelines',
    reference_format: 'formatting references',
    language_polish: 'language polishing',
    journal_recommend: 'suggesting candidate journals'
  };
  function logAi(db, projectId, userId, action, prompt, accepted) {
    var e = { id: newId('a'), project_id: projectId, user_id: userId, action: action, prompt: prompt, accepted: !!accepted, created_at: nowStamp(db) };
    db.ai_log.push(e);
    return e;
  }
  function disclosureStatement(db, projectId) {
    var log = db.ai_log.filter(function (e) { return e.project_id === projectId; });
    if (!log.length) return 'No artificial intelligence tools were used in the preparation of this manuscript.';
    var uses = [], people = [];
    log.forEach(function (e) {
      var u = AI_ACTIONS[e.action] || e.action;
      if (e.accepted && uses.indexOf(u) < 0) uses.push(u);
      var p = db.users.find(function (x) { return x.id === e.user_id; });
      if (p && people.indexOf(p.name) < 0) people.push(p.name);
    });
    function list(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
    if (!uses.length) return 'An AI writing assistant was consulted during preparation, but every suggestion was reviewed and rejected by the authors (' + list(people) + '), so the manuscript contains no AI-generated content.';
    return 'During the preparation of this work the authors used an AI writing assistant for ' + list(uses) + '. ' +
      'Every suggestion was reviewed and accepted or rejected by a named author (' + list(people) + '), and the authors take full responsibility for the content of the publication. ' +
      'The AI tool is not listed as an author, did not generate data or analysis, and was not given any identifiable patient information.';
  }

  // ---------- seed (spec 8.4), all dates relative to the given day ----------
  // Author details are fictional on purpose. 0000-0002-1825-0097 is ORCID's own published example iD (a fictional researcher).
  var USERS = [
    { id: 'u_layla', name: 'Dr. Layla', first: 'Layla', initials: 'DL', colour: '#6b4f3a', email: 'layla@example.org', auth_provider: 'google', title: 'Principal investigator',
      degrees: 'MD, PhD', department: 'Department of Paediatric Surgery', institution: 'Example University Hospital', city: 'Manama', country: 'Kingdom of Bahrain', phone: '+973 0000 0001', orcid: '0000-0002-1825-0097', address: 'PO Box 0000, Manama, Kingdom of Bahrain' },
    { id: 'u_hind', name: 'Hind', first: 'Hind', initials: 'HI', colour: '#4b5d78', email: 'hind@example.org', auth_provider: 'google', title: 'Research fellow',
      degrees: 'MD, MSc (Healthcare Ethics and Law)', department: 'Department of Paediatric Surgery', institution: 'Example University Hospital', city: 'Manama', country: 'Kingdom of Bahrain', phone: '+973 0000 0002', orcid: '', address: 'PO Box 0000, Manama, Kingdom of Bahrain' },
    { id: 'u_kiet', name: 'Kiet', first: 'Kiet', initials: 'KI', colour: '#4f6b4a', email: 'kiet@example.org', auth_provider: 'google', title: 'Resident physician',
      degrees: 'MD', department: 'Department of Surgery', institution: 'Example University Hospital', city: 'Manama', country: 'Kingdom of Bahrain', phone: '', orcid: '', address: '' },
    { id: 'u_priya', name: 'Priya', first: 'Priya', initials: 'PR', colour: '#8a4b5c', email: 'priya@example.org', auth_provider: 'google', title: 'Biostatistician',
      degrees: 'MSc (Biostatistics)', department: 'Research Office', institution: 'Example University Hospital', city: 'Manama', country: 'Kingdom of Bahrain', phone: '', orcid: '', address: '' },
    { id: 'u_duy', name: 'Duy', first: 'Duy', initials: 'DU', colour: '#9a6a2f', email: 'duy@example.org', auth_provider: 'email', title: 'Research assistant',
      degrees: 'BSc', department: 'Research Office', institution: 'Example University Hospital', city: 'Manama', country: 'Kingdom of Bahrain', phone: '', orcid: '', address: '' }
  ];

  function stamp(dayIso, hhmm) { return dayIso + 'T' + (hhmm || '09:00'); }

  // opts: id, title, type, lead, members[], active (phase key), daysLeft, late{key:days}, assign{key:[userIds]}
  function seedProject(db, t, o) {
    var L = DURATIONS[o.type].map(weeksToDays), late = {}, assign = {};
    Object.keys(o.late || {}).forEach(function (k) { late[phaseIdx(k)] = o.late[k]; });
    Object.keys(o.assign).forEach(function (k) { assign[phaseIdx(k)] = o.assign[k]; });
    o = Object.assign({}, o, { active: phaseIdx(o.active), assign: assign });
    var actStart = addDays(t, -(L[o.active - 1] - o.daysLeft));
    var actual = {}; actual[o.active] = { s: actStart, e: null };
    var cur = actStart;
    for (var i = o.active - 1; i >= 1; i--) {
      var s = addDays(cur, -(L[i - 1] + (late[i] || 0)));
      actual[i] = { s: s, e: cur }; cur = s;
    }
    var plan = planPhases(cur, DURATIONS[o.type]);
    db.projects.push({ id: o.id, title: o.title, type: o.type, start_date: cur, lead_id: o.lead, status: 'active',
      drive_folder_url: 'https://drive.google.com/drive/folders/demo-' + o.id, created_at: cur });
    o.members.forEach(function (u) { db.project_members.push({ project_id: o.id, user_id: u, role: u === o.lead ? 'lead' : 'member' }); });
    plan.forEach(function (pp) {
      var st = pp.idx < o.active ? 'done' : pp.idx === o.active ? 'active' : 'upcoming';
      var a = actual[pp.idx] || { s: null, e: null };
      db.phases.push({ id: o.id + '_ph' + pp.idx, project_id: o.id, idx: pp.idx, planned_start: pp.planned_start, planned_end: pp.planned_end,
        actual_start: a.s, actual_end: a.e, status: st, notes: '', reopened: false,
        checklist: PHASES[pp.idx - 1].checklist.map(function (c, k) { return { text: c, done: st === 'done' || (st === 'active' && k === 0) }; }) });
      (o.assign[pp.idx] || []).forEach(function (u) { db.phase_assignees.push({ phase_id: o.id + '_ph' + pp.idx, user_id: u }); });
    });
  }

  function seedDoc(db, projectId, key, name, kind) {
    db.documents.push({ id: 'd' + (db.documents.length + 1), phase_id: projectId + '_ph' + phaseIdx(key), name: name, kind: kind,
      drive_url: 'https://drive.google.com/file/d/demo-' + (db.documents.length + 1) });
  }
  function seedMsg(db, t, projectId, userId, daysAgo, hhmm, phase, text) {
    db.messages.push({ id: 'm' + (db.messages.length + 1), project_id: projectId, user_id: userId, phase_idx: phaseIdx(phase),
      text: text, created_at: stamp(addDays(t, -daysAgo), hhmm) });
  }
  // The notification text is built from the phase key, so it always names the right number.
  function seedNote(db, t, projectId, phase, type, tail, forIds, daysAgo, readBy, remSuffix) {
    var i = phaseIdx(phase), pr = project(db, projectId);
    var text = type === 'assigned' ? 'You were assigned to phase ' + i + ', ' + phaseName(i, pr.type) + '.' : 'Phase ' + i + ', ' + phaseName(i, pr.type) + ', ' + tail;
    db.notifications.push({ id: 'n' + (db.notifications.length + 1), project_id: projectId, phase_idx: i, type: type, text: text,
      for_user_ids: forIds, created_at: stamp(addDays(t, -daysAgo), '08:00'), read_by: readBy || [], key: remSuffix ? 'rem:' + projectId + '_ph' + i + ':' + remSuffix : null });
  }

  function buildSeed(t) {
    var db = { users: USERS.map(function (u) { return Object.assign({}, u); }), projects: [], project_members: [], phases: [], phase_assignees: [],
      documents: [], messages: [], notifications: [], ai_log: [], journal_shortlist: [],
      meta: { simulated_today: t, seeded_on: t, current_user_id: null, version: 1 } };
    var ALL = ['u_layla', 'u_hind', 'u_kiet', 'u_priya', 'u_duy'];
    // Client example: Hind and Kiet write the proposal, Priya does statistics, Hind does manuscript prep, Kiet and Duy do literature reviews.
    function team(lead, extra) {
      return { concept: [lead], prelim_review: ['u_kiet', 'u_duy'], authorship1: [lead], proposal: ['u_hind', 'u_kiet'], ethics: [lead, 'u_hind'],
        data: ['u_hind', 'u_duy'], authorship2: [lead], title_page: [lead], stats: ['u_priya'], manuscript: ['u_hind'], ext_review: ['u_kiet', 'u_duy'],
        editing: ['u_hind', 'u_kiet'], finalisation: [lead, 'u_hind'], journals: ['u_hind'], submission: ['u_hind', extra || lead] };
    }
    var trialTeam = team('u_layla'); trialTeam.prelim_review = ['u_kiet']; trialTeam.data = ['u_hind', 'u_kiet']; trialTeam.ext_review = ['u_kiet'];
    var caseTeam = team('u_hind', 'u_layla'); caseTeam.concept = ['u_hind', 'u_layla']; caseTeam.ethics = ['u_hind'];

    seedProject(db, t, { id: 'p_retro', title: 'Outcomes of early mobilisation after hip fracture surgery', type: 'retrospective',
      lead: 'u_layla', members: ALL, active: 'stats', daysLeft: 12, late: { ethics: 4 }, assign: team('u_layla') });
    seedProject(db, t, { id: 'p_prosp', title: 'Early screening for gestational diabetes: a prospective cohort', type: 'prospective',
      lead: 'u_layla', members: ALL, active: 'ethics', daysLeft: -7, late: {}, assign: team('u_layla') });
    seedProject(db, t, { id: 'p_trial', title: 'Phase II trial of a topical agent for diabetic foot ulcers', type: 'clinical_trial',
      lead: 'u_layla', members: ['u_layla', 'u_hind', 'u_kiet', 'u_priya'], active: 'proposal', daysLeft: 40, late: {}, assign: trialTeam });
    seedProject(db, t, { id: 'p_case', title: 'Atypical presentation of Kawasaki disease in an adolescent: a case report', type: 'case_report',
      lead: 'u_hind', members: ALL, active: 'journals', daysLeft: 2, late: { ethics: 5, data: 2, editing: 3 }, assign: caseTeam });

    // Author order agreed at the authorship meetings that have already happened. Priya moved up at the second meeting.
    function order(pid, meeting, ids, by) {
      var pr = project(db, pid), ph = projectPhases(db, pid)[phaseIdx(meeting === 1 ? 'authorship1' : 'authorship2') - 1];
      pr.authorship = pr.authorship || {};
      pr.authorship[meeting] = { order: ids, recorded_at: ph.actual_end || ph.planned_end, recorded_by: by };
    }
    order('p_retro', 1, ['u_hind', 'u_kiet', 'u_duy', 'u_priya', 'u_layla'], 'u_layla');
    order('p_retro', 2, ['u_hind', 'u_priya', 'u_kiet', 'u_duy', 'u_layla'], 'u_layla');
    order('p_prosp', 1, ['u_hind', 'u_kiet', 'u_duy', 'u_priya', 'u_layla'], 'u_layla');
    order('p_trial', 1, ['u_kiet', 'u_hind', 'u_priya', 'u_layla'], 'u_layla');
    order('p_case', 1, ['u_hind', 'u_duy', 'u_kiet', 'u_priya', 'u_layla'], 'u_hind');
    order('p_case', 2, ['u_hind', 'u_kiet', 'u_duy', 'u_priya', 'u_layla'], 'u_hind');
    project(db, 'p_retro').title_page = { corresponding: 'u_layla', running_title: 'Early mobilisation after hip fracture', keywords: 'hip fracture; early mobilisation; length of stay; retrospective cohort',
      word_count: '', funding: 'None', conflicts: 'The authors declare no conflicts of interest.',
      contributions: { u_hind: ['conceptualization', 'writing_original'], u_priya: ['formal_analysis', 'visualization'], u_kiet: ['investigation', 'data_curation'], u_duy: ['data_curation'], u_layla: ['supervision', 'writing_review'] } };
    project(db, 'p_case').title_page = { corresponding: 'u_hind', running_title: 'Atypical Kawasaki disease in an adolescent', keywords: 'Kawasaki disease; adolescent; echocardiography; case report',
      word_count: '1450', funding: 'None', conflicts: 'The authors declare no conflicts of interest.',
      contributions: { u_hind: ['conceptualization', 'writing_original', 'writing_review'], u_kiet: ['investigation', 'writing_review'], u_duy: ['data_curation', 'visualization'], u_priya: ['validation'], u_layla: ['supervision'] } };

    // Documents (sample names, Drive in the full version)
    seedDoc(db, 'p_retro', 'proposal', 'Study protocol v3.docx', 'doc');
    seedDoc(db, 'p_retro', 'ethics', 'Ethics approval letter.pdf', 'pdf');
    seedDoc(db, 'p_retro', 'data', 'Data collection sheet (de-identified).xlsx', 'sheet');
    seedDoc(db, 'p_retro', 'stats', 'Analysis plan.docx', 'doc');
    seedDoc(db, 'p_prosp', 'proposal', 'Cohort study proposal v2.docx', 'doc');
    seedDoc(db, 'p_prosp', 'ethics', 'Ethics application form.pdf', 'pdf');
    seedDoc(db, 'p_prosp', 'ethics', 'Participant consent form.docx', 'doc');
    seedDoc(db, 'p_trial', 'prelim_review', 'Literature summary table.xlsx', 'sheet');
    seedDoc(db, 'p_trial', 'proposal', 'Trial protocol draft v1.docx', 'doc');
    seedDoc(db, 'p_case', 'proposal', 'Case report outline.docx', 'doc');
    seedDoc(db, 'p_case', 'ethics', 'Patient consent for publication.pdf', 'pdf');
    seedDoc(db, 'p_case', 'finalisation', 'Manuscript final v5.docx', 'doc');
    seedDoc(db, 'p_case', 'finalisation', 'Figure 1 clinical timeline.png', 'image');

    // Chat
    seedMsg(db, t, 'p_retro', 'u_layla', 20, '09:10', 'data', 'Data collection is closed. Thank you Hind and Duy, 312 patients in total.');
    seedMsg(db, t, 'p_retro', 'u_duy', 20, '09:25', 'data', 'Great. I have removed all names and file numbers from the sheet before sharing.');
    seedMsg(db, t, 'p_retro', 'u_layla', 17, '13:00', 'authorship2', 'Thanks all for the authorship meeting. Priya moves to second author for leading the analysis.');
    seedMsg(db, t, 'p_retro', 'u_priya', 15, '11:02', 'stats', 'Started cleaning the dataset. 9 records have missing discharge dates, I will flag them.');
    seedMsg(db, t, 'p_retro', 'u_hind', 15, '11:40', 'stats', '@Priya I can check those 9 against the ward log tomorrow.');
    seedMsg(db, t, 'p_retro', 'u_priya', 6, '14:15', 'stats', 'First pass of the regression is done. Early mobilisation looks associated with shorter stay.');
    seedMsg(db, t, 'p_retro', 'u_kiet', 6, '14:30', 'stats', 'Nice. I will start pulling recent papers for the discussion section.');
    seedMsg(db, t, 'p_retro', 'u_layla', 1, '08:45', 'stats', 'Please aim to have tables 1 to 3 ready before the phase deadline.');
    seedMsg(db, t, 'p_prosp', 'u_layla', 30, '10:00', 'ethics', 'Ethics application submitted today. Expect queries within 3 weeks.');
    seedMsg(db, t, 'p_prosp', 'u_hind', 18, '12:20', 'ethics', 'The committee asked for a revised consent form in Arabic and English.');
    seedMsg(db, t, 'p_prosp', 'u_kiet', 17, '09:05', 'ethics', 'Revised consent form is uploaded to the phase documents.');
    seedMsg(db, t, 'p_prosp', 'u_layla', 8, '16:30', 'ethics', 'Still waiting for the committee meeting. This will push our timeline.');
    seedMsg(db, t, 'p_prosp', 'u_priya', 7, '10:10', 'data', 'Meanwhile I have drafted the data dictionary for recruitment.');
    seedMsg(db, t, 'p_prosp', 'u_hind', 2, '13:50', 'ethics', '@Layla the committee confirmed our slot for next week.');
    seedMsg(db, t, 'p_trial', 'u_layla', 25, '09:00', 'prelim_review', 'Welcome to the trial team. Kiet is leading the first literature pass.');
    seedMsg(db, t, 'p_trial', 'u_kiet', 12, '15:00', 'prelim_review', 'Literature summary is done, 24 relevant trials. Table is in the documents.');
    seedMsg(db, t, 'p_trial', 'u_hind', 10, '10:30', 'proposal', 'Starting the protocol. I will take background and aims.');
    seedMsg(db, t, 'p_trial', 'u_kiet', 10, '10:45', 'proposal', 'I will draft the methods and the randomisation section.');
    seedMsg(db, t, 'p_trial', 'u_priya', 5, '12:00', 'proposal', '@Kiet send me the expected effect size and I will do the sample size calculation.');
    seedMsg(db, t, 'p_trial', 'u_layla', 2, '17:20', 'proposal', 'Good progress. Let us review the draft together on Thursday.');
    seedMsg(db, t, 'p_case', 'u_hind', 14, '09:30', 'finalisation', 'Final manuscript v5 is uploaded. Please give it one last read.');
    seedMsg(db, t, 'p_case', 'u_layla', 13, '18:00', 'finalisation', 'Approved from my side. Lovely clinical timeline figure.');
    seedMsg(db, t, 'p_case', 'u_kiet', 12, '08:40', 'finalisation', 'Approved. I fixed two reference numbers.');
    seedMsg(db, t, 'p_case', 'u_duy', 4, '11:15', 'journals', 'The app recommended five journals. Paediatrics focused ones look strongest.');
    seedMsg(db, t, 'p_case', 'u_hind', 3, '09:50', 'journals', '@Duy agreed. Let us shortlist two and decide by Wednesday.');
    seedMsg(db, t, 'p_case', 'u_priya', 3, '10:05', 'journals', 'Remember to check the word limit for case reports, some allow only 1500 words.');

    // Existing notifications
    seedNote(db, t, 'p_retro', 'data', 'completed', 'is complete.', [], 20, ALL);
    seedNote(db, t, 'p_retro', 'stats', 'activated', 'is now active.', ['u_priya'], 20, ALL);
    seedNote(db, t, 'p_prosp', 'ethics', 'overdue', 'is overdue.', ['u_layla', 'u_hind'], 6, ['u_layla'], 'overdue');
    seedNote(db, t, 'p_case', 'journals', 'reminder', 'is due in 3 days.', ['u_hind'], 1, [], '3');
    seedNote(db, t, 'p_trial', 'proposal', 'assigned', '', ['u_kiet'], 10, ['u_kiet']);
    return db;
  }

  // Returns the new project id, or null (and changes nothing) when the start date or a duration is out of range.
  function createProject(db, o, leadId) {
    if (!validIso(o.start) || Math.abs(daysBetween(today(db), o.start)) > 3653) return null;
    if (!o.weeks || o.weeks.length !== N || !o.weeks.every(validWeeks)) return null;
    var id = newId('p');
    db.projects.push({ id: id, title: o.title, type: o.type, start_date: o.start, lead_id: leadId, status: 'active',
      drive_folder_url: 'https://drive.google.com/drive/folders/demo-' + id, created_at: today(db) });
    db.project_members.push({ project_id: id, user_id: leadId, role: 'lead' });
    (o.memberIds || []).forEach(function (u) { if (u !== leadId) db.project_members.push({ project_id: id, user_id: u, role: 'member' }); });
    planPhases(o.start, o.weeks).forEach(function (pp) {
      var first = pp.idx === 1;
      db.phases.push({ id: id + '_ph' + pp.idx, project_id: id, idx: pp.idx, planned_start: pp.planned_start, planned_end: pp.planned_end,
        actual_start: first ? o.start : null, actual_end: null, status: first ? 'active' : 'upcoming', notes: '', reopened: false,
        checklist: PHASES[pp.idx - 1].checklist.map(function (c) { return { text: c, done: false }; }) });
    });
    db.phase_assignees.push({ phase_id: id + '_ph1', user_id: leadId });
    return id;
  }

  // ---------- storage ----------
  var STORAGE_KEY = 'rt_demo_v1';
  // Every project must have all N phases with valid dates, or the screens cannot draw it.
  function renderable(db) {
    if (!db || !db.meta || db.meta.version !== 1 || !Array.isArray(db.projects) || !Array.isArray(db.phases)) return false;
    var arrays = ['users', 'project_members', 'phase_assignees', 'documents', 'messages', 'notifications', 'ai_log', 'journal_shortlist'];
    if (!arrays.every(function (k) { return Array.isArray(db[k]); })) return false;
    if (!validIso(db.meta.simulated_today)) return false;
    return db.projects.every(function (p) {
      var phs = projectPhases(db, p.id);
      return validIso(p.start_date) && phs.length === N && phs.every(function (ph) { return validIso(ph.planned_start) && validIso(ph.planned_end); });
    });
  }
  // A new real day starts from fresh sample data (so a rehearsal never leaves stale dates), keeping who is signed in.
  function load(storage, realTodayIso) {
    var who = null;
    try {
      var raw = storage && storage.getItem(STORAGE_KEY);
      if (raw) {
        var db = JSON.parse(raw);
        if (renderable(db)) {
          if (db.meta.seeded_on === realTodayIso) return db;
          who = db.meta.current_user_id || null;
        }
      }
    } catch (e) { /* fall through to a fresh seed */ }
    var fresh = buildSeed(realTodayIso);
    if (who && fresh.users.some(function (u) { return u.id === who; })) fresh.meta.current_user_id = who;
    return fresh;
  }
  function save(storage, db) {
    try { storage.setItem(STORAGE_KEY, JSON.stringify(db)); return true; } catch (e) { return false; }
  }
  function reset(storage, realTodayIso) {
    var db = buildSeed(realTodayIso);
    save(storage, db);
    return db;
  }

  var api = {
    buildSeed: buildSeed, createProject: createProject, USERS: USERS, MAX_WEEKS: MAX_WEEKS, validIso: validIso, renderable: renderable, STORAGE_KEY: STORAGE_KEY, load: load, save: save, reset: reset,
    PHASES: PHASES, TYPES: TYPES, DURATIONS: DURATIONS, N: N, phaseIdx: phaseIdx, phaseKey: phaseKey,
    addDays: addDays, daysBetween: daysBetween, weeksToDays: weeksToDays,
    planPhases: planPhases, phaseName: phaseName,
    project: project, phaseById: phaseById, projectPhases: projectPhases, role: role, isLead: isLead, isMember: isMember,
    assignees: assignees, currentPhaseIdx: currentPhaseIdx, forecast: forecast, summary: summary,
    canComplete: canComplete, completePhase: completePhase, reopenPhase: reopenPhase, setDuration: setDuration,
    assign: assign, unassign: unassign,
    addMember: addMember, checkInvite: checkInvite, inviteUser: inviteUser,
    CREDIT: CREDIT, setTitlePage: setTitlePage, canEditTitlePage: canEditTitlePage, titlePageData: titlePageData, crc32: crc32, buildTitlePageDocx: buildTitlePageDocx,
    setAuthorOrder: setAuthorOrder, authorOrder: authorOrder, checkOrcid: checkOrcid, orcidUrl: orcidUrl, editProfile: editProfile,
    driveState: driveState, connectDrive: connectDrive, disconnectDrive: disconnectDrive, drivePath: drivePath,
    people: people, activeProjectCount: activeProjectCount, addPerson: addPerson, editPerson: editPerson, removePerson: removePerson, removeMember: removeMember, changeLead: changeLead,
    archiveProject: archiveProject, unarchiveProject: unarchiveProject, deleteProject: deleteProject,
    MAX_ITEM: MAX_ITEM, canEditPhase: canEditPhase, addChecklistItem: addChecklistItem,
    renameChecklistItem: renameChecklistItem, removeChecklistItem: removeChecklistItem,
    notify: notify, runReminders: runReminders, advanceDays: advanceDays, notificationsFor: notificationsFor,
    unreadCount: unreadCount, markRead: markRead, postMessage: postMessage,
    AI_ACTIONS: AI_ACTIONS, logAi: logAi, disclosureStatement: disclosureStatement
  };
  return api;
})();
if (typeof module !== 'undefined') module.exports = RT;
