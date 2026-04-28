const http = require('http');

function api(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({
      hostname: 'localhost', port: 3000, path, method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}),
      }
    }, res => {
      let buf = '';
      res.on('data', d => buf += d);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(buf) }); }
        catch { resolve({ status: res.statusCode, body: buf }); }
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

const PASSWORD = 'Password123!';
const VIEWER_NAMES = ['Alice Chen', 'Bob Martinez', 'Carol Singh', 'David Kim', 'Eva Torres'];

async function seed() {
  // 1. Register owner1
  const o = await api('POST', '/api/auth/register', {
    email: 'owner1@taskvault.com', password: PASSWORD, name: 'Owner One'
  });
  if (o.status !== 201) { console.error('owner1 failed:', JSON.stringify(o.body)); process.exit(1); }
  const ownerToken = o.body.data.accessToken;
  console.log('OK owner1 registered');

  // 2. Create org
  const orgRes = await api('POST', '/api/organizations', { name: 'TurboVets HQ' }, ownerToken);
  if (orgRes.status !== 201) { console.error('org failed:', JSON.stringify(orgRes.body)); process.exit(1); }
  const { adminInviteId, viewerInviteId } = orgRes.body.data;
  console.log('OK org created: TurboVets HQ');
  console.log('   Admin invite :', adminInviteId);
  console.log('   Viewer invite:', viewerInviteId);

  // 3. Register admin1
  const a = await api('POST', '/api/auth/register', {
    email: 'admin1@taskvault.com', password: PASSWORD, name: 'Admin One', inviteCode: adminInviteId
  });
  if (a.status !== 201) { console.error('admin1 failed:', JSON.stringify(a.body)); process.exit(1); }
  const adminToken = a.body.data.accessToken;
  console.log('OK admin1 registered (role: ' + a.body.data.user.role + ')');

  // 4. Register viewer1–5
  for (let i = 1; i <= 5; i++) {
    const v = await api('POST', '/api/auth/register', {
      email: 'viewer' + i + '@taskvault.com',
      password: PASSWORD,
      name: VIEWER_NAMES[i - 1],
      inviteCode: viewerInviteId
    });
    if (v.status !== 201) { console.error('viewer' + i + ' failed:', JSON.stringify(v.body)); process.exit(1); }
    console.log('OK viewer' + i + ' registered as ' + VIEWER_NAMES[i - 1]);
  }

  // 5. Get member list to resolve viewer IDs
  const members = await api('GET', '/api/users/org-members', null, adminToken);
  const viewers = members.body.data.filter(m => m.role === 'viewer');
  console.log('OK org members loaded:', viewers.map(v => v.name).join(', '));

  // 6. Create 12 tasks
  const tasks = [
    {
      title: 'Investigate auth token expiry issue',
      description: 'Users report being logged out unexpectedly. Investigate JWT expiry handling in the frontend interceptor and document findings.',
      status: 'in_progress', priority: 'critical', category: 'work',
      tags: ['auth', 'jwt', 'bug'], assignee: viewers[0]
    },
    {
      title: 'Write unit tests for RBAC guards',
      description: 'Expand test coverage for RolesGuard. Target edge cases: role inheritance, cross-org access attempts, and null orgId scenarios.',
      status: 'todo', priority: 'high', category: 'work',
      tags: ['testing', 'rbac', 'jest'], assignee: viewers[1]
    },
    {
      title: 'Refactor task list query performance',
      description: 'GET /tasks is slow for orgs with 500+ tasks. Profile the TypeORM findAndCount call and add a composite index on org_id, status, created_at.',
      status: 'in_review', priority: 'high', category: 'work',
      tags: ['performance', 'database', 'typeorm'], assignee: viewers[2]
    },
    {
      title: 'Design veteran onboarding email templates',
      description: 'Create a 3-email welcome sequence: account confirmation, org invitation guide, and feature highlights. Match TurboVets brand colors.',
      status: 'todo', priority: 'medium', category: 'work',
      tags: ['email', 'onboarding', 'design'], assignee: viewers[3]
    },
    {
      title: 'Set up CI/CD pipeline for monorepo',
      description: 'Configure GitHub Actions to run nx affected tests on PRs, build Docker images on merge to main, and deploy API to staging automatically.',
      status: 'todo', priority: 'high', category: 'work',
      tags: ['devops', 'ci', 'github-actions'], assignee: viewers[4]
    },
    {
      title: 'Implement task completion notification',
      description: 'When a task moves to Done, notify the task creator and org admins. Use NestJS EventEmitter and a notification panel in the dashboard.',
      status: 'todo', priority: 'medium', category: 'work',
      tags: ['notifications', 'events', 'ui'], assignee: viewers[0]
    },
    {
      title: 'Benchmark pgvector embedding performance',
      description: 'Compare in-memory cosine similarity vs pgvector with HNSW index. Measure latency at 100, 500, and 1000 task scale and document results.',
      status: 'todo', priority: 'medium', category: 'work',
      tags: ['ai', 'pgvector', 'performance'], assignee: viewers[1]
    },
    {
      title: 'Mobile responsive polish for Kanban board',
      description: 'The Kanban board overflows on screens under 768px. Implement a swipeable single-column view for mobile with column selector tabs.',
      status: 'in_progress', priority: 'medium', category: 'work',
      tags: ['mobile', 'responsive', 'ui'], assignee: viewers[2]
    },
    {
      title: 'Security audit: OWASP Top 10 checklist',
      description: 'Run through the OWASP Top 10 against the API. Focus on SQL injection, broken auth, and security misconfiguration. File issues for any findings.',
      status: 'todo', priority: 'critical', category: 'work',
      tags: ['security', 'audit', 'owasp'], assignee: viewers[3]
    },
    {
      title: 'Update README with API endpoint examples',
      description: 'Add curl examples for every endpoint. Include sample request and response JSON for register, login, create task, list tasks, and chat ask.',
      status: 'done', priority: 'low', category: 'work',
      tags: ['docs', 'readme'], assignee: viewers[4]
    },
    {
      title: 'Fix Tailwind class purging in production build',
      description: 'Production build strips dynamic classes built at runtime. Add a safelist to tailwind.config.js for priority badge and status chip classes.',
      status: 'done', priority: 'medium', category: 'work',
      tags: ['tailwind', 'build', 'css'], assignee: viewers[0]
    },
    {
      title: 'Add pagination to audit log UI',
      description: 'The audit log page loads all records at once. Add page-based navigation with 50 records per page and a total count badge in the header.',
      status: 'todo', priority: 'low', category: 'work',
      tags: ['ui', 'pagination', 'audit'], assignee: viewers[1]
    },
  ];

  for (const t of tasks) {
    const res = await api('POST', '/api/tasks', {
      title: t.title, description: t.description,
      status: t.status, priority: t.priority,
      category: t.category, tags: t.tags,
      assigneeId: t.assignee.id,
    }, adminToken);
    const label = res.status === 201 ? 'OK' : 'FAIL';
    console.log(label + ' task: ' + t.title.slice(0, 48) + ' -> ' + t.assignee.name);
  }

  console.log('');
  console.log('=== SEED COMPLETE ===');
  console.log('');
  console.log('CREDENTIALS (password for all: Password123!)');
  console.log('  owner1@taskvault.com   Owner');
  console.log('  admin1@taskvault.com   Admin');
  console.log('  viewer1@taskvault.com  Alice Chen');
  console.log('  viewer2@taskvault.com  Bob Martinez');
  console.log('  viewer3@taskvault.com  Carol Singh');
  console.log('  viewer4@taskvault.com  David Kim');
  console.log('  viewer5@taskvault.com  Eva Torres');
  console.log('');
  console.log('ORG: TurboVets HQ');
  console.log('  Admin invite code : ' + adminInviteId);
  console.log('  Viewer invite code: ' + viewerInviteId);
}

seed().catch(e => { console.error('SEED ERROR:', e.message); process.exit(1); });
