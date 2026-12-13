/**
 * Smart Civic Issue System - Department Dashboard Controller
 */
document.addEventListener('DOMContentLoaded', () => {
  loadDepartmentDashboard();
});

async function loadDepartmentDashboard() {
  const [statsRes, listRes] = await Promise.all([
    DEPT_API.get('/stats'),
    DEPT_API.get('/complaints')
  ]);

  if (statsRes && statsRes.ok && statsRes.data && statsRes.data.stats) {
    const s = statsRes.data.stats;
    document.getElementById('statTotalAssigned').textContent = s.total_assigned ?? 0;
    document.getElementById('statAssigned').textContent = s.assigned ?? 0;
    document.getElementById('statInProgress').textContent = s.in_progress ?? 0;
    document.getElementById('statPendingVerification').textContent = s.pending_verification ?? 0;
    document.getElementById('statResolved').textContent = s.resolved ?? 0;
  }

  const tbody = document.getElementById('deptRecentTbody');
  if (!tbody) return;

  if (!listRes || !listRes.ok || !listRes.data || !listRes.data.complaints) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:#ef4444;padding:24px;">Error loading department complaints.</td></tr>`;
    return;
  }

  const items = listRes.data.complaints.slice(0, 6);
  if (items.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:28px;color:var(--text-muted);">No complaints assigned to your department yet.</td></tr>`;
    return;
  }

  tbody.innerHTML = items.map(c => `
    <tr>
      <td><strong>#${c.complaint_id}</strong></td>
      <td>${c.category_name}</td>
      <td style="text-transform: capitalize; font-weight: 600;">${c.severity || 'medium'}</td>
      <td title="${c.description}">${c.description.length > 45 ? c.description.substring(0, 45) + '...' : c.description}</td>
      <td style="font-size: 12px;">${formatDate(c.assigned_at || c.created_at)}</td>
      <td>${getStatusBadge(c.status)}</td>
      <td>
        <a href="department-complaint-details.html?id=${c.complaint_id}" class="btn btn-outline btn-sm">
          <i class="fa-solid fa-eye"></i> Open
        </a>
      </td>
    </tr>
  `).join('');
}
