// Research Tracker demo, core logic. No DOM, no network. Tested with: node --test research-tracker-core.test.js
var RT = (function () {
  'use strict';

  var PHASES = [
    { idx: 1, name: 'Concept / Medical Question', srName: null, checklist: ['Define the clinical question (PICO)', 'Agree on primary outcome', 'Confirm feasibility with the lead'] },
    { idx: 2, name: 'Preliminary Literature Review', srName: null, checklist: ['Search PubMed and Google Scholar', 'Summarise 10 to 15 key papers', 'Identify the gap this study fills'] },
    { idx: 3, name: 'Study Proposal Preparation', srName: null, checklist: ['Write background and aims', 'Define methods and sample size', 'Draft data collection sheet', 'Lead review of the proposal'] },
    { idx: 4, name: 'Ethical and Research Approval', srName: 'Protocol Registration (e.g. PROSPERO)', checklist: ['Submit to the ethics committee', 'Answer reviewer queries', 'Upload the approval letter'] },
    { idx: 5, name: 'Data Collection', srName: 'Search and Screening', checklist: ['Set up the data sheet', 'Collect data', 'Check completeness and de-identify'] },
    { idx: 6, name: 'Data Processing & Statistical Analysis', srName: null, checklist: ['Clean the dataset', 'Run the planned analysis', 'Prepare tables and figures'] },
    { idx: 7, name: 'Manuscript Preparation', srName: null, checklist: ['Draft introduction and methods', 'Write results from the tables', 'Draft discussion and conclusion'] },
    { idx: 8, name: 'Extensive Literature Review', srName: null, checklist: ['Update the literature search', 'Compare findings with recent studies', 'Add references to the discussion'] },
    { idx: 9, name: 'Manuscript Editing', srName: null, checklist: ['Co-author review round', 'Resolve comments', 'Check consistency of numbers'] },
    { idx: 10, name: 'Manuscript Finalisation', srName: null, checklist: ['Final read by all authors', 'Author contributions and conflicts of interest', 'Approve the final version'] },
    { idx: 11, name: 'Journal Hunting and Recommended Journals', srName: null, checklist: ['Review recommended journals', 'Shortlist 2 to 3 journals', 'Pick the target journal'] },
    { idx: 12, name: 'Submission Process and Editing', srName: null, checklist: ['Format to journal guidelines', 'Write the cover letter', 'Submit and respond to reviewers'] }
  ];

  var TYPES = [
    { key: 'retrospective', label: 'Retrospective' },
    { key: 'prospective', label: 'Prospective' },
    { key: 'clinical_trial', label: 'Clinical Trial' },
    { key: 'case_series', label: 'Case Series' },
    { key: 'case_report', label: 'Case Report' },
    { key: 'systematic_review', label: 'Systematic Review' }
  ];

  // Weeks per phase, spec 8.8.
  var DURATIONS = {
    retrospective:     [1, 2, 3, 6, 8, 4, 4, 2, 2, 1, 1, 4],
    prospective:       [2, 2, 4, 8, 26, 6, 4, 2, 2, 1, 1, 4],
    clinical_trial:    [3, 4, 8, 12, 52, 8, 6, 3, 3, 2, 1, 6],
    case_series:       [1, 1, 2, 4, 6, 2, 3, 2, 1, 1, 1, 3],
    case_report:       [0.5, 1, 1, 2, 1, 0.5, 1, 1, 1, 0.5, 0.5, 2],
    systematic_review: [1, 2, 3, 2, 6, 4, 4, 1, 2, 1, 1, 4]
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
    for (var i = 0; i < 12; i++) {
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
    return a ? a.idx : 12;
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
    var plannedFinish = phs[11].planned_end, forecastFinish = fc[11].end;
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
    if (ph.idx === 12) { pr.status = 'completed'; return { ok: true }; }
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
    for (var i = ph.idx; i < 12; i++) {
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
  var USERS = [
    { id: 'u_layla', name: 'Dr. Layla', first: 'Layla', initials: 'DL', colour: '#6b4f3a', email: 'layla@example.org', auth_provider: 'google', title: 'Principal investigator' },
    { id: 'u_hind', name: 'Hind', first: 'Hind', initials: 'HI', colour: '#4b5d78', email: 'hind@example.org', auth_provider: 'google', title: 'Research fellow' },
    { id: 'u_kiet', name: 'Kiet', first: 'Kiet', initials: 'KI', colour: '#4f6b4a', email: 'kiet@example.org', auth_provider: 'google', title: 'Resident physician' },
    { id: 'u_priya', name: 'Priya', first: 'Priya', initials: 'PR', colour: '#8a4b5c', email: 'priya@example.org', auth_provider: 'google', title: 'Biostatistician' },
    { id: 'u_duy', name: 'Duy', first: 'Duy', initials: 'DU', colour: '#9a6a2f', email: 'duy@example.org', auth_provider: 'email', title: 'Research assistant' }
  ];

  function stamp(dayIso, hhmm) { return dayIso + 'T' + (hhmm || '09:00'); }

  // opts: id, title, type, lead, members[], active, daysLeft, late{idx:days}, assign{idx:[userIds]}
  function seedProject(db, t, o) {
    var L = DURATIONS[o.type].map(weeksToDays), late = o.late || {};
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

  function seedDoc(db, projectId, idx, name, kind) {
    db.documents.push({ id: 'd' + (db.documents.length + 1), phase_id: projectId + '_ph' + idx, name: name, kind: kind,
      drive_url: 'https://drive.google.com/file/d/demo-' + (db.documents.length + 1) });
  }
  function seedMsg(db, t, projectId, userId, daysAgo, hhmm, phaseIdx, text) {
    db.messages.push({ id: 'm' + (db.messages.length + 1), project_id: projectId, user_id: userId, phase_idx: phaseIdx,
      text: text, created_at: stamp(addDays(t, -daysAgo), hhmm) });
  }
  function seedNote(db, t, projectId, phaseIdx, type, text, forIds, daysAgo, readBy, key) {
    db.notifications.push({ id: 'n' + (db.notifications.length + 1), project_id: projectId, phase_idx: phaseIdx, type: type, text: text,
      for_user_ids: forIds, created_at: stamp(addDays(t, -daysAgo), '08:00'), read_by: readBy || [], key: key || null });
  }

  function buildSeed(t) {
    var db = { users: USERS.map(function (u) { return Object.assign({}, u); }), projects: [], project_members: [], phases: [], phase_assignees: [],
      documents: [], messages: [], notifications: [], ai_log: [], journal_shortlist: [],
      meta: { simulated_today: t, seeded_on: t, current_user_id: null, version: 1 } };
    var ALL = ['u_layla', 'u_hind', 'u_kiet', 'u_priya', 'u_duy'];
    function team(lead, extra) {
      return { 1: [lead], 2: ['u_kiet', 'u_duy'], 3: ['u_hind', 'u_kiet'], 4: [lead, 'u_hind'], 5: ['u_hind', 'u_duy'], 6: ['u_priya'],
        7: ['u_hind'], 8: ['u_kiet', 'u_duy'], 9: ['u_hind', 'u_kiet'], 10: [lead, 'u_hind'], 11: ['u_hind'], 12: ['u_hind', extra || lead] };
    }
    var trialTeam = team('u_layla'); trialTeam[2] = ['u_kiet']; trialTeam[5] = ['u_hind', 'u_kiet']; trialTeam[8] = ['u_kiet'];
    var caseTeam = team('u_hind', 'u_layla'); caseTeam[1] = ['u_hind', 'u_layla']; caseTeam[4] = ['u_hind'];

    seedProject(db, t, { id: 'p_retro', title: 'Outcomes of early mobilisation after hip fracture surgery', type: 'retrospective',
      lead: 'u_layla', members: ALL, active: 6, daysLeft: 12, late: { 4: 4 }, assign: team('u_layla') });
    seedProject(db, t, { id: 'p_prosp', title: 'Early screening for gestational diabetes: a prospective cohort', type: 'prospective',
      lead: 'u_layla', members: ALL, active: 4, daysLeft: -7, late: {}, assign: team('u_layla') });
    seedProject(db, t, { id: 'p_trial', title: 'Phase II trial of a topical agent for diabetic foot ulcers', type: 'clinical_trial',
      lead: 'u_layla', members: ['u_layla', 'u_hind', 'u_kiet', 'u_priya'], active: 3, daysLeft: 40, late: {}, assign: trialTeam });
    seedProject(db, t, { id: 'p_case', title: 'Atypical presentation of Kawasaki disease in an adolescent: a case report', type: 'case_report',
      lead: 'u_hind', members: ALL, active: 11, daysLeft: 2, late: { 4: 5, 5: 2, 9: 3 }, assign: caseTeam });

    // Documents (sample names, Drive in the full version)
    seedDoc(db, 'p_retro', 3, 'Study protocol v3.docx', 'doc');
    seedDoc(db, 'p_retro', 4, 'Ethics approval letter.pdf', 'pdf');
    seedDoc(db, 'p_retro', 5, 'Data collection sheet (de-identified).xlsx', 'sheet');
    seedDoc(db, 'p_retro', 6, 'Analysis plan.docx', 'doc');
    seedDoc(db, 'p_prosp', 3, 'Cohort study proposal v2.docx', 'doc');
    seedDoc(db, 'p_prosp', 4, 'Ethics application form.pdf', 'pdf');
    seedDoc(db, 'p_prosp', 4, 'Participant consent form.docx', 'doc');
    seedDoc(db, 'p_trial', 2, 'Literature summary table.xlsx', 'sheet');
    seedDoc(db, 'p_trial', 3, 'Trial protocol draft v1.docx', 'doc');
    seedDoc(db, 'p_case', 3, 'Case report outline.docx', 'doc');
    seedDoc(db, 'p_case', 4, 'Patient consent for publication.pdf', 'pdf');
    seedDoc(db, 'p_case', 10, 'Manuscript final v5.docx', 'doc');
    seedDoc(db, 'p_case', 10, 'Figure 1 clinical timeline.png', 'image');

    // Chat
    seedMsg(db, t, 'p_retro', 'u_layla', 20, '09:10', 5, 'Data collection is closed. Thank you Hind and Duy, 312 patients in total.');
    seedMsg(db, t, 'p_retro', 'u_duy', 20, '09:25', 5, 'Great. I have removed all names and file numbers from the sheet before sharing.');
    seedMsg(db, t, 'p_retro', 'u_priya', 15, '11:02', 6, 'Started cleaning the dataset. 9 records have missing discharge dates, I will flag them.');
    seedMsg(db, t, 'p_retro', 'u_hind', 15, '11:40', 6, '@Priya I can check those 9 against the ward log tomorrow.');
    seedMsg(db, t, 'p_retro', 'u_priya', 6, '14:15', 6, 'First pass of the regression is done. Early mobilisation looks associated with shorter stay.');
    seedMsg(db, t, 'p_retro', 'u_kiet', 6, '14:30', 6, 'Nice. I will start pulling recent papers for the discussion section.');
    seedMsg(db, t, 'p_retro', 'u_layla', 1, '08:45', 6, 'Please aim to have tables 1 to 3 ready before the phase deadline.');
    seedMsg(db, t, 'p_prosp', 'u_layla', 30, '10:00', 4, 'Ethics application submitted today. Expect queries within 3 weeks.');
    seedMsg(db, t, 'p_prosp', 'u_hind', 18, '12:20', 4, 'The committee asked for a revised consent form in Arabic and English.');
    seedMsg(db, t, 'p_prosp', 'u_kiet', 17, '09:05', 4, 'Revised consent form is uploaded to the phase documents.');
    seedMsg(db, t, 'p_prosp', 'u_layla', 8, '16:30', 4, 'Still waiting for the committee meeting. This will push our timeline.');
    seedMsg(db, t, 'p_prosp', 'u_priya', 7, '10:10', 5, 'Meanwhile I have drafted the data dictionary for recruitment.');
    seedMsg(db, t, 'p_prosp', 'u_hind', 2, '13:50', 4, '@Layla the committee confirmed our slot for next week.');
    seedMsg(db, t, 'p_trial', 'u_layla', 25, '09:00', 2, 'Welcome to the trial team. Kiet is leading the first literature pass.');
    seedMsg(db, t, 'p_trial', 'u_kiet', 12, '15:00', 2, 'Literature summary is done, 24 relevant trials. Table is in the documents.');
    seedMsg(db, t, 'p_trial', 'u_hind', 10, '10:30', 3, 'Starting the protocol. I will take background and aims.');
    seedMsg(db, t, 'p_trial', 'u_kiet', 10, '10:45', 3, 'I will draft the methods and the randomisation section.');
    seedMsg(db, t, 'p_trial', 'u_priya', 5, '12:00', 3, '@Kiet send me the expected effect size and I will do the sample size calculation.');
    seedMsg(db, t, 'p_trial', 'u_layla', 2, '17:20', 3, 'Good progress. Let us review the draft together on Thursday.');
    seedMsg(db, t, 'p_case', 'u_hind', 14, '09:30', 10, 'Final manuscript v5 is uploaded. Please give it one last read.');
    seedMsg(db, t, 'p_case', 'u_layla', 13, '18:00', 10, 'Approved from my side. Lovely clinical timeline figure.');
    seedMsg(db, t, 'p_case', 'u_kiet', 12, '08:40', 10, 'Approved. I fixed two reference numbers.');
    seedMsg(db, t, 'p_case', 'u_duy', 4, '11:15', 11, 'The app recommended five journals. Paediatrics focused ones look strongest.');
    seedMsg(db, t, 'p_case', 'u_hind', 3, '09:50', 11, '@Duy agreed. Let us shortlist two and decide by Wednesday.');
    seedMsg(db, t, 'p_case', 'u_priya', 3, '10:05', 11, 'Remember to check the word limit for case reports, some allow only 1500 words.');

    // Existing notifications
    seedNote(db, t, 'p_retro', 5, 'completed', 'Phase 5, Data Collection, is complete.', [], 20, ALL);
    seedNote(db, t, 'p_retro', 6, 'activated', 'Phase 6, Data Processing & Statistical Analysis, is now active.', ['u_priya'], 20, ALL);
    seedNote(db, t, 'p_prosp', 4, 'overdue', 'Phase 4, Ethical and Research Approval, is overdue.', ['u_layla', 'u_hind'], 6, ['u_layla'], 'rem:p_prosp_ph4:overdue');
    seedNote(db, t, 'p_case', 11, 'reminder', 'Phase 11, Journal Hunting and Recommended Journals, is due in 3 days.', ['u_hind'], 1, [], 'rem:p_case_ph11:3');
    seedNote(db, t, 'p_trial', 3, 'assigned', 'You were assigned to phase 3, Study Proposal Preparation.', ['u_kiet'], 10, ['u_kiet']);
    return db;
  }

  // Returns the new project id, or null (and changes nothing) when the start date or a duration is out of range.
  function createProject(db, o, leadId) {
    if (!validIso(o.start) || Math.abs(daysBetween(today(db), o.start)) > 3653) return null;
    if (!o.weeks || o.weeks.length !== 12 || !o.weeks.every(validWeeks)) return null;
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
  // Every project must have 12 phases with valid dates, or the screens cannot draw it.
  function renderable(db) {
    if (!db || !db.meta || db.meta.version !== 1 || !Array.isArray(db.projects) || !Array.isArray(db.phases)) return false;
    var arrays = ['users', 'project_members', 'phase_assignees', 'documents', 'messages', 'notifications', 'ai_log', 'journal_shortlist'];
    if (!arrays.every(function (k) { return Array.isArray(db[k]); })) return false;
    if (!validIso(db.meta.simulated_today)) return false;
    return db.projects.every(function (p) {
      var phs = projectPhases(db, p.id);
      return validIso(p.start_date) && phs.length === 12 && phs.every(function (ph) { return validIso(ph.planned_start) && validIso(ph.planned_end); });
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
    PHASES: PHASES, TYPES: TYPES, DURATIONS: DURATIONS,
    addDays: addDays, daysBetween: daysBetween, weeksToDays: weeksToDays,
    planPhases: planPhases, phaseName: phaseName,
    project: project, phaseById: phaseById, projectPhases: projectPhases, role: role, isLead: isLead, isMember: isMember,
    assignees: assignees, currentPhaseIdx: currentPhaseIdx, forecast: forecast, summary: summary,
    canComplete: canComplete, completePhase: completePhase, reopenPhase: reopenPhase, setDuration: setDuration,
    assign: assign, unassign: unassign,
    addMember: addMember, checkInvite: checkInvite, inviteUser: inviteUser,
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
